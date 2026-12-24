'use strict';
/* ═══ Меню ═══ */
const NOTE = {
  classic: '<b>3 отмены</b> за партию — рекорд засчитывается. Больше отмен — партия станет тренировкой.',
  timed: '<b>3 минуты</b> на очки: время пойдёт с первого хода. Без отмены и без цели.',
  hard: '<b>Ни одной отмены</b> — каждый ход окончательный. Отдельный рекорд.'
};
function refreshMenu() {
  const n = settings.n, m = settings.mode, slot = slotOf(n, m);
  $$('#seg-size button').forEach(b => { const bn = +b.dataset.n; b.classList.toggle('active', bn === n); b.classList.toggle('has-save', !!savedGame(slotOf(bn, m))); });
  $$('#seg-mode button').forEach(b => { b.classList.toggle('active', b.dataset.m === m); b.classList.toggle('has-save', !!savedGame(slotOf(n, b.dataset.m))); });
  $('#seg-target').innerHTML = E2048.TARGETS[n].map(e => `<button data-e="${e}"${e === settings.targets[n] ? ' class="active"' : ''}>${V(e)}</button>`).join('');
  $('#f-target').hidden = m === 'timed';
  $('#mode-note').innerHTML = NOTE[m];
  const s = savedGame(slot);
  $('#btn-continue').hidden = !s;
  if (s) $('#continue-sub').textContent = [`${n}×${n}`, `счёт ${fmt(s.score)}`, `плитка ${V(E2048.maxExp(s.cells))}`,
    m === 'timed' ? `осталось ${fmtClock(s.timeLeft)}` : `ход ${fmt(s.moves)}`, s.practice ? 'тренировка' : ''].filter(Boolean).join(' · ');
  $('#btn-new').classList.toggle('primary', !s); $('#btn-new').classList.toggle('accent2', !!s);
  const r = stats.by[slot];
  $('#new-sub').textContent = r && r.best ? `Рекорд ${n}×${n}: ${fmt(r.best)} · плитка ${V(r.tile)}` : (m === 'timed' ? `${n}×${n} · 3 минуты на очки` : `${n}×${n} · цель ${V(settings.targets[n])}`);
  const got = ACH.filter(a => unlocked[a.id]).length;
  $('#menu-stats').textContent = `Сыграно партий: ${fmt(stats.total.g)} • Лучшая плитка: ${stats.total.tile ? V(stats.total.tile) : '—'} • Достижений: ${got}/${ACH.length}`;
  $('#menu-hint').innerHTML = coarse()
    ? 'Свайп по полю — ход · ↶ — отмена · ⏸ — пауза<br>Партии сохраняются сами — для каждого поля и режима'
    : 'Клавиши: стрелки / WASD — ход · Z — отмена · P / Esc — пауза · R — новая игра<br>Мышь: перетащите поле в нужную сторону';
}
$$('#seg-size button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.n = +b.dataset.n; saveSettings(); refreshMenu(); }));
$$('#seg-mode button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.mode = b.dataset.m; saveSettings(); refreshMenu(); }));
$('#seg-target').addEventListener('click', e => {
  const b = e.target.closest('button[data-e]');
  if (!b) return;
  sfx.click(); settings.targets[settings.n] = +b.dataset.e; saveSettings(); refreshMenu();
});
$('#btn-continue').addEventListener('click', () => {
  sfx.click();
  const s = savedGame(slotOf(settings.n, settings.mode));
  if (s) loadGame(s); else refreshMenu();
});
$('#btn-new').addEventListener('click', async () => {
  sfx.click();
  const n = settings.n, m = settings.mode, slot = slotOf(n, m), s = savedGame(slot);
  if (s) {
    const ok = await confirmDlg(`Сохранённая партия ${n}×${n} «${MODES[m].name}» (счёт ${fmt(s.score)}) будет завершена и попадёт в статистику.`, 'НОВАЯ ИГРА?', 'Начать заново', true);
    if (!ok) return;
    const s2 = readSave(slot);
    if (s2) { recordGame(summaryOf(s2, s2.over ? s2.reason : 'quit')); store.del(KEY.save(slot)); }
  }
  startGame(n, m);
});

/* ── Статистика ── */
let stN = 4, stM = 'classic';
const card = (l, v) => `<div class="st-card"><div class="sv">${v}</div><div class="sl">${l}</div></div>`;
function renderStats() {
  $$('#st-size button').forEach(b => b.classList.toggle('active', +b.dataset.n === stN));
  $$('#st-mode button').forEach(b => b.classList.toggle('active', b.dataset.m === stM));
  const r = stats.by[slotOf(stN, stM)] || blankRec();
  const cards = [['Партий', fmt(r.g)], ['Лучший счёт', r.best ? fmt(r.best) : '—'], ['Лучшая плитка', r.tile ? V(r.tile) : '—'], ['Средний счёт', r.g ? fmt(r.sum / r.g) : '—']];
  if (stM === 'timed') cards.push(['Ходов в минуту', r.time > 1000 ? fmt(r.moves / (r.time / 60000)) : '—']);
  else cards.push(['Цель собрана', r.g ? `${fmt(r.w)} · ${Math.round(r.w / r.g * 100)}%` : '—']);
  cards.push(['Ходов', fmt(r.moves)], ['Время в игре', fmtDur(r.time)]);
  $('#st-grid').innerHTML = cards.map(([l, v]) => card(l, v)).join('');
  // распределение: сколько партий закончились с такой лучшей плиткой и какая доля дошла хотя бы до неё
  const keys = Object.keys(r.dist).map(Number).filter(e => r.dist[e] > 0).sort((a, b) => b - a);
  if (!keys.length) $('#st-dist').innerHTML = '<div class="empty">Сыгранных партий пока нет</div>';
  else {
    const total = keys.reduce((a, e) => a + r.dist[e], 0), maxC = Math.max(...keys.map(e => r.dist[e]));
    let cum = 0, html = '';
    for (let e = keys[0]; e >= keys[keys.length - 1]; e--) {
      const c = r.dist[e] || 0; cum += c;
      html += `<div class="dist-row"><span class="dchip ${tileCls(e)}">${V(e)}</span><div class="dbar"><i style="width:${(c / maxC * 100).toFixed(1)}%"></i></div><b>${c}</b><span class="pct">≥ ${Math.round(cum / total * 100)}%</span></div>`;
    }
    $('#st-dist').innerHTML = html;
  }
  const T = stats.total, got = ACH.filter(a => unlocked[a.id]).length;
  $('#st-total').innerHTML = [['Партий', fmt(T.g)], ['Ходов', fmt(T.moves)], ['Слияний', fmt(T.merges)], ['Время в игре', fmtDur(T.time)],
    ['Лучшая плитка', T.tile ? V(T.tile) : '—'], ['Достижений', `${got}/${ACH.length}`]].map(([l, v]) => card(l, v)).join('');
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
    let prog = '';
    if (!u && a.prog) { const [v, max] = a.prog(); prog = `<div class="ach-prog"><i style="width:${Math.round(v / max * 100)}%"></i></div>`; }
    const extra = !u && a.prog ? ` • ${a.prog()[0]}/${a.prog()[1]}` : '';
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${u ? a.icon : '🔒'}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${extra}${u ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : ''}</p>${prog}</div></div>`;
  }).join('');
}
const RESULT = { over: 'ходов нет', time: 'время вышло', quit: 'прервана' };
function renderHistory() {
  const box = $('#history-list');
  if (!historyData.length) { box.innerHTML = '<div class="empty">История пуста — сыграйте первую партию</div>'; return; }
  box.innerHTML = historyData.map(h => {
    const n = E2048.SIZES.includes(h.n) ? h.n : 4, m = typeof h.m === 'string' && has(MODES, h.m) ? h.m : 'classic';
    const e = Number.isInteger(h.e) && h.e > 0 && h.e <= 40 ? h.e : 1, mv = nn(h.mv);
    const icon = h.r === 'time' ? '⏱️' : h.w === true ? '🏆' : h.r === 'over' ? '🧱' : '⏹️';
    const tags = [`${fmt(mv)} ${plural(mv, 'ход', 'хода', 'ходов')}`, fmtDur(nn(h.t)), has(RESULT, h.r) ? RESULT[h.r] : '', h.p === true ? '🎓 тренировка' : '', nn(h.u) ? `↶${nn(h.u)}` : ''].filter(Boolean).join(' · ');
    const when = Number.isFinite(h.d) ? new Date(h.d).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return `<div class="ach-item"><div class="h-tile dchip ${tileCls(e)}">${V(e)}</div><div class="ach-info"><h4>${icon} ${n}×${n} · ${MODES[m].name} — ${fmt(nn(h.s))}</h4><p>${tags}${when ? ' • ' + when : ''}</p></div></div>`;
  }).join('');
}
$('#btn-ach').addEventListener('click', () => { sfx.click(); renderAch(); openOv('ov-ach'); });
$('#btn-history').addEventListener('click', () => { sfx.click(); renderHistory(); openOv('ov-history'); });
$('#btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });

/* ── Настройки ── */
function applyView() {
  const b = document.body;
  b.dataset.tiles = settings.tiles;
  b.classList.toggle('anim-off', settings.anim === 'off');
  b.style.setProperty('--pop-ms', (settings.anim === 'fast' ? 130 : 190) + 'ms');
  b.style.setProperty('--app-ms', (settings.anim === 'fast' ? 120 : 170) + 'ms');
}
function openSettings(fromGame) {
  $$('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  $$('#set-anim button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.anim));
  $$('#set-tiles button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.tiles));
  $('#set-data').hidden = !!fromGame;          // сброс прогресса — только из меню
  openOv('ov-settings');
}
$$('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked; saveSettings();
  if (el.dataset.opt === 'sound' && el.checked) sfx.click();
  if (el.dataset.opt === 'vibration' && el.checked) vib(20);
}));
$$('#set-anim button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.anim = b.dataset.v; saveSettings(); applyView(); openSettings(screen === 'game'); }));
$$('#set-tiles button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.tiles = b.dataset.v; saveSettings(); applyView(); openSettings(screen === 'game'); }));
$('#btn-settings').addEventListener('click', () => { sfx.click(); openSettings(false); });
$('#btn-reset').addEventListener('click', async () => {
  sfx.click();
  const ok = await confirmDlg('Рекорды, статистика, история, достижения и сохранённые партии 2048 будут удалены. Настройки останутся. Данные других игр не затрагиваются.', 'СБРОСИТЬ ПРОГРЕСС?', '🗑 Сбросить', true);
  if (!ok) return;
  [KEY.stats, KEY.ach, KEY.hist, KEY.oldBest, KEY.oldSave, KEY.oldIds].forEach(k => store.del(k));
  ALL_SLOTS.forEach(s => store.del(KEY.save(s)));
  stats.by = {}; for (const k in stats.total) stats.total[k] = 0;
  unlocked = {}; historyData = [];
  refreshMenu(); toast('Прогресс 2048 сброшен', 'good');
});
