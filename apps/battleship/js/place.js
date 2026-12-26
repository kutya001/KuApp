'use strict';
/* Расстановка кораблей: перетаскивание, поворот, случайно, клавиатура. PL: { mode, ships, dock — ещё не поставленные, who — чей флот при игре вдвоём }. */
const dcv = $('drag');
function startPlace(mode, name) { G = null; stopAll(); PL = { mode, name: name || '', ships: [], dock: [...Sea.FLEET], drag: null, ghost: null, sel: null, who: 0, left: null }; placeText(); show('place'); }
function placeText() {
  $('p-t').textContent = PL.mode === 'hot' ? `Игрок ${PL.who + 1}: ваши корабли` : 'Расставьте корабли';
  $('p-s').textContent = PL.mode === 'net' ? `Соперник: ${PL.name}` + (PL.left === null ? '' : ` · осталось ${fmtT(PL.left)}`) : PL.mode === 'hot' ? 'Второй игрок пусть не смотрит' : `Компьютер, уровень «${LEVELS[settings.lvl]}»`;
}
function drawDock() {
  if (!PL) return;
  const d = $('dock'), k = sea.classList.contains('d') ? 30 : 22; d.textContent = '';
  if (!PL.dock.length) { const s = document.createElement('span'); s.className = 'done'; s.textContent = 'Все корабли на месте. Можно в бой.'; d.append(s); }
  PL.dock.forEach((l, i) => {
    const b = document.createElement('button'), c = document.createElement('canvas'); b.dataset.i = i; b.setAttribute('aria-label', `Корабль: ${Sea.NAME[l]}. Нажмите, чтобы поставить`);
    fitCanvas(c, l * k, k); drawShip(ctxOf(c), 0, 0, k, l, false); b.append(c); d.append(b);
  });
  $('p-ok').disabled = PL.dock.length > 0; $('p-clear').disabled = !PL.ships.length;
}
const where = s => `${Sea.NAME[s.l]}, ${Sea.cell(s.x, s.y)}, ${s.v ? 'стоит вертикально' : 'стоит горизонтально'}`;
function dockPut(i) {
  const l = PL.dock[i], o = Sea.spots(PL.ships, l); if (!o.length) return toast('Места не осталось: подвиньте другие корабли');
  const s = o[Sea.rnd(o.length)]; PL.ships.push(s); PL.dock.splice(i, 1); PL.sel = null; drawDock(); tellReader(where(s));
}
function randomPlace() { PL.ships = Sea.random(); PL.dock = []; PL.sel = PL.ghost = PL.drag = null; dcv.style.display = 'none'; drawDock(); }
function rotate(s) {
  if (s.l === 1) return;
  const o = [];                                          // корабль крутится вокруг любой своей клетки — берём ближайшее подходящее место
  for (let i = 0; i < s.l; i++) for (let j = 0; j < s.l; j++) { const n = { x: s.x + (s.v ? -i : j), y: s.y + (s.v ? j : -i), l: s.l, v: !s.v }; if (Sea.canPlace(PL.ships, n, s)) o.push([i + j, n]); }
  if (!o.length) return toast('Здесь не развернуть: мешает соседний корабль');
  Object.assign(s, o.sort((a, b) => a[0] - b[0])[0][1]); buzz(10); tellReader(where(s));
}
/** Стрелки: сдвинуть выбранный корабль, перескочив занятое место. */
function nudge(dx, dy) {
  const s = PL.sel || (PL.sel = PL.ships[0]); if (!s) return;
  for (let n = 1; n < Sea.N; n++) { const t = { ...s, x: s.x + dx * n, y: s.y + dy * n }; if (Sea.canPlace(PL.ships, t, s)) { Object.assign(s, t); break; } }
  tellReader(where(s));
}
function nextShip() { if (!PL.ships.length) return; PL.sel = PL.ships[(PL.ships.indexOf(PL.sel) + 1) % PL.ships.length]; tellReader('Выбран ' + where(PL.sel)); }

const cellAt = (cv, e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - cv._l) / cv._k, (e.clientY - r.top - cv._l) / cv._k]; };
function beginDrag(e, d) { PL.sel = null; PL.drag = { ...d, sx: e.clientX, sy: e.clientY, touch: e.pointerType !== 'mouse', id: e.pointerId }; }
pcv.addEventListener('pointerdown', e => {
  if (!PL || PL.drag) return; const [x, y] = cellAt(pcv, e), s = Sea.at(PL.ships, Math.floor(x), Math.floor(y));
  if (s) beginDrag(e, { l: s.l, v: s.v, gx: x - s.x, gy: y - s.y, from: s });
});
$('dock').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b && !PL.drag) { const l = PL.dock[b.dataset.i]; beginDrag(e, { l, v: false, gx: l / 2, gy: .5, di: +b.dataset.i }); } });
$('dock').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !e.detail) { dockPut(+b.dataset.i); ($('dock').querySelector('button') || $('p-ok')).focus(); } });      // Enter с клавиатуры и чтение с экрана
addEventListener('pointermove', e => {
  const d = PL && PL.drag; if (!d || e.pointerId !== d.id || !d.on && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 7) return;
  const k = pcv._k, up = d.touch ? k * 1.1 : 0, x = e.clientX - d.gx * k, y = e.clientY - d.gy * k - up;      // под пальцем корабль не виден — приподнимаем
  if (!d.on) { d.on = true; fitCanvas(dcv, (d.v ? 1 : d.l) * k, (d.v ? d.l : 1) * k); const c = ctxOf(dcv); c.clearRect(0, 0, 999, 999); drawShip(c, 0, 0, k, d.l, d.v); dcv.style.display = 'block'; dcv.style.opacity = .7; }
  dcv.style.transform = `translate(${x}px,${y}px)`;
  const r = pcv.getBoundingClientRect(), s = { x: Math.round((x - r.left - pcv._l) / k), y: Math.round((y - r.top - pcv._l) / k), l: d.l, v: d.v }, [a, b, c2, d2] = Sea.box(s);
  PL.ghost = a > -2 && b > -2 && c2 < Sea.N + 1 && d2 < Sea.N + 1 ? { ...s, ok: Sea.canPlace(PL.ships, s, d.from) } : null;
});
function endDrag(e) {
  const d = PL && PL.drag; if (!d || e.pointerId !== d.id) return;
  const g = PL.ghost; PL.drag = PL.ghost = null; dcv.style.display = 'none';
  if (e.type === 'pointercancel') return;
  if (!d.on) { if (d.from) rotate(d.from); else dockPut(d.di); return; }
  if (g && g.ok) { const s = { x: g.x, y: g.y, l: g.l, v: g.v }; if (d.from) Object.assign(d.from, s); else { PL.ships.push(s); PL.dock.splice(d.di, 1); } buzz(10); }
  else if (g) toast('Так нельзя: корабли не касаются друг друга');
  else if (d.from) { PL.ships.splice(PL.ships.indexOf(d.from), 1); PL.dock.push(d.l); PL.dock.sort((a, b) => b - a); }                    // унесли с поля — обратно в запас
  drawDock();
}
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
$('p-rand').onclick = () => { randomPlace(); buzz(10); };
$('p-clear').onclick = () => { PL.ships = []; PL.dock = [...Sea.FLEET]; PL.sel = null; drawDock(); };
$('p-ok').onclick = () => {
  if (!PL || PL.dock.length) return;
  if (PL.mode === 'net') return sendFleet(PL.ships);
  if (PL.mode === 'ai') { const lvl = settings.lvl; begin('ai', [Sea.side(PL.ships, 'Вы'), Sea.side(SeaAI.fleet(lvl), 'Компьютер')], { lvl }); return show('battle'); }
  if (!PL.who) { const first = PL.ships; return passTo('Передайте телефон второму игроку', 'Он расставит свои корабли', () => { startPlace('hot'); PL.first = first; PL.who = 1; placeText(); }); }
  begin('hot', [Sea.side(PL.first, 'Игрок 1'), Sea.side(PL.ships, 'Игрок 2')]); passTo('Передайте телефон первому игроку', 'Он стреляет первым', () => show('battle'));
};
