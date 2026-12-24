'use strict';
/* ═══ Меню ═══ */
function segSelect(id, attr, val) { document.querySelectorAll('#' + id + ' button').forEach(b => b.classList.toggle('active', b.dataset[attr] === val)); }
function updateMenu() {
  segSelect('var-seg', 'v', settings.v);
  segSelect('lvl-seg', 'l', settings.lvl);
  segSelect('first-seg', 'f', settings.first);
  $('var-desc').textContent = VAR_DESC[settings.v];
  const b = peek(settings.v, settings.lvl);
  $('best-ai').textContent = LVL_ICON[settings.lvl] + ' ' + LVL_NAMES[settings.lvl] + ' · ' +
    (b && b.g ? `🏆 ${b.w} · 🤝 ${b.d} · 💀 ${b.l}` + (b.cs >= 2 ? ` · серия ${b.cs}` : '') : 'ещё не играли');
  const sv = loadSave();
  $('continue-wrap').hidden = !sv;
  if (sv) $('continue-sub').textContent = VAR_NAMES[sv.v] + ' · ' + (sv.mode === 'ai' ? 'против ИИ (' + LVL_NAMES[sv.lvl].toLowerCase() + ')' : 'вдвоём') + ' · ход ' + (sv.G.count + 1);
  const t = totals(), na = Object.keys(ach).length;
  $('menu-stats').textContent = `Сыграно партий: ${t.g} • Побед над ИИ: ${t.aiW} • Достижения: ${na}/${ACH.length}`;
}
document.querySelectorAll('#var-seg button').forEach(b => b.addEventListener('click', () => { settings.v = b.dataset.v; saveSettings(); updateMenu(); }));
document.querySelectorAll('#lvl-seg button').forEach(b => b.addEventListener('click', () => { settings.lvl = b.dataset.l; saveSettings(); updateMenu(); }));
document.querySelectorAll('#first-seg button').forEach(b => b.addEventListener('click', () => { settings.first = b.dataset.f; saveSettings(); updateMenu(); syncSettingsUI(); }));
$('btn-ai').onclick = () => startNew('ai');
$('btn-2p').onclick = () => startNew('2p');
$('btn-net').onclick = openNetLobby;
$('btn-continue').onclick = continueSaved;

/* ═══ Окна: правила, статистика, достижения, история, просмотр, настройки ═══ */
const modalStack = [];
function openModal(id) {
  if (isOpen('ov-pause')) { hideOv('ov-pause'); modalStack.push({ id, back: 'ov-pause' }); }
  else if (isOpen('ov-end')) { hideOv('ov-end'); modalStack.push({ id, back: 'ov-end' }); }
  else modalStack.push({ id, back: null });
  showOv(id);
}
function closeModal(id) {
  hideOv(id);
  const k = modalStack.map(m => m.id).lastIndexOf(id);
  const rec = k >= 0 ? modalStack.splice(k, 1)[0] : null;
  if (rec && rec.back && screen === 'game') {
    if (rec.back === 'ov-pause' && paused) showOv('ov-pause');
    else if (rec.back === 'ov-end' && S.over) showOv('ov-end');
  }
  if (S.resultPending && !paused && !modalOpen()) { S.resultPending = false; showOv('ov-end'); }
  if (screen === 'game') { renderBoard(false); updateControls(); }
}
document.querySelectorAll('.ku-overlay [data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.closest('.ku-overlay').id)));
document.querySelectorAll('#ov-rules,#ov-stats,#ov-ach,#ov-history,#ov-replay,#ov-settings').forEach(ov =>
  ov.addEventListener('pointerdown', e => { if (e.target === ov) closeModal(ov.id); }));
$('btn-rules').onclick = () => openModal('ov-rules');
$('p-rules').onclick = () => openModal('ov-rules');
$('btn-settings').onclick = () => { syncSettingsUI(); openModal('ov-settings'); };
$('p-settings').onclick = () => { syncSettingsUI(); openModal('ov-settings'); };

// Статистика
let stTab = { v: 'c3', o: 'hard' };
function card(icon, val, label, c) { return `<div class="st-card ${c || ''}"><div>${icon}</div><div class="sv">${val}</div><div class="sl">${label}</div></div>`; }
function renderStats() {
  segSelect('st-var', 'v', stTab.v); segSelect('st-opp', 'o', stTab.o);
  const b = peek(stTab.v, stTab.o) || {}, g = b.g || 0, o = stTab.o;
  let h = '', note = '';
  if (o === '2p') {
    h = card('🎮', g, 'Партий') + card('✕', b.xw || 0, 'Победы ✕', '') + card('○', b.ow || 0, 'Победы ○', 'c2') + card('🤝', b.d || 0, 'Ничьи');
  } else {
    const pct = g ? Math.round((b.w || 0) / g * 100) + '%' : '—';
    h = card('🎮', g, 'Партий') + card('🏆', b.w || 0, 'Победы', 'good') + card('🤝', b.d || 0, 'Ничьи') + card('💀', b.l || 0, 'Поражения', 'bad') +
      card('📈', pct, 'Процент побед') + card('🔥', b.cs || 0, 'Серия побед', 'gold') + card('⭐', b.bs || 0, 'Лучшая серия', 'gold');
    if (o !== 'net') h += card('🛡️', b.cu || 0, 'Без поражений') + card('🏰', b.bu || 0, 'Лучшая без пораж.') + card('⚡', b.fw ? b.fw : '—', 'Быстрая победа, ходов');
    if (o !== 'net' && (b.aw || b.rs)) note = (b.aw ? `Побед с отменой или подсказкой (не в зачёт): ${b.aw}. ` : '') + (b.rs ? `Сдач и брошенных партий (поражения): ${b.rs}.` : '');
    if (o === 'hard' && stTab.v === 'c3') note += (note ? ' ' : '') + 'Сложный ИИ на 3×3 непобедим: лучший результат — ничья.';
  }
  $('st-grid').innerHTML = h;
  $('st-note').textContent = note;
  const t = totals();
  $('st-total').innerHTML = card('🎮', t.g, 'Всего партий') + card('🤖', t.aiG, 'Против ИИ') + card('🏆', t.aiW, 'Побед над ИИ', 'good') +
    card('🏅', Object.keys(ach).length + '/' + ACH.length, 'Достижения', 'gold');
}
document.querySelectorAll('#st-var button').forEach(b => b.addEventListener('click', () => { stTab.v = b.dataset.v; renderStats(); }));
document.querySelectorAll('#st-opp button').forEach(b => b.addEventListener('click', () => { stTab.o = b.dataset.o; renderStats(); }));
$('btn-stats').onclick = () => { stTab = { v: settings.v, o: settings.lvl }; renderStats(); openModal('ov-stats'); };

// Достижения
function renderAch() {
  const n = Object.keys(ach).length;
  $('ach-count').textContent = n + '/' + ACH.length;
  $('ach-list').innerHTML = ACH.map(a => {
    const t = ach[a.id];
    return `<div class="ach-item${t ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${esc(a.name)}</h4>` +
      `<p>${esc(a.desc)}${t ? ' · ' + new Date(t).toLocaleDateString('ru-RU') : ''}</p></div></div>`;
  }).join('');
}
$('btn-ach').onclick = () => { renderAch(); openModal('ov-ach'); };

// История и просмотр партии
function histTitle(e) {
  const mode = e.m === 'ai' ? 'против ИИ · ' + (LVL_NAMES[e.lv] || '').toLowerCase() : e.m === '2p' ? 'вдвоём' : 'по сети' + (e.opp ? ' · ' + e.opp : '');
  return VAR_NAMES[e.v] + ' · ' + mode;
}
function histResult(e) {
  if (e.m === '2p') return e.r === 'd' ? ['🤝', 'НИЧЬЯ', 'd'] : ['🏆', 'ПОБЕДА ' + (e.r === 'x' ? '✕' : '○'), 'w'];
  if (e.r === 'w') return ['🏆', e.h ? 'ПОБЕДА ↶' : 'ПОБЕДА', 'w'];
  if (e.r === 'd') return ['🤝', 'НИЧЬЯ', 'd'];
  return ['💀', e.s ? 'СДАЧА' : 'ПОРАЖЕНИЕ', 'l'];
}
function renderHistory() {
  const list = $('history-list');
  if (!history.length) { list.innerHTML = '<div class="empty">Пока нет сыгранных партий</div>'; return; }
  list.innerHTML = history.map((e, k) => {
    const [ic, rt, c] = histResult(e);
    const dt = new Date(e.t);
    const when = dt.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const side = e.m === '2p' ? '' : ' · вы ' + (e.a === 'X' ? '✕' : '○');
    return `<button class="hist-item ${c}" data-k="${k}"><span class="hi">${ic}</span><span class="hm"><b>${esc(histTitle(e))}</b>` +
      `<small>${when}${side} · ходов: ${e.n}${e.h ? ' · с помощью' : ''}</small></span><span class="hr">${rt}</span></button>`;
  }).join('');
}
$('history-list').addEventListener('click', e => { const b = e.target.closest('.hist-item'); if (b) openReplay(history[+b.dataset.k]); });
$('btn-history').onclick = () => { renderHistory(); openModal('ov-history'); };
const rpView = new BoardView($('rp-board'), null);
let rp = null;
function openReplay(e) {
  if (!e) return;
  const G = TT.fromMoves(e.v, e.mv);
  if (!G) { KuArcade.toast('Запись партии повреждена', 'bad'); return; }
  rp = { e, k: e.mv.length };
  rpView.build(e.v);
  $('rp-title').textContent = '▶ ' + VAR_NAMES[e.v];
  $('rp-range').max = e.mv.length;
  // окно просмотра заменяет окно истории; закрытие вернёт туда же, откуда открыта история
  const k = modalStack.map(m => m.id).lastIndexOf('ov-history');
  const back = k >= 0 ? modalStack.splice(k, 1)[0].back : null;
  hideOv('ov-history');
  modalStack.push({ id: 'ov-replay', back });
  showOv('ov-replay');
  layoutReplay();
  renderReplay();
}
function layoutReplay() {
  const w = Math.min($('ov-replay').querySelector('.ku-body').clientWidth - 12, 460);
  const h = Math.min(window.innerHeight * 0.5, 460);
  rpView.layout(w, h, 0, 10);
}
window.addEventListener('ku-art', () => { if (rp && isOpen('ov-replay')) { layoutReplay(); renderReplay(); } });
function renderReplay() {
  if (!rp) return;
  const G = TT.fromMoves(rp.e.v, rp.e.mv.slice(0, rp.k));
  rpView.render(G, { last: G.last, showLast: true, pend: -1, hint: -1, locked: true, anim: false, noActive: G.v === 'u9' && rp.k === 0 });
  $('rp-range').value = rp.k;
  const [, rt] = histResult(rp.e);
  const who = rp.k ? SYM(symAtPly(rp.k - 1)) + (rp.e.m !== '2p' ? ((symAtPly(rp.k - 1) === (rp.e.a === 'X' ? X : O)) ? ' (вы)' : rp.e.m === 'ai' ? ' (ИИ)' : ' (соперник)') : '') : '';
  $('rp-cap').textContent = (rp.k ? `Ход ${rp.k} из ${rp.e.mv.length}: ${who}` : `Начало · ходов: ${rp.e.mv.length}`) + (rp.k === rp.e.mv.length ? ' · ' + rt.toLowerCase() : '') + ' · ' + histTitle(rp.e);
}
$('rp-first').onclick = () => { if (rp) { rp.k = 0; renderReplay(); } };
$('rp-last').onclick = () => { if (rp) { rp.k = rp.e.mv.length; renderReplay(); } };
$('rp-prev').onclick = () => { if (rp && rp.k > 0) { rp.k--; renderReplay(); } };
$('rp-next').onclick = () => { if (rp && rp.k < rp.e.mv.length) { rp.k++; renderReplay(); } };
$('rp-range').addEventListener('input', () => { if (rp) { rp.k = clamp(+$('rp-range').value, 0, rp.e.mv.length); renderReplay(); } });
$('rp-back').onclick = () => {
  const k = modalStack.map(m => m.id).lastIndexOf('ov-replay');
  const back = k >= 0 ? modalStack.splice(k, 1)[0].back : null;
  hideOv('ov-replay');
  renderHistory();
  modalStack.push({ id: 'ov-history', back });
  showOv('ov-history');
};

// Настройки
function syncSettingsUI() {
  $('set-sound').checked = settings.sound; $('set-vib').checked = settings.vib; $('set-last').checked = settings.last;
  segSelect('set-first', 'f', settings.first); segSelect('set-confirm', 'c', settings.confirm);
}
$('set-sound').onchange = () => { settings.sound = $('set-sound').checked; saveSettings(); if (settings.sound) { AudioSys.init(); sfx.soft(); } };
$('set-vib').onchange = () => { settings.vib = $('set-vib').checked; saveSettings(); vib(20); };
$('set-last').onchange = () => { settings.last = $('set-last').checked; saveSettings(); };
document.querySelectorAll('#set-first button').forEach(b => b.addEventListener('click', () => { settings.first = b.dataset.f; saveSettings(); syncSettingsUI(); updateMenu(); }));
document.querySelectorAll('#set-confirm button').forEach(b => b.addEventListener('click', () => { settings.confirm = b.dataset.c; saveSettings(); syncSettingsUI(); clearPend(); }));
$('set-reset').onclick = async () => {
  const ok = await KuArcade.confirm('Статистика, история партий и достижения будут удалены безвозвратно.', { title: 'СБРОСИТЬ ВСЁ?', ok: 'Сбросить', cancel: 'Отмена', danger: true });
  if (!ok) return;
  stats = { b: {} }; ach = {}; history = [];
  store.del(KEY.stats); store.del(KEY.ach); store.del(KEY.history);
  KuArcade.toast('Статистика сброшена', 'good');
  updateMenu();
};
