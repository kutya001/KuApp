'use strict';
/* «Паук»: правила без экрана — одни и те же в браузере и в Node (tests/spider.test.mjs).
 * Карта — номер 0…103: старшинство = номер % 13 (0 — туз, 12 — король), масть зависит от сложности.
 * Партия S: { n: мастей, deck: порядок колоды, cols: 10 столбцов, down: сколько карт в столбце закрыто, left: раздач осталось,
 *   done: собранные ряды, hist: ходы для отмены, steps: ходы вместе с отменами }.
 * Ход: { f: откуда, i: с какой карты, t: куда } или { deal: true }. */
const Spider = (() => {
  const COLS = 10, FIRST = 54, SETS = { 1: [0], 2: [0, 3], 4: [0, 1, 2, 3] };      // масти: 0 — пики, 1 — трефы, 2 — бубны, 3 — черви
  const rank = c => c % 13, suit = (S, c) => SETS[S.n][(c / 13 | 0) % S.n], last = a => a[a.length - 1];

  function shuffle(rnd = Math.random) {
    const a = Array.from({ length: 104 }, (_, i) => i);
    for (let i = 103; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function start(n, deck) {
    const S = { n, deck: deck.slice(), cols: Array.from({ length: COLS }, () => []), down: Array(COLS).fill(0), left: 5, done: [], hist: [], steps: 0 };
    for (let i = 0; i < FIRST; i++) S.cols[i % COLS].push(deck[i]);
    S.down = S.cols.map(c => c.length - 1);
    return S;
  }
  const score = S => Math.max(0, 500 - S.steps + 100 * S.done.length), won = S => S.done.length === 8;

  /** С какой карты начинается цепочка одной масти в конце столбца. */
  function head(S, f) {
    const a = S.cols[f]; let i = a.length - 1;
    while (i > S.down[f] && rank(a[i - 1]) === rank(a[i]) + 1 && suit(S, a[i - 1]) === suit(S, a[i])) i--;
    return i;
  }
  const movable = (S, f, i) => i >= 0 && i < S.cols[f].length && i >= head(S, f);
  const fits = (S, c, t) => !S.cols[t].length || rank(last(S.cols[t])) === rank(c) + 1;
  const col = v => Number.isInteger(v) && v >= 0 && v < COLS;
  const can = (S, m) => !!m && col(m.f) && col(m.t) && m.f !== m.t && Number.isInteger(m.i) && movable(S, m.f, m.i) && fits(S, S.cols[m.f][m.i], m.t);
  const empties = S => S.cols.reduce((k, c) => k + !c.length, 0);
  /** Раздавать нельзя при пустом столбце. Исключение — карт на столе меньше десяти: заполнить все столбцы нечем. */
  const canDeal = S => S.left > 0 && (!empties(S) || S.cols.reduce((k, c) => k + c.length, 0) < COLS);

  /** Верхняя карта столбца открывается, если осталась закрытой. */
  function flip(S, f) { if (S.cols[f].length && S.down[f] === S.cols[f].length) { S.down[f]--; return true; } return false; }
  /** Полный ряд К…Т одной масти уходит со стола. */
  function collect(S, f) {
    const a = S.cols[f]; if (a.length - head(S, f) < 13) return null;
    const cards = a.splice(a.length - 13); S.done.push(cards);
    return { f, cards, flip: flip(S, f) };
  }
  /** Сделать ход. Ответ — что случилось: { m, k: сколько карт перенесено, flip, got: собранные ряды, mid: стол до их ухода }.
   * Недопустимый ход — null, партия не меняется. */
  function apply(S, m) {
    const r = { m: null, k: 0, flip: false, got: [] }; let mid = null;
    if (m && m.deal) {
      if (!canDeal(S)) return null;
      const from = FIRST + (5 - S.left) * COLS; for (let c = 0; c < COLS; c++) S.cols[c].push(S.deck[from + c]);
      S.left--; r.m = { deal: true };
    } else {
      if (!can(S, m)) return null;
      const part = S.cols[m.f].splice(m.i); S.cols[m.t].push(...part);
      r.m = { f: m.f, i: m.i, t: m.t }; r.k = part.length; r.flip = flip(S, m.f);
    }
    for (const f of r.m.deal ? S.cols.keys() : [m.t]) {
      if (S.cols[f].length - head(S, f) < 13) continue;
      mid = mid || { cols: S.cols.map(c => c.slice()), down: S.down.slice(), done: S.done.slice(), left: S.left };
      const cards = S.cols[f].splice(-13); S.done.push(cards); r.got.push({ f, cards, flip: flip(S, f) });
    }
    S.hist.push(r); S.steps++;
    return { ...r, mid };
  }
  /** Отменить последний ход: стол становится прежним, а отмена считается ходом (минус одно очко). */
  function undo(S) {
    const r = S.hist.pop(); if (!r) return null;
    for (const g of r.got.slice().reverse()) { if (g.flip) S.down[g.f]++; S.cols[g.f].push(...g.cards); S.done.pop(); }
    if (r.m.deal) { for (const c of S.cols) c.pop(); S.left++; }
    else { if (r.flip) S.down[r.m.f]++; S.cols[r.m.f].push(...S.cols[r.m.t].splice(-r.k)); }
    S.steps++;
    return r;
  }

  /** Все переносы. free — только осмысленные: в один пустой столбец из нескольких и не столбец целиком в пустой. */
  function moves(S, free) {
    const out = [], hole = S.cols.findIndex(c => !c.length);
    for (let f = 0; f < COLS; f++) for (let i = head(S, f); i < S.cols[f].length; i++) for (let t = 0; t < COLS; t++) {
      if (t === f || i < 0 || !fits(S, S.cols[f][i], t)) continue;
      if (free && !S.cols[t].length && (t !== hole || i === 0)) continue;
      out.push({ f, i, t });
    }
    return out;
  }
  /** Что даёт перенос: собирает ряд, ложится на свою масть (и какой длины), рвёт свою цепочку, вскрывает карту, освобождает столбец. */
  function gain(S, m) {
    const a = S.cols[m.f], b = S.cols[m.t], c = a[m.i], same = !!b.length && suit(S, last(b)) === suit(S, c), len = a.length - m.i + (same ? b.length - head(S, m.t) : 0);
    return { row: len === 13, same, len, hole: !b.length, cut: m.i > head(S, m.f), open: m.i > 0 && m.i === S.down[m.f], free: m.i === 0 && !!b.length, old: a.length - head(S, m.f) };
  }
  /** Лучший ход цепочки, в которой лежит нажатая карта: если нужно, вместе с ней идёт и начало цепочки. Нет хода — null. */
  function best(S, f, i) {
    if (!movable(S, f, i)) return null;
    let top = null, val = -Infinity;
    for (const m of moves(S, true)) {
      if (m.f !== f || m.i > i) continue;
      const g = gain(S, m), v = g.row * 1e5 + (g.same ? 1000 + g.len * 10 : g.hole ? 0 : 500) - g.cut * 700 + g.open * 60 + g.free * 80 - (i - m.i) - S.down[m.t];
      if (v > val) { val = v; top = m; }
    }
    return top;
  }

  /** Насколько хорош стол: ряды, затем вскрытые карты, затем длинные цепочки одной масти и пустые столбцы. */
  function worth(S) {
    let v = S.done.length * 1e6;
    for (let f = 0; f < COLS; f++) {
      const a = S.cols[f]; if (!a.length) { v += 30; continue; }
      v -= S.down[f] * 5000; let len = 1;
      for (let i = a.length - 1; i >= S.down[f]; i--) {
        if (i > S.down[f] && rank(a[i - 1]) === rank(a[i]) + 1 && suit(S, a[i - 1]) === suit(S, a[i])) len++; else { v += len * len; len = 1; }
      }
    }
    return v;
  }
  /** Подсказка: { m, plan } — ход и продолжение, без которого он не имеет смысла; { deal: true } — пора раздавать; null — ходов не видно.
   * fill — полезных ходов нет, а раздать мешает пустой столбец: m занимает его.
   * Сначала ходы, полезные сами по себе (ряд, своя масть, вскрытие), потом связки до трёх ходов. */
  function hint(S) {
    const was = worth(S), steps = S.steps; let top = null, val = 0;
    const step = (m, fn) => { apply(S, m); const r = fn(); undo(S); S.steps = steps; return r; };
    for (const m of moves(S, true)) {
      if (step(m, () => worth(S)) <= was) continue;
      const g = gain(S, m), v = g.row * 1000 + (g.same && !g.cut ? 400 : g.same ? 50 : 0) + g.open * 200 + g.free * 100 + g.len - S.down[m.f] * 5;
      if (!top || v > val) { top = m; val = v; }
    }
    if (top) return { m: top, plan: [] };
    let budget = 6000, found = null;
    const look = (depth, path) => {
      for (const m of moves(S, true)) {
        if (budget-- < 0) return;
        const prev = path[path.length - 1]; if (prev && prev.t === m.f && prev.f === m.t) continue;
        step(m, () => { const w = worth(S); if (w > was && (!found || w > val)) { val = w; found = [...path, m]; } if (depth > 1) look(depth - 1, [...path, m]); });
      }
    };
    for (const d of [2, 3]) { look(d, []); if (found) return { m: found[0], plan: found.slice(1) }; }
    if (canDeal(S)) return { deal: true };
    if (!S.left) return null;
    const plan = [];                                                          // чтобы раздать, надо занять пустые столбцы: весь путь сразу, иначе следующая подсказка вернула бы карту назад
    while (empties(S)) { const m = moves(S, true).filter(q => !S.cols[q.t].length).sort((x, y) => gain(S, x).cut - gain(S, y).cut)[0]; if (!m) break; apply(S, m); plan.push(m); }
    for (let i = 0; i < plan.length; i++) undo(S);
    S.steps = steps;
    return plan.length ? { m: plan[0], plan: [...plan.slice(1), { deal: true }], fill: true } : null;
  }

  /** Сохранение — колода и ходы: партия восстанавливается повтором, поэтому испорченная запись не откроется. */
  const save = S => ({ v: 1, n: S.n, deck: S.deck, log: S.hist.map(r => r.m.deal ? 0 : [r.m.f, r.m.i, r.m.t]), steps: S.steps });
  function restore(o) {
    try {
      if (!o || o.v !== 1 || !SETS[o.n] || !Array.isArray(o.deck) || o.deck.length !== 104 || new Set(o.deck).size !== 104 || !o.deck.every(c => Number.isInteger(c) && c >= 0 && c < 104) || !Array.isArray(o.log)) return null;
      if (!Number.isInteger(o.steps) || o.steps < o.log.length) return null;
      const S = start(+o.n, o.deck);
      for (const m of o.log) if (!apply(S, m === 0 ? { deal: true } : { f: m[0], i: m[1], t: m[2] })) return null;
      S.steps = o.steps; return won(S) ? null : S;
    } catch (e) { return null; }
  }
  return { COLS, shuffle, start, score, won, rank, suit, head, movable, can, canDeal, empties, apply, undo, moves, best, hint, save, restore };
})();
if (typeof module !== 'undefined') module.exports = Spider;
