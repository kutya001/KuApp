/* Логика игр без браузера: код берётся прямо из скриптов игр, в порядке подключения на странице. */
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { appSource } from './app-source.mjs';

const html = appSource;
function cut(src, from, to) {
  const i = src.indexOf(from), j = src.indexOf(to, i + 1);
  assert.ok(i >= 0 && j > i, `не найден фрагмент «${from}» … «${to}» — код игры переименован, поправьте тест`);
  return src.slice(i, j);
}

/* ── Змейка-головоломка ── */
{
  const src = html('snakepuzzle');
  const E = new Function(cut(src, 'const WALL = 1', 'const DIR_NAME') + cut(src, 'const LEVELS = [', 'const CHAPTERS') +
    cut(src, '/* ═══ Логика (без DOM)', 'function solve(') + '; return { LEVELS, parseLevel, step, stKey, cloneSt, ORDER };')();
  const solve = lv => {
    const s0 = E.cloneSt(lv.start), k0 = E.stKey(s0), seen = new Map([[k0, null]]), q = [[s0, k0]];
    for (let i = 0; i < q.length && seen.size < 150000; i++) for (const d of E.ORDER) {
      const [st, k] = q[i], r = E.step(lv, st, d, null);
      if (!r || r.dead) continue;
      if (r.win) { let m = d, p = seen.get(k); while (p) { m = p[1] + m; p = seen.get(p[0]); } return m; }
      const nk = E.stKey(r);
      if (!seen.has(nk)) { seen.set(nk, [k, d]); q.push([r, nk]); }
    }
    return null;
  };
  test('Змейка-головоломка: 24 уровня, id не повторяются', () => {
    assert.equal(E.LEVELS.length, 24);
    assert.equal(new Set(E.LEVELS.map(l => l.id)).size, 24);
  });
  E.LEVELS.forEach((L, i) => test(`Змейка-головоломка ${i + 1}. ${L.n}: решается, и не движением в одну сторону`, () => {
    assert.ok(L.m.every(r => r.length === L.m[0].length), 'строки карты разной длины');
    const m = solve(E.parseLevel(i));
    assert.ok(m, 'нет решения');
    assert.ok(new Set(m).size > 1, 'решение — одно направление: ' + m);
  }));
}

/* ── 2048 ── */
test('2048: слияния по правилам оригинала', () => {
  const E = new Function(cut(html('2048'), 'const E2048 = (() => {', '\n})();') + '\n})(); return E2048;')();
  assert.deepEqual(E.slideLine([1, 1, 1, 1]).out, [2, 2, 0, 0]);
  assert.deepEqual(E.slideLine([0, 2, 0, 2]).out, [3, 0, 0, 0]);
  assert.deepEqual(E.slideLine([1, 1, 2, 0]).out, [2, 2, 0, 0]);
  assert.equal(E.slideLine([1, 1, 1, 1]).gained, 8);
});

/* ── Block Blast ── */
{
  const B = new Function(cut(html('blockblast'), '/* ═══ Логика (без DOM)', '/* ═══ Конец логики') +
    '; return { N, SHAPES, newGame, play, fits, fullLines, lineCells, levelSpec, LEVELS_N, isStuck, canPlaceAll };')();
  // простой игрок: ставит туда, где меньше «рваных» краёв и пустых ямок, и предпочитает взрывать самоцветы
  const rate = b => { let v = 0; for (let i = 0; i < 64; i++) { const x = i % 8, y = i >> 3, e = !b[i]; if (b[i]) v -= 1.2; if (x < 7 && e !== !b[i + 1]) v--; if (y < 7 && e !== !b[i + 8]) v--;
    if (e && (!x || b[i - 1]) && (x === 7 || b[i + 1]) && (!y || b[i - 8]) && (y === 7 || b[i + 8])) v -= 3; } return v; };
  const bot = (st, max) => { while (st.moves < max) { let best = null, bs = -1e9; st.p.forEach((p, i) => { if (!p) return; const s = B.SHAPES[p.s];
    for (let y = 0; y <= 8 - s.h; y++) for (let x = 0; x <= 8 - s.w; x++) if (B.fits(st.b, s, x, y)) { const n = st.b.slice(); for (const [dx, dy] of s.m) n[(y + dy) * 8 + x + dx] = 1; let g = 0; for (const c of B.lineCells(B.fullLines(n))) { n[c] = 0; if (st.g[c]) g++; } const v = rate(n) + g * 4; if (v > bs) { bs = v; best = [i, x, y]; } } });
    const r = B.play(st, ...best); if (r.win) return true; if (r.over) return false; } return false; };
  const blank = () => Object.assign(B.newGame('classic', 0, 1), { b: Array(64).fill(0), g: Array(64).fill(0) });
  const shape = rows => B.SHAPES.findIndex(s => s.m.map(m => m.join()).join(' ') === rows);
  test('Block Blast: линия взрывается, очки и комбо считаются', () => {
    const st = blank(), line3 = shape('0,0 1,0 2,0'); for (let x = 0; x < 5; x++) { st.b[x] = 1; st.b[8 + x] = 1; } st.b[63] = 2;
    st.p = [0, 1, 2].map(() => ({ s: line3, c: 1, g: [0, 0, 0] }));
    let r = B.play(st, 0, 5, 0); assert.equal(r.n, 1); assert.equal(st.score, 13); assert.equal(st.combo, 1);
    r = B.play(st, 1, 5, 1); assert.equal(st.combo, 2); assert.equal(st.score, 13 + 3 + 20); assert.equal(st.b.filter(Boolean).length, 1);
    assert.equal(B.play(st, 2, 6, 6), null, 'за край ставить нельзя');
    B.play(st, 2, 0, 0); assert.equal(st.combo, 2, 'один ход без линии комбо не сбрасывает'); assert.equal(st.p.filter(Boolean).length, 3, 'розданы новые фигуры');
  });
  test('Block Blast: ряд и столбец сразу и чистое поле', () => {
    const st = blank(); for (let i = 1; i < 8; i++) { st.b[i] = 1; st.b[i * 8] = 1; } st.p = [{ s: 0, c: 1, g: [0] }, { s: 0, c: 1, g: [0] }, null];
    const r = B.play(st, 0, 0, 0); assert.equal(r.n, 2); assert.ok(r.clean); assert.equal(st.score, 1 + 30 + 300);
  });
  test('Block Blast: конец, когда фигуры не помещаются', () => {
    const st = blank(); st.b = st.b.map((_, i) => (i % 8 + (i >> 3)) % 2); const sq = shape('0,0 1,0 0,1 1,1');
    st.p = [{ s: sq, c: 1, g: [0, 0, 0, 0] }, null, null]; assert.ok(B.isStuck(st));
  });
  test('Block Blast: в начале партии все три фигуры можно поставить', () => {
    for (let i = 0; i < 40; i++) { const st = B.newGame('classic', 0, i * 17); assert.ok(B.canPlaceAll(st.b, st.p.map(p => p.s), { n: 5000 })); }
  });
  test('Block Blast: каждый уровень приключения проходим простым игроком', () => {
    for (let L = 0; L < B.LEVELS_N; L++) {
      const s0 = B.newGame('adv', L, 1), f = B.fullLines(s0.b); assert.equal(f.rows.length + f.cols.length, 0, 'готовая линия на уровне ' + (L + 1));
      let ok = false; for (let k = 0; k < 25 && !ok; k++) ok = bot(B.newGame('adv', L, k * 991 + 5), 600); assert.ok(ok, 'уровень ' + (L + 1));
    }
  });
}

/* ── Математический кроссворд ── */
{
  const M = new Function(cut(html('mathcross'), '/* ═══ Логика (без DOM)', '/* ═══ Конец логики') + '; return { DIFFS, hash, generate, solve, holds, GEN };')();
  M.DIFFS.forEach((D, d) => test('Математический кроссворд, ' + D.name + ': примеры верны, решение одно, вырожденных нет', () => {
    for (let k = 0; k < 60; k++) for (const mode of ['classic', 'arcade']) {
      const P = M.generate(d, M.hash('mc' + M.GEN + '-' + mode + '-' + d + '-' + k)), tag = mode + ' ' + (k + 1);
      for (const e of P.eqs) assert.ok(M.holds(P.sol[e.c[0]], e.o, P.sol[e.c[2]], P.sol[e.c[4]]), tag);
      assert.ok(P.cells.every(i => P.sol[i] >= 1 && P.sol[i] <= D.max), tag);
      assert.ok(P.eqs.length >= D.eqs - 2 && P.cells.filter(i => P.blank[i]).length >= 4, tag + ': слишком мало');
      const r = M.solve(P, 2, 1e5); assert.ok(!r.cap && r.out.length === 1, tag + ': решение не одно');
    }
  }));
  test('Математический кроссворд: одно зерно — один кроссворд', () => assert.deepEqual(M.generate(2, 77), M.generate(2, 77)));
}

/* ── Русский бильярд: физика и судья ── */
{
  const src = html('billiard');
  const B = new Function('gameState', 'playSound', cut(src, 'class Vec2 {', '// === ЗВУК') +
    cut(src, 'const TABLE_W = 3550', 'const LAMPS') +
    'let balls = [], walls = [], pockets = [], falling = []; let ballsVersion = 0;' +
    cut(src, 'const ZONES = {', '// Почему удар — фол') +
    cut(src, 'function randomQuat()', 'const GAME_EV') +
    cut(src, 'function rackPositions(n)', 'function rackBalls(list)') +
    `; buildTable();
    return { Ball, Vec2, Referee, physStep, applyCue, shotSpeed, rackPositions, QUIET, R, SUBSTEP, TABLE_W, TABLE_H, HOUSE_X, pockets: () => pockets };`)({}, () => {});
  // удар: list[0] — биток; → { v: решение судьи, list, steps }
  const shot = (pts, ang, power, opts = {}, spin = [0, 0]) => {
    const list = pts.map(([x, y], i) => new B.Ball(x, y, i));
    const ref = new B.Referee(list, 0, opts);
    const ev = { hit: (a, b, vn) => ref.hit(a, b, vn), wall: (b, vn, j, w) => ref.wall(b, w),
      pocket: (b, p) => { ref.pocket(b); b.active = false; b.pocket = p.id; b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.sleep = true; } };
    B.applyCue(list[0], Math.cos(ang), Math.sin(ang), B.shotSpeed(power), new B.Vec2(...spin), 0); list[0].sleep = false;
    let n = 0; while (n < 36000 && B.physStep(list, B.SUBSTEP, ev)) { n++; ref.step(); }
    return { v: ref.verdict(), list, n };
  };
  const cy = B.TABLE_H / 2;

  test('Бильярд: удар мимо всех шаров — фол', () => assert.equal(shot([[800, 400], [2600, 1500]], 0, 0.2).v.code, 'miss'));
  test('Бильярд: прямой удар в среднюю лузу — шар забит, фола нет', () => {
    const r = shot([[B.TABLE_W / 2, 1300], [B.TABLE_W / 2, 700]], -Math.PI / 2, 0.35);
    assert.equal(r.v.foul, false); assert.equal(r.list[1].pocket, 'tm'); assert.deepEqual(r.v.potted, [1]);
  });
  test('Бильярд: слабое касание без отыгрыша — фол по п. 20', () => assert.equal(shot([[1000, cy], [1300, cy]], 0, 0.12).v.code, 'p20'));
  test('Бильярд: удар с руки в шар внутри дома — фол', () => assert.equal(shot([[300, cy], [600, cy]], 0, 0.3, { zone: 'house' }).v.code, 'hand_in'));
  test('Бильярд: сильный разбой правильный, слабый — нет', () => {
    const rack = [[B.HOUSE_X - 60, cy + 25], ...B.rackPositions(15)];
    const a = Math.atan2(rack[1][1] - rack[0][1], rack[1][0] - rack[0][0]);
    assert.equal(shot(rack, a, 1, { brk: true }).v.code, 'break_ok');
    assert.equal(shot(rack, a, 0.32, { brk: true }).v.code, 'break');
  });
  test('Бильярд: физика повторяется точно, шары не накладываются и остаются на столе', () => {
    const rack = [[700, cy + 10], ...B.rackPositions(15)];
    const a = shot(rack, 0.004, 0.9), b = shot(rack, 0.004, 0.9);
    assert.deepEqual(a.list.map(z => [z.x, z.y, z.active]), b.list.map(z => [z.x, z.y, z.active]));
    assert.ok(a.n < 36000, 'шары остановились');
    const on = a.list.filter(z => z.active);
    for (const p of on) assert.ok(p.x > 0 && p.x < B.TABLE_W && p.y > 0 && p.y < B.TABLE_H);
    for (let i = 0; i < on.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(on[i].x - on[j].x, on[i].y - on[j].y) > 2 * B.R - 0.5);
  });
  test('Бильярд: оттяжка возвращает биток, накат ведёт вперёд', () => {
    const go = s => shot([[1200, cy], [1500, cy]], 0, 0.45, {}, [0, s]).list[0];
    assert.ok(go(1).x < 1400, 'оттяжка'); assert.ok(go(-1).x > 1500 || !go(-1).active, 'накат');
  });
}

/* ── Ферма ── */
{
  const M = new Function(cut(html('farm'), '/* ═══ ЯДРО: правила', '/* ═══ КОНЕЦ ЯДРА') + '; return { newState, farm, loadState, CROPS, ITEMS, RECIPES, KINDS, PENS, QUESTS, NPCS, PLACES, TALE, LOVE, MIN, DAY, N, xpAt };')();
  const { CROPS, ITEMS, RECIPES, KINDS, PENS, MIN, N } = M, copy = o => JSON.parse(JSON.stringify(o));
  const start = seed => { const S = M.newState(seed); return { S, F: M.farm(S) }; }, rich = (S, l = 30) => { S.coins = 1e6; S.xp = M.xpAt[l]; S.barn = 20; };
  const put = (F, k) => { for (let i = 0; i < N * N; i++) if (F.fits(k, i % N, i / N | 0)) { const r = F.build(k, i % N, i / N | 0); assert.ok(r.ok, k + ': ' + r.why); return r.o; } assert.fail('нет места: ' + k); };
  const WILD = ['fish', 'herb', 'berry', 'mush', 'fur', 'silk'];                             // не растут: их находят, ловят или выменивают
  const source = k => WILD.includes(k) ? 1 : CROPS[k] ? CROPS[k].lvl : RECIPES[k] ? RECIPES[k].lvl : Math.min(...Object.values(KINDS).filter(d => d.tree === k || (d.pen && PENS[d.pen].item === k)).map(d => d.lvl));
  test('Ферма: рецепты выполнимы на своём уровне и выгоднее сырья', () => {
    for (const r in RECIPES) { const R = RECIPES[r]; assert.ok(KINDS[R.at].lvl <= R.lvl, r); let v = 0; for (const k in R.in) { assert.ok(source(k) <= R.lvl, `${r}: ${k} открывается позже`); v += ITEMS[k].p * R.in[k]; }
      assert.ok(ITEMS[r].p * R.out > v, r + ' дешевле сырья'); assert.ok(ITEMS[r].p * R.out * 1.15 * 1.5 < v * 3, r + ': перепродажа с рынка приносит прибыль'); }
    for (const c in CROPS) assert.ok(ITEMS[c].p * CROPS[c].y > CROPS[c].cost * 2, c);
  });
  test('Ферма: посадить, полить, собрать, продать', () => {
    const { S, F } = start(3), b = S.objs.find(o => o.k === 'bed' && !o.c), coins = S.coins; assert.ok(F.plant(b, 'wheat').ok); assert.equal(S.coins, coins - 1); assert.ok(!F.harvest(b).ok); const e = b.e;
    assert.ok(F.water(b).ok); assert.ok(b.e < e); assert.ok(!F.water(b).ok); F.advance(MIN); const w = S.inv.wheat; assert.ok(F.harvest(b).ok); assert.equal(S.inv.wheat, w + 2);
    const q = F.quote('wheat', 5), r = F.sell('wheat', 5); assert.equal(r.c, q); assert.ok(!F.plant(b, 'corn').ok, 'кукуруза ещё закрыта');
  });
  test('Ферма: цена падает от продаж и восстанавливается', () => {
    const { S, F } = start(4); S.inv.wheat = 40; const a = F.rate('wheat', []); F.sell('wheat', 40); const b = F.rate('wheat', []); assert.ok(b < a * .7); F.advance(40 * MIN); assert.ok(F.rate('wheat', []) / F.mood('wheat') > .98);
  });
  test('Ферма: животные, мастерская, очередь, полный амбар', () => {
    const { S, F } = start(5); rich(S); const c = put(F, 'coop'), m = put(F, 'mill'); for (let i = 0; i < 3; i++) assert.ok(F.buyAnimal(c).ok); assert.ok(!F.buyAnimal(c).ok); S.inv = { feed: 2, wheat: 12 };
    assert.equal(F.feed(c).n, 2); assert.ok(!F.collect(c).ok); assert.ok(F.craft(m, 'flour').ok && F.craft(m, 'flour').ok); assert.ok(!F.craft(m, 'flour').ok, 'очередь из двух'); F.advance(1.5 * MIN); assert.equal(F.takeOut(m).out.length, 1); F.advance(10 * MIN); assert.equal(F.collect(c).n, 2); assert.equal(S.inv.egg, 2);
    S.barn = 1; S.inv.wheat = 100; assert.equal(F.takeOut(m).why, 'Амбар полон'); assert.equal(m.q.length, 1, 'товар не пропал');
  });
  test('Ферма: заказы всегда выполнимы', () => {
    for (let l = 1; l <= 30; l += 3) { const { S, F } = start(l); rich(S, l); S.land.fill(1); for (const k in KINDS) if (KINDS[k].lvl <= l && !KINDS[k].fixed && KINDS[k].g !== 'decor') { const o = put(F, k); if (KINDS[k].pen) F.buyAnimal(o); } const can = F.can(); for (let i = 0; i < 60; i++) { const o = F.makeOrder(); assert.ok(o.coins > 0 && o.xp > 0); for (const k in o.need) { assert.ok(can.includes(k), k); assert.ok(o.need[k] > 0 && o.need[k] < 30); } } }
  });
  test('Ферма: сохранение без потерь, испорченное не ломает игру', () => {
    const { S, F } = start(6); rich(S); S.tale.c = M.TALE.length; S.pets.horse = { n: 'Жээрде', l: 0, t: 0, b: -1, f: 0 }; S.land.fill(1); for (const k in KINDS) if (!KINDS[k].fixed) { const o = put(F, k); if (KINDS[k].pen) { F.buyAnimal(o); S.inv.feed = 9; F.feed(o); } } S.inv.wheat = 9; F.craft(S.objs.find(o => o.k === 'mill'), 'flour'); F.newDay('2026-12-23'); F.advance(5 * MIN);
    const norm = s => { s = copy(s); for (const o of s.objs) { o.m = o.m || 0; o.w = o.w || 0; } return s; }, a = norm(S), b = norm(M.loadState(copy(S))); assert.deepEqual(b, a);
    for (const bad of [null, 5, [], {}, { v: 1 }, { v: 1, objs: [], land: [] }, { v: 2, objs: [], land: [] }]) { const s = M.loadState(bad); if (s) assert.ok(s.objs.some(o => o.k === 'board')); }
    const j = copy(S); Object.assign(j, { coins: 'много', xp: -5, barn: 999, inv: { wheat: -3, egg: 'x', gold: 7 }, orders: [null, { need: { gold: 1 } }], led: 'нет', st: null }); j.objs.push({ k: 'dragon', x: 1, z: 1 }, { k: 'bed', x: 7, z: 7 }, { k: 'bed', x: -4, z: 2.5 }, null); const s = M.loadState(j); assert.equal(s.coins, 0); assert.equal(s.xp, 0); assert.deepEqual(s.inv, {}); assert.equal(s.objs.length, S.objs.length); M.farm(s).advance(MIN);
  });
  test('Ферма: соседи меняются честно, дружат и помогают раз в день', () => {
    for (let l = 1; l <= 30; l += 3) { const { S, F } = start(40 + l); rich(S, l); S.land.fill(1); for (const k in KINDS) if (KINDS[k].lvl <= l && !KINDS[k].fixed && KINDS[k].g !== 'decor') { const o = put(F, k); if (KINDS[k].pen) F.buyAnimal(o); } const can = F.can();
      for (let i = 0; i < 6; i++) { for (const id in M.NPCS) { const of = F.npc(id).of; assert.equal(of.length, 3); assert.equal(new Set(of.map(o => o.w)).size, Math.min(3, can.length), id + ': товары разные'); for (const o of of) { assert.ok(can.includes(o.w), id + ' просит ' + o.w); const v = o.n * ITEMS[o.w].p, g = o.g ? o.m * ITEMS[o.g].p : o.c; assert.ok(g > v * .7 && g < v * 2.1 + 3, `${id}: ${v} за ${g}`); assert.notEqual(o.g, o.w); } } F.advance(12 * MIN); } }
    const { S, F } = start(9); rich(S, 12); S.clock = 0; const q = F.npc('apa'), o = q.of[0]; assert.ok(!F.trade('apa', 0).ok, 'без товара'); S.inv = { [o.w]: o.n, wool: 1 }; const t = S.st.trades; assert.ok(F.trade('apa', 0).ok); assert.ok(!F.trade('apa', 0).ok, 'второй раз нельзя'); assert.equal(S.st.trades, t + 1);
    assert.ok(!F.perk('smith').ok, 'незнакомый кузнец не помогает'); S.inv.wool = 2; assert.ok(F.gift('apa', 'wool').like); assert.ok(!F.gift('apa', 'wool').ok); assert.ok(F.talk('apa').first && !F.talk('apa').first); assert.ok(F.hearts('apa') >= 1); const b = S.objs.find(o => o.k === 'bed' && !o.c); F.plant(b, 'wheat'); assert.ok(F.perk('apa').ok && b.w); assert.ok(!F.perk('apa').ok);
    assert.ok(F.here('merch')); F.advance(13 * MIN); assert.ok(!F.here('merch') && !F.trade('merch', 0).ok, 'караван ушёл'); S.plan = [{ t: 'build', x: 3, z: 4, k: 'coop', r: 1 }]; assert.deepEqual(copy(M.loadState(copy(S)).npc), copy(S.npc)); assert.deepEqual(M.loadState(copy(S)).plan, S.plan);
    const old = copy(S); delete old.npc; delete old.plan; delete old.song; delete old.st.trades; const n = M.loadState(old); assert.deepEqual([n.npc, n.plan, n.song, n.st.trades], [{}, [], 0, 0]); assert.ok(M.farm(n).npc('akyn').of.length);
  });
  test('Ферма: животные помнят заботу, привязанность даёт больше товара и малышей', () => {
    const { S, F } = start(11); rich(S); S.clock = 9 * MIN; const c = put(F, 'coop'); while (F.buyAnimal(c).ok); const a = F.herd(c)[0]; assert.equal(new Set(F.herd(c).map(q => q.n)).size, c.n, 'имена разные'); S.inv = { wheat: 5, potato: 1 };
    assert.ok(F.care(a, 'hen', 'pet').ok && !F.care(a, 'hen', 'pet').ok); assert.ok(F.care(a, 'hen', 'brush').ok && !F.care(a, 'hen', 'brush').ok); const r = F.care(a, 'hen', 'treat', 'wheat'); assert.ok(r.ok && r.like && S.inv.wheat === 4); assert.ok(!F.care(a, 'hen', 'treat', 'wheat').ok); assert.equal(a.l, 24); assert.ok(!F.rename(a, '  ').ok); F.rename(a, '<b>Ак</b>куш'); assert.ok(!/[<>]/.test(a.n));
    c.n--; F.herd(c); const eggs = l => { const g = start(21), S = g.S, F = g.F; rich(S); const c = put(F, 'coop'); F.buyAnimal(c); F.buyAnimal(c); let n = 0; for (let i = 0; i < 60; i++) { for (const a of F.herd(c)) a.l = l; S.inv = { feed: 9 }; F.feed(c); F.advance(30 * MIN); n += F.collect(c).n / Math.max(1, c.n); } return [n, c.n]; }, lo = eggs(0), hi = eggs(100); assert.ok(hi[0] > lo[0] * 1.2, `${lo} → ${hi}`); assert.equal(lo[1], 2); assert.ok(hi[1] > 2, 'малыши');
    S.clock = 9 * MIN; c.f = 0; assert.ok(F.graze(c).ok); assert.ok(!F.graze(c).ok); F.advance(30 * MIN); assert.ok(F.ready(c) && F.collect(c).ok); S.clock = 47 * MIN; assert.ok(!F.graze(c).ok, 'ночью не пасут');
  });
  test('Ферма: волк, находки, рыба, скачки, караван и беркут', () => {
    const { S, F } = start(12); rich(S, 14); S.clock = 22 * MIN; assert.ok(!F.wolfDue(), 'без скота волку делать нечего'); const c = put(F, 'coop'); F.buyAnimal(c); let d = 0; while (!F.wolfDue() && d++ < 30) S.clock += M.DAY; assert.ok(F.wolfDue()); assert.ok(F.wolfEnd(c, true).c > 0); assert.ok(!F.wolfDue(), 'не чаще раза за ночь'); S.clock += 5 * M.DAY; S.guard = S.clock + 5; assert.ok(!F.wolfDue(), 'дозор');
    S.clock += 12 * MIN; const w = F.pickWild(3); assert.ok(w.ok && S.inv[w.it] >= w.n); assert.ok(!F.pickWild(3).ok && !F.wildHas(3)); for (let i = 0; i < 12; i++) assert.ok(F.fish().ok); assert.ok(!F.fish().ok, 'дневной предел');
    const m = S.coins; assert.ok(F.race(1).c > F.race(4).c); assert.ok(F.race(2).ok); assert.equal(F.race(1).c, 0); assert.ok(F.shot(3).c > 0 && S.coins > m); S.npc = {}; assert.ok(!F.sendHunt().ok); S.npc.berkut = { h: 20 }; S.inv.egg = 1; assert.ok(F.sendHunt().ok); assert.ok(!F.unload('hunt').ok); F.advance(8 * MIN); S.inv = {}; assert.ok(F.unload('hunt').ok && S.inv.fur > 0);
    for (let l = 1; l <= 30; l += 4) { const g = start(60 + l); rich(g.S, l); const can = g.F.can(); for (const o of g.F.roads()) { let v = 0; for (const k in o.need) { assert.ok(can.includes(k) || k === 'wheat', k); v += ITEMS[k].p * o.need[k]; } assert.ok(o.c > v && o.c < v * 2.2, `уровень ${l}: ${v} → ${o.c}`); } }
    const o = F.roads()[1]; S.barn = 20; S.inv = copy(o.need); assert.ok(F.sendVan(1).ok); assert.ok(!F.sendVan(0).ok); const back = copy(M.loadState(copy(S))); assert.deepEqual([back.trips, back.van, back.wild, back.lim, back.pets, back.tale, back.wolf, back.guard], copy([S.trips, S.van, S.wild, S.lim, S.pets, S.tale, S.wolf, S.guard])); F.advance(20 * MIN); assert.ok(F.unload('van').ok); assert.equal(S.trips.length, 0);
  });
  test('Ферма: сказание проходится целиком, каждый шаг выполним', () => {
    const { S, F } = start(13); rich(S); S.xp = 0; let g = 0; const who = new Set(Object.keys(M.NPCS)); assert.equal(F.tale().st.k, 'talk'); assert.ok(!F.canBuy('juk').ok);
    while (S.tale.c < M.TALE.length && g++ < 200) { const t = F.tale(); assert.ok(t.ch.lvl <= 16); if (t.wait) { S.xp = M.xpAt[t.wait]; continue; } const st = t.st; assert.ok(st.t.length > 8 && st.t.length < 80, st.t); if (st.who) assert.ok(who.has(st.who)); for (const [w, txt] of st.say || []) assert.ok(who.has(w) && txt.length < 170, txt);
      if (st.k === 'talk') { assert.ok(!F.taleNext().ok); assert.ok(F.taleNext(true).ok); } else if (st.k === 'bring') { for (const k in st.need) assert.ok(ITEMS[k]); S.inv = {}; assert.ok(!F.taleNext(true).ok); S.inv = copy(st.need); assert.ok(F.taleNext(true).ok); } else if (st.k === 'go') { assert.ok(M.PLACES[st.p]); assert.ok(!F.taleNext().ok); F.arrive(st.p); assert.ok(F.taleNext().ok); }
      else { assert.ok(!t.done, st.t); if (st.abs) { S.pets.horse.t = 1; for (let i = 0; i < 9; i++) if (F.canBuy('tuu').ok) put(F, 'tuu'); } for (const k of ['beds', 'races', 'care', 'wolves', 'forage', 'trips', 'fish', 'jamby', 'wins', 'orders']) S.st[k] += 6; assert.ok(F.taleNext().ok, st.t); } S.barn = 20; assert.deepEqual(copy(M.loadState(copy(S)).tale), copy(S.tale)); }
    assert.equal(S.tale.c, 7); assert.ok(S.pets.horse && F.tale() === null); assert.ok(F.canBuy('tent_k').ok); const old = copy(S); for (const k of ['tale', 'pets', 'trips', 'van', 'wild', 'lim']) delete old[k]; const n = M.loadState(old); assert.ok(n && n.tale.c === 0 && n.pets.dog && !n.pets.horse, 'старое сохранение начинает сказание сначала'); assert.ok(M.farm(n).tale().st);
  });
  /* Набег целиком, без экрана: ферма 12-го уровня, враги едут 24 шага к загону в точке 0,0. d — защита, aim — как часто герой вступает в бой (0 — игрок не делает ничего) */
  const RC = new Function('Math', cut(html('farm'), '/* ═══ ЯДРО НАБЕГА', '/* ═══ КОНЕЦ ЯДРА НАБЕГА') + '; return { makeRaid, FOES, RAID };')(Math);
  const fight = (seed, l, lv, kind, d = {}) => {
    const { S, F } = start(seed); rich(S, l); S.land.fill(1); const o = put(F, 'coop'); o.l = 3; for (let i = 0; i < 8; i++) assert.ok(F.buyAnimal(o).ok); S.inv = { wheat: 40, bread: 10 }; S.raid.lv = lv; S.raid.n = d.first ? 0 : 3;
    const n0 = o.n, hero = { x: 3, z: 0 }, at = (x, z) => ({ x, z, f: 0 }), walk = (a, x, z, v, dt) => { const q = Math.hypot(x - a.x, z - a.z), s = Math.min(q, v * dt); if (q > .001) { a.x += (x - a.x) / q * s; a.z += (z - a.z) / q * s; } a.move = true; }, out = {};
    const R = RC.makeRaid(F.raidPlan(kind), { hero, walk, towers: Array.from({ length: d.tower || 0 }, (_, i) => at(-3 + i * 5, 2)), dogs: Array.from({ length: d.dog || 0 }, (_, i) => at(i, 1)), men: Array.from({ length: d.men || 0 }, (_, i) => at(i, -4)),
      route: () => ({ way: Array.from({ length: 13 }, (_, i) => [-24 + i * 2, 0]), to: o }), take: f => f.kind === 'thief' ? F.steal(o) : F.grab(), back: q => q.it ? F.ungrab(q) : F.bring(q), lost: q => { if (!q.it) F.gone(q); }, fear: q => F.scared(q), fence: () => d.fence || 0, ev() {} });
    let t = 0; for (; t < 400 && !R.over; t += .1) { if (d.aim && !R.aim) { const f = R.near(hero, 11); if (f && F.hour() >= 0 && (Math.floor(t * 10) % d.aim) === 0) R.aim = f; } R.step(.1); } assert.ok(R.over, 'бой закончился'); assert.ok(o.n <= n0 && o.n + S.raid.gone.length === n0, 'скот не пропал и не размножился'); assert.ok(o.a.length === o.n);
    const m = S.coins, e = F.raidEnd(R); assert.ok(e.c > 0 && S.coins === m + e.c); const gone = S.raid.gone.length; F.advance(17 * MIN); F.home(); assert.equal(o.n, n0, 'угнанные вернулись'); return Object.assign(out, { t, win: e.win, share: R.beat / R.all, lost: R.lost, gone, all: R.all });
  };
  const many = (l, lv, d) => { let share = 0, lost = 0, all = 0, n = 0, t = 0; for (const k of ['wolves', 'thieves', 'rivals']) for (let i = 0; i < 6; i++) { const r = fight(100 + i, l, lv, k, d); share += r.share; lost += r.lost; all += r.all; t = Math.max(t, r.t); n++; } return { share: share / n, lost: lost / all, all: all / n, t }; };
  test('Ферма: сохранение прежней версии открывается без потерь', () => {
    const old = JSON.parse(fs.readFileSync(new URL('./fixtures/farm-8.json', import.meta.url), 'utf8')).s, S = M.loadState(copy(old)), now = copy(S); assert.ok(old.objs.length > 40 && !old.raid, 'снимок старый и богатый');
    const part = (a, b, path) => { if (b && typeof b === 'object' && !Array.isArray(b)) for (const k in b) part(a[k], b[k], path + '.' + k); else assert.deepEqual(a, b, path); }; for (const k in old) if (!['objs', 'plan'].includes(k)) part(now[k], old[k], k);
    assert.equal(now.objs.length, old.objs.length); old.objs.forEach((o, i) => { for (const f of ['k', 'x', 'z', 'n', 'l', 'c', 'e', 'a']) if (o[f] !== undefined) assert.deepEqual(now.objs[i][f], o[f], o.k + '.' + f); }); assert.deepEqual([now.raid.lv, now.raid.off, now.toi, now.storm], [0, 0, null, null]); assert.deepEqual(copy(M.loadState(copy(now))), now);
  });
  test('Ферма: набеги — баланс боя, скот не теряется насовсем', () => {
    if (process.env.RAID_LOG) for (const [n, d] of [['никого', {}], ['герой', { aim: 5 }], ['герой вялый', { aim: 40 }], ['башня+пёс+ограда', { tower: 1, dog: 1, fence: 6 }], ['то же и герой', { tower: 1, dog: 1, fence: 6, aim: 5 }], ['всё', { tower: 2, dog: 2, men: 2, fence: 10 }]]) for (const l of [6, 12, 20, 30]) console.log(n, l, [0, 1, 2].map(lv => { const r = many(l, lv, d); return `${r.share.toFixed(2)}/${r.lost.toFixed(2)} из ${r.all.toFixed(0)} за ${r.t.toFixed(0)} с`; }).join(' | '));
    const first = fight(5, 6, 0, undefined, { first: true, aim: 10 }); assert.ok(first.win && first.all === 2 && !first.gone, 'первый набег учебный'); assert.ok(many(6, 0, { aim: 10 }).share > .85, 'новичок с луком справляется'); assert.ok(many(12, 1, {}).share < .2, 'без защиты и героя враги уходят с добычей');
    const mid = many(20, 1, { tower: 1, dog: 1, fence: 6 }), all = many(20, 1, { tower: 2, dog: 2, men: 2, fence: 10 }), hard = many(30, 2, { aim: 5 }); assert.ok(mid.share > .35 && mid.share < 1, 'защита помогает, но не решает всё: ' + mid.share); assert.ok(all.share > .85, 'полная защита справляется сама: ' + all.share); assert.ok(hard.share < .9, 'суровые набеги одному трудны: ' + hard.share); assert.ok(many(30, 2, { aim: 5, tower: 2, dog: 3, men: 4, fence: 12 }).share > .9);
  });
  test('Ферма: когда приходят набеги; мирная жизнь, той, буря, сезоны', () => {
    const { S, F } = start(31); rich(S, 5); const c = put(F, 'coop'); F.buyAnimal(c); assert.ok(!F.raidDue(), 'на новичка не нападают'); S.xp = M.xpAt[6]; assert.ok(F.raidDue()); F.raidWait(4 * MIN); assert.ok(!F.raidDue(), 'не сразу после входа'); S.clock += 5 * MIN; assert.ok(F.raidDue()); S.raid.off = 1; assert.ok(!F.raidDue()); S.clock = 22 * MIN + 9 * M.DAY; for (let i = 0; i < 20; i++, S.clock += M.DAY) assert.ok(!F.wolfDue(), 'мирная жизнь: волк не приходит'); S.raid.off = 0; S.guard = S.clock + 9; assert.ok(!F.raidDue(), 'дозор чоро бережёт'); S.guard = 0;
    S.xp = M.xpAt[14]; assert.ok(!F.feedMen().ok); put(F, 'camp'); assert.equal(F.menOn(), 0); S.inv = { bread: 5 }; assert.ok(F.feedMen().ok && F.menOn() === 2 && S.inv.bread === 2); const q = F.steal(c); assert.equal(c.n, 0); F.gone(q); assert.ok(F.chase().ok && !F.chase().ok); F.advance(2 * MIN); assert.equal(F.home().length, 1); assert.equal(c.n, 1);
    const p = F.steal(c); F.remove(c); assert.ok(F.bring(p).c > 0, 'загона нет — деньгами'); for (let i = 0; i < 3; i++) put(F, 'tower'); assert.ok(!F.canBuy('tower').ok, 'башен не больше трёх');
    const seen = new Set(); let g = 0; while (seen.size < 2 && g++ < 60) { S.clock = (F.today() + 1) * M.DAY + 9 * MIN; const e = F.dayEvent(); if (!e) continue; seen.add(e.t); assert.ok(!F.dayEvent(), 'одно событие в день'); assert.deepEqual(copy([M.loadState(copy(S)).toi, M.loadState(copy(S)).evd]), copy([S.toi, S.evd]));
      if (e.t === 'toi') { let v = 0; for (const k in S.toi.need) { v += ITEMS[k].p * S.toi.need[k]; assert.ok(F.can().includes(k)); } assert.ok(S.toi.c > v); S.inv = {}; assert.ok(!F.giveToi().ok); S.barn = 20; S.inv = copy(S.toi.need); assert.ok(F.giveToi().ok && !F.giveToi().ok); S.clock += 5 * MIN; assert.equal(F.eventEnd().t, 'toiend'); assert.equal(S.toi, null); }
      else { const L = F.untied(); assert.ok(L.length > 1); assert.ok(F.tie(L[0]).ok && !F.tie(L[0]).ok); S.clock = S.storm.at + 1; assert.equal(F.weather(), 'rain'); assert.ok(!F.tie(L[1]).ok); S.clock = S.storm.end; const r = F.eventEnd(); assert.ok(r.n === 1 && r.c > 0 && S.storm === null); } } assert.equal(seen.size, 2);
    assert.deepEqual([0, 3, 6, 9, 12].map(d => F.season(d * M.DAY)), [0, 1, 2, 3, 0]);
  });
  test('Ферма: игрок-бот развивается: 3 часа игры подряд', () => {
    const { S, F } = start(7); const zone = () => S.objs;
    for (let m = 0; m < 180; m++) { F.advance(MIN); while (F.claim().ok); for (const o of zone()) { if (o.c || KINDS[o.k].tree) F.harvest(o); if (o.q) F.takeOut(o); if (o.n) F.collect(o); }
      S.orders.forEach((o, i) => { if (o.need && !F.fill(i).ok && m % 25 === 24) F.drop(i); }); const need = {}; for (const o of S.orders) if (o.need) for (const k in o.need) need[k] = (need[k] || 0) + o.need[k]; for (const k of ['wheat', 'corn', 'egg', 'flour']) need[k] = (need[k] || 0) + 8; need.feed = 6;
      for (const o of zone()) if (o.q) for (const r in RECIPES) if ((S.inv[r] || 0) < (need[r] || 1)) F.craft(o, r); const l = F.lvl(), cs = Object.keys(CROPS).filter(c => CROPS[c].lvl <= l); let i = 0;
      for (const o of zone()) { if (o.k === 'bed' && !o.c) { const c = cs.find(c => (S.inv[c] || 0) < (need[c] || 0)) || cs[i++ % cs.length]; F.plant(o, c); F.water(o); } if (KINDS[o.k].pen) { if (S.coins > 80) F.buyAnimal(o); F.feed(o); } }
      for (const k in S.inv) if (S.inv[k] > (need[k] || 0) + 6) F.sell(k, S.inv[k] - (need[k] || 0) - 6); if (F.space() < 8) { F.upgrade(S.objs.find(o => o.k === 'barn')); for (const k in S.inv) F.sell(k, S.inv[k] >> 1); }
      for (const k of ['coop', 'mill', 'bakery', 'apple_t', 'cows', 'dairy', 'bed']) if ((k === 'bed' || F.count(k) < 1) && F.canBuy(k).ok && S.coins > F.price(k) + 15) for (let q = 0; q < N * N; q++) if (F.build(k, q % N, q / N | 0).ok) break;
      if (F.landNext()) for (let c = 0; c < 16; c++) F.buyLand(c); assert.ok(S.coins >= 0 && F.used() <= F.cap() && Number.isFinite(S.coins)); }
    assert.ok(F.lvl() >= 7 && F.lvl() <= 20, 'уровень ' + F.lvl()); assert.ok(S.st.orders >= 5, 'заказов ' + S.st.orders); assert.ok(S.quest >= 8, 'задание ' + S.quest);
  });
}

/* ── Пинг-понг: «Классика» и «3D» — простая физика первого Pong ── */
{
  const src = html('pong'), PC = new Function(cut(src, 'const PC = (() => {', 'const TT = ') + '; return PC;')();
  const { FW, FL, R, FACE, DT } = PC, near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
  const world = (o = {}) => new PC.World({ simple: true, seed: 5, firstServer: 0, rules: PC.rulesFor(11, true, 1), serveSpeed: 300, vmax: 800, sides: [{ kind: 'human' }, { kind: 'human' }], ...o });
  // мяч летит на ракетку, которая сдвинута на off долей полуширины; ракетка при этом может двигаться
  const hit = (off, move = 0) => {
    const W = world(), half = W.pads[0].w / 2 + R * PC.HIT_TOL; W.injectBall({ x: 180, y: 500, vx: 0, vy: 400, owner: 1 });
    for (let i = 0; i < 60 && W.balls[0].vy > 0; i++) { const left = Math.ceil((FACE[0] - R - W.balls[0].y) / (400 * DT)); W.setTarget(0, 180 - off * half - move * Math.max(0, left - 1)); W.step(); }
    assert.ok(W.balls[0].vy < 0, 'мяч не отбит, off=' + off); return W.balls[0];
  };
  test('Пинг-понг: угол зависит только от места удара — симметрично, без вращения', () => {
    const v = [-0.9, -0.5, -0.2, 0.2, 0.5, 0.9].map(o => hit(o).vx);
    for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], 'ближе к краю — острее: ' + v);
    for (let i = 0; i < 3; i++) assert.ok(near(v[i], -v[5 - i], 1), 'влево и вправо одинаково: ' + v);
    for (const m of [-6, 6]) { const b = hit(0.5, m); assert.ok(near(b.vx, v[4], 6), 'движение ракетки не меняет отскок'); assert.equal(b.curve, 0); }
    assert.ok(Math.abs(hit(0.99).vx) / Math.abs(hit(0.99).vy) <= PC.TAN_MAX + 1e-9);
  });
  test('Пинг-понг: ракетка стоит ровно там, куда её привели, и не выходит за поле', () => {
    const W = world();
    for (const x of [60, 300, 123.4]) { W.setTarget(0, x); W.step(); assert.equal(W.pads[0].x, x); }
    W.setTarget(0, -500); W.step(); assert.equal(W.pads[0].x, W.pads[0].w / 2); W.setTarget(0, 9999); W.step(); assert.equal(W.pads[0].x, FW - W.pads[0].w / 2);
    const V = []; W.setKeys(0, -1); for (let i = 0; i < 40; i++) { W.step(); V.push(W.pads[0].px - W.pads[0].x); }
    assert.ok(V.every((d, i) => d > 0 && (i < 14 || near(d, V[20], 1e-6))), 'клавиши ведут ровно'); W.setKeys(0, 0); for (let i = 0; i < 12; i++) W.step(); assert.equal(W.pads[0].x, W.pads[0].px, 'и сразу останавливают');
  });
  test('Пинг-понг: мяч сам вылетает с середины по очереди, скорость плавно растёт до предела и сбрасывается', () => {
    const W = world(); let sp = [], serves = [], first = null; W.step(); assert.ok(!W.requestServe(0), 'подавать не нужно');
    for (let i = 0; i < 120 * 120 && W.rally < 40; i++) {
      const b = W.balls[0]; if (b && b.held < 0) for (const s of [0, 1]) W.setTarget(s, b.x);
      W.step(); for (const e of W.drain()) { if (e[0] === 'launch') first = [W.t, W.balls[0].vy]; if (e[0] === 'hit') sp.push(e[2]); }
    }
    assert.ok(first[0] > 0.8 && first[0] < 2 && first[1] < 0, 'первый мяч — к сопернику');
    assert.ok(sp.length >= 40); for (let i = 1; i < sp.length; i++) assert.ok(sp[i] >= sp[i - 1] && sp[i] <= sp[i - 1] * 1.05); assert.equal(sp.at(-1), 800); assert.ok(sp[9] < 460);
    const Q = world(); for (let i = 0; i < 120 * 40 && serves.length < 6; i++) { Q.setTarget(0, 45); Q.setTarget(1, 45); Q.step(); for (const e of Q.drain()) if (e[0] === 'launch') serves.push([e[1], e[2]]); }
    assert.deepEqual(serves.map(e => e[0]), [0, 0, 1, 1, 0, 0]); assert.ok(serves.every(e => e[1] === 300), 'после очка — обычная скорость');
  });
  test('Пинг-понг: на предельной скорости мяч не проскакивает и не застревает', () => {
    const r = PC.rng(3);
    for (let i = 0; i < 400; i++) {
      const W = world(), x = 20 + 320 * r(), y = 200 + 250 * r(), vx = (r() * 2 - 1) * 900; W.injectBall({ x, y, vx, vy: 800, owner: 1 });
      W.setTarget(0, PC.xAt(W.balls[0], FACE[0] - R) + (r() * 2 - 1) * 40); let n = 0; while (W.balls[0].vy > 0 && n++ < 200) { W.step(); assert.ok(W.balls.length && W.balls[0].y < FL, 'проскочил'); }
      assert.ok(n < 200); assert.ok(W.balls[0].x >= R && W.balls[0].x <= FW - R);
    }
  });
  test('Пинг-понг: партия до 11, больше-меньше до разницы в 2', () => {
    const W = world(); W.score.pts = [10, 10]; const lose = s => { W.injectBall({ x: 40, y: s ? 60 : 540, vx: 0, vy: s ? -400 : 400, owner: 1 - s }); W.setTarget(s, 300); for (let i = 0; i < 40; i++) W.step(); };
    lose(1); assert.deepEqual(W.score.pts, [11, 10]); assert.ok(!W.score.over); lose(0); lose(1); lose(1); assert.deepEqual(W.score.pts, [13, 11]); assert.ok(W.score.over && W.score.winner === 0);
  });
  test('Пинг-понг: «3D» — та же игра, высота только для показа', () => {
    const start = cut(src, 'function startQuick(', '\n}'); assert.ok(/simple: true, view3d: !!view3d/.test(start)); assert.ok(/new PC\.World/.test(cut(src, 'function begin(', '\n}')));
    const b = { x: 180, vx: 0, vy: 400, held: -1 }, z = y => PC.height({ ...b, y });
    for (const vy of [400, -400]) {                              // удар о стол на половине принимающего, над сеткой — с запасом
      const at = u => PC.height({ ...b, vy, y: vy > 0 ? FACE[1] + R + u * (FACE[0] - FACE[1] - 2 * R) : FACE[0] - R - u * (FACE[0] - FACE[1] - 2 * R) }), ly = PC.landY({ vy });
      assert.ok(vy > 0 ? ly > FL / 2 + 80 : ly < FL / 2 - 80); assert.ok(near(PC.height({ ...b, vy, y: ly }), PC.ARC.r)); assert.ok(at(0.5) > 0.18, 'над сеткой ' + at(0.5));
      for (let u = 0; u <= 1; u += 0.01) assert.ok(at(u) >= PC.ARC.r - 1e-9 && Math.abs(at(u + 0.01) - at(u)) < 0.03, 'дуга без рывков');
    }
    assert.ok(z(FACE[0] - R) > 0.05);
    const W = world(); W.injectBall({ x: 100, y: 300, vx: 280, vy: 400, owner: 1 }); const x = PC.xAt(W.balls[0], 540); while (W.balls[0].y < 540) W.step(); assert.ok(Math.abs(W.balls[0].x - x) < 4, 'подсказка показывает верно');
  });
  test('Пинг-понг: компьютер на каждом уровне выигрывает разумную долю очков', () => {
    // «игрок средней руки»: замечает мяч не сразу, ведёт палец не быстрее 700 ед/с, ошибается на треть ракетки
    const share = lv => {
      const L = PC.SIMPLE[lv]; let me = 0, ai = 0;
      for (let g = 0; g < 14; g++) {
        const W = world({ seed: g * 7 + 1, serveSpeed: L.serve, vmax: L.vmax, sides: [{ kind: 'human' }, { kind: 'ai', skill: L.skill, slip: L.slip, char: 'even' }] }), r = PC.rng(g + 100); let key = '', wait = 0, z = 0, x = 180;
        for (let n = 0; !W.score.over && n < 120 * 1500; n++) {
          const b = W.balls[0]; W.drain();
          if (b && b.held < 0 && b.vy > 0) { const k = b.id + '/' + b.hits; if (k !== key) { key = k; wait = 0.18 + 0.1 * r(); z = PC.gauss(r) * 26 + (r() * 2 - 1) * 24; } if ((wait -= DT) < 0) x += PC.clamp(PC.xAt(b, FACE[0] - R) + z * (1 + Math.max(0, b.base - 400) / 500) - x, -700 * DT, 700 * DT); }
          W.setTarget(0, x); W.step();
        }
        assert.ok(W.score.over, 'партия доигрывается'); me += W.score.pts[0]; ai += W.score.pts[1];
      }
      return ai / (me + ai);
    };
    const s = [0, 1, 2, 3].map(share), t = s.map(v => v.toFixed(2)).join(' ');
    assert.ok(s[0] > 0.12 && s[0] < 0.42, 'Новичок: ' + t); assert.ok(s[1] > 0.3 && s[1] < 0.6, 'Любитель: ' + t); assert.ok(s[3] < 0.97 && s[0] < s[1] && s[1] < s[2] && s[2] < s[3], 'уровни по порядку: ' + t);
  });
}
