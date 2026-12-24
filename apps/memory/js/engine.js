'use strict';
/* ═══════════════════════════════════════════════════════════════
 * НАЙДИ ПАРУ — движок без DOM: наборы карт, колода, правила хода,
 * режимы (классика, на время, лимит ходов, вдвоём, испытание дня),
 * рекорды, достижения, проверка сохранения. Тесты: tests/test_engine.js (Node).
 * ═════════════════════════════════════════════════════════════ */
const MemEngine = (() => {
  // Поля: пар → [столбцы, строки] в «альбомной» раскладке. На узком экране поле
  // поворачивается (строки ↔ столбцы), соседи карт при этом остаются соседями.
  const SIZES = { 6: [4, 3], 8: [4, 4], 10: [5, 4], 15: [6, 5], 18: [6, 6] };
  const SIZE_LIST = [6, 8, 10, 15, 18];
  const MODES = ['classic', 'timed', 'limited', 'duo', 'daily'];
  // «Лимит ходов»: сколько ходов (пар открытых карт) можно сделать. Подобрано моделью (tests/test_engine.js):
  // идеальная память укладывается всегда (худший случай 11/14/18/27/31 хода), «обычный» игрок — примерно в 70 % партий.
  // «На время»: секунды на всё поле — около 2,7 с на ход при таком числе ходов.
  const MOVE_LIMIT = { 6: 11, 8: 16, 10: 21, 15: 36, 18: 46 };
  const TIME_LIMIT = { 6: 35, 8: 45, 10: 60, 15: 100, 18: 130 };
  const sizeName = p => SIZES[p][0] + '×' + SIZES[p][1];

  // Наборы карт: [эмодзи, название для экранного диктора]
  const SETS = {
    sport: { name: 'Спорт', icon: '🏋️', cards: [
      ['🏋️', 'штанга'], ['🧘', 'йога'], ['🚴', 'велосипедист'], ['🏊', 'пловец'], ['🤸', 'гимнаст'], ['🏃', 'бегун'],
      ['⛹️', 'баскетболист'], ['🤼', 'борцы'], ['🥊', 'боксёрская перчатка'], ['🥋', 'кимоно'], ['💪', 'бицепс'],
      ['🦵', 'нога'], ['🦶', 'стопа'], ['👊', 'кулак'], ['🙌', 'руки вверх'], ['🤲', 'ладони'], ['🦾', 'механическая рука'],
      ['🧠', 'мозг'], ['❤️', 'сердце'], ['🔥', 'огонь']] },
    animals: { name: 'Животные', icon: '🐼', cards: [
      ['🐶', 'собака'], ['🐱', 'кошка'], ['🐭', 'мышь'], ['🐹', 'хомяк'], ['🐰', 'кролик'], ['🦊', 'лиса'],
      ['🐻', 'медведь'], ['🐼', 'панда'], ['🐨', 'коала'], ['🐯', 'тигр'], ['🦁', 'лев'], ['🐮', 'корова'],
      ['🐷', 'свинья'], ['🐸', 'лягушка'], ['🐵', 'обезьяна'], ['🐔', 'курица'], ['🐧', 'пингвин'], ['🦉', 'сова'],
      ['🐴', 'лошадь'], ['🦄', 'единорог'], ['🐝', 'пчела'], ['🐢', 'черепаха'], ['🐙', 'осьминог'], ['🐬', 'дельфин']] },
    food: { name: 'Еда', icon: '🍕', cards: [
      ['🍎', 'яблоко'], ['🍐', 'груша'], ['🍊', 'апельсин'], ['🍋', 'лимон'], ['🍌', 'банан'], ['🍉', 'арбуз'],
      ['🍇', 'виноград'], ['🍓', 'клубника'], ['🍒', 'вишня'], ['🍑', 'персик'], ['🍍', 'ананас'], ['🥝', 'киви'],
      ['🥑', 'авокадо'], ['🍅', 'помидор'], ['🥕', 'морковь'], ['🌽', 'кукуруза'], ['🥦', 'брокколи'], ['🍞', 'хлеб'],
      ['🧀', 'сыр'], ['🍕', 'пицца'], ['🍔', 'бургер'], ['🍟', 'картошка фри'], ['🍩', 'пончик'], ['🍦', 'мороженое']] },
    transport: { name: 'Транспорт', icon: '🚗', cards: [
      ['🚗', 'машина'], ['🚕', 'такси'], ['🚌', 'автобус'], ['🚎', 'троллейбус'], ['🏎️', 'гоночная машина'],
      ['🚓', 'полиция'], ['🚑', 'скорая помощь'], ['🚒', 'пожарная машина'], ['🚚', 'грузовик'], ['🚜', 'трактор'],
      ['🛵', 'мопед'], ['🏍️', 'мотоцикл'], ['🚲', 'велосипед'], ['🛴', 'самокат'], ['🚂', 'паровоз'], ['🚇', 'метро'],
      ['✈️', 'самолёт'], ['🚁', 'вертолёт'], ['🚀', 'ракета'], ['⛵', 'парусник'], ['🚢', 'корабль'], ['🛸', 'летающая тарелка']] },
    flags: { name: 'Флаги', icon: '🇰🇬', cards: [
      ['🇰🇬', 'Кыргызстан'], ['🇰🇿', 'Казахстан'], ['🇺🇿', 'Узбекистан'], ['🇹🇯', 'Таджикистан'], ['🇷🇺', 'Россия'],
      ['🇹🇷', 'Турция'], ['🇨🇳', 'Китай'], ['🇯🇵', 'Япония'], ['🇰🇷', 'Южная Корея'], ['🇮🇳', 'Индия'], ['🇺🇸', 'США'],
      ['🇨🇦', 'Канада'], ['🇧🇷', 'Бразилия'], ['🇬🇧', 'Великобритания'], ['🇩🇪', 'Германия'], ['🇫🇷', 'Франция'],
      ['🇮🇹', 'Италия'], ['🇪🇸', 'Испания'], ['🇦🇪', 'ОАЭ'], ['🇲🇳', 'Монголия'], ['🇬🇪', 'Грузия'], ['🇸🇪', 'Швеция']] },
    symbols: { name: 'Символы', icon: '⭐', cards: [
      ['⭐', 'звезда'], ['🌙', 'луна'], ['☀️', 'солнце'], ['⚡', 'молния'], ['❄️', 'снежинка'], ['💧', 'капля'],
      ['🍀', 'клевер'], ['🌈', 'радуга'], ['🎵', 'нота'], ['🔔', 'колокольчик'], ['💎', 'алмаз'], ['🎯', 'мишень'],
      ['🧩', 'пазл'], ['🎲', 'кубик'], ['⚓', 'якорь'], ['🔑', 'ключ'], ['💡', 'лампочка'], ['⏰', 'будильник'],
      ['🎁', 'подарок'], ['🎈', 'воздушный шарик'], ['🔮', 'хрустальный шар'], ['🌸', 'цветок']] },
    // сложный набор: похожие смайлы
    faces: { name: 'Смайлы', icon: '😵', hard: true, cards: [
      ['😀', 'широкая улыбка'], ['😃', 'улыбка с большими глазами'], ['😄', 'улыбка со смеющимися глазами'],
      ['😁', 'сияющая улыбка'], ['😆', 'смех зажмурившись'], ['😅', 'улыбка с капелькой пота'], ['😂', 'слёзы радости'],
      ['🤣', 'катается от смеха'], ['🙂', 'лёгкая улыбка'], ['😊', 'улыбка с румянцем'], ['😇', 'улыбка с нимбом'],
      ['🙃', 'улыбка вверх ногами'], ['😉', 'подмигивает'], ['😌', 'облегчение'], ['😍', 'влюблённые глаза'],
      ['😘', 'воздушный поцелуй'], ['😗', 'целует'], ['😋', 'вкусно'], ['😛', 'показывает язык'],
      ['😜', 'подмигивает с языком'], ['😝', 'язык и зажмуренные глаза'], ['🤪', 'безумная рожица'], ['😎', 'в тёмных очках'],
      ['🤓', 'в очках-ботаник']] }
  };
  const SET_IDS = ['sport', 'animals', 'food', 'transport', 'flags', 'symbols', 'faces'];
  // испытание дня — только наборы, которые одинаково выглядят на любом устройстве
  const DAILY_SETS = ['sport', 'animals', 'food', 'transport', 'symbols'];
  const DAILY_PAIRS = [18, 8, 10, 15, 8, 10, 15];          // по дню недели: вс 6×6, пн 4×4, вт 5×4, ср 6×5, чт 4×4, пт 5×4, сб 6×5

  /* ── Случайность: FNV-1a + mulberry32 (одинаково на всех устройствах) ── */
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, rnd) {                       // Фишер — Йетс (sort(random) даёт перекос)
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // Колода: n разных символов набора, каждый ровно дважды, в случайном порядке
  function makeDeck(pairs, symbols, rnd) {
    if (!SIZES[pairs] || !(symbols >= pairs)) throw new Error('makeDeck: ' + pairs + '/' + symbols);
    const pool = shuffle(Array.from({ length: symbols }, (_, k) => k), rnd).slice(0, pairs);
    return shuffle(pool.concat(pool), rnd);
  }

  // Испытание дня: поле по дню недели, набор и раскладка — от зерна даты 'ГГГГ-ММ-ДД'
  const DATE_RE = /^\d{4}-\d\d-\d\d$/;
  function dailyConfig(key) {
    if (!DATE_RE.test(key)) throw new Error('dailyConfig: ' + key);
    const dow = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10))).getUTCDay();
    const rnd = rng(hashStr('kuapp-memory-daily-' + key));
    const pairs = DAILY_PAIRS[dow];
    const set = DAILY_SETS[Math.floor(rnd() * DAILY_SETS.length)];
    return { key, pairs, set, deck: makeDeck(pairs, SETS[set].cards.length, rnd) };
  }

  /* ── Партия ── */
  function partnerMap(deck) {
    const first = new Map(), pair = new Array(deck.length);
    deck.forEach((s, i) => { if (first.has(s)) { const j = first.get(s); pair[i] = j; pair[j] = i; } else first.set(s, i); });
    return pair;
  }

  // o: { mode, pairs, set, deck? | rnd?, daily?, practice?, starter? }
  function newGame(o) {
    const pairs = o.pairs, mode = o.mode;
    if (!SIZES[pairs] || MODES.indexOf(mode) < 0 || !SETS[o.set]) throw new Error('newGame: bad options');
    const deck = o.deck ? o.deck.slice() : makeDeck(pairs, SETS[o.set].cards.length, o.rnd || Math.random);
    const n2 = pairs * 2, starter = mode === 'duo' ? (o.starter | 0) & 1 : 0;
    return {
      mode, pairs, set: o.set, daily: o.daily || '', practice: !!o.practice,
      deck, pair: partnerMap(deck),
      matched: new Array(n2).fill(0),        // 0 — не найдена; 1 / 2 — пару нашёл игрок 1 / 2 (в одиночной всегда 1)
      seen: new Array(n2).fill(0),           // сколько раз карту открывали
      first: -1,                             // открытая первая карта хода
      show: null,                            // [a, b] — показываемая несовпавшая пара (до закрытия)
      moves: 0, flips: 0, found: 0, combo: 0, bestCombo: 0, slips: 0,
      player: starter, starter, pairsBy: [0, 0], movesBy: [0, 0],
      moveLimit: mode === 'limited' ? MOVE_LIMIT[pairs] : 0,
      timeLimit: mode === 'timed' ? TIME_LIMIT[pairs] * 1000 : 0,
      elapsed: 0, over: false, result: ''
    };
  }

  const IGNORE = Object.freeze({ type: 'ignore' });
  const duoResult = g => g.pairsBy[0] > g.pairsBy[1] ? 'p1' : g.pairsBy[1] > g.pairsBy[0] ? 'p2' : 'draw';
  function end(g, result) { g.over = true; g.result = result; }

  /* Тап по карте i. Правила:
   *  • открытая, найденная или несуществующая карта — ничего (двойной тап не считается);
   *  • пока показывается несовпавшая пара, тап по другой закрытой карте сразу закрывает пару
   *    и открывает эту карту (closed в событии); тап по самой паре — ничего;
   *  • вторая карта — это ход: совпали → пара остаётся открытой (во «Вдвоём» — ещё ход того же игрока),
   *    нет → пара показывается, ход переходит к другому игроку;
   *  • «промах по памяти» — вторая карта не та, хотя пара первой уже открывалась раньше. */
  function flip(g, i) {
    if (g.over || !Number.isInteger(i) || i < 0 || i >= g.deck.length || g.matched[i]) return IGNORE;
    let closed = null;
    if (g.show) {
      if (i === g.show[0] || i === g.show[1]) return IGNORE;
      closed = g.show; g.show = null;
    }
    if (i === g.first) return IGNORE;
    g.flips++;
    if (g.first < 0) { g.first = i; g.seen[i]++; return { type: 'first', i, closed }; }

    const a = g.first, knew = g.seen[g.pair[a]] > 0;
    g.first = -1; g.seen[i]++;
    g.moves++; g.movesBy[g.player]++;
    if (g.deck[a] === g.deck[i]) {
      g.matched[a] = g.matched[i] = g.player + 1;
      g.found++; g.pairsBy[g.player]++;
      g.combo++; if (g.combo > g.bestCombo) g.bestCombo = g.combo;
      const ev = { type: 'match', a, b: i, closed, player: g.player, combo: g.combo };
      if (g.found === g.pairs) end(g, g.mode === 'duo' ? duoResult(g) : 'win');
      else if (g.moveLimit && g.moves >= g.moveLimit) end(g, 'lose');
      ev.over = g.over; ev.result = g.result;
      return ev;
    }
    if (knew) g.slips++;
    g.combo = 0; g.show = [a, i];
    const ev = { type: 'miss', a, b: i, closed, player: g.player, slip: knew };
    if (g.mode === 'duo') g.player = 1 - g.player;
    ev.next = g.player;
    if (g.moveLimit && g.moves >= g.moveLimit) end(g, 'lose');
    ev.over = g.over; ev.result = g.result;
    return ev;
  }

  // Закрыть показанную несовпавшую пару (по таймеру). Возвращает [a, b] или null.
  function hide(g) { if (!g.show) return null; const s = g.show; g.show = null; return s; }

  // «На время»: время вышло
  function timeUp(g) { if (g.over) return false; end(g, 'lose'); return true; }

  const timeLeft = g => g.timeLimit ? Math.max(0, g.timeLimit - g.elapsed) : 0;
  const movesLeft = g => g.moveLimit ? Math.max(0, g.moveLimit - g.moves) : 0;

  /* ── Сохранение незаконченной партии ── */
  function serialize(g) {
    return {
      v: 1, mode: g.mode, pairs: g.pairs, set: g.set, daily: g.daily, practice: g.practice,
      deck: g.deck.slice(), matched: g.matched.slice(), seen: g.seen.slice(), first: g.first,
      moves: g.moves, combo: g.combo, bestCombo: g.bestCombo, slips: g.slips,
      player: g.player, starter: g.starter, movesBy: g.movesBy.slice(), elapsed: Math.max(0, Math.round(g.elapsed))
    };
  }
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  // Проверка сохранения: любое несоответствие → null (партию не продолжаем, игра не ломается)
  function restore(o) {
    try {
      if (!o || typeof o !== 'object' || o.v !== 1) return null;
      const pairs = o.pairs;
      if (!SIZES[pairs] || MODES.indexOf(o.mode) < 0 || typeof o.set !== 'string' || !Object.prototype.hasOwnProperty.call(SETS, o.set)) return null;
      const n2 = pairs * 2, symbols = SETS[o.set].cards.length;
      if (!Array.isArray(o.deck) || o.deck.length !== n2 || !o.deck.every(s => isInt(s, 0, symbols - 1))) return null;
      const cnt = {};
      for (const s of o.deck) cnt[s] = (cnt[s] || 0) + 1;
      if (Object.keys(cnt).length !== pairs || Object.values(cnt).some(c => c !== 2)) return null;
      const daily = typeof o.daily === 'string' ? o.daily : '';
      if (o.mode === 'daily') {
        if (!DATE_RE.test(daily)) return null;
        const cfg = dailyConfig(daily);
        if (cfg.pairs !== pairs || cfg.set !== o.set || cfg.deck.join() !== o.deck.join()) return null;
      }
      const g = newGame({ mode: o.mode, pairs, set: o.set, deck: o.deck, daily: o.mode === 'daily' ? daily : '',
        practice: o.mode === 'daily' && o.practice === true, starter: isInt(o.starter, 0, 1) ? o.starter : 0 });
      const maxOwner = o.mode === 'duo' ? 2 : 1;
      if (!Array.isArray(o.matched) || o.matched.length !== n2 || !o.matched.every(m => isInt(m, 0, maxOwner))) return null;
      if (!Array.isArray(o.seen) || o.seen.length !== n2 || !o.seen.every(s => isInt(s, 0, 1e6))) return null;
      for (let i = 0; i < n2; i++) {
        if (o.matched[i] !== o.matched[g.pair[i]]) return null;           // пара найдена целиком или не найдена
        if (o.matched[i] && o.seen[i] < 1) return null;
      }
      g.matched = o.matched.slice(); g.seen = o.seen.slice();
      g.found = g.matched.filter(m => m).length / 2;
      g.pairsBy = [g.matched.filter(m => m === 1).length / 2, g.matched.filter(m => m === 2).length / 2];
      if (g.found >= pairs) return null;                                   // законченная партия — не продолжается
      if (!isInt(o.first, -1, n2 - 1) || (o.first >= 0 && (g.matched[o.first] || o.seen[o.first] < 1))) return null;
      g.first = o.first;
      if (!isInt(o.moves, g.found, 100000)) return null;
      g.moves = o.moves; g.flips = g.moves * 2 + (g.first >= 0 ? 1 : 0);
      if (o.mode === 'duo') {
        if (!Array.isArray(o.movesBy) || o.movesBy.length !== 2 || !o.movesBy.every(m => isInt(m, 0, 100000))) return null;
        if (o.movesBy[0] + o.movesBy[1] !== g.moves || o.movesBy[0] < g.pairsBy[0] || o.movesBy[1] < g.pairsBy[1]) return null;
        g.movesBy = o.movesBy.slice();
        if (!isInt(o.player, 0, 1)) return null;
        g.player = o.player;
      } else g.movesBy = [g.moves, 0];
      if (!isInt(o.combo, 0, g.found) || !isInt(o.bestCombo, o.combo, g.found) || !isInt(o.slips, 0, g.moves)) return null;
      g.combo = o.combo; g.bestCombo = o.bestCombo; g.slips = o.slips;
      if (!(Number.isFinite(o.elapsed) && o.elapsed >= 0 && o.elapsed < 864e5)) return null;
      g.elapsed = Math.round(o.elapsed);
      if (g.moveLimit && g.moves >= g.moveLimit) return null;
      if (g.timeLimit && g.elapsed >= g.timeLimit) return null;
      return g;
    } catch (e) { return null; }
  }

  /* ── Рекорды по полю (формат прежней версии, ключ memory_best):
   *    { "6": { tries — меньше всего ходов, time — лучшее время, мс, wins — побед }, … } ── */
  function cleanBest(o) {
    const out = {};
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    for (const p of SIZE_LIST) {
      const r = o[p];
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const rec = { wins: Number.isFinite(r.wins) && r.wins >= 0 ? Math.min(1e6, Math.floor(r.wins)) : 0 };
      if (Number.isFinite(r.tries) && r.tries >= p && r.tries < 1e5) rec.tries = Math.round(r.tries);   // ходов не меньше, чем пар
      if (Number.isFinite(r.time) && r.time > 0 && r.time < 864e5) rec.time = Math.round(r.time);
      if (rec.tries || rec.time || rec.wins) out[p] = rec;
    }
    return out;
  }
  // Победа на поле: ходы и время — отдельные рекорды (могут прийти из разных партий)
  function addRecord(best, pairs, moves, ms) {
    const r = best[pairs] || (best[pairs] = { wins: 0 });
    const newMoves = !(r.tries > 0) || moves < r.tries, newTime = !(r.time > 0) || ms < r.time;
    if (newMoves) r.tries = moves;
    if (newTime) r.time = Math.round(ms);
    r.wins = (r.wins | 0) + 1;
    return { newMoves, newTime, rec: r };
  }

  /* ── Достижения: test(c) — по итогам партии (c — см. achContext в интерфейсе) ── */
  const ACH = [
    { id: 'first_win', icon: '🌱', title: 'Первая победа', desc: 'Найдите все пары в одиночной игре', test: c => c.win || c.wins >= 1 },
    { id: 'big', icon: '🏁', title: 'Большая игра', desc: 'Пройдите поле 6×6', test: c => c.win && c.pairs === 18 },
    { id: 'all_sizes', icon: '📐', title: 'Все размеры', desc: 'Пройдите все пять полей: 4×3, 4×4, 5×4, 6×5 и 6×6', test: c => c.sizesWon >= 5 },
    { id: 'photo', icon: '📸', title: 'Фотографическая память', desc: 'Пройдите поле 5×4 или больше без единого промаха по памяти', test: c => c.win && c.pairs >= 10 && c.slips === 0 },
    { id: 'combo5', icon: '🔥', title: 'Без осечек', desc: 'Найдите 5 пар подряд без промахов', test: c => c.bestCombo >= 5 },
    { id: 'fast', icon: '⚡', title: 'Молния', desc: 'Пройдите поле 4×4 быстрее 25 секунд', test: c => c.win && c.pairs === 8 && c.ms < 25000 },
    { id: 'timed', icon: '⏱️', title: 'Наперегонки', desc: 'Победите в режиме «На время»', test: c => c.win && c.mode === 'timed' },
    { id: 'clutch', icon: '⏳', title: 'На последней секунде', desc: 'Победите «На время», когда осталось меньше 5 секунд', test: c => c.win && c.mode === 'timed' && c.timeLeft < 5000 },
    { id: 'limited', icon: '🧮', title: 'Экономный', desc: 'Победите в режиме «Лимит ходов» на поле 6×5 или 6×6', test: c => c.win && c.mode === 'limited' && c.pairs >= 15 },
    { id: 'duo', icon: '👥', title: 'Дружеская партия', desc: 'Доиграйте партию вдвоём', test: c => c.mode === 'duo' && !!c.duo },
    { id: 'draw', icon: '🤝', title: 'Боевая ничья', desc: 'Закончите партию вдвоём вничью', test: c => c.mode === 'duo' && c.duo === 'draw' },
    { id: 'daily', icon: '📅', title: 'Испытание дня', desc: 'Пройдите испытание дня', test: c => c.win && c.mode === 'daily' },
    { id: 'streak7', icon: '📆', title: 'Неделя памяти', desc: 'Проходите испытание дня 7 дней подряд', test: c => c.streak >= 7 },
    { id: 'sets5', icon: '🗂️', title: 'Коллекционер', desc: 'Победите с пятью разными наборами карт', test: c => c.setsWon >= 5 },
    { id: 'wins50', icon: '🏆', title: 'Ветеран', desc: 'Одержите 50 побед', test: c => c.wins >= 50 }
  ];
  const achievements = c => ACH.filter(a => { try { return !!a.test(c); } catch (e) { return false; } }).map(a => a.id);

  return {
    SIZES, SIZE_LIST, MODES, TIME_LIMIT, MOVE_LIMIT, SETS, SET_IDS, DAILY_SETS, ACH, DATE_RE,
    sizeName, hashStr, rng, shuffle, makeDeck, dailyConfig, newGame, flip, hide, timeUp, timeLeft, movesLeft,
    serialize, restore, cleanBest, addRecord, achievements
  };
})();
