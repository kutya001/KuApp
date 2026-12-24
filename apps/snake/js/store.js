'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ЗМЕЙКА — данные игрока: проверка/перенос хранилища, очки в рейтинг
 * (только прирост — без «фарма»), статистика по режимам, достижения, история.
 * Только чистые функции — localStorage читает и пишет ui.js.
 * Ключи: snake_completed (уровень → звёзды; старые сохранения — true),
 *        snake_best (уровень → лучший счёт; endless/classic/timed — рекорды; vs_<сложность> — лучшая победа),
 *        snake_settings, snake_stats, snake_ach, snake_history,
 *        snake_awarded — сколько уже начислено в рейтинг (его не трогает «Сбросить прогресс»,
 *        поэтому сбросом нельзя набрать те же очки повторно).
 * ═════════════════════════════════════════════════════════════ */
const SD = (function () {
  'use strict';
  const MODES = ['campaign', 'classic', 'endless', 'timed', 'vs'];
  const DIFFS = ['easy', 'normal', 'hard'];
  const SIZES = ['S', 'M', 'L'];
  const num = v => (typeof v === 'number' && isFinite(v) && v > 0) ? Math.floor(v) : 0;
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};

  // прогресс кампании: { id: 1…3 }; старое значение true — «пройден» (1 звезда)
  function normCompleted(raw, nLevels) {
    const o = obj(raw), out = {};
    for (const k of Object.keys(o)) {
      const id = Number(k), v = o[k];
      if (!Number.isInteger(id) || id < 1 || id > nLevels) continue;
      if (v === true) out[id] = 1;
      else if (typeof v === 'number' && isFinite(v) && v >= 1) out[id] = Math.min(3, Math.floor(v));
    }
    return out;
  }
  // рекорды: только положительные целые числа
  function normBest(raw) {
    const o = obj(raw), out = {};
    for (const k of Object.keys(o)) { const v = num(o[k]); if (v > 0 && k.length < 24) out[k] = v; }
    return out;
  }

  const DEF_SETTINGS = { sound: true, vib: true, pad: false, size: 'M', grid: true, smooth: true,
    cSpeed: 5, cMaze: 'none', vsDiff: 'normal', vsTarget: 20, look: 'auto' };   // look — поле в оригинальной графике
  function normSettings(raw, mazeIds, targets) {
    const o = obj(raw), s = Object.assign({}, DEF_SETTINGS);
    for (const k of ['sound', 'vib', 'pad', 'grid', 'smooth']) if (typeof o[k] === 'boolean') s[k] = o[k];
    if (SIZES.includes(o.size)) s.size = o.size;
    if (Number.isInteger(o.cSpeed) && o.cSpeed >= 1 && o.cSpeed <= 9) s.cSpeed = o.cSpeed;
    if ((mazeIds || []).includes(o.cMaze)) s.cMaze = o.cMaze;
    if (['auto', 'lawn', 'lcd'].includes(o.look)) s.look = o.look;
    if (DIFFS.includes(o.vsDiff)) s.vsDiff = o.vsDiff;
    if ((targets || []).includes(o.vsTarget)) s.vsTarget = o.vsTarget;
    return s;
  }

  /* ── Статистика: g игр, best лучший счёт, len длиннейшая змейка, eat съедено, t секунд в игре ── */
  function emptyStats() {
    const m = {};
    for (const k of MODES) m[k] = { g: 0, best: 0, len: 0, eat: 0, t: 0 };
    m.classic.bugs = 0;
    m.timed.combo = 0; m.timed.crash = 0;
    m.vs.w = { easy: 0, normal: 0, hard: 0 }; m.vs.l = { easy: 0, normal: 0, hard: 0 }; m.vs.d = { easy: 0, normal: 0, hard: 0 };
    return { v: 1, m, passes: 0 };
  }
  function normStats(raw) {
    const s = emptyStats(), o = obj(raw), m = obj(o.m);
    for (const k of MODES) {
      const src = obj(m[k]), dst = s.m[k];
      for (const f of Object.keys(dst)) {
        if (typeof dst[f] === 'number') dst[f] = num(src[f]);
        else { const so = obj(src[f]); for (const d of DIFFS) dst[f][d] = num(so[d]); }
      }
    }
    s.passes = num(o.passes);
    return s;
  }
  // итог партии в статистику: r = { mode, score, len, eaten, time, bugs, combo, crashes, diff, result, passes }
  function addGame(stats, r) {
    const m = stats.m[r.mode];
    if (!m) return stats;
    m.g++;
    m.eat += num(r.eaten); m.len = Math.max(m.len, num(r.len)); m.t += Math.round(num(r.time) / 1000);
    m.best = Math.max(m.best, num(r.score));
    if (r.mode === 'classic') m.bugs += num(r.bugs);
    if (r.mode === 'timed') { m.combo = Math.max(m.combo, num(r.combo)); m.crash += num(r.crashes); }
    if (r.mode === 'vs' && DIFFS.includes(r.diff)) {
      const key = r.result === 'win' ? 'w' : r.result === 'lose' ? 'l' : r.result === 'draw' ? 'd' : null;
      if (key) m[key][r.diff]++;
    }
    stats.passes += num(r.passes);
    return stats;
  }
  const totalGames = stats => MODES.reduce((a, k) => a + stats.m[k].g, 0);
  const longest = stats => Math.max(...MODES.map(k => stats.m[k].len));

  /* ── Очки в общий рейтинг платформы — только прирост, «нафармить» повтором нельзя ──
   * paid — сколько уже начислено раньше (журнал snake_awarded): база = max(рекорд, начисленное). */
  const lvlPts = (score, stars) => score + 10 * stars;          // уровень: счёт + 10 за звезду
  function awardCampaign(prevScore, prevStars, score, stars, paid) {
    const before = Math.max(num(paid), prevStars > 0 ? lvlPts(num(prevScore), prevStars) : 0);
    const after = lvlPts(Math.max(num(prevScore), num(score)), Math.max(prevStars | 0, stars | 0));
    return Math.max(0, after - before);
  }
  const awardRecord = (prevBest, score, paid) => Math.max(0, num(score) - Math.max(num(prevBest), num(paid)));   // прирост к рекорду режима
  const VS_MULT = { easy: 1, normal: 2, hard: 3 };
  // против ИИ: только за победу — очки × сложность, и только прирост к лучшей победе на этой сложности
  function vsValue(score, diff) { return num(score) * (VS_MULT[diff] || 1); }
  function awardVs(prevBest, score, diff, result, paid) { return result === 'win' ? Math.max(0, vsValue(score, diff) - Math.max(num(prevBest), num(paid))) : 0; }
  // журнал начисленного: { lv: { id: очки уровня }, classic, endless, timed, vs_easy, vs_normal, vs_hard }
  function normAwarded(raw) {
    const o = obj(raw), out = { lv: {} }, lv = obj(o.lv);
    for (const k of Object.keys(lv)) { const id = Number(k), v = num(lv[k]); if (Number.isInteger(id) && id >= 1 && id <= 99 && v) out.lv[id] = v; }
    for (const k of ['classic', 'endless', 'timed', 'vs_easy', 'vs_normal', 'vs_hard']) { const v = num(o[k]); if (v) out[k] = v; }
    return out;
  }
  const xpFor = award => Math.max(1, Math.round(award / 10));

  /* ── Достижения: test(c) — c собирает текущую партию и общий прогресс ── */
  const ACH = [
    { id: 'first', icon: '🍎', name: 'Первый укус', desc: 'Съешьте первую еду', test: c => c.eaten >= 1 },
    { id: 'len30', icon: '🐍', name: 'Удав', desc: 'Вырастите змейку до длины 30', test: c => c.len >= 30 },
    { id: 'len60', icon: '🐉', name: 'Анаконда', desc: 'Вырастите змейку до длины 60', test: c => c.len >= 60 },
    { id: 'camp1', icon: '🎓', name: 'Первые шаги', desc: 'Пройдите первый уровень кампании', test: c => c.done >= 1 },
    { id: 'camp12', icon: '🗺️', name: 'Полпути', desc: 'Пройдите 12 уровней кампании', test: c => c.done >= 12 },
    { id: 'camp24', icon: '👑', name: 'Повелитель лабиринтов', desc: 'Пройдите все 24 уровня кампании', test: c => c.done >= 24 },
    { id: 'stars50', icon: '⭐', name: 'Звездочёт', desc: 'Соберите 50 звёзд в кампании', test: c => c.stars >= 50 },
    { id: 'nokia', icon: '📟', name: 'Тот самый Nokia', desc: 'Наберите 500 очков в «Классике»', test: c => c.mode === 'classic' && c.score >= 500 },
    { id: 'speed9', icon: '⚡', name: 'Девятка', desc: 'Наберите 100 очков в «Классике» на скорости 9', test: c => c.mode === 'classic' && c.speed === 9 && c.score >= 100 },
    { id: 'bugs10', icon: '🐞', name: 'Ловец жучков', desc: 'Съешьте 10 жучков в «Классике»', test: c => c.bugs >= 10 },
    { id: 'endless50', icon: '♾️', name: 'Марафонец', desc: 'Наберите 50 очков в «Бесконечном»', test: c => c.mode === 'endless' && c.score >= 50 },
    { id: 'blitz', icon: '⏱️', name: 'Блиц', desc: 'Наберите 150 очков в режиме «На время»', test: c => c.mode === 'timed' && c.score >= 150 },
    { id: 'combo5', icon: '🔥', name: 'Комбо ×5', desc: 'Разгоните множитель до ×5 в режиме «На время»', test: c => c.combo >= 5 },
    { id: 'ai', icon: '🤖', name: 'Человек против машины', desc: 'Победите ИИ', test: c => c.vsWins >= 1 },
    { id: 'aihard', icon: '🧠', name: 'Гроссмейстер', desc: 'Победите ИИ на сложности «Сложно»', test: c => c.vsHard >= 1 },
    { id: 'ghost', icon: '👻', name: 'Сквозь себя', desc: 'В облике призрака пройдите сквозь своё тело', test: c => c.passes >= 1 }
  ];
  function normAch(raw) {
    const o = obj(raw), out = {};
    for (const a of ACH) if (num(o[a.id])) out[a.id] = num(o[a.id]);
    return out;
  }
  // новые достижения (ещё не полученные), которые выполнены в контексте c
  function newAch(got, c) { return ACH.filter(a => !got[a.id] && a.test(c)); }

  /* ── История партий (последние 40) ── */
  const HIST_MAX = 40;
  function normHistory(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(h => h && typeof h === 'object' && MODES.includes(h.m) && num(h.t)).slice(0, HIST_MAX).map(h => ({
      t: num(h.t), m: h.m, d: typeof h.d === 'string' ? h.d.slice(0, 60) : '', s: num(h.s), l: num(h.l), dur: num(h.dur),
      r: ['win', 'lose', 'draw', 'time', 'quit', 'done'].includes(h.r) ? h.r : 'done'
    }));
  }
  function addHistory(list, h) { list.unshift(h); if (list.length > HIST_MAX) list.length = HIST_MAX; return list; }

  return { MODES, DIFFS, DEF_SETTINGS, VS_MULT, ACH, HIST_MAX, num,
    normCompleted, normBest, normSettings, emptyStats, normStats, addGame, totalGames, longest,
    lvlPts, awardCampaign, awardRecord, vsValue, awardVs, normAwarded, xpFor, normAch, newAch, normHistory, addHistory };
})();
