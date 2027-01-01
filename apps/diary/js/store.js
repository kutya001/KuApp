'use strict';
/* Данные дневника. Главное место — база (функции diary_*); на устройстве лежит копия для чтения без сети и черновики:
 * IndexedDB «kuapp_diary». Копия принадлежит одному аккаунту: вошёл другой или вышли — стирается. Записывает только сервер.
 * Задачи — отдельный список (diary_task_*), в копии лежат одной записью tasks. Быстро добавленные видны сразу, а записываются по очереди (out): без сети они ждут на устройстве. */
const Store = (() => {
  const OLD = 25 * 864e5;                                     // дольше удалённое на сервере не помнят: копию берём заново
  const V = 2;                                                // что понимает эта версия приложения: 2 — раздел «Работа». Старым версиям сервер его не показывает
  const pages = new Map(), tasks = new Map(), back = new Map(); let lists = [], out = [], sending = null, made = 0, tseq = 0, ver = 0, asked = true, priv = false, seq = 0, opened = null, state = 'load', job = null, pid = '';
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
  async function local(mode, fn) {
    let end = null; if (mode === 'readwrite') { const p = new Promise(ok => { end = ok; }); busy.add(p); p.then(() => busy.delete(p)); }
    try { const t = (await base()).transaction(['pages', 'meta'], mode); if (end) t.oncomplete = t.onabort = end; return await fn(t.objectStore('pages'), t.objectStore('meta')); } catch (e) { console.warn('Копия на устройстве:', e); end?.(); return null; }
  }
  /* Пока запись не дошла до диска, выгружать дневник нельзя: задача, добавленная без сети, есть только здесь. */
  const busy = new Set(); window.kuBeforeClose = () => busy.size ? Promise.all(busy) : null;
  const forget = () => local('readwrite', (p, m) => { p.clear(); return wait(m.clear()); });
  const tell = () => window.dispatchEvent(new Event('diary'));

  async function open() {
    const u = user(); pages.clear(); tasks.clear(); back.clear(); lists = []; out = []; seq = tseq = 0; ver++; priv = false; asked = true; pid = u ? u.playerId : ''; state = u ? 'load' : 'guest';
    if (!u) { await forget(); tell(); return; }
    const got = await local('readonly', async (p, m) => { const own = wait(m.get('own')), all = wait(p.getAll()), list = wait(m.get('tasks')), ls = wait(m.get('lists')), ready = wait(m.get('out')); return { own: await own, all: await all, tasks: await list || [], lists: await ls || [], out: await ready || [] }; }); if (pid !== (u.playerId || '')) return;
    // clean — копию сделала версия, которая стирает чужое; прежние могли смешать два аккаунта, их берём заново. Черновики остаются
    const same = got?.own?.pid === pid; if (same && !got.own.clean) await local('readwrite', (p, m) => { p.clear(); m.delete('tasks'); return wait(m.delete('own')); });
    else if (same && Date.now() - got.own.at < OLD) { lists = got.lists; out = got.out; made = Math.max(0, ...out.map(x => x.n)); for (const p of got.all) pages.set(p.id, full(p)); for (const t of got.tasks) tasks.set(t.id, t); ver++; if (got.own.v === V) { seq = got.own.seq; tseq = got.own.tseq || 0; } if (got.own.seq) state = 'ok'; tell(); }      // копия прежней версии: показываем и перечитываем с начала
    else if (got?.own) await forget();
    return pull();
  }
  /** Забрать изменившееся. Обращения не накладываются. */
  const pull = () => job || (job = take().finally(() => { job = null; }));
  async function take() {
    const mine = pid; if (!mine) return;
    try {
      let last = 0; const own = () => ({ pid: mine, seq, tseq, at: Date.now(), v: V, clean: 1 });
      for (let more = true; more;) {
        const r = await KuCloud.rpc('diary_pull', { p_since: seq, p_v: V }); if (pid !== mine) return;
        for (const p of r.pages) if (p.gone) pages.delete(p.id); else pages.set(p.id, full(p));
        ver++; seq = r.seq; more = r.more; last = r.tasks; asked = r.plans !== false; const news = !!r.lists && JSON.stringify(r.lists) !== JSON.stringify(lists); if (news) lists = r.lists;
        await local('readwrite', (s, m) => { for (const p of r.pages) if (p.gone) s.delete(p.id); else s.put(p); if (news) m.put(lists, 'lists'); return wait(m.put(own(), 'own')); });
        if (r.pages.length || news || state !== 'ok') { state = 'ok'; tell(); }
      }
      for (let more = last > tseq; more;) {
        const r = await KuCloud.rpc('diary_task_list', { p_since: tseq }); if (pid !== mine) return;
        for (const t of r.tasks) if (t.gone) tasks.delete(t.id); else tasks.set(t.id, t);
        ver++; tseq = r.seq; more = r.more; await local('readwrite', (s, m) => { m.put([...tasks.values()], 'tasks'); return wait(m.put(own(), 'own')); }); tell();
      }
      if (out.length) flush();
    } catch (e) { if (pid !== mine) return; state = seq || pages.size ? 'offline' : 'error'; Store.error = e.message; tell(); }
  }
  /** Планы дня → задачи: вместе со страницей уходит и то, что меняется в её задачах. Что именно, решает DiaryPlans. */
  const kin = () => { const me = self(); return me ? kinOf(me.id) : new Map(); }, plansOf = (was, now, day, id) => DiaryPlans.ops(was, now, day, [...tasks.values()].filter(t => t.src && t.src === id), [...pages.values()], kin());
  function planned(x) {
    if (x.section !== 'day' || x.plans) return x; const was = pages.get(x.id)?.body || ''; if (x.gone) return { ...x, plans: plansOf(was, '', x.day, x.id) };
    const body = DiaryPlans.tidy(was, x.body); return { ...x, body, plans: plansOf(was, body, x.day, x.id) };
  }
  /** Прежние планы, которые ещё не предлагали сделать задачами. Дни после выхода 7.1 сюда не попадают: там задачи заводятся сразу. */
  const oldPlans = () => asked || state !== 'ok' ? [] : fresh().plans || (memo.plans = DiaryPlans.left(all(), [...tasks.values()], kin(), '2027-01-01'));
  const takePlans = async list => { const r = await KuCloud.rpc('diary_plans', { p_items: list.map(({ from, ...x }) => x) }); asked = true; await job; await pull(); return r; };
  /** Записать страницы. make(all) собирает их из свежих данных. again — если страницу успели изменить, повторить со свежей (для дополнений). */
  async function save(make, note, again) {
    for (let n = 0; n < 4; n++) {
      const items = (await make(all())).map(planned), r = await KuCloud.rpc('diary_commit', { p_items: items, p_note: note }); r.made = r.again ? 0 : items.flatMap(x => x.plans || []).filter(x => !x.id).length;
      if (r.ok || !again) { await job; await pull(); return r; }
      await job; await pull(); if (state !== 'ok') throw new Error(Store.error);
    }
    return { ok: false };
  }
  /** Действие с задачей: fn — функция сервера, args(t) — её данные по свежей задаче id. again — задачу успели изменить: повторить со свежей. */
  async function duty(fn, id, args, again) {
    for (let n = 0; ; n++) {
      const t = tasks.get(id); if (id && !t) throw new Error('Задачу удалили на другом устройстве.');
      const r = await KuCloud.rpc(fn, args(t)); await job; await pull(); if (r.ok || !again || n > 2) return r; if (state !== 'ok') throw new Error(Store.error);
    }
  }
  /** Быстро добавить: задача видна сразу, пишется следом. Обещание — { id } записанного действия или { wait: true }, если связи нет: тогда уйдёт сама. */
  function quick(task) {
    const x = { n: ++made, req: 'quick' + Date.now() + Math.random().toString(36).slice(2), task }; out.push(x); ver++; keep(); tell();
    const said = new Promise((ok, no) => back.set(x.req, { ok, no })); flush(); return said;
  }
  const keep = () => local('readwrite', (p, m) => wait(m.put(out, 'out')));
  /* Очередь занята, только пока пишет: список перечитываем уже свободной, иначе добавленное в этот миг осталось бы ждать следующей синхронизации. */
  const flush = () => sending || (sending = send().finally(() => { sending = null; }).then(async any => { if (any === null) return; if (out.length && any) flush(); if (any) { await job; await pull(); } }));
  async function send() {
    const mine = pid; let any = false;
    while (out.length) {
      const x = out[0], b = back.get(x.req); let r = null, bad = null;
      try { r = await KuCloud.rpc('diary_task_save', { p_task: x.task, p_req: x.req }); } catch (e) { bad = e; }
      if (pid !== mine) return null;
      if (bad && /^(OFFLINE|AUTH_REQUIRED|TELEGRAM_REQUIRED|TOO_MANY)$/.test(bad.code)) { for (const y of back.values()) y.ok({ wait: true }); back.clear(); return false; }      // не отказ: останется в очереди
      out.shift(); back.delete(x.req); if (r?.task) tasks.set(r.task.id, r.task); any = true; ver++; keep(); tell(); if (bad) (b ? b.no(bad) : window.dispatchEvent(new CustomEvent('diary-lost', { detail: { title: x.task.title, why: bad.message } }))); else b?.ok(r);
    }
    return any;
  }
  /** Списки задач: завести, переименовать, убрать. */
  const list = async (fn, args) => { const r = await KuCloud.rpc(fn, args); await job; await pull(); return r; };
  /** Отменить действие по номеру из журнала. */
  const undo = async id => { await KuCloud.rpc('diary_undo', { p_id: id }); await job; await pull(); };
  /* Личные страницы и главы личного человека не видны нигде, пока владелец не включит показ; включённое действует до закрытия дневника. */
  const secret = p => p.hidden || !!pages.get(p.own)?.hidden; let memo = null;
  const fresh = () => memo?.ver === ver ? memo : (memo = { ver, all: [...pages.values()].filter(p => (priv || !secret(p)) && !(p.section === 'work' && p.own && !pages.has(p.own))).map(p => p.own && !pages.has(p.own) ? { ...p, own: null } : p) });      // запись без своей работы не видна: её вернёт возвращённая работа
  /** Задачи по сроку. Задача скрытой или удалённой работы не видна вместе с ней. */
  const duties = () => fresh().tasks || (memo.tasks = [...tasks.values(), ...out.map(x => ({ note: '', page: null, refs: [], list: null, home: null, src: null, line: '', status: 'new', rev: 0, bell: null, ...x.task, id: -x.n, wait: true, hidden: (x.task.refs || []).some(id => pages.has(id) && secret(pages.get(id))) }))].filter(t => !t.page || pages.has(t.page) && (priv || !secret(pages.get(t.page)))).filter(t => priv || !t.hidden).sort((a, b) => a.status !== 'done' && b.status !== 'done' && !a.star !== !b.star ? a.star ? -1 : 1 : (a.day || '9') + (a.time || '99') < (b.day || '9') + (b.time || '99') ? -1 : 1));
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
  return { open, pull, save, duty, quick, list, get lists() { return lists; }, kin, oldPlans, takePlans, undo, tie, all, get tasks() { return duties(); }, task: id => tasks.get(+id), days, of, links, draft, secret: id => { const p = pages.get(+id); return !!p && !priv && secret(p); }, hidden: () => [...pages.values()].filter(secret).length, get priv() { return priv; }, set priv(v) { priv = v; ver++; }, get ver() { return ver; }, get: id => all().find(p => p.id === +id), day: d => all().find(p => p.day === d), named: t => DiaryText.named(all(), t), get state() { return state; }, get pid() { return pid; }, error: '' };
})();
/** Страница целиком — так её принимает diary_commit. */
const whole = (p, o = {}) => ({ id: p.id, base: p.rev, section: p.section, day: p.day, title: p.title, note: p.note, names: p.names, body: p.body, years: p.years, sex: p.sex, own: p.own, self: p.self, hidden: p.hidden, links: p.links, dates: p.dates, work: p.work, ...o });
/** Копия, сохранённая прежней версией приложения, новых полей не знает. */
const full = p => ({ years: '', sex: '', own: null, self: false, hidden: false, links: [], dates: {}, work: {}, words: [], ...p });
