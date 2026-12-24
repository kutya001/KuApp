'use strict';
/* ═══ Меню ═══ */
const medalIcon = score => { const m = FE.medalFor(score); return m ? ' ' + MEDAL_ICON[m] : ''; };
function refreshMenu() {
  const M = stats.modes;
  $('best-classic').textContent = 'Рекорд: ' + fmt(M.classic.best) + medalIcon(M.classic.best);
  $('best-hard').textContent = 'Рекорд: ' + fmt(M.hard.best) + medalIcon(M.hard.best);
  const rec = dayPeek(today()), left = DAILY_TRIES - rec.a;
  $('best-daily').textContent = rec.a === 0 ? '3 попытки сегодня' : left > 0 ? `Ещё ${left} · рекорд ${rec.b}` : `Рекорд дня: ${rec.b}`;
  $('best-train').textContent = M.train.bestStreak ? 'Без проигрыша · лучшая серия ' + M.train.bestStreak : 'Без проигрыша · трубы на выбор';
  const best = Math.max(M.classic.best, M.hard.best, M.daily.best);
  document.querySelectorAll('#menu-medals .medal').forEach((el, i) => el.classList.toggle('earned', best >= FE.MEDALS[i].at));
  const got = FE.MEDALS.filter(m => best >= m.at), next = FE.MEDALS.find(m => best < m.at);
  $('menu-medal-txt').textContent = got.length
    ? `Лучшая медаль: ${MEDAL_ICON[got[got.length - 1].id]} ${got[got.length - 1].name.toLowerCase()}` + (next ? ` • до следующей — ${next.at} очков` : ' • все медали!')
    : 'Первая медаль — за 10 очков';
  const games = totalOf('games');
  $('menu-stats').textContent = games ? `Игр: ${fmt(games)} • Пролётов: ${fmt(totalOf('passes'))} • Достижений: ${Object.keys(unlocked).length}/${ACH.length}` : '';
  $('menu-bird-name').textContent = currentSkin().name;
}

/* ═══ Партия ═══ */
function startRun(mode) {
  closeAll();
  clearTimeout(G.lockTimer); G.locked = false;
  G.mode = mode;
  G.preset = mode === 'train' ? settings.preset : '';
  let seed;
  if (mode === 'daily') { G.dayKey = today(); seed = FE.dailySeed(G.dayKey); }
  else { G.dayKey = ''; seed = (Math.random() * 4294967296) >>> 0; }
  G.run = FE.createRun({ mode, preset: G.preset, seed });
  G.clock = null; G.started = false; G.recorded = false; G.counted = false; G.attempt = 0;
  G.bestAtStart = mode === 'train' ? stats.modes.train.bestStreak : mode === 'daily' ? dayPeek(G.dayKey).b : stats.modes[mode].best;
  G.theme = 0; G.prevTheme = 0; G.themeFade = 1; G.banner = null;
  G.parts = []; G.floats = []; G.shake = 0; G.flash = 0; G.ring = null;
  G.bob = 0; G.bobT = 0; G.readyScroll = 0; G.windShow = 0; G.windDir = 0; G.wingBoost = 0;
  G.readyLines = readyLines();
  G.state = 'ready';
  showScreen('game');
  setupHud(); hud(false);
  layout();
  blurActive();
}
function readyLines() {
  if (G.mode === 'hard') return ['Трубы ходят вверх-вниз ⇕', 'с третьей трубы — ветер'];
  if (G.mode === 'train') return ['Трубы: ' + PRESET_NAME[G.preset].toLowerCase(), 'врезались — минус очко, полёт дальше'];
  if (G.mode === 'daily') {
    const rec = dayPeek(G.dayKey);
    return rec.a < DAILY_TRIES ? [`Попытка ${rec.a + 1} из 3 — с первого взмаха`, 'трубы сегодня у всех одинаковые'] : ['Зачётные попытки закончились', 'тренировка на трубах дня — вне зачёта'];
  }
  return ['Пролетайте между трубами', 'с каждым очком — чуть быстрее'];
}
// первый взмах: старт часов физики (и списание попытки Испытания)
function begin(ts) {
  if (G.mode === 'daily') {
    if (today() !== G.dayKey) { startRun('daily'); }            // наступил новый день, пока ждали
    const rec = dayPeek(G.dayKey);
    if (rec.a < DAILY_TRIES) {
      const d = dayRec(G.dayKey);
      d.a++; d.s.push(0);
      G.counted = true; G.attempt = d.a; G.bestAtStart = d.b;
      if (daily.last !== G.dayKey) {
        daily.streak = daily.last && dayNum(G.dayKey) - dayNum(daily.last) === 1 ? daily.streak + 1 : 1;
        daily.last = G.dayKey; daily.bestStreak = Math.max(daily.bestStreak, daily.streak);
      }
      saveDaily();
    }
  }
  G.started = true; G.state = 'play';
  G.clock = FE.makeClock(ts);
  FE.pushTap(G.clock, ts);
  setTitle();
}
function onTap(ts) {
  if (G.state === 'ready') begin(ts);
  else if (G.state === 'play') FE.pushTap(G.clock, ts);
}
function pause() {
  if (G.state !== 'ready' && G.state !== 'play' && G.state !== 'countdown') return;
  if (G.state === 'play') { G.pausedAt = performance.now(); G.pauseAlpha = FE.alphaOf(G.run, G.clock, G.pausedAt); }
  G.resumeTo = G.state === 'ready' ? 'ready' : 'play';
  G.state = 'paused';
  fillPause();
  $('ov-pause').classList.add('open');
  blurActive();
  draw();
}
function resume() {
  if (G.state !== 'paused') return;
  $('ov-pause').classList.remove('open');
  blurActive();
  if (G.resumeTo === 'ready') { G.state = 'ready'; return; }
  G.state = 'countdown'; G.cdStart = performance.now(); G.cdTick = 3; sfx.tick();
}
function fillPause() {
  const r = G.run, train = G.mode === 'train';
  $('btn-p-finish').hidden = !(train && G.started);
  let sub = '';
  if (G.mode === 'daily' && G.started) sub = G.counted ? `Идёт попытка ${G.attempt} из 3: выход в меню или «Заново» засчитают её со счётом ${r.score}.` : 'Вне зачёта: тренировка на трубах дня.';
  else if (train && G.started) sub = `Чистых: ${r.clean} · касаний: ${r.hits} · серия: ${r.streak}`;
  $('pause-sub').textContent = sub; $('pause-sub').hidden = !sub;
}
function restart() { if (G.started && !G.recorded) recordRun(); startRun(G.mode); }
function again() { if (G.locked) return; startRun(G.mode); }
function toMenu() {
  if (G.started && !G.recorded) recordRun();      // прерванная партия засчитывается с набранным счётом
  clearTimeout(G.lockTimer); G.locked = false;
  G.state = 'menu';
  closeAll();
  showScreen('menu');
  refreshMenu();
}
function finishTraining() {
  if (!G.started) { toMenu(); return; }
  $('ov-pause').classList.remove('open');
  showOver(true);
}

/* ═══ События движка ═══ */
function onEv(type, arg) {
  const r = G.run, th = THEMES[G.theme];
  if (type === 'flap') { sfx.flap(); G.wingBoost = 0.25; }
  else if (type === 'score') {
    sfx.score(); float('+1', th.pipe); burst(r.x, r.y, th.pipe, 10, 170);
    liveBest(); themeFor(r.score); hud(true);
  } else if (type === 'pass') {
    if (arg) { sfx.score(); float('+1', K.green); burst(r.x, r.y, K.green, 8, 150); }
    liveBest(); themeFor(r.passes); hud(true);
  } else if (type === 'hit') {
    sfx.hit(); vib(35); float('−1', K.red);
    G.ring = { t: 1, color: K.red }; G.shake = 5;
    hud(true);
  } else if (type === 'die') {
    G.state = 'dying'; G.dieTs = G.now;
    sfx.die(); vib([40, 40, 60]);
    G.shake = 12; G.flash = 1;
    burst(r.x, r.y, K.red, 26, 260); burst(r.x, r.y, K.yellow, 12, 200);
  }
}
// всплывающие «+1 / −1» держатся рядом с птицей (координаты экрана по x)
function float(text, color) { G.floats.push({ dx: 4, y: G.run.y - 36, text, color, life: 1 }); }
function burst(x, y, color, n, speed) {
  if (settings.calm) n = Math.min(n, 4);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random() * 0.7) * speed;
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, color, size: 3 + Math.random() * 4, life: 1, decay: 1.1 + Math.random() * 0.9 });
  }
}
function themeFor(n) {
  const idx = Math.floor(n / 10) % THEMES.length;
  if (idx === G.theme) return;
  G.prevTheme = G.theme; G.theme = idx; G.themeFade = 0;
  G.banner = { text: '🌟 Тема: ' + THEMES[idx].name, life: 1 };
  sfx.theme();
}
// рекорды обновляются сразу (закрыли вкладку посреди игры — рекорд не пропадёт)
function liveBest() {
  const r = G.run, m = G.mode;
  if (m === 'classic' || m === 'hard') {
    if (r.score > stats.modes[m].best) { stats.modes[m].best = r.score; saveStats(); }
  } else if (m === 'daily' && G.counted) {
    const d = dayRec(G.dayKey);
    d.s[G.attempt - 1] = r.score;
    if (r.score > d.b) d.b = r.score;
    saveDaily();
    if (r.score > stats.modes.daily.best) { stats.modes.daily.best = r.score; saveStats(); }
  } else if (m === 'train' && r.bestStreak > stats.modes.train.bestStreak) {
    stats.modes.train.bestStreak = r.bestStreak; saveStats();
  }
}
