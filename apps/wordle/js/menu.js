'use strict';
/* ═══ Пауза и меню ═══ */
function pause() {
  if (screen !== 'game' || !G || G.over || busy || paused) return;
  paused = true;
  clockStop(); persist();
  $('#pause-info').textContent = MODE_NAME[G.mode] + ' · ' + WE.lettersWord(G.L) + ' · попытка ' + Math.min(G.guesses.length + 1, TRIES) + ' из ' + TRIES +
    (G.started ? ' · ' + WE.fmtTime(G.t) : '');
  $('#p-new').hidden = !(G.mode === 'free' && !G.guesses.length);
  $('#p-giveup').hidden = !G.guesses.length;
  openOv('ov-pause');
}
function resume() { if (!paused) return; closeOv('ov-pause'); paused = false; resumeClock(); }
function toMenu() {
  clearTimers(); clockStop();
  if (G && !G.over) persist();
  busy = false;
  closeAll();
  showScreen('menu');
}

/* ═══ Размеры: плитки — по свободному месту; в альбомной ориентации поле слева, клавиатура справа ═══ */
function layout() {
  if (screen !== 'game' || !G) return;
  const sc = $('#screen-game'), W = innerWidth, H = innerHeight;
  const land = W > H * 1.2 && H < 560;
  sc.classList.toggle('land', land);
  const kbd = $('#kbd'), board = $('#board'), area = $('#board-area'), play = $('#play'), L = G.L, FRAME = 20;
  if (land) {
    const ph = play.clientHeight, pw = play.clientWidth;
    const gap = clamp(Math.round(ph / 64), 4, 7);
    let ts = Math.floor((ph - FRAME - 5 * gap) / 6);
    ts = Math.min(ts, Math.floor((pw - 14 - 330 - FRAME - (L - 1) * gap) / L), 64);   // клавиатуре — не меньше 330px
    ts = Math.max(20, ts);
    board.style.setProperty('--ts', ts + 'px'); board.style.setProperty('--tg', gap + 'px');
    area.style.width = (ts * L + gap * (L - 1) + FRAME) + 'px';
    kbd.style.setProperty('--kh', clamp(Math.floor((ph - 12) / 3), 32, 54) + 'px');
    return;
  }
  area.style.width = '';
  kbd.style.removeProperty('--kh');
  const aw = area.clientWidth, ah = area.clientHeight;
  if (!aw || !ah) return;
  const gap = clamp(Math.round(Math.min(aw / L, ah / 6) * 0.09), 4, 8);
  const ts = Math.max(20, Math.floor(Math.min((aw - FRAME - (L - 1) * gap) / L, (ah - FRAME - 5 * gap) / 6, 66)));
  board.style.setProperty('--ts', ts + 'px'); board.style.setProperty('--tg', gap + 'px');
}
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(layout, 60); });

/* ═══ Меню ═══ */
function dailyState(L) {
  const td = today(), rec = daily[L][td], st = WE.streakOf(recOf('daily', L), td);
  if (rec && rec.r !== undefined) return (rec.r ? '✓ Отгадано за ' + rec.r + ' из ' + TRIES : '✗ Не отгадано') + (st > 0 ? ' · 🔥 ' + st : '') + '\nновое через ' + untilMidnightWords();
  if (rec && rec.g.length) return '▶ Продолжить · попытка ' + Math.min(rec.g.length + 1, TRIES) + ' из ' + TRIES;
  return '№' + WE.dailyNumber(td) + ' · одно слово на день' + (st > 0 ? ' · 🔥 ' + st : '');
}
function refreshMenu() {
  const L = settings.len;
  $$('#len-seg button').forEach(b => { const on = +b.dataset.len === L; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
  const W = WORDS.get(L);
  $('#dict-info').textContent = '📚 Загадываемых слов: ' + fmt(W.answers.length) + ' · в словаре: ' + fmt(W.allowed.size);
  $('#daily-sub').textContent = dailyState(L);
  const s = saves[L], fr = recOf('free', L);
  $('#free-sub').textContent = s && (s.g.length || s.c) ? '▶ Продолжить · попытка ' + Math.min(s.g.length + 1, TRIES) + ' из ' + TRIES
    : 'Серия: ' + fr.cur + ' • Лучшая: ' + fr.best;
  $('#pill-hit').textContent = (settings.contrast ? '🟧' : '🟩') + ' На месте';
  $('#pill-near').textContent = (settings.contrast ? '🟦' : '🟨') + ' Есть в слове';
  $('#menu-hard').hidden = !settings.hard;
  let p = 0, w = 0, best = 0;
  for (const k in stats.by) { const r = stats.by[k]; p += r.p; w += r.w; best = Math.max(best, r.best); }
  $('#menu-stats').textContent = p ? 'Сыграно: ' + fmt(p) + ' • Побед: ' + Math.round(w / p * 100) + '% • Лучшая серия: ' + best : 'Сыграйте первую партию';
}
$$('#len-seg button').forEach(b => b.addEventListener('click', () => {
  settings.len = +b.dataset.len; saveSettings(); sfx.click(); refreshMenu();
}));
