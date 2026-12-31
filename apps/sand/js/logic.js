'use strict';
/* Песок без холста: поле, осыпание, фигуры, поиск полосы от стены до стены. Одинаковое зерно и одинаковые действия — одинаковая партия.
 * Песчинка — байт: цвет (1…6) << 3 | оттенок (0…7), 0 — пусто. Фигура — четыре клетки 8×8 песчинок. */
const Sand = (() => {
  const W = 80, H = 140, C = 8, SHAPES = [[[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]], [[1, 0], [2, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1], [2, 1]], [[0, 0], [0, 1], [1, 1], [2, 1]], [[2, 0], [0, 1], [1, 1], [2, 1]]];
  const FLASH = .42, CHAIN = 3, STEP = 3000;                                               // сколько полоса вспыхивает; за сколько секунд следующая продолжает цепочку; сколько песка до нового уровня
  const turnCells = c => { const h = Math.max(...c.map(q => q[1])); return c.map(([x, y]) => [h - y, x]); }, size = c => [Math.max(...c.map(q => q[0])) + 1, Math.max(...c.map(q => q[1])) + 1];
  /** Оттенок песчинки в клетке фигуры: светлая грань сверху и слева, тёмная снизу и справа, внутри — зерно. */
  const shade = (i, j, k) => i === 0 || j === 0 ? 7 : i === C - 1 || j === C - 1 ? 0 : 2 + ((i * 7 + j * 13 + k * 5 + (i * j)) % 5 * 3) % 4;
  const level = n => 1 + Math.floor(n / STEP), colors = l => l < 3 ? 3 : l < 6 ? 4 : l < 10 ? 5 : 6, speed = l => Math.min(54, 11 + l * 3);
  /* Фигура: въезжает на поле быстрее, чем падает; коснулась опоры — ещё LOCK секунд её можно сдвинуть или повернуть, сдвиг продлевает срок, но не дольше LAST на фигуру; CLIMB — на сколько песчинок всего она может переступить через бугорки. */
  const SOFT = 78, HARD = 620, ENTER = 60, LOCK = .45, LAST = 1.6, CLIMB = 6, GUARD = .18, WALL = 255;

  function create(rnd) {
    const S = { g: new Uint8Array(W * H), r: rnd, bag: [], lastC: 0, cur: null, nxt: null, awake: false, dirty: true, tick: 0, seed: 1 + (rnd() * 1e9 | 0), cs: 1 + (rnd() * 1e9 | 0), score: 0, area: 0, level: 1, chain: 0, chainT: 0, bestChain: 0, pieces: 0, flash: null, over: false, ev: [], moved: false };
    S.nxt = make(S); next(S); return S;
  }
  /** Цвета раздаются из мешка — по два каждого, чтобы нужный не пропадал надолго. Случайность цвета своя: в гонке уровни расходятся, а формы фигур остаются общими. */
  function make(S) {
    const n = colors(S.level); if (!S.bag.length) { const l = []; for (let c = 1; c <= n; c++) l.push(c, c); for (let i = l.length - 1; i > 0; i--) { S.cs = S.cs * 48271 % 2147483647; const j = S.cs % (i + 1); [l[i], l[j]] = [l[j], l[i]]; } S.bag = l; }
    const col = S.bag.pop(); let c = SHAPES[S.r.int(7)]; for (let k = S.r.int(4); k--;) c = turnCells(c); return { c, col };
  }
  const fresh = { age: 0, lock: 0, touch: 0, up: 0 };
  function next(S) { const p = S.nxt, [w, h] = size(p.c); S.cur = { c: p.c, col: p.col, x: (W - w * C) >> 1, y: -h * C, f: 0, fast: false, ...fresh }; S.nxt = make(S); }
  /** Мешает ли что-нибудь фигуре стоять в (x, y). Выше поля — свободно. */
  function hits(S, c, x, y) {
    for (const [a, b] of c) { const x0 = x + a * C, y0 = y + b * C; if (x0 < 0 || x0 + C > W || y0 + C > H) return true; for (let j = Math.max(0, y0); j < y0 + C; j++) for (let i = j * W + x0, e = i + C; i < e; i++) if (S.g[i]) return true; }
    return false;
  }
  function moveTo(S, x) { const p = S.cur; if (!p || p.fast || S.flash) return; const d = Math.sign(x - p.x), was = p.x;
    while (p.x !== x) { if (!hits(S, p.c, p.x + d, p.y)) p.x += d; else { let k = 1; while (k < 3 && hits(S, p.c, p.x + d, p.y - k)) k++; if (k > 2 || p.up + k > CLIMB) break; p.y -= k; p.up += k; p.x += d; } }
    if (p.x !== was) { p.lock = 0; S.awake = S.awake || S.prop; }
  }
  function turn(S) {
    const p = S.cur; if (!p || p.fast || S.flash) return false; const c = turnCells(p.c), [w, h] = size(p.c), [w2, h2] = size(c), x = Math.max(0, Math.min(W - w2 * C, Math.round(p.x + (w - w2) * C / 2))), y = p.y + Math.min(0, Math.round((h - h2) * C / 2));
    for (const up of [0, 2, 4, 8]) for (let k = 0; k <= 12; k++) for (const e of [x - k, x + k]) if (!hits(S, c, e, y - up)) { p.c = c; p.x = e; p.y = y - up; p.lock = 0; S.awake = S.awake || S.prop; return true; } return false;
  }
  /** Жёсткий сброс. Только что появившуюся фигуру не трогает: второе случайное нажатие не должно ронять следующую. */
  const drop = S => { const p = S.cur; if (!p || S.flash || p.fast || p.age < GUARD) return false; return p.fast = true; };
  /** Клетки летящей фигуры на время шага песка — стенка: песок ложится на неё и огибает её, а не затекает внутрь. */
  function stamp(S, v) { const p = S.cur; if (p) for (const [a, b] of p.c) for (let j = Math.max(0, p.y + b * C), e = p.y + b * C + C; j < e; j++) S.g.fill(v, j * W + p.x + a * C, j * W + p.x + a * C + C); }
  /** Фигура легла — рассыпается. */
  function crumble(S) {
    const p = S.cur; S.cur = null; S.pieces++; S.awake = S.moved = S.dirty = true; let high = false;
    p.c.forEach(([a, b], k) => { for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const y = p.y + b * C + j; if (y < 0) { high = true; continue; } S.g[y * W + p.x + a * C + i] = p.col << 3 | shade(i, j, k); } });
    S.ev.push({ t: 'land', x: p.x, y: p.y, c: p.c, col: p.col, fast: p.fast }); S.score += 5; if (high) { S.over = true; S.ev.push({ t: 'over' }); } else next(S);
  }
  /** Один шаг песка: каждая песчинка — не больше чем на клетку вниз или наискось. Направление чередуется, чтобы горки были ровными. */
  function fall(S) {
    const g = S.g, t = ++S.tick, lr = t & 1; let any = false, s = S.seed; S.prop = false; stamp(S, WALL);
    for (let y = H - 2; y >= 0; y--) for (let n = 0, i = y * W + (lr ? 0 : W - 1), d = lr ? 1 : -1; n < W; n++, i += d) {
      const v = g[i]; if (!v || v === WALL) continue; const b = i + W; if (!g[b]) { g[b] = v; g[i] = 0; any = true; continue; }
      const x = i - y * W; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const e = s & 1 ? 1 : -1;
      if (x + e >= 0 && x + e < W && !g[b + e] && !g[i + e]) { g[b + e] = v; g[i] = 0; any = true; } else if (x - e >= 0 && x - e < W && !g[b - e] && !g[i - e]) { g[b - e] = v; g[i] = 0; any = true; } else if (g[b] === WALL || x > 0 && (g[b - 1] === WALL || g[i - 1] === WALL) || x < W - 1 && (g[b + 1] === WALL || g[i + 1] === WALL)) S.prop = true;
    }
    stamp(S, 0); S.seed = s; S.awake = any; if (any) S.moved = S.dirty = true;
  }
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H);
  /** Связная область одного цвета от левой стены до правой (касание углом считается): список песчинок или null. */
  function bridge(S) {
    const g = S.g; seen.fill(0);
    for (let y = H - 1; y >= 0; y--) {
      const s0 = y * W, col = g[s0] >> 3; if (!col || seen[s0]) continue; let n = 0, k = 0, wall = false; stack[n++] = s0; seen[s0] = 1;
      while (k < n) { const i = stack[k++], x = i % W; if (x === W - 1) wall = true; for (let dy = -W; dy <= W; dy += W) for (let dx = -1; dx <= 1; dx++) { const j = i + dy + dx; if (x + dx < 0 || x + dx >= W || j < 0 || j >= W * H || seen[j] || g[j] >> 3 !== col) continue; seen[j] = 1; stack[n++] = j; } }
      if (wall) return { col, at: stack.slice(0, n) };
    }
    return null;
  }
  function step(S, dt) {
    if (S.over) return; if (S.chainT > 0 && !S.flash && (S.chainT -= dt) <= 0) S.chain = 0;
    if (S.flash) {                                                                // пока полоса вспыхивает, всё стоит
      S.flash.t += dt; if (S.flash.t < FLASH) return; const f = S.flash; S.flash = null; for (const i of f.at) S.g[i] = 0; S.chain++; S.chainT = CHAIN; S.bestChain = Math.max(S.bestChain, S.chain); const pts = Math.round(f.at.length / 4) * S.chain;
      S.score += pts; S.area += f.at.length; const l = level(S.area), up = l > S.level; S.level = Math.max(l, S.level); S.awake = S.dirty = S.moved = true; S.ev.push({ t: 'clear', pts, n: f.at.length, chain: S.chain, at: f.at, col: f.col }); if (up) S.ev.push({ t: 'level', l }); return;
    }
    if (S.awake) fall(S);
    if (S.moved && S.tick % 10 === 0 || S.moved && !S.awake) { S.moved = S.awake; const b = bridge(S); if (b) { S.flash = { ...b, t: 0 }; S.ev.push({ t: 'flash', col: b.col, at: b.at }); return; } }
    const p = S.cur; if (!p) return; p.age += dt; const v = speed(S.level); p.f += (p.fast ? HARD : p.y < 0 ? Math.max(ENTER, v) : p.soft ? Math.max(SOFT, v) : v) * dt;
    while (p.f >= 1 && !hits(S, p.c, p.x, p.y + 1)) { p.f--; p.y++; p.lock = 0; if (S.prop) S.awake = true; }
    if (p.f < 1 && !hits(S, p.c, p.x, p.y + 1)) return; if (p.fast) return crumble(S);
    p.f = Math.min(p.f, 1); p.lock += dt; p.touch += dt; if (p.lock >= (p.soft ? LOCK / 2 : LOCK) || p.touch >= LAST) crumble(S);
  }
  /** Куда долетит фигура, если её отпустить. */
  const landing = S => { const p = S.cur; let y = p.y; while (!hits(S, p.c, p.x, y + 1)) y++; return y; };

  /* Сохранение: цвета рядами «число + буква», оттенок восстанавливается по месту. */
  const pack = S => { let o = '', n = 1; const c = i => S.g[i] >> 3; for (let i = 0; i < W * H; i += n) { n = 1; while (i + n < W * H && c(i + n) === c(i)) n++; o += (n > 1 ? n : '') + 'abcdefg'[c(i)]; } return { g: o, cur: S.cur && { c: S.cur.c, col: S.cur.col, x: S.cur.x, y: S.cur.y }, nxt: S.nxt, score: S.score, area: S.area, level: S.level, chain: S.bestChain, pieces: S.pieces }; };
  function unpack(o, rnd) {
    const S = create(rnd), bad = () => { throw new Error('Испорченный песок'); }, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b ? v : bad(), piece = p => { if (!p || !Array.isArray(p.c) || p.c.length !== 4) bad(); return { c: p.c.map(q => [int(q && q[0], 0, 3), int(q[1], 0, 3)]), col: int(p.col, 1, 6) }; };
    if (!o || typeof o.g !== 'string' || !/^(\d*[a-g])+$/.test(o.g)) bad(); let i = 0; for (const m of o.g.matchAll(/(\d*)([a-g])/g)) { const n = +(m[1] || 1), c = m[2].charCodeAt(0) - 97; if (i + n > W * H) bad(); if (c) for (let k = i; k < i + n; k++) S.g[k] = c << 3 | (k * 2654435761 >>> 7) % 8; i += n; } if (i !== W * H) bad();
    S.score = int(o.score, 0, 1e9); S.area = int(o.area, 0, 1e9); S.level = Math.max(level(S.area), 1); S.bestChain = int(o.chain, 0, 1e6); S.pieces = int(o.pieces, 0, 1e6); S.nxt = piece(o.nxt);
    if (o.cur) S.cur = { ...piece(o.cur), x: int(o.cur.x, 0, W), y: int(o.cur.y, -40, H), f: 0, fast: false, ...fresh }; else next(S); if (hits(S, S.cur.c, S.cur.x, S.cur.y)) bad(); S.awake = S.moved = true; return S;
  }
  return { W, H, C, FLASH, STEP, SHAPES, create, step, moveTo, turn, drop, landing, hits, bridge, fall, size, shade, pack, unpack, level, colors, speed, LOCK, LAST, GUARD, SOFT };
})();
