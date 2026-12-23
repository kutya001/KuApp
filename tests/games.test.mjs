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
