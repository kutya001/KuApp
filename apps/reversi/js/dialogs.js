'use strict';
/* ═══ Настройки ═══ */
const SW = { 'set-sound': 'sound', 'set-vib': 'vib', 'set-moves': 'moves', 'set-last': 'last', 'set-coords': 'coords', 'set-preview': 'preview', 'set-confirm': 'confirm' };
function openSettings(from) {
  for (const id in SW) $(id).checked = !!settings[SW[id]];
  $('set-anim').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.a === settings.anim));
  openOv('ov-settings', from);
}
for (const id in SW) $(id).addEventListener('change', () => {
  settings[SW[id]] = $(id).checked; saveSettings();
  if (id === 'set-sound' && settings.sound) sfx.click();
  if (id === 'set-vib' && settings.vib) vib(30);
  applyBoardClasses(); if (G) { G.sel = -1; updateHUD(); }
});
$('set-anim').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  settings.anim = b.dataset.a; saveSettings();
  $('set-anim').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
  applyBoardClasses();
});
$('btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Удалить статистику, историю партий, достижения и сохранённую партию? Это нельзя отменить.', { title: 'СБРОС', ok: 'Сбросить', cancel: 'Отмена', danger: true });
  if (!ok) return;
  stats.by = {}; stats.legacy = { w: 0, l: 0, d: 0 }; stats.total = { games: 0, streak: 0, bestStreak: 0 }; stats.sizes = {};
  store.set(KEYS.legacy, { w: 0, l: 0, d: 0 }); stats.seen = { w: 0, l: 0, d: 0 }; saveStats();
  for (const k in unlocked) delete unlocked[k];
  store.del(KEYS.ach); history = []; store.del(KEYS.hist);
  if (!(G && screen === 'game' && !G.over)) clearSave();
  toast('Статистика сброшена', 'good');
  refreshMenu();
});

/* ═══ Статистика ═══ */
function openStats(tab) {
  if (tab) settings.stTab = tab;
  const t = aiTotals(0);
  let hotG = 0, netG = 0, netW = 0;
  for (const k in stats.by) { if (k.startsWith('hot:')) hotG += stats.by[k].g; if (k.startsWith('net:')) { netG += stats.by[k].g; netW += stats.by[k].w; } }
  const games = stats.total.games + stats.legacy.w + stats.legacy.l + stats.legacy.d;
  const card = (v, l) => `<div class="st-card"><div class="sv">${v}</div><div class="sl">${l}</div></div>`;
  $('st-sum').innerHTML = card(games, 'Партий') + card(t.w, 'Побед над ИИ') + card(t.g ? Math.round(100 * t.w / t.g) + '%' : '—', 'Доля побед') +
    card(stats.total.bestStreak, 'Лучшая серия') + card(netW + ' / ' + netG, 'По сети: победы') + card(achCount() + '/' + ACH.length, 'Достижения');
  const n = settings.stTab;
  $('st-size').querySelectorAll('button').forEach(b => b.classList.toggle('active', +b.dataset.n === n));
  let rows = '';
  for (const l of LV) {
    const r = aiRec(n, l.id);
    const pct = r.g ? Math.round(100 * r.w / r.g) + '%' : '—';
    rows += `<tr><td>${l.icon} ${esc(l.name)}</td><td>${r.g}</td><td class="g">${r.w}</td><td class="r">${r.l}</td><td>${r.d}</td><td><b>${pct}</b></td><td>${r.top ? '+' + r.top : '—'}</td><td>${r.best || '—'}</td></tr>`;
  }
  const hot = stats.by[`hot:${n}`] || blankHot(), nt = stats.by[`net:${n}`] || blankNet();
  let html = `<table class="st-table"><thead><tr><th>Против ИИ</th><th>Игр</th><th>Поб.</th><th>Пор.</th><th>Нич.</th><th>%</th><th>Лучш.</th><th>Серия</th></tr></thead><tbody>${rows}</tbody></table>`;
  html += `<table class="st-table" style="margin-top:12px"><thead><tr><th>Режим</th><th>Игр</th><th colspan="3">Итоги</th></tr></thead><tbody>
    <tr><td>👥 Вдвоём</td><td>${hot.g}</td><td colspan="3">⚫ ${hot.b} · ⚪ ${hot.w} · ничьих ${hot.d}</td></tr>
    <tr><td>🌐 По сети</td><td>${nt.g}</td><td colspan="3"><span class="ku-good">${nt.w}</span> поб. · <span class="ku-bad">${nt.l}</span> пор. · ${nt.d} нич.</td></tr></tbody></table>`;
  $('st-body').innerHTML = html;
  const notes = [];
  const at = aiTotals(n);
  if (at.a) notes.push(`Тренировочных партий (с отменой хода или подсказкой) на ${n}×${n}: ${at.a} — в победы и поражения не входят.`);
  const L = stats.legacy;
  if (n === 8 && L.w + L.l + L.d) notes.push(`До обновления игры (8×8): побед ${L.w}, поражений ${L.l}, ничьих ${L.d} — учтены в общих итогах.`);
  notes.push('«Лучш.» — самый большой перевес в победе, «Серия» — лучшая серия побед подряд на этом уровне.');
  $('st-note').innerHTML = notes.map(esc).join('<br>');
  if (!isOpen('ov-stats')) openOv('ov-stats');
}
$('st-size').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; settings.stTab = +b.dataset.n; saveSettings(); openStats(); });

/* ═══ Достижения и история ═══ */
function openAch() {
  $('ach-list').innerHTML = ACH.map(a => {
    const t = unlocked[a.id];
    return `<div class="ach-item${t ? ' on' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${esc(a.title)}</h4><p>${esc(a.desc)}${t ? ' · ' + new Date(t).toLocaleDateString('ru-RU') : ''}</p></div></div>`;
  }).join('');
  openOv('ov-ach');
}
function histTitle(h) {
  const sz = `${h.n}×${h.n}`;
  if (h.m === 'ai') return `🤖 ${lvName(h.lv)} · ${sz} · вы ${h.me === 2 ? '⚪' : '⚫'}`;
  if (h.m === 'hot') return `👥 Вдвоём · ${sz}`;
  return `🌐 По сети · ${sz}${h.opp ? ' · с ' + h.opp : ''}`;
}
function histRes(h) {
  if (h.m === 'hot') return h.res === 'w' ? ['w', 'ЧЁРНЫЕ'] : h.res === 'l' ? ['w', 'БЕЛЫЕ'] : ['d', 'НИЧЬЯ'];
  return h.res === 'w' ? ['w', 'ПОБЕДА'] : h.res === 'l' ? ['l', h.ab ? 'БРОШЕНА' : 'ПОРАЖЕНИЕ'] : ['d', 'НИЧЬЯ'];
}
function openHist() {
  if (!history.length) { $('hist-list').innerHTML = '<div class="empty">Здесь появятся сыгранные партии — их можно будет пересмотреть ход за ходом.</div>'; openOv('ov-hist'); return; }
  $('hist-list').innerHTML = history.slice().reverse().map((h, k) => {
    const [cls, txt] = histRes(h), d = new Date(h.t);
    const when = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const extra = [when, (h.mv ? h.mv.length : 0) + ' ' + plural(h.mv ? h.mv.length : 0, 'ход', 'хода', 'ходов')];
    if (h.dur) extra.push(Math.floor(h.dur / 60) + ':' + String(h.dur % 60).padStart(2, '0'));
    if (h.a) extra.push('с помощью');
    return `<button class="h-item" data-k="${history.length - 1 - k}"><span class="h-res ${cls}">${txt}</span><span class="h-mid"><div>${esc(histTitle(h))}</div><small>${esc(extra.join(' · '))}</small></span><span class="h-sc">${fmtScore(h.fb)}:${fmtScore(h.fw)}</span></button>`;
  }).join('');
  $('hist-list').querySelectorAll('.h-item').forEach(b => b.addEventListener('click', () => {
    const h = history[+b.dataset.k];
    if (!h || !h.mv) { toast('Запись этой партии недоступна'); return; }
    openRecord({ n: h.n, moves: h.mv, base: h.bs ? { board: h.bs, turn: h.bt === 2 ? 2 : 1 } : null, title: histTitle(h), meta: h }, 'ov-hist');
  }));
  openOv('ov-hist');
}
