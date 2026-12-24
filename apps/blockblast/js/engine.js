'use strict';
const $ = id => document.getElementById(id);

/* ═══ Логика (без DOM) — проверяется в tests/games.test.mjs ═══ */
const N = 8;
const SHAPES = (() => {
  const src = ['#', '##', '#/#', '###', '#/#/#', '####', '#/#/#/#', '#####', '#/#/#/#/#', '##/##', '###/###', '##/##/##', '###/###/###',
    '##/#.', '##/.#', '#./##', '.#/##', '###/#../#..', '###/..#/..#', '#../#../###', '..#/..#/###',
    '##/#./#.', '##/.#/.#', '#./#./##', '.#/.#/##', '###/#..', '###/..#', '#../###', '..#/###',
    '###/.#.', '.#./###', '#./##/#.', '.#/##/.#', '##./.##', '.##/##.', '#./##/.#', '.#/##/#.', '#./.#', '.#/#.'];
  // вес: как часто выпадает (большие и неудобные — реже)
  const w = [2, 3, 3, 5, 5, 6, 6, 4, 4, 7, 5, 5, 3, 4, 4, 4, 4, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 1, 1];
  return src.map((s, i) => {
    const rows = s.split('/'), m = [];
    rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') m.push([x, y]); }));
    return { m, w: rows[0].length, h: rows.length, k: w[i] };
  });
})();
const W_SUM = SHAPES.reduce((a, s) => a + s.k, 0);

/* Генератор случайных чисел с сохраняемым состоянием */
function rng(o) { let t = (o.r = (o.r + 0x6D2B79F5) | 0); t = Math.imul(t ^ t >>> 15, 1 | t); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0; }

function fits(b, s, x, y) {
  if (x < 0 || y < 0 || x + s.w > N || y + s.h > N) return false;
  for (const [dx, dy] of s.m) if (b[(y + dy) * N + x + dx]) return false;
  return true;
}
function anyFit(b, s) { for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (fits(b, s, x, y)) return true; return false; }
/** Полные линии: { rows, cols } */
function fullLines(b) {
  const rows = [], cols = [];
  for (let i = 0; i < N; i++) {
    let r = true, c = true;
    for (let j = 0; j < N; j++) { if (!b[i * N + j]) r = false; if (!b[j * N + i]) c = false; }
    if (r) rows.push(i); if (c) cols.push(i);
  }
  return { rows, cols };
}
function lineCells(l) {
  const s = new Set();
  for (const r of l.rows) for (let j = 0; j < N; j++) s.add(r * N + j);
  for (const c of l.cols) for (let j = 0; j < N; j++) s.add(j * N + c);
  return [...s];
}
function putRaw(b, s, x, y) {
  const n = b.slice(); for (const [dx, dy] of s.m) n[(y + dy) * N + x + dx] = 1;
  const l = fullLines(n); if (l.rows.length || l.cols.length) for (const i of lineCells(l)) n[i] = 0;
  return n;
}
/** Можно ли поставить все фигуры в каком-нибудь порядке (budget — предел перебора). */
function canPlaceAll(b, list, budget) {
  if (!list.length) return true;
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const s = SHAPES[list[i]]; if (seen.has(list[i])) continue; seen.add(list[i]);
    const rest = list.filter((_, j) => j !== i);
    for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) {
      if (!fits(b, s, x, y)) continue;
      if (--budget.n < 0) return false;
      if (canPlaceAll(putRaw(b, s, x, y), rest, budget)) return true;
    }
  }
  return false;
}
function randShape(st) { let v = rng(st) * W_SUM; for (let i = 0; i < SHAPES.length; i++) if ((v -= SHAPES[i].k) < 0) return i; return 0; }
/** Фигура, которой сейчас можно закрыть линию (или −1). */
function helper(st) {
  const from = Math.floor(rng(st) * SHAPES.length);
  for (let k = 0; k < SHAPES.length; k++) {
    const i = (from + k) % SHAPES.length, s = SHAPES[i];
    if (s.m.length < 3) continue;
    for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (fits(st.b, s, x, y)) {
      const n = st.b.slice(); for (const [dx, dy] of s.m) n[(y + dy) * N + x + dx] = 1;
      const l = fullLines(n); if (l.rows.length || l.cols.length) return i;
    }
  }
  return -1;
}
/** Раздать три фигуры: такие, что все три можно поставить. */
function deal(st) {
  let pick = null;
  for (let t = 0; t < 40 && !pick; t++) {
    const c = [randShape(st), randShape(st), randShape(st)];
    if (rng(st) < 0.4) { const h = helper(st); if (h >= 0) c[Math.floor(rng(st) * 3)] = h; }
    if (canPlaceAll(st.b, c, { n: 1500 })) pick = c;
  }
  if (!pick) {                                                  // поле почти забито: берём то, что помещается
    const ok = SHAPES.map((_, i) => i).filter(i => anyFit(st.b, SHAPES[i]));
    pick = [0, 1, 2].map(() => ok.length ? ok[Math.floor(rng(st) * ok.length)] : randShape(st));
  }
  st.p = pick.map(i => {
    const s = SHAPES[i], g = s.m.map(() => 0);
    if (st.need) {                                              // самоцветы: не больше, чем ещё нужно собрать
      const lack = st.need.map((n, k) => n - st.got[k] - st.g.filter(v => v === k + 1).length);
      const kinds = [0, 1, 2].filter(k => lack[k] > 0);
      if (kinds.length && rng(st) < 0.75) {
        const k = kinds[Math.floor(rng(st) * kinds.length)];
        for (let q = Math.min(lack[k], s.m.length > 3 ? 2 : 1); q > 0; q--) g[Math.floor(rng(st) * g.length)] = k + 1;
      }
    }
    return { s: i, c: 1 + Math.floor(rng(st) * 7), g };
  });
}

const LEVELS_N = 40;
const PATTERNS = [
  ['##....##', '#......#', '........', '........', '........', '........', '#......#', '##....##'],
  ['........', '...##...', '...##...', '.######.', '.######.', '...##...', '...##...', '........'],
  ['...##...', '..#..#..', '.#....#.', '#......#', '#......#', '.#....#.', '..#..#..', '...##...'],
  ['#.......', '##......', '###.....', '........', '........', '.....###', '......##', '.......#'],
  ['.##..##.', '#..##..#', '#......#', '#......#', '.#....#.', '..#..#..', '...##...', '........'],
  ['........', '.##..##.', '.##..##.', '........', '#......#', '.#....#.', '..####..', '........'],
  ['#..##..#', '........', '..#..#..', '#......#', '#......#', '..#..#..', '........', '#..##..#'],
  ['.######.', '#......#', '#......#', '#......#', '#......#', '#......#', '#......#', '.######.'],
  ['#......#', '.#....#.', '..#..#..', '...##...', '...##...', '..#..#..', '.#....#.', '#......#'],
  ['##..##..', '##..##..', '..##..##', '..##..##', '##..##..', '##..##..', '..##..##', '..##..##'],
];
/** Условия уровня: расстановка и цель. key — номер 0…39 или строка даты для игры дня. */
function levelSpec(key) {
  const daily = typeof key === 'string', h = hash('bb1-' + key) >>> 0;
  const i = daily ? 12 + h % 20 : key;
  const pat = PATTERNS[daily ? (h >>> 8) % PATTERNS.length : i % 10];
  const gems = daily ? true : i % 2 === 1;
  const spec = { pat, seed: h | 0, score: 0, need: null };
  if (gems) {
    const total = 5 + Math.floor(i * 0.55), kinds = i < 8 ? 1 : i < 22 ? 2 : 3;
    spec.need = [0, 0, 0];
    for (let k = 0; k < total; k++) spec.need[k % kinds]++;
  } else spec.score = 200 + i * 60;
  return spec;
}
/** Новая партия. mode: classic | adv | daily */
function newGame(mode, key, seed) {
  const st = { mode, key, r: seed | 0, b: Array(N * N).fill(0), g: Array(N * N).fill(0), p: [], score: 0, combo: 0, miss: 0, maxCombo: 0, lines: 0, moves: 0, target: 0, need: null, got: [0, 0, 0] };
  if (mode !== 'classic') {
    const L = levelSpec(key), o = { r: L.seed };
    st.target = L.score; st.need = L.need;
    const cells = [];
    L.pat.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') { cells.push(y * N + x); st.b[y * N + x] = 1 + ((x + y) >> 1) % 7; } }));
    if (L.need) L.need.forEach((n, k) => {
      for (let q = Math.floor(n / 2); q > 0 && cells.length; q--) st.g[cells.splice(Math.floor(rng(o) * cells.length), 1)[0]] = k + 1;
    });
  }
  deal(st);
  return st;
}
const goalDone = st => st.mode === 'classic' ? false : st.need ? st.need.every((n, i) => st.got[i] >= n) : st.score >= st.target;
const LINE_PTS = n => 10 * n * (n + 1) / 2;
const isStuck = st => !st.p.some(p => p && anyFit(st.b, SHAPES[p.s]));
/** Поставить фигуру i в клетку (x, y). null — нельзя; иначе что произошло (для анимации). */
function play(st, i, x, y) {
  const p = st.p[i]; if (!p) return null;
  const s = SHAPES[p.s]; if (!fits(st.b, s, x, y)) return null;
  s.m.forEach(([dx, dy], k) => { const c = (y + dy) * N + x + dx; st.b[c] = p.c; st.g[c] = p.g[k]; });
  st.p[i] = null; st.moves++; st.score += s.m.length;
  const l = fullLines(st.b), n = l.rows.length + l.cols.length, out = { n, cells: [], gems: [], gain: s.m.length, clean: false, combo: 0, color: p.c };
  if (n) {
    st.combo++; st.miss = 0; st.lines += n; st.maxCombo = Math.max(st.maxCombo, st.combo);
    for (const c of lineCells(l)) {
      out.cells.push({ c, col: st.b[c], g: st.g[c] });
      if (st.g[c]) { st.got[st.g[c] - 1]++; out.gems.push(c); }
      st.b[c] = 0; st.g[c] = 0;
    }
    let add = LINE_PTS(n) * st.combo;
    if (st.b.every(v => !v)) { add += 300; out.clean = true; }
    st.score += add; out.gain += add; out.combo = st.combo;
  } else if (st.combo && ++st.miss > 2) { st.combo = 0; st.miss = 0; }
  out.win = goalDone(st);
  if (!out.win && st.p.every(q => !q)) { deal(st); out.dealt = true; }
  out.over = !out.win && isStuck(st);
  return out;
}
/* ═══ Конец логики ═══ */
