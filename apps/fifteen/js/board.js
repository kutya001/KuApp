'use strict';
/* ═══ Поле: размер и анимация ═══ */
const boardEl = $('#board'), gridEl = $('#grid'), tilesEl = $('#tiles'), zoneEl = $('#zone');
const geo = { n: 0, cs: 70, gap: 8, side: 0 };
const cellXY = i => [geo.gap + (i % geo.n) * (geo.cs + geo.gap), geo.gap + Math.floor(i / geo.n) * (geo.cs + geo.gap)];
const setXY = (el, x, y) => { el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`; };
function buildGrid(n) {
  if (geo.n === n && gridEl.childElementCount === n * n) return;
  gridEl.textContent = '';
  for (let i = 0; i < n * n; i++) gridEl.appendChild(document.createElement('div')).className = 'cell';
  geo.n = n;
}
function layout() {
  if (screen !== 'game' || !G.active) return;
  const land = innerWidth > innerHeight * 1.15 && innerHeight < 620;
  document.body.classList.toggle('land', land);
  buildGrid(G.n);
  const play = $('#play');
  let w, h;
  if (land) { w = play.clientWidth - 200 - 16; h = play.clientHeight; }   // справа — колонка 200 px
  else { w = zoneEl.clientWidth; h = zoneEl.clientHeight - $('#tools').offsetHeight - 12 - $('#g-hint').offsetHeight - 6; }   // под полем — кнопки и подсказка
  if (!w || !h) return;
  const side = Math.floor(clamp(Math.min(w, h), 150, 600));
  const inner = side - 16, n = geo.n;                 // .ku-board: padding 7 + border 1
  const gap = Math.round(clamp(inner * (n <= 4 ? 0.022 : 0.016), 3, 10));
  geo.cs = (inner - gap * (n + 1)) / n; geo.gap = gap; geo.side = side;
  boardEl.style.width = boardEl.style.height = side + 'px';
  boardEl.style.setProperty('--n', n);
  boardEl.style.setProperty('--cs', geo.cs + 'px');
  boardEl.style.setProperty('--gap', gap + 'px');
  boardEl.style.setProperty('--rad', Math.round(clamp(geo.cs * 0.14, 5, 13)) + 'px');
  Vis.placeAll();
  Vis.drawArt();
}
let layoutRaf = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); });

const easeOut = p => 1 - (1 - p) * (1 - p) * (1 - p);
const Vis = {
  els: [], at: [], from: [], last: null,      // по номеру плитки: элемент, клетка на экране, откуда едет
  queue: [], cur: null, t: 0,
  slideMs() {
    const base = settings.anim === 'off' ? 0 : settings.anim === 'fast' ? 65 : 115;
    return G.demo ? Math.min(base, demoMs * 0.8) : base;
  },
  clear() { this.queue = []; this.cur = null; this.els = []; this.at = []; this.from = []; this.last = null; tilesEl.textContent = ''; },
  make(v, at, pic) {
    const el = document.createElement('div');
    el.className = `tile r${Math.floor((v - 1) / G.n)}${v >= 10 ? ' d2' : ''}${pic ? ' pic' : ''}`;
    el.style.setProperty('--i', v - 1);
    const inner = el.appendChild(document.createElement('div'));
    inner.className = 'tile-in';
    if (pic) { inner.appendChild(document.createElement('canvas')); const b = inner.appendChild(document.createElement('span')); b.className = 'badge'; b.textContent = v; }
    else inner.textContent = v;
    tilesEl.appendChild(el);
    const [x, y] = cellXY(at); setXY(el, x, y);
    return el;
  },
  reset() {
    this.clear();
    buildGrid(G.n);
    const pic = G.mode === 'pic', N = G.n * G.n;
    G.cells.forEach((v, i) => { if (v) { this.els[v] = this.make(v, i, pic); this.at[v] = i; this.from[v] = i; } });
    if (pic) { this.last = this.make(N, N - 1, true); this.last.classList.add('last'); }   // недостающий кусочек — появится при сборке
    layout();
    this.marks();
  },
  placeAll() {
    for (let v = 1; v < this.els.length; v++) { const el = this.els[v]; if (el) { const [x, y] = cellXY(this.at[v]); setXY(el, x, y); } }
    if (this.last) { const [x, y] = cellXY(G.n * G.n - 1); setXY(this.last, x, y); }
    const ha = document.getElementById('harrow');
    if (ha) { const [x, y] = cellXY(G.cells.indexOf(0)); setXY(ha, x, y); }
  },
  // плитки на своих местах (по позиции на экране)
  marks() { for (let v = 1; v < this.els.length; v++) { const el = this.els[v]; if (el) el.classList.toggle('ok', this.at[v] === v - 1); } },
  push(step) {
    if (!this.slideMs()) { this.begin(step); this.finish(step); return; }
    this.queue.push(step);
    if (!this.cur) this.next();
  },
  next() { this.cur = this.queue.shift() || null; this.t = 0; if (this.cur) this.begin(this.cur); },
  begin(step) { for (const s of step) { this.from[s.v] = this.at[s.v]; this.at[s.v] = s.to; } },
  frame(dt) {
    const c = this.cur;
    if (!c) return;
    this.t += dt * (1 + 1.5 * this.queue.length);   // ходы в очереди — анимация ускоряется и догоняет
    const D = this.slideMs(), p = D ? Math.min(1, this.t / D) : 1, k = easeOut(p);
    for (const s of c) {
      const el = this.els[s.v];
      if (!el) continue;
      const [x0, y0] = cellXY(this.from[s.v]), [x1, y1] = cellXY(s.to);
      setXY(el, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    }
    if (p >= 1) { this.finish(c); this.next(); }
  },
  finish(step) {
    for (const s of step) { this.from[s.v] = s.to; const el = this.els[s.v]; if (el) { const [x, y] = cellXY(s.to); setXY(el, x, y); } }
    this.marks();
  },
  idle() { return !this.cur && !this.queue.length; },
  // кусочки картинки: общий рисунок режется на n×n, у каждой плитки — свой холст
  drawArt() {
    if (G.mode !== 'pic' || !G.art || !geo.cs) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), n = G.n, tpx = Math.max(8, Math.round(geo.cs * dpr)), px = tpx * n;
    const master = Art.render(G.art.id, G.art.seed, px);
    for (let v = 1; v <= n * n; v++) {
      const el = v < n * n ? this.els[v] : this.last;
      if (!el) continue;
      const cv = el.querySelector('canvas');
      if (!cv) continue;
      if (cv.width !== tpx) cv.width = cv.height = tpx;
      const g = v - 1, ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, tpx, tpx);
      ctx.drawImage(master, (g % n) * tpx, Math.floor(g / n) * tpx, tpx, tpx, 0, 0, tpx, tpx);
    }
    const pk = $('#peek'), size = n * geo.cs + (n - 1) * geo.gap, ppx = Math.round(size * dpr);
    pk.style.left = pk.style.top = (7 + geo.gap) + 'px';
    pk.style.width = pk.style.height = size + 'px';
    if (pk.width !== ppx) pk.width = pk.height = ppx;
    const c2 = pk.getContext('2d');
    c2.clearRect(0, 0, ppx, ppx); c2.drawImage(master, 0, 0, px, px, 0, 0, ppx, ppx);
  }
};

// Отложенное действие: когда анимация доиграет + пауза (итоги)
const idleQ = [];
function whenIdle(fn, delay) { idleQ.push({ fn, delay: delay || 0, at: 0 }); }
function runIdle(t) {
  if (!idleQ.length || !Vis.idle()) return;
  for (let i = 0; i < idleQ.length; i++) {
    const q = idleQ[i];
    if (!q.at) q.at = t + q.delay;
    if (t >= q.at) { idleQ.splice(i--, 1); q.fn(); }
  }
}

// Ход «в стену» или тап мимо ряда пустой клетки — плитка/поле вздрагивает
function nudge(dir) {
  sfx.bump();
  if (settings.anim === 'off') return;
  const d = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir], a = Math.max(3, geo.cs * 0.06);
  tilesEl.animate([{ transform: 'none' }, { transform: `translate(${d[0] * a}px,${d[1] * a}px)` }, { transform: 'none' }], { duration: 170, easing: 'ease-out' });
}
function bump(idx) {
  sfx.bump();
  const el = Vis.els[G.cells[idx]];
  if (!el || settings.anim === 'off') return;
  el.firstChild.animate([{ transform: 'none' }, { transform: 'scale(.92)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
}
// Салют из центра поля (DOM-искры)
function burst() {
  if (settings.anim === 'off') return;
  const neon = Art.isNeon(), COLORS = neon ? ['#00e5ff', '#ffd60a', '#ff4dd2', '#51f58b', '#c77dff', '#ff9f43'] : ['#f8e6c4', '#e0a951', '#c0482e', '#3f8a4c', '#2f6fa8', '#8d5a31'];
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:8';
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('i'), a = (i / 28) * Math.PI * 2 + Math.random() * 0.3, r = geo.side * (0.25 + Math.random() * 0.3);
    s.style.cssText = `position:absolute;width:7px;height:7px;border-radius:2px;background:${COLORS[i % COLORS.length]};box-shadow:${neon ? '0 0 8px ' + COLORS[i % COLORS.length] : 'none'}`;
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r}px)) scale(.4) rotate(${Math.random() * 360}deg)`, opacity: 0 }],
      { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
    box.appendChild(s);
  }
  boardEl.appendChild(box);
  setTimeout(() => box.remove(), 1400);
}
