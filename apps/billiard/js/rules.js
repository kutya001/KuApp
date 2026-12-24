'use strict';
// === ПРАВИЛА ===
// Правила Международной конфедерации пирамиды и Лиги любителей бильярда (общие правила пирамиды + «Свободная»
// и «Комбинированная» = московская пирамида):
//  • разбой — жёлтым битком с руки из дома (центр шара в доме, не на линии); правильный (п. 13.1), если после
//    соударения битка с прицельным шаром забит шар, или ≥ 3 разных прицельных шара коснулись бортов, или 2 коснулись
//    и хотя бы один прицельный пересёк среднюю линию;
//  • любой другой удар правильный (п. 20), если после соударения забит шар или шары «отыграли»: шар после борта
//    коснулся другого борта (шара у другого борта; довёл до другого борта шар …), или пересёк среднюю линию и затем
//    коснулся борта (…), или после борта пересёк среднюю линию (перекатил через неё шар, коснулся шара за ней …);
//  • фол: биток никого не задел; удар завершён неправильно; неправильный разбой; в московской при ударе с руки —
//    биток до выхода из дома задел шар в доме, не коснулся ни одного шара вне дома или забил шар раньше этого;
//  • штраф: неправильно забитые шары — на заднюю отметку (в московской биток — «в руку» тому, кто будет бить),
//    соперник снимает любой шар себе на полку (+1 очко) и решает: бить самому или передать удар; после
//    неправильного разбоя — ещё перестановка пирамиды и разбой (самому или нарушителю);
//  • московская: биток только жёлтый; правильный свояк — забивший снимает прицельный шар себе (+1) и бьёт с руки
//    из дома: первым из шаров вне дома; если все прицельные в доме — из «временного дома» за задней линией.
// Победа — первым набрать 8 очков.

const ballLabel = b => b.number > 0 ? String(b.number) : 'Б';
const ballName = b => b.number > 0 ? 'шар ' + b.number : 'жёлтый шар';
function award(p, label) {
  if (p === 1) { gameState.score1++; gameState.pocketed1.push(label); } else { gameState.score2++; gameState.pocketed2.push(label); }
  popScore(p);
}
const winnerNow = () => gameState.score1 >= 8 ? 1 : (gameState.score2 >= 8 ? 2 : 0);
function logHist(text) {
  const g = gameState; g.seq++;
  g.hist.push({ n: g.seq, by: g.currentPlayer, t: text }); if (g.hist.length > 8) g.hist.shift();
}
function handlePocketedBall(ball) {
  if (ball === gameState.selectedBall) gameState.selectedBall = null;
}

// Неправильно забитые шары — на заднюю отметку (п. 25): один — на отметку, несколько — по линии от отметки
// к заднему борту вплотную друг к другу; мешают шары — как можно ближе к отметке, не вплотную к мешающим;
// не хватает места — на продолжение линии к центру стола.
function respotBalls(list) {
  const y = TABLE_H / 2, x0 = BACK_SPOT_X, GAP = 1, placed = [];
  list.slice().sort((a, b) => a.number - b.number).forEach(b => {
    b.active = false;
    const others = balls.filter(o => o !== b && o.active);
    const need = o => placed.includes(o) ? 2 * R : 2 * R + GAP;
    const okAt = x => x >= R && x <= TABLE_W - R && others.every(o => { const dx = o.x - x, dy = o.y - y, n = need(o); return dx * dx + dy * dy >= n * n - 1e-6; });
    const cands = [x0];
    for (const o of others) {
      const dy = o.y - y, n = need(o);
      if (Math.abs(dy) < n) { const dx = Math.sqrt(n * n - dy * dy) + 1e-6; cands.push(o.x + dx, o.x - dx); }
    }
    let x = cands.filter(c => c >= x0).sort((p, q) => p - q).find(okAt);
    if (x === undefined) x = cands.filter(c => c < x0).sort((p, q) => q - p).find(okAt);
    if (x === undefined) x = x0;
    b.x = x; b.y = y; stopBall(b); b.active = true; placed.push(b);
    falling = falling.filter(f => f.b !== b);
  });
  if (list.length) ballsVersion++;
}

// Пирамида: вершина на задней отметке, основание к заднему борту. Неполная (после штрафных шаров) — ряды сверху
// вниз, неполный последний ряд — симметрично от середины к краям.
function rackPositions(n) {
  const dxr = R * Math.sqrt(3) + 0.05, dyr = 2 * R + 0.05, out = [];
  let left = n;
  for (let row = 0; left > 0 && row < 5; row++) {
    const s = row + 1, k = Math.min(s, left), mid = (s - 1) / 2;
    let slots = [...Array(s).keys()];
    if (k < s) {
      const byMid = slots.slice().sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
      slots = (k % 2) !== (s % 2) && s % 2 === 1 ? byMid.filter(c => c !== mid).slice(0, k) : byMid.slice(0, k);
    }
    slots.sort((a, b) => a - b).forEach(c => out.push([BACK_SPOT_X + row * dxr, TABLE_H / 2 + (c - row / 2) * dyr]));
    left -= k;
  }
  return out;
}
function rackBalls(list) {
  const pos = rackPositions(list.length);
  list.forEach((b, i) => { b.x = pos[i][0]; b.y = pos[i][1]; b.active = true; stopBall(b); b.q = rackQuat(); });
  falling = []; ballsVersion++;
}

// === БИТОК С РУКИ: куда можно поставить ===
// Центр шара — в зоне (не на линии), шар целиком на сукне, не над лузой, не вплотную к другим шарам.
const HAND_GAP = 1;                     // мм: минимальный зазор до других шаров («не вплотную»)
const POCKET_CLEAR = HOLE_R + R - 10;   // центр шара не ближе к центру провала лузы
function handWhy(x, y, zone, cue) {
  const z = ZONES[zone] || ZONES.house;
  if (!inZone(z, x)) return Math.abs(x - z.x) < R ? 'line' : 'zone';
  if (x < R || x > TABLE_W - R || y < R || y > TABLE_H - R) return 'cushion';
  for (const p of pockets) { const dx = x - p.hx, dy = y - p.hy; if (dx * dx + dy * dy < POCKET_CLEAR * POCKET_CLEAR) return 'pocket'; }
  for (const w of walls) {
    let t = (x - w.ax) * w.dx + (y - w.ay) * w.dy; t = t < 0 ? 0 : (t > w.len ? w.len : t);
    const dx = x - (w.ax + w.dx * t), dy = y - (w.ay + w.dy * t), D = R + w.r;
    if (dx * dx + dy * dy < D * D) return 'cushion';
  }
  for (const o of balls) {
    if (o === cue || !o.active) continue;
    const dx = x - o.x, dy = y - o.y, D = 2 * R + HAND_GAP;
    if (dx * dx + dy * dy < D * D) return 'ball';
  }
  return null;
}
const HAND_HINT = { line: 'На линию нельзя — центр шара должен быть {in}', zone: 'Биток ставится только {in}',
                    cushion: 'Слишком близко к борту', pocket: 'Слишком близко к лузе', ball: 'Мешает шар — нельзя вплотную' };
function handHint(why, zone) { return (HAND_HINT[why] || '').replace('{in}', (ZONES[zone] || ZONES.house).in); }
// ближайшая допустимая точка к желаемой (или null)
function handFit(x, y, zone, cue) {
  const z = ZONES[zone] || ZONES.house;
  const lo = Math.max(R, z.dir > 0 ? z.x + 1 : R), hi = Math.min(TABLE_W - R, z.dir < 0 ? z.x - 1 : TABLE_W - R);
  const clamp = () => { x = Math.max(lo, Math.min(hi, x)); y = Math.max(R, Math.min(TABLE_H - R, y)); };
  clamp();
  for (let it = 0; it < 8; it++) {
    if (!handWhy(x, y, zone, cue)) return { x, y };
    let moved = false;
    for (const p of pockets) {
      const dx = x - p.hx, dy = y - p.hy, d = Math.sqrt(dx * dx + dy * dy);
      if (d < POCKET_CLEAR) { const k = (POCKET_CLEAR + 0.5) / (d || 1); x = p.hx + (d ? dx : -p.ax) * k; y = p.hy + (d ? dy : -p.ay) * k; moved = true; }
    }
    for (const o of balls) {
      if (o === cue || !o.active) continue;
      const dx = x - o.x, dy = y - o.y, d = Math.sqrt(dx * dx + dy * dy), D = 2 * R + HAND_GAP + 0.05;
      if (d < D) { const k = D / (d || 1); x = o.x + (d ? dx : 1) * k; y = o.y + (d ? dy : 0) * k; moved = true; }
    }
    clamp();
    if (!moved) break;
  }
  return handWhy(x, y, zone, cue) ? null : { x, y };
}
// место для битка по умолчанию: у передней отметки дома (во временном доме — зеркально), иначе ближайшее свободное
function handDefault(zone, cue) {
  const z = ZONES[zone] || ZONES.house;
  const x0 = z.dir > 0 ? TABLE_W - HOUSE_X * 0.8 : (z.dir < 0 ? HOUSE_X * 0.8 : HOUSE_X * 0.8), y0 = TABLE_H / 2;
  for (let r = 0; r <= 1400; r += 17) {
    const n = r ? Math.max(8, Math.round(r / 12)) : 1;
    for (let k = 0; k < n; k++) {
      const a = k * 2 * Math.PI / n, x = x0 + r * Math.cos(a), y = y0 + r * Math.sin(a);
      if (!handWhy(x, y, zone, cue)) return { x, y };
    }
  }
  return { x: x0, y: y0 };
}
// московская: удар с руки — из дома, если хоть один прицельный шар вне дома, иначе из временного дома
function handZoneAuto() {
  return balls.some(b => b.number > 0 && b.active && !inZone(ZONES.house, b.x)) ? 'house' : 'temp';
}
