'use strict';
/* Русские шашки: правила. Работает и на странице, и в фоновом потоке компьютера, поэтому всё — внутри одной функции.
 * Поле b — 32 тёмных поля: 0 — b8 (верх), 31 — g1; поле i: ряд i >> 2, столбец (i & 3) * 2 + (чётный ряд ? 1 : 0).
 * 1 — простая белая, 2 — дамка белая, −1 и −2 — чёрные. Белые (сторона 1) идут вверх, к меньшим номерам.
 * Ход: { f — откуда, t — куда, p: [где останавливается], c: [что побито], k — стала дамкой }. Запись хода — поля остановок по одному знаку: «kg», «mqj». */
const makeCheckers = function () {
  const row = i => i >> 2, col = i => (i & 3) * 2 + (i >> 2 & 1 ? 0 : 1), at = (r, c) => r < 0 || c < 0 || r > 7 || c > 7 || !(r + c & 1) ? -1 : r * 4 + (c >> 1);
  const DR = [-1, -1, 1, 1], DC = [-1, 1, -1, 1], RAY = [];                      // направления: 0, 1 — вверх, 2, 3 — вниз; обратное к d — 3 − d
  for (let i = 0; i < 32; i++) for (let d = 0; d < 4; d++) { const l = []; for (let k = 1, q; (q = at(row(i) + DR[d] * k, col(i) + DC[d] * k)) >= 0; k++) l.push(q); RAY.push(l); }
  const DEAD = 9, start = () => { const b = new Int8Array(32); for (let i = 0; i < 12; i++) { b[i] = -1; b[31 - i] = 1; } return b; };
  const foe = (v, s) => s > 0 ? v < 0 : v === 1 || v === 2, last = (i, s) => s > 0 ? i < 4 : i > 27;

  /** Взятия с поля i в направлении d: [кого бьём, куда можно встать] или null. */
  function hit(b, i, d, s, king) {
    const l = RAY[i * 4 + d]; let k = 0; if (king) while (k < l.length && !b[l[k]]) k++;
    if (k + 1 >= l.length || !foe(b[l[k]], s) || b[l[k + 1]]) return null; if (!king) return [l[0], l[1]];
    const r = [l[k]]; for (let j = k + 1; j < l.length && !b[l[j]]; j++) r.push(l[j]); return r;
  }
  const more = (b, i, s, king) => { for (let d = 0; d < 4; d++) if (hit(b, i, d, s, king)) return true; return false; };
  /** Серия взятий до конца. Побитые остаются на доске до конца хода (DEAD): дважды через них нельзя. */
  function chain(b, i, s, king, path, caps, out, f, was) {
    let any = false;
    for (let d = 0; d < 4; d++) {
      const h = hit(b, i, d, s, king); if (!h) continue; any = true; const x = h[0], v = b[x]; b[x] = DEAD; caps.push(x); let go = false;
      for (let n = 1; n < h.length; n++) { const t = h[n], q = king || last(t, s); if (h.length > 2 && !more(b, t, s, q)) continue; go = true; path.push(t); chain(b, t, s, q, path, caps, out, f, was); path.pop(); }
      if (!go) for (let n = 1; n < h.length; n++) out.push({ f, t: h[n], p: [...path, h[n]], c: caps.slice(), k: !was });      // дальше бить нечего — дамка встаёт на любое поле
      caps.pop(); b[x] = v;
    }
    if (!any) out.push({ f, t: i, p: path.slice(), c: caps.slice(), k: king && !was });
  }
  function captures(b, s) { const out = []; for (let i = 0; i < 32; i++) { const v = b[i]; if (!v || foe(v, s) || !more(b, i, s, v === 2 * s)) continue; b[i] = 0; chain(b, i, s, v === 2 * s, [], [], out, i, v === 2 * s); b[i] = v; } return out; }
  function quiet(b, s) {
    const out = [];
    for (let i = 0; i < 32; i++) { const v = b[i]; if (!v || foe(v, s)) continue; const king = v === 2 * s; for (let d = king ? 0 : s > 0 ? 0 : 2, e = king ? 4 : d + 2; d < e; d++) for (const t of RAY[i * 4 + d]) { if (b[t]) break; out.push({ f: i, t, p: [t], c: [], k: !king && last(t, s) }); if (!king) break; } }
    return out;
  }
  const moves = (b, s) => { const c = captures(b, s); return c.length ? c : quiet(b, s); };
  /** Ходы без повторов: разные пути с одинаковым итогом — один ход. */
  const distinct = l => { if (l.length < 2 || !l[0].c.length) return l; const seen = new Set(); return l.filter(m => { const k = m.f + '.' + m.t + (m.k ? '!' : '.') + m.c.slice().sort((x, y) => x - y); return !seen.has(k) && seen.add(k); }); };
  const make = (b, m) => { const v = b[m.f]; b[m.f] = 0; m.v = v; m.x = m.c.map(i => { const q = b[i]; b[i] = 0; return q; }); b[m.t] = m.k ? 2 * Math.sign(v) : v; };
  const undo = (b, m) => { b[m.t] = 0; m.c.forEach((i, n) => { b[i] = m.x[n]; }); b[m.f] = m.v; };
  const code = m => [m.f, ...m.p].map(i => i.toString(32)).join(''), name = i => 'abcdefgh'[col(i)] + (8 - row(i));

  /* ── Партия: { b, s — чей ход, m: [записи ходов], seen — сколько раз была позиция, calm — полуходов подряд только дамками без взятия, over, win: 1 | −1 | 0, why } ── */
  const key = g => g.b.join('') + g.s, game = () => { const g = { b: start(), s: 1, m: [], seen: {}, calm: 0, over: false, win: 0, why: '', legal: null }; g.seen[key(g)] = 1; g.legal = moves(g.b, 1); return g; };
  function end(g, win, why) { g.over = true; g.win = win; g.why = why; }
  function play(g, m) {
    g.calm = m.c.length || Math.abs(g.b[m.f]) === 1 ? 0 : g.calm + 1; make(g.b, m); g.m.push(code(m)); g.s = -g.s; const k = key(g); g.seen[k] = (g.seen[k] || 0) + 1; g.legal = moves(g.b, g.s);
    if (!g.legal.length) end(g, -g.s, g.b.some(v => v * g.s > 0) ? 'ходить некуда' : 'все шашки побиты'); else if (g.seen[k] >= 3) end(g, 0, 'позиция повторилась трижды'); else if (g.calm >= 30) end(g, 0, '15 ходов только дамками');
  }
  /** Сдаётся тот, чей ход. */
  const resign = g => { g.m.push('-'); end(g, -g.s, 'сдача'); };
  /** Партия по записи; невозможный ход → null. */
  function replay(list) {
    const g = game(); if (!Array.isArray(list) || list.length > 2000) return null;
    for (const c of list) { if (g.over) return null; if (c === '-') { resign(g); continue; } const m = g.legal.find(q => code(q) === c); if (!m) return null; play(g, m); }
    return g;
  }
  return { RAY, row, col, at, start, moves, captures, quiet, distinct, make, undo, code, name, game, play, resign, replay, key };
};
const Checkers = makeCheckers();
