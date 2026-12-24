'use strict';
/* ═════ Изменения мира и отмена ═════ */
class Changes {                                   // i — индекс клетки, d — было блок/мета, стало блок/мета
  constructor() { this.n = 0; this.i = new Int32Array(16); this.d = new Uint8Array(64); }
  push(i, ob, om, nb, nm) {
    if (this.n === this.i.length) {
      const a = new Int32Array(this.n * 2); a.set(this.i); this.i = a;
      const b = new Uint8Array(this.n * 8); b.set(this.d); this.d = b;
    }
    const k = this.n++, o = k * 4; this.i[k] = i; this.d[o] = ob; this.d[o + 1] = om; this.d[o + 2] = nb; this.d[o + 3] = nm;
  }
}
let act = null, undoTotal = 0, dirtyWorld = false, lastChange = 0;
const undoS = [], redoS = [];
function changed() { dirtyWorld = true; lastChange = performance.now(); }
function setI(i, b, m, mark) {
  const ob = blk[i], om = met[i];
  if (ob === b && om === m) return;
  act.push(i, ob, om, b, m); blk[i] = b; met[i] = m;
  if (mark) { const x = i % W, q = (i / W) | 0; markDirty(x, (q / W) | 0, q % W); }
}
function commit() {
  const a = act; act = null;
  if (!a || !a.n) return 0;
  undoS.push(a); undoTotal += a.n; redoS.length = 0;
  while (undoS.length > 1 && (undoS.length > 200 || undoTotal > 4e6)) undoTotal -= undoS.shift().n;
  changed(); return a.n;
}
function applyCh(a, back) {
  if (back) for (let k = a.n - 1; k >= 0; k--) { const i = a.i[k]; blk[i] = a.d[k * 4]; met[i] = a.d[k * 4 + 1]; }
  else for (let k = 0; k < a.n; k++) { const i = a.i[k]; blk[i] = a.d[k * 4 + 2]; met[i] = a.d[k * 4 + 3]; }
  let x0 = W, y0 = H, z0 = W, x1 = 0, y1 = 0, z1 = 0;          // пересобрать охватывающую область
  for (let k = 0; k < a.n; k++) {
    const i = a.i[k], x = i % W, q = (i / W) | 0, z = q % W, y = (q / W) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  markRegion(x0 - 1, y0 - 1, z0 - 1, x1 + 1, y1 + 1, z1 + 1);
  changed();
}
function undo() {
  const a = undoS.pop();
  if (!a) { KuArcade.toast('Нечего отменять', 'top', 1200); return; }
  undoTotal -= a.n; applyCh(a, true); redoS.push(a); sfx('place');
}
function redo() {
  const a = redoS.pop();
  if (!a) { KuArcade.toast('Нечего повторять', 'top', 1200); return; }
  applyCh(a, false); undoS.push(a); undoTotal += a.n; sfx('place');
}
function stairFacing() { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 1 : 3) : (fz > 0 ? 2 : 0); }
function doBreak() {
  if (tMob) { hitMob(tMob); return; }
  const h = target; if (!h) return;
  if (h.b === BEDROCK && h.y === 0) { KuArcade.toast('Нижний слой коренной породы не ломается', 'top', 1500); return; }
  act = new Changes();
  setI(idx(h.x, h.y, h.z), 0, 0, true);
  const ab = getB(h.x, h.y + 1, h.z);                            // растение или факел без опоры
  if (ab && (SHAPE[ab] === 1 || SHAPE[ab] === 4)) setI(idx(h.x, h.y + 1, h.z), 0, 0, true);
  commit(); sfx('break');
}
function doPlace() {
  const h = target; if (!h) return;
  const b = hot[slot];
  if (!b) { KuArcade.toast('Ячейка пуста — выберите блок (E)', 'top', 1500); return; }
  if (isEgg(b)) { placeEgg(h, B[b].egg); return; }
  const sh = SHAPE[b];
  if (sh === 2 && h.b === b && ((h.m === 0 && h.f === 2) || (h.m === 1 && h.f === 3))) {   // плита на плиту — двойная
    act = new Changes(); setI(idx(h.x, h.y, h.z), b, 2, true); commit(); sfx('place'); return;
  }
  let x = h.x, y = h.y, z = h.z;
  if (!REPL[h.b]) { const n = FN[h.f]; x += n[0]; y += n[1]; z += n[2]; }
  if (x < 0 || z < 0 || x >= W || z >= W || y < 1 || y >= H) return;
  const cur = getB(x, y, z);
  if (cur && sh === 2 && cur === b && getM(x, y, z) < 2) {   // во второй половине клетки — та же плита
    act = new Changes(); setI(idx(x, y, z), b, 2, true); commit(); sfx('place'); return;
  }
  if (cur && !REPL[cur]) return;
  const ly = h.py - h.y;                                     // высота точки попадания внутри блока
  let m = 0;
  if (sh === 2) m = h.f === 3 ? 1 : h.f === 2 ? 0 : ly > .5 ? 1 : 0;
  else if (sh === 3) m = stairFacing() | ((h.f === 3 || (h.f !== 2 && ly > .5)) ? 4 : 0);
  else if (AXIS[b]) m = h.f < 2 ? 1 : h.f < 4 ? 0 : 2;
  if (SOLID[b]) for (const q of boxesOf(b, m)) {             // не замуровать себя
    if (x + q[0] < P.x + PW - E && x + q[3] > P.x - PW + E && y + q[1] < P.y + PH - E && y + q[4] > P.y + E &&
      z + q[2] < P.z + PW - E && z + q[5] > P.z - PW + E) return;
  }
  act = new Changes(); setI(idx(x, y, z), b, m, true); commit(); sfx('place');
}
function doPick() {
  const b = tMob ? EGG0 + tMob.k : target && B[target.b] ? target.b : 0;   // по животному — его яйцо
  if (!b) return;
  const k = hot.indexOf(b);
  if (k >= 0) selectSlot(k); else { hot[slot] = b; renderHot(); showName(b); }
}

/* ── Инструмент «Область» ── */
const MAXV = 1 << 20;
let tool = 0, selA = null, selB = null;
function setCorner(k) {
  const h = target;
  if (!h) { KuArcade.toast('Наведите прицел на блок', 'top', 1200); return; }
  const p = [h.x, h.y, h.z];
  if (k === -1) k = (!selA || selB) ? 0 : 1;                  // касаниями — углы по очереди
  if (k === 0) { selA = p; if (selB && touchUI) selB = null; } else { if (!selA) selA = p; else selB = p; }
  updSel(); sfx('place');
}
function selBox() {
  if (!selA || !selB) return null;
  return [Math.min(selA[0], selB[0]), Math.min(selA[1], selB[1]), Math.min(selA[2], selB[2]),
    Math.max(selA[0], selB[0]), Math.max(selA[1], selB[1]), Math.max(selA[2], selB[2])];
}
function updSel() {
  const el = $('selInfo'), s = selBox();
  if (s) {
    const v = (s[3] - s[0] + 1) * (s[4] - s[1] + 1) * (s[5] - s[2] + 1);
    el.innerHTML = 'Область <b>' + (s[3] - s[0] + 1) + '×' + (s[4] - s[1] + 1) + '×' + (s[5] - s[2] + 1) + '</b> = <b>' + v.toLocaleString('ru-RU') + '</b> бл.<br>Блок: <b>' + (hot[slot] ? B[hot[slot]].name : '—') + '</b>';
  } else if (selA) el.innerHTML = 'Угол 1: <b>' + selA.join(' ') + '</b><br>' + (touchUI ? 'Коснитесь второго угла' : 'Правая кнопка — второй угол');
  else el.innerHTML = touchUI ? 'Касаниями отметьте два угла области' : 'Левая кнопка — первый угол,<br>правая — второй';
}
function areaOp(kind) {
  if (kind === 'reset') { selA = selB = null; updSel(); return; }
  const s = selBox();
  if (!s) { KuArcade.toast('Сначала отметьте два угла', 'top', 1500); return; }
  const x0 = s[0], z0 = s[2], x1 = s[3], y1 = s[4], z1 = s[5], y0 = Math.max(1, s[1]);   // нижний слой не трогаем
  if (y0 > y1) return;
  const vol = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
  if (vol > MAXV) { KuArcade.toast('Слишком большая область: ' + vol.toLocaleString('ru-RU') + ' блоков (можно до 1 048 576)', 'bad top', 2600); return; }
  const b = kind === 'clear' ? 0 : hot[slot];
  if (kind !== 'clear' && !b) { KuArcade.toast('Выберите блок в панели', 'top', 1500); return; }
  if (kind !== 'clear' && isEgg(b)) { KuArcade.toast('Для области выберите блок, а не животное', 'top', 1800); return; }
  const m = b && SHAPE[b] === 3 ? stairFacing() : 0;
  act = new Changes();
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = (y * W + z) * W + x, side = x === x0 || x === x1 || z === z0 || z === z1;
    if (kind === 'fill' || kind === 'clear') setI(i, b, m, false);
    else if (kind === 'walls') { if (side) setI(i, b, m, false); }
    else if (kind === 'box') { const shell = side || y === s[1] || y === y1; setI(i, shell ? b : 0, shell ? m : 0, false); }
    else if (kind === 'paint') { if (blk[i] && blk[i] !== WATER) setI(i, b, m, false); }
  }
  markRegion(x0 - 1, y0 - 1, z0 - 1, x1 + 1, y1 + 1, z1 + 1);
  const n = commit();
  KuArcade.toast(n ? 'Изменено блоков: ' + n.toLocaleString('ru-RU') + ' (Ctrl+Z — отменить)' : 'Ничего не изменилось', n ? 'good top' : 'top', 1800);
  if (n) sfx('place');
}
