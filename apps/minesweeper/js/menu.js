'use strict';
/* ═══ Меню ═══ */
function refreshMenu() {
  const ng = settings.noGuess;
  $$('#mode-seg button').forEach(b => b.classList.toggle('active', (b.dataset.ng === '1') === ng));
  const lbl = (lv, def) => { const b = bestOf(keyOf(lv, ng)); return b ? 'Рекорд: ' + fmtT1(b) : def; };
  $('#best-easy').textContent = lbl('easy', '10 мин');
  $('#best-medium').textContent = lbl('medium', '16×16 · 40 мин');
  $('#best-hard').textContent = lbl('hard', '30×16 · 99 мин');
  const c = settings.custom;
  $('#best-custom').textContent = `${c.w}×${c.h} · ${c.n} ${plural(c.n, 'мина', 'мины', 'мин')}` + (bestOf(keyOf('custom', ng && ngAllowed(c.w, c.h, c.n))) ? ' · рекорд ' + fmtT1(bestOf(keyOf('custom', ng && ngAllowed(c.w, c.h, c.n)))) : '');
  $('#best-sprint').textContent = lbl('sprint', '3 поля подряд');
  const td = dateKey(new Date());
  $('#best-daily').textContent = daily.done[td] ? `✓ Сегодня: ${fmtT1(daily.done[td])}` + (dailyStreak() > 1 && daily.last === td ? ` · 🔥${dailyStreak()}` : '') : daily.att === td ? 'Попытка была — дальше тренировка' : (dailyStreak() > 0 ? `Серия 🔥${dailyStreak()} — не прервите` : '16×16 · одно на день');
  dropStaleSave();
  const s = loadSave();
  $('#btn-continue').hidden = !s;
  $('#btn-easy').classList.toggle('primary', !s); $('#btn-easy').classList.toggle('green', !!s);
  if (s) $('#continue-sub').textContent = s.between ? `Забег · поле ${s.o.sc + 1} из 3 · ${fmtT(s.o.sa | 0)}` : `${levelName(s.o.lv)}${s.o.ng ? ' · без угадывания' : ''} · ${fmtT(s.o.el + (s.o.sa | 0))} · открыто ${Math.floor(s.op / (s.o.w * s.o.h - s.o.n) * 100)}%`;
  const got = ACHIEVEMENTS.filter(a => unlocked[a.id]).length, T = stats.total;
  $('#menu-stats').textContent = `Сыграно игр: ${fmt(T.games)} • Побед: ${fmt(T.wins)} • Достижений: ${got}/${ACHIEVEMENTS.length}`;
  $('#menu-hint').innerHTML = coarse() ? 'Тап — открыть · удержание — флаг · тап по числу — открыть соседей<br>Большие поля: щипок — масштаб, палец — прокрутка' : 'Клик — открыть · ПКМ — флаг · клик по числу — открыть соседей<br>Клавиши: стрелки, пробел, F — флаг · H — подсказка · R — новое поле · P — пауза';
}
$$('#mode-seg button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.noGuess = b.dataset.ng === '1'; saveSettings(); refreshMenu(); }));
async function startFromMenu(lv) {
  sfx.click();
  if (loadSave()) {
    const ok = window.KuArcade && KuArcade.confirm ? await KuArcade.confirm('Начатая партия будет засчитана как поражение.', { title: 'НОВАЯ ИГРА?', ok: 'Начать', cancel: 'Отмена', danger: true }) : true;
    if (!ok) return;
    const s = loadSave(); if (s && !s.o.practice && !s.o.replay) { const r = rec(keyOf(s.o.lv, !!s.o.ng, s.between ? { w: 9, h: 9, n: 10 } : s.o)); r.g++; r.cur = 0; stats.total.games++; saveStats(); }
    store.del(KEYS.save);
  }
  startGame(lv);
}
$('#btn-easy').addEventListener('click', () => startFromMenu('easy'));
$('#btn-medium').addEventListener('click', () => startFromMenu('medium'));
$('#btn-hard').addEventListener('click', () => startFromMenu('hard'));
$('#btn-sprint').addEventListener('click', () => startFromMenu('sprint'));
$('#btn-daily').addEventListener('click', () => startFromMenu('daily'));
$('#btn-custom').addEventListener('click', () => { sfx.click(); renderCustom(); openOv('ov-custom'); });

/* ── Своё поле ── */
function renderCustom() {
  const c = settings.custom, d = density(c.w, c.h, c.n);
  $('#cu-w').textContent = c.w; $('#cu-h').textContent = c.h; $('#cu-n').textContent = c.n;
  let info = `Плотность ${Math.round(d * 100)}% · клеток ${c.w * c.h} · максимум мин ${MSE.maxMines(c.w, c.h)}.`;
  if (settings.noGuess) info += ngAllowed(c.w, c.h, c.n) ? ' Поле будет без угадывания.' : ` <b>Без угадывания — только до ${Math.round(ngLimit(c.w, c.h) * 100)}% мин</b> на таком поле: будет обычное поле.`;
  else info += ' Режим: классика.';
  $('#cu-info').innerHTML = info;
}
$$('[data-cu]').forEach(b => b.addEventListener('click', () => {
  const c = settings.custom, k = b.dataset.cu, d = +b.dataset.d, L = MSE.LIMITS;
  if (k === 'w') c.w = clamp(c.w + d, L.wMin, L.wMax);
  if (k === 'h') c.h = clamp(c.h + d, L.hMin, L.hMax);
  if (k === 'n') c.n = clamp(c.n + d, 1, MSE.maxMines(c.w, c.h));
  c.n = clamp(c.n, 1, MSE.maxMines(c.w, c.h));
  saveSettings(); renderCustom(); sfx.click();
}));
$$('[data-preset]').forEach(b => b.addEventListener('click', () => { const [w, h, n] = b.dataset.preset.split(',').map(Number); Object.assign(settings.custom, { w, h, n }); saveSettings(); renderCustom(); sfx.click(); }));
$('#cu-play').addEventListener('click', () => { $('#ov-custom').classList.remove('open'); refreshMenu(); startFromMenu('custom'); });

/* ── Статистика ── */
let stTab = 'easy', stNg = false;
function renderStats() {
  $$('#st-tabs button').forEach(b => b.classList.toggle('active', b.dataset.k === stTab));
  const modal = stTab !== 'daily';
  $('#st-mode').hidden = !modal;
  $$('#st-mode button').forEach(b => b.classList.toggle('active', (b.dataset.ng === '1') === stNg));
  const k = stTab === 'daily' ? 'daily' : keyOf(stTab, stNg), r = stats.by[k] || blankRec();
  const pct = r.g ? Math.round(r.w / r.g * 100) + '%' : '—';
  const avg = r.w ? fmtT1(r.sumT / r.w) : '—';
  const bestRate = r.times.reduce((m, x) => x.b ? Math.max(m, x.b / (x.t / 1000)) : m, 0);
  const cards = [['Игр', fmt(r.g)], ['Побед', fmt(r.w)], ['% побед', pct], ['Серия', fmt(r.cur)], ['Лучшая серия', fmt(r.best)], ['Среднее время', avg], ['Лучшее 3BV/с', bestRate ? bestRate.toFixed(2) : '—']];
  if (stTab === 'daily') cards.push(['Дней подряд', fmt(dailyStreak())], ['Рекорд серии', fmt(daily.best)]);
  $('#st-grid').innerHTML = cards.map(([l, v]) => `<div class="st-card"><div class="sv">${v}</div><div class="sl">${l}</div></div>`).join('');
  $('#st-times').innerHTML = r.times.length
    ? r.times.map((x, q) => `<div><span>${q + 1}.</span><b>${fmtT1(x.t)}</b><span>${x.b ? '3BV ' + x.b + ' · ' + (x.b / (x.t / 1000)).toFixed(2) + '/с' : ''}${x.d ? ' · ' + new Date(x.d).toLocaleDateString('ru-RU') : ''}</span></div>`).join('')
    : '<div class="empty">Побед пока нет</div>';
  const T = stats.total;
  $('#st-total').innerHTML = [['Игр', fmt(T.games)], ['Побед', fmt(T.wins)], ['% побед', T.games ? Math.round(T.wins / T.games * 100) + '%' : '—'], ['Мин обезврежено', fmt(T.defused)], ['Время в игре', fmtT(T.playTime * 1000)], ['Очки', fmt(T.score)]]
    .map(([l, v]) => `<div class="st-card"><div class="sv">${v}</div><div class="sl">${l}</div></div>`).join('');
}
$$('#st-tabs button').forEach(b => b.addEventListener('click', () => { stTab = b.dataset.k; renderStats(); }));
$$('#st-mode button').forEach(b => b.addEventListener('click', () => { stNg = b.dataset.ng === '1'; renderStats(); }));
$('#btn-stats').addEventListener('click', () => { sfx.click(); stNg = settings.noGuess; renderStats(); openOv('ov-stats'); });

/* ── Достижения, история, правила ── */
function renderAch() {
  const got = ACHIEVEMENTS.filter(a => unlocked[a.id]).length;
  $('#ach-count').textContent = `${got}/${ACHIEVEMENTS.length}`;
  $('#ach-list').innerHTML = ACHIEVEMENTS.map(a => { const u = unlocked[a.id]; return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${u ? a.icon : '🔒'}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${u ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : ''}</p></div></div>`; }).join('');
}
const OLD_MODES = { easy: 'Новичок', medium: 'Любитель', hard: 'Профи', sprint: 'Забег', custom: 'Своё поле', daily: 'Сапёр дня' };
function renderHistory() {
  const box = $('#history-list');
  if (!historyData.length) { box.innerHTML = '<div class="empty">История пуста</div>'; return; }
  box.innerHTML = historyData.slice(0, 60).map(h => {
    const size = /^\d+×\d+$/.test(h.size || '') ? ' · ' + h.size : '';
    const num = v => Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
    const extra = [num(h.b) ? '3BV ' + num(h.b) : '', num(h.hints) ? '💡' + num(h.hints) : '', h.ng === true ? '🧠' : ''].filter(Boolean).join(' · ');
    const when = Number.isFinite(h.date) ? new Date(h.date).toLocaleString('ru-RU') : '';
    return `<div class="ach-item"><div class="ach-icon">${h.win === true ? '🏆' : '💥'}</div><div class="ach-info"><h4>${Object.prototype.hasOwnProperty.call(OLD_MODES, h.mode) ? OLD_MODES[h.mode] : '—'}${size} — ${h.win === true ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ'}</h4><p>${fmtT1(num(h.dur))}${extra ? ' • ' + extra : ''}${when ? ' • ' + when : ''}</p></div></div>`;
  }).join('');
}
$('#btn-ach').addEventListener('click', () => { sfx.click(); renderAch(); openOv('ov-ach'); });
$('#btn-history').addEventListener('click', () => { sfx.click(); renderHistory(); openOv('ov-history'); });
$('#btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });

/* ── Настройки ── */
function renderThemeGrid() {
  const box = $('#theme-grid');
  box.innerHTML = Object.keys(THEMES).map(k => { const t = THEMES[k]; return `<button type="button" class="theme-card${settings.theme === k ? ' active' : ''}" data-theme="${k}">${t.name}<div class="theme-swatches"><span style="background:${t.accent}"></span><span style="background:${t.accent2}"></span><span style="background:${t.bg[0]}"></span></div></button>`; }).join('');
  box.querySelectorAll('.theme-card').forEach(b => b.addEventListener('click', () => { sfx.click(); applyTheme(b.dataset.theme); saveSettings(); renderThemeGrid(); }));
}
function openSettings() {
  $$('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  $$('#set-first button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.firstMove));
  renderThemeGrid(); openOv('ov-settings');
}
$$('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked; saveSettings();
  if (el.dataset.opt === 'sound' && el.checked) sfx.click();
  if (el.dataset.opt === 'vibration' && el.checked) vib(20);
  if (el.dataset.opt === 'marks' && !el.checked && G.mark) { for (let i = 0; i < G.mark.length; i++) if (G.mark[i] === 2) G.mark[i] = 0; dirty = true; }
}));
$$('#set-first button').forEach(b => b.addEventListener('click', () => { settings.firstMove = b.dataset.v; saveSettings(); $$('#set-first button').forEach(x => x.classList.toggle('active', x === b)); sfx.click(); }));
$('#btn-settings').addEventListener('click', () => { sfx.click(); openSettings(); });
function exportJSON() { return JSON.stringify({ game: 'minesweeper', version: 2, exported: new Date().toISOString(), settings, stats, daily, achievements: unlocked, history: historyData }, null, 2); }
$('#btn-export').addEventListener('click', () => { sfx.click(); $('#export-text').value = exportJSON(); openOv('ov-export'); });
$('#export-copy').addEventListener('click', async () => {
  const ta = $('#export-text'); let ok = false;
  try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (e) {}
  if (!ok) { try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e) {} }
  toast(ok ? '📋 Скопировано' : 'Выделите текст и скопируйте вручную', ok ? 'good' : 'bad');
});
$('#export-file').addEventListener('click', () => {
  try {
    const url = URL.createObjectURL(new Blob([$('#export-text').value], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'minesweeper-' + dateKey(new Date()) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) { toast('Не удалось сохранить файл — скопируйте текст', 'bad'); }
});
$('#btn-reset').addEventListener('click', async () => {
  sfx.click();
  const ok = window.KuArcade && KuArcade.confirm ? await KuArcade.confirm('Рекорды, статистика, история, достижения и сохранённая партия Сапёра будут удалены. Настройки останутся.', { title: 'СБРОСИТЬ ПРОГРЕСС?', ok: '💣 Сбросить', cancel: 'Отмена', danger: true }) : false;
  if (!ok) return;
  PROGRESS_KEYS.forEach(k => store.del(k));
  stats.total = { games: 0, wins: 0, defused: 0, playTime: 0, score: 0 }; stats.by = {};
  unlocked = {}; historyData = []; daily.done = {}; daily.last = ''; daily.streak = 0; daily.best = 0; daily.att = '';
  stats.total.played = 0;
  saveStats();
  refreshMenu(); toast('Прогресс Сапёра сброшен', 'good');
});
