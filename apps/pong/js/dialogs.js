'use strict';
/* ═══ Окна: правила, статистика, достижения, история, настройки ═══ */
$('btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });
$('btn-stats').addEventListener('click', () => { sfx.click(); renderStats(); openOv('ov-stats'); });
$('btn-ach').addEventListener('click', () => { sfx.click(); renderAch(); openOv('ov-ach'); });
$('btn-history').addEventListener('click', () => { sfx.click(); renderHistory(); openOv('ov-history'); });
$('btn-settings').addEventListener('click', () => { sfx.click(); renderSettings(); openOv('ov-settings'); });

function card(label, value, cls) { return `<div class="st-card${cls ? ' ' + cls : ''}"><div class="sv">${esc(value)}</div><div class="sl">${esc(label)}</div></div>`; }
function renderStats() {
  const s = stats, pct = (a, b) => a + b ? Math.round(100 * a / (a + b)) + '%' : '—';
  let h = '<h3>Общее</h3><div class="stats-grid">';
  h += card('Матчей сыграно', s.played) + card('Побед над ИИ', s.wins, 'good') + card('Серия побед: сейчас / лучшая', `${s.streak} / ${s.bestStreak}`, 'gold');
  h += card('Время в игре', fmtLong(s.time)) + card('Вдвоём', s.duo, 'c2') + card('Достижений', `${ACH.filter(a => unlocked[a.id]).length}/${ACH.length}`, 'gold');
  h += '</div><h3>Игра против ИИ</h3><div class="stats-grid">';
  h += card('Очков выиграно', s.ptsW, 'good') + card('Очков проиграно', s.ptsL) + card('Доля очков', pct(s.ptsW, s.ptsL));
  h += card('Партий выиграно', s.gamesW, 'good') + card('Партий проиграно', s.gamesL) + card('Эйсов', s.aces, 'gold');
  h += card('Лучший розыгрыш', s.longest) + card('Самый быстрый отбитый мяч', s.fastest ? kmh(s.fastest) + ' км/ч' : '—', 'c2') + card('Очков закруткой', s.curveWins);
  h += card('Ударов ракеткой', s.hits) + card('Кирпичей разбито', s.bricks) + card('Рекорд выживания', s.endless, 'gold');
  h += '</div><h3>Вид сверху: матчи по уровням</h3><table class="lvl-table"><tr><th>Уровень</th><th>Побед</th><th>Поражений</th><th>Доля</th></tr>';
  LEVEL_NAMES.forEach((n, i) => { h += `<tr><td>${n}</td><td><b class="ku-good">${s.aiW[i]}</b></td><td><b class="ku-bad">${s.aiL[i]}</b></td><td>${pct(s.aiW[i], s.aiL[i])}</td></tr>`; });
  h += '</table><h3>3D: матчи по уровням</h3><table class="lvl-table"><tr><th>Уровень</th><th>Побед</th><th>Поражений</th><th>Доля</th></tr>';
  LEVEL_NAMES.forEach((n, i) => { h += `<tr><td>${n}</td><td><b class="ku-good">${s.d3W[i]}</b></td><td><b class="ku-bad">${s.d3L[i]}</b></td><td>${pct(s.d3W[i], s.d3L[i])}</td></tr>`; });
  h += '</table><h3>Настольный теннис</h3><table class="lvl-table"><tr><th>Уровень</th><th>Побед</th><th>Поражений</th><th>Доля</th></tr>';
  LEVEL_NAMES.forEach((n, i) => { h += `<tr><td>${n}</td><td><b class="ku-good">${s.ttW[i]}</b></td><td><b class="ku-bad">${s.ttL[i]}</b></td><td>${pct(s.ttW[i], s.ttL[i])}</td></tr>`; });
  h += '</table><div class="stats-grid" style="margin-top:10px">';
  h += card('Самый сильный удар', s.ttFast ? s.ttFast + ' км/ч' : '—', 'c2') + card('Рекорд у стенки', s.wallBest, 'gold') + card('Рекорд в мишенях', s.targBest, 'gold');
  h += '</div><h3>Аркада и ретро</h3><div class="stats-grid">';
  h += card('Аркада: победы / поражения', `${s.arcadeW} / ${s.arcadeL}`) + card('Собрано усилений', s.items, 'gold') + card('Ретро: победы / поражения', `${s.retroW} / ${s.retroL}`);
  h += '</div><h3>Турнир и кампания</h3><div class="stats-grid">';
  h += card('Титулов чемпиона', s.titles, 'gold') + card('Матчей в турнире', s.tourMatches) + card('Побед в турнире', s.tourWins, 'good');
  h += card('Лучший этап турнира', `${tour.best}/${PC.TOUR.length}`) + card('Кампания', `${s.campaign}/${PC.CAMPAIGN.length}`, 'good') + card('Забегов выживания', s.survRuns);
  h += '</div>';
  $('stats-body').innerHTML = h;
}
function fmtLong(sec) { const m = Math.floor(sec / 60), hh = Math.floor(m / 60); return hh ? `${hh} ч ${m % 60} мин` : m ? `${m} мин` : `${sec} с`; }
function renderAch() {
  const got = ACH.filter(a => unlocked[a.id]).length;
  $('ach-count').textContent = `${got}/${ACH.length}`;
  $('ach-list').innerHTML = ACH.map(a => {
    const u = unlocked[a.id];
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${esc(a.title)}</h4><p>${esc(a.desc)}${u ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : ''}</p></div></div>`;
  }).join('');
}
const MODE_NAMES = { tennis: '🏓 Настольный теннис', wall: '🧤 У стенки', targets: '🎯 Мишени', arcade: '🎁 Аркада', retro: '📺 Ретро-понг', match: '🟢 Вид сверху', table: '🏓 3D', tour: '🏆 Турнир', campaign: '🎮 Кампания', survival: '♾ Выживание', duo: '👥 Вдвоём' };
function renderHistory() {
  if (!matchLog.length) { $('hist-list').innerHTML = '<div class="empty">Пока пусто — сыграйте первый матч!</div>'; return; }
  $('hist-list').innerHTML = matchLog.map(h => {
    let badge, cls, detail;
    if (h.mode === 'survival') { badge = `${h.goals} ${plural(h.goals, 'гол', 'гола', 'голов')}`; cls = 'n'; detail = h.opp; }
    else if (h.mode === 'wall' || h.mode === 'targets') { badge = `${h.goals} ${plural(h.goals, 'очко', 'очка', 'очков')}`; cls = 'n'; detail = ''; }
    else if (h.mode === 'duo') { badge = h.res === 'P1' ? 'Игрок 1' : 'Игрок 2'; cls = 'n'; detail = ''; }
    else { badge = h.res === 'W' ? 'Победа' : 'Поражение'; cls = h.res === 'W' ? 'w' : 'l'; detail = h.opp; }
    const sc = h.scores.map(x => x.join(':')).join(', ');
    const when = h.t ? new Date(h.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const parts = [detail, sc && h.mode !== 'survival' ? sc : '', h.dur ? '⏱ ' + fmtDur(h.dur) : '', when].filter(Boolean);
    return `<div class="ach-item"><div class="ach-info"><h4>${MODE_NAMES[h.mode] || ''}</h4><p>${esc(parts.join(' • '))}</p></div><span class="hist-res ${cls}">${esc(badge)}</span></div>`;
  }).join('');
}
function renderSettings() {
  $$('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  $('set-sens').value = Math.round(settings.sens * 100);
  $('set-sens-v').textContent = Math.round(settings.sens * 100) + '%';
  segSet('set-orient', settings.orient); segSet('set-points', settings.points); segSet('set-games', settings.games);
}
$$('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked; saveSettings();
  if (el.dataset.opt === 'sound' && el.checked) { AudioSys.init(); sfx.click(); }
  if (el.dataset.opt === 'vibro' && el.checked) buzz(20);
  refreshMenu();
}));
$('set-sens').addEventListener('input', () => {
  settings.sens = clamp(Math.round(+$('set-sens').value / 10) / 10, 0.5, 2);
  $('set-sens-v').textContent = Math.round(settings.sens * 100) + '%';
  saveSettings();
});
$$('#set-orient button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.orient = b.dataset.v; saveSettings(); renderSettings(); queueLayout(); }));
$$('#set-points button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.points = +b.dataset.v; saveSettings(); renderSettings(); refreshMenu(); }));
$$('#set-games button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.games = +b.dataset.v; saveSettings(); renderSettings(); refreshMenu(); }));
$('btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Удалить статистику, историю, достижения, прогресс кампании и турнира? Настройки сохранятся.', { title: 'СБРОС', ok: 'Сбросить', danger: true });
  if (!ok) return;
  [KEYS.stats, KEYS.hist, KEYS.ach, KEYS.tour].forEach(k => store.del(k));
  stats = loadStats(); matchLog = loadHistory(); tour = loadTour(); unlocked = {};
  refreshMenu();
  toast('Статистика и прогресс сброшены', 'good');
});

refreshMenu();
