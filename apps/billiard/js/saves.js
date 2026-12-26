'use strict';
// === СОХРАНЕНИЕ ПАРТИИ (вдвоём, с компьютером, тренировка): одна незаконченная ===
const SAVE_KEY = 'billiard_save', STATS_KEY = 'billiard_stats';
function parseStore(k) { try { return JSON.parse(store.get(k)) || null; } catch (e) { return null; } }
function loadSave() {
  const v = parseStore(SAVE_KEY), t = v && v.snap;
  if (!v || v.v !== 1 || !t || t.pv !== NET_PROTO || !Array.isArray(t.balls) || t.balls.length !== 16 || !PHASES.includes(t.phase) || t.phase === 'over') return null;
  if (!t.balls.every(b => b && Number.isFinite(b.x) && Number.isFinite(b.y)) || !(t.score1 < 8 && t.score2 < 8 || (v.solo && v.solo.mode === 'train'))) return null;
  const o = v.solo;
  if (o && !(o.mode === 'ai' && AI[o.level]) && o.mode !== 'train') return null;
  return v;
}
function dropSave() { store.set(SAVE_KEY, ''); }
// settle — выходим из игры: катящиеся шары доигрываются сразу, чтобы неудачный удар нельзя было отменить выходом
function saveGame(settle) {
  if (isNet() || !gameScreen.classList.contains('active')) return;
  const g = gameState;
  if (settle && (g.stroke || g.ballsMoving)) {
    const st = g.stroke; g.stroke = null; muted = true;
    if (st && st.onHit) st.onHit();
    for (let i = 0; i < 40000 && stepPhysics(SUBSTEP); i++);
    falling = []; g.ballsMoving = false; ballsVersion++;
    const ref = referee; referee = null; muted = false;
    if (ref) resolveShot(ref.verdict());
    if (g.phase === 'over' && isAi()) countAi();
  }
  if (g.phase === 'over') { dropSave(); return; }
  if (g.stroke || g.ballsMoving) return;
  store.set(SAVE_KEY, JSON.stringify({ v: 1, solo, snap: snapshot(null) }));
}
function continueGame() {
  const v = loadSave(); if (!v) { renderMenu(); return; }
  if (isNet()) leaveNet();
  const o = v.solo;
  solo = !o ? null : o.mode === 'ai' ? { mode: 'ai', level: o.level } : { mode: 'train', shots: Math.max(0, o.shots | 0), pots: Math.max(0, o.pots | 0) };
  showScreen('game'); initGame(v.snap.kind, v.snap.breaker); applySnapshot(v.snap);
  shownShot = gameState.shotSeq; updateTitle(); updateHUD(); setStatus(phaseStatus());
  if (gameState.phase === 'place') aimAtTarget();
  showPhaseUI();
}
function aiStats() {
  const d = parseStore(STATS_KEY) || {}, out = {}, n = v => Number.isInteger(v) && v >= 0 ? v : 0;
  for (const l of [1, 2, 3]) out[l] = { w: n(d[l] && d[l].w), l: n(d[l] && d[l].l) };
  return out;
}
function countAi() { const d = aiStats(), won = winnerNow() === 1; d[solo.level][won ? 'w' : 'l']++; store.set(STATS_KEY, JSON.stringify(d)); KuArcade.finish(won ? 'win' : 'loss'); return d; }
function showAiResult() {
  const won = winnerNow() === 1, d = countAi()[solo.level], g = gameState;
  setStatus(won ? 'Победа!' : 'Поражение');
  showModal(won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ', (won ? 'Вы первыми набрали 8 очков!' : 'Компьютер первым набрал 8 очков.') +
            '\nСоперник «' + AI[solo.level].name + '»: побед ' + d.w + ', поражений ' + d.l + '.', () => { initGame(g.kind, 3 - g.breaker); saveGame(); },
            { cls: won ? 'win' : 'lose', ok: 'Играть снова', menu: true, stats: true });
}
function renderMenu() {
  document.querySelectorAll('#level-seg button').forEach(b => b.classList.toggle('active', +b.dataset.l === aiLevel));
  const d = aiStats()[aiLevel], v = loadSave();
  $('ai-sub').textContent = d.w + d.l ? 'Побед ' + d.w + ' из ' + (d.w + d.l) : AI[aiLevel].note;
  $('btn-continue').hidden = !v;
  if (v) $('continue-sub').textContent = KINDS[v.snap.kind === 'moscow' ? 'moscow' : 'free'] + ' · ' + (!v.solo ? 'вдвоём ' + v.snap.score1 + ':' + v.snap.score2
    : v.solo.mode === 'ai' ? AI[v.solo.level].name + ' ' + v.snap.score1 + ':' + v.snap.score2 : 'тренировка');
}

// === ТРЕНИРОВКА: фолы без наказания, удар можно вернуть ===
const trainHist = [];
function trainMark(ang, p) {
  trainHist.push({ s: snapshot(null), ang, p, shots: solo.shots, pots: solo.pots });
  if (trainHist.length > 50) trainHist.shift();
}
function trainUndo() {
  if (!isTrain()) return;
  const h = trainHist.pop(); if (!h) { toast('Возвращать нечего'); return; }
  const g = gameState; g.stroke = null; g.ballsMoving = false; referee = null; physAcc = 0;
  applySnapshot(h.s); solo.shots = h.shots; solo.pots = h.pots;
  g.aimAngle = h.ang; g.aimPower = h.p; setPowerUI(h.p); if (g.phase === 'place') handMode = 'aim';
  shownShot = Math.min(shownShot, g.shotSeq); updateHUD(); setStatus(phaseStatus()); saveGame();
}
function trainHand() {
  if (!isTrain() || gameState.ballsMoving || gameState.stroke || !gameScreen.classList.contains('active')) return;
  if (gameState.phase === 'place' && gameState.hand && gameState.hand.brk) { toast('Разбой — из дома: поставьте биток за линию'); return; }
  const was = balls[0].active ? { x: balls[0].x, y: balls[0].y } : null;
  enterPlace(1, { zone: 'table' });
  if (was) { balls[0].x = was.x; balls[0].y = was.y; ballsVersion++; aimAtTarget(); }
  setStatus(phaseStatus());
}
function resolveTrain(v) {
  const g = gameState, cueIn = v.potted.includes(0);
  g.breakShot = false; g.hand = null; solo.shots++;
  g.verdict = null;
  for (const i of v.potted) { if (g.kind === 'moscow' && i === 0) continue; solo.pots++; g.score1++; popScore(1); }
  const left = balls.filter(b => b.active && (g.kind === 'free' || b.number > 0)).length;
  if (left < (g.kind === 'free' ? 2 : 1)) {
    toast('Стол чист! Новая пирамида', 'gold');
    const n = g.score1; initGame(g.kind, 1); gameState.score1 = n; updateHUD(); return;
  }
  if (g.kind === 'moscow' && cueIn) { if (!v.foul) toast('Свояк! Биток с руки', 'gold'); enterPlace(1, { zone: 'table' }); }
  else enterAim(1);
  if (v.foul) toast('В партии это фол. ' + foulText(v), 'top', 3600);
  else if (v.brk) toast('Правильный разбой', 'good');
}
