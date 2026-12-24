'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АРКАНОИД — 32 уровня кампании (свои узоры), миры, генератор уровней
 * бесконечного режима и проверка достижимости кирпичей.
 *
 * Строка карты — 13 клеток. Цвет: w o c g r b v m y (очки 50…120),
 * s — серебро (2…5 ударов по номеру уровня), # — золото (не бьётся),
 * x — взрывной (уносит 8 соседей, кроме золота), h — «живой»
 * (через 9 с восстанавливается, для прохождения не нужен), . — пусто.
 * enemies: [сколько сразу, раз в N с, всего за уровень].
 * ═════════════════════════════════════════════════════════════ */
const ALevels = (function () {
  'use strict';

  const WORLDS = [
    { name: 'Неон', name2: 'Старт', accent: '#00e5ff', glow: '#5b8cff' },
    { name: 'Ала-Тоо', accent: '#51f58b', glow: '#00e5ff' },
    { name: 'Сумерки', accent: '#ff4dd2', glow: '#c77dff' },
    { name: 'Буря', accent: '#ff9f43', glow: '#ff5d7d' }
  ];

  const L = [
    /* ═══ Мир 1 — Неон ═══ */
    { name: 'Первый контакт', map: [
      '....mmmmm....',
      '..mmrrrrrmm..',
      '.mrrooooorrm.',
      'mroyyyyyyyorm',
      'roy.......yor',
      'oy.........yo',
      'y...........y'] },
    { name: 'Ущелье', map: [
      'c...........c',
      'cb.........bc',
      'cbg.......gbc',
      'cbgy.....ygbc',
      'cbgyo...oygbc',
      'cbgyor.roygbc',
      'cbgyorrroygbc'] },
    { name: 'Сердце', map: [
      '..mmm...mmm..',
      '.mwwrm.mrrrm.',
      'mwwrrrmrrrrrm',
      'mwrrrrrrrrrrm',
      'mrrrrrrrrrrrm',
      '.mrrrrrrrrrm.',
      '..mrrrrrrrm..',
      '...mrrrrrm...',
      '....mrrrm....',
      '.....mrm.....',
      '......m......'] },
    { name: 'Ракета', enemies: [1, 9, 4], map: [
      'y.....s.....y',
      '.....sss.....',
      '....swwws....',
      '....wwcww....',
      '....wcccw....',
      '....wwcww....',
      '....wwwww....',
      '...rwwwwwr...',
      '..rrwwwwwrr..',
      '..rr.ooo.rr..',
      '.....oyo.....',
      'y.....y.....y'] },
    { name: 'Шахматы', map: [
      'w.w.w.w.w.w.w',
      '.b.b.b.b.b.b.',
      'g.g.g.g.g.g.g',
      '.y.y.y.y.y.y.',
      'o.o.o.o.o.o.o',
      '.r.r.r.r.r.r.',
      's.s.s.s.s.s.s'] },
    { name: 'Пришелец', enemies: [1, 8, 5], map: [
      '.....ggg.....',
      '...ggggggg...',
      '..gg#ggg#gg..',
      '.ggggggggggg.',
      '.gwgwgwgwgwg.',
      '..ggggggggg..',
      '..g.g.g.g.g..',
      '.g..g...g..g.',
      'g....g.g....g'] },
    { name: 'Пирамида', enemies: [1, 8, 5], map: [
      '......#......',
      '.....yyy.....',
      '....yyyyy....',
      '...ooooooo...',
      '..ooooooooo..',
      '.rrrrrrrrrrr.',
      'rrrrrrrrrrrrr',
      's.s.s.s.s.s.s'] },
    { name: 'Страж', boss: 'sentinel', map: [
      'ccccccccccccc',
      '.............', '.............', '.............', '.............',
      '.............', '.............', '.............', '.............',
      '..ss.....ss..'] },

    /* ═══ Мир 2 — Ала-Тоо ═══ */
    { name: 'Тундук', enemies: [1, 8, 5], map: [
      '...yyyyyyy...',
      '.yy.o...o.yy.',
      'y...o...o...y',
      'yoooso.osoooy',
      'y...o...o...y',
      'y...o.r.o...y',
      'y...o...o...y',
      'yoooso.osoooy',
      'y...o...o...y',
      '.yy.o...o.yy.',
      '...yyyyyyy...'] },
    { name: 'Ала-Тоо', enemies: [2, 8, 6], map: [
      '......w......',
      '.....www.....',
      '..w..wcw..w..',
      '.www.ccc.www.',
      '.wcwcccccwcw.',
      'cccccbbbccccc',
      'ccbbbbbbbbbcc',
      'bbbbsbbbsbbbb',
      'bbsbbbbbbbsbb'] },
    { name: 'Бомбы', map: [
      '.............',
      '.ooo.....ooo.',
      '.oxo.....oxo.',
      '.ooo.....ooo.',
      '.............',
      '....ggggg....',
      '....gxxxg....',
      '....ggggg....',
      '.............',
      '.rrr.....rrr.',
      '.rxr.....rxr.',
      '.rrr.....rrr.'] },
    { name: 'Крепость', enemies: [2, 7, 8], map: [
      's.s.......s.s',
      'sbs.......sbs',
      'bbb.y.y.y.bbb',
      'bbb#######bbb',
      'bbb.rrrrr.bbb',
      'bsb.rrrrr.bsb',
      'bbb.rrrrr.bbb',
      'bbb#ccccc#bbb',
      'bbb#ccccc#bbb',
      '...#.....#...'] },
    { name: 'Волна', enemies: [2, 7, 8], map: [
      '......s......',
      '.....ccc.....',
      'c...cc.cc...c',
      'cc.cc...cc.cc',
      '.ccc..s..ccc.',
      '..c..mmm..c..',
      'm...mm.mm...m',
      'mm.mm...mm.mm',
      '.mmm.....mmm.',
      '..m.......m..'] },
    { name: 'Соты', enemies: [2, 7, 8], map: [
      '.ooo.ooo.ooo.',
      '.oso.oso.oso.',
      '.ooo.ooo.ooo.',
      'yy.yyy.yyy.yy',
      'yy.ysy.ysy.yy',
      'yy.yyy.yyy.yy',
      '.ggg.ggg.ggg.',
      '.gsg.gsg.gsg.',
      '.ggg.ggg.ggg.'] },
    { name: 'Мишень', map: [
      '...rrr#rrr...',
      '.rr.......rr.',
      'r...wwwww...r',
      'r..w.yyy.w..r',
      '#..w.yxy.w..#',
      'r..w.yyy.w..r',
      'r...wwwww...r',
      '.rr.......rr.',
      '...rrr#rrr...'] },
    { name: 'Кристалл', boss: 'crystal', map: [
      '#ggggggggggg#',
      '.............', '.............', '.............', '.............',
      '.............', '.............', '.............', '.............',
      '.............',
      '.s.s.....s.s.'] },

    /* ═══ Мир 3 — Сумерки ═══ */
    { name: 'Ключ', enemies: [2, 7, 8], map: [
      '..vvvv.......',
      '.vv..vv......',
      'vv....vv.....',
      'v..##..vyyyyy',
      'v..##..vyyyyy',
      'vv....vv..y.y',
      '.vv..vv...y.y',
      '..vvvv....y.y'] },
    { name: 'Фантомы', enemies: [2, 6, 8], map: [
      '..www...www..',
      '.wwwww.wwwww.',
      '.wbwbw.wbwbw.',
      '.wwwww.wwwww.',
      '.wwwww.wwwww.',
      '.w.w.w.w.w.w.',
      '.............',
      'hhhhhh.hhhhhh'] },
    { name: 'Лабиринт', enemies: [2, 7, 8], map: [
      'vvvvvvvvvvvvv',
      '#####v.v#####',
      '#ooo#v.v#ooo#',
      '#ooo#v.v#ooo#',
      '#...#...#...#',
      '.............',
      'mm#mmmmmmm#mm',
      'mm#mmmmmmm#mm',
      'mm#.......#mm'] },
    { name: 'Корона', enemies: [2, 6, 10], map: [
      'w.....w.....w',
      'y.....y.....y',
      'yy...yyy...yy',
      'yyy.yyyyy.yyy',
      'yyyyyyyyyyyyy',
      'yyryyybyyyryy',
      'yyyyyyyyyyyyy',
      's.s.s.s.s.s.s'] },
    { name: 'Юрта', map: [
      '......#......',
      '....rrrrr....',
      '..rrrrrrrrr..',
      '.rrrrrrrrrrr.',
      'ooooooooooooo',
      'h.h.h.y.h.h.h',
      '.h.h.yyy.h.h.',
      'h.h.hyyyh.h.h',
      '.h.h.yyy.h.h.'] },
    { name: 'Песочные часы', enemies: [2, 6, 10], map: [
      '#############',
      'wmmmmmmmmmmmw',
      '.wmmmmmmmmmw.',
      '..wmmmmmmmw..',
      '...yyyyyyy...',
      '....yyyyy....',
      '...ooooooo...',
      '..#ooooooo#..',
      '.#ooooooooo#.',
      '#...........#'] },
    { name: 'Цепная реакция', map: [
      '.ggg.ggg.ggg.',
      '.gxg.gxg.gxg.',
      '.gxg.gxg.gxg.',
      '.ggg.ggg.ggg.',
      '.............',
      'rrrrrrrrrrrrr',
      'rrxrrrxrrrxrr',
      'rrrxrrxrrxrrr',
      'rrrrxrxrxrrrr',
      's.s.s.s.s.s.s'] },
    { name: 'Улей', boss: 'hive', map: [
      'yyyyyyyyyyyyy',
      '.............', '.............', '.............', '.............',
      '.............', '.............', '.............', '.............',
      '.............',
      '.hhh.hhh.hhh.'] },

    /* ═══ Мир 4 — Буря ═══ */
    { name: 'Спираль', enemies: [2, 6, 10], map: [
      'sooooooooooos',
      '............o',
      'yyyyyyyyyyy.o',
      'y.........y.o',
      'y.ggggggg.y.o',
      'y.g..x..g.y.o',
      'y.g.mmmmm.y.o',
      'y.g.......y.o',
      'y.ggggggggg.o',
      'y...........o',
      'soooooooooooo'] },
    { name: 'Калпак', enemies: [2, 6, 10], map: [
      '......w......',
      '.....www.....',
      '....wwwww....',
      '....wvwvw....',
      '...wwwwwww...',
      '...wvwywvw...',
      '..wwwwwwwww..',
      '..wwwwwwwww..',
      '.svvvv.vvvvs.',
      '.svvvv.vvvvs.'] },
    { name: 'Беркут', enemies: [3, 5, 12], map: [
      '......w......',
      '.....w#w.....',
      's....ooo....s',
      'rs..ooooo..sr',
      'rrs.ooooo.srr',
      'rrrrooooorrrr',
      '.rrrrooorrrr.',
      '..rrr.o.rrr..',
      '.....ooo.....',
      '....o.o.o....'] },
    { name: 'Решётка', enemies: [2, 6, 10], map: [
      '#############',
      '#bbb#bbb#bbb#',
      '#bsb#bsb#bsb#',
      '#...#...#...#',
      '.............',
      'mm#mmmmmmm#mm',
      'mm#mxmmmxm#mm',
      'mm#mmmmmmm#mm',
      '..#.......#..'] },
    { name: 'Звезда', enemies: [3, 5, 12], map: [
      '......s......',
      '.....yyy.....',
      '.....yyy.....',
      'syyyyyyyyyyys',
      '.yyyyyxyyyyy.',
      '...yyyyyyy...',
      '...yyyyyyy...',
      '..yyyy.yyyy..',
      '..yyy...yyy..',
      '.ss.......ss.'] },
    { name: 'Бастион', enemies: [2, 6, 10], map: [
      '#w#w#w#w#w#w#',
      'ssxsssxsssxss',
      'rrrrrrrrrrrrr',
      'rr#rrr#rrr#rr',
      'ooooooooooooo',
      'sssxsssssxsss',
      '.............',
      '..#.......#..'] },
    { name: 'Буря', enemies: [3, 4, 16], map: [
      'c#c#c#c#c#c#c',
      'ccccccccccccc',
      'm.mxm.m.mxm.m',
      'mmmmmmmmmmmmm',
      '.....hhh.....',
      'yysyy...yysyy',
      'yyyyy.x.yyyyy',
      'ooooo...ooooo',
      's....s.s....s'] },
    { name: 'Ядро', boss: 'core', map: ['.............'] }
  ];
  L.forEach((d, i) => { d.n = i + 1; d.world = Math.floor(i / 8); });

  /* ── Достижимость: мяч приходит снизу; через золото не пройти,
   *    остальное разбивается. Каждый обязательный кирпич должен быть
   *    достижим по клеткам без золота (сверху над картой — свободная полоса). ── */
  function reach(map) {
    const rows = map.length, C = 13, top = 3;           // три свободных ряда над картой
    const H = rows + top + 2, seen = new Uint8Array(H * C), q = [];
    const cell = (c, r) => { const rr = r - top; return rr < 0 || rr >= rows ? '.' : (map[rr][c] || '.'); };
    for (let c = 0; c < C; c++) { const i = (H - 1) * C + c; seen[i] = 1; q.push(i); }
    while (q.length) {
      const i = q.pop(), c = i % C, r = (i / C) | 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nc >= C || nr < 0 || nr >= H) continue;
        const j = nr * C + nc;
        if (seen[j] || cell(nc, nr) === '#') continue;
        seen[j] = 1; q.push(j);
      }
    }
    const bad = [];
    map.forEach((line, r) => {
      for (let c = 0; c < C; c++) {
        const ch = line[c] || '.';
        if (ch === '.' || ch === '#' || ch === 'h') continue;
        if (!seen[(r + top) * C + c]) bad.push([c, r]);
      }
    });
    return bad;
  }

  /* ── Генератор уровней бесконечного режима: симметричные узоры,
   *    сложность растёт с номером этапа; каждый 8-й этап — босс. ── */
  const BOSSES = ['sentinel', 'crystal', 'hive', 'core'];
  const ARENA = { sentinel: L[7].map, crystal: L[15].map, hive: L[23].map, core: L[31].map };
  const PALS = ['yorbm', 'cbvmw', 'gcyow', 'rmvbc', 'oyrgw', 'wcbvm', 'ygcbr', 'mrowy'];
  const NAMES = ['Узор', 'Мозаика', 'Орнамент', 'Сигнал', 'Вихрь', 'Купол', 'Каскад', 'Призма', 'Мираж', 'Эхо', 'Пульсар', 'Комета'];

  function generate(stage, seed) {
    if (stage % 8 === 0) {
      const b = BOSSES[(stage / 8 - 1) % 4];
      return { name: 'Босс: ' + ({ sentinel: 'Страж', crystal: 'Кристалл', hive: 'Улей', core: 'Ядро' })[b], boss: b, map: ARENA[b].slice(), world: (stage / 8 - 1) % 4, n: stage };
    }
    const rnd = ACoreRef().mulberry((seed >>> 0) ^ (stage * 2654435761));
    const pick = a => a[Math.floor(rnd() * a.length)];
    for (let attempt = 0; attempt < 40; attempt++) {
      const rows = Math.min(11, 5 + Math.floor(stage / 4) + Math.floor(rnd() * 3));
      const motif = Math.floor(rnd() * 7);
      const m = [];
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < 7; c++) {               // левая половина + центр, правая — зеркально
          let on;
          const dx = 6 - c, cy = (rows - 1) / 2, dy = r - cy;
          switch (motif) {
            case 0: on = rnd() < 0.62; break;                                           // россыпь
            case 1: on = (r % 3 !== 2) && rnd() < 0.9; break;                           // полосы
            case 2: on = Math.abs(dx) / 6 + Math.abs(dy) / (cy + 1) <= 1.05; break;     // ромб
            case 3: on = ((c + r) % 2 === 0) || rnd() < 0.25; break;                    // шахматы
            case 4: { const d = Math.hypot(dx / 6.5, dy / (cy + 0.6)); on = d > 0.45 && d < 1.02; break; }   // кольцо
            case 5: on = (c % 3 !== 1) && rnd() < 0.92; break;                          // колонны
            default: on = r < rows - Math.abs(dx) * 0.9 + 1; break;                     // купол
          }
          row.push(on);
        }
        m.push(row);
      }
      const pal = pick(PALS);
      const pSilver = Math.min(0.16, 0.012 * stage), pGold = stage >= 5 ? Math.min(0.07, 0.005 * stage) : 0;
      const pBoom = stage >= 3 ? 0.05 : 0, pRegen = stage >= 9 ? 0.04 : 0;
      const map = [];
      for (let r = 0; r < rows; r++) {
        const half = [];
        for (let c = 0; c < 7; c++) {
          if (!m[r][c]) { half.push('.'); continue; }
          const u = rnd();
          let ch;
          if (u < pGold && r < rows - 1) ch = '#';
          else if (u < pGold + pSilver) ch = 's';
          else if (u < pGold + pSilver + pBoom) ch = 'x';
          else if (u < pGold + pSilver + pBoom + pRegen) ch = 'h';
          else ch = pal[(r + (motif === 3 ? c : 0)) % pal.length];
          half.push(ch);
        }
        map.push(half.join('') + half.slice(0, 6).reverse().join(''));
      }
      // золото не должно запирать обязательные кирпичи
      for (let fix = 0; fix < 6; fix++) {
        const bad = reach(map);
        if (!bad.length) break;
        for (let r = 0; r < map.length; r++) map[r] = map[r].replace(/#/g, () => rnd() < 0.5 ? 's' : '#');
      }
      const req = map.join('').replace(/[.#h]/g, '').length;
      if (req < 20 || req > 95 || reach(map).length) continue;
      const enemies = stage >= 4 ? [Math.min(3, 1 + Math.floor(stage / 10)), Math.max(4, 9 - stage / 6), 6 + stage] : null;
      return { name: NAMES[(stage - 1) % NAMES.length] + ' ' + stage, map, enemies, world: Math.floor((stage - 1) / 8) % 4, n: stage };
    }
    return { name: 'Этап ' + stage, map: L[0].map.slice(), world: 0, n: stage };
  }
  let coreRef = null;
  function ACoreRef() {
    if (!coreRef) coreRef = typeof ACore !== 'undefined' ? ACore : require('./core.js');
    return coreRef;
  }

  return { LEVELS: L, WORLDS, reach, generate };
})();
