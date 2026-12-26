'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ПАРТИЯ: поле, ввод, подсказки, конец партии
 * ═════════════════════════════════════════════════════════════ */
let G = null;                      // текущая партия
let screen = 'menu', genBusy = false;
const gridEl = $('grid'), boardEl = $('board'), playEl = $('play'), ctrlEl = $('controls'), hudEl = $('hud'), digitsEl = $('digits');
const topEl = document.querySelector('#screen-game .ku-top');
const SVGNS = 'http://www.w3.org/2000/svg';
let cellEls = [], htmlCache = [], ariaCache = [], ovl = null, geom = null, regPaths = [], cagePaths = [];
const JIG_TINTS = ['rgba(0,229,255,.10)', 'rgba(255,77,210,.10)', 'rgba(255,214,10,.09)', 'rgba(81,245,139,.09)', 'rgba(91,140,255,.12)',
                   'rgba(255,159,67,.10)', 'rgba(199,125,255,.12)', 'rgba(255,93,125,.09)', 'rgba(0,194,168,.11)'];

/* ── Время партии: копится, только пока партия реально идёт ── */
const clock = {
  acc: 0, t0: 0, on: false,
  run(on) {
    const now = performance.now();
    if (on && !this.on) { this.t0 = now; this.on = true; }
    else if (!on && this.on) { this.acc += now - this.t0; this.on = false; }
  },
  ms() { return this.acc + (this.on ? performance.now() - this.t0 : 0); },
  reset(ms) { this.acc = ms || 0; this.t0 = performance.now(); }
};
const secs = () => Math.floor(clock.ms() / 1000);
const anyOverlay = () => !!document.querySelector('.ku-overlay.open') || !!document.querySelector('.kn-ov');
function syncClock() {
  clock.run(screen === 'game' && !!G && !G.over && !G.paused && !genBusy && !document.hidden && !anyOverlay());
  updateTimer(true);
}
let shownSec = -1;
function updateTimer(force) {
  const s = secs();
  if (!force && s === shownSec) return;
  shownSec = s;
  const el = $('hud-time');
  if (el) el.textContent = fmt(s);
}
setInterval(() => { if (clock.on) updateTimer(); }, 250);

/* ── Новая партия ── */
// cfg: { mode: 'normal' | 'daily' | 'camp' | 'duel', date?, ch?, lv?, duel? }; sv — сохранённое состояние
function setupGame(cfg, packed, sv) {
  const P = E.load(packed), N2 = P.N2;
  G = {
    mode: cfg.mode, cfg, P, packed, n: P.n, N2,
    board: sv ? sv.board : Uint8Array.from(P.puz), notes: sv ? sv.notes : new Uint16Array(N2),
    hinted: sv ? sv.hinted : new Uint8Array(N2), given: new Uint8Array(N2),
    sel: -1, notesMode: false, lock: 0, mistakes: sv ? sv.m : 0, hints: sv ? sv.h : 0, checks: sv ? sv.c || 0 : 0,
    extra: sv ? sv.x || 0 : 0,          // сколько раз продолжали после лимита ошибок (каждый раз — ещё одна в запасе)
    undo: [], redo: [], over: false, paused: false, hl: null, hint: null, duel: cfg.duel || null
  };
  for (let i = 0; i < N2; i++) G.given[i] = P.puz[i] || G.hinted[i] ? 1 : 0;
  if (G.duel && !G.duel.own) G.duel.own = new Uint8Array(N2);
  clock.reset(sv ? sv.t : 0); clock.on = false;
  buildBoard(); buildPad(); buildHud();
  closeHint(true);
  boardEl.classList.remove('shake', 'paused');
  ctrlEl.classList.toggle('duel', !!G.duel);
}

/* ── Поле: клетки (абсолютно, между блоками зазор шире) и слой SVG с рамками ── */
function buildBoard() {
  const geo = G.P.geo, v = geo.v, n = G.n;
  gridEl.innerHTML = ''; cellEls = []; htmlCache = new Array(G.N2).fill(null); ariaCache = new Array(G.N2).fill(null);
  gridEl.className = v.killer ? 'killer' : '';
  gridEl.setAttribute('aria-label', `Поле судоку ${n}×${n}, ${VMAP[G.P.vid].name}. Стрелки — выбор клетки, цифры — ввод`);
  gridEl.tabIndex = 0;
  gridEl.removeAttribute('aria-activedescendant');
  const per = v.jigsaw ? 1 : n / v.bw;
  let row = null;
  for (let i = 0; i < G.N2; i++) {
    const d = document.createElement('div'), r = (i / n) | 0, c = i % n;
    if (c === 0) { row = document.createElement('div'); row.className = 'grow'; row.setAttribute('role', 'row'); gridEl.appendChild(row); }
    d.className = 'cell'; d.dataset.i = i; d.id = 'c' + i; d.setAttribute('role', 'gridcell'); d.setAttribute('aria-selected', 'false');
    if (v.jigsaw) { d.classList.add('rg'); d.style.setProperty('--rg', jigTint(geo.regions[i])); }
    else { const b = geo.regions[i]; if ((((b / per) | 0) + (b % per)) % 2 === 0) d.classList.add('ta'); }
    if (v.diag && (r === c || r + c === n - 1)) d.classList.add('dg');
    if (v.hyper && [[1, 1], [1, 5], [5, 1], [5, 5]].some(([r0, c0]) => r >= r0 && r < r0 + 3 && c >= c0 && c < c0 + 3)) d.classList.add('wn');
    d.style.setProperty('--dl', ((r + c) * .035).toFixed(3) + 's');
    row.appendChild(d); cellEls.push(d);
  }
  ovl = document.createElementNS(SVGNS, 'svg');
  ovl.id = 'ovl'; ovl.setAttribute('aria-hidden', 'true');
  gridEl.appendChild(ovl);
}

// контуры набора клеток: обход по часовой стрелке (внутренность справа), в узлах «касания» — поворот направо
function loopsOf(cells, n) {
  const inSet = new Uint8Array(n * n);
  cells.forEach(i => { inSet[i] = 1; });
  const out = new Map();
  const add = (x1, y1, x2, y2) => { const k = x1 + ',' + y1; if (!out.has(k)) out.set(k, []); out.get(k).push([x2, y2]); };
  for (const i of cells) {
    const r = (i / n) | 0, c = i % n;
    if (r === 0 || !inSet[i - n]) add(c, r, c + 1, r);
    if (c === n - 1 || !inSet[i + 1]) add(c + 1, r, c + 1, r + 1);
    if (r === n - 1 || !inSet[i + n]) add(c + 1, r + 1, c, r + 1);
    if (c === 0 || !inSet[i - 1]) add(c, r + 1, c, r);
  }
  const loops = [];
  for (;;) {
    let start = null;
    for (const [k, list] of out) if (list.length) { start = k.split(',').map(Number); break; }
    if (!start) break;
    const pts = [start];
    let cur = start, dir = null;
    for (let guard = 0; guard < 4 * n * n; guard++) {
      const k = cur[0] + ',' + cur[1], list = out.get(k);
      if (!list || !list.length) break;
      let pick = 0;
      if (dir && list.length > 1) {
        const pref = [[-dir[1], dir[0]], dir, [dir[1], -dir[0]]];      // направо, прямо, налево (экран: y вниз)
        let best = 9;
        list.forEach((p, q) => { const d = [Math.sign(p[0] - cur[0]), Math.sign(p[1] - cur[1])]; const r = pref.findIndex(x => x[0] === d[0] && x[1] === d[1]); if (r >= 0 && r < best) { best = r; pick = q; } });
      }
      const nx = list.splice(pick, 1)[0];
      dir = [Math.sign(nx[0] - cur[0]), Math.sign(nx[1] - cur[1])];
      cur = nx;
      if (cur[0] === start[0] && cur[1] === start[1]) break;
      pts.push(cur);
    }
    // убрать точки на прямых участках
    const simp = [];
    for (let q = 0; q < pts.length; q++) {
      const a = pts[(q - 1 + pts.length) % pts.length], b = pts[q], c = pts[(q + 1) % pts.length];
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue;
      simp.push(b);
    }
    if (simp.length >= 4) loops.push(simp);
  }
  return loops;
}

function placeCells(S) {
  const geo = G.P.geo, v = geo.v, n = G.n, std = !v.jigsaw;
  // зазор между клетками; между блоками — шире; в пазле зазор ровный, но чуть шире (по нему идёт контур фигуры)
  // на бумаге клетки вплотную: тонкая линия в 1 px, между блоками — толстая
  const paper = isPaper();
  const g = paper ? 1 : std ? Math.max(2, Math.round(S / 150)) : Math.max(3, Math.round(S / 110)), X = paper ? (std ? 2 : 0) : std ? Math.max(2, Math.round(S / 95)) : 0;
  const bw = std ? v.bw : n, bh = std ? v.bh : n;
  const nbx = n / bw - 1, nby = n / bh - 1;
  const cs = Math.floor(Math.min((S - (n - 1) * g - nbx * X) / n, (S - (n - 1) * g - nby * X) / n));
  const xs = [], ys = [];
  for (let k = 0; k < n; k++) { xs.push(k * (cs + g) + Math.floor(k / bw) * X); ys.push(k * (cs + g) + Math.floor(k / bh) * X); }
  const ox = Math.floor((S - (xs[n - 1] + cs)) / 2), oy = Math.floor((S - (ys[n - 1] + cs)) / 2);
  for (let k = 0; k < n; k++) { xs[k] += ox; ys[k] += oy; }
  for (let i = 0; i < G.N2; i++) {
    const st = cellEls[i].style, r = (i / n) | 0, c = i % n;
    st.left = xs[c] + 'px'; st.top = ys[r] + 'px'; st.width = st.height = cs + 'px';
  }
  geom = { S, n, cs, g, xs, ys };
  gridEl.style.setProperty('--cs', cs + 'px');
  drawOverlay();
}

function drawOverlay() {
  const { S, n, cs, g, xs, ys } = geom, geo = G.P.geo, v = geo.v;
  const LX = k => k === 0 ? xs[0] - g / 2 : k === n ? xs[n - 1] + cs + g / 2 : (xs[k - 1] + cs + xs[k]) / 2;
  const LY = k => k === 0 ? ys[0] - g / 2 : k === n ? ys[n - 1] + cs + g / 2 : (ys[k - 1] + cs + ys[k]) / 2;
  const HX = k => k === 0 || k === n ? g / 2 : (xs[k] - xs[k - 1] - cs) / 2;     // половина зазора на линии
  const HY = k => k === 0 || k === n ? g / 2 : (ys[k] - ys[k - 1] - cs) / 2;
  const f1 = x => Math.round(x * 10) / 10;
  // путь контура; ins > 0 — внутрь клеток на ins пикселей от их края
  const pathD = (loop, ins) => {
    const m = loop.length, d = [];
    for (let q = 0; q < m; q++) {
      const P = loop[q];
      let x = LX(P[0]), y = LY(P[1]);
      if (ins) {
        for (const [A, B] of [[loop[(q - 1 + m) % m], P], [P, loop[(q + 1) % m]]]) {
          const dx = Math.sign(B[0] - A[0]), dy = Math.sign(B[1] - A[1]), nx = -dy, ny = dx;
          const off = (dx === 0 ? HX(A[0]) : HY(A[1])) + ins;
          x += nx * off; y += ny * off;
        }
      }
      d.push((q ? 'L' : 'M') + f1(x) + ' ' + f1(y));
    }
    return d.join('') + 'Z';
  };
  let html = '';
  if (v.diag) html += `<line class="ovl-diag" x1="${f1(LX(0))}" y1="${f1(LY(0))}" x2="${f1(LX(n))}" y2="${f1(LY(n))}"/><line class="ovl-diag" x1="${f1(LX(n))}" y1="${f1(LY(0))}" x2="${f1(LX(0))}" y2="${f1(LY(n))}"/>`;
  if (v.hyper) [[1, 1], [1, 5], [5, 1], [5, 5]].forEach(([r0, c0]) => {
    const cells = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push((r0 + r) * n + c0 + c);
    for (const lp of loopsOf(cells, n)) html += `<path class="ovl-win" d="${pathD(lp, 0)}"/>`;
  });
  for (let rg = 0; rg < n; rg++) {
    const cells = [];
    for (let i = 0; i < G.N2; i++) if (geo.regions[i] === rg) cells.push(i);
    for (const lp of loopsOf(cells, n)) html += `<path class="ovl-reg" data-rg="${rg}" d="${pathD(lp, 0)}"/>`;
  }
  if (geo.cages.length) {
    const ins = Math.max(2, Math.round(cs * .07)), fs = Math.max(9, Math.round(cs * .27));
    geo.cages.forEach((cg, k) => {
      for (const lp of loopsOf(cg.cells, n)) html += `<path class="ovl-cage" data-cg="${k}" d="${pathD(lp, ins)}"/>`;
      const i0 = cg.cells[0], r = (i0 / n) | 0, c = i0 % n;
      html += `<text class="ovl-sum" x="${f1(xs[c] + ins + 1)}" y="${f1(ys[r] + ins + fs * .86)}" font-size="${fs}">${cg.sum}</text>`;
    });
  }
  ovl.setAttribute('width', S); ovl.setAttribute('height', S); ovl.setAttribute('viewBox', `0 0 ${S} ${S}`);
  ovl.innerHTML = html;
  regPaths = Array.from(ovl.querySelectorAll('.ovl-reg'));
  cagePaths = Array.from(ovl.querySelectorAll('.ovl-cage'));
}

/* ── Раскладка: квадратное поле наибольшего размера ── */
function layout() {
  if (screen !== 'game' || !G || !playEl.clientHeight) return;
  const W = playEl.clientWidth, H = playEl.clientHeight;
  const land = W > H * 1.1;
  playEl.classList.toggle('land', land);
  let side, cw = 0;
  if (land) {
    cw = Math.round(Math.max(220, Math.min(300, W - Math.min(H, 640) - 22)));
    ctrlEl.style.width = hudEl.style.width = cw + 'px';
    side = Math.min(H, W - cw - 22);
  } else {
    hudEl.style.width = '';
    ctrlEl.style.width = Math.min(W, 640) + 'px';
    side = Math.min(W, H - hudEl.offsetHeight - 10 - ctrlEl.offsetHeight);
  }
  side = Math.floor(Math.max(150, Math.min(side, 640)));
  boardEl.style.width = boardEl.style.height = side + 'px';
  if (!land) { cw = Math.min(W, Math.max(side, 300)); ctrlEl.style.width = cw + 'px'; }
  topEl.style.maxWidth = Math.max(300, land ? side + 22 + cw : Math.max(side, cw)) + 'px';
  placeCells(gridEl.clientWidth || side - 14);
  // подсказке можно вырасти вверх: в портрете — до низа поля, в альбоме — до верха HUD
  const cr = ctrlEl.getBoundingClientRect(), top = land ? hudEl.getBoundingClientRect().top : boardEl.getBoundingClientRect().bottom + 6;
  ctrlEl.style.setProperty('--hint-max', Math.max(cr.height, cr.bottom - top) + 'px');
  // всплывающие сообщения — в зазор между HUD и полем, если он есть (иначе — поверх HUD, как в наборе)
  const hb = hudEl.getBoundingClientRect().bottom, bt = boardEl.getBoundingClientRect().top;
  document.documentElement.style.setProperty('--toast-top', !land && bt - hb >= 50 ? Math.round((hb + bt) / 2 - 22) + 'px' : '');
  if (G.hint) placeHint();
}
// панель подсказки: обычно — в свободном месте под полем; если текст не влезает (маленький экран),
// панель поднимается над полем, но не закрывает клетку, о которой подсказка (иначе встаёт сверху)
function placeHint() {
  const panel = $('hint-panel'), ps = panel.style;
  panel.classList.remove('up'); ps.top = ps.height = ps.maxHeight = ps.minHeight = '';
  if (panel.hidden || !G || !G.hint || playEl.classList.contains('land')) return;
  const cr = ctrlEl.getBoundingClientRect(), pr = playEl.getBoundingClientRect();
  const room = cr.bottom - boardEl.getBoundingClientRect().bottom - 6;
  ps.minHeight = '0'; ps.maxHeight = 'none';
  const need = panel.offsetHeight;
  ps.minHeight = ps.maxHeight = '';
  if (need <= room) return;
  const h = Math.min(need, cr.bottom - pr.top - 4);
  const cell = cellEls[G.hint.target], t = cell ? cell.getBoundingClientRect() : null;
  const set = px => { ps.height = ps.maxHeight = Math.round(px) + 'px'; };
  if (!t || t.bottom + 4 <= cr.bottom - h) { set(h); return; }
  if (t.top - 4 >= pr.top + h) { panel.classList.add('up'); ps.top = Math.round(pr.top + 2 - cr.top) + 'px'; set(h); return; }
  set(Math.max(room, cr.bottom - t.bottom - 6));
}
let layoutRaf = 0;
const queueLayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); };
window.addEventListener('resize', queueLayout);
if (window.ResizeObserver) { const ro = new ResizeObserver(queueLayout); ro.observe(playEl); ro.observe(hudEl); }
if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueLayout);

/* ── Отрисовка состояния (DOM-клетки создаются один раз, здесь только классы и содержимое) ── */
function notesHTML(mask, hl, n) {
  let s = `<div class="nt ${n === 6 ? 'r2' : 'r3'}">`;
  for (let d = 1; d <= n; d++) s += mask & (1 << d) ? (d === hl ? `<i class="on">${d}</i>` : `<i>${d}</i>`) : '<i></i>';
  return s + '</div>';
}
function conflictMap() {
  const geo = G.P.geo, b = G.board, out = new Uint8Array(G.N2);
  for (let u = 0; u < geo.units.length; u++) {
    const seen = {};
    for (const i of geo.units[u]) { const v = b[i]; if (!v) continue; (seen[v] = seen[v] || []).push(i); }
    for (const v in seen) if (seen[v].length > 1) seen[v].forEach(i => { out[i] = 1; });
  }
  return out;
}
function isError(i) { return !!G.board[i] && !G.given[i] && G.board[i] !== G.P.sol[i]; }
function render() {
  if (!G) return;
  const { board, notes, P, n } = G, geo = P.geo;
  const s = G.sel, sv = s >= 0 && board[s] ? board[s] : G.lock;
  const instant = settings.check === 'instant' || !!G.duel;
  const peer = new Uint8Array(G.N2);
  if (s >= 0 && settings.peersHL) for (const j of geo.peers[s]) peer[j] = 1;
  const conf = settings.conflicts ? conflictMap() : null;
  const hl = G.hl, paper = isPaper();
  for (let i = 0; i < G.N2; i++) {
    const fl = G.flash && G.flash.i === i ? G.flash.d : 0;             // неверный ход в дуэли — цифра мелькает красным
    const d = cellEls[i], cl = d.classList, v = board[i] || fl, fixed = G.given[i] && !G.hinted[i];
    const err = (instant && isError(i)) || !!fl;
    const own = G.duel ? G.duel.own[i] : 0;
    cl.toggle('given', !!v && fixed);
    cl.toggle('hinted', !!v && !!G.hinted[i]);
    cl.toggle('user', !!v && !G.given[i] && !own);
    cl.toggle('o1', own === 1); cl.toggle('o2', own === 2);
    cl.toggle('err', err);
    cl.toggle('sel', i === s);
    cl.toggle('same', i !== s && !!sv && v === sv && settings.sameHL);
    cl.toggle('peer', peer[i] === 1);
    cl.toggle('conflict', !!conf && conf[i] === 1 && !err);
    cl.toggle('hu', !!hl && hl.unit[i] === 1);
    cl.toggle('hc', !!hl && hl.cells[i] === 1);
    cl.toggle('ht', !!hl && hl.target === i);
    const html = v ? (paper && (!fixed || fl) ? penDigit(v, i) : String(v)) : notes[i] ? (paper ? penNotes : notesHTML)(notes[i], sv, n) : '';
    if (html !== htmlCache[i]) { d.innerHTML = html; htmlCache[i] = html; }
    // для чтения с экрана: строка и столбец, цифра (исходная, ошибка) или заметки; выбранная клетка
    const aria = `Строка ${((i / n) | 0) + 1}, столбец ${i % n + 1}: ` + (v ? v + (fixed ? ', исходная' : err ? ', ошибка' : '') :
      notes[i] ? 'заметки ' + Array.from({ length: n }, (_, k) => k + 1).filter(k => notes[i] & (1 << k)).join(' ') : 'пусто') + '|' + (i === s);
    if (aria !== ariaCache[i]) {
      ariaCache[i] = aria;
      d.setAttribute('aria-label', aria.slice(0, aria.lastIndexOf('|')));
      d.setAttribute('aria-selected', String(i === s));
    }
  }
  if (s >= 0) gridEl.setAttribute('aria-activedescendant', 'c' + s); else gridEl.removeAttribute('aria-activedescendant');
  const selReg = s >= 0 ? geo.regions[s] : -1, selCage = s >= 0 && geo.cages.length ? geo.cageOf[s] : -1;
  regPaths.forEach(p => p.classList.toggle('on', +p.dataset.rg === selReg && !!geo.v.jigsaw));
  cagePaths.forEach(p => { const k = +p.dataset.cg; p.classList.toggle('on', k === selCage); p.classList.toggle('hu', !!hl && hl.cage === k); });
}

/* ── Цифры внизу, инструменты, HUD ── */
function buildPad() {
  const n = G.n;
  digitsEl.className = 'digits' + (n === 6 ? ' n6' : '');
  let html = '';
  for (let d = 1; d <= n; d++) html += `<button class="ku-key dg" data-n="${d}" aria-label="Цифра ${d}"><b>${d}</b><small>${n}</small></button>`;
  digitsEl.innerHTML = html;
}
function updatePad() {
  if (!G) return;
  const cnt = new Array(10).fill(0), instant = settings.check === 'instant' || !!G.duel;
  for (let i = 0; i < G.N2; i++) { const v = G.board[i]; if (v && (!instant || v === G.P.sol[i])) cnt[v]++; }
  if (G.lock && G.n - cnt[G.lock] <= 0) G.lock = 0;
  digitsEl.querySelectorAll('.dg').forEach(b => {
    const d = +b.dataset.n, left = G.n - cnt[d];
    b.lastElementChild.textContent = left > 0 ? left : '✓';
    b.disabled = G.over || (!!G.duel && !duelCanMove());
    b.classList.toggle('done', left <= 0);
    b.classList.toggle('gone', left <= 0 && settings.hideDone && !G.notesMode);
    b.classList.toggle('lock', G.lock === d);
  });
  ctrlEl.classList.toggle('notes', G.notesMode);
}
function updateTools() {
  if (!G) return;
  const off = G.over || !!G.duel;
  $('btn-undo').disabled = off || !G.undo.length;
  $('btn-redo').disabled = off || !G.redo.length;
  $('btn-erase').disabled = off;
  $('btn-notes').disabled = off;
  $('btn-auto').disabled = off;
  $('btn-hint').disabled = off;
  $('btn-notes').classList.toggle('on', G.notesMode);
  $('btn-notes').setAttribute('aria-pressed', String(G.notesMode));
  const hc = $('hint-count'); hc.hidden = !G.hints; hc.textContent = G.hints;
}
function buildHud() {
  hudEl.classList.toggle('duel', !!G.duel);
  if (G.duel) {
    hudEl.innerHTML = `<div class="ku-stat pl" id="hud-p1"><span id="hud-n1"></span><b id="hud-s1">0</b></div>` +
      `<div class="ku-stat"><span>Время</span><b id="hud-time">00:00</b></div>` +
      `<div class="ku-stat pl p2" id="hud-p2"><span id="hud-n2"></span><b id="hud-s2">0</b></div>`;
  } else {
    hudEl.innerHTML = `<div class="ku-stat" id="hud-tbox"><span>Время</span><b id="hud-time">00:00</b></div>` +
      `<div class="ku-stat bad"><span>Ошибки</span><b id="hud-mist">0</b></div>` +
      `<div class="ku-stat gold" id="hud-3"><span id="hud-3l"></span><b id="hud-3v"></b></div>`;
  }
  shownSec = -1;
}
function progressPct() {
  let tot = 0, ok = 0;
  for (let i = 0; i < G.N2; i++) if (!G.P.puz[i]) { tot++; if (G.board[i] === G.P.sol[i]) ok++; }
  return tot ? Math.round(ok / tot * 100) : 100;
}
function modeLabel() {
  if (!G) return '';
  if (G.duel) return G.duel.net ? 'ДУЭЛЬ ОНЛАЙН' : 'ДУЭЛЬ ВДВОЁМ';
  if (G.mode === 'daily') return 'СУДОКУ ДНЯ';
  if (G.mode === 'camp') return `ГЛАВА ${G.cfg.ch + 1} · УРОВЕНЬ ${G.cfg.lv + 1}`;
  return '';
}
function updateHUD() {
  if (!G) return;
  const vn = VMAP[G.P.vid].name.toUpperCase();
  $('game-title').textContent = `${vn} · ${DIFFS[G.P.diff].toUpperCase()}`;
  const ml = modeLabel();
  $('game-sub').textContent = (ml ? ml + ' · ' : '') + progressPct() + '%';
  if (G.duel) { updateDuelHud(); updateTimer(true); return; }
  $('hud-tbox').hidden = !settings.timer;
  const lim = limitOf();
  $('hud-mist').textContent = lim ? `${G.mistakes}/${lim}` : String(G.mistakes);
  const h3 = $('hud-3');
  if (G.mode === 'daily') { h3.className = 'ku-stat gold'; $('hud-3l').textContent = 'Серия'; $('hud-3v').textContent = '🔥 ' + dailyStreak(); }
  else if (G.mode === 'camp') { h3.className = 'ku-stat c2'; $('hud-3l').textContent = 'Уровень'; $('hud-3v').textContent = `${G.cfg.ch + 1}.${G.cfg.lv + 1}`; }
  else {
    h3.className = 'ku-stat gold'; $('hud-3l').textContent = 'Рекорд';
    const b = statOf(G.P.vid, G.P.diff).b;
    $('hud-3v').textContent = b ? fmt(b) : '—';
  }
  updateTimer(true);
}
function afterChange(noSave) {
  render(); updatePad(); updateTools(); updateHUD();
  if (!noSave) scheduleSave();
}
function fx(i, cls) { const d = cellEls[i]; if (!d) return; d.classList.remove(cls); void d.offsetWidth; d.classList.add(cls); }
function popStat(id) { const b = $(id); if (!b) return; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
gridEl.addEventListener('animationend', e => {
  const t = e.target;
  if (t.classList && t.classList.contains('cell')) t.classList.remove('pop', 'bad', 'flash', 'wave');
});

/* ── Ввод ── */
gridEl.addEventListener('pointerdown', e => {
  const d = e.target.closest('.cell');
  if (!d || !G) return;
  AudioSys.init();
  tapCell(+d.dataset.i);
});
digitsEl.addEventListener('click', e => {
  const b = e.target.closest('.dg');
  if (b) { AudioSys.init(); tapDigit(+b.dataset.n); }
});
// клик мышью по клавишам панели не забирает фокус (иначе Enter/пробел повторяют последнюю клавишу)
ctrlEl.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });

const canPlay = () => !!G && !G.over && !G.paused && !genBusy;
// действующий лимит ошибок (0 — без лимита): после «продолжить» — на одну больше за каждый раз
const limitOf = () => settings.check === 'instant' && settings.limit ? settings.limit + (G ? G.extra || 0 : 0) : 0;
function select(i) {
  if (!canPlay()) return;
  if (G.sel !== i) sfx.select();
  G.sel = i;
  render();
}
function tapCell(i) {
  if (!canPlay()) return;
  if (G.hint) closeHint();
  if (settings.input === 'digit' && G.lock && !G.duel) {
    G.sel = i;
    if (!G.given[i] && G.board[i] === G.lock && !G.notesMode) { erase(); return; }   // та же цифра — снять
    place(G.lock);
    return;
  }
  select(i);
}
function tapDigit(d) {
  if (!canPlay()) return;
  if (G.hint) closeHint();
  if (settings.input === 'digit' && !G.duel) {
    G.lock = G.lock === d ? 0 : d;
    sfx.select(); render(); updatePad();
    return;
  }
  place(d);
}

function pushUndo(cells) {
  G.undo.push(cells.map(j => [j, G.board[j], G.notes[j]]));
  if (G.undo.length > 500) G.undo.shift();
  G.redo = [];                                            // новый ход — возвращать больше нечего
}
// цифра d в выбранную клетку (asNote — заметка)
function place(d, asNote) {
  if (!canPlay()) return;
  if (G.duel && !G.duel.net && performance.now() < (G.duel.cool || 0)) return;   // двойной тап сразу после хода — мимо
  const i = G.sel;
  if (i < 0) { toast('Сначала выберите клетку'); return; }
  if (G.duel) { duelMove(i, d); return; }
  if (G.given[i] || d < 1 || d > G.n) return;
  const geo = G.P.geo, bit = 1 << d;
  if (asNote || G.notesMode) {
    if (G.board[i]) return;
    pushUndo([i]);
    G.notes[i] ^= bit;
    sfx.note();
    afterChange();
    return;
  }
  if (G.board[i] === d) return;
  const correct = d === G.P.sol[i], instant = settings.check === 'instant';
  const clear = settings.autoClear && (correct || !instant);
  const touched = [i];
  if (clear) for (const j of geo.peers[i]) if (G.notes[j] & bit) touched.push(j);
  pushUndo(touched);
  G.board[i] = d; G.notes[i] = 0;
  if (clear) for (const j of geo.peers[i]) G.notes[j] &= ~bit;
  if (instant && !correct) {
    G.mistakes++;
    sfx.error(); buzz(60);
    fx(i, 'bad'); popStat('hud-mist');
    afterChange();
    const lim = limitOf();
    if (lim && G.mistakes >= lim) lose();
    return;
  }
  sfx.place();
  fx(i, 'pop');
  if (correct) waveUnits(i);
  afterChange();
  checkFull();
}
// заполненные верно области (строка, столбец, блок, …) — «волна» по их клеткам
function waveUnits(i) {
  const geo = G.P.geo;
  let any = false;
  for (const u of geo.cellUnits[i]) {
    const cells = geo.units[u];
    if (cells.length < 2 || !Array.from(cells).every(j => G.board[j] === G.P.sol[j])) continue;
    any = true;
    Array.from(cells).forEach((j, k) => { cellEls[j].style.setProperty('--dl', (k * .03).toFixed(2) + 's'); fx(j, 'wave'); });
  }
  if (any) sfx.unit();
}
function erase() {
  if (!canPlay() || G.duel) return;
  const i = G.sel;
  if (i < 0 || G.given[i] || (!G.board[i] && !G.notes[i])) return;
  pushUndo([i]);
  G.board[i] = 0; G.notes[i] = 0;
  sfx.erase();
  afterChange();
}
function undo() { stepHistory('undo', 'redo'); }
function redo() { stepHistory('redo', 'undo'); }
// шаг по истории: взять последнюю запись из одной стопки, а нынешнее состояние тех же клеток положить в другую
function stepHistory(from, to) {
  if (!canPlay() || G.duel || !G[from].length) return;
  if (G.hint) closeHint(true);
  const a = G[from].pop();
  G[to].push(a.map(([j]) => [j, G.board[j], G.notes[j]]));
  for (const [j, v, nt] of a) { if (!G.given[j]) G.board[j] = v; G.notes[j] = nt; }
  G.sel = a[0][0];
  sfx.erase();
  afterChange();
}
// очистить поле: стереть свои цифры и заметки (подсказанные остаются); время, ошибки и подсказки сохраняются,
// стирание — один шаг отмены
function clearBoard() {
  if (!G || G.duel || G.over) return;
  const changed = [];
  for (let i = 0; i < G.N2; i++) if (!G.given[i] && (G.board[i] || G.notes[i])) changed.push(i);
  if (!changed.length) { toast('Поле уже чистое'); return; }
  pushUndo(changed);
  for (const i of changed) { G.board[i] = 0; G.notes[i] = 0; }
  G.sel = -1; G.lock = 0;
  sfx.erase();
  afterChange();
}
function toggleNotes() {
  if (!canPlay() || G.duel) return;
  G.notesMode = !G.notesMode;
  sfx.note();
  updateTools(); updatePad();
}
// автозаметки: все кандидаты в пустых клетках
function autoNotes() {
  if (!canPlay() || G.duel) return;
  const instant = settings.check === 'instant';
  const b = Uint8Array.from(G.board, (v, i) => (instant && isError(i)) ? 0 : v);
  const cand = E.candidates(G.P, b), changed = [];
  for (let i = 0; i < G.N2; i++) if (!G.board[i] && G.notes[i] !== cand[i]) changed.push(i);
  if (!changed.length) { toast('Заметки уже расставлены'); return; }
  pushUndo(changed);
  for (const i of changed) G.notes[i] = cand[i];
  sfx.hint();
  toast('Расставлены все возможные кандидаты');
  afterChange();
}
function checkFull() {
  if (G.board.some(v => !v)) return;
  if (G.board.every((v, i) => v === G.P.sol[i])) { win(); return; }
  G.checks++; G.mistakes++;
  sfx.error(); buzz(80);
  boardEl.classList.remove('shake'); void boardEl.offsetWidth; boardEl.classList.add('shake');
  toast('Поле заполнено, но есть ошибки — подсказка покажет, где', 'bad', 3200);
  afterChange();
}

/* ── Подсказка с объяснением ── */
function hintCells(list) { const a = new Uint8Array(G.N2); (list || []).forEach(i => { a[i] = 1; }); return a; }
function showHint() {
  if (!canPlay() || G.duel) return;
  closeHint(true);
  const geo = G.P.geo;
  // в режиме «не проверять» сначала — неверные цифры на поле
  if (settings.check === 'off') {
    const wrong = [];
    for (let i = 0; i < G.N2; i++) if (isError(i)) wrong.push(i);
    if (wrong.length) {
      const t = wrong.includes(G.sel) ? G.sel : wrong[0];
      G.hints++;
      openHint({ kind: 'error', target: t, title: 'Здесь ошибка', tier: '',
                 html: `<p>Цифра <b>${G.board[t]}</b> в выделенной клетке не подходит${wrong.length > 1 ? ` (а всего неверных цифр на поле: ${wrong.length})` : ''}. Сотрите её — и продолжайте.</p>`,
                 btn: 'Стереть' });
      return;
    }
  }
  const b = Uint8Array.from(G.board, (v, i) => (v && v === G.P.sol[i]) ? v : 0);
  const h = E.hint(G.P, b, G.sel >= 0 && !G.board[G.sel] ? G.sel : -1);
  G.hints++;
  if (!h.step) {
    // логикой дальше не пройти (бывает в киллере): открыть клетку
    let t = G.sel >= 0 && !G.board[G.sel] ? G.sel : -1;
    if (t < 0) {
      const cand = E.candidates(G.P, b);
      let best = 99;
      for (let i = 0; i < G.N2; i++) if (!b[i]) { const c = popcount(cand[i]); if (c < best) { best = c; t = i; } }
    }
    openHint({ kind: 'reveal', target: t, place: [t, G.P.sol[t]], title: 'Откроем клетку', tier: 'сложная позиция',
               html: '<p>Дальше простыми приёмами не пройти — нужна длинная цепочка рассуждений. Откроем одну клетку, и решение снова пойдёт.</p>',
               btn: `Открыть ${G.P.sol[t]}` });
    return;
  }
  const st = h.step, [t, d] = st.place;
  const last = h.pre.length ? h.pre[h.pre.length - 1] : null;
  const unitCells = [];
  for (const u of (last ? last.units : st.units)) for (const i of geo.units[u]) unitCells.push(i);
  for (const u of st.units) for (const i of geo.units[u]) unitCells.push(i);
  const patt = last ? last.cells : [];
  let html = '';
  if (h.pre.length) {
    const names = h.pre.map(e => E.TECH[e.t].name), n = h.pre.length;
    html += `<p class="pre">Сначала — исключения${n > 2 ? ` (${n} ${plural(n, 'шаг', 'шага', 'шагов')}, ниже — последние)` : ''}: <b>${esc(uniq(names).join(', '))}</b>.</p>`;
    h.pre.slice(-2).forEach(e => {
      const nm = E.TECH[e.t].name, own = e.text.toLowerCase().startsWith(nm.toLowerCase());
      html += `<p class="pre">${own ? '' : `<b>${esc(nm)}.</b> `}${esc(e.text)}</p>`;
    });
  }
  html += `<p>${esc(st.text)}</p>`;
  const cage = st.units.map(u => geo.kinds[u] === 'cage' ? geo.idx[u] : -1).find(x => x >= 0);
  openHint({ kind: 'logic', target: t, place: [t, d], title: E.TECH[(last || st).t].name, tier: E.TIER_NAMES[h.tier],
             unit: unitCells, cells: patt, cage: cage === undefined ? -1 : cage, html, btn: `Поставить ${d}` });
}
const uniq = a => a.filter((x, i) => a.indexOf(x) === i);
const plural = (n, one, few, many) => { const a = n % 100, b = n % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
const popcount = m => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
function openHint(h) {
  G.hint = h;
  G.hl = { unit: hintCells(h.unit), cells: hintCells(h.cells), target: h.target, cage: h.cage === undefined ? -1 : h.cage };
  G.sel = h.target;
  $('hint-title').textContent = h.title;
  $('hint-tier').textContent = h.tier || '';
  $('hint-tier').hidden = !h.tier;
  $('hint-body').innerHTML = h.html;
  $('hint-apply').textContent = h.btn;
  $('hint-panel').hidden = false;
  sfx.hint();
  afterChange();
  placeHint();
}
function closeHint(silent) {
  $('hint-panel').hidden = true;
  placeHint();
  if (!G) return;
  G.hint = null; G.hl = null;
  if (!silent) render();
}
function applyHint() {
  const h = G && G.hint;
  if (!h || !canPlay()) return;
  closeHint(true);
  if (h.kind === 'error') { G.sel = h.target; erase(); return; }
  const [t, d] = h.place, bit = 1 << d;
  G.board[t] = d; G.notes[t] = 0; G.hinted[t] = 1; G.given[t] = 1;
  for (const j of G.P.geo.peers[t]) G.notes[j] &= ~bit;
  // клетка закреплена — убрать её из истории отмены
  for (const a of G.undo) for (let q = a.length - 1; q >= 0; q--) if (a[q][0] === t) a.splice(q, 1);
  G.undo = G.undo.filter(a => a.length);
  G.redo = [];
  G.sel = t;
  sfx.place(); fx(t, 'flash');
  waveUnits(t);
  afterChange();
  checkFull();
}
$('hint-apply').onclick = () => applyHint();
$('hint-close').onclick = $('hint-x').onclick = () => closeHint();

/* ── Конец партии ── */
function starsFor(sec) {
  const par = parOf(G.P.vid, G.P.diff);
  if (G.mistakes === 0 && G.hints === 0 && sec <= par) return 3;
  if (G.mistakes <= 1 && G.hints <= 1 && sec <= par * 1.5) return 2;
  return 1;
}
function scoreFor(sec) {
  const par = parOf(G.P.vid, G.P.diff);
  let s = BASE[G.P.diff] * VMAP[G.P.vid].mult;
  s *= sec <= par ? 1 + 0.5 * (1 - sec / par) : Math.max(0.5, par / sec);
  s *= Math.max(0.2, 1 - 0.1 * G.mistakes - 0.15 * G.hints);
  return Math.max(10, Math.round(s));
}
let endTimer = 0, starTimers = [];
function finishGame() {
  G.over = true; G.paused = false;
  closeHint(true);
  syncClock();
  clearTimeout(saveTimer);
  if (!G.duel) store.del(KEYS.save);
}
function win() {
  finishGame();
  const sec = secs(), stars = starsFor(sec), score = scoreFor(sec);
  const st = statOf(G.P.vid, G.P.diff), rep = !!G.cfg.replay;
  // повтор уже решённой головоломки (ответ известен) — не в статистику и не за полные очки
  const newBest = !rep && !!st.b && sec < st.b;
  if (!rep) { st.w++; st.t += sec; st.b = st.b ? Math.min(st.b, sec) : sec; st.s++; st.bs = Math.max(st.bs, st.s); }
  let award = rep ? 0 : score, campNew = false;
  if (G.mode === 'daily') {
    const k = G.cfg.date;
    if (!stats.daily.days[k]) { stats.daily.days[k] = { t: sec, m: G.mistakes, h: G.hints, sc: score }; stats.daily.best = Math.max(stats.daily.best, dailyStreak()); }
    else award = 0;
    if (sent.daily[k]) award = 0;
    else if (award > 0) { sent.daily[k] = 1; saveSent(); }
  } else if (G.mode === 'camp') {
    const k = G.cfg.ch + '-' + G.cfg.lv, r = camp[k], prev = r ? r.sc || 0 : 0;
    campNew = !r;
    award = Math.max(0, score - Math.max(prev, sent.camp[k] || 0));   // за повтор — только прирост к лучшему (и к уже отправленному)
    if (award > 0) { sent.camp[k] = Math.max(sent.camp[k] || 0, score); saveSent(); }
    camp[k] = { s: Math.max(r ? r.s : 0, stars), t: r && r.t ? Math.min(r.t, sec) : sec, sc: Math.max(prev, score) };
    saveCamp();
  }
  stats.score += award;
  saveStats();
  // рекорд платформы — время; с подсказками — без рекорда; повтор уже решённой — просто партия
  if (!G.cfg.told) KuArcade.finish(rep ? 'done' : 'win', rep || G.hints ? {} : { score: sec, lower: true, mode: labelOf(G.P.vid, G.P.diff) });
  G.cfg.told = 1;
  sfx.win();
  G.sel = -1;
  render(); updatePad(); updateTools(); updateHUD();
  cellEls.forEach((d, i) => { d.style.setProperty('--dl', ((((i / G.n) | 0) + i % G.n) * .035).toFixed(3) + 's'); d.classList.add('win'); });
  clearTimeout(endTimer);
  endTimer = setTimeout(() => showWin({ sec, stars, score, award, rep, newBest, best: st.b, campNew }), 950);
}
function showWin(o) {
  const st = $('win-stars').children;
  starTimers.forEach(clearTimeout); starTimers = [];
  for (let k = 0; k < 3; k++) {
    st[k].classList.remove('lit');
    if (k < o.stars) starTimers.push(setTimeout(() => st[k].classList.add('lit'), 250 + k * 250));
  }
  $('win-title').textContent = G.mode === 'daily' ? 'СУДОКУ ДНЯ РЕШЕНО!' : G.mode === 'camp' ? `УРОВЕНЬ ${G.cfg.ch + 1}.${G.cfg.lv + 1} ПРОЙДЕН!` : 'РЕШЕНО!';
  $('win-best').hidden = !o.newBest;
  $('win-score').textContent = '+' + o.award;
  const rows = [['Версия', labelOf(G.P.vid, G.P.diff)], ['Время', fmt(o.sec) + ` (норматив ${fmt(parOf(G.P.vid, G.P.diff))})`],
                ['Ошибки', G.mistakes], ['Подсказки', G.hints]];
  if (o.best) rows.push(['Лучшее время', fmt(o.best)]);
  const note = $('win-note');
  note.hidden = !o.rep && o.award === o.score;
  note.textContent = G.mode === 'camp' ? (o.award ? `Повтор уровня: очки — только за улучшение (результат ${o.score}).` : `Повтор уровня: очки начисляются только за улучшение лучшего результата.`)
                                        : 'Повтор решённой головоломки — без очков.';
  if (G.mode === 'daily') rows.push(['Серия', '🔥 ' + dailyStreak() + ' дн.']);
  $('win-stats').innerHTML = rowsHTML(rows);
  const nextLv = G.mode === 'camp' ? nextLevel(G.cfg.ch, G.cfg.lv) : null;
  $('win-next').hidden = !nextLv;
  $('win-again').hidden = G.mode === 'daily';
  $('win-again').textContent = G.mode === 'camp' ? '🔄 Пройти ещё раз' : '🧩 Новая головоломка';
  $('win-again').className = 'ku-btn' + (nextLv ? '' : ' primary');
  open('ov-win');
}
function lose() {
  finishGame();
  if (!G.cfg.told && secs() > 20) { G.cfg.told = 1; KuArcade.finish('loss'); }     // продолжит после лимита — второй раз не считаем
  sfx.lose(); buzz(200);
  const st = statOf(G.P.vid, G.P.diff); st.s = 0; saveStats();
  boardEl.classList.remove('shake'); void boardEl.offsetWidth; boardEl.classList.add('shake');
  render(); updatePad(); updateTools(); updateHUD();
  clearTimeout(endTimer);
  endTimer = setTimeout(() => {
    $('lose-sub').textContent = `Ошибок: ${G.mistakes} из ${limitOf()} допустимых. Можно продолжить — неверные цифры уберём, а лимит вырастет на одну ошибку (каждая ошибка снижает очки).`;
    $('lose-stats').innerHTML = rowsHTML([['Версия', labelOf(G.P.vid, G.P.diff)], ['Время', fmt(secs())], ['Заполнено', progressPct() + '%']]);
    $('lose-new').hidden = G.mode !== 'normal';
    open('ov-lose');
  }, 700);
}

// продолжить после лимита ошибок: неверные цифры убираются, в запасе — ещё одна ошибка
function continueAfterLose() {
  if (!G || !G.over || G.duel) return;
  clearTimeout(endTimer);
  for (let i = 0; i < G.N2; i++) if (isError(i)) G.board[i] = 0;
  G.redo = [];
  G.extra = Math.max((G.extra || 0) + 1, G.mistakes + 1 - (settings.limit || 0));   // лимит — на одну ошибку больше сделанных
  G.over = false; G.paused = false;
  close('ov-lose');
  afterChange();
  syncClock();
  saveNow();
}

/* ── Автосохранение партии (кроме дуэли) ── */
let saveTimer = 0;
function saveNow() {
  clearTimeout(saveTimer);
  if (!G || G.over || G.duel || genBusy) return;
  store.set(KEYS.save, {
    v: 2, mode: G.mode, date: G.cfg.date || null, ch: G.cfg.ch, lv: G.cfg.lv, p: G.packed,
    b: Array.from(G.board).join(''), n: Array.from(G.notes), h: Array.from(G.hinted).join(''),
    m: G.mistakes, hc: G.hints, c: G.checks, x: G.extra || 0, r: G.cfg.replay ? 1 : 0, tl: G.cfg.told ? 1 : 0, t: Math.round(clock.ms())
  });
}
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
function loadSave() {
  const s = store.get(KEYS.save, null);
  try {
    if (!s || s.v !== 2 || !['normal', 'daily', 'camp'].includes(s.mode)) return null;
    const P = E.load(s.p), N2 = P.N2;
    const dig = x => typeof x === 'string' && x.length === N2 && /^[0-9]+$/.test(x);
    if (!dig(s.b) || typeof s.h !== 'string' || !new RegExp('^[01]{' + N2 + '}$').test(s.h)) return null;
    const board = Uint8Array.from(s.b, Number), hinted = Uint8Array.from(s.h, Number);
    for (let i = 0; i < N2; i++) {
      if (board[i] > P.n) return null;
      if ((P.puz[i] || hinted[i]) && board[i] !== P.sol[i]) return null;
    }
    if (!Array.isArray(s.n) || s.n.length !== N2 || s.n.some(x => !Number.isInteger(x) || x < 0 || x > 1023)) return null;
    if (!Number.isInteger(s.m) || s.m < 0 || !Number.isInteger(s.hc) || s.hc < 0 || !(Number.isFinite(s.t) && s.t >= 0)) return null;
    if (board.every((v, i) => v === P.sol[i])) return null;
    if (s.mode === 'daily' && !(typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date))) return null;
    if (s.mode === 'camp' && !(Number.isInteger(s.ch) && s.ch >= 0 && s.ch < 6 && Number.isInteger(s.lv) && s.lv >= 0 && s.lv < 8)) return null;
    const nm = (1 << (P.n + 1)) - 2;
    return { mode: s.mode, date: s.date, ch: s.ch, lv: s.lv, p: s.p, P, board, hinted, notes: Uint16Array.from(s.n, x => x & nm),
             m: s.m, h: s.hc, c: s.c | 0, x: Math.max(0, Math.min(99, s.x | 0)), replay: s.r === 1, told: s.tl === 1, t: s.t };
  } catch (e) { return null; }
}
