'use strict';
/* Данные открытой компании. Главное место — база (функции company_*); на устройстве — копия, чтобы смотреть без сети: IndexedDB «kuapp_company».
 * Копия принадлежит одному аккаунту и стирается при выходе. Записывает только сервер: без сети правка не принимается, и об этом говорится сразу. */
const Store = (() => {
  const LAST = 'company_last', S = { list: [], id: '', D: CoCore.empty(), rows: new Map(), rev: 0, role: '', name: '', state: 'load', error: '', ver: 0 };
  let opened = null, pid = '', job = null, run = 0;      // run — номер входа: ответы, начатые до смены аккаунта, выбрасываем
  const wait = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const base = () => opened || (opened = new Promise((ok, no) => { const q = indexedDB.open('kuapp_company', 1); q.onupgradeneeded = () => q.result.createObjectStore('c'); q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); opened = null; }; ok(d); }; q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked')); }).catch(e => { opened = null; throw e; }));
  async function local(mode, fn) { try { return await fn((await base()).transaction('c', mode).objectStore('c')); } catch (e) { console.warn('Копия на устройстве:', e); return null; } }
  /** Копия пишется, только если за это время не вышли из аккаунта. */
  const keep = () => { const n = run, v = { pid, name: S.name, role: S.role, rev: S.rev, rows: [...S.rows.values()], v: 1 }, id = S.id, list = S.list; return local('readwrite', o => { if (n !== run) return 0; o.put({ pid: v.pid, list }, 'list'); return id ? wait(o.put(v, id)) : 0; }); };
  const drop = id => local('readwrite', o => wait(o.delete(id))), last = { get() { try { return localStorage.getItem(LAST) || ''; } catch { return ''; } }, set(v) { try { localStorage.setItem(LAST, v); } catch {} } };
  const rebuild = () => { S.D = CoCore.build([...S.rows.values()].filter(x => x.d)); S.ver++; };
  const tell = () => window.dispatchEvent(new Event('company'));
  const clear = () => { S.rows.clear(); S.rev = 0; S.role = S.name = ''; rebuild(); };

  async function start() {
    const n = ++run, u = KuCloud.configured ? KuCloud.user : null; pid = u ? u.playerId : ''; S.list = []; S.id = ''; clear();
    if (!u) { S.state = 'guest'; tell(); await local('readwrite', o => wait(o.clear())); return; }
    S.state = 'load'; const old = await local('readonly', o => wait(o.get('list'))); if (n !== run) return;
    if (old && old.pid !== pid) await local('readwrite', o => wait(o.clear())); else if (old) { S.list = old.list; const id = S.list.some(c => c.id === last.get()) ? last.get() : S.list[0]?.id; if (id) await open(id, true); }
    return n === run ? lists() : undefined;
  }
  /** Список компаний и открытая из них. */
  async function lists(want) {
    const n = run; let l; try { l = await KuCloud.rpc('company_list'); } catch (e) { if (n === run) { fail(e); tell(); } return; }
    if (n !== run) return; S.list = l; S.error = '';
    const id = [want, S.id, last.get()].find(i => i && S.list.some(c => c.id === i)) || S.list[0]?.id || '', keys = await local('readonly', o => wait(o.getAllKeys())) || []; if (n !== run) return;
    for (const k of keys) if (k !== 'list' && !S.list.some(c => c.id === k)) drop(k);      // доступ забрали — копии здесь быть не должно
    if (!id) { S.id = ''; clear(); S.state = 'ok'; keep(); return tell(); }
    if (id !== S.id) await open(id); else await pull();
  }
  async function open(id, quiet) {
    const n = run; S.id = id; clear(); last.set(id); const c = S.list.find(x => x.id === id); S.name = c?.name || ''; S.role = c?.role || 'view'; S.state = 'load';
    const v = await local('readonly', o => wait(o.get(id))); if (S.id !== id || n !== run) return;
    if (v?.pid === pid && v.v === 1) { S.rows = new Map(v.rows.map(x => [x.k + ' ' + x.i, x])); S.rev = v.rev; S.name = v.name; S.role = v.role; S.state = 'ok'; rebuild(); }
    tell(); if (!quiet) await pull();
  }
  function fail(e) {
    S.error = e.message; S.state = S.rev || e.code === 'OFFLINE' && S.list.length ? 'offline' : 'error';
    if (e.code === 'NO_ACCESS' || e.code === 'AUTH_REQUIRED') { S.list = []; S.id = ''; clear(); S.state = 'error'; local('readwrite', o => wait(o.clear())); }
  }
  /** Одно обновление за раз. Идёт обновление другой компании или прежнего входа — дожидаемся его и начинаем своё. */
  async function pull() {
    while (job && (job.id !== S.id || job.run !== run)) await job.end;
    if (!job) { const j = job = { id: S.id, run }; j.end = take(j).finally(() => { if (job === j) job = null; }); j.all = j.end.then(lost => lost ? lists() : undefined); }
    return job.all;
  }
  /** → true, если эту компанию у нас забрали: список перечитаем уже после того, как освободится job. */
  async function take({ id, run: n }) {
    if (!id) return false; let news = S.state !== 'ok'; const gone = () => S.id !== id || n !== run;
    try {
      for (let more = true; more;) {
        const r = await KuCloud.rpc('company_pull', { p_company: id, p_since: S.rev }); if (gone()) return false;
        for (const x of r.rows) if (x.x) S.rows.delete(x.k + ' ' + x.i); else S.rows.set(x.k + ' ' + x.i, x);
        if (r.rows.length || r.role !== S.role || r.name !== S.name) news = true;
        S.rev = r.rev; S.role = r.role; S.name = r.name; more = r.more;
      }
      S.state = 'ok'; S.error = ''; if (news) { rebuild(); await keep(); if (!gone()) tell(); }
    } catch (e) {
      if (gone()) return false;
      if (e.code === 'NO_COMPANY') { drop(id); S.id = ''; clear(); return true; }
      const was = S.state; fail(e); if (S.state !== was) tell();
    }
    return false;
  }
  /** Записать пачку: items — [{ k, i, d | null }]. Версия берётся из того, что на экране: чужую свежую правку затереть нельзя. */
  async function save(items, note = '') {
    const list = items.map(x => ({ k: x.k, i: x.i, r: x.r ?? (S.rows.get(x.k + ' ' + x.i)?.r || 0), d: x.d ?? null }));
    try { const r = await KuCloud.rpc('company_save', { p_company: S.id, p_items: list, p_note: note }); await fresh(); return r; }
    catch (e) { if (['CONFLICT', 'NO_REF', 'NO_ROLE', 'NO_COMPANY'].includes(e.code)) await fresh(); throw e; }
  }
  /** Обновление, которое точно началось после записи. */
  async function fresh() { if (job) await job.end; await pull(); }
  Object.defineProperties(S, { edit: { get: () => S.role === 'owner' || S.role === 'book' }, owner: { get: () => S.role === 'owner' }, pid: { get: () => pid } });
  return Object.assign(S, { start, lists, open, pull: () => pull(), save });
})();
