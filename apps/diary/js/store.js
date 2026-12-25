'use strict';
/* Данные дневника. Главное место — база (функции diary_*); на устройстве лежит копия для чтения без сети и черновики:
 * IndexedDB «kuapp_diary». Копия принадлежит одному аккаунту: вошёл другой или вышли — стирается. Записывает только сервер. */
const Store = (() => {
  const OLD = 25 * 864e5;                                     // дольше удалённое на сервере не помнят: копию берём заново
  const pages = new Map(); let seq = 0, opened = null, state = 'load', job = null, pid = '';
  const user = () => KuCloud.configured ? KuCloud.user : null;
  const wait = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  function base() {
    return opened || (opened = new Promise((ok, no) => {
      const q = indexedDB.open('kuapp_diary', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('pages', { keyPath: 'id' }); q.result.createObjectStore('meta'); };
      q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); opened = null; }; d.onclose = () => { opened = null; }; ok(d); }; q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
    }).catch(e => { opened = null; throw e; }));
  }
  /** Копия — удобство: если браузер её не даёт, дневник работает без неё. */
  async function local(mode, fn) { try { const t = (await base()).transaction(['pages', 'meta'], mode); return await fn(t.objectStore('pages'), t.objectStore('meta')); } catch (e) { console.warn('Копия на устройстве:', e); return null; } }
  const forget = () => local('readwrite', (p, m) => { p.clear(); return wait(m.clear()); });
  const tell = () => window.dispatchEvent(new Event('diary'));

  async function open() {
    const u = user(); pages.clear(); seq = 0; pid = u ? u.playerId : ''; state = u ? 'load' : 'guest';
    if (!u) { await forget(); tell(); return; }
    const got = await local('readonly', async (p, m) => { const own = wait(m.get('own')), all = wait(p.getAll()); return { own: await own, all: await all }; });
    if (got?.own && got.own.pid === pid && Date.now() - got.own.at < OLD) { for (const p of got.all) pages.set(p.id, p); seq = got.own.seq; if (seq) state = 'ok'; tell(); } else if (got?.own) await forget();
    return pull();
  }
  /** Забрать изменившееся. Обращения не накладываются. */
  const pull = () => job || (job = take().finally(() => { job = null; }));
  async function take() {
    const mine = pid; if (!mine) return;
    try {
      for (let more = true; more;) {
        const r = await KuCloud.rpc('diary_pull', { p_since: seq }); if (pid !== mine) return;
        for (const p of r.pages) if (p.gone) pages.delete(p.id); else pages.set(p.id, p);
        seq = r.seq; more = r.more;
        await local('readwrite', (s, m) => { for (const p of r.pages) if (p.gone) s.delete(p.id); else s.put(p); return wait(m.put({ pid: mine, seq, at: Date.now() }, 'own')); });
        if (r.pages.length || state !== 'ok') { state = 'ok'; tell(); }
      }
    } catch (e) { if (pid !== mine) return; state = seq ? 'offline' : 'error'; Store.error = e.message; tell(); }
  }
  /** Записать страницы. make(all) собирает их из свежих данных. again — если страницу успели изменить, повторить со свежей (для дополнений). */
  async function save(make, note, again) {
    for (let n = 0; n < 4; n++) {
      const r = await KuCloud.rpc('diary_commit', { p_items: make(all()), p_note: note });
      if (r.ok || !again) { await job; await pull(); return r; }
      await job; await pull(); if (state !== 'ok') throw new Error(Store.error);
    }
    return { ok: false };
  }
  const all = () => [...pages.values()], days = () => all().filter(p => p.day).sort((a, b) => a.day < b.day ? 1 : -1);
  const of = section => section === 'day' ? days() : all().filter(p => p.section === section).sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  const draft = {
    get: k => local('readonly', (p, m) => wait(m.get('draft:' + k))),
    set: (k, v) => local('readwrite', (p, m) => wait(v ? m.put(v, 'draft:' + k) : m.delete('draft:' + k)))
  };
  return { open, pull, save, all, days, of, draft, get: id => pages.get(+id), day: d => all().find(p => p.day === d), named: t => DiaryText.named(all(), t), get state() { return state; }, get pid() { return pid; }, error: '' };
})();
/** Страница целиком — так её принимает diary_commit. */
const whole = (p, o = {}) => ({ id: p.id, base: p.rev, section: p.section, day: p.day, title: p.title, note: p.note, names: p.names, body: p.body, ...o });
