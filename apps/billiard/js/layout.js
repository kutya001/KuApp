'use strict';
// === РАЗМЕР И ОРИЕНТАЦИЯ ===
// Холст = CSS-размер × devicePixelRatio. В портретном экране стол повёрнут вертикально (дом — внизу).
// На телефоне (короткая сторона экрана ≤ 560 px) — компактный режим: стол почти на весь экран,
// на экране только управление, счёт одной строкой и кнопка меню; панели игроков и настройки — в меню партии.
let compact = false, powerHoriz = false;
function placeHud(inMenu) {
  const hud = document.querySelector('.bl-hud'), slot = $('hud-slot');
  if (inMenu) { if (hud.parentNode !== slot) slot.appendChild(hud); }
  else if (hud.parentNode !== gameScreen) gameScreen.insertBefore(hud, $('play'));
}
function setCanvasSize(cssW, cssH) {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  scale = (vertical ? cssH : cssW) / FULL_W;
  V3.resize(cssW, cssH);
  requestAnimationFrame(paintRoom);                        // комната вокруг стола — когда он встал на место
}
// высота блока управления: элементы сетки стоят в разных строках
function spanH(ids) {
  let top = Infinity, bot = -Infinity;
  for (const id of ids) {
    const el = $(id); if (!el) continue;
    const r = el.getBoundingClientRect(); if (!r.height) continue;
    top = Math.min(top, r.top); bot = Math.max(bot, r.bottom);
  }
  return bot > top ? bot - top : 0;
}
function layout() {
  const play = $('play');
  if (!gameScreen.classList.contains('active')) return;    // экран игры скрыт
  const vw = window.innerWidth, vh = window.innerHeight;
  compact = Math.min(vw, vh) <= 560;
  gameScreen.classList.toggle('compact', compact);
  placeHud(compact);
  powerSlider.style.height = '';
  if (compact) {
    const GAP = 6;
    vertical = vh >= vw;
    play.className = vertical ? 'cv' : 'ch';
    play.classList.toggle('btnmode', shootByButton);
    powerHoriz = vertical;
    powerSlider.classList.toggle('h', powerHoriz);
    powerSlider.classList.toggle('ends', shootByButton);     // «−» и «+» — на концах шкалы
    const W = play.clientWidth, H = play.clientHeight;
    let long;
    if (vertical) {          // сверху счёт и меню, снизу винт | прицел + сила, стол — всё остальное
      const barH = $('mini-bar').offsetHeight;
      const dockH = spanH(['spin-box', 'aim-box', 'power-box', 'power-minus', 'power-plus', 'btn-shoot']);
      long = Math.min(H - barH - dockH - 2 * GAP, W * FULL_W / FULL_H);
    } else {                 // слева сила (под кнопкой «←» платформы), справа счёт, меню, винт и прицел
      long = Math.min(W - 58 - 104 - 2 * GAP, H * FULL_W / FULL_H);
    }
    long = Math.floor(Math.max(200, long));
    const cssW = vertical ? Math.floor(long * FULL_H / FULL_W) : long, cssH = vertical ? long : Math.floor(long * FULL_H / FULL_W);
    setCanvasSize(cssW, cssH);
    // боком шкала силы — на всю высоту экрана ниже кнопки «←» платформы (а не по высоте стола)
    if (!vertical) powerSlider.style.height = Math.max(120, H - 66) + 'px';
    setPowerUI(gameState.aimPower || 0);
    return;
  }
  powerHoriz = false; powerSlider.classList.remove('h', 'ends');
  const FRAME = 16, GAP = 10;                            // рамка .ku-board: padding 7 + border 1
  const pw = $('power-box').offsetWidth || 44;
  const W = play.clientWidth, H = play.clientHeight;
  play.className = 'vert'; play.classList.toggle('btnmode', shootByButton);
  const dockH = $('dock').offsetHeight;
  const vLong = Math.min(H - dockH - GAP - FRAME, (W - pw - GAP - FRAME) * FULL_W / FULL_H);
  play.className = 'horz'; play.classList.toggle('btnmode', shootByButton);
  const dockW = $('dock').offsetWidth;
  const hLong = Math.min(W - pw - dockW - 2 * GAP - FRAME, (H - FRAME) * FULL_W / FULL_H);
  vertical = vLong > hLong * 1.04;
  play.className = vertical ? 'vert' : 'horz'; play.classList.toggle('btnmode', shootByButton);
  const long = Math.max(200, Math.min(vertical ? vLong : hLong, 1500));
  const cssW = Math.round(vertical ? long * FULL_H / FULL_W : long);
  const cssH = Math.round(vertical ? long : long * FULL_H / FULL_W);
  setCanvasSize(cssW, cssH);
  powerSlider.style.height = Math.max(90, Math.min(cssH + FRAME - 46, 320)) + 'px';
  setPowerUI(gameState.aimPower || 0);
}
function resize() { layout(); paintHero(); }

// Новая партия: kind — вид пирамиды ('free' | 'moscow'), breaker — кто разбивает (1 | 2).
// Разбой — жёлтым битком с руки из дома.
function initGame(kind, breaker) {
  layout(); balls = []; falling = [];
  const g = gameState;
  Object.assign(g, {
    kind: kind === 'moscow' || kind === 'free' ? kind : menuKind,
    score1: 0, score2: 0, pocketed1: [], pocketed2: [], currentPlayer: 1,
    aimAngle: 0, aimPower: 0, ballsMoving: false, hitOccurred: false,
    phase: 'place', hand: null, breakShot: false, pick: null, choice: null, offender: 0,
    breaker: breaker === 2 ? 2 : 1, cueOff: false, verdict: null, shotSeq: 0, seq: 0, hist: [], stroke: null
  });
  aiReset(); trainHist.length = 0;
  physAcc = 0; referee = null; pendingShot = null; lastShot = null; shownShot = 0; histSeen = 0;
  balls.push(new Ball(HOUSE_X * 0.8, TABLE_H / 2, 0));
  for (let n = 1; n <= 15; n++) balls.push(new Ball(0, 0, n));
  // пирамида: вершина на задней отметке, основание — к короткому борту; шары почти вплотную
  rackBalls(balls.slice(1));
  previewCache.key = '';
  enterBreak(g.breaker);
  resetSpin(); setPowerUI(0); closeChoice();
  updateTitle(); updateHUD(); setStatus(phaseStatus()); netStatus();
}
