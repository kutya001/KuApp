'use strict';
// === ХОД ПАРТИИ: фазы и решения ===
function setPhase(phase, actor) {
  const g = gameState;
  g.phase = phase; if (actor) g.currentPlayer = actor;
  if (phase !== 'place') g.hand = null;
  if (phase !== 'pick') g.pick = null;
  if (phase !== 'choose') g.choice = null;
  resetHandUI();
}
// удар (выбор битка: в московской и на разбое — только жёлтый)
function enterAim(actor) {
  const g = gameState;
  setPhase('aim', actor);
  g.breakShot = false;
  if (g.kind === 'moscow') g.selectedBall = balls[0].active ? balls[0] : null;
  else if (!g.selectedBall || !g.selectedBall.active) g.selectedBall = balls.find(b => b.active) || null;
}
// биток с руки: зона, разбой ли, правило «первым — шар вне зоны»
function enterPlace(actor, hand) {
  const g = gameState, cue = balls[0];
  setPhase('place', actor);
  g.hand = { zone: hand.zone, brk: !!hand.brk, rule: hand.rule || null };
  g.breakShot = !!hand.brk; g.cueOff = false;
  cue.active = true; stopBall(cue);
  falling = falling.filter(f => f.b !== cue);
  const p = handDefault(hand.zone, cue); cue.x = p.x; cue.y = p.y;
  g.selectedBall = cue; ballsVersion++;
  aimAtTarget();
}
function enterBreak(actor) { enterPlace(actor, { zone: 'house', brk: true }); }
function enterPick(actor, why, brk) { setPhase('pick', actor); gameState.pick = { why, brk: !!brk }; }
function enterChoose(brk) {
  const g = gameState;
  setPhase('choose');
  // перестановка — только если жёлтый есть (в свободной его могли снять штрафным шаром)
  const rerack = brk && (g.kind === 'moscow' || balls[0].active);
  g.choice = { opts: rerack ? ['shoot', 'pass', 'rerack', 'rerack_pass'] : ['shoot', 'pass'], brk: !!brk };
}
// конец удара ударившего: судья → очки, фол, следующая фаза
function resolveShot(v) {
  if (isTrain()) return resolveTrain(v);
  const g = gameState, S = g.currentPlayer, O = 3 - S, k = g.kind, brk = !!v.brk;
  g.breakShot = false; g.hand = null;
  g.verdict = { n: g.shotSeq, by: S, code: v.code, foul: v.foul, brk, cush: v.cush, crossed: v.crossed, zone: v.zone || null,
                potted: v.potted.map(i => balls[i].number), svk: false };
  if (!v.foul) {
    let svoyak = false;
    for (const i of v.potted) {
      if (k === 'moscow' && i === 0) { svoyak = true; continue; }   // свояк в московской — очко за снятый шар
      award(S, ballLabel(balls[i]));
    }
    g.verdict.svk = svoyak;
    if (winnerNow()) return finishGame();
    if (svoyak) { g.cueOff = true; return enterPick(S, 'svk'); }
    return enterAim(v.potted.length ? S : O);
  }
  // фол: неправильно забитые — на место; соперник снимает штрафной шар и решает, кто бьёт
  const back = [];
  for (const i of v.potted) { if (k === 'moscow' && i === 0) g.cueOff = true; else back.push(balls[i]); }
  respotBalls(back);
  g.offender = S;
  enterPick(O, 'pen', brk);
}
function finishGame() { setPhase('over'); }
// можно ли снять шар себе на полку
function canPickBall(b) {
  const g = gameState;
  return !!b && b.active && g.phase === 'pick' && (g.kind === 'free' && g.pick.why === 'pen' || b.number > 0);
}
// снять шар (штрафной — за фол соперника, или за свояк в московской)
function applyPick(b) {
  const g = gameState;
  if (!canPickBall(b)) return false;
  const P = g.currentPlayer, why = g.pick.why, brk = g.pick.brk;
  b.active = false; stopBall(b); ballsVersion++;
  if (b === g.selectedBall) g.selectedBall = null;
  award(P, (why === 'pen' ? 'Ш' : 'С') + ballLabel(b));
  logHist(netName(P) + (why === 'pen' ? ' снял штрафной ' : ' снял за свояк ') + ballName(b));
  if (winnerNow()) { finishGame(); return true; }
  if (why === 'svk') enterPlace(P, { zone: handZoneAuto(), rule: 'outside' });
  else enterChoose(brk);
  return true;
}
// выбор после фола / неправильного разбоя
function applyChoice(opt) {
  const g = gameState;
  if (g.phase !== 'choose' || !g.choice || !g.choice.opts.includes(opt)) return false;
  const C = g.currentPlayer, Off = g.offender || 3 - C;
  const txt = { shoot: ' бьёт сам', pass: ' передал удар', rerack: ': перестановка, разбивает сам', rerack_pass: ': перестановка, разбой — сопернику' }[opt];
  logHist(netName(C) + txt);
  if (opt === 'rerack' || opt === 'rerack_pass') {
    rackBalls(balls.filter(b => b.number > 0 && b.active).sort((a, b) => a.number - b.number));
    enterBreak(opt === 'rerack' ? C : Off);
    return true;
  }
  const P = opt === 'shoot' ? C : Off;
  if (g.cueOff) enterPlace(P, { zone: handZoneAuto(), rule: 'outside' });   // московская: биток был в лузе
  else enterAim(P);
  return true;
}

function onTurnEnd() {
  if (replaying) {   // проигрывание чужого удара закончилось — ставим всё по снимку
    replaying = false; const s = replayState; replayState = null;
    const ref = referee; referee = null;
    if (ref && s && s.verdict) {   // судья у соперника должен прийти к тому же итогу
      const v = ref.verdict();
      if (v.code !== s.verdict.code) { window.__refMismatch = (window.__refMismatch || 0) + 1; console.warn('Итог удара не совпал:', v.code, s.verdict.code); }
    }
    applySnapshot(s); afterApply(s, true); nextReplay();
    return;
  }
  const ref = referee; referee = null;
  if (isNet() && net.room.status === 'closed') {
    // соперник вышел, пока катились шары: окно «Соперник вышел» уже открыто — фол/победу поверх не показываем
    pendingShot = null; updateHUD(); setStatus('Соперник вышел'); return;
  }
  const v = ref ? ref.verdict() : { foul: false, code: 'ok', potted: [], cuePotted: false, brk: false, zone: null, cush: 0, crossed: false };
  resolveShot(v);
  updateHUD(); resetSpin(); saveGame();
  const shot = pendingShot; pendingShot = null;
  netCommit(shot);
  announceShot();
}
