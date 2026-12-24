'use strict';
/* ═══ Поле: размер и анимации ═══ */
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
  if (screen !== 'game') return;
  const land = innerWidth > innerHeight * 1.15 && innerHeight < 620;
  document.body.classList.toggle('land', land);
  buildGrid(G.n);
  let w, h;
  if (land) { const play = $('#play'); h = play.clientHeight; w = play.clientWidth - $('#hud').offsetWidth - 14; }
  else {
    zoneEl.style.width = '';
    w = zoneEl.clientWidth;
    h = zoneEl.clientHeight - $('#goal').offsetHeight - 10 - $('#g-hint').offsetHeight - 6;   // под полем — цель и подсказка
  }
  if (!w || !h) return;
  const side = Math.floor(clamp(Math.min(w, h), 150, 600));
  const inner = side - 16, n = geo.n;                 // .ku-board: padding 7 + border 1
  const gap = Math.round(clamp(inner * (n <= 4 ? 0.028 : 0.022), 4, 14));
  geo.cs = (inner - gap * (n + 1)) / n; geo.gap = gap; geo.side = side;
  boardEl.style.width = boardEl.style.height = side + 'px';
  boardEl.style.setProperty('--n', n);
  boardEl.style.setProperty('--cs', geo.cs + 'px');
  boardEl.style.setProperty('--gap', gap + 'px');
  boardEl.style.setProperty('--rad', Math.round(clamp(geo.cs * 0.13, 5, 12)) + 'px');
  if (land) zoneEl.style.width = side + 'px';
  $('#goal').style.width = side + 'px';
  Vis.placeAll();
}
let layoutRaf = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); });

const easeOut = p => 1 - (1 - p) * (1 - p) * (1 - p);
const Vis = {
  els: new Map(),          // id → { el, at, from }
  queue: [], cur: null, t: 0, gone: [],
  slideMs() { return settings.anim === 'off' ? 0 : settings.anim === 'fast' ? 70 : 120; },
  popMs() { return settings.anim === 'fast' ? 130 : 190; },
  clear() { this.queue = []; this.cur = null; this.gone = []; this.els.clear(); tilesEl.textContent = ''; },
  make(id, at, e, kind) {
    const el = document.createElement('div');
    el.className = `tile ${tileCls(e)} d${Math.min(7, String(V(e)).length)}${kind ? ' ' + kind : ''}`;
    const inner = el.appendChild(document.createElement('div'));
    inner.className = 'tile-in'; inner.textContent = V(e);
    if (kind) inner.addEventListener('animationend', () => el.classList.remove('new', 'merged'), { once: true });
    const [x, y] = cellXY(at); setXY(el, x, y);
    tilesEl.appendChild(el);
    this.els.set(id, { el, at, from: at });
  },
  reset(cells, ids, appear) {
    this.clear();
    cells.forEach((e, i) => { if (e) this.make(ids[i], i, e, appear && settings.anim !== 'off' ? 'new' : ''); });
  },
  placeAll() { for (const r of this.els.values()) { const [x, y] = cellXY(r.at); setXY(r.el, x, y); } },
  push(step) {
    if (!this.slideMs()) { this.begin(step); this.finish(step); return; }
    this.queue.push(step);
    if (!this.cur) this.next();
  },
  next() { this.cur = this.queue.shift() || null; this.t = 0; if (this.cur) this.begin(this.cur); },
  begin(step) {
    this.dropGone(true);                       // хвосты прошлого слияния убираем до следующего сдвига
    for (const s of step.slides) { const r = this.els.get(s.id); if (r) { r.from = r.at; r.at = s.to; } }
    hudStep(step);
  },
  frame(dt) {
    this.dropGone(false);
    const c = this.cur;
    if (!c) return;
    this.t += dt * (1 + 1.5 * this.queue.length);   // ходы в очереди — анимация ускоряется и догоняет
    const D = this.slideMs(), p = D ? Math.min(1, this.t / D) : 1, k = easeOut(p);
    for (const s of c.slides) {
      const r = this.els.get(s.id);
      if (!r) continue;
      const [x0, y0] = cellXY(r.from), [x1, y1] = cellXY(r.at);
      setXY(r.el, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    }
    if (p >= 1) { this.finish(c); this.next(); }
  },
  finish(step) {
    for (const s of step.slides) { const r = this.els.get(s.id); if (r) { r.from = r.at; const [x, y] = cellXY(r.at); setXY(r.el, x, y); } }
    // слившиеся плитки остаются под новой, пока та «пульсирует», — без дыры на месте слияния
    for (const id of step.gone) { const r = this.els.get(id); if (r) { this.els.delete(id); r.el.classList.add('gone'); this.gone.push({ el: r.el, until: now() + this.popMs() }); } }
    for (const b of step.born) this.make(b.id, b.at, b.e, settings.anim !== 'off' ? 'merged' : '');
    if (step.spawn) this.make(step.spawn.id, step.spawn.at, step.spawn.e, settings.anim !== 'off' ? 'new' : '');
    if (!this.slideMs()) this.dropGone(true);
  },
  dropGone(all) {
    if (!this.gone.length) return;
    const t = now();
    this.gone = this.gone.filter(g => { if (all || t >= g.until) { g.el.remove(); return false; } return true; });
  },
  idle() { return !this.cur && !this.queue.length; }
};

// Отложенное действие: когда анимация доиграет + пауза (итоги, «Победа!»)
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

// Ход, который ничего не сдвигает: поле «упирается» в сторону свайпа
function nudge(dir) {
  sfx.bump();
  if (settings.anim === 'off') return;
  const d = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir], a = Math.max(3, geo.cs * 0.06);
  tilesEl.style.setProperty('--nx', d[0] * a + 'px'); tilesEl.style.setProperty('--ny', d[1] * a + 'px');
  tilesEl.classList.remove('nudge'); void tilesEl.offsetWidth; tilesEl.classList.add('nudge');
}

// Победный салют из центра поля (DOM-искры, без канваса)
function burst() {
  if (settings.anim === 'off') return;
  const neon = isNeon(), COLORS = neon ? ['#00e5ff', '#ffd60a', '#ff4dd2', '#51f58b', '#c77dff', '#ff9f43'] : ['#edc22e', '#f59563', '#f65e3b', '#edcf72', '#f2b179', '#8f7a66'];
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:5';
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
