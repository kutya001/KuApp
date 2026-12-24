'use strict';
/* ═══ Меню ═══ */
function buildArtPicker() {
  const box = $('#art-pick');
  box.textContent = '';
  const rb = document.createElement('button');
  rb.className = 'art-btn rand'; rb.dataset.art = 'random'; rb.textContent = '🎲'; rb.title = 'Случайная'; rb.setAttribute('role', 'radio');
  box.appendChild(rb);
  for (const a of Art.LIST) {
    const b = document.createElement('button');
    b.className = 'art-btn'; b.dataset.art = a.id; b.title = a.name; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', a.name);
    b.appendChild(document.createElement('canvas')); box.appendChild(b);
  }
  paintPicker();
  box.addEventListener('click', e => {
    const b = e.target.closest('.art-btn');
    if (!b) return;
    sfx.click(); settings.art = b.dataset.art; saveSettings(); refreshMenu();
  });
}
function paintPicker() {
  const px = Math.round(44 * Math.min(2, window.devicePixelRatio || 1));
  $$('#art-pick .art-btn canvas').forEach(c => { c.width = c.height = px; c.getContext('2d').drawImage(Art.render(c.parentNode.dataset.art, 20261023, px), 0, 0); });
}
// сменили графику — перерисовать картинки в меню и на плитках
window.addEventListener('ku-art', () => { paintPicker(); if (G.active) Vis.drawArt(); });
const NOTE = {
  num: '<b>Классика:</b> расставьте числа по порядку. Тап по плитке в ряду с пустой клеткой сдвигает сразу несколько.',
  pic: '<b>Соберите рисунок</b> — номера-подсказки включаются кнопкой <b>#</b>, удерживайте <b>👁</b>, чтобы увидеть образец.'
};
function refreshMenu() {
  const n = settings.n, m = settings.mode, slot = slotOf(n, m);
  $$('#seg-size button').forEach(b => { const bn = +b.dataset.n; b.classList.toggle('active', bn === n); b.classList.toggle('has-save', !!savedGame(slotOf(bn, m))); });
  $$('#seg-mode button').forEach(b => { b.classList.toggle('active', b.dataset.m === m); b.classList.toggle('has-save', !!savedGame(slotOf(n, b.dataset.m))); });
  $('#f-art').hidden = m !== 'pic';
  $$('#art-pick .art-btn').forEach(b => { const on = b.dataset.art === settings.art; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  $('#art-name').textContent = settings.art === 'random' ? '🎲 Случайная картинка' : (Art.byId(settings.art) || {}).name || '';
  $('#mode-note').innerHTML = NOTE[m];
  const s = savedGame(slot);
  $('#btn-continue').hidden = !s;
  if (s) $('#continue-sub').textContent = [`${n}×${n} · ${MODES[m].name}`, `${fmtN(s.moves)} ${movesWord(s.moves)}`, fmtClock(s.ms), s.hints ? `💡 ${s.hints}` : '', s.shown ? 'решение показано' : ''].filter(Boolean).join(' · ');
  $('#btn-new').classList.toggle('primary', !s); $('#btn-new').classList.toggle('accent2', !!s);
  const r = stats.by[slot];
  $('#new-sub').textContent = r && (r.bm || r.bt)
    ? `Рекорд ${n}×${n}: ${r.bm ? r.bm + ' ' + movesWord(r.bm) : '—'} · ${r.bt ? fmtTime(r.bt) : '—'}`
    : `${n}×${n} · ${n * n - 1} ${plural(n * n - 1, 'плитка', 'плитки', 'плиток')}${m === 'pic' ? ' · картинка' : ''}`;
  // пятнашки дня
  const today = todayKey(), dres = stats.daily.res[today], ds = savedGame('daily'), st = curStreak();
  let dsub;
  if (dres) dsub = `✓ Сегодня: ${dres.mv} ${movesWord(dres.mv)} · ${fmtTime(dres.t)}${st ? ' · 🔥 ' + st : ''}`;
  else if (ds && ds.daily === today) dsub = `▶ Продолжить: ${fmtN(ds.moves)} ${movesWord(ds.moves)} · ${fmtClock(ds.ms)}`;
  else dsub = st ? `Новая раскладка · 🔥 серия ${st}` : 'Одна раскладка 4×4 на всех · сегодня';
  $('#daily-sub').textContent = dsub;
  const got = ACH.filter(a => unlocked[a.id]).length;
  $('#menu-stats').textContent = `Собрано: ${fmtN(stats.total.w)} • Достижений: ${got}/${ACH.length}${stats.daily.best ? ' • Лучшая серия дня: ' + stats.daily.best : ''}`;
  $('#menu-hint').innerHTML = coarse()
    ? 'Тап по плитке в ряду с пустой — сдвиг · свайп — соседняя плитка<br>💡 — подсказка · ⏸ — пауза · партии сохраняются сами'
    : 'Клавиши: стрелки / WASD — ход · H — подсказка · P / Esc — пауза · R — новая раскладка<br>Мышь: клик по плитке в ряду с пустой клеткой сдвигает её и соседей';
}
$$('#seg-size button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.n = +b.dataset.n; saveSettings(); refreshMenu(); }));
$$('#seg-mode button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.mode = b.dataset.m; saveSettings(); refreshMenu(); }));
$('#btn-continue').addEventListener('click', () => {
  sfx.click();
  const s = savedGame(slotOf(settings.n, settings.mode));
  if (s) loadGame(s); else refreshMenu();
});
$('#btn-new').addEventListener('click', async () => {
  sfx.click();
  const n = settings.n, m = settings.mode, slot = slotOf(n, m), s = savedGame(slot);
  if (s) {
    const ok = await confirmDlg(`Сохранённая партия ${n}×${n} «${MODES[m].name}» (${fmtN(s.moves)} ${movesWord(s.moves)}) будет брошена и попадёт в историю.`, 'НОВАЯ ИГРА?', 'Начать заново', true);
    if (!ok) return;
    recordQuit(s); store.del(KEY.save(slot));
  }
  startGame(n, m);
});
$('#btn-daily').addEventListener('click', async () => {
  sfx.click();
  const today = todayKey(), s = readSave('daily');
  if (s && s.daily === today) { loadGame(s); return; }
  if (s) { recordQuit(s); store.del(KEY.save('daily')); }
  if (stats.daily.res[today]) {
    const ok = await confirmDlg('Пятнашки дня уже собраны — результат записан. Сыграть ту же раскладку ещё раз для тренировки (без статистики)?', 'ЕЩЁ РАЗ?', '🎓 Тренировка');
    if (!ok) return;
    startGame(DAILY_N, 'daily', { date: today, practice: true });
    return;
  }
  startGame(DAILY_N, 'daily', { date: today });
});

/* ── Статистика ── */
let stN = 4, stM = 'num';
const card = (l, v, cls) => `<div class="st-card${cls ? ' ' + cls : ''}"><div class="sv">${v}</div><div class="sl">${l}</div></div>`;
function renderStats() {
  $$('#st-size button').forEach(b => b.classList.toggle('active', +b.dataset.n === stN));
  $$('#st-mode button').forEach(b => b.classList.toggle('active', b.dataset.m === stM));
  const r = stats.by[slotOf(stN, stM)] || blankRec();
  $('#st-grid').innerHTML = [
    ['Партий', fmtN(r.g)], ['Собрано', r.g ? `${fmtN(r.w)} · ${Math.round(r.w / r.g * 100)}%` : '—'],
    ['Рекорд ходов', r.bm ? fmtN(r.bm) : '—', 'gold'], ['Лучшее время', r.bt ? fmtTime(r.bt) : '—', 'gold'],
    ['Среднее время', r.an ? fmtClock(r.st / r.an) : '—'], ['Средне ходов', r.an ? fmtN(r.sm / r.an) : '—'],
    ['С подсказкой', fmtN(r.wh)], ['Решение показано', fmtN(r.sh)]
  ].map(([l, v, c]) => card(l, v, c)).join('');
  $('#st-top').innerHTML = r.top.length
    ? r.top.map((e, i) => `<div class="top-row"><span class="k">${i + 1}</span><span><b>${fmtTime(e.t)}</b> · ${fmtN(e.mv)} ${movesWord(e.mv)}</span><span class="d">${e.d ? new Date(e.d).toLocaleDateString('ru-RU') : ''}</span></div>`).join('')
    : '<div class="empty">Чистых сборок (без подсказок) пока нет</div>';
  const D = stats.daily, dr = stats.by.daily || blankRec();
  $('#st-daily').innerHTML = [['Собрано дней', fmtN(D.days)], ['Серия', curStreak() ? `🔥 ${curStreak()}` : '0'], ['Лучшая серия', fmtN(D.best)],
    ['Рекорд ходов', dr.bm ? fmtN(dr.bm) : '—', 'gold'], ['Лучшее время', dr.bt ? fmtTime(dr.bt) : '—', 'gold']].map(([l, v, c]) => card(l, v, c)).join('');
  const T = stats.total, got = ACH.filter(a => unlocked[a.id]).length;
  $('#st-total').innerHTML = [['Партий', fmtN(T.g)], ['Собрано', fmtN(T.w)], ['Ходов', fmtN(T.moves)], ['Время в игре', fmtDur(T.time)],
    ['Подсказок', fmtN(T.hints)], ['Достижений', `${got}/${ACH.length}`]].map(([l, v]) => card(l, v)).join('');
}
$$('#st-size button').forEach(b => b.addEventListener('click', () => { stN = +b.dataset.n; renderStats(); }));
$$('#st-mode button').forEach(b => b.addEventListener('click', () => { stM = b.dataset.m; renderStats(); }));
$('#btn-stats').addEventListener('click', () => { sfx.click(); stN = settings.n; stM = settings.mode; renderStats(); openOv('ov-stats'); });

/* ── Достижения и история ── */
function renderAch() {
  const got = ACH.filter(a => unlocked[a.id]).length;
  $('#ach-count').textContent = `${got}/${ACH.length}`;
  $('#ach-list').innerHTML = ACH.map(a => {
    const u = unlocked[a.id];
    let prog = '', extra = '';
    if (!u && a.prog) { const [v, max] = a.prog(); prog = `<div class="ach-prog"><i style="width:${Math.round(v / max * 100)}%"></i></div>`; extra = ` • ${v}/${max}`; }
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${u ? a.icon : '🔒'}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${extra}${u ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : ''}</p>${prog}</div></div>`;
  }).join('');
}
const RESULT = { win: 'собрано', quit: 'брошена', shown: 'решение показано' };
function renderHistory() {
  const box = $('#history-list');
  if (!historyData.length) { box.innerHTML = '<div class="empty">История пуста — соберите первую головоломку</div>'; return; }
  box.innerHTML = historyData.map(h => {
    const n = F15.SIZES.includes(h.n) ? h.n : 4, m = typeof h.m === 'string' && has(MODES, h.m) ? h.m : 'num', mv = nn(h.mv);
    const r = has(RESULT, h.r) ? h.r : 'quit';
    const icon = r === 'win' ? (h.bm || h.bt ? '🏆' : '✅') : r === 'shown' ? '🤖' : '⏹️';
    const art = m === 'pic' && Art.byId(h.art) ? ` · ${Art.byId(h.art).name}` : '';
    const title = m === 'daily' ? `Пятнашки дня${typeof h.dt === 'string' && DATE_RE.test(h.dt) ? ' ' + fmtDate(h.dt) : ''}` : `${MODES[m].name}${art}`;
    const tags = [`${fmtN(mv)} ${movesWord(mv)}`, fmtTime(nn(h.t)), RESULT[r], nn(h.h) ? `💡 ${nn(h.h)}` : '', h.bm ? 'рекорд ходов' : '', h.bt ? 'рекорд времени' : '',
      n === 3 && r === 'win' && nn(h.opt) && nn(h.opt) === mv ? '💎 кратчайшее' : '', h.p ? '🎓 тренировка' : ''].filter(Boolean).join(' · ');
    const when = Number.isFinite(h.d) ? new Date(h.d).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const cls = r !== 'win' ? 'off' : m === 'pic' ? 'pic' : m === 'daily' ? 'daily' : '';
    return `<div class="ach-item"><div class="h-size ${cls}">${n}×${n}</div><div class="ach-info"><h4>${icon} ${title}</h4><p>${tags}${when ? ' • ' + when : ''}</p></div></div>`;
  }).join('');
}
$('#btn-ach').addEventListener('click', () => { sfx.click(); renderAch(); openOv('ov-ach'); });
$('#btn-history').addEventListener('click', () => { sfx.click(); renderHistory(); openOv('ov-history'); });
$('#btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });

/* ── Настройки ── */
function applyView() {
  document.body.classList.toggle('anim-off', settings.anim === 'off');
  boardEl.classList.toggle('nums', settings.nums);
}
function openSettings(fromGame) {
  $$('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  $$('#set-anim button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.anim));
  $('#set-data').hidden = !!fromGame;          // сброс прогресса — только из меню
  openOv('ov-settings');
}
$$('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  if (el.dataset.opt === 'nums') setNums(el.checked);
  else { settings[el.dataset.opt] = el.checked; saveSettings(); }
  if (el.dataset.opt === 'sound' && el.checked) sfx.click();
  if (el.dataset.opt === 'vibration' && el.checked) vib(20);
}));
$$('#set-anim button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.anim = b.dataset.v; saveSettings(); applyView(); openSettings(screen === 'game'); }));
$('#btn-settings').addEventListener('click', () => { sfx.click(); openSettings(false); });
$('#btn-reset').addEventListener('click', async () => {
  sfx.click();
  const ok = await confirmDlg('Рекорды, статистика, серия пятнашек дня, история, достижения и сохранённые партии будут удалены. Настройки останутся. Данные других игр не затрагиваются.', 'СБРОСИТЬ ПРОГРЕСС?', '🗑 Сбросить', true);
  if (!ok) return;
  [KEY.stats, KEY.ach, KEY.hist, KEY.oldBest, KEY.oldStats].forEach(k => store.del(k));
  ALL_SLOTS.forEach(s => store.del(KEY.save(s)));
  stats.by = {}; for (const k in stats.total) stats.total[k] = 0;
  stats.daily = { last: '', streak: 0, best: 0, days: 0, res: {} }; stats.mig = 1;
  store.set(KEY.stats, stats);
  unlocked = {}; historyData = [];
  refreshMenu(); toast('Прогресс «Пятнашек» сброшен', 'good');
});
