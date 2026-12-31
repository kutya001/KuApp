'use strict';
/* Доска на экране: дерево, фигуры, касание и перетаскивание, стрелки и подсветка. Правил не знает: какие ходы можно, говорит тот, кто её показывает.
 * new Board(el, { moves: i => [клетки], move: (a, b) => …, can: i => можно ли взять фигуру }) → set(b, ход) — поставить позицию с анимацией. Одна доска служит партии, урокам, задачам и разбору. */
class Board {
  constructor(el, o = {}) {
    this.o = o; this.el = el; this.flip = false; this.sel = -1; this.cur = 4; this.b = new Int8Array(128); this.pcs = new Map(); this.lock = false; el.classList.add('board');
    el.innerHTML = '<canvas class="wood" aria-hidden="true"></canvas><div class="cells" role="grid" aria-label="Шахматная доска"></div><svg class="arr" viewBox="0 0 800 800" aria-hidden="true"></svg><div class="pcs" aria-hidden="true"></div>';
    [this.cv, this.cells, this.arr, this.box] = el.children; this.sq = [];
    for (let r = 0; r < 8; r++) { const row = document.createElement('div'); row.setAttribute('role', 'row'); for (let x = 0; x < 8; x++) { const c = document.createElement('div'); c.className = 'sq'; c.setAttribute('role', 'gridcell'); c.tabIndex = -1; row.append(c); this.sq.push(c); } this.cells.append(row); }
    this.place(); this.bind(); addEventListener('ku-theme', () => this.wood()); addEventListener('ku-art', () => this.wood());
  }
  at(i) { return this.flip ? [7 - (i & 7), i >> 4] : [i & 7, 7 - (i >> 4)]; }                               // клетка → столбец и ряд на экране
  of(x, y) { return this.flip ? y * 16 + 7 - x : (7 - y) * 16 + x; }
  cell(i) { const [x, y] = this.at(i); return this.sq[y * 8 + x]; }
  /** Подписи и цвет клеток после поворота. */
  place() { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const i = this.of(x, y), c = this.sq[y * 8 + x]; c.dataset.i = i; c.dataset.r = x ? '' : (i >> 4) + 1; c.dataset.f = y < 7 ? '' : 'abcdefgh'[i & 7]; c.classList.toggle('dk', !((i >> 4) + i & 1)); } }
  turn(v) { if (this.flip === v) return; this.flip = v; this.place(); for (const [i, e] of this.pcs) this.move(e, i); this.marks(this.m || {}); this.arrows(this.a || []); this.say(); }
  move(e, i) { const [x, y] = this.at(i); e.style.transform = `translate(${x * 100}%,${y * 100}%)`; }
  /** Поставить позицию; mv = { f, t, also: [[f, t]] } — что именно пошло, чтобы фигура проехала, а не возникла. */
  set(b, mv) {
    const old = this.pcs, now = new Map(), go = mv ? [[mv.f, mv.t], ...(mv.also || [])] : [];
    for (const [f, t] of go) { const e = old.get(f); if (!e || !b[t]) continue; old.delete(f); const hit = old.get(t); if (hit) { old.delete(t); hit.classList.add('gone'); setTimeout(() => hit.remove(), 170); } if (+e.dataset.v !== b[t]) { e.dataset.v = b[t]; e.innerHTML = Pieces.svg(b[t]); } e.classList.add('go'); this.move(e, t); now.set(t, e); }
    for (let i = 0; i < 120; i++) { if (i & 0x88 || !b[i] || now.has(i)) continue; let e = old.get(i); if (e && +e.dataset.v === b[i]) old.delete(i); else { e = null; for (const [j, q] of old) if (!mv && +q.dataset.v === b[i] && b[j] !== b[i]) { e = q; old.delete(j); break; } if (!e) { e = document.createElement('div'); e.className = 'fig'; e.dataset.v = b[i]; e.innerHTML = Pieces.svg(b[i]); this.box.append(e); } this.move(e, i); } now.set(i, e); }
    for (const e of old.values()) e.remove(); this.pcs = now; this.b = Int8Array.from(b); this.pick(-1); this.say();
  }
  say() { for (const c of this.sq) { const i = +c.dataset.i, v = this.b[i]; c.setAttribute('aria-label', 'abcdefgh'[i & 7] + ((i >> 4) + 1) + (v ? ', ' + Pieces.name(v) : '')); } }
  /** Подсветка: last — последний ход, chk — король под шахом, good, bad, key — клетки урока. */
  marks(m) { this.m = m; for (const c of this.sq) c.classList.remove('last', 'chk', 'good', 'bad', 'key'); for (const k of ['last', 'good', 'bad', 'key']) for (const i of m[k] || []) this.cell(i).classList.add(k); if (m.chk >= 0) this.cell(m.chk).classList.add('chk'); }
  /** Стрелки: [[откуда, куда, вид]], вид — good, bad, hint. */
  arrows(l) { this.a = l; this.arr.innerHTML = l.map(([f, t, k]) => { const [a, b] = this.at(f), [c, d] = this.at(t), x = a * 100 + 50, y = b * 100 + 50, u = c * 100 + 50, v = d * 100 + 50, n = Math.hypot(u - x, v - y) || 1, p = (u - x) / n, q = (v - y) / n, e = u - p * 44, g = v - q * 44; return `<path class="${k || 'hint'}" d="M${x + p * 30 - q * 9} ${y + q * 30 + p * 9}L${e - q * 9} ${g + p * 9}L${e - q * 25} ${g + p * 25}L${u - p * 8} ${v - q * 8}L${e + q * 25} ${g - p * 25}L${e + q * 9} ${g - p * 9}L${x + p * 30 + q * 9} ${y + q * 30 - p * 9}Z"/>`; }).join(''); }
  pick(i) { this.sel = i; const l = i < 0 ? [] : this.o.moves ? this.o.moves(i) : []; for (const c of this.sq) { const j = +c.dataset.i, on = l.includes(j); c.classList.toggle('sel', j === i); c.classList.toggle('dot', on && !this.b[j]); c.classList.toggle('hit', on && !!this.b[j]); } this.goes = l; }
  /** Нажали клетку: выбрать, пойти или снять выбор. */
  tap(i) { if (this.lock) return; if (this.sel >= 0 && i !== this.sel && this.goes.includes(i)) { const f = this.sel; this.pick(-1); return this.o.move(f, i, false); } if (this.b[i] && this.o.can && this.o.can(i)) return this.pick(i === this.sel ? -1 : i); const s = this.sel; this.pick(-1); if (this.o.miss) this.o.miss(i, s); }
  bind() {
    const at = e => { const r = this.el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 8, y = (e.clientY - r.top) / r.height * 8; return x < 0 || y < 0 || x >= 8 || y >= 8 ? -1 : this.of(x | 0, y | 0); }; let D = null;
    const drop = () => { if (!D) return; if (D.e) { D.e.classList.remove('drag'); D.e.style.left = D.e.style.top = ''; } this.over(-1); D = null; };
    this.el.addEventListener('pointerdown', e => { if (e.button || D) return; const i = at(e); if (i < 0) return; if (e.target.closest('.arr')) e.preventDefault(); const mine = !this.lock && this.b[i] && this.o.can && this.o.can(i), was = this.sel; if (mine && was !== i && !(was >= 0 && this.goes.includes(i))) this.pick(i); D = { id: e.pointerId, i, was, e: mine ? this.pcs.get(i) : null, x: e.clientX, y: e.clientY, go: false }; try { this.el.setPointerCapture(e.pointerId); } catch (x) {} });
    this.el.addEventListener('pointermove', e => { if (!D || D.id !== e.pointerId || !D.e) return; const dx = e.clientX - D.x, dy = e.clientY - D.y; if (!D.go) { if (Math.hypot(dx, dy) < 6) return; D.go = true; if (this.sel !== D.i) this.pick(D.i); D.e.classList.remove('go'); D.e.classList.add('drag'); } D.e.style.left = dx + 'px'; D.e.style.top = dy - (e.pointerType === 'touch' ? this.el.clientWidth / 14 : 0) + 'px'; this.over(at(e)); });
    this.el.addEventListener('pointerup', e => { if (!D || D.id !== e.pointerId) return; const d = D, i = at(e); drop(); if (d.go) { if (i >= 0 && i !== d.i && this.goes.includes(i)) { this.pick(-1); this.o.move(d.i, i, true); } else if (i >= 0 && i !== d.i && this.o.miss) this.o.miss(i, d.i); return; } if (i !== d.i) return; if (d.e && d.was !== i && this.sel === i) return; this.tap(i); });
    this.el.addEventListener('pointercancel', drop); this.el.addEventListener('contextmenu', e => e.preventDefault());
    this.cells.addEventListener('keydown', e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = this.sq.indexOf(e.target); if (n < 0) return; if (k) { const x = Math.max(0, Math.min(7, n % 8 + k[0])), y = Math.max(0, Math.min(7, (n >> 3) + k[1])); this.focus(+this.sq[y * 8 + x].dataset.i); e.preventDefault(); e.stopPropagation(); } else if (e.key === 'Enter' || e.key === ' ') { this.tap(+e.target.dataset.i); e.preventDefault(); e.stopPropagation(); } });
    this.focusable(4);
  }
  focusable(i) { this.sq.forEach(c => { c.tabIndex = +c.dataset.i === i ? 0 : -1; }); } focus(i) { this.focusable(i); this.cell(i).focus({ preventScroll: true }); }
  over(i) { if (this.ov) this.ov.classList.remove('over'); this.ov = i >= 0 && this.goes && this.goes.includes(i) ? this.cell(i) : null; if (this.ov) this.ov.classList.add('over'); }
  /** Дерево: у каждой клетки свой кусок доски с волокнами. В неоновом виде — ровные клетки. */
  wood() {
    const n = this.el.clientWidth, k = Math.min(3, devicePixelRatio || 1), c = this.cv, W = Math.round(n * k); if (!W) return; if (c.width !== W) c.width = c.height = W; const g = c.getContext('2d'), s = W / 8, css = getComputedStyle(this.el), col = v => css.getPropertyValue(v).trim(), neon = document.documentElement.dataset.art === 'neon'; let q = 7; const r = () => (q = q * 16807 % 2147483647) / 2147483647;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const dk = x + y & 1, X = Math.round(x * s), Y = Math.round(y * s), S = Math.ceil(s); g.save(); g.beginPath(); g.rect(X, Y, S, S); g.clip(); g.fillStyle = col(dk ? '--sq-d' : '--sq-l'); g.fillRect(X, Y, S, S);
      if (!neon) { const sh = r(); g.fillStyle = sh > .5 ? `rgba(255,240,210,${(sh - .5) * .16})` : `rgba(60,25,0,${(.5 - sh) * .16})`; g.fillRect(X, Y, S, S); const b = r() * 6, amp = s * (.02 + r() * .05), o = r() * S; for (let i = 0; i < 9; i++) { const h = Y - s * .1 + (i + r() * .7) * s / 7.5; g.beginPath(); g.moveTo(X, h); for (let t = 0; t <= 6; t++) { const u = t / 6 * S; g.lineTo(X + u, h + Math.sin((u + o) / S * 3.200 + b + i * .22) * amp); } g.strokeStyle = dk ? `rgba(48,20,4,${.05 + r() * .13})` : `rgba(140,84,30,${.05 + r() * .12})`; g.lineWidth = s * (.008 + r() * .022); g.stroke(); } }
      else { g.strokeStyle = 'rgba(120,150,255,.10)'; g.lineWidth = k; g.strokeRect(X + .5, Y + .5, S, S); } g.restore();
    }
  }
}
