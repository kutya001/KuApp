'use strict';
/* Экраны, окна и раскладка. Общее состояние: G — бой, PL — расстановка, scr — какой экран открыт. */
const sea = $('sea'), pcv = $('cv-place'), fcv = $('cv-foe'), mcv = $('cv-me');
let G = null, PL = null, scr = 'menu', cur = null, clock = 0, timers = [];
/** Отложить ход. Пока открыто окно или вкладка скрыта, ждём: на паузе компьютер не стреляет. */
const later = (fn, ms) => { const run = () => paused() ? later(fn, 250) : fn(); timers.push(setTimeout(run, ms)); };
const stopAll = () => { timers.forEach(clearTimeout); timers = []; };
const isOpen = id => $(id).classList.contains('open');
const OVERLAYS = ['ov-pause', 'ov-over', 'ov-rules', 'ov-set'];
const paused = () => document.hidden || OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog.open');
let backTo = null;
function openOv(id) { backTo = document.activeElement; $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary, .ku-btn'); if (b) b.focus({ preventScroll: true }); }
function closeOv(id) { $(id).classList.remove('open'); if (backTo && backTo.isConnected && !OVERLAYS.some(isOpen)) backTo.focus({ preventScroll: true }); }
const toast = (t, kind) => KuArcade.toast(t, ((kind || '') + ' top').trim());
const tellReader = t => { $('live').textContent = t; };
const fmtT = s => `${s / 60 | 0}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

function show(s) {
  scr = s; document.querySelectorAll('.s').forEach(e => e.classList.toggle('on', e.dataset.s === s));
  OVERLAYS.forEach(id => $(id).classList.remove('open')); relayout();
  if (s === 'battle') fcv.focus({ preventScroll: true });
}
/** Передать телефон: корабли закрыты, пока второй игрок не нажмёт «Я готов». */
function passTo(t, s, fn) { $('ps-t').textContent = t; $('ps-s').textContent = s; $('ps-ok').onclick = fn; show('pass'); }
function waitFor(t, s) { $('w-t').textContent = t; $('w-s').textContent = s; if (scr !== 'wait') show('wait'); }

/** Размер клетки — самый большой, при котором на экран помещается всё. */
function relayout() {
  const W = sea.clientWidth, H = sea.clientHeight, m = H > W ? 'p' : H < 520 ? 'l' : 'd'; if (!W || !H) return;
  sea.className = m + (H < 620 && m === 'p' ? ' tight' : '') + (scr === 'battle' && G && !myTurn() && !G.over ? ' wait' : '');
  let foe, me, place, l = 18;
  if (m === 'p') { foe = Math.floor(Math.min((W - 26) / 10, (H * .66 - 80) / 10)); place = Math.min((W - 26) / 10, (H - 62 - 18 - (H < 620 ? 160 : 226)) / 10); me = Math.min((H - 62 - (foe * 10 + 18) - 32 - 32) / 10, (W - 190) / 10); }
  else if (m === 'l') { l = 16; foe = place = (H - 28) / 10; me = Math.min((H - 82) / 10, (W - 76 - (H - 12) - 16 - 138) / 10); }
  else { l = 24; foe = Math.min(54, (H - 173) / 10, (W - 132) / 18.2); place = Math.min(60, (H - 84) / 10, (W - 512) / 10); me = Math.floor(foe) * .82; }
  sizeBoard(fcv, foe, l); sizeBoard(pcv, place, l); me = Math.floor(me); sizeBoard(mcv, me, me >= 20 ? 16 : 0);
  fitCanvas($('hero'), innerWidth, innerHeight); drawDock(); draw(true);
}
let drawn = 0;
/** Кадр. force — сейчас же; иначе до 30 раз в секунду, а при «меньше движения» — реже. */
function draw(force) {
  if (!force && clock - drawn < (calm() ? .12 : .03)) return; drawn = clock;
  if (scr === 'menu') drawHero($('hero'), clock);
  else if (scr === 'wait') drawRadar($('radar'), clock);
  else if (scr === 'place' && PL) drawBoard(pcv, { ships: PL.ships }, { t: clock, show: true, ghost: PL.ghost, drag: PL.drag && PL.drag.on ? PL.drag.from : null, sel: PL.sel });
  else if (scr === 'battle' && G) { drawBoard(fcv, foeB(), { t: clock, cur: myTurn() && !G.busy ? cur : null, reveal: G.over }); drawBoard(mcv, meB(), { t: clock, show: true, seed: 4 }); }
}
