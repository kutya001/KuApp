'use strict';
/* ═══ Раскладка: поле подгоняется под экран с ограничением пропорций ═══ */
let boardSize = '';
function layout() {
  if (screen !== 'game') return false;
  const play = $('play'), hudEl = $('hud');
  const land = window.matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
  const pw = play.clientWidth, ph = play.clientHeight;
  if (!pw || !ph) return false;
  const aw = land ? pw - hudEl.offsetWidth - 12 : pw;
  const ah = land ? ph : ph - hudEl.offsetHeight - 8;
  let ch = Math.floor(ah - 16), cw = Math.floor(Math.min(aw - 16, ch * MAX_ASPECT, 600));
  if (cw / ch < MIN_ASPECT) ch = Math.floor(cw / MIN_ASPECT);
  ch = Math.max(ch, 120); cw = Math.max(cw, 80);
  const key = cw + 'x' + ch, changed = boardSize && boardSize !== key;
  const big = changed && (() => { const [w0, h0] = boardSize.split('x').map(Number); return Math.abs(w0 - cw) > 40 || Math.abs(h0 - ch) > 40; })();
  boardSize = key;
  $('board').style.width = (cw + 16) + 'px';
  $('board').style.height = (ch + 16) + 'px';
  viewResize(cw, ch);
  draw();
  return big;
}

/* ═══ Цикл ═══ */
function frameState(alpha) {
  const ready = G.state === 'ready';
  let ringT = 0, ringColor = K.cyan;
  if (ready) { ringT = settings.calm ? 0.45 : 0.3 + 0.3 * Math.sin(G.time * 4); ringColor = THEMES[G.theme].pipe; }
  else if (G.ring) { ringT = G.ring.t; ringColor = G.ring.color; }
  return {
    run: G.run, alpha, state: G.state, theme: G.theme, prevTheme: G.prevTheme, themeFade: G.themeFade,
    shake: settings.calm ? 0 : G.shake, flash: settings.calm ? 0 : G.flash, calm: settings.calm,
    readyScroll: G.readyScroll, time: G.time, parts: G.parts, floats: G.floats, skin: currentSkin(),
    wing: G.state === 'dying' || G.state === 'over' ? 0.2 : Math.sin(G.wingPh), bob: G.bob, ringT, ringColor,
    windShow: G.windShow, wind: G.windDir, banner: G.banner, readyLines: G.readyLines,
    cdLeft: Math.max(0, CD_MS - (G.now - G.cdStart)) / CD_STEP, cdTotal: 3
  };
}
function draw(alpha) {
  if (screen !== 'game' || !G.run) return;
  if (alpha == null) alpha = G.state === 'paused' || G.state === 'countdown' ? G.pauseAlpha : (G.clock && G.state !== 'ready' ? FE.alphaOf(G.run, G.clock, G.now) : 1);
  drawScene(frameState(alpha));
}
function fx(dt) {
  const r = G.run;
  for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 700 * dt; q.life -= q.decay * dt; }
  if (G.parts.length) G.parts = G.parts.filter(q => q.life > 0);
  for (const f of G.floats) { f.y -= 46 * dt; f.life -= dt / 0.8; }
  if (G.floats.length) G.floats = G.floats.filter(f => f.life > 0);
  G.shake = Math.max(0, G.shake - 40 * dt);
  G.flash = Math.max(0, G.flash - dt / 0.25);
  if (G.ring && (G.ring.t -= dt / 0.45) <= 0) G.ring = null;
  if (G.themeFade < 1) G.themeFade = Math.min(1, G.themeFade + dt / 0.75);
  if (G.banner && (G.banner.life -= dt / 2.2) <= 0) G.banner = null;
  if (G.state !== 'dying' && G.state !== 'over') { G.wingPh += dt * (G.wingBoost > 0 ? 30 : 13); G.wingBoost -= dt; }
  // ветер: плавно показываем силу и направление
  const W = r.cfg.wind, target = W ? Math.min(1, Math.abs(r.wind) / W.w1) : 0;
  G.windShow += (target - G.windShow) * Math.min(1, dt * 6);
  if (Math.abs(r.wind) > 1) G.windDir = r.wind;
  if (G.windShow > 0.04) {
    const v = FE.speedAt(r.cfg, r.passes), up = G.windDir < 0 ? -1 : 1;
    for (const st of View.streaks) {
      st.x -= (v * 0.5 + 40 * st.sp) * dt; st.y += up * (90 + 260 * G.windShow) * st.sp * dt;
      if (st.x < -40) st.x += View.viewW + 80;
      if (st.y > FE.GROUND_Y + 30) st.y -= FE.GROUND_Y + 60; else if (st.y < -30) st.y += FE.GROUND_Y + 60;
    }
  }
}
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = lastTs ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 0;
  lastTs = ts; G.now = ts;
  if (screen === 'menu') { menuBird(dt); return; }
  if (screen !== 'game' || !G.run) return;
  G.time += dt;
  let alpha = 1;
  const st = G.state;
  if (st === 'ready') {
    G.readyScroll += FE.speedAt(G.run.cfg, 0) * dt;
    G.bobT += dt; G.bob = settings.calm ? 0 : Math.sin(G.bobT * 3.4) * 7;
  } else if (st === 'play' || st === 'dying') {
    G.bob *= Math.exp(-dt * 10);                 // покачивание «Приготовьтесь» плавно гаснет
    FE.advance(G.run, G.clock, ts, onEv);
    alpha = FE.alphaOf(G.run, G.clock, ts);
    if (G.state === 'dying' && ((G.run.over && ts - G.dieTs > 650) || ts - G.dieTs > 1600)) showOver();
  } else if (st === 'countdown') {
    const left = CD_MS - (ts - G.cdStart);
    if (left <= 0) {
      FE.resumeClock(G.clock, G.pausedAt, ts);   // время паузы и отсчёта игра стояла
      G.state = 'play'; sfx.go();
      alpha = FE.alphaOf(G.run, G.clock, ts);
    } else {
      const d = Math.ceil(left / CD_STEP);
      if (d !== G.cdTick) { G.cdTick = d; sfx.tick(); }
      alpha = G.pauseAlpha;
    }
  } else {
    // пауза / конец игры: кадр статичен (он под окном) — рисуем, только пока доигрывают эффекты
    if (!G.parts.length && G.flash <= 0 && G.shake <= 0 && G.themeFade >= 1 && !G.floats.length) return;
    alpha = st === 'paused' ? G.pauseAlpha : 1;
  }
  fx(dt);
  drawScene(frameState(alpha));
}
function menuBird(dt) {
  G.menuT += dt;
  const cv = $('menu-bird-cv');
  if (!cv.offsetParent) return;
  drawBirdCard(cv, currentSkin(), G.menuT, Math.sin(G.menuT * 13), 0, settings.calm ? 0 : Math.sin(G.menuT * 2.6) * 3);
}
