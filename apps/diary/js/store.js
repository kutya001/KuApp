'use strict';
/* Данные дневника. Главное место — база (функции diary_*); на устройстве лежит копия для чтения без сети и черновики:
 * IndexedDB «kuapp_diary». Копия принадлежит одному аккаунту: вошёл другой или вышли — стирается. Записывает только сервер. */
const Store = (() => {
  const OLD = 25 * 864e5;                                     // дольше удалённое на сервере не помнят: копию берём заново
  const pages = new Map(); let ver = 0, priv = false, seq = 0, opened = null, state = 'load', job = null, pid = '';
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
    const u = user(); pages.clear(); seq = 0; ver++; priv = false; pid = u ? u.playerId : ''; state = u ? 'load' : 'guest';
    if (!u) { await forget(); tell(); return; }
    const got = await local('readonly', async (p, m) => { const own = wait(m.get('own')), all = wait(p.getAll()); return { own: await own, all: await all }; });
    if (got?.own && got.own.pid === pid && Date.now() - got.own.at < OLD) { for (const p of got.all) pages.set(p.id, full(p)); ver++; seq = got.own.seq; if (seq) state = 'ok'; tell(); } else if (got?.own) await forget();
    return pull();
  }
  /** Забрать изменившееся. Обращения не накладываются. */
  const pull = () => job || (job = take().finally(() => { job = null; }));
  async function take() {
    const mine = pid; if (!mine) return;
    try {
      for (let more = true; more;) {
        const r = await KuCloud.rpc('diary_pull', { p_since: seq }); if (pid !== mine) return;
        for (const p of r.pages) if (p.gone) pages.delete(p.id); else pages.set(p.id, full(p));
        ver++; seq = r.seq; more = r.more;
        await local('readwrite', (s, m) => { for (const p of r.pages) if (p.gone) s.delete(p.id); else s.put(p); return wait(m.put({ pid: mine, seq, at: Date.now() }, 'own')); });
        if (r.pages.length || state !== 'ok') { state = 'ok'; tell(); }
      }
    } catch (e) { if (pid !== mine) return; state = seq ? 'offline' : 'error'; Store.error = e.message; tell(); }
  }
  /** Записать страницы. make(all) собирает их из свежих данных. again — если страницу успели изменить, повторить со свежей (для дополнений). */
  async function save(make, note, again) {
    for (let n = 0; n < 4; n++) {
      const r = await KuCloud.rpc('diary_commit', { p_items: await make(all()), p_note: note });
      if (r.ok || !again) { await job; await pull(); return r; }
      await job; await pull(); if (state !== 'ok') throw new Error(Store.error);
    }
    return { ok: false };
  }
  /* Личные страницы и главы личного человека не видны нигде, пока владелец не включит показ; включённое действует до закрытия дневника. */
  const secret = p => p.hidden || !!pages.get(p.own)?.hidden; let memo = null;
  const fresh = () => memo?.ver === ver ? memo : (memo = { ver, all: [...pages.values()].filter(p => priv || !secret(p)).map(p => p.own && !pages.has(p.own) ? { ...p, own: null } : p) });
  const all = () => fresh().all, links = () => fresh().links || (memo.links = DiaryKin.links(all())), days = () => all().filter(p => p.day).sort((a, b) => a.day < b.day ? 1 : -1);
  const of = section => section === 'day' ? days() : all().filter(p => p.section === section && (!p.own || section === 'me')).sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  /** Записать, изменить или убрать связь. was — прежняя, l — новая ({ a, b, kind, word, since, note }) или null; sex — уточнённый пол по id.
   * made — страница, которой ещё нет: создаётся той же записью, в связи у неё номер -1. */
  const tie = (was, l, note, sex = {}, made = null) => save(() => {
    const add = made && { section: made.section, day: null, title: made.title, note: '', names: [], body: '', sex: sex[-1] || '', links: [] }, out = new Map(add ? [[-1, add]] : []), take = id => { if (!out.has(id)) { const p = pages.get(id); if (!p) throw new Error('Страницу удалили на другом устройстве.'); out.set(id, whole(p, { links: [...p.links] })); } return out.get(id); };
    if (l) { const bad = DiaryKin.problem(add ? [...all(), { ...add, id: -1 }] : all(), links().filter(x => x.id !== was?.id), l); if (bad) throw new Error(bad); }
    for (const x of [was, l && DiaryKin.same(links(), l)]) if (x) { const drop = (a, b) => { const p = pages.get(a); if (p?.links.some(y => y.to === b && y.kind === x.kind)) { const t = take(a); t.links = t.links.filter(y => !(y.to === b && y.kind === x.kind)); } }; drop(x.a, x.b); if (!DiaryKin.KINDS[x.kind].back && x.kind !== 'place' && x.kind !== 'about') drop(x.b, x.a); }
    if (l) take(l.a).links.push({ to: l.b, kind: l.kind, word: l.word || '', since: l.since || '', note: l.note || '' }); for (const id in sex) take(+id).sex = sex[id];
    return [...out.values()];
  }, note, true);
  const draft = {
    get: k => local('readonly', (p, m) => wait(m.get('draft:' + k))),
    set: (k, v) => local('readwrite', (p, m) => wait(v ? m.put(v, 'draft:' + k) : m.delete('draft:' + k)))
  };
  return { open, pull, save, tie, all, days, of, links, draft, secret: id => { const p = pages.get(+id); return !!p && !priv && secret(p); }, hidden: () => [...pages.values()].filter(secret).length, get priv() { return priv; }, set priv(v) { priv = v; ver++; }, get ver() { return ver; }, get: id => all().find(p => p.id === +id), day: d => all().find(p => p.day === d), named: t => DiaryText.named(all(), t), get state() { return state; }, get pid() { return pid; }, error: '' };
})();
/** Страница целиком — так её принимает diary_commit. */
const whole = (p, o = {}) => ({ id: p.id, base: p.rev, section: p.section, day: p.day, title: p.title, note: p.note, names: p.names, body: p.body, years: p.years, sex: p.sex, own: p.own, self: p.self, hidden: p.hidden, links: p.links, dates: p.dates, ...o });
/** Копия, сохранённая прежней версией приложения, новых полей не знает. */
const full = p => ({ years: '', sex: '', own: null, self: false, hidden: false, links: [], dates: {}, ...p });
