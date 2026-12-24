'use strict';
/* ═══ Статистика, достижения, история, настройки ═══ */
function stCard(v, l) { return '<div class="st-card"><div class="sv">' + v + '</div><div class="sl">' + l + '</div></div>'; }
function openStats() {
  const s = stats, solo = s.games - s.modes.duo.g;
  $('#st-grid').innerHTML = stCard(s.games, 'Партий') + stCard(s.wins, 'Побед') + stCard(solo ? Math.round(s.wins / solo * 100) + '%' : '—', '% побед') +
    stCard(s.pairs, 'Пар найдено') + stCard(s.moves ? Math.round(s.pairs / s.moves * 100) + '%' : '—', 'Точность') +
    stCard(s.bestCombo, 'Лучшая серия') + stCard(fmtLong(s.time), 'Время в игре') + stCard(Object.keys(unlocked).length + '/' + E.ACH.length, 'Достижения');
  let t = '<tr><th>Поле</th><th>Ходы</th><th>Время</th><th>Побед</th></tr>';
  E.SIZE_LIST.forEach(p => {
    const r = best[p];
    t += '<tr><td>' + sizeName(p) + ' <small>' + pairsW(p) + '</small></td>' +
      (r && r.tries ? '<td>' + r.tries + '</td><td>' + fmtT(r.time) + '</td>' : '<td class="none">—</td><td class="none">—</td>') +
      '<td>' + (r ? r.wins : 0) + '</td></tr>';
  });
  $('#st-rec').innerHTML = t;
  const m = s.modes, rows = [];
  const pr = (k, v) => rows.push('<div><span>' + k + '</span><b>' + v + '</b></div>');
  pr('🎮 Классика', 'побед ' + m.classic.w + ' из ' + m.classic.g);
  pr('⏱ На время', 'побед ' + m.timed.w + ' из ' + m.timed.g);
  pr('🧮 Лимит ходов', 'побед ' + m.limited.w + ' из ' + m.limited.g);
  pr('📅 Испытание дня', 'пройдено ' + m.daily.w + ' · серия ' + dailyStreak() + ' · лучшая ' + daily.best);
  pr('👥 Вдвоём', m.duo.g ? 'партий ' + m.duo.g + ': игрок 1 — ' + m.duo.p1 + ', игрок 2 — ' + m.duo.p2 + ', ничьих ' + m.duo.d : 'ещё не играли');
  pr('Прервано партий', s.quits);
  pr('Промахи по памяти', s.slips);
  $('#st-modes').innerHTML = rows.join('');
  openOv('ov-stats');
}
function openAch() {
  const list = $('#ach-list');
  list.textContent = '';
  E.ACH.forEach(a => {
    const d = document.createElement('div');
    d.className = 'ach-item' + (unlocked[a.id] ? ' unlocked' : '');
    d.innerHTML = '<div class="ach-icon"></div><div class="ach-info"><h4></h4><p></p></div>';
    d.querySelector('.ach-icon').textContent = a.icon;
    d.querySelector('h4').textContent = a.title + (unlocked[a.id] ? ' ✓' : '');
    d.querySelector('p').textContent = a.desc;
    list.appendChild(d);
  });
  $('#ach-count').textContent = Object.keys(unlocked).length + '/' + E.ACH.length;
  openOv('ov-ach');
}
function openHistory() {
  const list = $('#history-list');
  list.textContent = '';
  if (!hist.length) { list.innerHTML = '<div class="empty">Пока пусто — сыграйте партию</div>'; openOv('ov-history'); return; }
  const p2 = n => String(n).padStart(2, '0');
  hist.forEach(x => {
    const d = document.createElement('div'), dt = new Date(x.t);
    d.className = 'hist-item';
    d.innerHTML = '<div class="hi" aria-hidden="true"></div><div class="hm"><div class="ht"></div><div class="hs"><span class="res"></span><span class="det"></span></div></div>';
    let icon, res, cls, det;
    if (x.m === 'duo') {
      icon = '👥'; cls = 'duo';
      res = x.r === 'draw' ? 'Ничья' : 'Победил ' + PLAYER[x.r === 'p2' ? 1 : 0].toLowerCase();
      det = movesW(x.mv);
      if (x.sc) { const hr = document.createElement('div'); hr.className = 'hr'; hr.textContent = x.sc[0] + ' : ' + x.sc[1]; d.appendChild(hr); }
    } else if (x.r === 'win') { icon = '✅'; cls = 'win'; res = 'Победа'; det = movesW(x.mv); }
    else {
      icon = x.r === 'lose' ? '❌' : '🏳️'; cls = x.r === 'lose' ? 'lose' : 'quit';
      res = x.r === 'quit' ? 'Прервана' : x.m === 'timed' ? 'Время вышло' : 'Ходы кончились';
      det = x.f + '/' + x.p + ' пар · ' + movesW(x.mv);
    }
    d.querySelector('.hi').textContent = icon;
    d.querySelector('.ht').textContent = MODE_ICON[x.m] + ' ' + MODE_NAME[x.m] + ' · ' + sizeName(x.p) + ' · ' + setName(x.s) + (x.pr ? ' · тренировка' : '');
    const r = d.querySelector('.res'); r.textContent = res; r.className = 'res ' + cls;
    d.querySelector('.det').textContent = ' · ' + det + ' · ' + fmtT(x.ms) + ' · ' + p2(dt.getDate()) + '.' + p2(dt.getMonth() + 1) + ' ' + p2(dt.getHours()) + ':' + p2(dt.getMinutes());
    list.appendChild(d);
  });
  openOv('ov-history');
}
function openSettings(fromGame) {
  $$('#set-delay button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.delay));
  $$('[data-opt]').forEach(i => { i.checked = !!settings[i.dataset.opt]; });
  $('#set-data').hidden = !!fromGame;          // сброс — только из меню
  openOv('ov-settings');
}
$$('#set-delay button').forEach(b => b.addEventListener('click', () => {
  settings.delay = b.dataset.v; saveSettings(); sfx.click();
  $$('#set-delay button').forEach(x => x.classList.toggle('active', x === b));
}));
$$('[data-opt]').forEach(i => i.addEventListener('change', () => { settings[i.dataset.opt] = i.checked; saveSettings(); if (i.checked) sfx.click(); }));
$('#btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Рекорды, статистика, достижения, история, испытания дня и незаконченная партия будут удалены. Настройки останутся.',
    { title: 'СБРОСИТЬ ПРОГРЕСС?', ok: 'Сбросить', cancel: 'Отмена', danger: true });
  if (!ok) return;
  [KEYS.best, KEYS.stats, KEYS.ach, KEYS.hist, KEYS.save, KEYS.daily].forEach(store.del);
  best = {}; stats = blankStats(); unlocked = {}; hist = [];
  daily.att = {}; daily.res = {}; daily.streak = daily.best = 0; daily.last = '';
  saveStats();                                   // пустая статистика — чтобы не перенеслись победы прежней версии
  closeOv('ov-settings'); refreshMenu();
  toast('Прогресс сброшен', 'good');
});
