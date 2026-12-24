'use strict';
/* ═══ Пауза, меню, навигация ═══ */
function openPause() {
  if (!G || screen !== 'game' || anyOpen()) return;
  clearPreview();
  $('btn-restart').textContent = G.mode === 'net' ? 'Новая партия для обоих' : 'Новая партия';
  $('btn-restart').hidden = G.mode === 'net' && (!net || G.oppLeft || G.broken);
  const c = E.counts(G.board);
  $('pause-info').textContent = G.mode === 'net' ? 'Партия по сети продолжается — соперник может ходить.' :
    `${G.mode === 'ai' ? lvName(G.level) + ' · ' : 'Вдвоём · '}${G.n}×${G.n} · ход ${G.moves.length + 1} · ⚫ ${c.b} : ${c.w} ⚪`;
  openOv('ov-pause');
}
$('btn-pause').addEventListener('click', () => { sfx.click(); openPause(); });
$('btn-resume').addEventListener('click', () => closeOv('ov-pause'));
$('btn-restart').addEventListener('click', async () => {
  if (!G) return;
  if (G.mode === 'net') { netReset(); return; }
  closeOv('ov-pause');
  if (!(await confirmReplace())) { openPause(); return; }
  startLocal(G.mode, { n: G.n, level: G.level, my: G.mode === 'ai' ? (settings.color === 0 ? 0 : G.my) : 0 });
});
$('btn-p-record').addEventListener('click', () => openRecordFromGame('ov-pause'));
$('btn-p-settings').addEventListener('click', () => openSettings('ov-pause'));
$('btn-p-rules').addEventListener('click', () => openOv('ov-rules', 'ov-pause'));
$('btn-quit').addEventListener('click', () => toMenu());
$('btn-again').addEventListener('click', () => {
  if (!G) return;
  if (G.mode === 'net') { netReset(); return; }
  startLocal(G.mode, { n: G.n, level: G.level, my: G.mode === 'ai' && settings.color !== 0 ? G.my : 0 });
});
$('btn-swap').addEventListener('click', () => { if (G && G.mode === 'ai') startLocal('ai', { n: G.n, level: G.level, my: 3 - G.my }); });
$('btn-review').addEventListener('click', () => openRecordFromGame('ov-end'));
$('btn-end-menu').addEventListener('click', () => toMenu());

async function toMenu() {
  if (G && G.mode === 'net' && net && !G.over && !G.oppLeft && !G.broken) {
    const ok = await KuArcade.confirm('Соперник увидит, что вы вышли, партия прервётся.', { title: 'ВЫЙТИ ИЗ ПАРТИИ?', ok: 'Выйти', cancel: 'Остаться', danger: true });
    if (!ok) return;
  }
  AI.cancel(); clearTimeout(aiTimer); clearTimeout(endTimer);
  if (G && G.mode !== 'net') saveGame();
  leaveNet();
  closeAll();
  if (G) { G.thinking = false; }
  showScreen('menu');
}

/* ═══ Меню ═══ */
function buildLevelSeg() {
  $('seg-level').innerHTML = LV.map(l => `<button data-l="${l.id}" role="radio" title="${esc(l.name)}">${l.icon}<small>${esc(l.name)}</small></button>`).join('');
}
buildLevelSeg();
function refreshMenu() {
  const segs = [['seg-size', 'n', settings.n], ['seg-level', 'l', settings.level], ['seg-color', 'c', settings.color]];
  for (const [id, attr, val] of segs) $(id).querySelectorAll('button').forEach(b => { const on = +b.dataset[attr] === val; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
  const lv = LV[settings.level - 1], n = settings.n;
  $('lv-desc').textContent = `${lv.icon} ${lv.desc}`;
  const r = aiRec(n, settings.level), colorTxt = settings.color === 0 ? 'цвет по жребию' : `вы — ${settings.color === 1 ? 'чёрные' : 'белые'}`;
  $('best-ai').textContent = r.g ? `${lv.name} · ${n}×${n} — побед ${r.w} из ${r.g}` : `${lv.name} · ${n}×${n} · ${colorTxt}`;
  const hot = stats.by[`hot:${n}`];
  $('best-hot').textContent = hot && hot.g ? `${n}×${n} · сыграно ${hot.g}` : `${n}×${n} · на одном экране`;
  $('best-net').textContent = `${n}×${n} · по коду комнаты`;
  const s = loadSave();
  $('btn-continue').hidden = !s;
  if (s) {
    const c = E.counts(s.board);
    $('continue-sub').textContent = `${s.m === 'ai' ? lvName(s.lv) : 'Вдвоём'} · ${s.n}×${s.n} · ход ${s.mv.length + 1} · ⚫ ${c.b} : ${c.w} ⚪`;
  }
  const t = aiTotals(0);
  const games = stats.total.games + stats.legacy.w + stats.legacy.l + stats.legacy.d;
  $('menu-stats').textContent = games ? `Партий: ${games} • Побед над ИИ: ${t.w} • Достижений: ${achCount()}/${ACH.length}` : 'Сыграйте первую партию';
}
function segClick(id, attr, key) {
  $(id).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    settings[key] = +b.dataset[attr]; saveSettings(); sfx.click(); refreshMenu();
  });
}
segClick('seg-size', 'n', 'n'); segClick('seg-level', 'l', 'level'); segClick('seg-color', 'c', 'color');
$('btn-continue').addEventListener('click', () => { sfx.click(); continueSaved(); });
$('btn-ai').addEventListener('click', async () => { sfx.click(); if (!(await confirmReplace())) return; startLocal('ai', { n: settings.n, level: settings.level }); });
$('btn-hot').addEventListener('click', async () => { sfx.click(); if (!(await confirmReplace())) return; startLocal('hot', { n: settings.n }); });
$('btn-net').addEventListener('click', () => { sfx.click(); openLobby(); });
$('btn-rules').addEventListener('click', () => openOv('ov-rules'));
$('btn-stats').addEventListener('click', () => openStats());
$('btn-ach').addEventListener('click', () => openAch());
$('btn-hist').addEventListener('click', () => openHist());
$('btn-settings').addEventListener('click', () => openSettings());
