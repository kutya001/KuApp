'use strict';
/* ═══ Партия ═══ */
let W = null, world = WORLDS[0], mode = 'campaign', cur = 0, run = null;
let paused = false, ended = false, endT = 0, introT = 0, trailT = 0, dragged = false;
const fx = new Render.Fx();
const cv = $('cv'), ctx = cv.getContext('2d');
let resumeT = 0;                     // после паузы — секунда на подготовку: мяч стоит, ракетка уже двигается
const view = { pw: 1, ph: 1, sx: 1, sy: 1, m: 0, bg: document.createElement('canvas'), layer: document.createElement('canvas'), bgKey: '', cur: '', layerKey: '', lcur: '' };

function startCampaign(i) { mode = 'campaign'; cur = clamp(i, 0, NLV - 1); run = null; startLevel(); }
function startArcade() { mode = 'arcade'; cur = 0; run = { score: 0, lives: 3, extraAt: ACore.EXTRA_FIRST, cleared: 0, t: 0 }; stats.runs++; startLevel(); }
function startEndless() {
  mode = 'endless'; cur = 0;
  run = { stage: 1, seed: (Math.random() * 2147483647) | 0, score: 0, lives: 5, extraAt: ACore.EXTRA_FIRST, cleared: 0, t: 0 };
  stats.runs++; startLevel();
}
function levelDef() { return mode === 'endless' ? ALevels.generate(run.stage, run.seed) : LEVELS[cur]; }
function levelNo() { return mode === 'endless' ? run.stage : cur + 1; }

function availBoard() {
  const st = $('stage'), land = innerWidth > innerHeight && innerHeight <= 520;
  const strip = COARSE && !land ? 46 : 0;              // полоса под полем — для пальца
  const pad = classicArt() ? 4 : 16;                   // в оригинальной графике рамка нарисована на холсте
  return [st.clientWidth - pad, st.clientHeight - pad - strip];
}
const margin = () => classicArt() ? Classic.M : 0;    // трубы рамки слева, справа и сверху
function wantH() {
  const [aw, ah] = availBoard(), m = margin(), land = innerWidth > innerHeight && innerHeight <= 520;
  return aw > 60 && ah > 60 ? clamp(Math.round((LW + 2 * m) * ah / aw - m), land ? 510 : 560, 760) : 680;
}
function startLevel() {
  closeAll(); paused = false; ended = false; endT = 0; trailT = 0;
  showScreen('game');
  const def = levelDef(), n = levelNo(), H = wantH();
  world = WORLDS[(def.world || 0) % 4];
  W = new World(def, {
    H, level: n, seed: (Math.random() * 2147483647) | 0,
    score: mode === 'campaign' ? 0 : run.score, lives: mode === 'campaign' ? 3 : run.lives,
    extraAt: mode === 'campaign' ? 0 : run.extraAt, maxLives: mode === 'campaign' ? 5 : 9,
    speedK: Math.sqrt(clamp(H / 680, 0.8, 1.15)),
    bossHpK: mode === 'endless' ? 1 + 0.25 * Math.floor((run.stage - 1) / 32) : 1
  });
  W.keySpeed = 520 * settings.sens;
  fx.clear(); fx.calm = !settings.shake || REDUCED;
  introTip = levelTip();
  introT = introTip.length ? 3.2 : 1.7; resumeT = 0;
  stats.played++;
  // рекорды «докуда дошли»: этап бесконечного, уровень аркады
  if (mode === 'endless' && run.stage > rec.endless.stage) { rec.endless.stage = run.stage; saveRecords(); }
  if (mode === 'arcade' && cur + 1 > rec.arcade.level) { rec.arcade.level = cur + 1; saveRecords(); }
  if (mode === 'endless' && run.stage >= 10) unlock('endless');
  layout();
  updateHud(true);
  $('board').classList.add('play');
  $('touch-hint').classList.toggle('off', !COARSE || dragged);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
function layout() {
  if (!W || screen !== 'game') return;
  const [aw, ah] = availBoard();
  if (aw < 60 || ah < 60) return;
  // поворот экрана посреди уровня: подстроить высоту поля, если можно
  const h2 = wantH();
  refit = Math.abs(h2 - W.H) > 80 && !W.resize(h2) ? 0.3 : 0;   // мяч слишком низко — попробовать ещё раз, когда поднимется
  const m = margin(), s = Math.min(aw / (LW + 2 * m), ah / (W.H + m));
  const cw = Math.floor((LW + 2 * m) * s), ch = Math.floor((W.H + m) * s), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  view.pw = cv.width; view.ph = cv.height; view.m = m; view.sx = cv.width / (LW + 2 * m); view.sy = cv.height / (W.H + m);
  view.bg.width = view.layer.width = cv.width; view.bg.height = view.layer.height = cv.height;
  view.bgKey = view.layerKey = `${cw}x${ch}:${world.accent}:${W.H}:${m}:${W.def.n || 0}`; view.cur = view.lcur = '';
  drawnPaused = false;
  draw();
}
let resizeT = 0, refit = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(layout, 60); layout(); });

// первое появление новой механики в кампании — короткая подсказка на заставке уровня
const TIPS = [
  [d => d.map.join('').includes('s'), ['Серебряные кирпичи', 'бьются в несколько ударов']],
  [d => d.map.join('').includes('#'), ['Золотые кирпичи не бьются —', 'обойдите их']],
  [d => d.map.join('').includes('x'), ['Взрывные кирпичи', 'разносят всё вокруг']],
  [d => d.map.join('').includes('h'), ['Живые кирпичи вырастают снова,', 'разбивать их не обязательно']],
  [d => !!d.enemies && !d.map.join('').includes('s'), ['Из ворот вылетают враги —', 'сбивайте их мячом']]
].map(([test, txt]) => [LEVELS.findIndex(d => !d.boss && test(d)), txt]);
let introTip = [];
function levelTip() {
  if (mode !== 'campaign' || levelDone(cur)) return [];
  if (cur === 0) return ['Ловите капсулы с буквами —', 'они усиливают ракетку'];
  const t = TIPS.find(x => x[0] === cur); return t ? t[1] : [];
}
window.addEventListener('ku-art', () => { applyArt(); if (isOpen('ov-levels')) renderLevels(); layout(); });
function applyArt() { $('screen-game').classList.toggle('ku-night', classicArt()); if (W) updateHud(true); }

function pause() {
  if (screen !== 'game' || !W || paused || ended) return;
  paused = true; releaseKeys();
  const name = levelDef().name;
  $('pause-sub').textContent = `${modeTitle()} · ${name} · ${fmt(W.score)} очков`;
  $('btn-pause-levels').hidden = mode !== 'campaign';
  $('btn-restart').textContent = mode === 'campaign' ? '🔄 Уровень заново' : '🔄 Новая игра';
  $('board').classList.remove('play');
  saveStats();
  openOv('ov-pause');
}
function resume() {
  if (!paused) return;
  closeAll(); paused = false; acc = 0;
  if (W && W.state === 'play' && W.balls.some(b => !b.held)) resumeT = 1;
  $('board').classList.add('play');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
function modeTitle() { return mode === 'campaign' ? `Уровень ${cur + 1}` : mode === 'arcade' ? `Аркада, уровень ${cur + 1}` : `Этап ${run.stage}`; }
function toMenu() {
  if (W && mode !== 'campaign' && run && !run.done) endRun(false, true);
  W = null; paused = false; ended = false; closeAll(); releaseKeys();
  saveStats();
  showScreen('menu');
}
function restart() {
  if (mode === 'campaign') startLevel();
  else { if (run && !run.done) endRun(false, true); mode === 'arcade' ? startArcade() : startEndless(); }
}

/* ── Очки на платформу: только прирост лучшего результата ── */
function submitPlatform(points) {
  if (!(points > 0)) return;
  try {
    const api = window.parent && window.parent !== window && window.parent.PlatformAPI;
    if (api && api.gameplay) Promise.resolve(api.gameplay.submitScore('breakout', points, Math.max(1, Math.round(points / 200)))).catch(() => {});
  } catch (e) {}
}

/* ── Конец уровня / забега ── */
function levelStatsHtml(extra) {
  const s = W.st;
  return `<div>Время<b>${fmtT(W.time)}</b></div><div>Кирпичей<b>${fmt(s.bricks)}</b></div><div>Капсул<b>${s.caps}</b></div>` +
    (s.enemies ? `<div>Врагов сбито<b>${s.enemies}</b></div>` : '') + `<div>Потеряно жизней<b>${W.lostLevel}</b></div>` + (extra || '');
}
function onClear() {
  stats.cleared++;
  if (W.how === 'warp') stats.warps++;
  saveStats();
  sfx.win();
  const how = W.how;
  let title = how === 'boss' ? 'БОСС ПОВЕРЖЕН!' : 'УРОВЕНЬ ПРОЙДЕН!';
  const bonusHtml = `<div>Бонус за жизни<b>+${fmt(W.bonus)}</b></div>` + (how === 'warp' ? '<div>Проход B<b>+10 000</b></div>' : '');
  $('win-stars').hidden = mode !== 'campaign';
  $('win-again').hidden = mode !== 'campaign';
  $('win-levels').hidden = mode !== 'campaign';
  $('win-note').hidden = true;
  $('win-best').hidden = true;
  $$('#win-stars span').forEach(s => s.classList.remove('lit'));
  let stars = 0;
  if (mode === 'campaign') {
    stars = W.lostLevel === 0 ? 3 : W.lostLevel === 1 ? 2 : 1;
    const prev = prog.lv[cur], prevSc = prev ? prev.sc : 0;
    const award = Math.max(0, W.score - prevSc);
    prog.lv[cur] = { s: Math.max(stars, prev ? prev.s : 0), sc: Math.max(prevSc, W.score), t: prev && prev.t ? Math.min(prev.t, W.time) : W.time };
    prog.open = Math.max(prog.open, Math.min(NLV - 1, cur + 1));
    saveProgress();
    submitPlatform(award);
    if (cur === NLV - 1) title = 'КАМПАНИЯ ПРОЙДЕНА!';
    $('win-best').hidden = !(prev && W.score > prevSc);
    if (prev) { $('win-note').hidden = false; $('win-note').textContent = award > 0 ? `Лучший результат уровня улучшен на ${fmt(award)} — они и засчитаны.` : `Лучший результат уровня: ${fmt(prevSc)}. На платформу засчитывается только его улучшение.`; }
    $('win-score').textContent = fmt(W.score);
    $('win-stats').innerHTML = bonusHtml + levelStatsHtml(`<div>Лучший результат<b>${fmt(prog.lv[cur].sc)}</b></div>`);
    $('win-next').hidden = cur >= NLV - 1;
    $('win-next').textContent = LEVELS[cur + 1] && LEVELS[cur + 1].boss ? 'Следующий уровень — босс! →' : 'Следующий уровень →';
  } else {
    run.score = W.score; run.lives = W.lives; run.extraAt = W.extraAt; run.cleared++;
    if (mode === 'arcade') {
      if (W.score >= 100000) unlock('arcade');
      if (cur >= NLV - 1) { endRun(true); return; }
    }
    $('win-score').textContent = fmt(W.score);
    $('win-stats').innerHTML = bonusHtml + `<div>Жизни<b>${W.lives}</b></div>` + levelStatsHtml(`<div>Рекорд<b>${fmt(Math.max(W.score, mode === 'arcade' ? rec.arcade.best : endlessBest))}</b></div>`);
    $('win-next').hidden = false;
    $('win-next').textContent = mode === 'endless' && (run.stage + 1) % 8 === 0 ? 'Дальше — босс! →' : 'Дальше →';
  }
  $('win-title').textContent = title;
  checkAch();
  openOv('ov-win');
  for (let i = 0; i < stars; i++) setTimeout(() => { const s = $$('#win-stars span')[i]; if (s && isOpen('ov-win')) s.classList.add('lit'); }, 300 + i * 260);
}
function onOver() {
  sfx.over();
  if (mode !== 'campaign') { endRun(false); return; }
  $('over-title').textContent = 'ЖИЗНИ КОНЧИЛИСЬ';
  $('over-best').hidden = true;
  $('over-score').textContent = fmt(W.score);
  $('over-stats').innerHTML = `<div>Уровень<b>${cur + 1} · ${LEVELS[cur].name}</b></div>` + (W.boss ? `<div>Прочность босса<b>${Math.ceil(W.boss.hp)} / ${W.boss.maxHp}</b></div>` : `<div>Осталось кирпичей<b>${W.left}</b></div>`) + levelStatsHtml();
  $('over-again').textContent = '🔄 Уровень заново';
  $('over-levels').hidden = false;
  saveStats();
  openOv('ov-over');
}
// конец забега «Аркады» / «Бесконечного»: рекорд и прирост на платформу (silent — уход в меню посреди забега)
function endRun(victory, silent) {
  if (!run || run.done) return;
  run.done = true;
  const score = W ? W.score : run.score;
  let award = 0, best;
  if (mode === 'arcade') {
    best = rec.arcade.best;
    if (score > best) { award = score - best; rec.arcade.best = score; }
  } else {
    best = endlessBest;
    if (score > best) { award = score - best; endlessBest = score; store.set(KEYS.endless, score); }
  }
  saveRecords(); saveStats();
  submitPlatform(award);
  checkAch();
  if (silent) return;
  $('over-title').textContent = victory ? 'ПОБЕДА!' : 'ИГРА ОКОНЧЕНА';
  $('over-title').className = victory ? 'win' : 'lose';
  $('over-best').hidden = !(award > 0);
  $('over-score').textContent = fmt(score);
  $('over-stats').innerHTML = (mode === 'arcade'
    ? `<div>Дошли до уровня<b>${cur + 1} · ${LEVELS[cur].name}</b></div><div>Пройдено уровней<b>${run.cleared}</b></div>`
    : `<div>Этап<b>${run.stage}</b></div><div>Пройдено этапов<b>${run.cleared}</b></div><div>Лучший этап<b>${rec.endless.stage}</b></div>`) +
    `<div>Рекорд<b>${fmt(mode === 'arcade' ? rec.arcade.best : endlessBest)}</b></div>`;
  $('over-again').textContent = '🔄 Играть снова';
  $('over-levels').hidden = true;
  openOv('ov-over');
}
function nextLevel() {
  if (mode === 'campaign') { if (cur < NLV - 1) { cur++; startLevel(); } else toMenu(); return; }
  if (mode === 'arcade') cur++; else run.stage++;
  startLevel();
}

/* ── События движка → звук, эффекты, статистика ── */
function brickCol(b) {
  if (classicArt()) return b.kind === 'n' ? Classic.BRICK[b.ch] : b.kind === 's' ? '#b4bccb' : b.kind === 'x' ? '#d8301c' : b.kind === 'h' ? '#168f86' : '#e2a512';
  return b.kind === 'n' ? ACore.COLORS[b.ch][0] : b.kind === 's' ? '#dfe5ff' : b.kind === 'x' ? '#ff9f43' : b.kind === 'h' ? '#c77dff' : '#ffd60a';
}
function handleEvents() {
  for (const e of W.drain()) {
    switch (e[0]) {
      case 'paddle': sfx.paddle(); fx.burst(e[1], e[2], world.accent, 5, 90, 0.3); break;
      case 'wall': sfx.wall(); break;
      case 'sat': case 'gold': sfx.gold(); break;
      case 'crack': sfx.crack(); fx.burst(e[1].x + 16, e[1].y + 8, '#ffffff', 6, 110, 0.3); fx.shatter(e[1].x + 16, e[1].y + 14, 14, 6, brickCol(e[1]), 3, 40); break;
      case 'break': {
        const b = e[1];
        stats.bricks++; if (e[2] === 'laser') stats.laser++;
        fx.shatter(b.x + 16, b.y + 8, 30, 14, brickCol(b), e[2] === 'boom' ? 3 : 5, e[2] === 'laser' || e[2] === 'mega' ? -120 : -40);
        fx.burst(b.x + 16, b.y + 8, brickCol(b), e[2] === 'boom' ? 5 : 7, 150, 0.45);
        if (e[2] === 'mega') { sfx.mega(); fx.kick(2.5); }
        if (e[2] !== 'boom') sfx.brick(Math.min(6, W.combo));
        break;
      }
      case 'pts': if (e[3] > 0) fx.text(e[1], e[2], '+' + fmt(e[3]) + (e[4] > 1 ? ' ×' + e[4] : ''), e[4] >= 5 ? '#ff5d7d' : e[4] >= 3 ? '#ffd60a' : e[3] >= 1000 ? '#ffd60a' : '#eef2ff', e[3] >= 1000 ? 16 : 12); break;
      case 'boom': {
        const x = e[1] * 32 + 16, y = 48 + e[2] * 16 + 8;
        fx.ring(x, y, '#ff9f43', 46, 0.45, 4); fx.burst(x, y, '#ffd60a', 18, 220, 0.6); fx.kick(6);
        sfx.boom(); buzz(20);
        break;
      }
      case 'cap': {
        const c = CAPS[e[1]];
        stats.caps++; stats.capsBy[e[1]] = (stats.capsBy[e[1]] || 0) + 1;
        fx.text(e[2], e[3] - 18, c.name.toUpperCase(), c.col, 14, 1.1); fx.ring(e[2], e[3], c.col, 30, 0.4, 3);
        sfx.cap(); buzz(15);
        if (e[1] === 'P') sfx.extra();
        break;
      }
      case 'laser': sfx.laser(); break;
      case 'net': sfx.net(); buzz(20); fx.ring(e[1], e[2], '#c77dff', 40, 0.4, 3); fx.text(e[1], e[2] - 24, 'СПАСЕНО!', '#e2c0ff', 14, 1); break;
      case 'help': sfx.help(); fx.text(e[1], e[2], 'ПОДМОГА!', '#ffd60a', 15, 1.4); break;
      case 'powEnd': sfx.powEnd(); break;
      case 'launch': sfx.launch(); introT = Math.min(introT, 0.3); break;
      case 'catch': sfx.catch(); break;
      case 'enemyIn': sfx.gate(); break;
      case 'enemyKill':
        if (e[3] !== 'reset') { stats.enemies++; sfx.enemy(); }
        fx.burst(e[1], e[2], ['#00e5ff', '#ff4dd2', '#ffd60a', '#51f58b'][(e[4] || 0) % 4], 16, 160, 0.5); fx.ring(e[1], e[2], '#ffffff', 22, 0.3, 2);
        break;
      case 'bossCharge': sfx.charge(); break;
      case 'bossFire': sfx.bossFire(); break;
      case 'bossHit': sfx.bossHit(); fx.burst(e[1], e[2], '#ffffff', 10, 160, 0.4); fx.kick(4); if (e[3] === 'ball') buzz(20); break;
      case 'bossDie': {
        const B = W.boss;
        stats.bosses++;
        for (let k = 0; k < 6; k++) setTimeout(() => { if (!W || W.boss !== B) return; const x = B.x + (Math.random() - 0.5) * B.bw, y = B.y + (Math.random() - 0.5) * B.bh; fx.ring(x, y, '#ff9f43', 50, 0.5, 4); fx.burst(x, y, '#ffd60a', 24, 260, 0.8); sfx.boom(); }, k * 220);
        fx.blink(0.9); fx.kick(14); sfx.bossDie(); buzz([80, 50, 140]);
        unlock('boss'); if (W.lostLevel === 0) unlock('nodmg');
        break;
      }
      case 'shotHit': fx.burst(e[1], e[2], '#ff5d7d', 24, 200, 0.6); fx.ring(e[1], e[2], '#ff5d7d', 40, 0.4, 3); break;
      case 'lose': {
        stats.lost++;
        sfx.lose(); buzz([60, 40, 60]); fx.kick(10);
        const bd = $('board'); bd.classList.remove('shake'); void bd.offsetWidth; if (settings.shake) bd.classList.add('shake');
        break;
      }
      case 'extra': sfx.extra(); fx.text(W.paddle.x, W.paddle.y - 30, '+1 ЖИЗНЬ', '#51f58b', 16, 1.2); break;
      case 'warp': sfx.warp(); break;
      case 'regen': fx.burst(e[1].x + 16, e[1].y + 8, '#c77dff', 6, 60, 0.4); break;
    }
  }
  if (W.st.maxChain > stats.chain) stats.chain = W.st.maxChain;
  if (W.st.maxCombo > stats.combo) stats.combo = W.st.maxCombo;
  if (W.st.maxMult > stats.mult) stats.mult = W.st.maxMult;
}

/* ── HUD ── */
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; return true; } return false; }
function updateHud(force) {
  if (!W) return;
  if (force) for (const k in hudCache) delete hudCache[k];
  const def = W.def, n = levelNo();
  setText('g-title', mode === 'campaign' ? `УРОВЕНЬ ${n} / ${NLV}` : mode === 'arcade' ? `АРКАДА · УР. ${n}` : `∞ ЭТАП ${n}`);
  setText('g-sub', def.name.toUpperCase());
  if (setText('hud-score', fmt(W.score)) && !force) { const sv = $('hud-score'); sv.classList.remove('pop'); void sv.offsetWidth; sv.classList.add('pop'); }
  const lk = W.lives + (classicArt() ? 'o' : 'n');
  if (hudCache.lives !== lk) {                    // в оригинальной графике жизни — маленькие ракетки, как в автомате
    hudCache.lives = lk; const n = Math.max(0, W.lives), one = classicArt() ? '<i class="vs"></i>' : '♥';
    $('hud-lives').innerHTML = n > 5 ? one + '×' + n : one.repeat(n) || '—';
    $('hud-lives').setAttribute('aria-label', 'Жизней: ' + n);
  }
  if (W.boss) { setText('hud-left-l', 'Босс'); setText('hud-left', String(Math.ceil(W.boss.hp))); }
  else { setText('hud-left-l', 'Кирпичи'); setText('hud-left', String(W.left)); }
}

/* ── Цикл: фиксированный шаг физики, отрисовка каждый кадр ── */
let lastTs = 0, acc = 0, animT = 0, drawnPaused = false;
function draw() {
  if (!W) return;
  drawnPaused = paused;
  const held = W.balls.some(b => b.held && b.start);
  // между шагами физики мяч дорисовывается по скорости — движение ровное на любой частоте экрана
  const ip = paused || resumeT > 0 || W.state !== 'play' || W.exiting ? 0 : acc, keep = ip ? W.balls.map(b => [b.x, b.y]) : null;
  if (ip) for (const b of W.balls) if (!b.held) { b.x = clamp(b.x + b.vx * ip, ACore.R, LW - ACore.R); b.y = Math.max(ACore.R, b.y + b.vy * ip); }
  (classicArt() ? Classic : Render).frame(ctx, view, W, fx, animT, {
    world, calm: fx.calm, intro: introT, introTip, ready: resumeT,
    introTitle: W.boss ? 'БОСС: ' + W.boss.name : (mode === 'endless' ? 'ЭТАП ' + run.stage : 'УРОВЕНЬ ' + levelNo()),
    introSub: W.boss ? 'Уворачивайтесь от снарядов!' : W.def.name,
    hint: held ? (COARSE ? 'Тапните — запуск мяча' : 'Клик или пробел — запуск мяча') : ''
  });
  if (keep) W.balls.forEach((b, i) => { b.x = keep[i][0]; b.y = keep[i][1]; });
}
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  if (screen !== 'game' || !W) return;
  if (!paused) {
    if (resumeT > 0) { resumeT -= dt; W.updatePaddle(Math.max(dt, STEP)); if (resumeT > 0) { fx.update(dt); animT += dt; draw(); return; } }
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 48) { W.step(STEP); acc -= STEP; n++; }
    if (n >= 48) acc = 0;
    handleEvents();
    if (refit > 0 && (refit -= dt) <= 0) layout();
    animT += dt;
    fx.update(dt);
    if (introT > 0) introT = Math.max(0, introT - dt);
    // след мяча — по реальному времени, ~60 точек в секунду
    trailT += dt;
    if (trailT >= 1 / 60) {
      trailT = 0;
      for (const b of W.balls) { if (b.held) { b.trail.length = 0; continue; } b.trail.push([b.x, b.y]); if (b.trail.length > 9) b.trail.shift(); }
    }
    if (W.state === 'play') { stats.time += dt; if (run) run.t += dt; }
    else if (!ended) { ended = true; endT = W.state === 'over' ? 1.1 : 0.9; $('board').classList.remove('play'); releaseKeys(); }
    else if (endT > 0) { endT -= dt; if (endT <= 0) { if (W.state === 'clear') onClear(); else onOver(); } }
  }
  if (!paused || !drawnPaused) draw();      // на паузе кадр не перерисовываем
  updateHud();
}

/* ── Ввод ── */
const keys = { left: false, right: false };
function syncKeys() { if (W) W.keyDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0); }
function releaseKeys() { keys.left = keys.right = false; syncKeys(); drag = null; }
function playing() { return screen === 'game' && W && !paused && !ended && W.state === 'play'; }
function act() { if (!playing()) return; if (resumeT > 0) { resumeT = 0; return; } W.action(); }   // тап пропускает ожидание после паузы
function canvasX(clientX) { const r = cv.getBoundingClientRect(); return (clientX - r.left) / Math.max(1, r.width) * (LW + 2 * view.m) - view.m; }

let drag = null;     // палец, который ведёт ракетку
const gs = $('screen-game');
gs.addEventListener('pointerdown', e => {
  if (e.target.closest('button, .ku-overlay')) return;
  AudioSys.init();
  if (!playing()) return;
  if (e.pointerType === 'mouse') {
    if (e.button !== 0) return;
    W.setTarget(canvasX(e.clientX));
    act();
    return;
  }
  e.preventDefault();
  if (!drag) {
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), lastX: e.clientX };
    try { gs.setPointerCapture(e.pointerId); } catch (_) {}
    if (settings.touch === 'abs') W.setTarget(canvasX(e.clientX));
  } else act();           // второй палец — тап
}, { passive: false });
gs.addEventListener('pointermove', e => {
  if (!playing()) return;
  if (e.pointerType === 'mouse') { W.setTarget(canvasX(e.clientX)); return; }
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.lastX;
  drag.lastX = e.clientX;
  if (settings.touch === 'abs') W.setTarget(canvasX(e.clientX));
  else W.moveBy(dx * (LW + 2 * view.m) / Math.max(1, cv.clientWidth) * settings.sens);
  if (!dragged && Math.abs(e.clientX - drag.x0) > 24) { dragged = true; $('touch-hint').classList.add('off'); }
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const tap = e.type === 'pointerup' && performance.now() - drag.t0 < 350 && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 14;
  drag = null;
  if (tap) act();
}
gs.addEventListener('pointerup', endDrag);
gs.addEventListener('pointercancel', endDrag);
gs.addEventListener('contextmenu', e => e.preventDefault());

document.addEventListener('keydown', e => {
  if (document.querySelector('.ku-dialog')) return;
  const k = e.code;
  if (k === 'Escape' || k === 'KeyP') {
    const modal = MODALS.find(isOpen);
    if (modal) { e.preventDefault(); closeOv(modal); return; }
    if (screen !== 'game') return;
    e.preventDefault();
    if (paused && isOpen('ov-pause')) resume(); else pause();
    return;
  }
  if (!playing()) return;
  if (k === 'ArrowLeft' || k === 'KeyA') { keys.left = true; e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'KeyD') { keys.right = true; e.preventDefault(); }
  else if (k === 'Space' || k === 'ArrowUp' || k === 'KeyW') { e.preventDefault(); if (!e.repeat || W.power === 'L') act(); }
  syncKeys();
});
document.addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  syncKeys();
});
window.addEventListener('blur', () => { releaseKeys(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseKeys(); pause(); saveStats(); } });
window.addEventListener('pagehide', saveStats);

/* ── Кнопки ── */
const on = (id, fn) => $(id).addEventListener('click', () => { AudioSys.init(); fn(); });
on('btn-campaign', () => { const n = nextLevelIndex(); if (n < 0) { renderLevels(); openModal('ov-levels'); } else startCampaign(n); });
on('btn-levels', () => { sfx.click(); renderLevels(); openModal('ov-levels'); });
on('btn-arcade', startArcade);
on('btn-endless', startEndless);
on('btn-rules', () => { sfx.click(); openModal('ov-rules'); });
on('btn-stats', () => { sfx.click(); renderStats(); openModal('ov-stats'); });
on('btn-ach', () => { sfx.click(); renderAch(); openModal('ov-ach'); });
on('btn-settings', () => { sfx.click(); renderSettings(); openModal('ov-settings'); });
on('btn-pause', pause);
$('btn-pause').addEventListener('pointerdown', () => { AudioSys.init(); pause(); });   // сразу по касанию: после быстрых движений пальца браузер может «проглотить» click
on('btn-resume', resume);
on('btn-restart', restart);
on('btn-pause-levels', () => { renderLevels(); openModal('ov-levels'); });
on('btn-pause-settings', () => { renderSettings(); openModal('ov-settings'); });
on('btn-pause-rules', () => openModal('ov-rules'));
on('btn-quit', toMenu);
on('win-next', nextLevel);
on('win-again', () => startLevel());
on('win-levels', () => { renderLevels(); openModal('ov-levels'); });
on('win-menu', toMenu);
on('over-again', restart);
on('over-levels', () => { renderLevels(); openModal('ov-levels'); });
on('over-menu', toMenu);

/* ── Окна: статистика, достижения, настройки ── */
function card(v, l, cls) { return `<div class="st-card${cls ? ' ' + cls : ''}"><div class="sv">${v}</div><div class="sl">${l}</div></div>`; }
function renderStats() {
  $('st-camp').innerHTML =
    card(`${Object.keys(prog.lv).length}/${NLV}`, 'Пройдено') + card(`★ ${totalStars()}/${NLV * 3}`, 'Звёзды', 'gold') + card(fmt(campaignScore()), 'Сумма рекордов');
  $('st-arcade').innerHTML = card(fmt(rec.arcade.best), 'Рекорд', 'gold') + card(rec.arcade.level || '—', 'Дальний уровень');
  $('st-endless').innerHTML = card(fmt(endlessBest), 'Рекорд', 'gold') + card(rec.endless.stage || '—', 'Дальний этап');
  $('st-total').innerHTML =
    card(fmt(stats.played), 'Сыграно уровней') + card(fmt(stats.cleared), 'Пройдено') + card(fmt(stats.bricks), 'Кирпичей') +
    card(fmt(stats.caps), 'Капсул') + card(fmt(stats.enemies), 'Врагов сбито') + card(fmt(stats.bosses), 'Боссов побеждено') +
    card(fmt(stats.lost), 'Жизней потеряно') + card(fmt(stats.combo), 'Лучшее комбо') + card(fmt(stats.chain), 'Лучшая цепочка взрывов') +
    card(fmt(stats.laser), 'Кирпичей лазером') + card(fmtH(stats.time), 'Время в игре');
  $('st-caps').innerHTML = CAP_ORDER.map(k => `<div><i class="cap${k === 'P' ? ' p' : ''}" style="--c:${CAPS[k].col}">${k}</i>${fmt(stats.capsBy[k] || 0)}</div>`).join('');
}
function renderAch() {
  const got = Object.keys(unlocked).length;
  $('ach-count').textContent = `${got}/${ACH.length}`;
  $('ach-list').innerHTML = ACH.map(a => { const u = unlocked[a.id]; return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${u ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : ''}</p></div></div>`; }).join('');
}
function renderSettings() {
  $$('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  $('sens-val').textContent = Math.round(settings.sens * 100) + '%';
  $$('#set-touch button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.touch));
}
$$('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked; saveSettings();
  fx.calm = !settings.shake || REDUCED;
  if (el.dataset.opt === 'sound' && el.checked) { AudioSys.init(); sfx.click(); }
  if (el.dataset.opt === 'vibro' && el.checked) buzz(30);
}));
function setSens(d) {
  settings.sens = clamp(Math.round((settings.sens + d) * 4) / 4, 0.5, 2.5); saveSettings();
  if (W) W.keySpeed = 520 * settings.sens;
  renderSettings(); sfx.click();
}
$('sens-minus').addEventListener('click', () => setSens(-0.25));
$('sens-plus').addEventListener('click', () => setSens(0.25));
$$('#set-touch button').forEach(b => b.addEventListener('click', () => { settings.touch = b.dataset.v; saveSettings(); renderSettings(); sfx.click(); }));
$('btn-reset').addEventListener('click', async () => {
  const ok = window.KuArcade && KuArcade.confirm ? await KuArcade.confirm('Звёзды, открытые уровни, рекорды, статистика и достижения Арканоида будут удалены. Настройки останутся.', { title: 'СБРОСИТЬ ПРОГРЕСС?', ok: '🗑 Сбросить', cancel: 'Отмена', danger: true }) : false;
  if (!ok) return;
  [KEYS.stats, KEYS.ach, KEYS.rec, KEYS.endless, KEYS.oldDone, KEYS.oldStars].forEach(k => store.del(k));
  prog = { lv: {}, open: 0 }; saveProgress();
  unlocked = {}; endlessBest = 0;
  rec.arcade.best = 0; rec.arcade.level = 0; rec.endless.stage = 0;
  for (const k of STAT_KEYS) stats[k] = 0;
  for (const k of CAP_ORDER) stats.capsBy[k] = 0;
  refreshMenu(); toast('Прогресс сброшен');
});

applyArt();
refreshMenu();
requestAnimationFrame(loop);

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const modal = MODALS.find(isOpen);
  if (modal) closeOv(modal);
  else if (screen !== 'game') return false;
  else if (!W || paused || OVERLAYS.some(isOpen)) toMenu(); // пауза или итог
  else if (!ended) pause();                                 // уровень только что окончен — через секунду появится итог
  return true;
};
