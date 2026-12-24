'use strict';
/* ═══ ПАРТИЯ ═══ */
const hintRank = h => HINTS.indexOf(h);
function effHint() {
  let h = settings.hint;
  if (G && G.mode === 'campaign' && G.lv.hint && hintRank(G.lv.hint) < hintRank(h)) h = G.lv.hint;
  return h;
}

function newRun(mode, extra) {
  Snd.init();
  closeAll();
  clearAchToasts();
  const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  G = Object.assign({
    mode, seed, rnd: BB.rng(seed), world: null,
    shots: 0, hits: 0, clean: 0, bank: 0, misses: 0, streak: 0, bestStreak: 0, score: 0,
    ready: true, readyT: 0, nextT: 0, shotIdx: 0, inFlight: 0, ballsLeft: Infinity,
    timeLeft: 0, timed: false, time: 0, steps: 0, ending: 0, endWin: false, finished: false,
    combo: 0, comboT: 0, counted: 0, streakGoal: 0,
    rack: 0, rackBall: 0, moneyRack: 2, rackRes: null, moving: 0,
    spotIdx: 0, motionOn: false,
    ghosts: [], vis: new Map(), pose: 'hold', poseT: 1, lastAng: 52,
    kAim: { ang: 52, power: 0.42 }, trace: null, traceId: 0, lastTrace: null, lastPow: null,
    hintUsed: settings.hint, introT: 0, queued: null, tickT: 0, alarm: false, newAch: []
  }, extra || {});
  R.boardAlarm = false; R.parts = []; R.net = null; R.waves = []; R.flashes = []; R.cheer = 0; R.fire = false; R.pl.x = null; R.camT = null;
  $('fx').textContent = '';
  cancelAim();
  showScreen('game');
}

function setScene(def, keepBalls) {
  if (!G.world) G.world = new BB.World(def);
  else {
    if (!keepBalls) toGhosts();
    G.world.setScene(def);
  }
  R.fit(R.roiFor(G.world, G.mode === 'three'), !G.cameraSet);
  G.cameraSet = true;
  updateWindChip();
}
// мячи старой сцены плавно гаснут (у новой сцены другое кольцо — сталкивать их уже не с чем)
function toGhosts() {
  for (const b of G.world.balls) {
    const v = G.vis.get(b.id);
    G.ghosts.push({ x: b.x, y: b.y, a: b.a, money: v && v.money, fade: 1, trail: [] });
    if (!b.result) G.inFlight = Math.max(0, G.inFlight - 1);
  }
  G.world.balls = [];
}

/* ── Кампания ── */
function startCampaign(idx) {
  idx = Math.max(0, Math.min(LEVELS.length - 1, idx | 0));
  const lv = LEVELS[idx];
  newRun('campaign', { lv, lvIdx: idx, ballsLeft: lv.balls || Infinity, timed: !!lv.time, timeLeft: lv.time || 0 });
  $('g-title').textContent = `КАМПАНИЯ · УР. ${lv.id}`;
  $('g-sub').textContent = lv.name.toUpperCase();
  buildHud();
  layout();
  setScene(LV.shotScene(lv, 0));
  showIntro(`Уровень ${lv.id} · ${lv.name}`, LV.goalText(lv), LV.starsText(lv), LV.features(lv), lv.tip);
  begin();
}
/* ── Выживание ── */
function startSurvival() {
  newRun('survival', { ballsLeft: 3, runBest: stats.modes.survival.best });
  $('g-title').textContent = 'ВЫЖИВАНИЕ';
  $('g-sub').textContent = 'СЧЁТ: 0';
  buildHud();
  layout();
  setScene(LV.survivalScene(0, G.rnd));
  showIntro('Выживание', '3 мяча · промах — минус мяч', 'каждые 5 очков — +1 мяч', ['🔥 серия ×2…×5', '✨ чистый +1'], 'После броска точка меняется; дальше — ветер, движение, препятствия.');
  begin();
}
/* ── На время ── */
function startTimed() {
  newRun('timed', { timed: true, timeLeft: LV.TIMED.time, runBest: stats.modes.timed.best });
  $('g-title').textContent = 'НА ВРЕМЯ · 60 С';
  $('g-sub').textContent = 'СЧЁТ: 0';
  buildHud();
  layout();
  setScene(LV.timedScene(0));
  showIntro('На время', '60 секунд — забей как можно больше', 'попадание 2 · из-за дуги 3 · чистое +1', ['🔥 серия ×2, ×3', '⚡ бросай не дожидаясь'], 'После попадания точка меняется. Последние 20 секунд кольцо ездит.' + turnTip());
  begin();
}
/* ── Конкурс трёхочковых ── */
function startThree() {
  newRun('three', { timed: true, timeLeft: LV.THREE_CFG.time, moneyRack: settings.money, runBest: stats.modes.three.best,
                    rackRes: LV.RACKS.map(() => Array(5).fill('')) });
  $('g-title').textContent = 'ТРЁХОЧКОВЫЕ';
  $('g-sub').textContent = 'СЧЁТ: 0';
  buildHud();
  renderRacks();
  layout();
  setScene({ spot: LV.RACKS[0].spot, wind: 0 });
  showIntro('Конкурс трёхочковых', '5 стоек × 5 мячей · 60 секунд', 'обычный 1 · денежный 2 очка', [`💰 вся стойка «${LV.RACKS[G.moneyRack].name}»`, '⚡ бросай не дожидаясь'], 'Мяч, выпущенный до сирены, засчитывается.' + turnTip());
  begin();
}

// дальние броски на узком портретном экране мелкие — подсказываем повернуть телефон
const turnTip = () => window.innerHeight > window.innerWidth && window.innerWidth < 600 ? ' 📱 Поверни телефон — поле станет крупнее.' : '';

function begin() {
  // кнопка, нажатая мышью, остаётся в фокусе — пробел (бросок) не должен её «нажимать»
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  renderRacks();
  updateHud();
  updateAimBar();
  state = 'play';
  startLoop();
}
function restartRun() {
  const m = G ? G.mode : 'campaign';
  if (m === 'campaign') startCampaign(G.lvIdx);
  else if (m === 'survival') startSurvival();
  else if (m === 'timed') startTimed();
  else startThree();
}
