'use strict';
/* ═════ Мир: x — восток, y — вверх, z — юг; индекс (y·W + z)·W + x ═════ */
let W = 0, SX = 0, SY = H / 16, blk = null, met = null, secs = [];
const idx = (x, y, z) => (y * W + z) * W + x;
function getB(x, y, z) { return (x < 0 || z < 0 || x >= W || z >= W || y < 0 || y >= H) ? 0 : blk[(y * W + z) * W + x]; }
function getM(x, y, z) { return (x < 0 || z < 0 || x >= W || z >= W || y < 0 || y >= H) ? 0 : met[(y * W + z) * W + x]; }
function alloc(size, h) {
  W = size; SX = W / 16; H = h; SY = H / 16;
  const n = W * W * H;
  if (!blk || blk.length !== n) {
    blk = null; met = null;
    try { blk = new Uint8Array(n); met = new Uint8Array(n); }
    catch (e) { blk = met = null; throw new Error('не хватает памяти для мира ' + W + '×' + W + '×' + H + ' — выберите размер поменьше'); }
  } else { blk.fill(0); met.fill(0); }
}
function noise2(seed) {
  const hs = (x, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ seed; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967295; };
  const vn = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hs(xi, zi), b = hs(xi + 1, zi), c = hs(xi, zi + 1), d = hs(xi + 1, zi + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  return (x, z, oct) => { let s = 0, a = 1, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += vn(x * f + i * 19.1, z * f - i * 7.3) * a; n += a; a *= .5; f *= 2; } return s / n * 2 - 1; };
}
function seedOf(s) {
  s = String(s || '').trim();
  if (/^-?\d{1,10}$/.test(s)) return Number(s) | 0;
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h | 0;
}
// Параметры генерации (meta.gen): уровни 0…3 (размах рельефа 0…2), уровень моря и высота равнины — в блоках.
// Значения по умолчанию для холмов и островов дают прежний рельеф (новое — только пещеры)
const LV4 = ['Нет', 'Мало', 'Обычно', 'Много'];
const RELIEF = [.3, .6, 1, 1.6], MOUNT = [0, .45, 1, 1.8], SCALE = [.6, 1, 1.8], DENS = [0, .4, 1, 2.2];
const GEN_DEF = { sea: 40, flat: 4, relief: 2, mount: 2, scale: 1, trees: 2, plants: 2, ores: 2, caves: 2, animals: 2 };
const GEN_FLAT = Object.assign({}, GEN_DEF, { trees: 0, plants: 0, ores: 0, caves: 0 });
function normGen(g, type, h) {
  const d = type === 1 ? GEN_FLAT : GEN_DEF;
  if (!g || typeof g !== 'object') g = {};
  const lv = (k, n) => num(g[k], d[k], 0, n, true);
  return { sea: num(g.sea, d.sea, 4, h - 40, true), flat: num(g.flat, d.flat, 1, h - 40, true), relief: lv('relief', 3), mount: lv('mount', 3),
    scale: lv('scale', 2), trees: lv('trees', 3), plants: lv('plants', 3), ores: lv('ores', 3), caves: lv('caves', 3), animals: lv('animals', 3) };
}
const CARVE = new Uint8Array(NB); [1, 2, 3, 7, 37, 38, 39, 40].forEach(b => { CARVE[b] = 1; });
function carve(cx, cy, cz, r) {                               // пещера: шар воздуха; под водой не вырезаем — вода не «повиснет»
  const r2 = r * r, WW = W * W;
  for (let y = Math.max(1, Math.floor(cy - r)); y <= Math.min(H - 2, Math.floor(cy + r)); y++)
    for (let z = Math.max(0, Math.floor(cz - r)); z <= Math.min(W - 1, Math.floor(cz + r)); z++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.floor(cx + r)); x++) {
        const dx = x + .5 - cx, dy = y + .5 - cy, dz = z + .5 - cz;
        if (dx * dx + dy * dy + dz * dz > r2) continue;
        const i = (y * W + z) * W + x;
        if (CARVE[blk[i]] && blk[i + WW] !== WATER) blk[i] = 0;
      }
}
// prog(доля 0…1, подпись) → Promise: генерация большого мира идёт кусками, экран загрузки обновляется
async function genWorld(type, seed, G, prog) {
  const N = noise2(seed), R = rng(seed ^ 0x5bd1e995), hm = new Int16Array(W * W);
  const SEA = G.sea, rel = RELIEF[G.relief], mnt = MOUNT[G.mount], sc = SCALE[G.scale];
  const snowL = SEA + 38, stoneL = SEA + 32, spruceL = SEA + 22;
  let tY = performance.now();
  const tick = (f, txt) => performance.now() - tY < 50 ? null : prog(f, txt).then(() => { tY = performance.now(); });
  for (let z = 0; z < W; z++) {
    for (let x = 0; x < W; x++) {
      let h;
      if (type === 1) h = G.flat;
      else if (type === 2) h = SEA - 7 + N(x / (56 * sc), z / (56 * sc), 4) * 26 * rel + Math.max(0, N(x / (30 * sc) + 70, z / (30 * sc), 2)) * 10 * mnt;
      else { const e = N(x / (120 * sc), z / (120 * sc), 4), m = Math.max(0, N(x / (64 * sc) + 40, z / (64 * sc) - 90, 3)); h = SEA + 5 + e * 20 * rel + m * m * 110 * mnt; }
      h = clamp(Math.round(h), 1, H - 24); hm[z * W + x] = h;
      const top = type === 1 ? h : Math.max(h, SEA);
      for (let y = 0; y <= top; y++) {
        let b;
        if (y === 0) b = BEDROCK;
        else if (y > h) b = WATER;
        else if (type === 1) b = y === h ? 1 : y > h - 4 ? 2 : STONE;
        else {
          const beach = h <= SEA + 1, deep = h < SEA - 6;
          if (y === h) b = deep ? 7 : beach ? 6 : h > snowL ? 15 : h > stoneL ? STONE : 1;
          else if (y > h - 4) b = deep ? 7 : beach ? 6 : h > stoneL ? STONE : 2;
          else b = STONE;
        }
        blk[(y * W + z) * W + x] = b;
      }
    }
    const w = tick(z / W * .6, 'Рельеф…'); if (w) await w;
  }
  // руды — небольшие жилы в камне
  for (let k = 0, n = W * W / 6 * DENS[G.ores] | 0; k < n; k++) {
    const x = R() * W | 0, z = R() * W | 0, y = 1 + (R() * (hm[z * W + x] - 5) | 0), r = R();
    if (y < 1) continue;
    const o = y < 14 && r < .06 ? 40 : y < 28 && r < .14 ? 39 : y < 56 && r < .4 ? 38 : 37;
    for (let v = 0; v < 4; v++) {
      const xx = x + (R() * 3 | 0) - 1, yy = y + (R() * 3 | 0) - 1, zz = z + (R() * 3 | 0) - 1;
      if (getB(xx, yy, zz) === STONE) blk[idx(xx, yy, zz)] = o;
    }
  }
  // пещеры — «черви»: извилистые ходы из шаров воздуха (свой генератор случайных чисел — остальное не сдвигается)
  if (G.caves) {
    const R2 = rng(seed ^ 0x2c1b3c6d), n = Math.max(1, Math.round(W * W / 9000 * DENS[G.caves]));
    for (let k = 0; k < n; k++) {
      let x = R2() * W, z = R2() * W, yaw = R2() * Math.PI * 2, pitch = (R2() - .5) * .6;
      let y = 5 + R2() * Math.max(1, hm[(z | 0) * W + (x | 0)] - 8);
      const len = 50 + R2() * 110 | 0, r0 = 1.3 + R2() * 1.6;
      for (let s = 0; s < len; s++) {
        yaw += (R2() - .5) * .5; pitch = clamp(pitch * .9 + (R2() - .5) * .25, -.7, .7);
        x += Math.sin(yaw) * Math.cos(pitch); z += Math.cos(yaw) * Math.cos(pitch); y += Math.sin(pitch);
        if (x < 1 || z < 1 || x >= W - 1 || z >= W - 1 || y < 3 || y >= H - 2) break;
        carve(x, y, z, r0 * (.75 + .5 * Math.sin(s * .21 + k)));
      }
      const w = tick(.6 + .15 * k / n, 'Пещеры…'); if (w) await w;
    }
  }
  // деревья: дуб и берёза, выше — ели; поляны там, где шум низкий
  for (let k = 0, n = W * W / (type === 2 ? 70 : 55) * DENS[G.trees] | 0; k < n; k++) {
    if ((k & 1023) === 0) { const w = tick(.75 + .15 * k / n, 'Деревья…'); if (w) await w; }
    const x = 3 + (R() * (W - 6) | 0), z = 3 + (R() * (W - 6) | 0), h = hm[z * W + x];
    if (blk[idx(x, h, z)] !== 1 || N(x / 40 + 300, z / 40, 2) < -.15) continue;
    tree(x, h + 1, z, h > spruceL ? 2 : R() < .3 ? 1 : 0, R);
  }
  // трава и цветы
  for (let k = 0, n = W * W / 7 * DENS[G.plants] | 0; k < n; k++) {
    if ((k & 4095) === 0) { const w = tick(.9 + .05 * k / n, 'Трава и цветы…'); if (w) await w; }
    const x = R() * W | 0, z = R() * W | 0, h = hm[z * W + x];
    if (blk[idx(x, h, z)] !== 1 || getB(x, h + 1, z)) continue;
    const r = R(); blk[idx(x, h + 1, z)] = r < .92 ? 45 : r < .95 ? 46 : r < .98 ? 47 : 48;
  }
  return G.animals ? genMobs(seed, DENS[G.animals]) : [];
}
// стада по 2–4 (куры — до 5) на траве
function genMobs(seed, dens) {
  const R = rng(seed ^ 0x6a09e667), out = [], herds = Math.max(1, Math.round(W * W / 6000 * dens));
  let made = 0;
  for (let a = 0; a < herds * 6 && made < herds && out.length < MAXMOB; a++) {
    const cx = 2 + (R() * (W - 4) | 0), cz = 2 + (R() * (W - 4) | 0), cy = topY(cx, cz);
    if (blk[idx(cx, cy, cz)] !== 1 || SOLID[getB(cx, cy + 1, cz)] || SOLID[getB(cx, cy + 2, cz)]) continue;
    const r = R(), kind = r < .28 ? 0 : r < .53 ? 1 : r < .83 ? 2 : 3, cnt = 2 + (R() * (kind === 3 ? 4 : 3) | 0);
    made++;
    for (let j = 0; j < cnt && out.length < MAXMOB; j++) {
      const x = clamp(cx + (R() * 7 | 0) - 3, 1, W - 2), z = clamp(cz + (R() * 7 | 0) - 3, 1, W - 2), y = topY(x, z), b = blk[idx(x, y, z)];
      if (b === WATER || !SOLID[b] || LEAFY[b] || SOLID[getB(x, y + 1, z)] || SOLID[getB(x, y + 2, z)]) continue;
      out.push(mkMob(kind, x + .5, y + 1, z + .5, R() * Math.PI * 2));
    }
  }
  return out;
}
function tree(x, y, z, kind, R) {
  const LOGB = [8, 17, 19][kind], LEAF = [10, 43, 44][kind];
  const hgt = kind === 2 ? 6 + (R() * 3 | 0) : kind === 1 ? 5 + (R() * 2 | 0) : 4 + (R() * 2 | 0);
  if (y + hgt + 2 >= H) return;
  const leaf = (xx, yy, zz) => {
    if (xx < 0 || zz < 0 || xx >= W || zz >= W || yy >= H) return;
    const i = idx(xx, yy, zz); if (!blk[i] || blk[i] === 45) blk[i] = LEAF;
  };
  const top = y + hgt - 1;
  if (kind === 2) {                                        // ель: конус из чередующихся колец
    for (let ly = y + 2; ly <= top + 1; ly++) {
      const r = ly > top ? 0 : ly === top ? 1 : (top - ly) % 2 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= r * r + 1) leaf(x + dx, ly, z + dz);
    }
  } else {
    for (let ly = top - 2; ly <= top + 1; ly++) {
      const r = ly <= top - 1 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && R() < .6) continue;
        if (ly === top + 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
        leaf(x + dx, ly, z + dz);
      }
    }
  }
  for (let ly = y; ly <= top; ly++) blk[idx(x, ly, z)] = LOGB;
  blk[idx(x, y - 1, z)] = 2;
}
function topY(x, z) {
  for (let y = H - 1; y >= 0; y--) { const b = blk[idx(x, y, z)]; if (b === WATER || (b && SOLID[b])) return y; }
  return 0;
}
function spawnPoint() {
  const c = W >> 1;
  for (let r = 0; r < W / 2; r += 2) for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2, x = clamp(c + Math.round(Math.cos(a) * r), 1, W - 2), z = clamp(c + Math.round(Math.sin(a) * r), 1, W - 2);
    const y = topY(x, z);
    if (blk[idx(x, y, z)] !== WATER && !SOLID[getB(x, y + 1, z)] && !SOLID[getB(x, y + 2, z)]) return [x + .5, y + 1, z + .5];
  }
  return [c + .5, topY(c, c) + 1, c + .5];
}
