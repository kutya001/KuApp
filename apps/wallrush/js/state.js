'use strict';
/* ═══════════════════════════════════════════════════════════════
 * GAME STATE / UI
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const COL = ['#ff5d7d', '#5b8cff'];   // --red / --blue из ku-arcade
const NAMES = { '1p': ['Вы', 'ИИ'], '2p': ['Красный', 'Синий'], 'net': ['Красный', 'Синий'] };
const MAX_PLY = 300;

let S = newState(), mode = '1p', level = 'medium';
let history = [], armed = false, ghost = null, dragging = false;
let gameOver = true, aiBusy = false, aiTimer = null, endTimer = null;
let humanMoves = 0, winner = -1, lastWall = null;

const cv = $('cv'), ctx = cv.getContext('2d');
let G = { w: 300, h: 300, pad: 8, cs: 26, gp: 6.5, P: 32.5, dpr: 1 };
const disp = [{ x: 0, y: 0 }, { x: 0, y: 0 }];   // animated pawn positions (grid units)

function isHuman(p) { return mode === 'net' ? p === mySeat : (mode === '2p' || p === 0); }
function canAct() {
  if (gameOver || aiBusy || !isHuman(S.turn) || anyMenu()) return false;
  if (mode === 'net') return !!(net && net.room && net.isMyTurn() && !net.busy);
  return true;
}
