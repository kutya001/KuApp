'use strict';
/* Бой. G: { mode: ai | hot | net, p: [сторона 0, сторона 1], view — чьими глазами смотрим, turn — кто стреляет, busy — снаряд в полёте, over, sec }.
 * Против компьютера и по сети сторона 0 — всегда я. */
const foeB = () => G.p[1 - G.view], meB = () => G.p[G.view];
const myTurn = () => !!G && !G.over && (G.mode === 'hot' || G.turn === 0);
function begin(mode, p, o) {
  stopAll(); G = { mode, p, view: 0, turn: 0, busy: false, over: false, sec: 0, lvl: '', ...o }; PL = null; cur = null; names();
  if (mode === 'ai') Save.put(G);
  if (G.turn === 1 && mode === 'ai') { say(`Ходит ${p[1].name}`, 'Подождите'); foeMove(); } else say(mode === 'hot' ? 'Игрок 1, ваш ход' : 'Ваш ход', 'Нажмите на клетку соперника', 'me');
}
function names() { $('n-foe').textContent = foeB().name; $('n-me').textContent = G.mode === 'hot' ? meB().name : 'Ваш флот'; $('last').textContent = ''; fleets(); }
/** Полоски кораблей: какие потоплены. По сети целые корабли соперника известны только числом. */
function fleets() {
  for (const [id, b] of [['f-foe', foeB()], ['f-me', meB()]]) {
    const gone = b.ships.filter(Sea.sunk).map(s => s.l), left = 10 - gone.length, e = $(id); e.textContent = '';
    for (const l of Sea.FLEET) { const i = document.createElement('i'), at = gone.lastIndexOf(l); i.style.setProperty('--l', l); if (at >= 0) { gone.splice(at, 1); i.className = 'x'; } e.append(i); }
    e.setAttribute('aria-label', `Целых кораблей: ${left} из 10`);
  }
  sea.classList.toggle('wait', !G.over && !myTurn());
}
function say(a, b, k) { $('st-t').textContent = a; $('st-s').textContent = b; $('st').className = 'bt-st' + (k ? ' t-' + k : ''); tellReader(a + '. ' + b); }
/** Слова после выстрела: mine — стрелял я (или тот, кто держит телефон). */
function tell(mine, r, x, y, l, who) {
  const cell = Sea.cell(x, y);
  if (!mine) $('last').textContent = `${who}: ${cell} — ${{ miss: 'мимо', hit: 'ранил', sunk: 'потопил' }[r]}`;
  if (r === 'miss') return mine ? say('Мимо', `Ходит ${who}`) : say('Ваш ход', `${who} — мимо, ${cell}`, 'me');
  // заголовок короткий: рядом с часами на узком телефоне мало места, подробности — строкой ниже
  if (mine) say(r === 'sunk' ? 'Потопили' : 'Попали', (r === 'sunk' ? `Корабль ${Sea.NAME[l]}. ` : '') + 'Стреляйте ещё раз', 'hit');
  else say(r === 'sunk' ? 'Корабль потоплен' : `Попадание, ${cell}`, (r === 'sunk' ? `Ваш ${Sea.NAME[l]}. ` : '') + `${who} стреляет ещё раз`, 'hit');
}
function boom(b, r, x, y) {
  if (!calm()) (b.fx = b.fx || []).push(r === 'miss' ? { k: 'splash', x, y, t: clock, d: .9 } : { k: 'boom', x, y, t: clock, d: r === 'sunk' ? .9 : .6, big: r === 'sunk' });
  beep(r); if (r !== 'miss') buzz(r === 'sunk' ? [40, 40, 80] : 30);
}
/** Снаряд полетел; возвращает, сколько ему лететь, мс. */
function shell(b, x, y) { const d = calm() ? 0 : .3; if (d) (b.fx = b.fx || []).push({ k: 'shell', x, y, t: clock, d }); beep('shot'); return d * 1000; }

/** Игрок выбрал клетку. */
function tap(x, y) {
  if (!myTurn() || G.busy || paused()) return;
  if (foeB().m[y * Sea.N + x]) return say('Сюда уже стреляли', 'Выберите другую клетку', 'me');
  cur = null; if (G.mode === 'net') return shootNet(x, y); shoot(x, y);
}
function shoot(x, y) { const by = G.turn, b = G.p[1 - by]; G.busy = true; later(() => land(by, b, x, y), shell(b, x, y)); }
function land(by, b, x, y) {
  const r = Sea.fire(b, x, y), A = G.p[by], hot = G.mode === 'hot'; if (!r) { G.busy = false; return; }
  A.shots++; if (r.r !== 'miss') A.good++; boom(b, r.r, x, y); G.busy = false;
  if (r.win) return finish(by);
  if (r.r === 'miss') G.turn = 1 - by;
  fleets(); if (G.mode === 'ai') Save.put(G);
  const other = G.p[1 - by].name;
  if (hot && r.r === 'miss') {
    G.busy = true; say('Мимо', 'Ход переходит');
    return later(() => passTo(`Передайте телефон: ${other}`, `${A.name}: ${Sea.cell(x, y)} — мимо`, () => { G.view = G.turn; G.busy = false; names(); say(`${meB().name}, ваш ход`, `${A.name} — мимо, ${Sea.cell(x, y)}`, 'me'); show('battle'); }), calm() ? 500 : 1100);
  }
  tell(hot || by === 0, r.r, x, y, r.s && r.s.l, hot || by ? A.name : other);
  if (G.mode === 'ai' && G.turn === 1) foeMove();
}
function foeMove() { later(() => { if (!G || G.over || G.turn !== 1) return; const i = SeaAI.aim(Sea.view(G.p[0]), G.lvl); shoot(i % Sea.N, i / Sea.N | 0); }, 850); }

/** Конец партии. by — победившая сторона, why — пояснение вместо обычного. */
function finish(by, why) {
  stopAll(); G.over = true; G.busy = false; cur = null; $('tm').hidden = true; const hot = G.mode === 'hot', win = by === 0, a = G.p[hot ? by : 0];
  if (G.mode === 'ai') { Save.drop(); KuArcade.finish(win ? 'win' : 'loss', win ? { score: a.shots, lower: true, mode: G.lvl } : { mode: G.lvl }); }
  $('o-t').textContent = hot ? `Победил ${G.p[by].name.toLowerCase()}` : win ? 'Победа' : 'Поражение'; $('o-t').className = hot || win ? 'win' : 'lose';
  $('o-s').textContent = why || (hot || win ? 'Весь флот соперника потоплен' : 'В этот раз соперник был точнее'); $('o-xp').textContent = ''; $('o-n').hidden = true;
  $('o-st').textContent = ''; for (const [b, s] of [[a.shots, 'выстрелов'], [a.shots ? Math.round(a.good / a.shots * 100) + '%' : '—', 'попаданий'], [fmtT(G.sec), 'время']]) { const d = document.createElement('div'), n = document.createElement('b'); n.textContent = b; d.append(n, s); $('o-st').append(d); }
  againButton(); fleets(); say($('o-t').textContent, 'Партия окончена', hot || win ? 'me' : 'hit'); const g = G; timers.push(setTimeout(() => { if (G === g && scr === 'battle') openOv('ov-over'); }, calm() ? 300 : 1200));
}
function againButton(text, off) { $('btn-again').textContent = text || 'Ещё раз'; $('btn-again').disabled = !!off; }
$('btn-again').onclick = () => { if (G.mode === 'net') return againNet(); startPlace(G.mode); };

/* Поле соперника: клетка выбирается при касании, выстрел — когда палец отпущен. Увели за край — выстрела нет. */
const hit = e => { const [x, y] = cellAt(fcv, e).map(Math.floor); return x >= 0 && y >= 0 && x < Sea.N && y < Sea.N ? [x, y] : null; };
let aimId = null;
fcv.addEventListener('pointerdown', e => { if (!myTurn() || G.busy || aimId !== null || e.button) return; aimId = e.pointerId; try { fcv.setPointerCapture(e.pointerId); } catch (err) {} cur = hit(e); });
fcv.addEventListener('pointermove', e => { if (aimId === null ? e.pointerType === 'mouse' : e.pointerId === aimId) cur = myTurn() ? hit(e) : null; });
fcv.addEventListener('pointerup', e => { if (e.pointerId !== aimId) return; aimId = null; const c = hit(e); cur = null; if (c) tap(...c); });
fcv.addEventListener('pointercancel', () => { aimId = null; cur = null; });
fcv.addEventListener('pointerleave', () => { if (aimId === null) cur = null; });
function moveCursor(dx, dy) {
  const c = cur || [4 - dx, 4 - dy]; cur = [Math.max(0, Math.min(Sea.N - 1, c[0] + dx)), Math.max(0, Math.min(Sea.N - 1, c[1] + dy))];
  tellReader(Sea.cell(...cur) + ', ' + ['не проверена', 'мимо', 'попадание', 'пусто'][foeB().m[cur[1] * Sea.N + cur[0]]]);
}
