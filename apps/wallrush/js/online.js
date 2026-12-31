'use strict';
/* ═══════════════════════════════════════════════════════════════
 * NET — сетевая партия через KuNet (seat 0 = красный, seat 1 = синий)
 * ═════════════════════════════════════════════════════════════ */
let net = null, mySeat = 0, netRound = 0;
const isNet = () => mode === 'net' && net && net.room;
function nameOf(p) { return isNet() ? (net.room.players[p] || NAMES.net[p]) : NAMES[mode][p]; }
function serialize(s) {
  return { pos: [[s.pos[0][0], s.pos[0][1]], [s.pos[1][0], s.pos[1][1]]], walls: [s.walls[0], s.walls[1]],
           h: Array.from(s.h), v: Array.from(s.v), turn: s.turn, ply: s.ply };
}
function deserialize(o) {
  const s = newState();
  if (!o) return s;
  s.pos = [[o.pos[0][0], o.pos[0][1]], [o.pos[1][0], o.pos[1][1]]];
  s.walls = [o.walls[0], o.walls[1]];
  s.h = Int8Array.from(o.h || []); s.v = Int8Array.from(o.v || []);
  if (s.h.length !== NW) s.h = new Int8Array(NW);
  if (s.v.length !== NW) s.v = new Int8Array(NW);
  s.turn = o.turn === 1 ? 1 : 0; s.ply = o.ply | 0;
  return s;
}
function netApply(room) {
  if (!isNet() || !room || !room.state) return;
  if (room.round !== netRound) { netRound = room.round; ['menu-end'].forEach(hide); newGame(); }
  S = deserialize(room.state);
  history = []; clearInput();
  const lm = room.lastMove && room.lastMove.move;
  if (lm && lm.t === 'w' && room.lastMove.by !== mySeat) { lastWall = { o: lm.o, r: lm.r, c: lm.c, t: performance.now() }; AudioSys.sfx.wall(); }
  else if (lm && lm.t === 'm' && room.lastMove.by !== mySeat) AudioSys.sfx.move();
  const mover = room.lastMove ? room.lastMove.by : -1;
  if (mover >= 0 && isGoal(mover, S.pos[mover][0], S.pos[mover][1])) { if (!gameOver) finish(mover); return; }
  if (S.ply >= MAX_PLY) { if (!gameOver) finish(-1); return; }
  if (room.status === 'closed') { gameOver = true; }
  updateHUD();
}
function netSend(action, finished) {
  const payload = action.t === 'w' ? { t: 'w', o: action.o, r: action.r, c: action.c } : { t: 'm', r: action.r, c: action.c };
  const s = net, round = netRound;
  s.move(serialize(S), S.turn, payload, finished).then(room => {
    if (net === s && isNet() && netRound === round && finished) netApply(room);      // итог — только когда сервер принял последний ход
  }, e => {
    if (net !== s || !isNet()) return;
    if (/устарело/.test(e.message)) { toast('Синхронизация…'); return; }            // свежее состояние уже на экране
    toast('Ход не отправлен: ' + e.message);
    netApply(net.room);                                                               // возвращаем позицию сервера: ход можно повторить
  });
}
function startNet(sess) {
  net = sess; mode = 'net'; mySeat = sess.seat; netRound = sess.room.round;
  if (sess.room.meta && sess.room.meta.gm) chooseGoalMode(sess.room.meta.gm);
  $('wrap').classList.toggle('netflip', mySeat === 1);
  hide('menu-main'); AudioSys.init();
  newGame();
  sess.onUpdate = room => netApply(room);
  sess.onClosed = () => { gameOver = true; aiBusy = false; clearInput(); updateHUD(); toast('Соперник вышел из игры'); $('end-title').textContent = 'СОПЕРНИК ВЫШЕЛ'; $('end-title').className = ''; $('end-sub').textContent = ''; $('end-score').style.display = 'none'; $('end-stats').textContent = ''; showEnd(); };
  sess.onError = () => toast('Нет связи с сервером…');
  netApply(sess.room);
  sess.startPolling();
}
function leaveNet() {
  if (net) { net.onUpdate = net.onClosed = net.onError = null; net.leave(); }
  net = null; if (mode === 'net') mode = '1p';
  $('wrap').classList.remove('netflip');
}
window.addEventListener('pagehide', () => { if (net) net.leaveBeacon(); });
function anyMenu() { return document.querySelector('.ku-overlay.open') !== null || $('screen-menu').classList.contains('active'); }
// В гонке трасса общая и направлена вверх для обоих — доску не поворачиваем.
function boardFlipped() { return mode === 'net' && mySeat === 1 && GM !== 'race'; }
const MODE_NAME = { edge: 'К краю', center: 'В центр', race: 'Гонка' };
const LEVEL_NAME = { easy: 'Легко', medium: 'Средне', hard: 'Сложно' };
// Строка статистики в меню и подпись кнопки «Против ИИ» для выбранной цели игры
function refreshMenuStats() {
  const st = loadStats();
  let w = 0, l = 0, parts = [];
  for (const lv of ['easy', 'medium', 'hard']) {
    const r = st[GM === 'edge' ? lv : GM + '_' + lv];
    if (!r) continue;
    w += r.w | 0; l += r.l | 0;
    if (r.w || r.l) parts.push(LEVEL_NAME[lv] + ' ' + (r.w | 0) + ':' + (r.l | 0));
  }
  $('best-1p').textContent = 'Побед: ' + w + ' · поражений: ' + l;
  $('menu-stats').textContent = parts.length ? MODE_NAME[GM] + ' против ИИ — ' + parts.join(' • ') : 'Сыграйте первую партию против ИИ';
}

const LAND_MQ = '(orientation:landscape) and (max-height:540px)';   // телефон в альбоме — как в CSS
// Тост — на стороне, противоположной панели того, чей ход (не закрывает его ⟳ / ✓ и кнопку стен)
function toast(msg, ms) {
  const t = $('toast'); t.textContent = msg;
  let top = false;
  if ($('screen-game').classList.contains('active')) {
    const bottomSeat = $('wrap').classList.contains('netflip') ? 1 : 0;
    top = matchMedia(LAND_MQ).matches || S.turn === bottomSeat;
  }
  t.classList.toggle('top', top);
  t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms || 1800);
}

/* ── Layout ── */
function layout() {
  const scr = $('screen-game'), wrap = $('wrap');
  if (!scr.clientHeight) return;                         // экран игры скрыт (меню)
  const FRAME = 16;                                      // рамка .ku-board: padding 7 + border 1
  let availW, availH;
  if (matchMedia(LAND_MQ).matches) {
    // альбом: поле во всю высоту, по бокам колонки не уже 150 px (заголовок, панели) — см. CSS
    const st = getComputedStyle(scr), px = v => parseFloat(v) || 0;
    availW = scr.clientWidth - px(st.paddingLeft) - px(st.paddingRight) - 2 * 150 - 2 * 12 - FRAME;
    availH = scr.clientHeight - px(st.paddingTop) - px(st.paddingBottom) - FRAME;
  } else {
    availW = wrap.clientWidth - FRAME;
    availH = wrap.clientHeight - $('panel-0').offsetHeight - $('panel-1').offsetHeight - 2 * 10 - FRAME;
  }
  // размер поля в клетках: клетки + пазы (¼ клетки) + поля по краям
  const GK = .25, PK = .2;
  const uw = COLS + AC * GK + 2 * PK, uh = ROWS + AR * GK + 2 * PK, um = Math.max(uw, uh);
  const cs = Math.max(200 / um, Math.min(availW / uw, availH / uh, 600 / um));
  const gp = cs * GK, pad = cs * PK, w = cs * uw, h = cs * uh;
  G = { w, h, pad, cs, gp, P: cs + gp, dpr: window.devicePixelRatio || 1 };
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.width = Math.round(w * G.dpr); cv.height = Math.round(h * G.dpr);
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
}
window.addEventListener('resize', layout);

/* ── HUD ── */
function updateHUD() {
  const act = canAct();
  // призрак стены, о котором стоит сказать в подписи: выбранный касанием или под курсором
  const g = act && !armed ? (pend || (hover && hover.t === 'w' ? hover : null)) : null;
  const chk = g ? wallCheck(g.o, g.r, g.c) : null;
  for (const p of [0, 1]) {
    const b = $('wbtn-' + p), active = !gameOver && S.turn === p;
    $('wcount-' + p).textContent = S.walls[p];
    b.classList.toggle('active', active);
    b.classList.toggle('armed', active && armed);
    b.classList.toggle('empty', S.walls[p] === 0);
    b.setAttribute('aria-label', 'Стены: осталось ' + S.walls[p]);
    const lb = $('plabel-' + p), nm = nameOf(p);
    let txt = nm, hint = false, no = false;
    if (active) {
      if (!isHuman(p)) txt = mode === 'net' ? 'Ход: ' + nm : 'ИИ думает…';
      else if (armed) txt = 'Проведите по доске';
      else if (chk && !chk.ok) { txt = '✕ ' + WHY[chk.why][0]; hint = no = true; }
      else if (g && g === pend) { txt = 'Ещё тап или ✓ — поставить'; hint = true; }
      else if (act && tipLeft > 0) { txt = ((mode === '1p' || mode === 'net') ? 'Ваш ход' : nm) + ' · ' + tipText(); hint = true; }
      else txt = (mode === '1p' || mode === 'net') ? 'Ваш ход' : 'Ход: ' + nm;
    }
    if (gameOver && winner === p) txt = nm + ' — ' + (GM === 'race' ? 'финиш!' : 'победа');
    else if (GM === 'race' && !hint) { const d = bfs(S, p); if (d < 999) txt += ' · 🏁 ' + d; }
    if (lb.textContent !== txt) lb.textContent = txt;
    lb.classList.toggle('on', active);
    lb.classList.toggle('no', no);
    // ⟳ и ✓ — только пока стена выбрана касанием и ход этого игрока; ✓ приглушена, если сюда нельзя
    const showG = act && active && isHuman(p) && !!pend;
    $('rot-' + p).classList.toggle('off', !showG);
    $('put-' + p).classList.toggle('off', !showG);
    $('put-' + p).classList.toggle('dim', showG && !!chk && !chk.ok);
  }
  $('panel-1').classList.toggle('flip', mode === '2p' && GM !== 'race');
  const who = mode === '1p' ? 'ИИ · ' + LEVEL_NAME[level] : mode === '2p' ? 'вдвоём' : 'по сети';
  $('game-title').textContent = MODE_NAME[GM].toUpperCase();
  $('game-sub').textContent = (who + ' · ' + (gameOver ? 'финал' : 'ход ' + (Math.floor(S.ply / 2) + 1))).toUpperCase();
  $('btn-undo').disabled = gameOver || aiBusy || mode === 'net' || !history.some(e => isHuman(e.by));
}

/* ── Actions ── */
function commit(n, action) {
  const p = S.turn;
  history.push({ state: S, by: p });
  S = n;
  clearInput();
  if (action.t === 'w') { lastWall = { o: action.o, r: action.r, c: action.c, t: performance.now() }; AudioSys.sfx.wall(); }
  else AudioSys.sfx.move();
  if (isHuman(p) && action.t === 'm') humanMoves++;
  if (isHuman(p)) tipLeft = action.t === 'w' ? 0 : Math.max(0, tipLeft - 1);   // подсказка о стенах — до первой стены

  const won = action.t === 'm' && isGoal(p, S.pos[p][0], S.pos[p][1]);
  const over = won || S.ply >= MAX_PLY;
  if (isNet() && p === mySeat) { netSend(action, over); if (over) { updateHUD(); return; } }
  if (won) return finish(p);
  if (S.ply >= MAX_PLY) return finish(-1);
  updateHUD();
  scheduleAI();
}

function scheduleAI() {
  if (gameOver || mode !== '1p' || S.turn !== 1) return;
  aiBusy = true; updateHUD();
  clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    const t0 = performance.now();
    const a = aiChoose(S, level);
    const wait = Math.max(0, 380 - (performance.now() - t0));
    aiTimer = setTimeout(() => {
      aiBusy = false;
      if (gameOver || !a) { updateHUD(); return; }
      const n = a.t === 'm' ? a.n : tryWall(S, a.o, a.r, a.c, 1);
      if (n) commit(n, a); else updateHUD();
    }, wait);
  }, 60);
}

function undo() {
  if (gameOver || aiBusy) return;
  clearTimeout(aiTimer);
  while (history.length) {
    const e = history.pop();
    if (isHuman(e.by)) { S = e.state; break; }
  }
  clearInput(); lastWall = null;
  updateHUD();
}

/* ── Results ── */
// {easy|medium|hard|center_<ур.>|race_<ур.>: {w, l}}; испорченные данные (null, массив, строки) не ломают меню и итоги
function loadStats() {
  try {
    const st = JSON.parse(localStorage.getItem('wallrush_stats') || '{}');
    if (!st || typeof st !== 'object' || Array.isArray(st)) return {};
    for (const k of Object.keys(st)) {
      const r = st[k];
      if (!r || typeof r !== 'object') { delete st[k]; continue; }
      r.w = Math.max(0, r.w | 0); r.l = Math.max(0, r.l | 0);
    }
    return st;
  } catch (e) { return {}; }
}
function saveStats(st) { try { localStorage.setItem('wallrush_stats', JSON.stringify(st)); } catch (e) {} }

function finish(w) {
  if (isNet()) net.result(w);
  gameOver = true; winner = w; clearInput();
  clearTimeout(aiTimer); aiBusy = false;
  updateHUD();

  let title, sub = '', scoreTxt = '', statsTxt = '', cls = '';
  if (w === -1) { title = 'НИЧЬЯ'; sub = 'Слишком долгая партия'; }
  else if (mode === 'net') {
    title = w === mySeat ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ'; cls = w === mySeat ? 'win' : 'lose';
    sub = nameOf(w) + (GM === 'race' ? ' финишировал первым' : ' дошёл первым') + ' · стен осталось: ' + S.walls[w];
  }
  else if (mode === '2p') {
    title = (w === 0 ? 'КРАСНЫЙ' : 'СИНИЙ') + ' ПОБЕДИЛ!'; cls = w === 0 ? 'red' : 'blue';
    sub = 'Осталось стен: ' + S.walls[w];
  } else {
    const key = GM === 'edge' ? level : GM + '_' + level;
    let score = 0;
    const st = loadStats(), rec = st[key] || { w: 0, l: 0 };
    if (w === 0) {
      title = 'ПОБЕДА!'; cls = 'win';
      const base = { easy: 100, medium: 250, hard: 500 }[level];
      score = base + S.walls[0] * 15 + Math.max(0, 60 - humanMoves) * 3;
      scoreTxt = '+' + score;
      sub = 'Ходов: ' + humanMoves + ' · стен осталось: ' + S.walls[0];
      rec.w++;
    } else {
      title = 'ПОРАЖЕНИЕ'; cls = 'lose'; sub = GM === 'race' ? 'ИИ финишировал первым' : 'ИИ дошёл первым'; rec.l++;
    }
    st[key] = rec; saveStats(st);
    KuArcade.finish(w === 0 ? 'win' : 'loss', w === 0 ? { score, mode: key } : {});
    const lvName = LEVEL_NAME[level];
    statsTxt = MODE_NAME[GM] + ' · ' + lvName + ': побед ' + rec.w + ' · поражений ' + rec.l;
  }
  (w === 0 || mode === '2p' || (mode === 'net' && w === mySeat)) && w !== -1 ? AudioSys.sfx.win() : AudioSys.sfx.lose();

  $('end-title').textContent = title; $('end-title').className = cls;
  $('end-sub').textContent = sub;
  $('end-score').textContent = scoreTxt; $('end-score').style.display = scoreTxt ? '' : 'none';
  $('end-stats').textContent = statsTxt;
  clearTimeout(endTimer);
  endTimer = setTimeout(showEnd, 900);
}

function newGame() {
  clearTimeout(aiTimer); clearTimeout(endTimer);
  S = newState(); history = []; clearInput(); lastWall = null;
  gameOver = false; aiBusy = false; humanMoves = 0; winner = -1;
  for (const p of [0, 1]) { disp[p].x = S.pos[p][1]; disp[p].y = S.pos[p][0]; }
  layout(); updateHUD();
}
