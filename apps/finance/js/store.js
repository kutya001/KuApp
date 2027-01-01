'use strict';
/* Хранилище «Моего учёта»: ключи finance_* в localStorage ↔ данные в памяти.
 * Пишем только изменившиеся ключи и все сразу: не поместилось — возвращаем прежнее. Нечитаемые ключи не трогаем.
 * Копия перед импортом — в IndexedDB «finance_undo»: в облако не уходит и не занимает место localStorage. */
const Store = (() => {
  const OWN = FinChanges.own;
  let raw = {}, data = FinCore.emptyData(), bad = {}, rev = 0;
  function read() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (OWN(k)) out[k] = localStorage.getItem(k); }
    return out;
  }
  function load() {
    try { raw = read(); } catch { raw = {}; bad = { '': 'Браузер не даёт доступ к хранилищу: записи не сохранятся' }; return; }
    ({ data, bad } = FinCore.deserialize(raw)); rev++;
  }
  /** Привести хранилище к набору next; при сбое всё возвращается как было. */
  function put(next) {
    const keys = [...new Set([...Object.keys(raw), ...Object.keys(next)])].filter(k => raw[k] !== next[k]);
    for (const k of keys) if (bad[k] !== undefined) throw new Error(`Запись «${k}» повреждена, поверх неё не пишем. Откройте раздел «Данные», чтобы восстановить её`);
    if (Object.values(next).some(v => v.length > FinCore.MAX_VALUE)) throw new Error('Записей слишком много: один из разделов не поместится в облако');
    const done = [];
    try {
      keys.sort((a, b) => (next[a]?.length || 0) - (raw[a]?.length || 0) - (next[b]?.length || 0) + (raw[b]?.length || 0));     // сначала освобождаем место
      for (const k of keys) { done.push(k); if (next[k] === undefined) localStorage.removeItem(k); else localStorage.setItem(k, next[k]); }
    } catch (e) {
      for (const k of done) try { localStorage.removeItem(k); } catch {}
      for (const k of done) if (raw[k] !== undefined) try { localStorage.setItem(k, raw[k]); } catch {}
      throw new Error(e && /quota/i.test(e.name + e.message) ? 'Не хватает места в памяти браузера: запись не сохранена, прежние данные целы. Освободите место (например, сохранения игр) и повторите' : 'Браузер не дал сохранить запись, прежние данные целы');
    }
    raw = { ...next }; for (const k of Object.keys(raw)) if (raw[k] === undefined) delete raw[k];
    Cloud.saved();
  }
  /** Сохранить всё, что изменилось в data (или заменить данные целиком). */
  function save(next) {
    const d = next || data, out = FinCore.serialize(d);
    for (const k in bad) if (k && raw[k] !== undefined && out[k] === undefined) out[k] = raw[k];
    put(out); if (next) data = next; rev++;
  }
  /** Другая вкладка успела записать, а мы об этом ещё не узнали: соединяем обе правки, иначе наша запись стёрла бы чужую. */
  function join() {
    let now; try { now = read(); } catch { return; }
    const all = new Set([...Object.keys(now), ...Object.keys(raw)]); if ([...all].every(k => now[k] === raw[k])) return;
    const next = FinChanges.mergeRaw(raw, FinCore.serialize(data), now); raw = now; ({ data, bad } = FinCore.deserialize(next || now)); rev++;
    if (!next) throw new Error('Записи изменились в другой вкладке. Проверьте их и повторите');
  }
  /** Изменить данные и записать; не вышло — вернуть память к записанному. */
  function change(fn) {
    if (deep) { fn(data); return true; }                                            // внутри batch: запишет он, один раз
    try { fn(data); FinCore.sortTx(data.tx); join(); save(); return true; }
    catch (e) { return failed(e); }
  }
  let deep = false;
  const failed = e => { ({ data, bad } = FinCore.deserialize(raw)); rev++; KuArcade.alert(e.message, { title: 'Не сохранено' }); return false; };
  /** Много правок одним действием: fn зовёт обычные правки, а запись и отправка — одна, всё или ничего. Возвращает отмену (() → { kept — сколько записей не тронули } | false) или false. */
  function batch(fn) {
    const at = rev; try { join(); if (rev !== at) throw new Error('Записи изменились в другой вкладке. Проверьте их и повторите'); } catch (e) { return failed(e); }
    const was = raw; if (!change(() => { deep = true; try { if (!fn()) throw new Error('Часть записей уже изменилась. Повторите'); } finally { deep = false; } })) return false;
    const now = raw; return () => back(was, now);
  }
  /** Вернуть набор ключей was. После правки ничего не меняли — байт в байт; меняли — только свои записи, чужие правки целы. */
  function back(was, now) {
    try { join(); const k = Object.keys(now); if (k.length === Object.keys(raw).length && k.every(x => raw[x] === now[x])) { put(was); load(); return { kept: 0 }; } } catch (e) { return failed(e); }
    let r; const ops = FinChanges.diff(FinCore.deserialize(was).data, FinCore.deserialize(now).data); return change(D => { r = FinChanges.undo(D, ops); }) && r;
  }

  /* ── Копия перед импортом ── */
  let memo = null;
  const idb = (mode, fn) => new Promise((res, rej) => {
    const q = indexedDB.open('finance_undo', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('s');
    q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error('blocked'));
    q.onsuccess = () => { const db = q.result, t = db.transaction('s', mode), r = fn(t.objectStore('s')); t.oncomplete = () => { db.close(); res(r.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; };
  });
  const undo = {
    /** Снимок нынешних ключей (IndexedDB недоступна — только в памяти до закрытия). Возвращает прежний снимок. */
    async keep(label) { const was = await undo.get(); await undo.back({ at: Date.now(), label, raw: { ...raw } }); return was; },
    async back(m) { memo = m; if (!m) return undo.drop(); try { await idb('readwrite', s => s.put(m, 'last')); } catch {} },
    async get() { if (memo) return memo; try { return (memo = await idb('readonly', s => s.get('last')) || null); } catch { return null; } },
    async drop() { memo = null; try { await idb('readwrite', s => s.delete('last')); } catch {} },
    async restore() { const m = await undo.get(); if (!m) return false; put(m.raw); load(); await undo.drop(); return true; }
  };
  /** Убрать повреждённую запись (после того как владелец сохранил её файлом). */
  function dropBad(key) { delete bad[key]; const n = { ...raw }; delete n[key]; put(n); load(); }

  load();
  return { load, save, change, batch, undo, dropBad, get data() { return data; }, get bad() { return bad; }, get raw() { return raw; }, get rev() { return rev; },
    /** Память совпадает с хранилищем: перечитывать нечего. */
    get fresh() { try { const now = read(), k = Object.keys(now); return k.length === Object.keys(raw).length && k.every(x => now[x] === raw[x]); } catch { return true; } },
    get empty() { return ![data.tx, data.ref.wallets, data.auto.cars, data.auto.log, data.auto.ev, data.ref.pcats, data.ref.prods, data.buys, data.plans, data.views.rows].some(l => l.length) && !Object.keys(bad).length; }, own: OWN };
})();
