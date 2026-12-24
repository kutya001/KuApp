'use strict';
/* ═══ Логика (без DOM) ═══ */
function parseMap(rows) {
  const H = rows.length, W = Math.max(...rows.map(r => r.length));
  const T = new Uint8Array(W * H), apples = [], b = [], seg = [];
  let portal = null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = rows[y][x] || '.', i = y * W + x;
    if (c === '#') T[i] = WALL;
    else if (c === '^') T[i] = SPIKE;
    else if (c === '*') T[i] = SAW;
    else if (c === 'O') { T[i] = PORTAL; portal = { x, y }; }
    else if (c === 'A') apples.push({ x, y });
    else if (c === 'B') b.push({ id: b.length, x, y });
    else if (c === 'H') seg[0] = { x, y };
    else if (c >= '1' && c <= '9') seg[+c] = { x, y };
  }
  const s = seg.filter(Boolean);
  let dir = 'R';
  if (s.length > 1) { const dx = s[0].x - s[1].x, dy = s[0].y - s[1].y; dir = dx > 0 ? 'R' : dx < 0 ? 'L' : dy > 0 ? 'D' : 'U'; }
  return { W, H, T, apples, portal, start: { s, b, e: apples.map(() => false), dir } };
}
const parseLevel = i => parseMap(LEVELS[i].m);
const tileAt = (lv, x, y) => (x < 0 || y < 0 || x >= lv.W || y >= lv.H) ? -1 : lv.T[y * lv.W + x];
function snakeAt(s, x, y) { for (let i = 0; i < s.length; i++) if (s[i].x === x && s[i].y === y) return i; return -1; }
function stoneAt(b, x, y) { for (let i = 0; i < b.length; i++) if (b[i].x === x && b[i].y === y) return i; return -1; }
function appleAt(lv, e, x, y) { const a = lv.apples; for (let i = 0; i < a.length; i++) if (!e[i] && a[i].x === x && a[i].y === y) return i; return -1; }
const allEaten = e => e.every(Boolean);
function cloneSt(st) { return { s: st.s.map(g => ({ x: g.x, y: g.y })), b: st.b.map(o => ({ id: o.id, x: o.x, y: o.y })), e: st.e.slice(), dir: st.dir }; }
function snap(st, kind) { const f = cloneSt(st); f.kind = kind; f.hide = 0; return f; }
function sameSt(a, b) {
  if (a.s.length !== b.s.length || a.b.length !== b.b.length) return false;
  for (let i = 0; i < a.s.length; i++) if (a.s[i].x !== b.s[i].x || a.s[i].y !== b.s[i].y) return false;
  for (const o of a.b) { const q = b.b.find(z => z.id === o.id); if (!q || q.x !== o.x || q.y !== o.y) return false; }
  return true;
}

let blockWhy = '';
/* Один ход змеи: толчок камней, рост, гравитация. null — ход невозможен (причина в blockWhy).
 * frames (необязательно) — кадры для анимации: после хода и после каждого шага падения. */
function step(lv, st, d, frames) {
  const [dx, dy] = DIRS[d], s = st.s, hx = s[0].x + dx, hy = s[0].y + dy, t = tileAt(lv, hx, hy);
  if (t === -1 || t === WALL) { blockWhy = 'wall'; return null; }
  if (snakeAt(s, hx, hy) >= 0) { blockWhy = 'body'; return null; }
  const b = st.b.map(o => ({ id: o.id, x: o.x, y: o.y }));
  let pushed = false;
  if (stoneAt(b, hx, hy) >= 0) {
    const chain = []; let cx = hx, cy = hy, k;
    while ((k = stoneAt(b, cx, cy)) >= 0) { chain.push(k); cx += dx; cy += dy; }
    const ct = tileAt(lv, cx, cy);
    if (ct === -1 || ct === WALL || ct === SAW || appleAt(lv, st.e, cx, cy) >= 0 || snakeAt(s, cx, cy) >= 0) { blockWhy = 'stone'; return null; }
    for (const i of chain) { b[i].x += dx; b[i].y += dy; }
    pushed = true;
  }
  const ai = appleAt(lv, st.e, hx, hy);
  const e = st.e.map((v, i) => v || i === ai);
  const ns = [{ x: hx, y: hy }];
  for (let i = 0, n = ai >= 0 ? s.length : s.length - 1; i < n; i++) ns.push({ x: s[i].x, y: s[i].y });
  const r = { s: ns, b, e, dir: d, ate: ai >= 0, pushed, dead: '', deadAt: null, win: false };
  if (frames) frames.push(snap(r, 'move'));
  if (t === SPIKE || t === SAW) { r.dead = t === SAW ? 'saw' : 'spike'; r.deadAt = { x: hx, y: hy }; return r; }
  if (t === PORTAL && allEaten(e)) { r.win = true; return r; }
  gravity(lv, r, frames);
  if (!r.dead && !r.win && !r.ate && sameSt(st, r)) { blockWhy = 'high'; return null; }
  return r;
}
function gravity(lv, r, frames) {
  const W = lv.W, H = lv.H;
  for (let guard = 0; guard < 80; guard++) {
    let moved = false;
    r.b.sort((a, c) => c.y - a.y);                              // камни — снизу вверх
    for (const o of r.b) {
      const ny = o.y + 1;
      if (ny < H) {
        const t = lv.T[ny * W + o.x];
        if (t === WALL || t === SAW || stoneAt(r.b, o.x, ny) >= 0 || snakeAt(r.s, o.x, ny) >= 0 || appleAt(lv, r.e, o.x, ny) >= 0) continue;
      }
      o.y = ny; moved = true;                                   // шипы камню не помеха, за край — улетает
    }
    let sup = false;                                            // опора змеи: земля, камень или яблоко под любым сегментом
    for (const g of r.s) {
      const y1 = g.y + 1;
      if (y1 >= H || snakeAt(r.s, g.x, y1) >= 0) continue;
      if (lv.T[y1 * W + g.x] === WALL || stoneAt(r.b, g.x, y1) >= 0 || appleAt(lv, r.e, g.x, y1) >= 0) { sup = true; break; }
    }
    if (!sup) {
      for (const g of r.s) g.y++;
      moved = true;
      for (const g of r.s) {
        if (g.y >= H) continue;
        const t = lv.T[g.y * W + g.x];
        if (t === SPIKE || t === SAW) { r.dead = t === SAW ? 'saw' : 'spike'; r.deadAt = { x: g.x, y: g.y }; break; }
      }
      if (!r.dead && r.s.some(g => g.y >= H)) r.dead = 'fall';
      const h = r.s[0];
      if (!r.dead && lv.T[h.y * W + h.x] === PORTAL && allEaten(r.e)) r.win = true;
    }
    if (!moved) break;
    if (frames) frames.push(snap(r, 'fall'));
    r.b = r.b.filter(o => o.y < H);
    if (r.dead || r.win) break;
  }
}

/* Поиск кратчайшего решения (обход в ширину) кусками по ~10 мс — не подвешивает страницу */
function stKey(st) {
  let k = '';
  for (const g of st.s) k += String.fromCharCode(65 + g.x, 65 + g.y);
  k += '|' + st.b.map(o => String.fromCharCode(65 + o.x, 65 + o.y)).sort().join('') + '|';
  for (const v of st.e) k += v ? 1 : 0;
  return k;
}
function solve(lv, st0, cb, limit = 150000) {
  let stop = false;
  const k0 = stKey(st0), seen = new Map([[k0, null]]), q = [st0], qk = [k0];
  let qi = 0;
  function finish(k, d) {
    const moves = [d]; let kk = k, p;
    while ((p = seen.get(kk))) { moves.push(p.d); kk = p.k; }
    cb(moves.reverse());
  }
  function chunk() {
    if (stop) return;
    const t0 = performance.now();
    while (qi < q.length) {
      const st = q[qi], k = qk[qi]; q[qi] = null; qi++;
      for (const d of ORDER) {
        const r = step(lv, st, d, null);
        if (!r || r.dead) continue;
        if (r.win) { finish(k, d); return; }
        const nk = stKey(r);
        if (seen.has(nk)) continue;
        seen.set(nk, { k, d }); q.push(r); qk.push(nk);
      }
      if (seen.size > limit) { cb(null, 'limit'); return; }
      if (performance.now() - t0 > 10) { setTimeout(chunk, 0); return; }
    }
    cb(null, 'none');
  }
  setTimeout(chunk, 0);
  return { cancel() { stop = true; } };
}
