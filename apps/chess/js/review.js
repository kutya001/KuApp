'use strict';
/* Разбор партии: оценка каждой позиции, ошибки, лучшие ходы, график перевеса, задачи из своих ошибок, запись партии (PGN) и список прошлых партий.
 * R: { g — запись партии, ms, fens, k — какой ход на доске, v — оценки глазами белых, best — лучшие ходы, pv, done }. */
let R = null; const A = new Board($('r-board'), { can: () => false });
function openReview(id, back) {
  const g = Past.get(id), ms = g && replay(g.moves, g.start); if (!ms) return toast('Эта партия не читается', 'bad'); const o = { ...fresh({ start: g.start }), S: C.load(g.start) }; o.keys = [C.key(o.S)]; o.fens = [C.save(o.S)]; for (const m of ms) push(o, m);
  stopGame(); R = { ...o, g, back: back || (scr === 'past' ? 'past' : 'menu'), k: 0, v: [], best: [], pv: [], done: false, added: 0 }; const an = g.an && Array.isArray(g.an.v) && g.an.v.length === o.fens.length && Array.isArray(g.an.b) ? g.an : null;
  if (an && an.v.every(v => isInt(v, -30000, 30000))) { R.v = an.v.slice(); R.best = o.fens.map((f, i) => typeof an.b[i] === 'string' && C.byUci(C.load(f), an.b[i]) || 0); R.pv = an.p && an.p.length === o.fens.length ? o.fens.map((f, i) => replay(String(an.p[i] || ''), f) || []) : R.best.map(m => m ? [m] : []); R.done = true; }
  A.turn(g.mode !== 'two' && g.mode !== 'pgn' && g.me < 0); show('review'); drawReview(); if (!R.done) analyse(R);
}
async function analyse(r) {
  for (let i = 0; i < r.fens.length; i++) {
    const S = C.load(r.fens[i]); if (!C.any(S)) { r.v[i] = C.check(S) ? -S.s * 30000 : 0; r.best[i] = 0; r.pv[i] = []; } else { const x = await Brain.ask('look', { fen: r.fens[i], old: olds(r.fens.slice(0, i + 1), S) }, { ms: 260 }); if (R !== r) return; if (!x || !x.l[0]) return; r.v[i] = Math.max(-30000, Math.min(30000, x.l[0].v * S.s)); r.best[i] = x.l[0].m; r.pv[i] = x.l[0].pv; }
    while (R === r && document.hidden) await new Promise(f => setTimeout(f, 300)); if (R !== r) return; $('r-bar').style.width = `${(i + 1) / r.fens.length * 100}%`; if (i === r.k || i === r.k - 1) card(); if (i % 4 === 3) graph();
  }
  r.done = true; Past.set(r.g.id, { an: { v: r.v, b: r.best.map(m => m ? C.uci(m) : ''), p: r.pv.map(uciLine) } }); drawReview(); if (r.g.mode === 'ai' || r.g.mode === 'net') await mine(r);
}
const topOf = (r, i) => ({ m: r.best[i], v: r.v[i] * C.load(r.fens[i]).s, pv: r.pv[i] }), ready = (r, i) => r.v[i] !== undefined && r.v[i + 1] !== undefined;
/** Насколько плох ход i: 0…3; лучший ход движка всегда хорош. */
function gradeOf(r, i) { if (!ready(r, i) || r.ms[i] === r.best[i]) return 0; const a = topOf(r, i), s = C.load(r.fens[i]).s; return Talk.grade(a.v, -r.v[i + 1] * s); }
function exactOf(r, s) { let n = 0, sum = 0; r.ms.forEach((m, i) => { const t = C.load(r.fens[i]).s; if (t !== s) return; n++; sum += Talk.exact(m === r.best[i] ? 0 : Talk.win(r.v[i] * s) - Talk.win(r.v[i + 1] * s)); }); return n ? Math.round(sum / n) : null; }
/** Свои ошибки → задачи: берём позиции, где верный ход заметно лучше любого другого. */
async function mine(r) {
  const l = r.ms.map((m, i) => i).filter(i => C.load(r.fens[i]).s === r.g.me && gradeOf(r, i) > 1 && r.v[i] * r.g.me > -250 && !Prog.own.some(q => q.id === `${r.g.id}:${i}`)).slice(0, 6);
  for (const i of l) { const x = await Brain.ask('look', { fen: r.fens[i] }, { ms: 600, n: 2 }); if (R !== r || !x) return; if (x.l.length < 2 || x.l[0].v - x.l[1].v < 130) continue; Prog.own.push({ id: `${r.g.id}:${i}`, fen: r.fens[i], line: [C.uci(x.l[0].m)] }); r.added++; } if (r.added) { Prog.own.splice(0, Math.max(0, Prog.own.length - OWN_MAX)); saveProg(); if (R === r) card(); }
}
function drawReview() { if (!R || scr !== 'review') return; at(R.k); $('r-title').textContent = nameOf(R.g); $('r-load').hidden = R.done; graph(); }
function at(k) {
  const r = R, was = r.k; r.k = Math.max(0, Math.min(r.ms.length, k)); const S = C.load(r.fens[r.k]), last = r.ms[r.k - 1]; A.set(S.b, r.k === was + 1 ? ride(C.load(r.fens[was]), last) : undefined); const bad = r.k ? gradeOf(r, r.k - 1) : 0;
  A.marks({ last: last ? [C.from(last), C.to(last)] : [], bad: bad > 1 ? [C.to(last)] : [], chk: C.check(S) ? kingAt(S) : -1 }); const b = bad ? r.best[r.k - 1] : 0; A.arrows(b ? [[C.from(b), C.to(b), 'good']] : []);
  log(r, $('r-log'), r.k, i => { const g = gradeOf(r, i); return g ? `<i class="g${g}">${Talk.MARK[g]}</i>` : ''; }); card(); graph(); for (const [id, off] of [['first', !r.k], ['prev', !r.k], ['next', r.k === r.ms.length], ['last', r.k === r.ms.length]]) $('r-acts').querySelector(`[data-a=${id}]`).disabled = off;
}
function card() {
  const r = R, k = r.k, i = k - 1; let h = '', p = ''; const v = r.v[k];
  if (!k) { if (!r.done) { h = 'Разбираю партию'; p = 'Проверяю каждый ход. Листать можно уже сейчас.'; } else { const c = s => r.ms.reduce((n, m, j) => n + (C.load(r.fens[j]).s === s && gradeOf(r, j) > 1 ? 1 : 0), 0), one = s => `${exactOf(r, s) === null ? '—' : exactOf(r, s) + '%'}, ошибок: ${c(s)}`; h = 'Точность игры'; p = `Белые — ${one(1)}. Чёрные — ${one(-1)}.${r.added ? ` В «Задачи» добавлено из ваших ошибок: ${r.added}.` : ''}`; } }
  else { const g = gradeOf(r, i), a = ready(r, i) ? topOf(r, i) : null; h = `${sanAt(r, i)}${Talk.MARK[g]}`; if (!a) p = 'Этот ход ещё проверяю.'; else if (g) p = `${Talk.WORD[g]}. ${Talk.why(r.fens[i], r.ms[i], a, r.best[k] ? { m: r.best[k], v: -r.v[k] * C.load(r.fens[i]).s, pv: r.pv[k] } : null)}`; else p = r.ms[i] === r.best[i] ? 'Лучший ход.' : 'Хороший ход.'; }
  $('r-h').textContent = h; $('r-p').textContent = p; $('r-v').textContent = v === undefined ? '' : Math.abs(v) === 30000 ? 'мат' : Talk.show(v); $('r-v').title = 'Перевес: плюс — у белых, минус — у чёрных';
}
/** График перевеса: доля белых сверху вниз, точки — ошибки. Нажатие ставит на доску позицию этого хода. */
function graph() {
  const r = R, n = r.ms.length, e = $('r-graph'); if (!n) { e.innerHTML = ''; return; } const X = i => +(i / n * 1000).toFixed(1), Y = v => +(100 - Talk.win(v)).toFixed(1), l = []; for (let i = 0; i <= n && r.v[i] !== undefined; i++) l.push([X(i), Y(r.v[i])]); if (!l.length) return;
  e.innerHTML = `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="w" d="M0 100L${l.map(p => p.join(' ')).join('L')}L${l[l.length - 1][0]} 100Z"/><path class="mid" d="M0 50H1000"/><path class="ln" d="M${l.map(p => p.join(' ')).join('L')}"/><path class="at" d="M${X(r.k)} 0V100"/></svg>${r.ms.map((m, i) => { const g = gradeOf(r, i); return g > 1 ? `<i class="g${g}" style="left:${X(i + 1) / 10}%;top:${Y(r.v[i + 1])}%"></i>` : ''; }).join('')}`; e.setAttribute('aria-valuenow', r.k); e.setAttribute('aria-valuemax', n); e.setAttribute('aria-valuetext', r.k ? `ход ${sanAt(r, r.k - 1)}` : 'начало партии');
}
const graphAt = e => { if (!R) return; const b = $('r-graph').getBoundingClientRect(); at(Math.round((e.clientX - b.left) / b.width * R.ms.length)); };
$('r-graph').onpointerdown = e => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {} graphAt(e); }; $('r-graph').onpointermove = e => { if (e.buttons) graphAt(e); };
$('r-acts').innerHTML = [['first', 'К началу'], ['prev', 'Ход назад'], ['next', 'Ход вперёд'], ['last', 'К концу'], ['more', 'Ещё']].map(([a, n]) => `<button class="ku-btn" data-a="${a}" aria-label="${n}">${icon(IC[a])}</button>`).join('');
$('r-acts').onclick = e => { const b = e.target.closest('button'); if (!b || !R) return; const a = b.dataset.a; if (a === 'more') return openPgn(); at({ first: 0, prev: R.k - 1, next: R.k + 1, last: R.ms.length }[a]); beep(a === 'next' || a === 'prev' ? 'move' : ''); };
$('r-log').onclick = e => { const b = e.target.closest('button'); if (b && R) at(+b.dataset.k); };

/* ── Запись партии ── */
const pgnOf = r => { const g = r.g, you = 'Вы', foe = g.mode === 'ai' ? `Компьютер, уровень ${g.lvl}` : g.foe || 'Соперник', w = g.mode === 'two' ? 'Белые' : g.me > 0 ? you : foe, b = g.mode === 'two' ? 'Чёрные' : g.me > 0 ? foe : you, d = new Date(g.d); return C.toPgn({ tags: g.tags || { White: w, Black: b, Date: `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` }, start: g.start || '', moves: r.ms, res: g.res }); };
function openPgn() { $('pgn-h').textContent = 'Запись партии'; $('pgn-p').textContent = 'Формат PGN открывают все шахматные программы и сайты.'; $('pgn-t').value = pgnOf(R); $('pgn-t').readOnly = true; $('btn-copy').hidden = $('btn-del').hidden = $('btn-flip').hidden = false; $('btn-load').hidden = true; openOv('ov-pgn'); }
function openLoad() { $('pgn-h').textContent = 'Загрузить партию'; $('pgn-p').textContent = 'Вставьте запись в формате PGN. Можно просто ходы: 1. e4 e5 2. Кf3'; $('pgn-t').value = ''; $('pgn-t').readOnly = false; $('btn-copy').hidden = $('btn-del').hidden = $('btn-flip').hidden = true; $('btn-load').hidden = false; openOv('ov-pgn'); $('pgn-t').focus(); }
$('btn-copy').onclick = async () => { try { await navigator.clipboard.writeText($('pgn-t').value); } catch (e) { $('pgn-t').select(); try { if (!document.execCommand('copy')) throw 0; } catch (x) { return toast('Выделите текст и скопируйте его сами'); } } toast('Запись скопирована', 'good'); };
$('btn-flip').onclick = () => { closeOv('ov-pgn'); A.turn(!A.flip); };
$('btn-del').onclick = async () => { if (!R || !await KuArcade.confirm('Она исчезнет из списка ваших партий.', { title: 'Удалить партию?', ok: 'Удалить', cancel: 'Оставить', danger: true })) return; Past.del(R.g.id); R = null; Brain.drop(); openPast(); };
$('btn-load').onclick = () => { const x = C.ofPgn($('pgn-t').value); if (x.err) return toast(x.err, 'bad'); if (!x.moves.length) return toast('Ходов в тексте нет', 'bad'); const id = uid(), cut = s => String(s || '').slice(0, 60), t = x.tags; Past.add({ id, d: Date.now(), mode: 'pgn', me: 1, lvl: 0, foe: '', res: x.res, why: '', moves: uciLine(x.moves), ...x.start ? { start: x.start } : {}, tags: { White: cut(t.White) || 'Белые', Black: cut(t.Black) || 'Чёрные', ...t.Date ? { Date: cut(t.Date) } : {}, ...t.Event ? { Event: cut(t.Event) } : {} } }); closeOv('ov-pgn'); openReview(id, 'past'); };

/* ── Список прошлых партий ── */
const nameOf = g => g.mode === 'pgn' ? `${g.tags && g.tags.White || 'Белые'} — ${g.tags && g.tags.Black || 'Чёрные'}` : g.mode === 'two' ? 'Партия вдвоём' : g.mode === 'net' ? `По сети: ${g.foe || 'соперник'}` : `Компьютер, уровень ${g.lvl}`;
function openPast() {
  stopGame(); R = null; const l = Past.all(); show('past'); const res = g => g.mode === 'two' || g.mode === 'pgn' ? [g.res === '1/2-1/2' ? 'ничья' : g.res === '*' ? 'не закончена' : g.res.replace('-', ':'), ''] : g.res === '1/2-1/2' ? ['ничья', ''] : g.res === '*' ? ['отменена', ''] : g.res === '1-0' === g.me > 0 ? ['победа', 'win'] : ['поражение', 'loss'];
  $('past-l').innerHTML = l.length ? `<ul class="l-sec">${l.map(g => { const n = Math.ceil(g.moves.split(' ').length / 2), [t, c] = res(g); return `<li><button data-id="${esc(g.id)}">${Pieces.svg(g.mode === 'two' || g.mode === 'pgn' ? 6 : 6 * g.me)}<span>${esc(nameOf(g))}<em>${day(g.d)}, ${n} ${plural(n, 'ход', 'хода', 'ходов')}${g.an ? ', разобрана' : ''}</em></span><small class="${c}">${t}</small></button></li>`; }).join('')}</ul>` : '<div class="l-sec none"><h3>Здесь будут ваши партии</h3><p>Сыграйте партию или загрузите готовую запись — её можно разобрать ход за ходом.</p></div>';
}
$('past-l').onclick = e => { const b = e.target.closest('button'); if (b) openReview(b.dataset.id, 'past'); }; $('btn-import').onclick = openLoad;
