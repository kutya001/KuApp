'use strict';
/* ═══════════════════════════════════════════════════════════════
 * СОРТИРОВКА ЦВЕТОВ — движок: правила переливания, решатель (A*),
 * генератор уровней по зерну, параметры кампании и головоломки дня.
 * Без DOM: тот же файл проверяется в Node (tests/*.js).
 * ═════════════════════════════════════════════════════════════ */
const WSE = (() => {

/* ── ГПСЧ: строка → 32-битное зерно → mulberry32 (одинаково во всех браузерах) ── */
function hashStr(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ (h2 >>> 3)) >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rint = (r, n) => Math.floor(r() * n);

/* ═══ Правила ═══
 * Позиция P = { cap, tubes: [[цвет, …] снизу вверх], hid: [сколько нижних порций скрыто «?»] }.
 * Переливают верхний слой — все подряд идущие сверху порции одного цвета, сколько влезет —
 * в пустую пробирку или на тот же цвет. Скрытая порция открывается, когда оказывается наверху
 * (перелитые порции всегда видны). Решено: каждая пробирка пуста или полна одним цветом. */
function runLen(t) {
  const n = t.length;
  if (!n) return 0;
  let k = n - 1;
  while (k > 0 && t[k - 1] === t[n - 1]) k--;
  return n - k;
}
const isComplete = (t, cap) => t.length === cap && runLen(t) === cap;
const isSolved = P => P.tubes.every(t => t.length === 0 || isComplete(t, P.cap));

// Почему нельзя перелить: '' — можно; иначе код причины (для понятной реакции интерфейса)
function pourBlock(P, f, to) {
  if (f === to) return 'same';
  const a = P.tubes[f], b = P.tubes[to];
  if (!a || !b) return 'bad';
  if (!a.length) return 'empty';
  if (b.length >= P.cap) return 'full';
  if (b.length && b[b.length - 1] !== a[a.length - 1]) return 'color';
  return '';
}
// Сколько порций перельётся (0 — ход невозможен)
function pourAmount(P, f, to) {
  if (pourBlock(P, f, to)) return 0;
  return Math.min(runLen(P.tubes[f]), P.cap - P.tubes[to].length);
}
// Перелить; возвращает число перелитых порций (0 — ход невозможен, позиция не меняется)
function pour(P, f, to) {
  const k = pourAmount(P, f, to);
  if (!k) return 0;
  const a = P.tubes[f], b = P.tubes[to];
  for (let i = 0; i < k; i++) b.push(a.pop());
  if (P.hid) {
    // открылась новая верхняя порция источника; перелитые скрытые порции тоже стали видны
    P.hid[f] = Math.max(0, Math.min(P.hid[f], a.length - 1));
  }
  return k;
}
const clonePos = P => ({ cap: P.cap, tubes: P.tubes.map(t => t.slice()), hid: P.hid ? P.hid.slice() : P.tubes.map(() => 0) });
// Добавить пустую пробирку (помощь «+ пробирка»)
function addTube(P) { P.tubes.push([]); if (P.hid) P.hid.push(0); return P.tubes.length - 1; }

/* ═══ Решатель ═══
 * A* по позициям; пробирки взаимозаменяемы, поэтому ключ позиции — отсортированный набор пробирок.
 * Отсечения (не меняют ни решаемость, ни длину лучшего решения):
 *   • из собранной пробирки не льём (её цвет весь в ней — лить можно только в пустую, это пустой ход);
 *   • однородную пробирку в пустую не льём (получится та же позиция с переставленными пробирками);
 *   • из нескольких пустых пробирок рассматриваем только одну.
 * Эвристика h (допустимая и монотонная): каждый ход перемещает часть ровно одного «блока» (подряд
 * идущих порций одного цвета) и за ход h уменьшается не больше чем на 1:
 *   h = Σ (блоков в пробирке − 1)  — блок, лежащий на другом цвете, обязан сдвинуться хотя бы раз;
 *     + Σ по цветам (пробирок с этим цветом на дне − 1) — в конце цвет живёт в одной пробирке.
 * Значит, A* с h даёт минимальное число ходов. Для больших позиций — взвешенный A* (f = g + w·h):
 * решение не длиннее w × минимума, найти его гораздо быстрее. Поиск возобновляемый (step) —
 * в интерфейсе он идёт кусками по несколько миллисекунд и не подвешивает телефон. */
const CH0 = 97;    // цвет i ↔ символ 'a' + i
const tubesToStr = tubes => tubes.map(t => t.map(c => String.fromCharCode(CH0 + c)).join(''));

function strRun(s) {
  const n = s.length;
  if (!n) return 0;
  const c = s.charCodeAt(n - 1);
  let k = n - 1;
  while (k > 0 && s.charCodeAt(k - 1) === c) k--;
  return n - k;
}
function heur(st, nColors) {
  let h = 0;
  const bottoms = new Uint8Array(nColors + 1);
  for (let i = 0; i < st.length; i++) {
    const s = st[i], n = s.length;
    if (!n) continue;
    for (let k = 1; k < n; k++) if (s.charCodeAt(k) !== s.charCodeAt(k - 1)) h++;
    const b = s.charCodeAt(0) - CH0;
    if (bottoms[b]++) h++;
  }
  return h;
}
function strSolved(st, cap) {
  for (let i = 0; i < st.length; i++) {
    const s = st[i];
    if (s.length && (s.length !== cap || strRun(s) !== cap)) return false;
  }
  return true;
}
const keyOf = st => st.slice().sort().join(',');

// Все полезные ходы из позиции (строки пробирок): [from, to, amount, merges]
function strMoves(st, cap) {
  const out = [];
  for (let f = 0; f < st.length; f++) {
    const s = st[f], n = s.length;
    if (!n) continue;
    const r = strRun(s);
    if (r === cap) continue;                       // собранная пробирка
    const c = s.charCodeAt(n - 1), uniform = r === n;
    let emptySeen = false;
    for (let t = 0; t < st.length; t++) {
      if (t === f) continue;
      const d = st[t], m = d.length;
      if (m >= cap) continue;
      if (!m) {
        if (uniform || emptySeen) continue;
        emptySeen = true;
        out.push([f, t, r, 0]);
      } else if (d.charCodeAt(m - 1) === c) {
        out.push([f, t, Math.min(r, cap - m), 1]);
      }
    }
  }
  return out;
}
function strApply(st, f, t, k) {
  const out = st.slice();
  const s = st[f];
  out[f] = s.slice(0, s.length - k);
  out[t] = st[t] + s.slice(s.length - k);
  return out;
}

// Двоичная куча по приоритету (меньше — раньше)
class Heap {
  constructor() { this.a = []; this.p = []; }
  get size() { return this.a.length; }
  push(x, pr) {
    const a = this.a, p = this.p;
    let i = a.length;
    a.push(x); p.push(pr);
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (p[j] <= pr) break;
      a[i] = a[j]; p[i] = p[j]; i = j;
    }
    a[i] = x; p[i] = pr;
  }
  pop() {
    const a = this.a, p = this.p, top = a[0];
    const x = a.pop(), pr = p.pop(), n = a.length;
    if (n) {
      let i = 0;
      for (;;) {
        let l = 2 * i + 1;
        if (l >= n) break;
        if (l + 1 < n && p[l + 1] < p[l]) l++;
        if (p[l] >= pr) break;
        a[i] = a[l]; p[i] = p[l]; i = l;
      }
      a[i] = x; p[i] = pr;
    }
    return top;
  }
}

/* Возобновляемый поиск.
 *   new Search(tubes, cap, { w: 1, limit: 200000 })
 *   s.step(n) — развернуть не больше n позиций; s.status: 'run' | 'solved' | 'unsolvable' | 'limit'
 *   s.path — ходы [[from, to], …] (индексы пробирок исходной позиции), s.optimal — доказанный минимум.
 * Узел хранит только ключ позиции (пробирки по порядку сортировки) и ход как «содержимое откуда →
 * содержимое куда»; ходы в индексах исходной позиции восстанавливаются в конце (memory-friendly). */
class Search {
  constructor(tubes, cap, o) {
    o = o || {};
    this.cap = cap;
    this.w = o.w || 1;
    this.limit = o.limit || 200000;
    this.nodes = 0;
    this.status = 'run';
    this.path = null;
    this.optimal = false;
    this.start = tubesToStr(tubes);
    let nc = 0;
    for (const t of tubes) for (const c of t) nc = Math.max(nc, c + 1);
    this.nc = nc;
    const k0 = keyOf(this.start);
    this.K = [k0]; this.G = [0]; this.PA = [-1]; this.MF = [null]; this.MT = [null];
    this.best = new Map([[k0, 0]]);
    this.open = new Heap();
    this.h0 = heur(this.start, nc);
    // приоритет: f = g + w·h, при равенстве — глубже (быстрее доходим до цели среди равных f)
    this.open.push(0, this.prio(0, this.h0));
  }
  prio(g, h) { return (g + this.w * h) * 1024 - g; }
  step(n) {
    if (this.status !== 'run') return this.status;
    const K = this.K, G = this.G, cap = this.cap, open = this.open, best = this.best;
    while (n-- > 0) {
      if (!open.size) { this.status = 'unsolvable'; return this.status; }
      const id = open.pop(), g = G[id];
      if (best.get(K[id]) < g) continue;                   // устаревшая запись в куче
      const st = K[id].split(',');
      if (strSolved(st, cap)) { this.finish(id); return this.status; }
      if (++this.nodes > this.limit) { this.status = 'limit'; return this.status; }
      const mv = strMoves(st, cap);
      for (let i = 0; i < mv.length; i++) {
        const m = mv[i], ns = strApply(st, m[0], m[1], m[2]), key = keyOf(ns);
        const og = best.get(key);
        if (og !== undefined && og <= g + 1) continue;
        best.set(key, g + 1);
        const nid = K.length;
        K.push(key); G.push(g + 1); this.PA.push(id); this.MF.push(st[m[0]]); this.MT.push(st[m[1]]);
        open.push(nid, this.prio(g + 1, heur(ns, this.nc)));
      }
    }
    return this.status;
  }
  finish(id) {
    const chain = [];
    for (let i = id; this.PA[i] >= 0; i = this.PA[i]) chain.push(i);
    chain.reverse();
    // переигрываем на исходной расстановке: «откуда/куда» — любые пробирки с таким содержимым
    let st = this.start.slice();
    const path = [];
    for (const i of chain) {
      const f = st.indexOf(this.MF[i]);
      let t = -1;
      for (let j = 0; j < st.length; j++) if (j !== f && st[j] === this.MT[i]) { t = j; break; }
      const k = Math.min(strRun(st[f]), this.cap - st[t].length);
      st = strApply(st, f, t, k);
      path.push([f, t]);
    }
    this.path = path;
    this.status = 'solved';
    this.optimal = this.w === 1;
  }
  run() { while (this.status === 'run') this.step(1e9); return this; }
}

/* Решить позицию: точный A* в пределах limit; если не уложился — взвешенный A* (w = 1,5 и 3),
 * берём кратчайшее из найденных решений (optimal = false). Генератор-итератор: yield — место, где
 * интерфейс может отдать управление браузеру; runSync — прогнать целиком (Node, тесты). */
function* solveIter(tubes, cap, o) {
  o = o || {};
  const slice = o.slice || 1500;
  const s = new Search(tubes, cap, { w: 1, limit: o.limit || 60000 });
  while (s.step(slice) === 'run') yield;
  if (s.status !== 'limit') return { status: s.status, path: s.path, optimal: s.optimal, nodes: s.nodes, h0: s.h0 };
  let best = null, nodes = s.nodes;
  for (const w of o.weights || [1.5, 3]) {
    const t = new Search(tubes, cap, { w, limit: o.wlimit || 60000 });
    while (t.step(slice) === 'run') yield;
    nodes += t.nodes;
    if (t.status === 'unsolvable') return { status: 'unsolvable', path: null, optimal: false, nodes, h0: s.h0 };
    if (t.status === 'solved' && (!best || t.path.length < best.length)) best = t.path;
  }
  return { status: best ? 'solved' : 'limit', path: best, optimal: false, nodes, h0: s.h0 };
}
function runSync(it) {
  for (;;) { const x = it.next(); if (x.done) return x.value; }
}
const solve = (tubes, cap, o) => runSync(solveIter(tubes, cap, o));

/* ═══ Генератор уровней ═══
 * Параметры уровня — строка «цветов/вместимость/пустых[s|a]»: s — часть нижних слоёв скрыта «?»,
 * a — скрыто всё, кроме верхних порций. Раскладка — случайная перетасовка по зерну; решатель
 * отбрасывает нерешаемые (с одной пустой пробиркой таких большинство) и даёт минимум ходов.
 * Сложность внутри одних параметров сильно гуляет, поэтому из K кандидатов выбираем по
 * «ловушечности»: сколько из 24 партий жадного полуслучайного игрока заходят в тупик.
 * В начале главы берём кандидата полегче, к концу — потруднее: рост плавный, без выбросов.
 * Всё на целых числах и одном ГПСЧ — уровень N одинаков на любом устройстве. */
const NCOLORS = 12;     // цветов в палитре (первые 8 — самые различимые неоновые)
const NEON = 8;

function parseSpec(str) {
  const m = /^(\d{1,2})\/([45])\/([12])([sa]?)$/.exec(String(str));
  if (!m) return null;
  const p = { colors: +m[1], cap: +m[2], empty: +m[3], hidden: m[4] === 'a' ? 2 : m[4] === 's' ? 1 : 0 };
  return p.colors >= 2 && p.colors <= maxColors(p.cap, p.empty) ? p : null;
}
const specStr = p => p.colors + '/' + p.cap + '/' + p.empty + (p.hidden === 2 ? 'a' : p.hidden === 1 ? 's' : '');
// сколько цветов допускаем: пробирок не больше 14; с одной пустой больше почти не бывает решаемых
function maxColors(cap, empty) { return empty === 1 ? (cap === 4 ? 7 : 5) : (cap === 4 ? 12 : 11); }

// Одна случайная раскладка (решаемость не проверяется)
function shuffleLayout(p, r) {
  // цвета: до 8 — случайные из неоновых, дальше — белый, коричневый, серый, бордовый по порядку
  const neon = [];
  for (let i = 0; i < NEON; i++) neon.push(i);
  for (let i = NEON - 1; i > 0; i--) { const j = rint(r, i + 1); const x = neon[i]; neon[i] = neon[j]; neon[j] = x; }
  const cols = neon.slice(0, Math.min(p.colors, NEON));
  for (let c = NEON; cols.length < p.colors; c++) cols.push(c);
  const pool = [];
  for (const c of cols) for (let i = 0; i < p.cap; i++) pool.push(c);
  let tubes;
  for (let guard = 0; ; guard++) {
    for (let i = pool.length - 1; i > 0; i--) { const j = rint(r, i + 1); const x = pool[i]; pool[i] = pool[j]; pool[j] = x; }
    tubes = [];
    for (let t = 0; t < p.colors; t++) tubes.push(pool.slice(t * p.cap, (t + 1) * p.cap));
    // без готовых и почти готовых пробирок: самый длинный слой — не больше cap − 2 порций
    let ok = true;
    for (const t of tubes) {
      let run = 1;
      for (let i = 1; i < t.length && ok; i++) { run = t[i] === t[i - 1] ? run + 1 : 1; if (run > p.cap - 2) ok = false; }
    }
    if (ok || guard > 200) break;
  }
  const hid = tubes.map(() => 0);
  if (p.hidden === 2) for (let t = 0; t < tubes.length; t++) hid[t] = p.cap - 1;
  else if (p.hidden === 1) for (let t = 0; t < tubes.length; t++) hid[t] = ((p.cap - 1) >> 1) + rint(r, 2);
  for (let t = 0; t < p.empty; t++) { tubes.push([]); hid.push(0); }
  return { tubes, hid };
}

// «Ловушечность»: M партий жадного полуслучайного игрока (веса ходов — целые: сокращает h — 12,
// не меняет — 4, увеличивает — 1; в уже виденные позиции не ходит). Возвращает число провалов.
function* trapIter(tubes, cap, r, M, maxSteps) {
  const st0 = tubesToStr(tubes), nc = NCOLORS;
  let fails = 0;
  for (let k = 0; k < M; k++) {
    let st = st0, steps = 0, ok = false, h = heur(st, nc);
    const seen = new Set([keyOf(st)]);
    for (;;) {
      if (strSolved(st, cap)) { ok = true; break; }
      if (++steps > maxSteps) break;
      const mv = strMoves(st, cap), cand = [];
      let wsum = 0;
      for (let i = 0; i < mv.length; i++) {
        const m = mv[i], ns = strApply(st, m[0], m[1], m[2]), key = keyOf(ns);
        if (seen.has(key)) continue;
        const nh = heur(ns, nc), w = nh < h ? 12 : nh === h ? 4 : 1;
        cand.push([ns, key, w, nh]); wsum += w;
      }
      if (!cand.length) break;
      let x = r() * wsum, pick = cand[cand.length - 1];
      for (let i = 0; i < cand.length; i++) { x -= cand[i][2]; if (x < 0) { pick = cand[i]; break; } }
      st = pick[0]; seen.add(pick[1]); h = pick[3];
    }
    if (!ok) fails++;
    yield;
  }
  return fails;
}

const MAX_ATTEMPTS = 600, TRAP_M = 24;
// Кандидат k: первая решаемая раскладка из своего ГПСЧ (attempt — её номер)
function* candidateIter(p, seedStr, k, o) {
  o = o || {};
  const r = rng(hashStr(seedStr + '/' + k));
  for (let a = 0; a < MAX_ATTEMPTS; a++) {
    const lay = shuffleLayout(p, r);
    const res = yield* solveIter(lay.tubes, p.cap, o);
    if (res.status === 'solved') return { tubes: lay.tubes, hid: lay.hid, k, a, opt: res.path.length, optimal: res.optimal, path: res.path };
  }
  return null;
}
// Раскладка кандидата k, попытка a — без решателя (для уровней кампании из таблицы)
function layoutAt(p, seedStr, k, a) {
  const r = rng(hashStr(seedStr + '/' + k));
  let lay = null;
  for (let i = 0; i <= a; i++) lay = shuffleLayout(p, r);
  return lay;
}

/* Сгенерировать уровень: K кандидатов, выбор по «ловушечности» (rho — процентиль 0…100).
 * Возвращает { spec, cap, colors, hidden, tubes, hid, opt, optimal, path, k, a, traps } или null. */
function* generateIter(p, seedStr, K, rho, o) {
  const cands = [];
  for (let k = 0; k < K; k++) {
    const c = yield* candidateIter(p, seedStr, k, o);
    if (!c) continue;
    c.traps = K > 1 ? yield* trapIter(c.tubes, p.cap, rng(hashStr(seedStr + '/t' + k)), TRAP_M, c.opt * 3 + 10) : 0;
    cands.push(c);
  }
  if (!cands.length) return null;
  cands.sort((x, y) => (x.traps * 1000 + x.opt) - (y.traps * 1000 + y.opt) || x.k - y.k);
  const c = cands[Math.floor((rho * (cands.length - 1) + 50) / 100)];
  return Object.assign(c, { spec: specStr(p), cap: p.cap, colors: p.colors, hidden: p.hidden, empty: p.empty });
}

/* ═══ Кампания ═══ 8 глав по 25 уровней; в каждой — своя новинка. */
const CHAPTERS = [
  { name: 'Первые капли', icon: '💧' },
  { name: 'Тесная колба', icon: '⚗️' },
  { name: 'Тайные слои', icon: '❓' },
  { name: 'Пять слоёв', icon: '🧪' },
  { name: 'Большая лаборатория', icon: '🔬' },
  { name: 'Глубины', icon: '🌊' },
  { name: 'Мастерская', icon: '⚙️' },
  { name: 'Великий алхимик', icon: '👑' }
];
const LEVELS = (
  // 1 — Первые капли: основы, первая «одна пустая» (10)
  '2/4/1 3/4/2 3/4/2 4/4/2 4/4/2 4/4/2 5/4/2 5/4/2 5/4/2 3/4/1 5/4/2 6/4/2 6/4/2 6/4/2 3/4/1 ' +
  '6/4/2 7/4/2 7/4/2 7/4/2 4/4/1 7/4/2 7/4/2 8/4/2 8/4/2 8/4/2 ' +
  // 2 — Тесная колба: одна пустая пробирка чаще
  '6/4/2 4/4/1 7/4/2 7/4/2 4/4/1 8/4/2 8/4/2 5/4/1 8/4/2 8/4/2 5/4/1 9/4/2 9/4/2 5/4/1 9/4/2 ' +
  '9/4/2 5/4/1 9/4/2 10/4/2 6/4/1 10/4/2 10/4/2 6/4/1 10/4/2 10/4/2 ' +
  // 3 — Тайные слои: «?» (51 — часть слоёв, 62 — все нижние)
  '5/4/2s 6/4/2s 7/4/2 6/4/2s 7/4/2s 5/4/1 7/4/2s 8/4/2s 8/4/2 8/4/2s 5/4/1 6/4/2a 8/4/2s 7/4/2a 9/4/2s ' +
  '6/4/1 8/4/2a 9/4/2s 9/4/2 8/4/2a 6/4/1 9/4/2a 10/4/2s 10/4/2 10/4/2a ' +
  // 4 — Пять слоёв: вместимость 5
  '4/5/2 5/5/2 5/5/2 6/5/2 3/5/1 6/5/2 6/5/2 7/5/2 6/5/2s 4/5/1 7/5/2 7/5/2 7/5/2s 8/5/2 4/5/1 ' +
  '8/5/2 7/5/2a 8/5/2s 8/5/2 4/5/1 9/5/2 8/5/2a 9/5/2s 9/5/2 9/5/2a ' +
  // 5 — Большая лаборатория: 9–12 цветов
  '9/4/2 10/4/2 10/4/2s 6/4/1 10/4/2 11/4/2 10/4/2a 11/4/2s 6/4/1 11/4/2 11/4/2s 11/4/2a 7/4/1 11/4/2 12/4/2 ' +
  '11/4/2a 12/4/2s 7/4/1 12/4/2 12/4/2s 11/4/2a 7/4/1 12/4/2 12/4/2s 12/4/2a ' +
  // 6 — Глубины: 5 слоёв и «?»
  '7/5/2 8/5/2s 8/5/2 5/5/1 8/5/2a 9/5/2 9/5/2s 9/5/2a 5/5/1 10/5/2 9/5/2s 10/5/2s 9/5/2a 5/5/1 10/5/2 ' +
  '10/5/2a 10/5/2s 11/5/2 5/5/1 11/5/2s 10/5/2a 11/5/2 11/5/2s 5/5/1 11/5/2a ' +
  // 7 — Мастерская: всё вперемешку
  '10/4/2a 11/4/2a 7/4/1 9/5/2a 11/4/2s 12/4/2 7/4/1 10/5/2a 12/4/2s 11/4/2a 7/4/1 10/5/2s 12/4/2a 11/5/2 5/5/1 ' +
  '12/4/2s 11/5/2a 12/4/2a 7/4/1 11/5/2s 12/4/2 11/5/2a 12/4/2s 7/4/1 12/4/2a ' +
  // 8 — Великий алхимик
  '11/5/2a 12/4/2a 7/4/1 11/5/2s 12/4/2a 5/5/1 11/5/2a 12/4/2a 7/4/1 12/4/2s 11/5/2a 12/4/2a 7/4/1 11/5/2a 12/4/2a ' +
  '5/5/1 12/4/2a 11/5/2a 7/4/1 12/4/2a 11/5/2a 7/4/1 12/4/2a 11/5/2a 12/4/2a'
).split(' ');
const PER_CHAPTER = 25;
const levelSpec = n => parseSpec(LEVELS[n - 1]);
const levelSeed = n => 'ws-lv1-' + n;
// процентиль сложности кандидата: от 15 % в начале главы до 85 % в конце
const levelRho = n => 15 + Math.floor(70 * ((n - 1) % PER_CHAPTER) / (PER_CHAPTER - 1));
const LEVEL_K = 5;

/* Таблица выбранных кандидатов кампании «k.a.opt» (её строит tests/build_table.js этим же кодом):
 * уровень открывается мгновенно, без перебора кандидатов. Решатель всё равно проверяет раскладку
 * в фоне (подсказки); если таблицы нет или она не сходится — уровень генерируется заново. */
let LEVEL_TABLE = null;
function setLevelTable(str) { LEVEL_TABLE = str ? str.trim().split(/\s+/) : null; }

// Уровень кампании n. Итератор: из таблицы — сразу, без таблицы — полная генерация
function* campaignIter(n, o) {
  const p = levelSpec(n);
  if (!p) return null;
  const t = LEVEL_TABLE && LEVEL_TABLE[n - 1] ? LEVEL_TABLE[n - 1].split('.').map(Number) : null;
  if (t && t.length === 3 && t.every(Number.isInteger)) {
    const lay = layoutAt(p, levelSeed(n), t[0], t[1]);
    return { tubes: lay.tubes, hid: lay.hid, k: t[0], a: t[1], opt: t[2], optimal: true, path: null, traps: -1,
      spec: specStr(p), cap: p.cap, colors: p.colors, hidden: p.hidden, empty: p.empty, fromTable: true };
  }
  return yield* generateIter(p, levelSeed(n), LEVEL_K, levelRho(n), o);
}

/* ═══ Головоломка дня ═══ одна на всех; параметры по дню недели (пн — полегче, вс — посложнее) */
const DAILY_SPECS = ['12/4/2a', '7/4/2', '8/4/2s', '7/5/2', '5/4/1', '10/4/2s', '9/5/2a'];   // вс, пн, …, сб
const dayOfWeek = dk => new Date(Date.UTC(+dk.slice(0, 4), +dk.slice(5, 7) - 1, +dk.slice(8, 10))).getUTCDay();
const dailySpec = dk => parseSpec(DAILY_SPECS[dayOfWeek(dk)]);
const dailyIter = (dk, o) => generateIter(dailySpec(dk), 'ws-day1-' + dk, 3, 50, o);

/* ═══ Звёзды ═══ по числу ходов относительно минимума решателя (opt):
 *   ★★★ — не больше t3 = opt + opt/15 (крупным уровням — запас 1–3 хода) + запас за скрытые слои;
 *   ★★  — не больше t2 = t3 + 30 % (минимум +2); ★ — решено. С добавленной пробиркой — максимум ★★. */
function targets(lv) {
  const o = lv.opt | 0;
  const t3 = o + Math.floor(o / 15) + (lv.hidden ? Math.max(1, Math.floor(o / 10)) : 0);
  return { t3, t2: t3 + Math.max(2, Math.floor(o * 3 / 10)) };
}
function starsFor(lv, moves, extra) {
  const t = targets(lv);
  const s = moves <= t.t3 ? 3 : moves <= t.t2 ? 2 : 1;
  return extra ? Math.min(s, 2) : s;
}

return {
  hashStr, rng, rint,
  runLen, isComplete, isSolved, pourBlock, pourAmount, pour, clonePos, addTube,
  tubesToStr, heur, strMoves, strApply, strSolved, keyOf, Search, solveIter, solve, runSync,
  NCOLORS, parseSpec, specStr, maxColors, shuffleLayout, trapIter, candidateIter, layoutAt, generateIter,
  CHAPTERS, LEVELS, PER_CHAPTER, levelSpec, levelSeed, levelRho, LEVEL_K, setLevelTable, campaignIter,
  DAILY_SPECS, dayOfWeek, dailySpec, dailyIter, targets, starsFor
};
})();
