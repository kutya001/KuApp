'use strict';
/* ═══ Поле (DOM): одна реализация для партии и для просмотра истории ═══ */
// Знак объёмный: три одинаковых контура — тень снизу (ms), сам знак (mm) и блик сверху (mh)
const layers = shape => ['ms', 'mm', 'mh'].map(k => `<g class="${k}">${shape}</g>`).join('');
const SVG_X = '<svg class="mark x" viewBox="0 0 100 100" aria-hidden="true">' + layers('<line x1="22" y1="22" x2="78" y2="78" pathLength="100"/><line x1="78" y1="22" x2="22" y2="78" pathLength="100"/>') + '</svg>';
const SVG_O = '<svg class="mark o" viewBox="0 0 100 100" aria-hidden="true">' + layers('<circle cx="50" cy="50" r="29" pathLength="100" transform="rotate(-90 50 50)"/>') + '</svg>';
// extra: 'ghost' — бледный (отметка, подсказка), 'new' — только что поставлен: рисуется штрихом (остальные знаки не трогаем)
// lite — один слой: на поле гомоку знаков до 225, каждый лишний контур заметен
const LITE = s => s.replace(/<g class="m[sh]">.*?<\/g>/g, ''), SVG_X1 = LITE(SVG_X), SVG_O1 = LITE(SVG_O);
const markSvg = (p, extra, lite) => { const s = p === X ? (lite ? SVG_X1 : SVG_X) : lite ? SVG_O1 : SVG_O; return extra ? s.replace('class="mark ', 'class="mark ' + extra + ' ') : s; };
// снятый знак (отмена хода, новая партия) не исчезает рывком, а тает; delay — волной по полю
function fadeMark(box, delay) {
  const s = box.querySelector('.mark:not(.ghost)');
  box.textContent = '';
  if (!s) return;
  s.classList.remove('new'); s.classList.add('bye'); s.style.animationDelay = delay + 'ms';
  box.appendChild(s);
  setTimeout(() => s.remove(), 230 + delay);
}
const SVGNS = 'http://www.w3.org/2000/svg';

class BoardView {
  constructor(el, onCell) {
    this.el = el; this.onCell = onCell; this.v = null; this.cells = []; this.sbs = []; this.focusI = 0;
    if (onCell) {
      el.addEventListener('click', e => { const c = e.target.closest('.cell'); if (c && el.contains(c)) onCell(+c.dataset.i, e); });
      el.addEventListener('keydown', e => this.key(e));
    }
  }
  build(v) {
    this.v = v;
    const N = TT.VARIANTS[v].N, n = N * N, el = this.el;
    el.innerHTML = '';
    el.className = 'tt-board ' + (v === 'u9' ? 'ult' : N >= 9 ? 'big' : N >= 4 ? 'mid' : 'small');
    el.style.setProperty('--n', N);
    this.cells = new Array(n); this.sbs = []; this.memo = new Array(n).fill(null); this.sbMemo = [];
    const mk = i => {
      const c = document.createElement('button');
      c.type = 'button'; c.className = 'cell'; c.dataset.i = i; c.tabIndex = -1;
      if (!this.onCell) c.disabled = true;
      this.cells[i] = c;
      return c;
    };
    if (v === 'u9') {
      for (let b = 0; b < 9; b++) {
        const sb = document.createElement('div');
        sb.className = 'sb'; sb.dataset.b = b;
        for (let c = 0; c < 9; c++) sb.appendChild(mk(b * 9 + c));
        const m = document.createElement('div'); m.className = 'sb-mark'; sb.appendChild(m);
        el.appendChild(sb); this.sbs.push(sb);
      }
    } else for (let i = 0; i < n; i++) el.appendChild(mk(i));
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'tt-line'); svg.setAttribute('aria-hidden', 'true');
    const ln = document.createElementNS(SVGNS, 'line'); ln.setAttribute('pathLength', '100');
    const core = ln.cloneNode(); core.setAttribute('class', 'core');          // светлая сердцевина линии
    svg.append(ln, core); el.appendChild(svg);
    this.svg = svg; this.lns = [ln, core]; this.lineKey = '';
    this.focusI = v === 'u9' ? 40 : (N >> 1) * N + (N >> 1);
    if (this.onCell) this.cells[this.focusI].tabIndex = 0;
  }
  // Размер клеток под доступное место. zoom (гомоку): 0 — по размеру экрана, 1/2 — крупнее (поле прокручивается)
  layout(availW, availH, zoom, minCell) {
    const N = TT.VARIANTS[this.v].N, el = this.el, wrap = el.parentElement, minC = minCell || MIN_CELL;
    const tight = N >= 9;
    if (wrap && wrap.classList.contains('ku-board')) wrap.classList.toggle('tight', tight);
    const frame = tight ? 8 : 16;
    let cs, gap, fit;
    if (this.v === 'u9') {
      gap = 3; const sgap = 8, sp = 4;
      const fixed = frame + 2 * sgap + 3 * (2 * gap + 2 * sp + 2);
      fit = Math.floor((Math.min(availW, availH) - fixed) / 9);
      cs = clamp(fit, Math.min(18, minC), 58);
      el.style.setProperty('--sgap', sgap + 'px'); el.style.setProperty('--sp', sp + 'px');
    } else {
      gap = N === 3 ? 8 : N <= 5 ? 6 : 1;
      fit = Math.floor((Math.min(availW, availH) - frame - gap * (N - 1)) / N);
      const cap = N === 3 ? 150 : N === 4 ? 120 : N === 5 ? 100 : 44;
      cs = Math.min(fit, cap);
      if (tight) {
        const base = Math.max(cs, minC);
        cs = zoom === 2 ? Math.max(base, 40) : zoom === 1 ? Math.max(base, 31) : base;
      }
      cs = Math.max(cs, tight ? minC : Math.min(26, minC + 4));
    }
    el.style.setProperty('--cs', cs + 'px');
    el.style.setProperty('--gap', gap + 'px');
    this.cs = cs; this.fit = fit;
    return { cs, fit };
  }
  // ex: { last, pend, hint, turn, locked, showLast, cross, anim }
  render(G, ex) {
    ex = ex || {};
    const el = this.el, n = G.n, turn = ex.turn || G.turn;
    el.classList.toggle('o-turn', turn === O);
    el.classList.toggle('locked', !!ex.locked);
    el.classList.toggle('over', !!G.over);
    el.classList.toggle('draw', !!G.over && G.winner === DRAW);
    const line = G.over && G.winner !== DRAW && G.line ? G.line : [], win = new Set(G.v !== 'u9' ? line : []);
    const N = G.N, pr = ex.pend >= 0 ? (ex.pend / N) | 0 : -1, pc = ex.pend >= 0 ? ex.pend % N : -1;
    for (let i = 0; i < n; i++) {
      const p = G.cells[i], c = this.cells[i];
      const g = !p && i === ex.pend ? 'P' : !p && i === ex.hint ? 'H' : '';
      const key = p + g + (g ? turn : '');
      let k = 'cell';
      if (p) k += ' taken ' + cls(p);
      if (ex.showLast && i === ex.last && p) k += ' last';
      if (win.has(i)) k += ' win';
      if (g === 'P') k += ' pend';
      if (g === 'H') k += ' hint';
      if (ex.cross && pr >= 0 && i !== ex.pend && G.v !== 'u9' && ((i / N | 0) === pr || i % N === pc)) k += ' cross';
      if (this.memo[i] !== key) {
        const had = this.memo[i] && this.memo[i][0] !== '0';
        this.memo[i] = key;
        if (p) c.innerHTML = markSvg(p, ex.anim ? 'new' : '', N >= 15) + (ex.anim && N < 15 ? '<i class="ring"></i>' : '');
        else if (had && !g) fadeMark(c, (i * 7 % 5) * 22);
        else c.innerHTML = g ? markSvg(turn, 'ghost') : '';
        c.setAttribute('aria-label', this.label(i, p));
      }
      if (win.has(i)) c.style.setProperty('--w', line.indexOf(i));      // ряд вспыхивает по очереди, вслед за линией
      if (c.className !== k) c.className = k;
    }
    if (G.v === 'u9') {
      for (let b = 0; b < 9; b++) {
        const s = G.sub[b], sb = this.sbs[b];
        const active = !G.over && !s && (G.forced < 0 || G.forced === b) && !ex.noActive;
        let k = 'sb';
        if (active) k += ' active';
        if (s) k += ' closed ' + (s === X ? 'won-x' : s === O ? 'won-o' : 'drawn');
        if (G.over && G.winner !== DRAW && G.line && G.line.includes(b)) k += ' bigwin';
        if (k.includes('bigwin')) sb.style.setProperty('--w', line.indexOf(b));
        if (sb.className !== k) sb.className = k;
        const mk = s === X || s === O ? 'm' + s : s === DRAW ? 'eq' : '';
        if (this.sbMemo[b] !== mk) {
          this.sbMemo[b] = mk;
          if (!mk) fadeMark(sb.lastChild, 0);
          else sb.lastChild.innerHTML = s === DRAW ? '<span class="eq">=</span>' : markSvg(s, ex.anim ? 'new' : '');
        }
      }
    }
    this.drawLine(G, ex.anim);
  }
  label(i, p) {
    const [r, c] = TT.gridRC(this.v, i);
    let s = this.v === 'u9' ? `Поле ${((i / 9) | 0) + 1}, клетка ${(i % 9) + 1}` : `Строка ${r + 1}, столбец ${c + 1}`;
    if (p) s += p === X ? ': крестик' : ': нолик';
    return s;
  }
  // Выигрышная линия: от первой до последней клетки ряда (в ультимативных — через центры малых полей)
  drawLine(G, anim) {
    const has = G.over && G.winner !== DRAW && G.line && G.line.length;
    const key = has ? G.line.join(',') : '';
    if (!has) { this.lineKey = ''; this.svg.classList.remove('show', 'still'); return; }
    const a = G.v === 'u9' ? this.sbs[G.line[0]] : this.cells[G.line[0]];
    const b = G.v === 'u9' ? this.sbs[G.line[G.line.length - 1]] : this.cells[G.line[G.line.length - 1]];
    const ax = a.offsetLeft + a.offsetWidth / 2, ay = a.offsetTop + a.offsetHeight / 2;
    const bx = b.offsetLeft + b.offsetWidth / 2, by = b.offsetTop + b.offsetHeight / 2;
    const L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L, ext = a.offsetWidth * 0.3;
    this.svg.setAttribute('viewBox', `0 0 ${this.el.clientWidth} ${this.el.clientHeight}`);
    this.lns.forEach(ln => {
      ln.setAttribute('x1', ax - ux * ext); ln.setAttribute('y1', ay - uy * ext);
      ln.setAttribute('x2', bx + ux * ext); ln.setAttribute('y2', by + uy * ext);
    });
    if (key !== this.lineKey) {
      this.lineKey = key;
      this.svg.classList.remove('show', 'still');
      void this.svg.getBoundingClientRect();
      this.svg.classList.add(anim ? 'show' : 'still');
    }
  }
  focusCell(i, scroll) {
    if (!this.cells[i]) return;
    if (this.cells[this.focusI]) this.cells[this.focusI].tabIndex = -1;
    this.focusI = i; this.cells[i].tabIndex = 0;
    this.cells[i].focus({ preventScroll: !scroll });
  }
  // Стрелки двигают выбор по сетке (в ультимативных — по общей сетке 9×9)
  key(e) {
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!d) return;
    const c = e.target.closest('.cell');
    if (!c) return;
    e.preventDefault();
    const N = TT.VARIANTS[this.v].N, [r, col] = TT.gridRC(this.v, +c.dataset.i);
    const nr = clamp(r + d[0], 0, N - 1), nc = clamp(col + d[1], 0, N - 1);
    this.focusCell(TT.cellAt(this.v, nr, nc), true);
    if (this.cells[this.focusI].scrollIntoView) this.cells[this.focusI].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
