'use strict';
/* ═══ Запись партии и просмотр ход за ходом ═══ */
const REC = { n: 8, moves: [], steps: [], k: 0, timer: 0, text: '' };
function openRecordFromGame(from) {
  if (!G) return;
  const title = G.mode === 'ai' ? `${lvName(G.level)} · ${G.n}×${G.n}` : G.mode === 'hot' ? `Вдвоём · ${G.n}×${G.n}` : `По сети · ${G.n}×${G.n}`;
  openRecord({ n: G.n, moves: G.moves.slice(), base: G.base, title, meta: null, live: !G.over }, from || null);
}
function openRecord(d, from) {
  const r = E.replay(d.n, d.moves, d.base);
  REC.n = d.n; REC.moves = d.moves; REC.steps = r.steps; REC.rec = r;
  recView.build(d.n);
  $('rec-grid').classList.toggle('nocoord', !settings.coords);
  $('rec-h').textContent = '📜 ' + (d.title || 'Запись партии');
  // текст записи
  const lines = [];
  const h = d.meta;
  const date = h ? new Date(h.t) : new Date();
  lines.push(`Реверси ${d.n}×${d.n} · ${date.toLocaleDateString('ru-RU')}${h ? ' · ' + histTitle(h).replace(/^\S+\s/, '') : ''}`);
  const toks = [];
  let num = 0;
  for (let k = 1; k < r.steps.length; k++) {
    const s = r.steps[k];
    if (s.by === 1 || k === 1) toks.push((++num) + '.');
    toks.push(E.sqName(d.n, s.move));
    if (s.pass) toks.push(s.by === 1 ? '(белые: пас)' : '(чёрные: пас)');
  }
  lines.push(toks.join(' ') || '—');
  if (r.over) { const f = E.finalScore(r.board); lines.push(`Итог: чёрные ${fmtScore(f.fb)} — белые ${fmtScore(f.fw)}` + (f.e ? ` (на поле ${f.b}:${f.w}, пустые — ${f.winner ? 'победителю' : 'поровну'})` : '')); }
  else if (d.live) lines.push('Партия продолжается');
  REC.text = lines.join('\n');
  $('rec-text').value = REC.text;
  recStep(r.steps.length - 1, true);
  openOv('ov-record', from);
}
function recStep(k, instant) {
  const steps = REC.steps;
  if (!steps.length) return;
  k = Math.max(0, Math.min(steps.length - 1, k));
  const forward = k === REC.k + 1 && !instant;
  REC.k = k;
  const s = steps[k];
  recView.paint(s.board, forward ? { at: s.move, lines: s.lines } : null);
  recView.cells.forEach((c, i) => c.classList.toggle('last', settings.last && i === s.move));
  const c = E.counts(s.board);
  $('rec-b').textContent = c.b; $('rec-w').textContent = c.w;
  let txt;
  if (k === 0) txt = 'Начальная позиция';
  else {
    txt = `Ход ${k}: ${s.by === 1 ? '⚫ чёрные' : '⚪ белые'} — ${E.sqName(REC.n, s.move)}`;
    if (s.pass) txt += ` · ${s.by === 1 ? 'у белых' : 'у чёрных'} нет хода — пас`;
  }
  if (k === steps.length - 1 && REC.rec.over) { const f = E.finalScore(s.board); txt += (k ? ' · ' : '') + `конец партии ${fmtScore(f.fb)}:${fmtScore(f.fw)}`; }
  $('rec-step').textContent = txt;
  renderMoves($('rec-moves'), REC.rec, k, kk => { stopRecPlay(); recStep(kk, true); });
  $('rec-first').disabled = $('rec-prev').disabled = k === 0;
  $('rec-last').disabled = $('rec-next').disabled = k === steps.length - 1;
}
const ICON_PLAY = '<svg viewBox="0 0 24 24"><polygon points="8 5 19 12 8 19 8 5"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><line x1="9" y1="5" x2="9" y2="19"/><line x1="15" y1="5" x2="15" y2="19"/></svg>';
function stopRecPlay() { clearInterval(REC.timer); REC.timer = 0; $('rec-play').innerHTML = ICON_PLAY; $('rec-play').setAttribute('aria-label', 'Проиграть'); }
$('rec-first').addEventListener('click', () => { stopRecPlay(); recStep(0, true); });
$('rec-prev').addEventListener('click', () => { stopRecPlay(); recStep(REC.k - 1, true); });
$('rec-next').addEventListener('click', () => { stopRecPlay(); recStep(REC.k + 1); });
$('rec-last').addEventListener('click', () => { stopRecPlay(); recStep(REC.steps.length - 1, true); });
$('rec-play').addEventListener('click', () => {
  if (REC.timer) { stopRecPlay(); return; }
  if (REC.k >= REC.steps.length - 1) recStep(0, true);
  $('rec-play').innerHTML = ICON_PAUSE; $('rec-play').setAttribute('aria-label', 'Пауза');
  REC.timer = setInterval(() => { if (REC.k >= REC.steps.length - 1) { stopRecPlay(); return; } recStep(REC.k + 1); }, Math.max(450, 900 * Math.max(animK(), 0.5)));
});
$('rec-copy').addEventListener('click', async () => {
  const text = REC.text;
  let ok = false;
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) {}
  if (!ok) {
    const ta = $('rec-text');
    try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
  }
  toast(ok ? 'Запись скопирована' : 'Не удалось скопировать — выделите текст вручную', ok ? 'good' : 'bad');
});
