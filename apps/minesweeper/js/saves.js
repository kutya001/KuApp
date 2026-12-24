'use strict';
/* ═══ Пауза ═══ */
function pause() {
  if (screen !== 'game' || anyOverlay()) return;
  if (G.state === 'over' || G.state === 'won' || G.state === 'clear' || G.state === 'gen') { if (G.state === 'over' || G.state === 'won') openOv('ov-over'); return; }
  if (G.state === 'play') G.elapsed = now() - G.startTs;
  G.pausedFrom = G.state; G.state = 'paused';
  cancelInput();
  $('#pause-info').textContent = `${levelName(G.lv)}${G.ng ? ' · без угадывания' : ''} · ${G.w}×${G.h} · ${fmtT(G.elapsed + G.sprintAcc)}`;
  openOv('ov-pause');
  saveNow();
}
function resume() {
  if (G.state !== 'paused') { $('#ov-pause').classList.remove('open'); return; }
  G.state = G.pausedFrom;
  if (G.state === 'play') G.startTs = now() - G.elapsed;
  $('#ov-pause').classList.remove('open');
  dirty = true;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'game' && G.state === 'play') pause(); else saveNow(); } });
window.addEventListener('pagehide', () => saveNow());
$('#btn-pause').addEventListener('click', () => { sfx.click(); pause(); });
$('#p-resume').addEventListener('click', () => { sfx.click(); resume(); });
$('#p-new').addEventListener('click', async () => { sfx.click(); $('#ov-pause').classList.remove('open'); if (await confirmAbandon()) startGame(G.lv === 'daily' ? 'medium' : G.lv); else openOv('ov-pause'); });
$('#p-rules').addEventListener('click', () => { returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openOv('ov-rules'); });
$('#p-settings').addEventListener('click', () => { returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openSettings(); });
$('#p-menu').addEventListener('click', () => { sfx.click(); saveNow(); toMenu(); });
async function newBoardBtn() {
  sfx.click();
  if (G.state === 'paused') return;
  if (!(await confirmAbandon())) return;
  startGame(G.lv === 'daily' ? 'medium' : G.lv);
}
$('#btn-new').addEventListener('click', () => newBoardBtn());
$('#o-again').addEventListener('click', () => { sfx.click(); $('#ov-over').classList.remove('open'); startGame(G.lv === 'daily' ? 'medium' : G.lv); });
$('#o-replay').addEventListener('click', () => { sfx.click(); $('#ov-over').classList.remove('open'); if (lastBoard) startGame(G.lv, { replay: lastBoard }); });
$('#o-view').addEventListener('click', () => { sfx.click(); $('#ov-over').classList.remove('open'); toast('Поле после партии · ⏸ — снова итоги', '', 1800); });
$('#o-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('#o-undo').addEventListener('click', () => {
  sfx.click();
  const u = G.undo; if (!u || G.state !== 'over') return;
  G.open = u.open; G.mark = u.mark; G.opened = u.opened; G.flags = u.flags; G.clicks = u.clicks; G.chords = u.chords;
  G.undo = null; G.boom = -1; G.flashT = 0; G.practice = true;
  G.state = 'play'; G.startTs = now() - G.elapsed;
  setSmiley('😄'); $('#ov-over').classList.remove('open');
  toast('Ход отменён — дальше тренировка (без рекорда)', '', 2000);
  updateHud(true); saveSoon(); dirty = true;
});
function toMenu() { clearTimers(); cancelInput(); hideHint(); if (G.state === 'gen') G.state = 'idle'; showScreen('menu'); }

/* ═══ Сохранение партии ═══ */
let saveT = 0;
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 400); };
function saveNow() {
  clearTimeout(saveT);
  const st = G.state === 'paused' ? G.pausedFrom : G.state;
  // забег между полями: сохранить пройденные поля и время
  if (G.sprint && G.sprintCount > 0 && (st === 'idle' || st === 'clear') && screen === 'game') {
    store.set(KEYS.save, { v: 1, lv: 'sprint', between: true, ng: G.ng, sc: G.sprintCount, sa: Math.round(G.sprintAcc), sb: G.sprintBbbv, scl: G.sprintClicks, hints: G.hints, practice: G.practice, at: Date.now() });
    return;
  }
  if (st !== 'play' || !G.B) return;
  const el = G.state === 'play' ? now() - G.startTs : G.elapsed;
  const N = G.w * G.h, fl = new Uint8Array(N), q = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (G.mark[i] === 1) fl[i] = 1; else if (G.mark[i] === 2) q[i] = 1; }
  store.set(KEYS.save, { v: 1, lv: G.lv, ng: G.ng, daily: G.daily, w: G.w, h: G.h, n: G.n, mines: MSE.packBits(G.B.mine), open: MSE.packBits(G.open), fl: MSE.packBits(fl), q: MSE.packBits(q),
    el: Math.round(el), clicks: G.clicks, chords: G.chords, hints: G.hints, practice: G.practice, replay: G.replay, first: G.first, usedFlags: G.usedFlags,
    sc: G.sprintCount, sa: Math.round(G.sprintAcc), sb: G.sprintBbbv, scl: G.sprintClicks, at: Date.now() });
}
function loadSave() {
  const o = asObj(store.get(KEYS.save, null));
  if (o.v !== 1 || !['easy', 'medium', 'hard', 'custom', 'daily', 'sprint'].includes(o.lv)) return null;
  if (o.between) {
    if (o.lv !== 'sprint' || !Number.isInteger(o.sc) || o.sc < 1 || o.sc > 2) return null;
    return { o, between: true, op: 0 };
  }
  const L = MSE.LIMITS;
  if (![o.w, o.h, o.n].every(Number.isInteger) || o.w < L.wMin || o.h < L.hMin || o.w > L.wMax || o.h > L.hMax || o.n < 1 || o.n > MSE.maxMines(o.w, o.h)) return null;
  const N = o.w * o.h;
  const mine = typeof o.mines === 'string' ? MSE.unpackBits(o.mines, N) : null, open = typeof o.open === 'string' ? MSE.unpackBits(o.open, N) : null;
  const fl = typeof o.fl === 'string' ? MSE.unpackBits(o.fl, N) : null, q = typeof o.q === 'string' ? MSE.unpackBits(o.q, N) : null;
  if (!mine || !open || !fl || !q) return null;
  let n = 0, op = 0;
  for (let i = 0; i < N; i++) { n += mine[i]; if (open[i]) { if (mine[i]) return null; op++; } }
  if (n !== o.n || op === 0 || op >= N - n) return null;
  return { o, mine, open, fl, q, op, stale: o.lv === 'daily' && o.daily !== dateKey(new Date()) };
}
// вчерашнее поле дня не продолжить — засчитать поражение и убрать
function dropStaleSave() {
  const s = loadSave();
  if (s && s.stale) {
    if (!s.o.practice && !s.o.replay) { const r = rec('daily'); r.g++; r.cur = 0; stats.total.games++; saveStats(); }
    store.del(KEYS.save);
  }
}
function resumeSave() {
  const s = loadSave(); if (!s || s.stale) { dropStaleSave(); store.del(KEYS.save); refreshMenu(); return; }
  const o = s.o;
  if (s.between) {                                   // забег: следующее поле
    G.sprintCount = o.sc; G.sprintAcc = Math.max(0, o.sa | 0); G.sprintBbbv = Math.max(0, o.sb | 0); G.sprintClicks = Math.max(0, o.scl | 0);
    G.hints = Math.max(0, o.hints | 0); G.practice = !!o.practice;
    const ng = settings.noGuess; settings.noGuess = !!o.ng;
    startGame('sprint', { keepSprint: true });
    settings.noGuess = ng;
    return;
  }
  startGame(o.lv === 'sprint' ? 'sprint' : o.lv, { replay: { B: MSE.makeBoard(o.w, o.h, s.mine), w: o.w, h: o.h, n: o.n, ng: !!o.ng, first: -1 } });
  G.lv = o.lv; G.sprint = o.lv === 'sprint'; G.daily = o.lv === 'daily' ? o.daily : ''; G.ng = !!o.ng; G.key = keyOf(o.lv, G.ng);
  G.replay = !!o.replay; G.practice = !!o.practice; G.startCell = -1;
  G.open = s.open; G.opened = s.op; G.flags = 0;
  for (let i = 0; i < o.w * o.h; i++) { G.mark[i] = G.open[i] ? 0 : s.fl[i] ? 1 : s.q[i] ? 2 : 0; if (G.mark[i] === 1) G.flags++; }
  G.first = Number.isInteger(o.first) ? o.first : -1;
  G.clicks = o.clicks | 0; G.chords = o.chords | 0; G.hints = o.hints | 0; G.usedFlags = !!o.usedFlags;
  G.sprintCount = clamp(o.sc | 0, 0, 2); G.sprintAcc = Math.max(0, o.sa | 0); G.sprintBbbv = Math.max(0, o.sb | 0); G.sprintClicks = Math.max(0, o.scl | 0);
  G.bbbv = MSE.bbbv(G.B); G.elapsed = Math.max(0, o.el | 0);
  G.state = 'paused'; G.pausedFrom = 'play';
  updateHud(true); layout(true); dirty = true;
  $('#pause-info').textContent = `${levelName(G.lv)}${G.ng ? ' · без угадывания' : ''} · ${G.w}×${G.h} · ${fmtT(G.elapsed + G.sprintAcc)}`;
  openOv('ov-pause');
}
$('#btn-continue').addEventListener('click', () => { sfx.click(); resumeSave(); });
