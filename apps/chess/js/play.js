'use strict';
/* Партия на экране: с компьютером, вдвоём на одном устройстве и по сети (net.js ведёт её тем же экраном). Часы, отмена, подсказка, тренер, конец партии.
 * G: { id, mode, S, ms — ходы, keys, fens — позиции после каждого хода, me — за кого вы, base, inc, clk — остаток [белые, чёрные] в мс, see — какой ход рассматриваем (null — текущая позиция), busy }. */
let G = null; const kingAt = S => S.k[S.s > 0 ? 0 : 1], pairOf = v => v > 0 ? 0 : 1;
const B = new Board($('g-board'), { can: i => myTurn() && G.see === null && G.S.b[i] * G.S.s > 0, moves: i => myTurn() && G.see === null ? C.moves(G.S).filter(m => C.from(m) === i).map(C.to) : [], move: (a, b, dragged) => userMove(a, b, dragged), miss: () => { if (G && G.see !== null) live(); } });
const myTurn = () => !!G && !G.over && !G.busy && (G.mode === 'two' || G.S.s === G.me && (G.mode !== 'net' || G.net.mine));
/** Как фигуры едут при ходе m из позиции S: король с ладьёй — вместе. */
function ride(S, m) { const f = C.from(m), t = C.to(m); return { f, t, also: C.kind(m) === 2 ? [t > f ? [t + 1, t - 1] : [t - 2, t + 1]] : [] }; }
const olds = (fens, S) => fens.slice(Math.max(0, fens.length - 1 - S.h), -1);
/** Чем заменить пешку: спрашиваем каждый раз, когда ход — превращение. null — передумали. */
let promoOk = null;
function pickMove(S, a, b) {
  const l = C.moves(S).filter(m => C.from(m) === a && C.to(m) === b); if (l.length < 2) return Promise.resolve(l[0] || 0);
  $('promo-row').innerHTML = [5, 4, 3, 2].map(v => `<button class="ku-btn" data-v="${v}" aria-label="${Pieces.NAMES[v]}">${Pieces.svg(v * S.s)}</button>`).join(''); openOv('ov-promo'); return new Promise(ok => { promoOk = v => { promoOk = null; closeOv('ov-promo'); ok(l.find(m => C.promo(m) === v) || 0); }; });
}
$('promo-row').onclick = e => { const b = e.target.closest('button'); if (b && promoOk) promoOk(+b.dataset.v); };

function fresh(o) { return { id: uid(), mode: 'ai', S: C.load(), ms: [], keys: [], fens: [], me: 1, lvl: 1, base: 0, inc: 0, clk: null, t: 0, over: false, res: null, why: '', coach: false, help: false, see: null, busy: false, note: null, hint: 0, pre: null, ...o }; }
function push(g, m) { C.make(g.S, m); g.ms.push(m); g.keys.push(C.key(g.S)); g.fens.push(C.save(g.S)); }
function load(g, ms) { g.S = C.load(); g.ms = []; g.keys = [C.key(g.S)]; g.fens = [C.save(g.S)]; for (const m of ms) push(g, m); return g; }
/** Начать: s — сохранённая партия, иначе по настройкам. */
function begin(mode, s) {
  stopGame(); const me = s ? s.me : mode === 'two' ? 1 : settings.color === 'r' ? Math.random() < .5 ? 1 : -1 : settings.color === 'w' ? 1 : -1;
  G = fresh(s ? { id: s.id, mode: s.mode, me, lvl: s.lvl, base: s.base, inc: s.inc, clk: s.clk, coach: s.coach, help: s.help } : { mode, me, lvl: settings.lvl, base: settings.base, inc: settings.inc, clk: settings.base ? [settings.base * 1000, settings.base * 1000] : null, coach: mode === 'ai' && settings.coach });
  load(G, s ? s.ms : []); B.turn(G.me < 0); show('game'); paint(); Save.put(G); next();
}
function stopGame() { Brain.drop(); if (promoOk) promoOk(0); G = null; }
const paused = () => document.hidden || OVERLAYS.some(id => id !== 'ov-over' && isOpen(id)) || !!document.querySelector(DLG);

/** Чья очередь — тому и слово: компьютеру думать, тренеру заранее оценить позицию. */
function next() {
  const g = G; if (!g || g.over || g.mode === 'net') return; if (g.mode === 'ai' && g.S.s !== g.me) return reply(g); g.pre = null;
  if (g.coach) g.pre = Brain.ask('look', { fen: C.save(g.S), old: olds(g.fens, g.S) }, { ms: 450 });
}
async function reply(g) {
  const n = g.ms.length, t0 = Date.now(), left = g.base ? g.clk[pairOf(g.S.s)] : 0; g.busy = true; paint();
  const x = await Brain.ask('think', { fen: C.save(g.S), old: olds(g.fens, g.S), ms: g.base ? Math.max(60, left / 32 + g.inc * 600) : 0 }, g.lvl); const rest = Math.min(g.base ? left / 60 : 1e9, 450 + Math.random() * 500) - (Date.now() - t0); if (rest > 0) await new Promise(r => setTimeout(r, rest));
  while (G === g && paused()) await new Promise(r => setTimeout(r, 120)); if (G !== g || g.over || g.ms.length !== n) return; g.busy = false; const m = x && x.m || C.moves(g.S)[0]; g.val = x ? x.v : 0; commit(m);
}
async function userMove(a, b, dragged) {
  const g = G; if (!myTurn()) return; const m = await pickMove(g.S, a, b); if (!m || G !== g || !myTurn()) { if (G) paint(); return; } g.hint = 0; if (g.mode === 'net') return ChessNet.move(C.uci(m)); if (g.coach && g.pre) return advise(g, m); commit(m, dragged);
}
/** Ход сделан: часы, звук, сохранение, конец партии. */
function commit(m, quick) {
  const g = G; tickClock(); if (g.over) return; const s = g.S.s, hit = g.S.b[C.to(m)] || C.kind(m) === 1, mv = ride(g.S, m); if (g.base && g.ms.length > 1) g.clk[pairOf(s)] += g.inc * 1000; push(g, m); g.see = null; g.note = null; paint(mv); if (g.mode === 'two' && settings.spin) B.turn(g.S.s < 0);
  beep(C.check(g.S) ? 'check' : hit ? 'hit' : 'move'); if (quick !== undefined) buzz(10); tellReader(`${s > 0 ? 'Белые' : 'Чёрные'}: ${sanAt(g, g.ms.length - 1)}`);
  const e = C.over(g.S, g.keys); if (e) return finish(e === 'mate' ? s : 0, e); Save.put(g); next();
}
const sanAt = (g, i) => { g.sans = g.sans || []; if (g.sans.length > g.ms.length) g.sans.length = g.ms.length; if (g.sans[i] && g.sans[i][0] === g.ms[i]) return g.sans[i][1]; const t = C.san(C.load(g.fens[i]), g.ms[i], true); g.sans[i] = [g.ms[i], t]; return t; };

/* ── Тренер: смотрит ход до того, как ответит компьютер ── */
async function advise(g, m) {
  const fen = C.save(g.S), n = g.ms.length, mv = ride(g.S, m), S = C.load(fen); C.make(S, m); g.busy = true; B.set(S.b, mv); B.marks({ last: [mv.f, mv.t], chk: C.check(S) ? kingAt(S) : -1 }); beep('move');
  const [a, b] = await Promise.all([g.pre, C.any(S) ? Brain.ask('look', { fen: C.save(S), old: olds(g.fens, g.S) }, { ms: 380 }) : null]); if (G !== g || g.ms.length !== n || g.over) return; g.busy = false;
  const p = a && a.l[0], q = b && b.l[0], stale = !b && !C.check(S); if (p && (q ? p.m !== m && Talk.grade(p.v, q.v) > 1 : stale && p.v > 150)) { const text = Talk.why(fen, m, p, q, true); g.note = { h: 'Подумайте ещё', p: text, a: [['Оставить', () => { g.note = null; paint(); commit(m); }], ['Переходить', () => { g.note = null; paint(); }, 1]], arrow: q ? [[C.from(q.m), C.to(q.m), 'bad']] : [] }; B.arrows(g.note.arrow); beep('bad'); noteBar(); return; }
  paint(); commit(m);
}
/** Подсказка: сначала какая фигура, со второго нажатия — куда. */
async function hint() {
  const g = G; if (!myTurn() || g.see !== null || g.asking) return; g.asking = true; const n = g.ms.length, x = await Brain.ask('look', { fen: C.save(g.S), old: olds(g.fens, g.S) }, { ms: 700 }); g.asking = false; if (G !== g || g.ms.length !== n || !x || !x.l[0]) return;
  const m = g.hintM && g.hintM[0] === n ? g.hintM[1] : x.l[0].m; g.hintM = [n, m]; g.hint = Math.min(2, g.hint + 1); if (!g.help) { g.help = true; if (g.mode === 'ai' && !g.coach) toast('С подсказкой партия не идёт в рейтинг'); } if (g.hint === 1) { B.marks({ ...B.m, key: [C.from(m)] }); tellReader(`Посмотрите на фигуру ${C.name(C.from(m))}`); } else { B.arrows([[C.from(m), C.to(m), 'hint']]); tellReader(`Ход ${C.san(g.S, m, true)}`); }
}
/** Отмена: с компьютером — до вашего предыдущего хода, вдвоём — на один ход. */
function undo() {
  const g = G; if (!g || g.over) return; if (g.mode === 'net') return ChessNet.takeback(true); if (!g.ms.length || g.mode === 'ai' && g.ms.length < (g.me > 0 ? 1 : 2)) return; Brain.drop(); g.busy = false; g.note = null; g.asking = false;
  let k = g.mode === 'two' ? 1 : g.S.s === g.me ? 2 : 1; if (!g.help && g.mode === 'ai') { g.help = true; if (!g.coach) toast('С отменой хода партия не идёт в рейтинг'); } load(g, g.ms.slice(0, -k)); g.see = null; g.hint = 0; paint(); if (g.mode === 'two' && settings.spin) B.turn(g.S.s < 0); Save.put(g); next();
}

/* ── Часы: идут со второго хода белых, стоят на паузе и когда вкладка скрыта ── */
function tickClock() {
  const g = G, now = performance.now(); if (!g || g.mode === 'net' || g.over || !g.base) return; const was = g.t; g.t = now; if (!was || g.ms.length < 2 || paused()) return; const i = pairOf(g.S.s); g.clk[i] = Math.max(0, g.clk[i] - Math.min(1500, now - was)); clocks();
  if (!g.clk[i]) finish(bare(g.S, -g.S.s) ? 0 : -g.S.s, bare(g.S, -g.S.s) ? 'bare' : 'time');
}
const bare = (S, s) => !S.b.some((v, i) => !(i & 0x88) && v * s > 0 && v * s !== C.K), time = ms => { const t = Math.max(0, ms); if (t < 20000) return (Math.floor(t / 100) / 10).toFixed(1).replace('.', ','); const s = Math.ceil(t / 1000); return s >= 3600 ? `${s / 3600 | 0}:${String(s / 60 % 60 | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
setInterval(tickClock, 100);
function clocks() { const g = G; if (!g) return; for (const v of [1, -1]) { const e = document.querySelector(`.clock[data-v="${v}"]`); if (!e || !g.clk) continue; const t = g.clk[pairOf(v)], s = time(t); if (e.textContent !== s) e.textContent = s; e.classList.toggle('on', !g.over && g.S.s === v); e.classList.toggle('low', !g.over && g.S.s === v && t < 20000); } }

/* ── Показ ── */
/** Меняет разметку, только если она другая: иначе кнопка пропала бы под пальцем и нажатие потерялось. */
function put(e, html) { if (e.html_ === html) return false; e.html_ = html; e.innerHTML = html; return true; }
function capt(S, v) { const have = [0, 8, 2, 2, 2, 1], out = []; let sum = 0; for (let i = 0; i < 120; i++) { if (i & 0x88) continue; const p = S.b[i]; if (p && Math.abs(p) < 6) sum += Math.sign(p) * v * [0, 1, 3, 3, 5, 9][Math.abs(p)]; if (p * v < 0) have[Math.abs(p)]--; } for (let p = 5; p > 0; p--) for (let n = 0; n < have[p]; n++) out.push(-v * p); return [out, sum]; }
function paint(mv) {
  const g = G; if (!g || scr !== 'game') return; const k = g.see === null ? g.ms.length : g.see, S = g.see === null ? g.S : C.load(g.fens[k]), last = g.ms[k - 1]; B.set(S.b, mv); B.marks({ last: last ? [C.from(last), C.to(last)] : [], chk: C.check(S) ? kingAt(S) : -1 }); B.arrows([]); B.el.classList.toggle('nodots', !settings.dots); B.el.classList.toggle('past', g.see !== null);
  $('g-title').textContent = g.mode === 'two' ? 'Партия вдвоём' : g.mode === 'net' ? g.net.label || 'Партия по сети' : `Уровень ${g.lvl}, «${LEVELS[g.lvl]}»`; const up = B.flip ? 1 : -1; side('side-up', up, S); side('side-dn', -up, S); log(g, $('g-log'), k); acts(); noteBar(); clocks();
}
function side(id, v, S) {
  const g = G, [took, plus] = capt(S, v), you = v === g.me, turn = !g.over && g.S.s === v, name = g.mode === 'two' ? v > 0 ? 'Белые' : 'Чёрные' : g.mode === 'net' ? you ? 'Вы' : g.net.foe || 'Соперник' : you ? 'Вы' : 'Компьютер', lv = g.mode === 'ai' && !you ? ` <small class="lv">уровень ${g.lvl}</small>` : '', sub = g.mode === 'net' ? you ? g.net.elo.me : g.net.elo.foe : '';
  $(id).innerHTML = `<div class="who"><b class="${turn ? 'on' : ''}">${esc(name)}${lv}${sub ? ` <small>${sub}</small>` : ''}${turn && g.busy && g.mode === 'ai' && !you ? ' <small>думает…</small>' : ''}</b><div class="took">${took.map(Pieces.svg).join('')}${plus > 0 ? `<i>+${plus}</i>` : ''}</div></div>${g.clk ? `<span class="clock" data-v="${v}" role="timer"></span>` : ''}`;
}
/** Список ходов; mark(i) — знак у хода (в разборе). */
function log(g, box, k, mark) {
  const n = Math.ceil(g.ms.length / 2), btn = i => i < g.ms.length ? `<button data-k="${i + 1}" class="${i + 1 === k ? 'on' : ''}"${i + 1 === k ? ' aria-current="true"' : ''}>${sanAt(g, i)}${mark ? mark(i) : ''}</button>` : ''; put(box, Array.from({ length: n }, (_, i) => `<div role="listitem"><span>${i + 1}.</span>${btn(i * 2)}${btn(i * 2 + 1)}</div>`).join('') || '<p class="empty">Ходов пока нет</p>');
  const on = box.querySelector('.on'); if (on) { const r = on.getBoundingClientRect(), q = box.getBoundingClientRect(); box.scrollLeft += r.right - q.right + 8 > 0 ? r.right - q.right + 8 : Math.min(0, r.left - q.left - 40); box.scrollTop += r.bottom - q.bottom > 0 ? r.bottom - q.bottom + 6 : Math.min(0, r.top - q.top - 6); }
}
function acts() {
  const g = G, net = g.mode === 'net', b = (id, n, ic, off) => `<button class="ku-btn" data-a="${id}" aria-label="${n}"${off ? ' disabled' : ''}>${icon(IC[ic])}<span>${n}</span></button>`, l = [];
  if (g.over) l.push(b('review', 'Разбор', 'hint', !g.ms.length), b('flip', 'Повернуть', 'turn'), b('result', 'Итог', 'flag')); else { if (!net || !g.base) l.push(b('undo', 'Отменить', 'undo', net ? !g.net.canBack : g.ms.length < (g.mode === 'ai' && g.me < 0 ? 2 : 1))); if (g.mode === 'ai') l.push(b('hint', 'Подсказка', 'hint', !myTurn())); else l.push(b('draw', 'Ничья', 'hand', net && !g.net.canDraw)); l.push(b('flip', 'Повернуть', 'turn'), b('resign', 'Сдаться', 'flag')); } put($('g-acts'), l.join(''));
}
/** Полоска поверх кнопок: слово тренера, предложение соперника. note: { h, p, a: [[надпись, действие, главная]] }. */
function noteBar() { const n = G && G.note, e = $('g-note'); e.hidden = !n; if (!n) return; put(e, `<div><h3>${esc(n.h)}</h3><p>${esc(n.p)}</p></div><div class="n-acts">${n.a.map(([t, , main], i) => `<button class="ku-btn ${main ? 'primary' : ''}" data-i="${i}">${t}</button>`).join('')}</div>`); }
$('g-note').onclick = e => { const b = e.target.closest('button'); if (b && G && G.note) G.note.a[+b.dataset.i][1](); };
$('g-log').onclick = e => { const b = e.target.closest('button'); if (!b || !G || G.note && G.mode === 'ai') return; const k = +b.dataset.k; G.see = k === G.ms.length ? null : k; paint(); };
function live() { if (G && G.see !== null) { G.see = null; paint(); } }
function look(d) { const g = G; if (!g || g.note && g.mode === 'ai') return; const k = Math.max(0, Math.min(g.ms.length, (g.see === null ? g.ms.length : g.see) + d)); g.see = k === g.ms.length ? null : k; paint(); }
$('g-acts').onclick = e => { const b = e.target.closest('button'); if (b && G) ({ undo, hint, flip: () => { B.turn(!B.flip); paint(); }, resign: giveUp, draw: offerDraw, review: () => openReview(G.id), result: () => openOv('ov-over') })[b.dataset.a](); };
async function giveUp() { const g = G; if (!g || g.over || !await KuArcade.confirm(g.mode === 'two' ? `Сдаются ${g.S.s > 0 ? 'белые' : 'чёрные'}.` : 'Партия закончится поражением.', { title: 'Сдаться?', ok: 'Сдаться', cancel: 'Играть дальше' })) return; if (G !== g || g.over) return; if (g.mode === 'net') return ChessNet.resign(); finish(g.mode === 'two' ? -g.S.s : -g.me, 'resign'); }
async function offerDraw() {
  const g = G; if (!g || g.over) return; if (g.mode === 'net') return ChessNet.draw(true).then(ok => ok && toast('Ничья предложена')); if (g.mode === 'two') { if (await KuArcade.confirm('Оба игрока согласны на ничью.', { title: 'Ничья?', ok: 'Согласны', cancel: 'Играть дальше' }) && G === g && !g.over) finish(0, 'agree'); return; }
  if (g.ms.length < 40 || (g.val || 0) > 20) toast('Компьютер не согласен на ничью'); else finish(0, 'agree');
}

const WHY = { stale: 'Пат: ходов нет, но и шаха нет', dry: 'Фигур не хватает, чтобы поставить мат', fifty: '50 ходов подряд без взятий и ходов пешками', triple: 'Позиция повторилась трижды', agree: 'Игроки согласились на ничью', bare: 'Время вышло, но у соперника остался один король', abort: 'Партия отменена до второго хода, рейтинг прежний' };
function reason(why, won, two) { if (WHY[why]) return WHY[why]; if (two) return { mate: 'Мат', resign: 'Соперник сдался', time: 'У соперника вышло время' }[why]; return { mate: won ? 'Вы поставили мат' : 'Вам поставили мат', resign: won ? 'Соперник сдался' : 'Вы сдались', leave: won ? 'Соперник вышел из партии' : 'Вы вышли из партии', time: won ? 'У соперника вышло время' : 'У вас вышло время', gone: won ? 'Соперник не ходил больше суток' : 'Вы не ходили больше суток' }[why] || ''; }
/** Конец партии на этом устройстве: win — кто выиграл (1, −1, 0 — ничья). */
function finish(win, why) {
  const g = G; if (!g || g.over) return; g.over = true; g.busy = false; g.note = null; g.see = null; Brain.drop(); Save.drop(); g.res = win > 0 ? '1-0' : win < 0 ? '0-1' : '1/2-1/2'; g.why = why; const won = win === g.me, r = !win ? 'draw' : won ? 'win' : 'loss'; let extra = '';
  if (g.mode === 'ai' && g.ms.length > 1) { KuArcade.finish(r, { mode: `уровень ${g.lvl}` }); if (!g.help && !g.coach) { const d = rate('cr', 'cn', STRONG[g.lvl], win ? won ? 1 : 0 : .5); extra = `Рейтинг ${Prog.cr} (${d < 0 ? '−' : '+'}${Math.abs(d)})`; } else extra = g.coach ? 'С тренером партия не идёт в рейтинг' : 'С подсказками и отменой партия не идёт в рейтинг'; }
  keep(g); paint(); ending(g.mode === 'two' ? win ? win > 0 ? 'Белые победили' : 'Чёрные победили' : 'Ничья' : r === 'draw' ? 'Ничья' : won ? 'Победа!' : 'Поражение', reason(why, won, g.mode === 'two'), extra, r); beep(g.mode === 'two' || r !== 'loss' ? 'win' : 'lose');
}
function keep(g) { if (g.ms.length) Past.add({ id: g.id, d: Date.now(), mode: g.mode, me: g.me, lvl: g.lvl, foe: g.mode === 'net' ? g.net.foe : '', res: g.res, why: g.why, moves: uciLine(g.ms) }); }
function ending(h, p, extra, r) { $('o-t').textContent = h; $('o-t').className = r === 'win' ? 'win' : r === 'loss' ? 'lose' : ''; $('o-s').textContent = p; $('o-x').textContent = extra; $('o-x').hidden = !extra; $('btn-review').hidden = !G.ms.length; $('btn-again').disabled = false; $('btn-again').textContent = G.mode === 'net' ? 'Реванш' : 'Ещё партию'; $('btn-again').hidden = G.mode === 'net' && G.net.left; tellReader(`${h}. ${p}`); const g = G; setTimeout(() => { if (G === g && scr === 'game' && g.over) openOv('ov-over'); }, calm() ? 200 : 900); }
