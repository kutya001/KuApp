'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ENGINE  (rectangular ROWS×COLS board, walls anchored on the
 *          (ROWS-1)×(COLS-1) grid intersections)
 *  edge:   9×9  — red bottom → row 0, blue top → last row
 *  center: 9×9  — red left, blue right → the centre cell
 *  race:   7×11 — both start on the bottom start line → shared finish row 0
 *  h[r*AC+c]: horizontal wall below row r, cols c..c+1
 *  v[r*AC+c]: vertical wall right of col c, rows r..r+1
 * ═════════════════════════════════════════════════════════════ */
const MODES = {
  edge:   { rows: 9,  cols: 9, walls: [10, 10] },
  center: { rows: 9,  cols: 9, walls: [10, 10] },
  // blue moves second, so it gets one extra wall to balance the tempo
  race:   { rows: 11, cols: 7, walls: [8, 9] },
};
const MAXCELLS = 256;
let ROWS = 9, COLS = 9, AR = 8, AC = 8, NW = 64, CENTER = 40, WALLS = [10, 10];
// Game goal: 'edge' — reach the far row; 'center' — reach the centre cell; 'race' — reach the finish first
let GM = 'edge';
const GOALMASK = [new Uint8Array(MAXCELLS), new Uint8Array(MAXCELLS)];
let BFS_ORDER = [[0, 2, 3, 1], [1, 2, 3, 0]];   // explore the "forward" direction first
function setGoalMode(m) {
  GM = MODES[m] ? m : 'edge';
  const cfg = MODES[GM];
  ROWS = cfg.rows; COLS = cfg.cols; AR = ROWS - 1; AC = COLS - 1; NW = AR * AC;
  CENTER = ((ROWS - 1) >> 1) * COLS + ((COLS - 1) >> 1);
  WALLS = cfg.walls;
  GOALMASK[0].fill(0); GOALMASK[1].fill(0);
  if (GM === 'center') {
    GOALMASK[0][CENTER] = GOALMASK[1][CENTER] = 1;
    BFS_ORDER = [[3, 0, 1, 2], [2, 0, 1, 3]];
  } else if (GM === 'race') {
    for (let c = 0; c < COLS; c++) GOALMASK[0][c] = GOALMASK[1][c] = 1;
    BFS_ORDER = [[0, 2, 3, 1], [0, 3, 2, 1]];
  } else {
    for (let c = 0; c < COLS; c++) { GOALMASK[0][c] = 1; GOALMASK[1][AR * COLS + c] = 1; }
    BFS_ORDER = [[0, 2, 3, 1], [1, 2, 3, 0]];
  }
}
const isGoal = (p, r, c) => GOALMASK[p][r * COLS + c] === 1;
setGoalMode('edge');
const DR = [-1, 1, 0, 0], DC = [0, 0, -1, 1];

function newState() {
  const mid = (COLS - 1) >> 1, midR = (ROWS - 1) >> 1;
  const pos = GM === 'center' ? [[midR, 0], [midR, AC]]
            : GM === 'race'   ? [[AR, mid - 1], [AR, mid + 1]]
            :                   [[AR, mid], [0, mid]];
  return { pos, walls: [WALLS[0], WALLS[1]], h: new Int8Array(NW), v: new Int8Array(NW), turn: 0, ply: 0 };
}
function clone(s) {
  return { pos: [[s.pos[0][0], s.pos[0][1]], [s.pos[1][0], s.pos[1][1]]], walls: [s.walls[0], s.walls[1]],
           h: s.h.slice(), v: s.v.slice(), turn: s.turn, ply: s.ply };
}
const H = (s, r, c) => r >= 0 && r < AR && c >= 0 && c < AC && s.h[r * AC + c] !== 0;
const V = (s, r, c) => r >= 0 && r < AR && c >= 0 && c < AC && s.v[r * AC + c] !== 0;

function blocked(s, r, c, d) {
  switch (d) {
    case 0: return r === 0 || H(s, r - 1, c) || H(s, r - 1, c - 1);
    case 1: return r === AR || H(s, r, c) || H(s, r, c - 1);
    case 2: return c === 0 || V(s, r, c - 1) || V(s, r - 1, c - 1);
    default: return c === AC || V(s, r, c) || V(s, r - 1, c);
  }
}

const Q = new Int16Array(MAXCELLS), DIST = new Int16Array(MAXCELLS), PAR = new Int16Array(MAXCELLS);
// Shortest distance (pawns ignored) to the goal. 999 if unreachable.
function bfs(s, p, wantPath) {
  DIST.fill(-1);
  const st = s.pos[p][0] * COLS + s.pos[p][1], goal = GOALMASK[p];
  // explore the forward direction first so paths look natural
  const order = BFS_ORDER[p];
  let head = 0, tail = 0;
  Q[tail++] = st; DIST[st] = 0; PAR[st] = -1;
  while (head < tail) {
    const cur = Q[head++], r = (cur / COLS) | 0, c = cur % COLS;
    if (goal[cur]) {
      if (!wantPath) return DIST[cur];
      const path = []; for (let x = cur; x !== -1; x = PAR[x]) path.push(x);
      return { d: DIST[cur], path: path.reverse() };
    }
    for (const d of order) {
      if (blocked(s, r, c, d)) continue;
      const n = (r + DR[d]) * COLS + c + DC[d];
      if (DIST[n] !== -1) continue;
      DIST[n] = DIST[cur] + 1; PAR[n] = cur; Q[tail++] = n;
    }
  }
  return wantPath ? null : 999;
}

function legalMoves(s, p) {
  const [r, c] = s.pos[p], [or, oc] = s.pos[1 - p], res = [];
  for (let d = 0; d < 4; d++) {
    if (blocked(s, r, c, d)) continue;
    const nr = r + DR[d], nc = c + DC[d];
    if (nr === or && nc === oc) {
      if (!blocked(s, nr, nc, d)) res.push([nr + DR[d], nc + DC[d]]);
      else for (const pd of (d < 2 ? [2, 3] : [0, 1]))
        if (!blocked(s, nr, nc, pd)) res.push([nr + DR[pd], nc + DC[pd]]);
    } else res.push([nr, nc]);
  }
  return res;
}

function wallFits(s, o, r, c) {
  if (r < 0 || r >= AR || c < 0 || c >= AC) return false;
  const i = r * AC + c;
  if (o === 'h') return !s.h[i] && !H(s, r, c - 1) && !H(s, r, c + 1) && !s.v[i];
  return !s.v[i] && !V(s, r - 1, c) && !V(s, r + 1, c) && !s.h[i];
}
// Returns the resulting state or null if the wall is illegal.
function tryWall(s, o, r, c, p) {
  if (s.walls[p] <= 0 || !wallFits(s, o, r, c)) return null;
  const n = clone(s);
  (o === 'h' ? n.h : n.v)[r * AC + c] = p + 1;
  n.walls[p]--;
  if (bfs(n, 0) >= 999 || bfs(n, 1) >= 999) return null;
  n.turn = 1 - p; n.ply++;
  return n;
}
function doMove(s, r, c, p) {
  const n = clone(s); n.pos[p] = [r, c]; n.turn = 1 - p; n.ply++; return n;
}
