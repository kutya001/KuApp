'use strict';
/* ═══════════════════════════════════════════════════════════════
 * СЛОВО — движок (без DOM, проверяется в Node):
 *  оценка попытки с повторами букв, цвета клавиатуры, сложный режим,
 *  «Слово дня» (зерно от местной даты, каждое слово — раз за цикл),
 *  текст «Поделиться», статистика и перенос данных прежней версии.
 * ═════════════════════════════════════════════════════════════ */
const WE = (function () {
  'use strict';
  const TRIES = 6;                          // попыток при любой длине слова
  const LENS = [4, 5, 6, 7];
  const ALPHABET = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
  const RANK = { miss: 1, near: 2, hit: 3 };
  const DAILY_EPOCH = '2026-10-23';         // «Слово дня» №1
  const MS_DAY = 86400000;

  // Заглавные буквы, Ё → Е (в словаре Ё записана как Е)
  const norm = s => String(s || '').toUpperCase().replace(/Ё/g, 'Е');
  const isWord = (w, L) => typeof w === 'string' && w.length === L && [...w].every(ch => ALPHABET.indexOf(ch) >= 0);

  /* Оценка попытки: сначала точные совпадения (зелёные), затем «есть в слове» (жёлтые) — слева
   * направо и не больше раз, чем такая буква осталась в загаданном слове после зелёных.
   * Пример: загадано ВАГОН, попытка КАБАН → К·, А✓, Б·, А· (единственная А уже зелёная), Н✓. */
  function score(guess, answer) {
    const n = answer.length, res = new Array(n).fill('miss'), left = Object.create(null);
    for (let i = 0; i < n; i++) {
      if (guess[i] === answer[i]) res[i] = 'hit';
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < n; i++) {
      if (res[i] === 'hit') continue;
      const ch = guess[i];
      if (left[ch] > 0) { res[i] = 'near'; left[ch]--; }
    }
    return res;
  }

  // Цвет клавиши — лучший из открытых статусов буквы (на месте > есть > нет)
  function mergeKeys(keys, guess, res) {
    for (let i = 0; i < guess.length; i++) {
      const ch = guess[i], s = res[i];
      if (!keys[ch] || RANK[s] > RANK[keys[ch]]) keys[ch] = s;
    }
    return keys;
  }

  const plural = (n, one, few, many) => {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };

  /* Сложный режим (как в оригинале): открытые подсказки обязательны —
   *  • зелёная буква должна стоять на своём месте;
   *  • жёлтые и зелёные буквы должны быть в слове — не меньше раз, чем их открыто в одной попытке
   *    (две жёлтые «А» в одной строке → в следующей попытке нужны две «А»).
   * Серые буквы повторять можно. rows — [{ g: 'СЛОВО', r: ['hit', …] }].
   * Возвращает null или текст первого нарушенного правила. */
  function hardViolation(guess, rows) {
    for (const row of rows)
      for (let i = 0; i < row.g.length; i++)
        if (row.r[i] === 'hit' && guess[i] !== row.g[i]) return (i + 1) + '-я буква должна быть «' + row.g[i] + '»';
    const need = new Map();                 // буква → сколько раз нужна (порядок — как открывались)
    for (const row of rows) {
      const cnt = new Map();
      for (let i = 0; i < row.g.length; i++)
        if (row.r[i] !== 'miss') cnt.set(row.g[i], (cnt.get(row.g[i]) || 0) + 1);
      for (const [ch, n] of cnt) need.set(ch, Math.max(need.get(ch) || 0, n));
    }
    for (const [ch, n] of need) {
      let have = 0;
      for (const c of guess) if (c === ch) have++;
      if (have < n) return n === 1 ? 'В слове должна быть буква «' + ch + '»'
        : 'В слове должно быть не меньше ' + n + ' ' + plural(n, 'буквы', 'букв', 'букв') + ' «' + ch + '»';
    }
    return null;
  }

  /* ── Даты: местный календарный день ── */
  const pad = n => String(n).padStart(2, '0');
  const dateKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  // номер дня от 1970-01-01 по календарной дате (без часовых поясов и перевода часов)
  const dayNum = key => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / MS_DAY);
  const keyOfDay = n => { const d = new Date(n * MS_DAY); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const EPOCH = dayNum(DAILY_EPOCH);
  const dailyNumber = key => dayNum(key) - EPOCH + 1;

  // 32-битный хеш строки (FNV-1a) и генератор mulberry32 — одинаковые на всех устройствах
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* «Слово дня»: для каждой длины — постоянная перестановка загадываемых слов (зерно — длина),
   * день d берёт слово № d mod N. За N дней каждое слово выпадает ровно раз, повтор — не раньше
   * чем через N дней (N — размер списка: 781…1470). Слово одинаково у всех в этот календарный день. */
  const permCache = {};
  function dailyPerm(L, n) {
    const k = L + ':' + n;
    if (!permCache[k]) {
      const p = Array.from({ length: n }, (_, i) => i), r = rng(hash('slovo-daily-v1|' + L));
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
      permCache[k] = p;
    }
    return permCache[k];
  }
  function dailyIndex(key, L, n) {
    const d = dayNum(key) - EPOCH;
    return dailyPerm(L, n)[((d % n) + n) % n];
  }

  /* ── «Поделиться»: эмодзи-сетка без букв ── */
  const EMOJI = { hit: '🟩', near: '🟨', miss: '⬛' };
  const EMOJI_HC = { hit: '🟧', near: '🟦', miss: '⬛' };      // высокая контрастность
  const lettersWord = L => L + ' ' + plural(L, 'буква', 'буквы', 'букв');
  // o: { daily, num, L, results: [[…]], win, hard, contrast }
  function shareText(o) {
    const E = o.contrast ? EMOJI_HC : EMOJI;
    const head = (o.daily ? 'Слово дня №' + o.num : 'Слово · свободная игра') + ' · ' + lettersWord(o.L) + ' · ' +
      (o.win ? o.results.length : 'X') + '/' + TRIES + (o.hard ? '*' : '');
    return head + '\n' + o.results.map(r => r.map(s => E[s] || E.miss).join('')).join('\n');
  }

  /* ── Статистика одного набора (режим + длина) ──
   * p — сыграно, w — побед, cur / best — текущая и лучшая серия, dist — победы по числу попыток,
   * last — попыток в последней партии (0 — поражение, -1 — не было), day — день последнего учтённого
   * «Слова дня», winDay — день последней победы в нём (серия «Слова дня» — подряд отгаданные дни). */
  const blankRec = () => ({ p: 0, w: 0, cur: 0, best: 0, dist: [0, 0, 0, 0, 0, 0], last: -1, day: '', winDay: '' });
  const nn = v => (Number.isFinite(v) && v > 0) ? Math.floor(v) : 0;
  function cleanRec(o) {
    const r = blankRec();
    if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
    if (Array.isArray(o.dist) && o.dist.length === TRIES) r.dist = o.dist.map(nn);
    const sum = r.dist.reduce((a, b) => a + b, 0);
    r.w = Math.max(nn(o.w), sum);                      // побед не меньше, чем в распределении
    r.p = Math.max(nn(o.p), r.w);
    r.cur = Math.min(nn(o.cur), r.w);
    r.best = Math.max(Math.min(nn(o.best), r.w), r.cur);   // лучшая серия — не больше побед
    if (Number.isInteger(o.last) && o.last >= 0 && o.last <= TRIES) r.last = o.last;
    if (typeof o.day === 'string' && DATE_RE.test(o.day)) r.day = o.day;
    if (typeof o.winDay === 'string' && DATE_RE.test(o.winDay)) r.winDay = o.winDay;
    return r;
  }
  // учесть партию; day — дата «Слова дня» (для свободной игры — пусто)
  function addResult(rec, win, tries, day) {
    rec.p++;
    if (win) {
      rec.w++; rec.dist[tries - 1]++; rec.last = tries;
      if (day) { rec.cur = rec.winDay && dayNum(day) - dayNum(rec.winDay) === 1 ? rec.cur + 1 : 1; rec.winDay = day; }
      else rec.cur++;
      rec.best = Math.max(rec.best, rec.cur);
    } else { rec.cur = 0; rec.last = 0; }
    if (day) rec.day = day;
    return rec;
  }
  // текущая серия: у «Слова дня» обнуляется, если пропущен день
  const streakOf = (rec, today) => !today ? rec.cur : (rec.winDay && dayNum(today) - dayNum(rec.winDay) <= 1 ? rec.cur : 0);
  const winRate = rec => rec.p ? Math.round(rec.w / rec.p * 100) : 0;

  /* Перенос `wordle_stats` прежней версии (5 букв, без режимов):
   * { played, wins, streak, maxStreak, dist[6], last, recent[] } → статистика «свободной игры, 5 букв»
   * и список недавних слов. Неверные поля отбрасываются. */
  function migrateV1(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const rec = cleanRec({ p: o.played, w: o.wins, cur: o.streak, best: o.maxStreak, dist: o.dist, last: o.last });
    const recent = Array.isArray(o.recent) ? o.recent.map(norm).filter(w => isWord(w, 5)) : [];
    return { rec, recent: [...new Set(recent)].slice(-200) };
  }

  // Упаковка цветов строки для истории: 0 — нет, 1 — есть, 2 — на месте
  const packRes = res => res.map(s => s === 'hit' ? 2 : s === 'near' ? 1 : 0).join('');
  const unpackRes = s => [...String(s)].map(c => c === '2' ? 'hit' : c === '1' ? 'near' : 'miss');

  const fmtTime = ms => { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + pad(s % 60); };

  return {
    TRIES, LENS, ALPHABET, RANK, DAILY_EPOCH, norm, isWord, score, mergeKeys, hardViolation, plural,
    dateKey, dayNum, keyOfDay, dailyNumber, hash, rng, dailyPerm, dailyIndex, DATE_RE,
    EMOJI, EMOJI_HC, shareText, lettersWord, blankRec, cleanRec, addResult, streakOf, winRate, migrateV1,
    packRes, unpackRes, fmtTime
  };
})();
