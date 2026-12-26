'use strict';
/* ═══ Партия ═══ */
let screen = 'menu';
let G = null;            // движок текущего забега
let run = null;          // { mode, counted, day, done, practice } — сведения о забеге для учёта
let phase = 'idle';      // ready | run | pause | countdown | dead | over
let pausedFrom = '';
let deathAt = 0, overTimer = 0, cdEnd = 0, shake = 0, hitFlash = 0, dieFlash = 0, needDraw = true;
const drv = new E.Driver(inp => {
  E.step(G, inp);
  if (G.ev.length) handleEvents(G.ev);
  return phase === 'run' && !G.over;
});
const todayKey = () => dateKey(new Date());

const ORIG = () => R.orig;                         // оригинальная графика включена
const skinName = id => ORIG() && DinoPixel.NAMES[id] || R.skinById(id).name;

function newSeed() {
  try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] || 1; } catch (e) { return (Math.random() * 4294967295 >>> 0) || 1; }
}

function startGame(mode, opts) {
  opts = opts || {};
  clearTimeout(overTimer);
  closeOverlays();
  const day = todayKey();
  const seed = mode === 'daily' ? E.dailySeed(day) : newSeed();
  G = E.create({ mode, seed, theme: settings.theme, practice: settings.pr });
  run = { mode, day, counted: mode === 'daily' && daily.att !== day && daily.done[day] == null, done: false, begun: false };
  R.clearParts();
  shake = 0; hitFlash = 0; dieFlash = 0; lastAlpha = 1;
  resetInput();
  showScreen('game');
  $('#g-title').textContent = MODES[mode].short + (mode === 'daily' ? ' · ' + ruDate(day) : mode === 'practice' ? ' · ×' + E.speedMul(G.cfg.start).toFixed(1) : '');
  $('#hud-best-l').textContent = mode === 'practice' ? 'Удары' : mode === 'daily' ? 'Зачёт' : 'Рекорд';
  hud = {};
  layout();
  if (opts.go) beginRun(now());
  else setPhase('ready');
  updateHud(true);
  needDraw = true;
}

function beginRun(t) {
  if (!G || G.running) return;
  E.begin(G);
  run.begun = true;
  run.t0 = Date.now();
  if (run.counted) { daily.att = run.day; daily.cur = { d: run.day, score: 0 }; saveDaily(); }
  drv.reset(t - E.TICK_MS * 0.5);
  setPhase('run');
  sfx.go();
}

// управление двумя короткими строками — для подсказки на поле
function ctlHint() {
  if (!touchUI()) return ['<b>Пробел / ↑</b> прыжок, держи — выше', '<b>↓</b> присед, в прыжке — быстро вниз'];
  if (settings.ctl === 'swipe') return ['<b>Касание</b> — прыжок, держи — выше', '<b>Проведи вниз</b> и держи — присед'];
  return ['<b>Касание где угодно</b> — прыжок, держи — выше', settings.ctl === 'low' ? '<b>Полоса внизу</b> — присед' : '<b>Кнопка «Присед»</b> — держи'];
}
function setPhase(p) {
  phase = p;
  document.body.classList.toggle('running', p === 'run' || p === 'countdown');
  document.body.classList.toggle('zones-show', p === 'ready');
  const c = $('#center');
  if (p === 'ready') {
    const chip = G.mode === 'daily' ? (run.counted ? '<div class="chip">ПОПЫТКА В ЗАЧЁТ</div>' : '<div class="chip pr">ТРЕНИРОВКА — ЗАЧЁТ УЖЕ ЕСТЬ</div>') : '';
    // подсказка по управлению — первые три захода, потом только «Касание — старт»
    const tip = settings.seen < 3 ? `<div class="tip">${ctlHint().map(x => `<span>${x}</span>`).join('')}</div>` : '';
    if (tip && !run.tip) { run.tip = true; settings.seen++; saveSettings(); }
    c.innerHTML = chip + `<div class="msg">${touchUI() ? 'КАСАНИЕ' : 'ПРОБЕЛ ИЛИ КЛИК'} — СТАРТ</div>` + tip +
      (G.mode === 'daily' && run.counted ? '<div class="sub">Попытка засчитается, как только начнётся забег</div>' : '');
  } else if (p !== 'countdown') c.innerHTML = '';
}

/* События тика → звук, частицы, надписи */
function handleEvents(ev) {
  for (const e of ev) {
    switch (e) {
      case 'jump': sfx.jump(); if (!settings.reduce) R.dust(E.DINO_X + 20, E.GROUND - 1, 'rgba(200,210,255,0.5)', 5, G.speed); break;
      case 'drop': sfx.drop(); break;
      case 'land':
        if (duckSrc.size && !drv.held.duck) drv.push(now(), 'dd');       // «присед» так и держат — снова пригнулись
        if (!settings.reduce) R.dust(E.DINO_X + 20, E.GROUND - 1, 'rgba(200,210,255,0.55)', 9, G.speed * 0.6, true); break;
      case 'milestone': {
        sfx.point(); popHud('#hud-score');
        floatText(E.DINO_X + 22, G.dino.y - 8, '✦ ' + fmt(Math.floor(G.score / 100) * 100), ORIG() ? '' : TH.css(TH.RGB[E.theme(G)].dino));
        if (!settings.reduce && !ORIG()) R.burst(E.DINO_X + 22, G.dino.y + 10, TH.css(TH.RGB[E.theme(G)].dino), 9, 1.5, 450);
        saveProgress();
        break;
      }
      case 'night': sfx.night(); banner('🌙 НОЧЬ', ORIG() ? '' : '#c9d2ff'); break;
      case 'dawn': case 'era': {
        const th = TH.THEMES[E.theme(G)];
        sfx.dawn();
        if (ORIG()) { banner('☀ УТРО · ДЕНЬ ' + (G.night + 1)); break; }
        banner(e === 'era' ? `✨ ЭПОХА ${TH.ERA[E.era(G)]} · ${th.name.toUpperCase()}` : `☀ УТРО · ${th.name.toUpperCase()}`, th.ground);
        break;
      }
      case 'maxspeed': if (G.mode !== 'practice') banner('⚡ МАКСИМАЛЬНАЯ СКОРОСТЬ', ORIG() ? '' : '#ffd60a'); break;
      case 'triple': floatText(E.DINO_X + 22, G.dino.y - 10, '🌵×3', ORIG() ? '' : '#51f58b'); break;
      case 'hit': sfx.hit(); vib(30); hitFlash = 1; break;
      case 'die': onDeath(); break;
    }
  }
}

function onDeath() {
  phase = 'dead';
  document.body.classList.remove('running');
  deathAt = now();
  resetInput();
  sfx.die(); vib([50, 40, 70]);
  if (!settings.reduce) {
    shake = 1; dieFlash = ORIG() ? 0 : 1;
    R.ring(E.DINO_X + 28, G.dino.duck ? E.GROUND - 12 : G.dino.y + 20, '#ffffff', 46, 420);
    R.burst(E.DINO_X + 24, G.dino.y + 20, '#ff5d7d', 26, 2.6, 700);
    R.burst(E.DINO_X + 24, G.dino.y + 20, '#ffd60a', 14, 2, 600);
  }
  const res = finishRun(G.cause);
  if (res && G.mode !== 'practice') KuArcade.finish('done', { score: G.score, mode: G.mode });    // тренировка — не на счёт
  updateHud(true);
  overTimer = setTimeout(() => showOver(res), OVER_DELAY);
}

/* Итог забега: статистика, рекорды, медали, испытание дня, история, достижения, скины */
function finishRun(cause) {
  if (!run || run.done || !run.begun || !G) return null;
  run.done = true;
  const mode = G.mode, sc = G.score, ms = Math.round(G.tick * E.TICK_MS), st = G.st;
  const res = { mode, score: sc, cause, newBest: false, medal: 0, ach: [], skins: [], counted: run.counted, prevBest: 0 };
  if (mode === 'practice') {
    stats.practice.runs++; stats.practice.time += ms; stats.practice.hits += st.hits;
    saveStats();
    return res;
  }
  const skinsBefore = R.SKINS.filter(s => skinOpen(s.id)).map(s => s.id);
  const rec = stats.by[mode];
  rec.runs++; rec.sum += sc; rec.time += ms; rec.jumps += st.jumps;
  res.medal = medalOf(sc);
  if (res.medal) rec.medals[res.medal - 1]++;
  res.prevBest = rec.best;
  if (mode !== 'daily' || run.counted) { if (sc > rec.best) { res.newBest = sc > 0; rec.best = sc; } }
  const T = stats.total;
  T.runs++; T.score += sc; T.jumps += st.jumps; T.drops += st.drops; T.ducked += st.ducked; T.birds += st.birds; T.cacti += st.cacti; T.time += ms;
  if (cause === 'cactus') T.dCactus++; else if (cause === 'ptero') T.dBird++;
  T.maxMedal = Math.max(T.maxMedal, res.medal); T.best = Math.max(T.best, sc);
  if (mode === 'daily' && run.counted) recordDaily(run.day, sc);
  history.unshift({ t: Date.now(), m: mode, s: sc, med: res.medal, c: cause || 'quit', nb: res.newBest, dz: mode === 'daily' ? (run.counted ? 1 : 2) : 0, j: st.jumps, ms });
  if (history.length > HISTORY_MAX) history.length = HISTORY_MAX;
  // достижения
  const got = res.ach;
  award('first', got);
  if (sc >= 700) award('night', got);
  if (sc >= 1000) award('s1000', got);
  if (sc >= 5000) award('s5000', got);
  if (sc >= 10000) award('s10000', got);
  if (mode === 'classic' && st.maxTick > 0) award('maxspeed', got);
  if (G.themeStep >= 3) award('themes', got);
  if (T.ducked >= 25) award('ducker', got);
  if (st.triple > 0) award('triple', got);
  if (T.drops >= 50) award('dropper', got);
  if (mode === 'hardcore' && sc >= 1000) award('hard1000', got);
  if (mode === 'daily' && run.counted) award('daily1', got);
  if (daily.bestStreak >= 7) award('daily7', got);
  if (T.score >= 50000) award('marathon', got);
  if (T.jumps >= 1000) award('jumper', got);
  res.skins = R.SKINS.filter(s => skinOpen(s.id) && !skinsBefore.includes(s.id)).map(s => s.id);
  saveStats(); saveHistory(); saveAch();
  if (got.length) sfx.ach();
  // после аварии открытия видны в окне итогов; при выходе из забега — тостами
  if (cause === 'quit') {
    const msgs = got.map(id => '🏅 Достижение: ' + ACH.find(a => a.id === id).title).concat(res.skins.map(id => '🎨 Новый скин: ' + skinName(id)));
    msgs.forEach((m, i) => setTimeout(() => toast(m, 'gold', 2200), 300 + i * 2400));
  }
  return res;
}

/* Прогресс посреди забега: рекорд не теряется при закрытии вкладки, зачётная попытка дня — тоже */
function saveProgress() {
  if (!run || !run.begun || run.done || !G) return;
  if (run.counted) { daily.cur = { d: run.day, score: G.score }; saveDaily(); }
}

function showOver(res) {
  if (phase !== 'dead' || !G) return;
  phase = 'over';
  const sc = G.score, mode = G.mode;
  $('#over-h').textContent = mode === 'daily' && run.counted ? 'ИСПЫТАНИЕ ДНЯ' : 'ИГРА ОКОНЧЕНА';
  $('#over-score').textContent = fmt(sc);
  $('#over-best').hidden = !(res && res.newBest);
  const md = res ? res.medal : 0;
  $$('#over-medals .dn-medal').forEach((el, i) => el.classList.toggle('earned', md > i));
  const rec = stats.by[mode];
  const why = G.cause === 'ptero' ? '🦅 Птеродактиль' : '🌵 Кактус';
  const rows = [
    [mode === 'daily' ? 'Зачёт дня' : 'Рекорд', mode === 'daily' ? (daily.done[run.day] != null ? fmt(daily.done[run.day]) : '—') : fmt(rec.best)],
    ['Время', fmtDur(G.tick * E.TICK_MS)],
    ['Прыжков', fmt(G.st.jumps)],
    ['Скорость', '×' + E.speedMul(G.speed).toFixed(1)],
    ORIG() ? ['День', String(G.night + 1)] : ['Тема', TH.THEMES[E.theme(G)].name + ' · ' + TH.ERA[E.era(G)]],
    ['Причина', why]
  ];
  $('#over-stats').innerHTML = rows.map(r => `<div>${r[0]}<b>${r[1]}</b></div>`).join('');
  let note = '';
  if (mode === 'daily') note = run.counted ? `Результат дня засчитан: <b>${fmt(sc)}</b>. Серия: ${fmt(dailyStreak())} ${plural(dailyStreak(), 'день', 'дня', 'дней')}. Дальше — тренировка на той же трассе.`
                                            : `Тренировочная попытка — в зачёт идёт первая (${fmt(daily.done[run.day] || 0)}).`;
  else if (res && !res.newBest && rec.best > sc) note = `До рекорда не хватило ${fmt(rec.best - sc)}`;
  $('#over-note').innerHTML = note;
  const un = [];
  if (res) {
    if (res.skins.length) un.push('🎨 Новый скин: <b>' + res.skins.map(id => skinName(id)).join(', ') + '</b>');
    if (res.ach.length) {
      const names = res.ach.map(id => ACH.find(a => a.id === id).title), more = names.length - 2;
      un.push('🏅 ' + (names.length <= 3 ? names.join(' · ') : names.slice(0, 2).join(' · ') + ` и ещё ${more} ${plural(more, 'достижение', 'достижения', 'достижений')}`));
    }
  }
  $('#over-unlock').innerHTML = un.join('<br>');
  $('#o-again').textContent = mode === 'daily' && !run.counted ? '🔄 Ещё раз (вне зачёта)' : mode === 'daily' ? '🔄 Тренироваться' : '🔄 Играть снова';
  // защита от случайного рестарта: кнопки оживают через 0,7 с после аварии
  const btns = [$('#o-again'), $('#o-menu')];
  btns.forEach(b => b.classList.add('locked'));
  setTimeout(() => btns.forEach(b => b.classList.remove('locked')), Math.max(0, deathAt + RESTART_LOCK - now()));
  openOverlay('#ov-over');
}
const restartReady = () => phase === 'over' && now() - deathAt >= RESTART_LOCK;

function pauseGame() {
  if (!G || !['run', 'countdown', 'ready'].includes(phase)) return;
  pausedFrom = phase === 'ready' ? 'ready' : 'run';
  phase = 'pause';
  document.body.classList.remove('running');
  releaseAll();
  saveProgress();
  $('#center').innerHTML = '';
  $('#pause-info').innerHTML = pausedFrom === 'ready' ? 'Забег ещё не начался' :
    `Очки: <b>${fmt(G.score)}</b> · скорость ×${E.speedMul(G.speed).toFixed(1)}` + (run.counted ? ' · попытка в зачёт' : '');
  openOverlay('#ov-pause');
}
function resumeGame() {
  if (phase !== 'pause') return;
  closeOverlays();
  blurActive();
  if (pausedFrom === 'ready') { setPhase('ready'); return; }
  phase = 'countdown';
  document.body.classList.add('running');
  delete $('#center').dataset.n;
  cdEnd = now() + COUNTDOWN;
}
async function restartFromPause() {
  if (run && run.counted && run.begun && !run.done &&
      !(await KuArcade.confirm('Зачётная попытка закончится с текущим счётом. Начать заново вне зачёта?', { title: 'ЗАНОВО', ok: 'Заново', cancel: 'Отмена' }))) return;
  finishRun('quit');
  startGame(G.mode, { go: G.running });
}
async function toMenu() {
  if (run && run.counted && run.begun && !run.done &&
      !(await KuArcade.confirm('Зачётная попытка дня закончится с текущим счётом.', { title: 'В МЕНЮ', ok: 'Выйти', cancel: 'Отмена' }))) return;
  finishRun('quit');
  clearTimeout(overTimer);
  closeOverlays();
  phase = 'idle'; G = null; run = null;
  document.body.classList.remove('running', 'zones-show', 'dn-night');
  showScreen('menu');
}
