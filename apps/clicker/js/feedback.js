'use strict';
/* ═══ Звук и вибрация ═══ */
let audioCtx = null, lastTapSnd = 0, lastVib = 0;
// звук и вибрация — только после первого касания/клавиши (иначе браузер ругается в консоли)
const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
function tone(f, d, type, v, delay) {
  if (!settings.sound || !activated()) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const c = audioCtx, o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + (delay || 0);
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(v || 0.04, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + d + 0.02);
  } catch (e) {}
}
const sfx = {
  tap: () => { const t = nowMs(); if (t - lastTapSnd < 55) return; lastTapSnd = t; tone(420 + Math.random() * 90, 0.045, 'triangle', 0.035); },
  buy: () => { tone(660, 0.07, 'sine', 0.05); tone(990, 0.09, 'sine', 0.045, 0.06); },
  nope: () => tone(150, 0.12, 'square', 0.035),
  click: () => tone(520, 0.035, 'sine', 0.025),
  bubble: () => [880, 1175].forEach((f, i) => tone(f, 0.09, 'sine', 0.035, i * 0.07)),
  catch: () => [784, 988, 1319].forEach((f, i) => tone(f, 0.1, 'triangle', 0.05, i * 0.06)),
  rank: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.14, 'square', 0.04, i * 0.09)),
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, i * 0.09)),
  beep: hi => tone(hi ? 1046 : 660, hi ? 0.25 : 0.12, 'square', 0.045),
  win: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.12, 'square', 0.045, i * 0.08)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.16, 'triangle', 0.05, i * 0.12)),
  season: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.05, i * 0.1))
};
function vib(p, throttle) {
  if (!settings.vib || !navigator.vibrate || !activated()) return;
  const t = nowMs();
  if (throttle && t - lastVib < throttle) return;
  lastVib = t;
  try { navigator.vibrate(p); } catch (e) {}
}

/* ═══ Тосты: не перехватывают нажатия (pointer-events: none) и не закрывают главное:
 * на тренировке — над строкой показателей под кругом атлета (в колонке тренировки, не на магазине и не на счёте),
 * в турнире — под строкой целей (не на дорожках и не на кнопке), при открытом окне — сверху экрана
 * (главная кнопка окна — внизу карточки), в меню — внизу, как обычно. ═══ */
const toast = (m, k, ms) => { if (window.KuArcade) { KuArcade.toast(m, k, ms); placeToast(); } };
function placeToast() {
  const el = document.querySelector('.ku-toast');
  if (!el) return;
  const s = el.style;
  s.top = s.bottom = s.left = s.maxWidth = '';
  el.classList.remove('top');
  if (anyOverlay()) { el.classList.add('top'); return; }
  let box, anchor;
  if (screen === 'game') { box = $('hero'); anchor = document.querySelector('#hero .ku-hud'); }
  else if (screen === 'comp') { box = $('lanes'); anchor = $('c-goal'); }
  else return;
  const b = box.getBoundingClientRect(), a = anchor.getBoundingClientRect();
  if (!b.width || !a.height) return;
  s.left = Math.round(b.left + b.width / 2) + 'px';
  s.maxWidth = Math.round(Math.max(220, b.width - 12)) + 'px';
  const h = el.offsetHeight;
  let top, lo, hi;
  if (screen === 'game') {
    const sh = $('branch').getBoundingClientRect(), tb = $('tap').getBoundingClientRect();
    hi = (sh.top > a.bottom - 1 ? sh.top : window.innerHeight) - 6 - h;   // в портрете магазин — под тренировкой
    lo = tb.bottom + 2;                                                    // не на кругу атлета
    top = a.top + a.height / 2 - h / 2;
  } else {
    // турнир: под строкой целей; кнопка тапа ниже (портрет) или сбоку (альбом) — не заходим ни на неё, ни на дорожки
    const tb = $('ctap').getBoundingClientRect(), hdr = document.querySelector('#screen-comp .ku-top').getBoundingClientRect();
    lo = a.bottom + 4;
    hi = (tb.top > a.bottom ? tb.top : window.innerHeight) - 6 - h;
    if (lo > hi) {                                        // под целями не помещается — над дорожками
      const above = b.top - 6 - h;
      if (above >= hdr.bottom + 2) { s.top = Math.round(above) + 'px'; s.bottom = 'auto'; return; }
    }
    top = lo;
  }
  top = Math.min(Math.max(top, lo), hi);                 // места мало — важнее не закрыть магазин/кнопку
  s.top = Math.max(4, Math.round(top)) + 'px';
  s.bottom = 'auto';
}
const toastQ = [];
let toastBusy = 0;
function queueToast(m, k, ms) { toastQ.push([m, k, ms || 2600]); if (!toastBusy) nextToast(); }
function nextToast() {
  const t = toastQ.shift();
  if (!t) { toastBusy = 0; return; }
  toast(t[0], t[1], t[2]);
  toastBusy = setTimeout(nextToast, t[2] + 200);
}
