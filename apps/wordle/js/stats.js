'use strict';
/* ═══ Статистика ═══ */
let stLen = 5, stMode = 'daily';
function openStats() {
  stLen = G && screen === 'game' ? G.L : settings.len;
  stMode = G && screen === 'game' ? G.mode : 'daily';
  renderStats(); openOv('ov-stats');
}
function renderStats() {
  $$('#st-len button').forEach(b => b.classList.toggle('active', +b.dataset.len === stLen));
  $$('#st-mode button').forEach(b => b.classList.toggle('active', b.dataset.mode === stMode));
  const rec = recOf(stMode, stLen), daily_ = stMode === 'daily';
  const items = [['Сыграно', rec.p, ''], ['Побед', WE.winRate(rec) + '%', 'good'], [daily_ ? 'Серия дней' : 'Серия', WE.streakOf(rec, daily_ ? today() : ''), ''], ['Лучшая серия', rec.best, 'gold']];
  $('#st-grid').innerHTML = items.map(([l, v, c]) => '<div class="ku-stat ' + c + '"><span>' + l + '</span><b>' + v + '</b></div>').join('');
  $('#st-note').textContent = daily_ ? 'Серия дней — сколько дней подряд отгадано слово дня. Пропуск дня или проигрыш обнуляют её.'
    : 'Серия — победы подряд. Подсвечена последняя партия.';
  renderDist($('#st-dist'), rec, rec.last > 0 ? rec.last : 0);
  let p = 0, w = 0, dw = 0, best = 0;
  for (const k in stats.by) { const r = stats.by[k]; p += r.p; w += r.w; if (k.startsWith('daily')) dw += r.w; best = Math.max(best, r.best); }
  const time = hist.reduce((a, h) => a + (h.s || 0), 0);
  $('#st-total').innerHTML = [['Партий', fmt(p)], ['Угадано слов', fmt(w)], ['Побед', (p ? Math.round(w / p * 100) : 0) + '%'], ['Слов дня', fmt(dw)],
    ['Лучшая серия', best], ['Достижений', Object.keys(unlocked).length + ' / ' + ACH.length]]
    .map(([a, b]) => '<div class="st-card"><b>' + b + '</b><span>' + a + '</span></div>').join('') +
    (time ? '<div class="st-card"><b>' + WE.fmtTime(time * 1000) + '</b><span>В игре (последние 100)</span></div>' : '');
}
$$('#st-len button').forEach(b => b.addEventListener('click', () => { stLen = +b.dataset.len; sfx.click(); renderStats(); }));
$$('#st-mode button').forEach(b => b.addEventListener('click', () => { stMode = b.dataset.mode; sfx.click(); renderStats(); }));

/* ═══ Достижения ═══ */
const ACH = [
  { id: 'first_win', icon: '🏆', title: 'Первое слово', desc: 'Угадайте первое слово' },
  { id: 'first_try', icon: '🎯', title: 'С первого раза', desc: 'Угадайте слово с первой попытки' },
  { id: 'two_tries', icon: '⚡', title: 'Молния', desc: 'Угадайте слово за две попытки' },
  { id: 'last_try', icon: '😅', title: 'На волоске', desc: 'Угадайте слово с шестой, последней попытки' },
  { id: 'streak_5', icon: '🔥', title: 'В ударе', desc: '5 побед подряд в одном режиме и длине' },
  { id: 'streak_15', icon: '💎', title: 'Непобедимый', desc: '15 побед подряд в одном режиме и длине' },
  { id: 'daily_1', icon: '📅', title: 'Слово дня', desc: 'Отгадайте слово дня' },
  { id: 'daily_7', icon: '🗓️', title: 'Неделя слов', desc: 'Отгадывайте слово дня 7 дней подряд' },
  { id: 'hard_win', icon: '🧠', title: 'Без поблажек', desc: 'Победа в сложном режиме' },
  { id: 'hard_7', icon: '🏔️', title: 'Вершина', desc: 'Угадайте слово из 7 букв в сложном режиме' },
  { id: 'all_lens', icon: '🧩', title: 'Все длины', desc: 'Угадайте слова из 4, 5, 6 и 7 букв' },
  { id: 'long_3', icon: '📏', title: 'Длинный ход', desc: 'Угадайте слово из 7 букв за три попытки или быстрее' },
  { id: 'wins_50', icon: '📚', title: 'Эрудит', desc: 'Угадайте 50 слов' },
  { id: 'wins_200', icon: '🎓', title: 'Знаток', desc: 'Угадайте 200 слов' }
];
let unlocked = (() => { const o = asObj(store.get(KEYS.ach, null)), u = {}; for (const a of ACH) if (Number.isFinite(o[a.id]) && o[a.id] > 0) u[a.id] = o[a.id]; return u; })();
// условия считаются по статистике и истории — поэтому накопленное прежней версией открывается само (молча)
function checkAch(silent) {
  const recs = Object.keys(stats.by).map(k => [k, stats.by[k]]);
  const sum = f => recs.reduce((a, [k, r]) => a + f(k, r), 0);
  const wins = sum((k, r) => r.w), best = recs.reduce((a, [, r]) => Math.max(a, r.best), 0);
  const distAny = i => recs.some(([, r]) => r.dist[i] > 0);
  const dailyWins = sum((k, r) => k.startsWith('daily') ? r.w : 0);
  const dailyBest = recs.reduce((a, [k, r]) => k.startsWith('daily') ? Math.max(a, r.best) : a, 0);
  const won = L => (stats.by['free' + L] ? stats.by['free' + L].w : 0) + (stats.by['daily' + L] ? stats.by['daily' + L].w : 0) > 0;
  const long3 = ['free7', 'daily7'].some(k => stats.by[k] && stats.by[k].dist.slice(0, 3).some(x => x > 0));
  const cond = {
    first_win: wins >= 1, first_try: distAny(0), two_tries: distAny(1), last_try: distAny(5), streak_5: best >= 5, streak_15: best >= 15,
    daily_1: dailyWins >= 1, daily_7: dailyBest >= 7, hard_win: hist.some(h => h.h && h.n > 0), hard_7: hist.some(h => h.h && h.n > 0 && h.L === 7),
    all_lens: LENS.every(won), long_3: long3, wins_50: wins >= 50, wins_200: wins >= 200
  };
  const got = [];
  for (const a of ACH) if (cond[a.id] && !unlocked[a.id]) { unlocked[a.id] = Date.now(); got.push(a); }
  if (got.length) { store.set(KEYS.ach, unlocked); if (!silent) vib([50, 50, 100]); }
  return got;
}
function openAch() {
  $('#ach-count').textContent = Object.keys(unlocked).length + ' / ' + ACH.length;
  $('#ach-list').innerHTML = ACH.map(a => {
    const u = unlocked[a.id];
    return '<div class="ach-item' + (u ? ' unlocked' : '') + '"><div class="ach-icon">' + (u ? a.icon : '🔒') + '</div><div class="ach-info"><h4>' + a.title +
      '</h4><p>' + a.desc + (u ? ' · ' + new Date(u).toLocaleDateString('ru-RU') : '') + '</p></div></div>';
  }).join('');
  openOv('ov-ach', '[data-close]');
}

/* ═══ История ═══ */
function openHistory() {
  const el = $('#history-list');
  if (!hist.length) el.innerHTML = '<div class="empty">Здесь появятся сыгранные партии</div>';
  else el.innerHTML = hist.map(x => {
    const rows = x.r.split('.').filter(Boolean), d = new Date(x.t);
    const grid = '<div class="h-grid" style="grid-template-columns:repeat(' + x.L + ',7px)" aria-hidden="true">' +
      rows.map(r => [...r].map(c => '<i class="' + (c === '2' ? 'hit' : c === '1' ? 'near' : '') + '"></i>').join('')).join('') + '</div>';
    const when = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const what = (x.m === 'daily' ? '📅 Слово дня №' + (Number.isInteger(x.d) ? x.d : '?') : '🎲 Свободная') + ' · ' + WE.lettersWord(x.L) + (x.h ? ' · ★' : '');
    const res = x.n ? x.n + '/' + TRIES : (x.gu ? '🏳' : '✗');
    return '<div class="h-item">' + grid + '<div class="h-info"><h4>' + x.w + '</h4><p>' + what + '<br>' + when + (Number.isFinite(x.s) && x.s > 0 ? ' · ' + WE.fmtTime(x.s * 1000) : '') +
      '</p></div><div class="h-res ' + (x.n ? 'win' : 'lose') + '" aria-label="' + (x.n ? 'угадано за ' + x.n : 'не угадано') + '">' + res + '</div></div>';
  }).join('');
  openOv('ov-history', '[data-close]');
}
