'use strict';
/* ═══════════════════════════════════════════════════════════════
 * AI  — negamax + alpha-beta over pawn moves and walls that cut
 *       the opponent's shortest path
 * ═════════════════════════════════════════════════════════════ */
function candWalls(s, p) {
  const op = 1 - p, seen = new Set(), out = [];
  const add = (o, r, c) => {
    const k = o + (r * AC + c);
    if (seen.has(k)) return; seen.add(k);
    if (wallFits(s, o, r, c)) out.push([o, r, c]);
  };
  const res = bfs(s, op, true);
  if (res) {
    const path = res.path;
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i], b = path[i + 1], ar = (a / COLS) | 0, ac = a % COLS, br = (b / COLS) | 0, bc = b % COLS;
      if (ac === bc) { const r = Math.min(ar, br); add('h', r, ac - 1); add('h', r, ac); }
      else { const c = Math.min(ac, bc); add('v', ar - 1, c); add('v', ar, c); }
    }
  }
  const [orr, oc] = s.pos[op];
  for (let dr = -1; dr <= 0; dr++) for (let dc = -1; dc <= 0; dc++) { add('h', orr + dr, oc + dc); add('v', orr + dr, oc + dc); }
  return out;
}

function evaluate(s, p) {
  const dm = bfs(s, p), dop = bfs(s, 1 - p);
  return 12 * (dop - dm) + 4 * (s.walls[p] - s.walls[1 - p]);
}

function genActions(s, p) {
  const acts = [];
  const moves = legalMoves(s, p).map(([r, c]) => {
    const n = doMove(s, r, c, p);
    return { t: 'm', r, c, n, k: bfs(n, p) };
  }).sort((a, b) => a.k - b.k);
  acts.push(...moves);
  if (s.walls[p] > 0) for (const [o, r, c] of candWalls(s, p)) acts.push({ t: 'w', o, r, c });
  return acts;
}
const resolve = (s, a, p) => a.t === 'm' ? a.n : tryWall(s, a.o, a.r, a.c, p);

function negamax(s, depth, alpha, beta) {
  const p = s.turn;
  if (depth === 0) return evaluate(s, p);
  let best = -Infinity;
  for (const a of genActions(s, p)) {
    const n = resolve(s, a, p); if (!n) continue;
    const val = (a.t === 'm' && isGoal(p, n.pos[p][0], n.pos[p][1])) ? 10000 + depth : -negamax(n, depth - 1, -beta, -alpha);
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function aiChoose(s, level) {
  const p = s.turn, depth = { easy: 1, medium: 2, hard: 4 }[level] || 2;
  let bestA = null, best = -Infinity, alpha = -Infinity;
  for (const a of genActions(s, p)) {
    if (level === 'easy' && a.t === 'w' && Math.random() < .6) continue; // easy AI rarely builds
    const n = resolve(s, a, p); if (!n) continue;
    let val = (a.t === 'm' && isGoal(p, n.pos[p][0], n.pos[p][1])) ? 1e6 : -negamax(n, depth - 1, -Infinity, -alpha);
    if (a.t === 'm') val -= a.k * .01;                // tie-break: prefer progress
    if (level === 'easy') val += Math.random() * 16;
    if (val > best) { best = val; bestA = a; }
    if (level !== 'easy' && best > alpha) alpha = best;
  }
  return bestA;
}
