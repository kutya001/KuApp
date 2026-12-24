'use strict';
/* ═══ Отрисовка партии ═══ */
function applyBoardClasses() {
  const g = $('grid');
  g.classList.toggle('nocoord', !settings.coords);
  const k = animK();
  document.documentElement.style.setProperty('--rv-flip', Math.round(420 * k) + 'ms');
  document.documentElement.style.setProperty('--rv-put', Math.round(300 * k) + 'ms');
  g.classList.toggle('noanim', k === 0);
}
let previewAt = -1;
let ghostEl = null;          // «призрак» фишки при предпросмотре хода
function paintMarks() {
  if (!G || !view.cells.length) return;
  const act = canAct();
  const showMv = act && settings.moves;
  const legal = new Set(act ? G.legal : []);
  const n = G.n;
  $('grid').classList.toggle('t2', G.turn === 2);
  let flips = null;
  const pv = previewAt >= 0 && act && legal.has(previewAt) ? previewAt : (G.sel >= 0 && legal.has(G.sel) ? G.sel : -1);
  if (pv >= 0) { flips = new Set(); (E.flipLines(G.board, n, pv, G.turn) || []).forEach(L => L.forEach(j => flips.add(j))); }
  for (let i = 0; i < n * n; i++) {
    const c = view.cells[i];
    c.classList.toggle('mv', showMv && legal.has(i));
    c.classList.toggle('last', settings.last && i === G.last && G.board[i] !== 0);
    c.classList.toggle('sug', i === G.sug && act);
    c.classList.toggle('sel', i === G.sel && act);
    c.classList.toggle('cur', G.kbd && i === G.cur && screen === 'game');
    c.classList.toggle('pvc', i === pv);
    const d = view.discs[i];
    if (d) d.classList.toggle('pv', !!flips && flips.has(i));
    const v = G.board[i];
    const lab = E.sqName(n, i) + ': ' + (v === 1 ? 'чёрная' : v === 2 ? 'белая' : legal.has(i) ? 'возможный ход' : 'пусто');
    if (c.getAttribute('aria-label') !== lab) c.setAttribute('aria-label', lab);
  }
  if (pv >= 0) {
    if (!ghostEl) ghostEl = document.createElement('i');
    ghostEl.className = 'rv-ghost ' + (G.turn === 1 ? 'b' : 'w');
    if (ghostEl.parentNode !== view.cells[pv]) view.cells[pv].appendChild(ghostEl);
  } else if (ghostEl && ghostEl.parentNode) ghostEl.remove();
}
function clearPreview() { if (previewAt >= 0 || (G && G.sel >= 0)) { previewAt = -1; if (G) G.sel = -1; paintMarks(); } }

function playerName(side) {
  if (!G) return '';
  if (G.mode === 'ai') return side === G.my ? 'Вы' : lvName(G.level);
  if (G.mode === 'hot') return COLOR_PL[side];
  const p = net && net.room ? net.room.players[side - 1] : '';
  return (p || (side === G.my ? 'Вы' : 'Соперник')) + (side === G.my ? ' (вы)' : '');
}
function statusText() {
  if (!G) return '';
  if (G.mode === 'net') {
    if (G.oppLeft) return 'СОПЕРНИК ВЫШЕЛ';
    if (G.broken) return 'ПАРТИЯ ПРЕРВАНА';
    if (G.over) return 'ПАРТИЯ ОКОНЧЕНА';
    if (G.turn === G.my) return G.sending ? 'ОТПРАВКА ХОДА…' : 'ВАШ ХОД';
    return 'ХОДИТ СОПЕРНИК';
  }
  if (G.over) return 'ПАРТИЯ ОКОНЧЕНА';
  if (G.mode === 'hot') return G.turn === 1 ? 'ХОД ЧЁРНЫХ' : 'ХОД БЕЛЫХ';
  if (G.turn === G.my) return 'ВАШ ХОД';
  return G.held >= 0 ? 'ИИ ГОТОВ ХОДИТЬ' : 'ИИ ДУМАЕТ…';
}
// число в счёте с «подпрыгиванием» (Web Animations — без принудительного пересчёта раскладки)
function setNum(id, v) {
  const el = $(id), t = String(v);
  if (el.textContent === t) return;
  el.textContent = t;
  if (animK() > 0 && el.animate) { try { el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' }); } catch (e) {} }
}
function updateHUD() {
  if (!G) return;
  const c = E.counts(G.board);
  setNum('pc-1', c.b); setNum('pc-2', c.w);
  $('pn-1').textContent = playerName(1); $('pn-2').textContent = playerName(2);
  for (const s of [1, 2]) {
    const el = $('pl-' + s);
    el.classList.toggle('on', !G.over && G.turn === s);
    el.classList.toggle('think', G.mode === 'ai' && G.thinking && G.turn === s);
  }
  const n = G.n;
  $('g-title').textContent = G.mode === 'ai' ? `${lvName(G.level).toUpperCase()} · ${n}×${n}` : G.mode === 'hot' ? `ВДВОЁМ · ${n}×${n}` : `ПО СЕТИ · ${net && net.room ? net.room.id : ''}`;
  $('g-sub').textContent = statusText();
  $('grid').setAttribute('aria-label', `Поле ${n}×${n}. ${statusText().toLowerCase()}`);
  const tools = $('tools');
  tools.hidden = G.mode === 'net';
  $('btn-undo').disabled = G.over || !G.moves.length || (G.mode === 'ai' && !pos().steps.some(s => s.by === G.my));
  $('btn-hint').disabled = !canAct();
  let tip = '';
  if (G.mode === 'net') tip = net && net.room ? `Комната ${net.room.id} · вы играете ${COLOR_INS[G.my]}` + (G.n !== 8 ? ` · поле ${n}×${n}` : '') : '';
  else if (G.mode === 'ai' && G.assisted) tip = '🎓 Тренировочная партия — без учёта в статистике';
  else if (G.moves.length < 2) tip = settings.moves ? 'Точки — возможные ходы · углы не переворачиваются' : 'Углы не переворачиваются';
  $('g-tip').textContent = tip;
  paintMarks();
}
function renderMoves(target, rec, curStep, onClick) {
  // запись ходов: «1. ⚫d3 ⚪c5 2. …», пас — отдельной отметкой
  const el = target || $('moves');
  const r = rec || (G ? pos() : null);
  if (!r) { el.innerHTML = ''; return; }
  const n = target ? REC.n : G.n;
  const out = [];
  let num = 0, open = false;
  for (let k = 1; k < r.steps.length; k++) {
    const s = r.steps[k];
    // новый номер — с каждым ходом чёрных (или с первого хода, если запись начинается с белых)
    if (s.by === 1 || k === 1) { if (open) out.push('</span>'); num++; out.push(`<span class="mp"><span class="mn">${num}.</span>`); open = true; }
    const cur = curStep === undefined ? k === r.steps.length - 1 : k === curStep;
    out.push(`<span class="mv ${s.by === 1 ? 'b' : 'w'}${cur ? ' cur' : ''}" data-k="${k}">${E.sqName(n, s.move)}</span>`);
    if (s.pass) out.push(`<span class="mv ps" title="пас">${s.by === 1 ? '⚪' : '⚫'} пас</span>`);
  }
  if (open) out.push('</span>');
  el.innerHTML = out.join('');
  const c = el.querySelector('.cur');
  // прокрутить к текущему ходу внутри полосы (без прокрутки страницы) — в следующем кадре, вместе с раскладкой
  if (c) requestAnimationFrame(() => {
    if (!c.isConnected) return;
    const er = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
    if (cr.right > er.right || cr.left < er.left) el.scrollLeft += cr.left - er.left - er.width / 2;
    if (cr.bottom > er.bottom || cr.top < er.top) el.scrollTop += cr.top - er.top - er.height / 2;
  });
  if (onClick) el.querySelectorAll('.mv[data-k]').forEach(s => s.addEventListener('click', ev => { ev.stopPropagation(); onClick(+s.dataset.k); }));
}
function updateAll() { updateHUD(); renderMoves(); }

/* ═══ Раскладка: портрет (счёт над полем) или альбом (панель справа) ═══ */
function layout() {
  if (screen !== 'game' || !G) return;
  const scr = $('screen-game'), play = $('play'), wrap = $('board-wrap'), grid = $('grid');
  const fit = wide => {
    scr.classList.toggle('wide', wide);
    const W = play.clientWidth, H = play.clientHeight;
    if (wide) {
      const side = $('side').getBoundingClientRect().width || 240;
      return Math.floor(Math.min(H, W - side - 18) - 16);
    }
    let used = 0;
    for (const id of ['hud', 'tools', 'moves', 'g-tip']) { const el = $(id); if (el.offsetHeight) used += el.offsetHeight + 8; }
    return Math.floor(Math.min(W, H - used) - 16);
  };
  grid.style.width = grid.style.height = '10px';
  const portrait = fit(false), wide = fit(true);
  const useWide = wide > portrait + 12;
  let size = useWide ? wide : portrait;
  scr.classList.toggle('wide', useWide);
  // на низком экране прячем подсказку под полем
  $('g-tip').style.display = !useWide && play.clientHeight < 560 ? 'none' : '';
  if (!useWide) size = fit(false);
  size = Math.max(150, Math.min(useWide ? 680 : 600, size));
  grid.style.width = grid.style.height = size + 'px';
  wrap.style.maxWidth = '';
}
let layoutT = 0;
window.addEventListener('resize', () => { clearTimeout(layoutT); layoutT = setTimeout(layout, 60); });
