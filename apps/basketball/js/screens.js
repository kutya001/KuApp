'use strict';
/* ═══ ЭКРАНЫ И ОКНА ═══ */
const canvas = $('c');
const R = BBRender.create(canvas);
R.skin = skinId;
let state = 'menu';            // menu | play | pause | over
let G = null;                  // текущая партия
let modalReturn = null;

function showScreen(name) {
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  if (name === 'menu') refreshMenu();
}
const openOv = id => { clearAchToasts(); $(id).classList.add('open'); };
const closeOv = id => $(id).classList.remove('open');
function openModal(id, from) { modalReturn = from || null; if (from) closeOv(from); openOv(id); }
function closeModal(id) { closeOv(id); if (modalReturn) { openOv(modalReturn); modalReturn = null; } }
function closeAll() { $$('.ku-overlay.open').forEach(o => { if (!o.classList.contains('ku-dialog')) o.classList.remove('open'); }); modalReturn = null; }

function refreshMenu() {
  const beaten = beatenCount(), st = starsTotal(), max = LEVELS.length * 3;
  $('best-campaign').textContent = beaten >= LEVELS.length ? `Кампания пройдена · ★ ${st}/${max}` : `Уровень ${LEVELS[nextLevelIdx()].id} из ${LEVELS.length} · ★ ${st}/${max}`;
  $('best-survival').textContent = 'Рекорд: ' + stats.modes.survival.best;
  $('best-timed').textContent = '60 с · рекорд ' + stats.modes.timed.best;
  $('best-three').textContent = `5 стоек × 5 мячей · рекорд ${stats.modes.three.best}/${LV.maxThree()}`;
  const shots = tot('shots'), hits = tot('hits');
  $('menu-stats').textContent = shots ? `Бросков: ${shots} • Попаданий: ${hits} (${pct(hits, shots)}%) • Чистых: ${tot('clean')} • Лучшая серия: ${maxStreak()}`
    : 'Пройдено уровней: 0 • Сыграй первый бросок!';
}

/* ═══ РАЗМЕР ПОЛЯ ═══ */
function layout() {
  const st = $('stage');
  const sw = st.clientWidth, sh = st.clientHeight;
  if (!sw || !sh) return false;
  let w = sw - 16, h = sh - 16;
  if (w < h) h = Math.min(h, Math.round(w * 1.75));             // портрет: не слишком вытянутое поле
  else w = Math.min(w, Math.round(h * 2.3));                     // альбом: не растягиваем в ширину
  w = Math.max(200, Math.floor(w)); h = Math.max(160, Math.floor(h));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (w !== R.W || h !== R.H || dpr !== R.DPR || canvas.width !== Math.round(w * dpr)) R.resize(w, h, dpr);
  if (G && G.world) R.fit(R.roiFor(G.world, G.mode === 'three'), true);
  return true;
}
// выбор графики: перерисовать сразу, в том числе под паузой
window.addEventListener('ku-art', () => { R.setArt(); if (G && $('screen-game').classList.contains('active')) render(); });
let resizeQ = false;
window.addEventListener('resize', () => {
  if (resizeQ) return;
  resizeQ = true;
  requestAnimationFrame(() => {
    resizeQ = false;
    if (!$('screen-game').classList.contains('active')) return;
    cancelAim();
    if (layout() && G && state !== 'play') render();
  });
});
