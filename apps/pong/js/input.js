'use strict';
/* ═══ Раскладка: поле стоя или лёжа, во всю свободную площадь ═══ */
function decideOrient() {
  if (settings.orient === 'v' || settings.orient === 'h') return settings.orient;
  const vw = window.innerWidth, vh = window.innerHeight;
  const head = 64, hud = 60;
  const sV = Math.min((vw - 36) / FW, (vh - head - hud - 30) / FL);
  const short = vh <= 560;
  const sH = short ? Math.min((vw - 36 - 2 * 120) / FL, (vh - head - 24) / FW) : Math.min((vw - 36) / FL, (vh - head - hud - 30) / FW);
  return sH > sV * 1.08 ? 'h' : 'v';
}
function layout() {
  if (curScreen !== 'game' || !S) return;
  const sg = $('screen-game'), stage = $('stage');
  const o = decideOrient();
  const side = o === 'h' && window.innerHeight <= 560;
  sg.classList.toggle('lay-h', o === 'h'); sg.classList.toggle('lay-v', o === 'v'); sg.classList.toggle('side', side);
  const sw = stage.clientWidth, sh = stage.clientHeight;
  if (!sw || !sh) return;
  let aw, ah;
  if (side) {
    const cw = Math.max($('hud-0').offsetWidth, $('hud-mid').offsetWidth, $('hud-1').offsetWidth, 96);
    aw = sw - 2 * (cw + 10) - 16; ah = sh - 16;
  } else {
    aw = sw - 16; ah = sh - $('hud').offsetHeight - 8 - 16;
  }
  const fw = o === 'v' ? FW : FL, fh = o === 'v' ? FL : FW;
  const s = Math.max(0.3, Math.min(aw / fw, ah / fh, 1.75));
  Render.setLayout(o, s, Math.min(2, window.devicePixelRatio || 1));
  stage.classList.toggle('mid', !side && ah - fh * s > sh * 0.3);
}
let layoutRaf = 0;
const queueLayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); };
window.addEventListener('resize', queueLayout);
if (window.ResizeObserver) new ResizeObserver(queueLayout).observe($('stage'));

/* ═══ Ввод ═══ */
const P1_NEG = ['KeyW', 'KeyA'], P1_POS = ['KeyS', 'KeyD'], P2_NEG = ['ArrowUp', 'ArrowLeft'], P2_POS = ['ArrowDown', 'ArrowRight'];
const GAME_KEYS = new Set([...P1_NEG, ...P1_POS, ...P2_NEG, ...P2_POS]);
const keyDir = (neg, pos) => Math.sign(pos.filter(c => keys.has(c)).length - neg.filter(c => keys.has(c)).length);
function applyKeys() {
  const W = S.world;
  if (S.mode === 'duo') {
    W.setKeys(0, keyDir(P1_NEG, P1_POS), settings.sens);
    W.setKeys(1, keyDir(P2_NEG, P2_POS), settings.sens);
  } else W.setKeys(0, Math.sign(keyDir(P1_NEG, P1_POS) + keyDir(P2_NEG, P2_POS)), settings.sens);
}
// подача с клавиатуры/мыши: в одиночных режимах — вы, вдвоём — тот, чья подача
function serveBy(side) {
  if (!S || paused || S.ended) return;
  const W = S.world;
  if (W.phase !== 'serve') return;
  const s = side == null ? W.pt.server : side;
  W.requestServe(s);
}
window.addEventListener('keydown', e => {
  if (document.querySelector('.ku-dialog')) return;
  const c = e.code;
  if (c === 'Escape' || c === 'KeyP') {
    if (e.repeat) return;
    const modal = ['ov-rules', 'ov-settings', 'ov-stats', 'ov-ach', 'ov-history', 'ov-setup', 'ov-tour', 'ov-levels'].find(isOpen);
    if (modal) { if (c === 'Escape') { e.preventDefault(); closeModal(modal); } return; }
    if (curScreen !== 'game' || !S) return;
    e.preventDefault();
    if (paused) resume(); else if (!S.ended) pause();
    return;
  }
  if (curScreen !== 'game' || !S || paused || S.ended || anyOverlay()) return;
  if (GAME_KEYS.has(c)) { keys.add(c); e.preventDefault(); }
  if (c === 'Space' || c === 'Enter' || c === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) serveBy(S.mode === 'duo' ? null : 0); }
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// экран → поле (с учётом поворота); точки вне поля продолжаются за край
function screenToField(cx, cy) {
  const r = $('cv').getBoundingClientRect();
  return Render.toField(cx - r.left, cy - r.top);
}
function steer(side, gx) {
  const x = FW / 2 + (gx - FW / 2) * settings.sens;
  S.world.setTarget(side, x);
}
const gameEl = $('screen-game');
function touchSide(gy) { return S.mode === 'duo' ? (gy > FL / 2 ? 0 : 1) : 0; }
gameEl.addEventListener('touchstart', e => {
  if (!S || paused || S.ended || anyOverlay()) return;
  if (e.target.closest && e.target.closest('button')) return;
  e.preventDefault();
  AudioSys.init();
  for (const t of e.changedTouches) {
    const [gx, gy] = screenToField(t.clientX, t.clientY);
    const side = touchSide(gy);
    touches.set(t.identifier, { side, x: t.clientX, y: t.clientY, t: performance.now(), moved: 0 });
    steer(side, gx);
  }
}, { passive: false });
gameEl.addEventListener('touchmove', e => {
  if (!S || paused || S.ended) return;
  e.preventDefault();
  for (const t of e.changedTouches) {
    const rec = touches.get(t.identifier);
    if (!rec) continue;
    rec.moved = Math.max(rec.moved, Math.hypot(t.clientX - rec.x, t.clientY - rec.y));
    const [gx] = screenToField(t.clientX, t.clientY);
    steer(rec.side, gx);
  }
}, { passive: false });
const touchEnd = e => {
  for (const t of e.changedTouches) {
    const rec = touches.get(t.identifier);
    if (!rec) continue;
    touches.delete(t.identifier);
    // быстрый тап без движения — подача (своя сторона)
    if (e.type === 'touchend' && performance.now() - rec.t < 320 && rec.moved < 16) serveBy(rec.side);
  }
};
gameEl.addEventListener('touchend', touchEnd);
gameEl.addEventListener('touchcancel', touchEnd);
gameEl.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || !S || paused || S.ended || S.mode === 'duo') return;
  const [gx] = screenToField(e.clientX, e.clientY);
  steer(0, gx);
});
gameEl.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch' || e.button !== 0 || !S || paused || S.ended) return;
  if (e.target.closest && e.target.closest('button')) return;
  AudioSys.init();
  serveBy(S.mode === 'duo' ? null : 0);
});
