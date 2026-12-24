'use strict';
/* ═══ Пауза, меню ═══ */
function openPause() {
  if (screen !== 'game' || paused || isOpen('ov-end') || modalOpen()) return;
  paused = true; stopActive();
  const local = S.mode !== 'net';
  $('pause-info').textContent = S.mode === 'net' ? 'Игра по сети не останавливается — соперник может сделать ход.'
    : S.over ? 'Партия окончена.' : 'Партия сохраняется — можно выйти в меню и вернуться позже.';
  $('p-restart').hidden = !local;
  $('p-restart').textContent = S.mode === 'ai' && !S.over && realGame(S.G, S.aSym) ? '🏳 Сдаться и начать заново' : '↻ Новая партия';
  showOv('ov-pause');
  renderBoard(false);
  saveGame();
}
function resume() {
  hideOv('ov-pause');
  if (!paused) return;
  paused = false;
  if (!S.over) startActive();
  renderBoard(false);
  if (S.aiHeld) { const r = S.aiHeld; S.aiHeld = null; aiReady(r); }
  else if (!S.over) setTurnStatus();
  if (S.resultPending) { S.resultPending = false; showOv('ov-end'); updateControls(); }
}
async function restartFromPause() {
  if (S.mode === 'net') return;
  if (!S.over && S.G.moves.length >= 2) {
    const resign = S.mode === 'ai' && realGame(S.G, S.aSym);
    const ok = await KuArcade.confirm(resign ? 'Партия будет засчитана поражением.' : 'Текущая партия будет прервана.',
      { title: resign ? 'СДАТЬСЯ?' : 'НОВАЯ ПАРТИЯ?', ok: resign ? 'Сдаться' : 'Начать заново', cancel: 'Отмена', danger: true });
    if (!ok) return;
    if (resign) {
      recordResign({ v: S.v, lvl: S.lvl, a: S.aSym, G: S.G, ms: activeNow() });
      S.series.b++;
    }
  }
  hideOv('ov-pause'); paused = false;
  store.del(KEY.save);
  beginRound(false);
}
function toMenu() {
  if (screen === 'game' && !S.over) saveGame();
  cancelAI(); leaveNet();
  clearTimeout(S.endTimer);
  paused = false;
  ['ov-pause', 'ov-end'].forEach(hideOv);
  showScreen('menu');
}
