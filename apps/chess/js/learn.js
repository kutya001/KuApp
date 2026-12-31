'use strict';
/* Обучение: уроки, дебюты и задачи на одной доске. Шаги уроков описаны в lessons.js.
 * Q — то, что идёт сейчас: { kind: 'les' | 'pz' | 'op', title, face, steps, i, S, n — сколько ходов цепочки сделано, miss — ошибок на шаге, wait, back }. */
let Q = null, tab = 'les'; const FLAT = LESSONS.flatMap(s => s.list.map(l => ({ ...l, sec: s })));
const T = new Board($('t-board'), { can: i => canMove() && Q.S.b[i] * Q.S.s > 0 && (step().t !== 'go' || i === Q.at), moves: i => canMove() ? C.moves(Q.S).filter(m => C.from(m) === i && Math.abs(Q.S.b[C.to(m)]) !== 6).map(C.to) : [], move: (a, b) => tryMove(a, b), miss: i => { if (Q && !Q.wait && step().t === 'pick') pickSq(i); } });
const step = () => Q.steps[Q.i], canMove = () => !!Q && !Q.wait && ['move', 'line', 'go'].includes(step().t), sleep = ms => new Promise(r => setTimeout(r, calm() ? ms * .6 : ms));

/* ── Список уроков и дебютов ── */
const nextLesson = () => FLAT.find(l => !Prog.les[l.id]);
function openLearn(t) {
  Q = null; Brain.drop(); if (t) tab = t; show('learn'); document.querySelectorAll('#l-tab button').forEach(b => { const on = b.dataset.v === tab; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); }); const nx = nextLesson(); let n = 0;
  $('l-list').innerHTML = tab === 'les' ? LESSONS.map(s => `<article class="l-sec"><header>${Pieces.svg(s.piece)}<div><h3>${s.name}</h3><p>${s.sub}</p></div></header><ul>${s.list.map(l => { const d = Prog.les[l.id], now = nx && nx.id === l.id, at = Prog.at[l.id]; n++; return `<li><button data-id="${l.id}" class="${d ? 'done' : now ? 'now' : ''}"><i>${d ? '✓' : n}</i>${l.name}<small>${d ? 'пройден' : at ? 'продолжить' : ''}</small></button></li>`; }).join('')}</ul></article>`).join('')
    : OPENINGS.map((o, k) => `<article class="l-sec"><header>${Pieces.svg(o.side * 2)}<div><h3>${o.name}</h3><p>${o.idea}</p></div></header><ul>${[{ name: 'Главная линия' }, ...o.alts].map((a, j) => { const d = Prog.op[`${o.id}:${j}`]; return `<li><button data-op="${k}" data-j="${j}" class="${d === 2 ? 'done' : ''}"><i>${d === 2 ? '✓' : j + 1}</i>${a.name}<small>${d === 2 ? 'помните' : d ? 'повторить' : ''}</small></button></li>`; }).join('')}</ul></article>`).join('');
  $('l-list').scrollTop = 0; if (tab === 'les' && nx) { const e = $('l-list').querySelector('.now'); if (e) $('l-list').scrollTop = Math.max(0, e.offsetTop - $('l-list').clientHeight / 2); }
}
$('l-tab').onclick = e => { const b = e.target.closest('button'); if (b) openLearn(b.dataset.v); };
$('l-list').onclick = e => { const b = e.target.closest('li button'); if (!b) return; if (b.dataset.id) startLesson(b.dataset.id); else startOpening(+b.dataset.op, +b.dataset.j); };
function startLesson(id) { const l = FLAT.find(x => x.id === id), at = Prog.les[id] ? 0 : Math.min(Prog.at[id] || 0, l.steps.length - 1); run({ kind: 'les', id, title: l.name, face: l.sec.piece, steps: l.steps, i: at }); }
/** Дебют: сначала показываем ходы стрелками, потом просим сыграть по памяти. */
function startOpening(k, j) {
  const o = OPENINGS[k], v = j ? o.alts[j - 1] : { ...o.main, name: 'Главная линия' }, S = C.load(), line = v.line.split(' ').map(w => { const m = C.parse(S, w), u = C.uci(m); C.make(S, m); return u; }), st = { t: 'line', fen: C.START, line, notes: v.notes, open: o.side, miss: 'В этом дебюте ходят иначе.', yes: 'Линия пройдена. Дальше играйте по плану.' };
  run({ kind: 'op', id: `${o.id}:${j}`, title: `${o.name}${j ? ': ' + v.name : ''}`, face: 2 * o.side, i: 0, steps: [{ t: 'say', h: 'Замысел', p: o.idea, fen: C.START, flip: o.side < 0 }, { t: 'say', h: 'План', list: o.plan, fen: C.START, flip: o.side < 0 }, { ...st, h: 'Повторяйте за стрелкой', tell: true }, { ...st, h: 'Теперь по памяти' }] });
}

/* ── Задачи ── */
const KINDS = [['m1', 'Мат в один ход', 6], ['m2', 'Мат в два хода', 5], ['m3', 'Мат в три хода', 4], ['win', 'Выиграть фигуру', 2], ['save', 'Спастись', 1]], poolOf = k => k === 'own' ? Prog.own : k === 'all' ? PUZZLES : PUZZLES.filter(p => p.k === k), doneOf = k => poolOf(k).filter(p => Prog.pz[p.id]).length;
function openTasks() {
  Q = null; Brain.drop(); show('tasks'); const own = Prog.own.length, row = (k, name, v) => { const n = poolOf(k).length, d = doneOf(k); return `<li><button data-k="${k}">${Pieces.svg(v)}<span>${name}<em class="bar"><b style="width:${n ? d / n * 100 : 0}%"></b></em></span><small>${d} из ${n}</small></button></li>`; };
  $('tasks-l').innerHTML = `<article class="l-sec rate"><div><b>${Prog.pr}</b><p>рейтинг в задачах${Prog.pn ? '' : ', начальный'}</p></div><button class="ku-btn primary" data-k="all">Решать подряд</button><p>Задачи подбираются по вашему рейтингу: решили — следующая сложнее.</p></article><ul class="l-sec">${KINDS.map(k => row(...k)).join('')}${own ? row('own', 'Из ваших ошибок', 3) : ''}</ul>${own ? '' : '<p class="note">Разберите партию с компьютером или по сети — ваши ошибки станут задачами.</p>'}`;
}
$('tasks-l').onclick = e => { const b = e.target.closest('[data-k]'); if (b) nextTask(b.dataset.k); };
/** Следующая задача: из нерешённых — ближе всего к рейтингу; решены все — любые. */
function nextTask(k, last) {
  const all = poolOf(k); let l = all.filter(p => !Prog.pz[p.id] && p.id !== last); if (!l.length) { l = all.filter(p => p.id !== last); if (!l.length) l = all; if (!l.length) return openTasks(); l = [l[Math.random() * l.length | 0]]; } const p = l.slice().sort((a, b) => Math.abs((a.r || 0) - Prog.pr) - Math.abs((b.r || 0) - Prog.pr))[0], S = C.load(p.fen), who = S.s > 0 ? 'белых' : 'чёрных', kind = k === 'own' ? 'own' : p.k, left = Math.ceil(p.line.length / 2);
  const h = { m1: 'Мат в один ход', m2: 'Мат в два хода', m3: 'Мат в три хода', win: 'Выиграйте фигуру', save: 'Спасите партию', own: 'Найдите лучший ход' }[kind], t = { m1: `Ход ${who}. Поставьте мат.`, m2: `Ход ${who}. Соперник защищается как может, но мат неизбежен.`, m3: `Ход ${who}. Нужно три точных хода.`, win: `Ход ${who}. Найдите ход, который даёт перевес${left > 1 ? ', и доведите дело до конца' : ''}.`, save: `Ход ${who}. Только один ход держит позицию.`, own: `Ход ${who}. В своей партии вы здесь ошиблись.` }[kind];
  run({ kind: 'pz', id: p.id, set: k, p, title: k === 'all' ? 'Задачи' : k === 'own' ? 'Из ваших ошибок' : KINDS.find(x => x[0] === k)[1], face: S.s * (KINDS.find(x => x[0] === p.k) || [0, 0, 6])[2], i: 0, steps: [{ t: 'line', h, p: t, fen: p.fen, line: p.line, flip: S.s < 0 }] });
}

/* ── Ход урока ── */
function run(o) { stopGame(); R = null; Q = { miss: 0, bad: 0, wait: false, ...o }; show('lesson'); $('t-title').textContent = Q.title; document.querySelector('.c-face').innerHTML = Pieces.svg(Q.face); begin2(); }
const say = (h, p, a, cls) => { $('c-h').textContent = h; const e = $('c-p'); if (Array.isArray(p)) e.innerHTML = `<ul>${p.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; else e.textContent = p; $('coach').className = 'coach ' + (cls || ''); $('c-acts').innerHTML = a.map(([t, , main], i) => `<button class="ku-btn ${main ? 'primary' : ''}" data-i="${i}">${t}</button>`).join(''); Q.btn = a; $('c-acts').hidden = !a.length; };
$('c-acts').onclick = e => { const b = e.target.closest('button'); if (b && Q && Q.btn[+b.dataset.i]) Q.btn[+b.dataset.i][1](); };
function begin2() {
  const q = Q, s = step(); q.S = C.load(s.fen); q.n = 0; q.miss = 0; q.wait = false; q.got = new Set(); q.token = {}; T.turn(s.flip !== undefined ? s.flip : s.open ? s.open < 0 : q.S.s < 0); T.set(q.S.b); if (q.kind === 'les' && !Prog.les[q.id]) { Prog.at[q.id] = q.i; saveProg(); }
  $('t-steps').innerHTML = q.kind === 'pz' ? '' : q.steps.map((x, i) => `<i class="${i < q.i ? 'on' : i === q.i ? 'now' : ''}"></i>`).join(''); $('t-steps').setAttribute('aria-valuenow', q.i + 1); $('t-steps').setAttribute('aria-valuemax', q.steps.length); clean();
  if (s.t === 'say') say(s.h, s.list || s.p, [...q.i ? [['Назад', () => go(-1)]] : [], ['Дальше', () => go(1), 1]]); else if (s.t === 'show') play(); else { if (s.t === 'go') { q.at = C.sq(s.piece); q.star = 0; clean(); } say(s.h, s.p || '', helpBtn()); if (s.open) theirs(); }
}
/** Подсветка шага без следов прошлых попыток. */
function clean() { const s = step(), l = s.t === 'go' ? s.stars.slice(Q.star || 0, (Q.star || 0) + 1).map(C.sq) : (s.t === 'pick' ? [] : s.key || []).map(C.sq); T.marks({ key: l, chk: C.check(Q.S) ? kingAt(Q.S) : -1, good: s.t === 'pick' ? [...Q.got || []] : [] }); T.arrows((s.arr || []).map(([a, b, k]) => [C.sq(a), C.sq(b), k])); }
function helpBtn() { const s = step(); if (s.tell) return []; return [Q.miss > 1 || Q.told ? ['Показать ход', reveal] : ['Подсказка', tip]]; }
function tip() { const s = step(); Q.told = true; Q.bad++; if (s.t === 'pick' || s.t === 'go' || s.hint) say(s.h, s.hint || s.p, helpBtn()); else { const u = s.line ? s.line[Q.n] : s.ok[0]; T.marks({ ...T.m, key: [C.sq(u.slice(0, 2))] }); say(s.h, 'Верный ход — за отмеченной фигурой.', helpBtn()); } if (s.t === 'pick') Q.miss = 2; }
function reveal() { const s = step(); Q.bad++; if (s.t === 'pick') { T.marks({ key: s.ok.map(C.sq) }); return; } if (s.t === 'go') { const g = C.sq(s.stars[Q.star]); T.arrows([[Q.at, g, 'hint']]); return; } const u = s.line ? s.line[Q.n] : s.ok[0]; T.arrows([[C.sq(u.slice(0, 2)), C.sq(u.slice(2, 4)), 'hint']]); }
async function play() {
  const q = Q, s = step(), k = q.token = {}; q.wait = true; q.S = C.load(s.fen); T.set(q.S.b); say(s.h, s.p, []); clean(); await sleep(900);
  for (const u of s.line) { if (Q !== q || q.token !== k) return; const m = C.byUci(q.S, u), mv = ride(q.S, m); C.make(q.S, m); T.set(q.S.b, mv); T.marks({ last: [mv.f, mv.t], chk: C.check(q.S) ? kingAt(q.S) : -1 }); T.arrows([]); beep(C.check(q.S) ? 'check' : 'move'); await sleep(1000); } if (Q !== q || q.token !== k) return; say(s.h, s.p, [['Ещё раз', play], ['Дальше', () => go(1), 1]]);
}
function make(u) { const q = Q, m = typeof u === 'string' ? C.byUci(q.S, u) : u, hit = q.S.b[C.to(m)], mv = ride(q.S, m); C.make(q.S, m); q.n++; T.set(q.S.b, mv); T.marks({ last: [mv.f, mv.t], chk: C.check(q.S) ? kingAt(q.S) : -1 }); T.arrows([]); beep(C.check(q.S) ? 'check' : hit ? 'hit' : 'move'); return mv; }
async function tryMove(a, b) {
  const q = Q, s = step(), m = await pickMove(q.S, a, b); if (Q !== q || step() !== s || !m) { if (Q === q) T.set(q.S.b); return; } const u = C.uci(m);
  if (s.t === 'go') { make(m); C.pass(q.S); q.at = C.to(m); if (q.at === C.sq(s.stars[q.star])) { q.star++; beep('good'); if (q.star === s.stars.length) return right(s.yes); } return clean(); }
  const ok = s.t === 'move' ? s.ok.includes(u) : u === s.line[q.n] || (s.alt && s.alt[q.n] || []).includes(u) || mates(m); if (!ok) return wrong(m, u); const note = s.notes && s.notes[q.n], side = u === (s.line || [])[q.n], fin = !s.line || !side || q.n + 1 >= s.line.length - (s.open && s.line.length % 2 === (s.open > 0 ? 0 : 1) ? 1 : 0); const mv = make(m); q.miss = 0; q.told = false;
  if (s.t === 'move') { T.marks({ ...T.m, good: [mv.t] }); if (s.reply) { q.wait = true; await sleep(700); if (Q !== q) return; make(s.reply); } return right(s.yes); }
  if (note) say(s.h, note, helpBtn()); if (fin) { q.wait = true; if (s.open) { if (q.n < s.line.length) { await sleep(700); if (Q !== q) return; make(s.line[q.n]); } await sleep(note ? 1600 : 300); if (Q !== q) return; } return right(s.yes); } theirs();
}
/** Последний ход задачи на мат: годится любой мат. */
const mates = m => { if (Q.kind !== 'pz' || Q.n !== step().line.length - 1 || !/^m/.test(Q.p.k || '')) return false; C.make(Q.S, m); const r = C.check(Q.S) && !C.any(Q.S); C.undo(Q.S); return r; };
/** Ход соперника в цепочке, если очередь его; дальше снова ваш ход. */
async function theirs() {
  const q = Q, s = step(), me = s.open || C.load(s.fen).s; q.wait = true; if (q.S.s !== me) { await sleep(q.n ? 750 : 500); if (Q !== q || step() !== s) return; make(s.line[q.n]); } q.wait = false;
  if (s.tell) { const u = s.line[q.n]; T.arrows([[C.sq(u.slice(0, 2)), C.sq(u.slice(2, 4)), 'hint']]); if (!q.n || q.n === 1 && me < 0) say(s.h, 'Сделайте ход, который показывает стрелка. Зачем он нужен — расскажу сразу после.', []); } else if (!s.notes || !q.n) say(s.h, q.n && q.kind === 'pz' ? 'Верно, продолжайте.' : s.p || 'Делайте ходы сами. Ошибётесь — подскажу.', helpBtn());
}
async function wrong(m, u) {
  const q = Q, s = step(), fen = C.save(q.S), S = C.load(fen), mv = ride(q.S, m); C.make(S, m); q.miss++; q.bad++; q.wait = true; T.set(S.b, mv); T.marks({ bad: [mv.t], chk: C.check(S) ? kingAt(S) : -1 }); T.arrows([]); beep('bad'); buzz(30);
  const again = () => { q.wait = false; T.set(q.S.b); clean(); if (s.tell) theirs(); else say(s.h, q.kind === 'pz' && q.n ? 'Верно, продолжайте.' : s.p || '', helpBtn()); }, btn = () => [...q.miss > 1 && !s.tell ? [['Показать ход', () => { again(); reveal(); }]] : [], ['Ещё раз', again, 1]]; let text = s.no && s.no[u] || s.miss || '';
  say('Не то', text || 'Проверяю этот ход…', btn(), 'no'); if (q.kind !== 'pz') return; const x = C.any(S) ? await Brain.ask('look', { fen: C.save(S) }, { ms: 350 }) : { l: [] }; if (Q !== q || !q.wait || !x) return; const b = x.l[0]; text = Talk.why(fen, m, null, b, true); if (/^m/.test(q.p.k || '') && !/мат/i.test(text)) text = b ? `Мата нет: соперник ответит ${C.san(S, b.m, true)}.` : text; if (b) T.arrows([[C.from(b.m), C.to(b.m), 'bad']]); say('Не то', text, btn(), 'no');
}
function pickSq(i) { const q = Q, s = step(), n = C.name(i); if (s.ok.includes(n)) { q.got.add(i); clean(); beep('good'); if (q.got.size === s.ok.length) right(s.yes); else say(s.h, `Верно. Осталось найти: ${s.ok.length - q.got.size}.`, helpBtn()); } else { q.miss++; q.bad++; T.marks({ ...T.m, bad: [i] }); beep('bad'); say('Не то', s.miss, helpBtn(), 'no'); } }
function right(text) {
  const q = Q, s = step(); q.wait = true; q.told = false; beep('good'); buzz(15); if (q.kind === 'pz') return solved();
  say('Верно!', text || '', [['Дальше', () => go(1), 1]], 'ok'); if (q.kind === 'op') { Prog.op[q.id] = Math.max(Prog.op[q.id] || 0, s.tell || q.bad ? 1 : 2); saveProg(); if (s.tell) q.bad = 0; } const b = $('c-acts').querySelector('.primary'); if (b && document.activeElement !== document.body) b.focus({ preventScroll: true });
}
function solved() {
  const q = Q, first = !Prog.pz[q.id], clear = !q.bad; let d = 0; if (first) { Prog.pz[q.id] = clear ? 1 : 2; if (q.p.r) d = rate('pr', 'pn', q.p.r, clear ? 1 : 0); saveProg(); } else if (clear) { Prog.pz[q.id] = 1; saveProg(); } const th = q.p.th ? `Приём: ${q.p.th}. ` : '';
  say(clear ? 'Решено!' : 'Решено с подсказкой', `${th}${d ? `Ваш рейтинг ${Prog.pr} (${d < 0 ? '−' : '+'}${Math.abs(d)}).` : first ? '' : 'Эту задачу вы уже решали, рейтинг прежний.'}`, [['К списку', openTasks], ['Следующая', () => nextTask(q.set, q.id), 1]], 'ok');
}
function go(d) {
  const q = Q; q.i += d; if (q.i < q.steps.length) return begin2(); q.i = q.steps.length - 1; q.wait = true;
  if (q.kind === 'op') return say('Дебют пройден', Prog.op[q.id] === 2 ? 'Вы сыграли линию по памяти без ошибок.' : 'Были ошибки. Повторите линию ещё раз, чтобы запомнить.', [['К списку', () => openLearn('op')], ['Повторить', () => { q.i = q.steps.length - 1; q.bad = 0; begin2(); }, 1]], 'ok');
  Prog.les[q.id] = 1; delete Prog.at[q.id]; saveProg(); const nx = FLAT[FLAT.findIndex(l => l.id === q.id) + 1]; $('t-steps').innerHTML = q.steps.map(() => '<i class="on"></i>').join(''); beep('win'); say('Урок пройден', nx ? `Дальше: ${nx.name}.` : 'Вы прошли все уроки. Дальше — задачи и дебюты.', [['К списку', () => openLearn('les')], nx ? ['Следующий урок', () => startLesson(nx.id), 1] : ['К задачам', openTasks, 1]], 'ok');
}
