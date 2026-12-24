'use strict';
/* ═══ HUD ═══ */
function pop(el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
function syncMoves() {
  const m = $('#hud-moves'), s = fmtN(G.moves);
  if (m.textContent !== s) { m.textContent = s; pop(m); }
  $('#g-place').textContent = F15.inPlaceCount(G.cells);
}
let lastClockText = '';
function drawClock() {
  const s = fmtClock(playMs());
  if (s !== lastClockText) { lastClockText = s; $('#hud-time').textContent = s; }
}
function syncHud() {
  $('#g-title').textContent = G.mode === 'daily' ? `ДЕНЬ ${fmtDate(G.daily).slice(0, 5)} · ${G.practice ? 'ТРЕНИРОВКА' : '4×4'}` : `${MODES[G.mode].short} · ${G.n}×${G.n}`;
  $('#g-total').textContent = G.n * G.n - 1;
  const r = stats.by[G.slot];
  $('#hud-best').textContent = r && (r.bm || r.bt) ? `${r.bm || '—'} · ${r.bt ? fmtClock(r.bt) : '—'}` : '—';
  $('#st-best').title = r && (r.bm || r.bt) ? `Рекорд: ${r.bm ? r.bm + ' ' + movesWord(r.bm) : '—'}, лучшее время ${r.bt ? fmtTime(r.bt) : '—'}` : 'Рекордов пока нет';
  $('#btn-new2').hidden = G.mode === 'daily';
  lastClockText = ''; drawClock();
  syncMoves(); syncTools(); applyView();
  if (!hintKey) updateHint();
}
function syncTools() {
  const pic = G.mode === 'pic';
  $('#tools').classList.toggle('pic', pic);
  $('#t-peek').hidden = !pic; $('#t-nums').hidden = !pic;
  $('#t-nums').classList.toggle('on', settings.nums);
  $('#t-nums').setAttribute('aria-pressed', settings.nums ? 'true' : 'false');
  const ts = $('#t-solve');
  ts.querySelector('.ico').textContent = G.demo ? '⏹' : '🤖';
  ts.querySelector('.lbl').textContent = G.demo ? 'Стоп' : 'Решение';
  ts.classList.toggle('on', G.demo);
  $('#t-hint').disabled = G.won || G.demo; ts.disabled = G.won;
}
const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
function setHintText(t, cls) { const el = $('#g-hint'); el.textContent = t; el.className = 'ku-hint' + (cls ? ' ' + cls : ''); }
function updateHint() {
  if (!G.active) return;
  if (G.demo) return;
  if (G.won) { setHintText(G.shown ? '🤖 Собрано показом решения' : '🏆 Собрано!', 'tip'); return; }
  if (G.shown) { setHintText('🤖 Решение показано — партия не засчитывается', 'warn'); return; }
  if (G.practice) { setHintText('🎓 Тренировка — пятнашки дня уже собраны сегодня', ''); return; }
  if (G.hints) { setHintText(`💡 С подсказками (${G.hints}) — без рекорда`, 'warn'); return; }
  setHintText(coarse() ? 'Тап по плитке в ряду с пустой клеткой · свайп' : 'Клик по плитке в ряду с пустой · стрелки / WASD', '');
}

/* ── Окно итогов ── */
function fillWin(res) {
  const shown = G.shown, r = rec(G.slot);
  const h = $('#win-title');
  h.textContent = shown ? 'РЕШЕНИЕ ПОКАЗАНО' : G.mode === 'daily' ? (G.practice ? 'СОБРАНО!' : 'ПЯТНАШКИ ДНЯ!') : 'СОБРАНО!';
  h.className = shown ? '' : 'win';
  const b = [];
  if (res.newM) b.push('<span>🏆 Рекорд ходов!</span>');
  if (res.newT) b.push('<span>⏱ Рекорд времени!</span>');
  if (res.perfect && res.clean) b.push('<span>💎 Кратчайшее решение!</span>');
  if (res.clean && !res.newM && !res.newT && r.cw === 1 && !G.practice && G.mode !== 'daily' && !res.ach.length) b.push('<span>🎉 Первая сборка поля!</span>');
  if (res.firstDaily && res.streak > 1) b.push(`<span>🔥 Серия ${res.streak} ${plural(res.streak, 'день', 'дня', 'дней')}</span>`);
  if (G.hints && !shown) b.push(`<span class="plain">💡 С подсказками — без рекорда</span>`);
  if (shown) b.push('<span class="plain">🤖 Не засчитывается</span>');
  if (G.practice) b.push('<span class="plain">🎓 Тренировка</span>');
  for (const a of res.ach) b.push(`<span class="ach">${a.icon} ${a.title}</span>`);
  $('#win-badges').innerHTML = b.join('');
  $('#win-moves').textContent = fmtN(G.moves);
  $('#win-sub').textContent = `${movesWord(G.moves)} · ${fmtTime(res.t)}`;
  const rows = [['Поле', `${G.n}×${G.n} · ${MODES[G.mode].name}`]];
  if (G.mode === 'daily') rows[0][1] = `4×4 · ${fmtDate(G.daily)}`;
  rows.push(['Время', fmtTime(res.t)]);
  if (G.n === 3 && G.opt) rows.push(['Кратчайшее решение', `${G.opt} ${movesWord(G.opt)}`]);
  if (!shown && !G.practice) rows.push(['Рекорд ходов', r.bm ? fmtN(r.bm) : '—'], ['Лучшее время', r.bt ? fmtTime(r.bt) : '—']);
  if (G.hints) rows.push(['Подсказок', fmtN(G.hints)]);
  if (G.mode === 'daily' && !G.practice && !shown) rows.push(['Серия дней', `🔥 ${curStreak()}`]);
  $('#win-stats').innerHTML = rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
  $('#w-again').textContent = G.mode === 'daily' ? `🎮 Новая игра ${settings.n}×${settings.n}` : '🔄 Играть снова';
}
