'use strict';
/* ═══ Поле (DOM): общий вид для партии и просмотра записи ═══ */
const LETTERS = 'abcdefghij';
function makeView(el) {
  const V = { el, n: 0, cells: [], discs: [], shown: [] };
  V.build = n => {
    el.innerHTML = '';
    el.style.gridTemplateColumns = el.style.gridTemplateRows = `repeat(${n}, minmax(0,1fr))`;
    el.style.setProperty('--n', n);                                  // точки на сукне (оригинальная графика)
    el.classList.toggle('big', n <= 6);
    V.n = n; V.cells = []; V.discs = new Array(n * n).fill(null); V.shown = new Array(n * n).fill(0);
    for (let r = 0; r < n; r++) {
      const row = document.createElement('div');
      row.setAttribute('role', 'row'); row.style.display = 'contents';
      for (let c = 0; c < n; c++) {
        const i = r * n + c, d = document.createElement('div');
        d.className = 'cell'; d.dataset.i = i; d.setAttribute('role', 'gridcell');
        if (r === 0 && c === 0) d.classList.add('tl');
        if (r === 0 && c === n - 1) d.classList.add('tr');
        if (r === n - 1 && c === 0) d.classList.add('bl');
        if (r === n - 1 && c === n - 1) d.classList.add('br');
        if (c === 0) { const l = document.createElement('i'); l.className = 'lab r'; l.textContent = r + 1; d.appendChild(l); }
        if (r === n - 1) { const l = document.createElement('i'); l.className = 'lab c'; l.textContent = LETTERS[c]; d.appendChild(l); }
        row.appendChild(d); V.cells.push(d);
      }
      el.appendChild(row);
    }
  };
  // Нарисовать доску. anim: { at — клетка хода, lines — линии переворота } — фишки переворачиваются по линиям от хода
  V.paint = (board, anim) => {
    const n = V.n, k = animK(), on = !!anim && k > 0;
    const delay = new Map();
    let maxD = 0;
    if (on && anim.lines) anim.lines.forEach(L => L.forEach((j, idx) => { const t = Math.round((120 + idx * 70) * k); delay.set(j, t); maxD = Math.max(maxD, t); }));
    for (let i = 0; i < n * n; i++) {
      const v = board[i] | 0, was = V.shown[i];
      if (v === was) continue;
      let d = V.discs[i];
      if (!v) { if (d) d.remove(); V.discs[i] = null; continue; }
      if (!was || !d) {
        if (d) d.remove();
        d = document.createElement('div');
        d.className = 'disc ' + (v === 1 ? 'b' : 'w');
        d.innerHTML = '<i class="f fb"></i><i class="f fw"></i>';
        if (on && i === anim.at) d.classList.add('put');
        V.cells[i].appendChild(d); V.discs[i] = d;
        continue;
      }
      // имя анимации меняется с цветом, поэтому она перезапускается без принудительного пересчёта раскладки
      if (on && delay.has(i)) { d.style.setProperty('--d', delay.get(i) + 'ms'); d.className = 'disc flip ' + (v === 1 ? 'b' : 'w'); }
      else d.className = 'disc ' + (v === 1 ? 'b' : 'w');
    }
    V.shown = board.slice();
    return on ? maxD + Math.round(420 * k) + 40 : 0;          // сколько мс идёт анимация
  };
  V.reset = () => { V.shown = new Array(V.n * V.n).fill(0); V.discs.forEach(d => d && d.remove()); V.discs = new Array(V.n * V.n).fill(null); };
  return V;
}
const view = makeView($('grid'));
const recView = makeView($('rec-grid'));

/* ═══ Экраны и окна ═══ */
let screen = 'menu';
const OVERLAYS = ['ov-pause', 'ov-end', 'ov-rules', 'ov-settings', 'ov-stats', 'ov-ach', 'ov-hist', 'ov-record'];
const isOpen = id => $(id).classList.contains('open');
const anyOpen = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog') || !!document.querySelector('.kn-ov');
let returnTo = null;           // окно, в которое вернуться (правила/настройки/запись из паузы или конца партии)
let lastFocus = null;
function openOv(id, from) {
  if (from) { returnTo = from; $(from).classList.remove('open'); }
  lastFocus = document.activeElement;
  $(id).classList.add('open');
  clearPreview();
  setTimeout(() => { const b = $(id).querySelector('.ku-btn.primary, [data-close], .ku-btn'); try { if (b) b.focus({ preventScroll: true }); } catch (e) {} }, 30);
}
function closeOv(id) {
  if (!isOpen(id)) return;
  $(id).classList.remove('open');
  if (id === 'ov-record') stopRecPlay();
  if (returnTo && returnTo !== id) { const r = returnTo; returnTo = null; if (screen === 'game' || r === 'ov-stats' || r === 'ov-hist') { $(r).classList.add('open'); return; } }
  returnTo = null;
  try { if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); } catch (e) {}
  if (!anyOpen()) onResume();
}
function closeAll() { OVERLAYS.forEach(id => $(id).classList.remove('open')); returnTo = null; stopRecPlay(); }
function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') refreshMenu(); else requestAnimationFrame(layout);
}
qa('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
qa('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));
