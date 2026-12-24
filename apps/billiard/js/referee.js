'use strict';
// === СУДЬЯ И ЗОНЫ: чистая логика правил (без DOM) — её же гоняют тесты в Node ===
// Зоны удара с руки. dir < 0: внутри — x < линии; dir > 0: x > линии; 0 — весь стол (на будущее — «динамичная»).
// Линия зоны в неё не входит: шар, центр которого точно на линии, — вне зоны (п. 10/11).
const ZONES = {
  house: { dir: -1, x: HOUSE_X, x0: 0, x1: HOUSE_X, name: 'дом', in: 'в доме' },
  temp:  { dir: 1, x: BACK_SPOT_X, x0: BACK_SPOT_X, x1: TABLE_W, name: 'временный дом', in: 'во временном доме' },
  table: { dir: 0, x: 0, x0: 0, x1: TABLE_W, name: 'стол', in: 'на столе' }
};
const inZone = (z, x) => z.dir < 0 ? x < z.x : (z.dir > 0 ? x > z.x : true);
const sideOf = x => x < CENTER_X ? -1 : (x > CENTER_X ? 1 : 0);
const AT_CUSHION = 1.0;                // мм: шар «у борта» (вплотную), если зазор до резины не больше
// борта, у которых стоит шар (битовая маска номеров бортов)
function cushionsNear(b) {
  let m = 0;
  for (const w of walls) {
    const px = b.x - w.ax, py = b.y - w.ay;
    let t = px * w.dx + py * w.dy; t = t < 0 ? 0 : (t > w.len ? w.len : t);
    const dx = b.x - (w.ax + w.dx * t), dy = b.y - (w.ay + w.dy * t), D = R + w.r + AT_CUSHION;
    if (dx * dx + dy * dy <= D * D) m |= 1 << w.sec;
  }
  return m;
}
const bitCount = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
// есть ли борт k из маски a и другой борт k' ≠ k из маски b
const otherCushion = (a, b) => !!a && !!b && (bitCount(a) > 1 || bitCount(b) > 1 || a !== b);

// === СУДЬЯ: события удара → правильный ли удар ===
// Получает события физики (соударения, борта, лузы) и после каждого шага — положения шаров. Все решения —
// по тем же числам, что и физика, поэтому у соперника по сети при повторе удара итог тот же.
class Referee {
  // opts: brk — разбой; zone — 'house' | 'temp' для удара с руки по правилу «первым — шар вне зоны»
  constructor(list, cue, opts) {
    const n = list.length;
    this.list = list; this.cue = cue; this.brk = !!opts.brk;
    this.zoneKey = opts.zone && ZONES[opts.zone] ? opts.zone : null; this.zone = this.zoneKey ? ZONES[this.zoneKey] : null;
    this.after = false;                      // было ли соударение битка с прицельным шаром
    this.ownC = new Array(n).fill(0);        // от каких бортов отразился сам шар (после соударения)
    this.inhC = new Array(n).fill(0);        // … шар, который его «довёл» (толкнул)
    this.ownX = new Array(n).fill(false);    // сам пересёк среднюю линию
    this.inhX = new Array(n).fill(false);    // его довёл шар, пересёкший среднюю линию
    this.lastSide = list.map(b => sideOf(b.x));
    this.ok20 = false; this.how = '';        // п. 20 выполнен (и каким условием — для проверок)
    this.cushObj = new Set(); this.crossObj = false;   // для разбоя: прицельные у бортов, пересечение средней линии
    this.potted = [];
    this.cueLeft = !this.zone || !inZone(this.zone, list[cue].x);
    this.zoneHitEarly = false; this.outsideHit = false; this.potBeforeOut = false;   // удар с руки (московская)
  }
  idx(b) { return this.list.indexOf(b); }
  pass(how) { if (!this.ok20) { this.ok20 = true; this.how = how; } }
  hit(a, b, vn) {
    const i = this.idx(a), j = this.idx(b), c = this.cue;
    if (i < 0 || j < 0) return;
    if (i === c || j === c) {
      const o = i === c ? j : i, ob = this.list[o];
      this.after = true;
      if (this.zone) {
        if (!this.cueLeft && !inZone(this.zone, this.list[c].x)) this.cueLeft = true;
        if (inZone(this.zone, ob.x)) { if (!this.cueLeft) this.zoneHitEarly = true; }
        else this.outsideHit = true;
      }
    }
    if (!this.after) return;
    // кто кого «довёл»: шар, который двигался навстречу другому (скорости по линии центров до удара)
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1, nx = dx / d, ny = dy / d;
    const k = (1 + E_BALL) * 0.5 * vn, ua = a.vx * nx + a.vy * ny + k, ub = b.vx * nx + b.vy * ny - k;
    const drv = [];
    if (ua > 1e-6) drv.push([i, j]);
    if (ub < -1e-6) drv.push([j, i]);
    for (const [p, q] of drv) this.touch(p, q);
    for (const [p, q] of drv) { this.inhC[q] |= this.ownC[p]; if (this.ownX[p]) this.inhX[q] = true; }
  }
  // шар p коснулся шара q
  touch(p, q) {
    const P = this.list[p], Q = this.list[q], qc = cushionsNear(Q);
    if (qc) {
      if (otherCushion(this.ownC[p], qc)) this.pass('2: от борта — в шар у другого борта');
      if (otherCushion(this.inhC[p], qc)) this.pass('2: довёл шар до шара у другого борта');
      if (this.ownX[p] || this.inhX[p]) this.pass('3: через среднюю линию — в шар у борта');
    }
    if (this.ownC[p] || this.inhC[p]) {
      const sp = sideOf(P.x), sq = sideOf(Q.x);
      if (sq === 0 || sq !== sp) this.pass('4: от борта — в шар за средней линией');
    }
  }
  wall(b, w) {
    if (!this.after || !w) return;           // касания бортов до соударения не считаются
    const i = this.idx(b); if (i < 0) return;
    const bit = 1 << w.sec;
    if (otherCushion(this.ownC[i], bit)) this.pass('2: от борта — в другой борт');
    if (otherCushion(this.inhC[i], bit)) this.pass('2: довёл шар до другого борта');
    if (this.ownX[i] || this.inhX[i]) this.pass('3: через среднюю линию — в борт');
    this.ownC[i] |= bit;
    if (i !== this.cue) this.cushObj.add(i);
    if (w.mid) this.cross(i);                // отскок от носа губки средней лузы — пересёк среднюю линию
  }
  cross(i) {
    if (this.ownC[i] || this.inhC[i]) this.pass('4: от борта — через среднюю линию');
    this.ownX[i] = true;
    if (i !== this.cue) this.crossObj = true;
  }
  pocket(b) {
    const i = this.idx(b); if (i < 0) return;
    this.potted.push(i);
    if (this.zone && !this.outsideHit) this.potBeforeOut = true;
  }
  // после каждого шага физики: пересечения средней линии, выход битка из дома
  step() {
    const L = this.list;
    if (!this.cueLeft && L[this.cue].active && !inZone(this.zone, L[this.cue].x)) this.cueLeft = true;
    for (let i = 0; i < L.length; i++) {
      const b = L[i]; if (!b.active) continue;
      const s = sideOf(b.x); if (s === 0) continue;
      if (s !== this.lastSide[i]) { if (this.lastSide[i] !== 0 && this.after) this.cross(i); this.lastSide[i] = s; }
    }
  }
  verdict() {
    const potted = this.potted.slice(), cuePotted = potted.includes(this.cue);
    const v = { foul: false, code: 'ok', potted, cuePotted, brk: this.brk, zone: this.zoneKey, cush: this.cushObj.size, crossed: this.crossObj, how: this.how };
    const foul = code => Object.assign(v, { foul: true, code });
    if (!this.after) return foul(cuePotted ? 'miss_pot' : 'miss');
    if (this.brk) {
      const n = this.cushObj.size;
      return potted.length > 0 || n >= 3 || (n >= 2 && this.crossObj) ? Object.assign(v, { code: 'break_ok' }) : foul('break');
    }
    if (this.zone) {
      if (this.zoneHitEarly) return foul('hand_in');
      if (!this.outsideHit) return foul('hand_out');
      if (this.potBeforeOut) return foul('hand_pot');
    }
    if (!potted.length && !this.ok20) return foul('p20');
    return v;
  }
}
let referee = null;

// Почему удар — фол (для сообщений; v — итог судьи или его копия из сети)
const ruNum = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
function foulText(v) {
  const zn = v.zone === 'temp' ? 'временного дома' : 'дома';
  switch (v.code) {
    case 'miss': return 'Биток не коснулся ни одного шара.';
    case 'miss_pot': return 'Биток упал в лузу, не коснувшись других шаров.';
    case 'break': {
      const n = v.cush | 0;
      return 'После соударения ' + (n ? 'бортов коснулись только ' + n + ' ' + ruNum(n, 'прицельный шар', 'прицельных шара', 'прицельных шаров') : 'ни один прицельный шар не коснулся борта') +
             (n === 2 && !v.crossed ? ', и ни один не пересёк среднюю линию' : '') +
             ', ничего не забито. Нужно: забить шар, или чтобы бортов коснулись 3 шара, или 2 — и хотя бы один пересёк среднюю линию.';
    }
    case 'p20': return 'Удар завершён неправильно: после соударения ничего не забито и шары не «отыграли» — нужен шар, который после борта коснулся другого борта, или пересёк среднюю линию и коснулся борта, или после борта пересёк среднюю линию.';
    case 'hand_in': return 'Удар с руки: биток, не выйдя из ' + zn + ', задел шар в ' + (v.zone === 'temp' ? 'нём' : 'доме') + '.';
    case 'hand_out': return 'Удар с руки: биток не коснулся ни одного шара вне ' + zn + '.';
    case 'hand_pot': return 'Удар с руки: шар упал в лузу раньше, чем биток коснулся шара вне ' + zn + '.';
  }
  return 'Нарушение правил.';
}

const FOUL_SHORT = { miss: 'фол: мимо всех шаров', miss_pot: 'фол: биток в лузу мимо шаров', p20: 'фол: нет отыгрыша (п. 20)',
                     break: 'разбой будет неправильным', hand_in: 'фол: первым шар в доме', hand_out: 'фол: нет шара вне дома',
                     hand_pot: 'фол: забит до шара вне дома' };
