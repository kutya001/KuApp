'use strict';
/* Опыт за партии. Считает его сервер (game_finish), здесь — доставка итогов, правила гостя и короткая подсказка.
 * Итог партии сразу ложится в очередь на устройстве и уходит оттуда, поэтому обрыв сети его не теряет. У партии свой
 * номер (p_key): повторная отправка второй раз опыт не даст. Каждая запись помнит игрока и чужому не засчитывается. */
const XP_RULE = { play: 5, win: 20, record: 30, net: 5, net_win: 25 }, XP_CAP = 100;
const XP_KIND = { play: 'Партия', win: 'Победа', record: 'Новый рекорд', net: 'Партия по сети', net_win: 'Победа по сети' };
/** День по Бишкеку, как на сервере: ГГГГ-ММ-ДД. */
const kgDay = (t = Date.now()) => new Date(+new Date(t) + 6 * 36e5).toISOString().slice(0, 10);

const Xp = (() => {
  const MAX = 60, KEEP_MS = 6 * 864e5;            // сервер помнит номера партий неделю: более старую запись повторять уже нельзя
  const WAIT = /^(OFFLINE|AUTH_REQUIRED|NOT_READY|NOT_CONFIGURED|TOO_MANY|PGRST\w*|40\w{3}|5\w{4}|ERROR)$/;      // временное: запись ждёт; остальное — отказ по существу
  let job = Promise.resolve(), saidOffline = false, playAt = 0, retry = 0;
  const said = new Set();

  /* ── Очередь ── */
  const read = () => { const a = store.json(LS.xpQueue, []); return Array.isArray(a) ? a.filter(i => i && i.who && i.args?.p_key && Date.now() - i.at < KEEP_MS) : []; };
  const write = a => { if (a.length) store.set(LS.xpQueue, JSON.stringify(a.slice(-MAX))); else store.del(LS.xpQueue); };
  const drop = key => write(read().filter(i => i.args.p_key !== key));

  /** Отправить всё, что ждёт, по порядку: рекорд зависит от прежних партий. want — номер партии, чей ответ нужен. */
  async function run(want) {
    let mine = null, late = 0;
    clearTimeout(retry);
    for (const i of read()) {
      const who = KuCloud.user?.playerId;
      if (!who) break;
      if (i.who !== who) continue;
      try {
        const r = await KuCloud.rpc('game_finish', i.args);
        drop(i.args.p_key);
        if (KuCloud.user?.playerId !== who) break;
        KuCloud.patchUser({ total_xp: r.total_xp, rated_xp: r.rated_xp });
        if (i.args.p_key === want) mine = r; else late += r.xp;
      } catch (e) {
        if (!WAIT.test(e.code || 'ERROR')) { drop(i.args.p_key); continue; }
        if (e.code !== 'OFFLINE' || navigator.onLine) retry = setTimeout(flush, 60000);
        if (want && !saidOffline) { saidOffline = true; toast(e.code === 'OFFLINE' ? 'Нет связи: опыт за партию добавится позже' : 'Опыт за партию добавится позже'); }
        break;
      }
    }
    if (late && !mine) toast(`+${late} опыта за партии без связи`, 'ok');
    return mine;
  }
  const flush = want => job = job.then(() => run(want)).catch(() => null);

  /* ── Гость: те же правила, но на устройстве ──
   * Прежний формат: { игра: { score, xp, ts } }. Добавлены best — рекорды по уровням, days — опыт по дням, log — последние партии. */
  function guests() {
    const a = store.json(LS.guestScores, {});
    return a && typeof a === 'object' && !Array.isArray(a) ? Object.fromEntries(Object.entries(a).filter(([, g]) => g && typeof g === 'object')) : {};
  }
  function guest(app, { result, score, lower, mode }) {
    const all = guests(), g = all[app] ||= { score: 0, xp: 0 }, day = kgDay(), days = g.days ||= {}, best = g.best ||= {}, log = g.log ||= [], today = days[day] ||= {};
    let reason = result === 'win' ? 'win' : 'play';
    if (Number.isFinite(score)) {
      const old = best[mode];
      if (old !== undefined && (lower ? score < old : score > old)) reason = 'record';
      if (old === undefined || reason === 'record') best[mode] = score;
      if (!lower && score > (g.score || 0)) { g.score = score; g.ts = Date.now(); }
    }
    const got = Object.values(today).reduce((s, x) => s + x[1], 0), xp = Math.max(0, Math.min(XP_RULE[reason], XP_CAP - got)), cell = today[reason] ||= [0, 0];
    cell[0]++; cell[1] += xp; g.xp = (g.xp || 0) + xp; g.ts ||= Date.now();
    log.unshift({ at: Date.now(), reason, xp }); log.length = Math.min(log.length, 20);
    for (const d of Object.keys(days).sort().slice(0, -400)) delete days[d];
    store.set(LS.guestScores, JSON.stringify(all));
    return { xp, reason };
  }
  /** Опыт гостя в том же виде, что отвечает xp_stats. */
  function guestStats(days) {
    const rows = [], feed = [], today = kgDay(), from = days ? kgDay(Date.now() - (days - 1) * 864e5) : '';
    let total = 0, fresh = 0;
    for (const [app, g] of Object.entries(guests())) {
      total += g.xp || 0;
      for (const [d, by] of Object.entries(g.days || {})) for (const [reason, [n, xp]] of Object.entries(by)) { fresh += xp; if (d >= from) rows.push({ d: days ? d : monday(d), app, reason, n, xp, rated: 0 }); }
      for (const e of g.log || []) if (kgDay(e.at) >= from) feed.push({ ...e, app, rated: 0 });
    }
    return { total, rated: 0, old: Math.max(0, total - fresh), wins: 0, today, rows, feed: feed.sort((a, b) => b.at - a.at) };
  }

  /** Короткая надпись после партии. Обычная партия — не чаще раза в минуту, о дневном пределе — раз в день на игру. */
  function tell(app, r) {
    if (!r) return;
    if (r.xp < 1) { const k = app + kgDay(); if (!said.has(k)) { said.add(k); toast(`${appName(app)}: на сегодня весь опыт набран, ${XP_CAP}`); } return; }
    if (r.reason === 'play') { if (Date.now() - playAt < 60000) return; playAt = Date.now(); }
    toast(r.reason === 'play' ? `+${r.xp} опыта` : `${XP_KIND[r.reason] || 'Партия'}: +${r.xp} опыта`, 'ok');
  }

  async function finish(app, { result = 'done', score = null, lower = false, mode = '', key = crypto.randomUUID() } = {}) {
    score = score === null || !Number.isFinite(+score) ? null : +score; mode = String(mode ?? '').slice(0, 40);
    let r;
    if (!KuCloud.user) { r = guest(app, { result, score: score ?? NaN, lower: !!lower, mode }); renderUser(); }
    else {
      write([...read(), { who: KuCloud.user.playerId, at: Date.now(), args: { p_app: app, p_key: key, p_result: result, p_score: score, p_lower: !!lower, p_mode: mode } }]);
      r = await flush(key);
    }
    tell(app, r);
    return r;
  }

  window.addEventListener('online', () => { saidOffline = false; flush(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && read().length) flush(); });
  let who = '';
  KuCloud.onUser(u => { const id = u?.playerId || ''; if (id !== who) { who = id; if (id) flush(); } });      // вошёл владелец ждущих записей
  return { finish, flush, guestStats, get waiting() { return read().filter(i => i.who === KuCloud.user?.playerId).length; } };
})();
/** Понедельник недели, в которую попал день. */
function monday(d) { const t = new Date(d + 'T00:00Z'); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7); return t.toISOString().slice(0, 10); }
const guestXP = () => Xp.guestStats(0).total;
