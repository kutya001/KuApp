'use strict';
/* ═══ HUD ═══ */
function pop(el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
function showScore(score, gained) {
  const el = $('#hud-score'), s = fmt(score);
  if (el.textContent !== s) { el.textContent = s; pop(el); }
  if (gained > 0 && settings.anim !== 'off') {
    const p = document.createElement('i'); p.className = 'plus'; p.textContent = '+' + fmt(gained);
    $('#st-score').appendChild(p); setTimeout(() => p.remove(), 800);
  }
  if (!G.practice && score > G.bestShown) { G.bestShown = score; $('#hud-best').textContent = fmt(score); }
}
// Полоса под полем: путь лучшей плитки к цели (классика, без отмены) или остаток времени («На время»)
function showGoal(maxE, won) {
  if (G.mode === 'timed') return;
  const g = $('#goal');
  g.classList.remove('time', 'low');
  g.classList.toggle('done', won);
  $('#goal-l').innerHTML = `Лучшая плитка <b>${V(maxE)}</b>`;
  $('#goal-r').textContent = (won ? '✓ ' : '🏁 ') + V(G.target);
  $('#goal-bar').style.width = (won ? 100 : clamp((maxE - 1) / (G.target - 1), 0, 1) * 100).toFixed(1) + '%';
}
function showThird(won) {
  if (G.mode === 'timed') return;
  $('#hud-third').textContent = V(G.target) + (won ? ' ✓' : '');
}
// шаг анимации начался — счёт и ход на экране меняются вместе с плитками
function hudStep(step) {
  showScore(step.score, step.gained);
  $('#g-moves').textContent = fmt(step.moves);
  showThird(step.won);
  showGoal(step.maxE, step.won);
  const topE = step.born.reduce((m, b) => Math.max(m, b.e), 0);
  if (topE) { sfx.merge(topE); if (topE >= 7) vib(topE >= 10 ? 25 : 12); } else sfx.move();
}
function syncHud() {
  $('#g-title').textContent = `${MODES[G.mode].short} · ${G.n}×${G.n}${G.practice ? ' · ТРЕНИРОВКА' : ''}`;
  $('#g-moves').textContent = fmt(G.moves);
  $('#hud-score').textContent = fmt(G.score);
  G.bestShown = G.practice ? rec(G.slot).best : Math.max(rec(G.slot).best, G.score);
  $('#hud-best').textContent = fmt(G.bestShown);
  const third = $('#hud-third');
  third.classList.remove('low');
  if (G.mode === 'timed') {
    $('#hud-third-label').textContent = 'Время'; third.textContent = fmtClock(G.timeLeft); G.lastSec = Math.ceil(G.timeLeft / 1000);
    const g = $('#goal'); g.classList.remove('done'); g.classList.add('time');
    $('#goal-l').textContent = '⏱ Время'; drawClock();
  } else { $('#hud-third-label').textContent = 'Цель'; showThird(G.won); showGoal(E2048.maxExp(G.cells), G.won); }
  updateUndo(); updateHint();
}
function updateUndo() {
  const b = $('#btn-undo'), badge = $('#undo-badge');
  const show = G.active && G.mode === 'classic';
  b.hidden = !show;
  if (!show) return;
  badge.textContent = G.practice ? '∞' : String(G.undoLeft);
  badge.classList.toggle('zero', !G.practice && G.undoLeft <= 0);
  b.disabled = !G.hist.length || G.over;
  b.title = G.practice ? 'Отменить ход (Z) — тренировка' : G.undoLeft > 0 ? `Отменить ход (Z) — осталось ${G.undoLeft}` : 'Отмены закончились — дальше тренировка';
  updateHint();
}
const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
function updateHint() {
  const how = coarse() ? 'Свайп по полю' : 'Стрелки / WASD или мышь';
  let t;
  if (G.mode === 'classic') t = G.practice ? `${how} · 🎓 тренировка` : `${how} · ↶ отмен осталось: ${G.undoLeft}`;
  else if (G.mode === 'timed') t = G.timerOn ? `${how} · ⏸ останавливает время` : `${how} · время пойдёт с первого хода`;
  else t = `${how} · 🔥 без отмены`;
  $('#g-hint').textContent = t;
}
// «На время»: часы, последние 10 секунд — красным, последние 5 — с тиканьем
function drawClock() {
  const el = $('#hud-third'), s = fmtClock(G.timeLeft);
  if (el.textContent !== s) el.textContent = s;
  const low = G.timerOn && !G.over && G.timeLeft <= 10000;
  el.classList.toggle('low', low);
  $('#goal-bar').style.width = (G.timeLeft / TIMED_MS * 100).toFixed(2) + '%';
  $('#goal').classList.toggle('low', low);
  const gr = $('#goal-r');
  if (gr.textContent !== s) gr.textContent = s;
  const sec = Math.ceil(G.timeLeft / 1000);
  if (G.timerOn && !G.over && sec < G.lastSec && sec >= 1 && sec <= 5) sfx.tick();
  G.lastSec = sec;
}

/* ── Итоги партии ── */
function fillOver() {
  const timeUp = G.reason === 'time';
  const h = $('#over-title');
  h.textContent = timeUp ? 'ВРЕМЯ ВЫШЛО' : 'ИГРА ОКОНЧЕНА';
  h.className = timeUp || G.won ? 'win' : 'lose';
  $('#over-best').hidden = !(!G.practice && G.score > G.bestAtStart && G.score >= rec(G.slot).best);
  $('#over-score').textContent = fmt(G.score);
  let sub = timeUp ? '⏱ Три минуты прошли' : (G.won ? `🏆 Цель ${V(G.target)} собрана · ходов больше нет` : 'Ходов больше нет: поле заполнено');
  if (G.practice) sub += ' · тренировка — без рекорда';
  $('#over-sub').textContent = sub;
  const r = rec(G.slot), mx = E2048.maxExp(G.cells);
  const rows = [['Поле', `${G.n}×${G.n} · ${MODES[G.mode].name}`], ['Лучшая плитка', V(mx)], ['Ходов', fmt(G.moves)]];
  const clock = TIMED_MS - G.timeLeft;
  if (G.mode === 'timed') rows.push(['Ходов в минуту', clock > 5000 ? Math.round(G.moves / (clock / 60000)) : '—']);
  else rows.push(['Время', fmtDur(G.playMs)]);
  if (G.mode === 'classic' && G.undoUsed) rows.push(['Отмен', fmt(G.undoUsed)]);
  rows.push(['Рекорд', fmt(r.best)]);
  $('#over-stats').innerHTML = rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
  const ou = $('#o-undo');
  ou.hidden = !(G.mode === 'classic' && G.hist.length);
  ou.textContent = G.practice ? '↶ Отменить ход' : G.undoLeft > 0 ? `↶ Отменить ход (осталось ${G.undoLeft})` : '↶ Отменить ход (тренировка)';
}
