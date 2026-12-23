/* Логика игр без браузера: код берётся прямо из HTML-файлов. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = f => fs.readFileSync(new URL('../apps/' + f + '.html', import.meta.url), 'utf8');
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
