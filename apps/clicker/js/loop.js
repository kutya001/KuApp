'use strict';
/* ═══ Ввод тапа: pointerdown (мгновенно, каждый палец — отдельный тап), Enter/пробел без автоповтора.
 * «Хвостовой» click после указателя/клавиши не считаем; одиночный click (экранный диктор) — тап. ═══ */
const limiter = CE.limiter(CE.TAP_MAX, CE.TAP_WIN);
function bindTap(btn, onTap) {
  let lastInput = -1e9;
  const center = () => { const r = btn.getBoundingClientRect(); onTap(r.left + r.width / 2, r.top + r.height * 0.3); };
  btn.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    lastInput = nowMs();
    onTap(e.clientX, e.clientY);
  });
  ['pointerup', 'pointercancel'].forEach(t => btn.addEventListener(t, () => { lastInput = nowMs(); }));
  btn.addEventListener('keydown', e => {
    if (e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.code !== 'Space') return;
    e.preventDefault(); e.stopPropagation();
    lastInput = nowMs();
    if (!e.repeat) center();
  });
  btn.addEventListener('keyup', e => { if (e.code === 'Space') { e.preventDefault(); lastInput = nowMs(); } });
  btn.addEventListener('click', () => { if (nowMs() - lastInput > 700) center(); });
  btn.addEventListener('contextmenu', e => e.preventDefault());
  return center;
}
let capShownAt = 0;
/* засчитать тап (если позволяет темп): очки, энергия, эффекты; возвращает прибавку или 0 */
function doTap(x, y, btn) {
  const t = nowMs();
  if (!limiter.allow(t)) {
    S.stats.cut++;
    capShownAt = t;
    return 0;
  }
  const gain = CE.tap(S, D);
  const tps = limiter.rate(t);
  if (tps > S.stats.bestTps) S.stats.bestTps = tps;
  const z = zoneOf(btn || $('tap'));
  fxFloat(x + (Math.random() - 0.5) * Math.min(60, z.w * 0.4), y, gain, S.ev.drink > 0 ? '#51f58b' : '#ffd60a', z);
  fxBurst(x, y, 5, null, z);
  sfx.tap(); vib(6, 70);
  if (btn) { btn.classList.remove('hit'); void btn.offsetWidth; btn.classList.add('hit'); }
  renderTop();
  return gain;
}
const tapCenter = bindTap($('tap'), (x, y) => { if (screen === 'game' && !anyOverlay()) doTap(x, y, $('tap')); });
const ctapCenter = bindTap($('ctap'), (x, y) => compTap(x, y));

/* ═══ Цикл: экономика — фиксированными шагами 0,1 с по реальному времени (не зависит от частоты кадров);
 * отрисовка — по кадрам. Пауза между кадрами дольше 5 с (устройство «уснуло») — как офлайн. ═══ */
let lastFrame = nowMs(), acc = 0, lastShop = 0, lastSec = 0, hiddenAt = null;
const isActive = () => !document.hidden && screen === 'game' && !anyOverlay();
function pump(t) {
  const dt = t - lastFrame;
  if (!(dt > 0)) return;          // метка кадра может быть чуть раньше вызова из таймера — не считаем дважды
  lastFrame = t;
  if (dt > 5000) { catchUp(dt / 1000); return; }
  acc += dt;
  let n = 0;
  while (acc >= CE.TICK * 1000 && n < 60) { tick(); acc -= CE.TICK * 1000; n++; }
  if (acc > 1000) acc = 0;
}
function tick() {
  refresh();
  const out = CE.step(S, D, CE.TICK, isActive(), Math.random);
  if (out.spawned) { sfx.bubble(); vib(15); }
  if (out.missed) removeBubble(true);
  if (C) compTick(CE.TICK);
  afterGain();
  const t = nowMs();
  if (t - lastSec > 1000) { lastSec = t; checkAch(); }
}
function frame(t) {
  pump(t);
  const dt = Math.min(0.05, (t - (frame.prev || t)) / 1000);
  frame.prev = t;
  if (!document.hidden) {
    if (screen === 'game') { renderTop(); renderBubble(); if (t - lastShop > 250) { lastShop = t; renderShop(); } }
    else if (screen === 'comp') renderComp();
    else if (t - lastShop > 1000) { lastShop = t; renderMenu(); }      // меню: очки и доход обновляются раз в секунду
    fxDraw(dt);
  }
  requestAnimationFrame(frame);
}
// запасной «мотор» экономики, если браузер придерживает кадры, а вкладка видна
setInterval(() => { if (!document.hidden) pump(nowMs()); }, 1000);

/* доход за паузу без кадров / скрытую вкладку — по правилам офлайн-дохода */
function catchUp(sec) {
  refresh();
  const r = CE.offline(S, D, Date.now(), sec);
  afterGain();
  if (r.back > 60) queueToast('⏰ Часы устройства переведены назад — офлайн-доход за это время не начислен', 'bad', 3600);
  else if (r.gain > 0 && r.sec >= CE.OFF_SHOW && screen !== 'comp') showOffline(r);   // в турнире — без окна, только тост
  else if (r.gain > 0 && r.sec >= 5) queueToast(`🌙 +${F(r.gain)} за ${CE.dur(r.sec)} без вас (${Math.round(r.rate * 100)} %)`, 'good');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = { perf: nowMs() };
    if (C && C.phase !== 'done' && !C.paused) pauseComp(true);
    saveNow();
  } else {
    const t = nowMs();
    const away = hiddenAt ? (t - hiddenAt.perf) / 1000 : 0;
    hiddenAt = null;
    lastFrame = t; acc = 0;
    if (away > 0.5) catchUp(away);
  }
});
window.addEventListener('pagehide', () => saveNow());
setInterval(() => { if (!document.hidden) saveNow(); }, 5000);

/* после любого начисления: звания (окно с наградами) */
const rankQueue = [];
function afterGain() {
  const pr = CE.promote(S);
  if (!pr.length) return;
  refresh();
  pr.forEach(p => rankQueue.push(p));
  if (!pending.includes(showRank)) pending.push(showRank);
  if (screen === 'game') setTimeout(flushPending, 50);
  saveNow();
}
