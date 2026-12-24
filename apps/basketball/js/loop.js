'use strict';
/* ═══ ИГРОВОЙ ЦИКЛ — фиксированный шаг 1/240 с ═══ */
const stepper = new BB.Stepper(0.1);
let raf = 0, lastTs = 0;
function startLoop() { lastTs = 0; stepper.reset(); if (!raf) raf = requestAnimationFrame(frame); }
function frame(ts) {
  raf = 0;
  if (state !== 'play') return;
  const dt = lastTs ? (ts - lastTs) / 1000 : 0;
  lastTs = ts;
  const n = stepper.advance(dt);
  for (let i = 0; i < n && state === 'play'; i++) step();
  render(stepper.alpha());
  if (state === 'play') raf = requestAnimationFrame(frame);
}

function canShoot() {
  if (!G || state !== 'play' || !G.ready || G.finished || G.ending) return false;
  if (G.mode === 'three' && G.moving > 0) return false;
  return true;
}

// Один шаг игры: бросок из очереди, физика, события, таймеры
function step() {
  const dt = P.dt;
  if (G.queued) { const q = G.queued; G.queued = null; if (canShoot()) launch(q.ang, q.power); }
  G.world.step();
  G.steps++; G.time += dt;
  for (const e of G.world.takeEvents()) onEvent(e);
  // след прошлого броска
  if (G.trace && G.steps % 4 === 0) { const b = G.world.balls.find(x => x.id === G.traceId); if (b && !b.result && G.trace.length < 400) G.trace.push(b.x, b.y); }

  if (G.readyT > 0) { G.readyT -= dt; if (G.readyT <= 0) { G.readyT = 0; makeReady(); } }
  if (G.nextT > 0) { G.nextT -= dt; if (G.nextT <= 0) { G.nextT = 0; nextBall(); } }
  if (G.poseT < 1) G.poseT = Math.min(1, G.poseT + dt / 0.45);
  if (G.introT > 0) { G.introT -= dt; if (G.introT <= 0) hideIntro(); }
  // серия в выживании: если тянуть с броском дольше 4 с — сгорает
  if (G.mode === 'survival' && G.comboT > 0 && G.ready) {
    G.comboT -= dt;
    if (G.comboT <= 0) { G.comboT = 0; if (G.combo >= 3) floatText(G.world.releasePoint().x, 3.2, 'Серия сгорела', R.PAL.muted, 'sm'); G.combo = 0; }
  }
  // переход к следующей стойке
  if (G.moving > 0) { G.moving -= dt; if (G.moving <= 0) { G.moving = 0; nextRack(); } }
  // время
  if (G.timed && !G.finished) {
    const before = G.timeLeft;
    G.timeLeft = Math.max(0, G.timeLeft - dt);
    if (Math.ceil(before) !== Math.ceil(G.timeLeft) && G.timeLeft > 0 && G.timeLeft <= 5) { snd('tick'); }
    if (G.mode === 'timed' && !G.motionOn && G.time >= 40) startTimedMotion();
    if (G.timeLeft <= 0) timeUp();
  }
  if (G.finished && !G.ending && G.inFlight <= 0) finishRun();
  if (G.ending > 0) { G.ending -= dt; if (G.ending <= 0) { G.ending = 0; showResult(); } }

  // визуальные эффекты — 60 раз в секунду
  if (G.steps % 4 === 0) {
    const balls = G.world.balls;
    for (const b of balls) {
      let v = G.vis.get(b.id);
      if (!v) { v = { trail: [], money: !!b.money }; G.vis.set(b.id, v); }
      if (Math.hypot(b.vx, b.vy) > 2.2 && !b.done) { v.trail.push([b.x, b.y]); if (v.trail.length > 9) v.trail.shift(); }
      else if (v.trail.length) v.trail.shift();
    }
    for (const g of G.ghosts) g.fade -= 1 / 18;
    if (G.ghosts.length) G.ghosts = G.ghosts.filter(g => g.fade > 0);
    if (G.vis.size > 24) for (const id of G.vis.keys()) if (!balls.some(b => b.id === id)) G.vis.delete(id);
    R.fire = G.streak >= 3 && G.mode !== 'campaign' || G.combo >= 3 || G.mode === 'campaign' && G.streak >= 3;     // серия от 3 — мяч «горит»
    R.tick(G.world, balls);
    if (G.mode === 'survival' || G.mode === 'timed' || G.mode === 'three' || G.timed) updateLive();
  }
}

function makeReady() {
  if (!G || G.finished) return;
  if (G.mode === 'three') {
    if (G.rackBall >= LV.THREE_CFG.perRack) return;      // ждём перехода к стойке
  }
  if (G.mode === 'campaign' && G.ballsLeft <= 0) return;
  G.ready = true; G.pose = 'hold'; G.poseT = 1;
  updateHud();
}

// Бросок
function launch(ang, power) {
  if (!canShoot()) return;
  hideIntro();
  const w = G.world, extra = { mode: G.mode, spot: -w.sc.spot, hintAt: effHint() };
  if (G.mode === 'three') { extra.money = LV.isMoney(G.rack, G.rackBall, G.moneyRack); extra.rack = G.rack; extra.idx = G.rackBall; }
  const b = w.launch(ang, power, extra);
  G.vis.set(b.id, { trail: [], money: !!extra.money });
  G.shots++; G.shotIdx++; G.inFlight++;
  G.ready = false; G.pose = 'shoot'; G.poseT = 0; G.lastAng = ang;
  G.kAim = { ang, power };
  G.lastPow = power;
  // след: если точка та же — новый след заменит старый, когда мяч долетит
  G.trace = [b.x, b.y]; G.traceId = b.id; G.traceSpot = w.sc.spot;
  stats.modes[G.mode].shots++;
  if (G.mode === 'campaign') { if (G.ballsLeft !== Infinity) G.ballsLeft--; }
  if (G.mode === 'three') {
    G.rackRes[G.rack][G.rackBall] = 'air';
    G.rackBall++;
    if (G.rackBall >= LV.THREE_CFG.perRack) { if (G.rack < LV.RACKS.length - 1) G.moving = 0.75; else { G.finished = true; } }
    renderRacks();
  }
  // быстрые режимы: следующий мяч почти сразу; иначе — после результата
  if (G.timed && !G.finished) G.readyT = 0.38;
  cancelAim();
  snd('launch');
  updateHud();
  updateAimBar();
}

// следующий мяч в режимах «по одному»
function nextBall() {
  if (!G || G.finished || G.ending) return;
  if (G.mode === 'campaign') {
    if (G.ballsLeft <= 0) return;
    const sc = LV.shotScene(G.lv, G.shotIdx);
    const w = G.world.sc;
    if (-w.spot !== sc.spot || w.wind !== sc.wind) setScene(sc, true);
  } else if (G.mode === 'survival') {
    setScene(LV.survivalScene(G.score, G.rnd), false);
    if (G.combo >= 3) G.comboT = 4;
  }
  makeReady();
}

/* ── События физики ── */
function onEvent(e) {
  const b = e.ball;
  // мяч сминается по направлению отскока тем сильнее, чем сильнее удар
  if (e.v > 1.2 && (e.type === 'floor' || e.type === 'board' || e.type === 'rim' || e.type === 'obs')) {
    const v = G.vis.get(b.id);
    if (v) v.sq = { t: performance.now(), k: Math.min(1, e.v / 6), a: e.type === 'floor' ? Math.PI / 2 : e.type === 'board' ? 0 : Math.atan2(-b.vy, b.vx) };
  }
  switch (e.type) {
    case 'rim': snd('rim', e.v); R.rimFlash = Math.min(1, e.v / 5); if (e.v > 2) R.burst(b.x + (b.x < G.world.H.x ? 0.12 : -0.12), b.y - 0.1, R.PAL.orange, 5, 1.6); if (e.v > 3) vib(8); break;
    case 'board': snd('board', e.v); R.boardFlash = Math.max(R.boardFlash, Math.min(0.6, e.v / 8)); R.boardColor = R.PAL.cyan; break;
    case 'obs': snd('obs', e.v); R.burst(b.x, b.y, R.PAL.blue, 5, 1.4); break;
    case 'floor': snd('floor', e.v); if (e.v > 2.5) R.burst(b.x, 0.03, 'rgba(190,205,255,0.6)', 4, 0.8); break;
    case 'net': if (!b.scored) snd('net'); break;
    case 'score': onResult(b, true); break;
    case 'miss': onResult(b, false); break;
    case 'gone': {
      const v = G.vis.get(b.id);
      G.ghosts.push({ x: b.x, y: b.y, a: b.a, money: v && v.money, fade: 1, trail: [] });
      G.vis.delete(b.id);
      break;
    }
  }
}

// Результат броска (ровно один раз на мяч)
function onResult(b, hit) {
  G.inFlight = Math.max(0, G.inFlight - 1);
  const mode = G.mode, ms = stats.modes[mode], H = G.world.H;
  if (b.id === G.traceId && G.trace) { G.trace.push(b.x, b.y); G.lastTrace = { spot: G.traceSpot, pts: G.trace }; G.trace = null; }
  if (hit) {
    G.hits++; ms.hits++;
    if (b.clean) { G.clean++; ms.clean++; }
    if (b.bank) { G.bank++; ms.bank++; }
    G.streak++; G.bestStreak = Math.max(G.bestStreak, G.streak); ms.bestStreak = Math.max(ms.bestStreak, G.streak);
    if (b.hintAt === 'off') stats.noHintHits++;
    if (LV.isThree(b.spot)) stats.longHits++;
    R.netSwish(1); R.burst(H.x, H.y - 0.1, b.money ? R.PAL.yellow : R.PAL.cyan, b.clean ? 26 : 14, b.clean ? 3 : 2.2);
    R.boardFlash = 1; R.boardColor = b.clean ? R.PAL.yellow : R.PAL.green;
    R.goal(H.x, H.y, R.boardColor, b.clean || b.money);
    if (b.clean || b.money || G.streak >= 3) R.confetti(H.x, H.y + 0.2, b.money ? 26 : 18);
    snd('swish'); setTimeout(() => snd(b.money ? 'money' : b.clean ? 'clean' : 'score'), 60);
    vib(b.clean ? [15, 30, 25] : 18);
  } else {
    G.misses++; G.streak = 0;
    snd('miss');
    if (b.reason === 'stuck') floatText(b.x, b.y + 0.4, 'Застрял!', R.PAL.muted, 'sm');
  }
  const label = hit ? (b.clean ? '✨ ЧИСТЫЙ' : b.bank ? 'ОТ ЩИТА' : '') : '';

  if (mode === 'campaign') {
    const lv = G.lv, counts = LV.counts(lv, b);
    if (lv.goal === 'streak') { G.streakGoal = counts ? G.streakGoal + 1 : 0; G.counted = Math.max(G.counted, G.streakGoal); }
    else if (counts) G.counted++;
    if (!counts && hit) { G.misses++; floatText(H.x, H.y + 0.75, lv.goal === 'clean' ? 'Не чистый — не в счёт' : 'Не от щита — не в счёт', R.PAL.muted, 'sm'); }
    else if (hit) floatText(H.x, H.y + 0.75, (lv.goal === 'streak' ? `${G.streakGoal} подряд` : `${G.counted}/${lv.need}`) + (label ? ' · ' + label : ''), b.clean ? R.PAL.yellow : R.PAL.green, b.clean ? 'big' : '');
    else if (lv.goal === 'streak' && G.counted < lv.need) floatText(H.x, H.y + 0.75, 'Серия заново', R.PAL.red, 'sm');
    const progress = lv.goal === 'streak' ? G.streakGoal : G.counted;
    if (progress >= lv.need && !G.finished) { G.finished = true; G.endWin = true; G.ending = 0.9; }
    else if (!G.finished) {
      // цель уже недостижима — заканчиваем сразу
      const left = (G.ballsLeft === Infinity ? Infinity : G.ballsLeft) + G.inFlight;
      if (lv.balls && progress + left < lv.need) { G.finished = true; G.endWin = false; G.ending = 0.9; }
      else if (!G.timed) G.nextT = 0.45;
    }
  } else if (mode === 'survival') {
    if (hit) {
      G.combo++;
      const mult = Math.min(5, 1 + Math.floor(G.combo / 3)), prev = G.score;
      const pts = mult + (b.clean ? 1 : 0);
      G.score += pts;
      floatText(H.x, H.y + 0.75, `+${pts}` + (mult > 1 ? ` ×${mult}` : '') + (label ? ' ' + label : ''), b.clean ? R.PAL.yellow : R.PAL.green, b.clean || mult > 1 ? 'big' : '');
      const bonus = Math.floor(G.score / 5) - Math.floor(prev / 5);
      if (bonus > 0) { G.ballsLeft += bonus; floatText(G.world.releasePoint().x + 0.4, 3.0, `+${bonus} мяч`, R.PAL.blue, 'big'); }
      G.comboT = 0;
    } else {
      G.combo = 0; G.comboT = 0;
      G.ballsLeft--;
      R.shake(5);
    }
    if (G.score > stats.modes.survival.best) { stats.modes.survival.best = G.score; store.set(K.survival, String(G.score)); }
    if (G.ballsLeft <= 0) { G.finished = true; G.endWin = false; G.ending = 0.9; }
    else G.nextT = hit ? 0.7 : 0.55;
    $('g-sub').textContent = 'СЧЁТ: ' + G.score;
  } else if (mode === 'timed') {
    if (hit) {
      const base = LV.TIMED.points(b.spot), mult = LV.TIMED.mult(G.streak);
      const pts = (base + (b.clean ? 1 : 0)) * mult;
      G.score += pts;
      floatText(H.x, H.y + 0.75, `+${pts}` + (mult > 1 ? ` ×${mult}` : '') + (label ? ' ' + label : ''), base === 3 ? R.PAL.pink : b.clean ? R.PAL.yellow : R.PAL.green, mult > 1 || base === 3 ? 'big' : '');
      // после попадания — следующая точка (летящие мячи не трогаем)
      G.spotIdx++;
      const sc = LV.timedScene(G.spotIdx);
      if (G.motionOn) sc.hoop = { motion: G.motion };
      setScene(sc, true);
    }
    $('g-sub').textContent = 'СЧЁТ: ' + G.score;
  } else if (mode === 'three') {
    const pts = hit ? (b.money ? 2 : 1) : 0;
    G.score += pts;
    G.rackRes[b.rack][b.idx] = hit ? 'ok' : 'no';
    if (hit) floatText(H.x, H.y + 0.75, `+${pts}` + (b.money ? ' 💰' : '') + (label ? ' ' + label : ''), b.money ? R.PAL.yellow : R.PAL.green, b.money ? 'big' : '');
    if (G.rackRes[b.rack].every(r => r === 'ok')) { stats.racksFull++; floatText(G.world.releasePoint().x + 1, 3.3, 'Вся стойка!', R.PAL.yellow, 'big'); }
    renderRacks();
    $('g-sub').textContent = 'СЧЁТ: ' + G.score;
  }
  if (!hit && mode !== 'survival' && b.reason !== 'stuck' && G.mode !== 'three' && G.mode !== 'timed') R.shake(3);
  saveStats();
  checkAch();
  updateHud();
}

function nextRack() {
  if (!G || G.finished) return;
  G.rack++; G.rackBall = 0;
  setScene({ spot: LV.RACKS[G.rack].spot, wind: 0 }, true);
  floatText(G.world.releasePoint().x + 0.6, 3.4, LV.RACKS[G.rack].name + (G.rack === G.moneyRack ? ' 💰' : ''), G.rack === G.moneyRack ? R.PAL.yellow : R.PAL.cyan, 'sm');
  renderRacks();
  if (G.readyT <= 0) makeReady();
}
function startTimedMotion() {
  G.motionOn = true;
  // кольцо стартует из центра: фаза так, чтобы смещение в момент старта было 0
  const period = 3.2;
  G.motion = { kind: 'h', amp: 0.45, period, phase: -((G.world.t / period) % 1) };
  const sc = LV.timedScene(G.spotIdx);
  sc.hoop = { motion: G.motion };
  setScene(sc, true);
  floatText(G.world.H.x, G.world.H.y + 1.1, 'Кольцо поехало!', R.PAL.orange, 'big');
}
function timeUp() {
  if (G.finished) return;
  G.finished = true; G.ready = false; G.readyT = 0; G.moving = 0;
  cancelAim();
  snd('buzzer'); vib(200);
  R.boardAlarm = true;
  if (G.mode === 'campaign') G.endWin = false;
  updateHud();
}
// все мячи долетели — итог
function finishRun() {
  if (G.ending || state !== 'play') return;
  if (G.mode === 'campaign' && G.timed) {
    const progress = G.lv.goal === 'streak' ? G.streakGoal : G.counted;
    G.endWin = progress >= G.lv.need;
  }
  G.ending = 0.6;
}
