'use strict';
/* Ход партии: очередь показов, мои ходы, ходы компьютера, итог. G: { mode: 'ai' | 'net', F, lvl, sec, me, names, over }. */
let G = null, timers = [], queue = [], showing = false;
const DLG = '.ku-dialog.open, .kn-ov', isOpen = id => $(id).classList.contains('open'), OVERLAYS = ['ov-pause', 'ov-over', 'ov-rules', 'ov-set'];
const paused = () => document.hidden || OVERLAYS.some(isOpen) || !!document.querySelector(DLG);
/** Отложить ход. Пока открыто окно или вкладка скрыта, компьютер ждёт. */
const later = (fn, ms) => { const g = G, run = () => { if (G !== g) return; if (paused()) later(fn, 250); else fn(); }; timers.push(setTimeout(run, ms)); };
const stopAll = () => { timers.forEach(clearTimeout); timers = []; queue = []; showing = false; };
const plural = (n, a, b, c) => { const k = n % 100, d = n % 10; return k > 10 && k < 20 ? c : d === 1 ? a : d > 1 && d < 5 ? b : c; };

/** Показать по очереди: карта ложится, и только потом стол убирают. */
function push(v, hold = 260) { queue.push([v, hold]); pump(); }
function pump() {
  if (showing || !queue.length) return; const [v, hold] = queue.shift(), g = G; showing = true; v.ready = false; paint(v); talk(v); if (v.sound) beep(v.sound); controls();
  setTimeout(() => { if (G !== g) return; showing = false; if (queue.length) pump(); else settle(); }, calm() ? Math.min(hold, 120) : hold);
}
/** Всё показано: теперь можно ходить. */
function settle() {
  if (!G || !V) return; const F = V.F; if (F.ph === 'over') return G.end && G.end();
  V.ready = F.turn === G.me && !G.wait && !F.out.includes(G.me); if (V.ready) { beep('turn'); buzz(12); } mark(); controls(); if (G.mode === 'ai') aiTurn();
}
/** Из прошлого показа, хода и нового состояния — что показать: если заход кончился этим ходом, сначала карта ложится на стол. */
function steps(old, F, by, mv, base) {
  const took = old && !!(old.take || mv && mv.a === 'take'), closed = old && old.tbl.length && !F.tbl.length;
  if (closed) {
    if (mv && mv.c !== undefined && mv.c !== null && (mv.a !== 'beat' || old.tbl[mv.i])) {      // по сети часть ходов могла не дойти: такой пары мы ещё не видели
      const P = Durak.copy(old), k = P.hands[by].indexOf(mv.c); P.hands[by].splice(k < 0 ? 0 : k, 1); if (mv.a === 'beat') P.tbl[mv.i][1] = mv.c; else P.tbl.push([mv.c, null]); push({ ...base, F: P, by, mv, sound: 'card' }, 620); }
    else push({ ...base, F: old, by, mv }, 420);
    push({ ...base, F, done: took ? 'take' : 'bin', sound: took ? 'take' : 'bin' }, 480);
  } else push({ ...base, F, by, mv, sound: mv && mv.c !== undefined && mv.c !== null ? 'card' : '' }, 300);
}
function talk(v) { if (v.mv && v.by !== v.me && v.by !== undefined) { const t = { take: 'Беру', pass: v.F.take ? 'Хватит' : 'Бито', move: 'Перевожу' }[v.mv.a]; if (t) speak(v.by, t); } }

/* ── Кнопки и подсказка ── */
const nm = s => s === G.me ? 'Вы' : G.names[s];
function hint() {
  const F = V.F, me = G.me, left = F.tbl.filter(p => p[1] === null).length; if (F.ph === 'over') return ['Партия окончена', ''];
  if (V.done === 'take' && showing) return [`${nm(V.by === undefined ? me : V.by)}`, '']; if (F.out.includes(me)) return ['Вы вышли!', 'Смотрим, кто останется'];
  if (F.turn !== me) return [F.turn === F.def ? `${nm(F.turn)} отбивается` : F.tbl.length ? `${nm(F.turn)} подкидывает` : `Ходит ${nm(F.turn)}`, F.def === me && F.take ? 'Вы берёте' : F.def === me && !F.tbl.length ? 'Приготовьтесь отбиваться' : ''];
  if (me === F.def) return ['Отбивайтесь', left > 1 ? `Непобитых карт: ${left}` : F.tbl.length && Durak.legal(F, me).some(m => m.a === 'move') ? 'Можно и перевести' : ''];
  return !F.tbl.length ? ['Ваш ход', F.n > 2 ? `Отбивается ${nm(F.def)}` : 'Выберите карту'] : F.take ? [`${nm(F.def)} берёт`, 'Можно докинуть'] : ['Подкидывайте', 'или нажмите «Бито»'];
}
function controls() {
  if (!G || !V) return; const F = V.F, me = G.me, [a, b] = hint(), on = V.ready; $('st-t').textContent = a; $('st-s').textContent = b; $('st').classList.toggle('me', !!on);
  const opt = sel !== null && on ? Durak.legal(F, me).filter(m => m.c === sel) : [], beat = opt.filter(m => m.a === 'beat');
  $('a-beat').hidden = !(beat.length && opt.some(m => m.a === 'move')); $('a-move').hidden = !opt.some(m => m.a === 'move'); $('a-take').hidden = !(on && Durak.canTake(F, me)); $('a-pass').hidden = !(on && Durak.canPass(F, me)); $('a-pass').textContent = F.take ? 'Хватит' : 'Бито';
  $('tip').textContent = sel !== null && beat.length > 1 ? 'Нажмите, какую карту побить' : ''; $('tip').hidden = !$('tip').textContent; const n = F.hands[me].length; $('mine').textContent = `${n} ${plural(n, 'карта', 'карты', 'карт')}`;
}
/** Нажали на свою карту. Один смысл — ходим сразу, два — спрашиваем кнопками. */
function choose(c) {
  if (!V || !V.ready) return; const F = V.F, opt = Durak.legal(F, G.me).filter(m => m.c === c);
  if (!opt.length) { sel = null; mark(); controls(); const e = sprites.get('c' + c); if (e && !calm()) e.animate([{ rotate: '0deg' }, { rotate: '-4deg' }, { rotate: '4deg' }, { rotate: '0deg' }], 220); toast(F.turn === F.def ? 'Этой картой не побить' : F.tbl.length ? F.tbl.length >= F.lim ? 'Больше подкинуть нельзя' : 'Таких карт на столе нет' : 'Так нельзя'); return; }
  if (opt.length === 1) return act(opt[0]); sel = sel === c ? null : c; mark(); controls();
}
function act(m) { if (!V || !V.ready) return; sel = held = null; V.ready = false; mark(); buzz(10); if (G.mode === 'net') sendMove(m); else turn(G.me, m); }

/* ── Против компьютера ── */
const base = () => ({ me: G.me, names: G.names, bot: G.bot, off: G.off });
function startAI(s) {
  leaveNet(); stopAll(); clearTable(); const n = s ? s.F.n : settings.n, F = s ? s.F : Durak.deal(n, settings.tr, Durak.shuffle(Math.random));
  G = { mode: 'ai', F, lvl: s ? s.lvl : settings.lvl, sec: s ? s.sec : 0, me: 0, names: ['Вы', ...BOTS].slice(0, n), bot: F.hands.map((_, i) => i > 0), off: F.hands.map(() => false), over: false, end: overAI }; show('game'); Save.put(G);
  push({ ...base(), F: Durak.copy(F) }, 500);
}
function turn(s, m) { const old = Durak.copy(G.F); if (!Durak.apply(G.F, s, m)) return settle(); if (G.F.ph === 'play') Save.put(G); else { Save.drop(); credit(); } steps(old, Durak.copy(G.F), s, m, base()); }
function aiTurn() { const s = G.F.turn; if (s === G.me) return; later(() => { if (G.F.turn === s && !showing) turn(s, DurakAI.pick(G.F, s, G.lvl)); }, G.F.out.includes(G.me) ? 260 : G.F.turn === G.F.def ? 620 : 480); }
const outcome = F => F.fool < 0 ? 'draw' : F.fool === G.me ? 'loss' : 'win';
/** Засчитать партию сразу, не дожидаясь показа последних карт: игру могут закрыть раньше. */
function credit() { if (G.paid) return; G.paid = true; const F = G.F; KuArcade.finish(outcome(F), { mode: `${G.lvl} ${F.n}${F.tr ? ' переводной' : ''}` }); }
function overAI() {
  if (G.over) return; G.over = true; Save.drop(); credit(); final(outcome(G.F), G.F, '');
}
/** Окно итога — общее для компьютера и сети. */
function final(r, F, why) {
  beep(r === 'loss' ? 'lose' : 'win'); buzz(r === 'loss' ? 60 : [20, 40, 20]); const place = F.out.indexOf(G.me); $('o-t').textContent = r === 'draw' ? 'Ничья' : r === 'loss' ? 'Вы в дураках' : place === 0 && F.n > 2 ? 'Вы вышли первым!' : 'Победа!'; $('o-t').className = r === 'win' ? 'win' : r === 'loss' ? 'lose' : '';
  $('o-s').textContent = why || (r === 'draw' ? 'Карты кончились у всех сразу' : r === 'loss' ? 'Карты остались у вас' : `В дураках: ${G.names[F.fool]}`); $('o-xp').textContent = ''; $('o-n').hidden = true; $('btn-again').textContent = 'Ещё партию'; $('btn-again').disabled = false;
  $('o-st').innerHTML = ''; if (F.n > 2) [...F.out, ...(F.fool >= 0 ? [F.fool] : [])].forEach((s, i) => { const d = document.createElement('div'), b = document.createElement('b'), t = document.createElement('span'); b.textContent = s === F.fool ? 'Дурак' : `${i + 1}-й`; t.textContent = nm(s); if (s === G.me) d.className = 'me'; d.append(b, t); $('o-st').append(d); });
  const g = G; setTimeout(() => { if (G === g && !isOpen('ov-over')) openOv('ov-over'); }, calm() ? 200 : 1100); tellReader($('o-t').textContent + '. ' + $('o-s').textContent);
}
