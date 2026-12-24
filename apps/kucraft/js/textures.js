'use strict';
/* ═════ Текстуры: рисуются кодом в атлас 256×256 (16×16 плиток по 16 px) ═════ */
const AT = 16, TS = 16;
const atlas = document.createElement('canvas'); atlas.width = atlas.height = AT * TS;
const actx = atlas.getContext('2d');
const aimg = actx.createImageData(AT * TS, AT * TS);
const TX = {}; let tileN = 0;
function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hx = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k, c.length > 3 ? c[3] : 255];
const nz = (c, R, a) => mul(c, 1 - a + R() * a * 2);                 // шум яркости
const CLR = [0, 0, 0, 0];                                            // прозрачный пиксель
function tile(name, fn) {
  const t = tileN++, R = rng(t * 7919 + 17), ox = (t % AT) * TS, oy = (t / AT | 0) * TS, d = aimg.data;
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const c = fn(x, y, R), p = ((oy + y) * AT * TS + ox + x) * 4;
    d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = c.length > 3 ? c[3] : 255;
  }
  TX[name] = t; return t;
}
function plain(name, col, a) { const c = hx(col); return tile(name, (x, y, R) => nz(c, R, a)); }
function bevel(name, col) {
  const c = hx(col);
  return tile(name, (x, y, R) => { let k = .95 + R() * .1; if (x === 0 || y === 0) k *= 1.25; else if (x === 15 || y === 15) k *= .72; else if (x === 1 || y === 1) k *= 1.1; return mul(c, k); });
}
function vor(n, seed) {          // ячейки Вороного с переносом через край (камни булыжника, гравий)
  const R = rng(seed), pts = [];
  for (let i = 0; i < n; i++) pts.push([R() * 16, R() * 16, .75 + R() * .4]);
  return (x, y) => {
    let d1 = 1e9, d2 = 1e9, k = 1;
    for (const p of pts) {
      let dx = Math.abs(x + .5 - p[0]), dy = Math.abs(y + .5 - p[1]);
      if (dx > 8) dx = 16 - dx; if (dy > 8) dy = 16 - dy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; k = p[2]; } else if (d < d2) d2 = d;
    }
    return [k, d2 - d1];
  };
}
const C_GRASS = hx('#62a83c'), C_DIRT = hx('#8b5a3a'), C_STONE = hx('#7f7f7f');
const dirtPx = R => R() < .12 ? mul(C_DIRT, .72) : nz(C_DIRT, R, .14);
const stonePx = R => R() < .1 ? mul(C_STONE, .82) : nz(C_STONE, R, .1);
tile('grass_top', (x, y, R) => nz(C_GRASS, R, .2));
tile('dirt', (x, y, R) => dirtPx(R));
const EDGE = [3, 4, 3, 2, 3, 4, 5, 3, 2, 3, 4, 4, 3, 2, 4, 3];
tile('grass_side', (x, y, R) => y < EDGE[x] || (y === EDGE[x] && R() < .4) ? nz(C_GRASS, R, .2) : dirtPx(R));
tile('stone', (x, y, R) => stonePx(R));
const cob = vor(9, 11);
const cobPx = (x, y, R) => { const v = cob(x, y); return v[1] < 1.1 ? mul(hx('#5a5a5a'), .8 + R() * .2) : nz(mul(hx('#8a8a8a'), v[0]), R, .08); };
tile('cobble', cobPx);
tile('bedrock', (x, y, R) => { const r = R(); return hx(r < .35 ? '#2b2b2b' : r < .7 ? '#565656' : '#8a8a8a'); });
plain('sand', '#dccf92', .07);
const grv = vor(14, 23);
tile('gravel', (x, y, R) => { const v = grv(x, y); return v[1] < .8 ? hx('#5e5652') : nz(mul(hx('#8c8682'), v[0]), R, .12); });
function bark(name, col) { const c = hx(col); return tile(name, (x, y, R) => nz(mul(c, (x % 4 === 1 ? .72 : x % 4 === 3 ? .88 : 1) * (R() < .08 ? .8 : 1)), R, .07)); }
function rings(name, bk, lt) {
  const b = hx(bk), l = hx(lt);
  return tile(name, (x, y, R) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 6.5 ? nz(b, R, .08) : nz(mul(l, (d | 0) % 2 ? .88 : 1), R, .05); });
}
function planks(name, col) {
  const c = hx(col);
  return tile(name, (x, y, R) => { const row = y >> 2; if (y % 4 === 3) return mul(c, .68); if (x === (row * 5 + 3) % 16) return mul(c, .75); return nz(mul(c, 1 - row % 2 * .05), R, .07); });
}
function leaves(name, col) { const c = hx(col); return tile(name, (x, y, R) => R() < .2 ? CLR : nz(c, R, .3)); }
bark('oak_log', '#6b5032'); rings('oak_top', '#6b5032', '#b8935a'); planks('oak_planks', '#a9824c'); leaves('oak_leaves', '#3f8f2c');
tile('glass', (x, y) => (x === 0 || y === 0 || x === 15 || y === 15) ? [214, 236, 250, 255]
  : (((x - y === 5 || x - y === 6) && x > 2 && x < 14) || (y - x === 6 && x > 1 && x < 8)) ? [255, 255, 255, 190] : CLR);
tile('bricks', (x, y, R) => { const off = (y >> 2) % 2 ? 0 : 8; return (y % 4 === 3 || (x + off) % 16 === 0) ? nz(hx('#b7ada0'), R, .06) : nz(hx('#9c4b3b'), R, .12); });
tile('stone_bricks', (x, y, R) => {
  const off = (y >> 3) % 2 ? 4 : 12;
  if (y % 8 === 7 || x === off) return hx('#585858');
  if (y % 8 === 0 || x === (off + 1) % 16) return nz(hx('#9a9a9a'), R, .05);
  return nz(hx('#878787'), R, .08);
});
tile('water', (x, y, R) => { const c = nz(hx(Math.sin((x + y * .5) * .8) > .6 ? '#4a84e8' : '#2f63d4'), R, .06); c[3] = 165; return c; });
plain('snow', '#f2f6fb', .03);
tile('ice', (x, y, R) => { const c = nz(hx((x + y * 2) % 11 < 1 ? '#c9e2ff' : '#94bdf7'), R, .05); c[3] = 205; return c; });
tile('birch_log', (x, y, R) => (R() < .06 || ((y * 7 + 3) % 9 < 2 && (x * 5 + y) % 11 < 4)) ? hx('#2d2d2d') : nz(hx('#dad6ca'), R, .05));
rings('birch_top', '#d6d2c4', '#c9b47e'); planks('birch_planks', '#c8b27a'); leaves('birch_leaves', '#6c9e3e');
bark('spruce_log', '#3e2a18'); rings('spruce_top', '#3e2a18', '#7d5b35'); planks('spruce_planks', '#7a5934'); leaves('spruce_leaves', '#2f5d36');
planks('dark_planks', '#4d331f');
tile('sandstone', (x, y, R) => nz(hx(y < 3 ? '#e3d6a0' : y > 12 ? '#c9b77d' : '#d8c991'), R, .05));
plain('sandstone_top', '#e0d39d', .04);
tile('glowstone', (x, y, R) => { const r = R(); return r < .25 ? hx('#fff2b0') : r < .55 ? hx('#f0c45a') : nz(hx('#c9923a'), R, .1); });
tile('obsidian', (x, y, R) => R() < .08 ? hx('#4b2d70') : nz(hx('#160e22'), R, .35));
bevel('gold_block', '#f3cf3d'); bevel('iron_block', '#d9d9d9'); bevel('diamond_block', '#5fe2dc'); bevel('emerald_block', '#3fd06d');
const BOOK = ['#8b2a2a', '#2b4d8b', '#2f7a3a', '#7a5a1e', '#5e2f7a', '#8b6a2a'];
tile('bookshelf', (x, y, R) => {
  const sy = y % 8;
  if (sy === 0 || sy === 7) return nz(hx('#a9824c'), R, .07);
  if (x === 0 || x === 15) return hx('#6b5032');
  return mul(hx(BOOK[((x >> 1) + (y >> 3) * 3) % BOOK.length]), sy === 1 ? 1.3 : x % 2 ? .85 : 1);
});
tile('tnt', (x, y, R) => y >= 5 && y <= 10
  ? hx(y === 5 || y === 10 ? '#222222' : (x > 2 && x < 13 && (y === 7 || y === 8) && x % 3 !== 0) ? '#111111' : '#e8e8e8')
  : nz(hx(x % 4 === 0 ? '#9d2a1d' : '#c8392b'), R, .06));
tile('tnt_top', (x, y, R) => Math.hypot(x - 7.5, y - 7.5) < 2.2 ? hx('#3a3a3a') : nz(hx('#c8392b'), R, .08));
tile('pumpkin', (x, y, R) => nz(hx(x % 4 === 0 ? '#b8670f' : '#dc8a1e'), R, .07));
tile('pumpkin_top', (x, y, R) => Math.abs(x - 7.5) < 1.5 && Math.abs(y - 7.5) < 1.5 ? hx('#5a3d14') : nz(hx('#d98620'), R, .07));
tile('melon', (x, y, R) => nz(hx(x % 3 === 0 ? '#9ccf3c' : '#5d9a24'), R, .08));
tile('melon_top', (x, y, R) => nz(hx(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) < 2 ? '#86b83a' : '#6aa22a'), R, .08));
plain('clay', '#a0a5b2', .05); plain('terracotta', '#a45a3e', .06);
tile('lamp', (x, y, R) => (x % 5 === 0 || y % 5 === 0) ? hx('#7a4f22') : nz(hx('#f8d98c'), R, .12));
tile('hay', (x, y, R) => nz(hx((y === 3 || y === 4 || y === 11 || y === 12) ? '#8f6c1d' : x % 2 ? '#c9a43c' : '#b8932f'), R, .08));
tile('hay_top', (x, y, R) => nz(hx((x * 3 + y * 5) % 7 < 2 ? '#a8862a' : '#caa63e'), R, .08));
plain('quartz', '#ede7dd', .025);
const ORE_SP = [[3, 3], [10, 2], [6, 9], [12, 11], [2, 12]];
function ore(name, col) {
  const c = hx(col);
  return tile(name, (x, y, R) => {
    for (const s of ORE_SP) { const dx = x - s[0], dy = y - s[1]; if ((dx >= 0 && dx < 2 && dy >= 0 && dy < 2) || (dx === 2 && dy === 0)) return nz(c, R, .15); }
    return stonePx(R);
  });
}
ore('coal_ore', '#1e1e1e'); ore('iron_ore', '#d8af93'); ore('gold_ore', '#f5d442'); ore('diamond_ore', '#5ce6e0');
tile('mossy', (x, y, R) => { const v = cob(x, y); if (v[1] < 1.1) return mul(hx('#5a5a5a'), .8 + R() * .2); return R() < .4 ? nz(hx('#4f7d33'), R, .15) : nz(mul(hx('#8a8a8a'), v[0]), R, .08); });
const BLADES = [[1, 9], [3, 5], [4, 11], [6, 3], [8, 7], [9, 2], [11, 6], [12, 10], [14, 4]];
tile('tallgrass', (x, y, R) => { for (const g of BLADES) if (x === g[0] && y >= g[1]) return nz(hx(y < g[1] + 3 ? '#7cc24f' : '#4f9a33'), R, .12); return CLR; });
function flower(name, col, center) {
  const c = hx(col);
  return tile(name, (x, y, R) => {
    if ((x === 7 || x === 8) && y >= 8) return nz(hx('#3f8a2a'), R, .1);
    if (y === 11 && (x === 5 || x === 6)) return hx('#4f9a33');
    const d = Math.hypot(x - 7.5, y - 5);
    return d < 1.2 ? hx(center) : d < 3.2 ? nz(c, R, .1) : CLR;
  });
}
flower('poppy', '#d8262b', '#2b1a10'); flower('dandelion', '#f6d32b', '#e3a514'); flower('cornflower', '#4a6fe3', '#28399b');
tile('torch', (x, y, R) => (x < 7 || x > 8 || y < 6) ? CLR : y < 9 ? hx(y === 6 ? '#fff3a0' : '#ffb43a') : nz(hx('#7a5530'), R, .1));
const COLORS = [['Белая', 'Белый', '#e9ecec'], ['Оранжевая', 'Оранжевый', '#f07613'], ['Пурпурная', 'Пурпурный', '#bd44b3'], ['Голубая', 'Голубой', '#3aafd9'],
  ['Жёлтая', 'Жёлтый', '#f8c627'], ['Лаймовая', 'Лаймовый', '#70b919'], ['Розовая', 'Розовый', '#ed8dac'], ['Серая', 'Серый', '#3e4447'],
  ['Светло-серая', 'Светло-серый', '#8e8e86'], ['Бирюзовая', 'Бирюзовый', '#158991'], ['Фиолетовая', 'Фиолетовый', '#792aac'], ['Синяя', 'Синий', '#35399d'],
  ['Коричневая', 'Коричневый', '#724728'], ['Зелёная', 'Зелёный', '#546d1b'], ['Красная', 'Красный', '#a12722'], ['Чёрная', 'Чёрный', '#141519']];
COLORS.forEach((c, i) => {
  const h = hx(c[2]);
  tile('wool' + i, (x, y, R) => nz(mul(h, (x + y) % 4 === 0 ? .9 : (x - y + 16) % 4 === 0 ? 1.06 : 1), R, .06));
  tile('conc' + i, (x, y, R) => nz(h, R, .025));
});
// животные: шкуры и морды (морда натягивается на переднюю грань головы целиком)
const EYE_X = [3, 4, 11, 12];
const eyes = (x, y, y0) => (y === y0 || y === y0 + 1) && EYE_X.includes(x) ? hx(x === 3 || x === 12 ? '#ffffff' : '#1c1c1c') : null;
plain('pig', '#eda3a0', .06);
tile('pig_face', (x, y, R) => eyes(x, y, 5) || nz(hx('#eda3a0'), R, .06));
tile('pig_snout', (x, y, R) => ((x === 4 || x === 5 || x === 10 || x === 11) && y >= 6 && y <= 9) ? hx('#8f4a4a') : nz(hx('#d9807d'), R, .05));
const cowSpot = (x, y) => Math.sin(x * .7 + 1.3) + Math.sin(y * .6 + x * .4 + 2) > 1.15;
tile('cow', (x, y, R) => nz(hx(cowSpot(x, y) ? '#e8e4dc' : '#4a3326'), R, .07));
tile('cow_face', (x, y, R) => {
  if (y >= 12 && y <= 13 && (x === 5 || x === 6 || x === 9 || x === 10)) return hx('#5a3a34');   // ноздри
  if (y >= 11) return nz(hx('#c9a59a'), R, .05);                                               // морда
  return eyes(x, y, 5) || nz(hx(x >= 6 && x <= 9 ? '#e8e4dc' : '#4a3326'), R, .07);            // белая проточина
});
plain('horn', '#d8d0bc', .05);
plain('sheep_skin', '#d4bfa6', .06);
tile('sheep_face', (x, y, R) => eyes(x, y, 6) || (y >= 11 && y <= 12 && x >= 6 && x <= 9 ? hx('#e8a5a5') : nz(hx('#d4bfa6'), R, .06)));
plain('chicken', '#f3f1ec', .04);
tile('chicken_face', (x, y, R) => (y >= 4 && y <= 6 && (x === 2 || x === 3 || x === 12 || x === 13)) ? hx('#151515') : nz(hx('#f3f1ec'), R, .04));
plain('beak', '#f0a028', .06); plain('wattle', '#d42a2a', .06);
