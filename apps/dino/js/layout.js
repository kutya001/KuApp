'use strict';
/* ═══ Экран, раскладка, HUD ═══ */
function showScreen(name) {
  screen = name;
  $('#screen-menu').classList.toggle('active', name === 'menu');
  $('#screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') refreshMenu();
}

let layoutPending = 0;
function layout() {
  if (screen !== 'game') return;
  const vw = window.innerWidth, vh = window.innerHeight;
  const portrait = vh > vw * 1.15, short = vh < 520;
  const pads = touchUI() && settings.ctl !== 'swipe', cl = document.body.classList;
  cl.toggle('portrait', portrait); cl.toggle('short', short);
  cl.toggle('pads', pads); cl.toggle('low', settings.ctl === 'low'); cl.toggle('swap', settings.swap);
  $('#zones').classList.toggle('ku-night', short && !R.orig);        // лёжа кнопки лежат на тёмном поле — светлый текст во всех темах
  $('#hud').classList.toggle('dn-hide', R.orig && !(G && G.mode === 'practice'));   // счёт — крупными цифрами на самом поле
  // телефон стоя: кнопки под полем, высота — четверть экрана
  const padH = portrait && pads ? Math.round(Math.max(120, Math.min(240, vh * (settings.ctl === 'low' ? 0.2 : 0.27)))) : 0;
  document.body.style.setProperty('--pad-h', padH + 'px');
  // размеры — по раскладке (offset*), а не getBoundingClientRect: экран въезжает анимацией со сдвигом
  const stage = $('#stage');
  const pb = $('#pbar'), hint = $('#g-hint');
  const pbH = pb.offsetParent ? pb.offsetHeight + 8 : 0, hH = hint.offsetParent ? hint.offsetHeight + 8 : 0;
  const frame = short || portrait ? 0 : R.orig ? 2 : 16;             // рамка .ku-board: padding + border
  const availW = Math.max(200, stage.clientWidth - frame);
  const availH = Math.max(120, stage.clientHeight - (padH ? padH + 10 : 0) - pbH - hH - frame);
  // телефон стоя: крупный план (видно 380 из 600 единиц мира), камера отъезжает с ростом скорости;
  // лёжа поле во весь экран, под землёй — запас для больших пальцев, чтобы они не закрывали динозавра
  const f = R.fit(availW, availH, short ? 2.2 : 1.6, portrait ? (R.orig ? 470 : 400) : short ? 400 : 240, portrait ? 380 : 0);
  const under = short && touchUI() ? Math.max(28, Math.min(72, f.h / f.s - 176)) : 28;
  R.resize($('#cv'), f.w, f.h, window.devicePixelRatio || 1, f.visW, under);
  R.safeR = short ? vw - $('#btn-pause').getBoundingClientRect().left : 0;       // цифры счёта — левее кнопки паузы
  pb.style.width = (f.w + frame) + 'px';
  document.body.style.setProperty('--under', Math.round(under * f.s) + 'px');
  needDraw = true;
  if (G) draw(phase === 'pause' || phase === 'countdown' ? lastAlpha : 1);
}
window.addEventListener('resize', () => { cancelAnimationFrame(layoutPending); layoutPending = requestAnimationFrame(layout); });

let hud = {};
function updateHud(force) {
  if (!G) return;
  const set = (k, v, sel) => { if (force || hud[k] !== v) { hud[k] = v; $(sel).textContent = v; } };
  set('score', fmt(G.score), '#hud-score');
  let best;
  if (G.mode === 'practice') best = fmt(G.st.hits);
  else if (G.mode === 'daily') best = run.counted ? fmt(G.score) : fmt(daily.done[run.day] || 0);
  else best = fmt(Math.max(stats.by[G.mode].best, run.done ? 0 : G.score));
  set('best', best, '#hud-best');
  const sp = '×' + E.speedMul(G.speed).toFixed(1);
  set('speed', sp, '#hud-speed');
  if (force || hud.max !== (G.speed >= G.cfg.max)) { hud.max = G.speed >= G.cfg.max; $('#hud-speed').classList.toggle('max', hud.max && G.mode !== 'practice'); }
  const pr = G.score % 100;
  if (force || hud.pr !== pr) { hud.pr = pr; $('#pbar-fill').style.width = pr + '%'; }
  if (R.orig) { set('sub', (G.nightT >= 0 ? 'НОЧЬ ' + G.night : 'ДЕНЬ ' + (G.night + 1)) + ' · ×' + E.speedMul(G.speed).toFixed(1), '#g-sub'); return; }
  const sub = TH.THEMES[E.theme(G)].name.toUpperCase() + ' · ЭПОХА ' + TH.ERA[E.era(G)] + (G.nightT >= 0 ? ' · НОЧЬ' : '');
  set('sub', sub, '#g-sub');
}
function popHud(sel) { const el = $(sel); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }

let bannerTimer = 0;
function banner(text, color) {
  const b = $('#banner');
  b.textContent = text; b.style.color = color || '';
  b.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.remove('show'), 1800);
}
function floatText(wx, wy, text, color) {
  if (settings.reduce) return;
  const cv = $('#cv'), [x, y] = R.worldToCss(wx, wy);
  const el = document.createElement('div');
  el.className = 'float'; el.textContent = text; el.style.color = color || '';
  el.style.left = (cv.offsetLeft + x) + 'px'; el.style.top = (cv.offsetTop + y) + 'px';
  $('#board').appendChild(el);
  setTimeout(() => el.remove(), 950);
}

/* ═══ Цикл ═══ */
let lastFrame = 0;
let lastAlpha = 1;             // доля тика последнего кадра забега: на паузе и отсчёте картинка стоит ровно там же
function draw(alpha) {
  const best = G.mode === 'practice' ? 0 : G.mode === 'daily' ? daily.done[run.day] || 0 : stats.by[G.mode].best;
  R.frame(G, { best, skin: settings.skin, alpha, t: now(), reduce: settings.reduce, boxes: G.mode === 'practice' && settings.pr.boxes, shake, hitFlash, flash: dieFlash, phase });
  if (R.orig) document.body.classList.toggle('dn-night', G.nightK >= 0.5);
}
function loop(t) {
  requestAnimationFrame(loop);
  const dt = lastFrame ? Math.min(100, t - lastFrame) : 16.7;
  lastFrame = t;
  if (screen === 'game' && G) {
    let alpha = 1;
    if (phase === 'run') {
      alpha = lastAlpha = drv.advance(t).alpha;
      needDraw = true;
    } else if (phase === 'countdown') {
      alpha = lastAlpha;
      const left = cdEnd - t;
      if (left <= 0) { phase = 'run'; $('#center').innerHTML = ''; drv.resume(t - lastAlpha * E.TICK_MS); countdownDone(); sfx.go(); }
      else {
        const n = String(Math.ceil(left / (COUNTDOWN / 3)));
        if ($('#center').dataset.n !== n) { $('#center').dataset.n = n; $('#center').innerHTML = `<div class="big">${n}</div>`; }
      }
      needDraw = true;
    } else if (phase === 'ready') needDraw = true;     // динозавр моргает
    if (shake > 0) { shake = Math.max(0, shake - dt / 380); needDraw = true; }
    if (dieFlash > 0) { dieFlash = Math.max(0, dieFlash - dt / 260); needDraw = true; }
    if (hitFlash > 0) { hitFlash = Math.max(0, hitFlash - dt / 300); needDraw = true; }
    R.stepParts(dt);
    if (needDraw || phase === 'dead') { draw(alpha); needDraw = false; }
    if (phase === 'run' || phase === 'dead') updateHud();
  } else if (screen === 'menu') menuPreview(t);
}

let prevT = 0;
function menuPreview(t) {
  if (settings.reduce && prevT) return;
  if (t - prevT < 33) return;                      // превью — 30 кадров в секунду хватает
  prevT = t;
  const cv = $('#menu-dino');
  if (!cv.offsetParent) return;
  R.preview(cv, settings.skin, settings.reduce ? 0 : t, { run: !settings.reduce, theme: settings.theme });
}

/* Графика «Оригинальная / Неон» и смена темы оформления: перечитать и перерисовать */
function applyArt() {
  R.orig = !window.KuTheme || !KuTheme.art || KuTheme.art() === 'original';
  document.body.classList.remove('dn-night');
  prevT = 0; refreshMenu(); hud = {};
  if (G) { layout(); updateHud(true); }
}
window.addEventListener('ku-art', applyArt);
window.addEventListener('ku-theme', () => { prevT = 0; });
