'use strict';
/* ===== ИНТЕРЕС: очки, уровни, серия, цели дня, испытание недели, достижения =====
 * Без экрана и без хранилища: работает в браузере и в Node. Опыт здесь свой, внутренний — на опыт платформы он не влияет.
 * S.gm: xp — очки по дням (сумма — всего), n — счётчики за всё время, ach — достижения {id: день}, best — рекорды {игра: [очки, день]},
 * day и week — счётчики текущего дня и недели. Серия нигде не хранится: она считается по дням занятий, поэтому её нельзя потерять при переносе. */
const Game = (() => {
  const LEVELS = [[0, 'Первый шаг'], [60, 'Попутчик'], [180, 'Слушатель'], [400, 'Собеседник'], [750, 'Рассказчик'], [1250, 'Путешественник'], [2000, 'Проводник'], [3000, 'Знаток'], [4500, 'Толмач'], [6500, 'Переводчик'], [9500, 'Мастер слова'], [14000, 'Оратор'], [20000, 'Полиглот'], [30000, 'Голос двух миров']];
  const XP = { right: 1, topic: 10, unit: 25, level: 80, goal: 10, goals: 15, week: 60, ach: 15, repeat: 5, clean: 5 }, FREEZE_EVERY = 5, FREEZE_MAX = 3;
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, nums = x => Object.fromEntries(Object.entries(obj(x)).filter(([, v]) => Number.isFinite(v) && v >= 0));
  const slot = x => ({ id: Number.isFinite(obj(x).id) ? x.id : 0, c: nums(obj(x).c), got: nums(obj(x).got) });
  const fresh = () => ({ xp: {}, n: {}, ach: {}, best: {}, day: slot(), week: slot() });
  const load = g => { g = obj(g); return { xp: nums(g.xp), n: nums(g.n), ach: nums(g.ach), best: Object.fromEntries(Object.entries(obj(g.best)).filter(([, v]) => Array.isArray(v) && Number.isFinite(v[0]))), day: slot(g.day), week: slot(g.week) }; };

  const total = S => Object.values(S.gm.xp).reduce((a, b) => a + b, 0);
  /** Уровень по очкам: номер, название, сколько до следующего и доля пути. */
  function level(xp) { let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++; const from = LEVELS[i][0], to = LEVELS[i + 1]?.[0]; return { n: i + 1, name: LEVELS[i][1], from, to: to ?? null, next: LEVELS[i + 1]?.[1] || '', left: to ? to - xp : 0, part: to ? (xp - from) / (to - from) : 1 }; }

  /* ── Серия ── */
  /** Дни подряд. Пропуск закрывает «заморозка»: одна дана сразу, ещё одна — за каждые пять дней занятий, в запасе не больше трёх. */
  function streak(S, day) {
    const l = Object.keys(S.days).map(Number).filter(d => S.days[d] > 0 && d <= day).sort((a, b) => a - b); let n = 0, best = 0, ice = 1, did = 0; const cold = []; let prev = null;
    const gap = to => { let miss = to - prev - 1; for (let d = prev + 1; miss > 0; d++, miss--) if (ice > 0 && n) { ice--; cold.push(d); } else { n = 0; break; } };
    for (const d of l) { if (prev !== null) gap(d); n++; best = Math.max(best, n); if (++did % FREEZE_EVERY === 0) ice = Math.min(FREEZE_MAX, ice + 1); prev = d; }
    if (prev !== null && prev < day) gap(day);
    return { n, best, ice, cold, today: S.days[day] > 0 };
  }

  /* ── Счётчики ── */
  const weekOf = day => Math.floor((day + 3) / 7);                       // неделя с понедельника: 1 января 1970 — четверг
  function turn(S, day) { const g = S.gm, w = weekOf(day); if (g.day.id !== day) g.day = { id: day, c: {}, got: {} }; if (g.week.id !== w) g.week = { id: w, c: {}, got: {} }; return g; }
  const give = (S, day, n) => { if (n > 0) S.gm.xp[day] = (S.gm.xp[day] || 0) + n; };
  /** Записать события: {right: 1, hear: 1…}. Очки за них — по таблице XP. */
  function hit(S, day, ev) {
    const g = turn(S, day); let xp = 0;
    for (const [k, v] of Object.entries(ev)) { if (!v) continue; g.n[k] = (g.n[k] || 0) + v; g.day.c[k] = (g.day.c[k] || 0) + v; g.week.c[k] = (g.week.c[k] || 0) + v; xp += (XP[k] || 0) * v; }
    if (Object.keys(ev).length && S.days[day] > 0 && !g.week.c['d' + day]) { g.week.c['d' + day] = 1; g.week.c.days = (g.week.c.days || 0) + 1; }
    give(S, day, xp); return xp;
  }

  /* ── Цели дня и недели: выбираются по номеру дня, одинаковы на всех устройствах ── */
  const GOALS = [['right', 25, '🎯', 'Дать 25 верных ответов'], ['rep', 10, '🔁', 'Повторить 10 слов'], ['fresh', 7, '🌱', 'Узнать 7 новых слов'], ['topic', 1, '🧭', 'Пройти тему курса'], ['hear', 5, '🎧', 'Пять заданий на слух'], ['game', 1, '⚡', 'Сыграть в быструю игру'], ['clean', 1, '✨', 'Занятие без ошибок'], ['typed', 5, '⌨️', 'Собрать или написать 5 ответов']];
  const WEEKS = [['right', 200, '🎯', '200 верных ответов'], ['days', 5, '📅', 'Заниматься пять дней'], ['fresh', 50, '🌱', '50 новых слов'], ['topic', 7, '🧭', 'Семь тем курса'], ['rep', 80, '🔁', 'Повторить 80 слов'], ['game', 7, '⚡', 'Семь быстрых игр'], ['typed', 50, '⌨️', '50 ответов собрать или написать']];
  const row = ([k, need, icon, text], c, got, id) => ({ id, icon, text, need, have: Math.min(need, c[k] || 0), done: !!got[id] });
  /** Три цели на день: первая — выбранные минуты, две другие меняются. */
  function goals(S, day, min) {
    const g = turn(S, day), a = day % GOALS.length, b = (a + 1 + Math.floor(day / GOALS.length) % (GOALS.length - 1)) % GOALS.length;
    return [{ id: 'min', icon: '⏱️', text: `Заниматься ${min} мин`, need: min, have: Math.min(min, Math.floor((S.days[day] || 0) / 60)), done: !!g.day.got.min }, row(GOALS[a], g.day.c, g.day.got, 'a'), row(GOALS[b], g.day.c, g.day.got, 'b')];
  }
  const week = (S, day) => { const g = turn(S, day); return { ...row(WEEKS[g.week.id % WEEKS.length], g.week.c, g.week.got, 'w'), left: 7 - (day + 3) % 7, xp: XP.week }; };

  /* ── Достижения: [номер, значок, название, условие, что считаем, сколько нужно] ── */
  const ACH = [
    ['start', '👣', 'Начало положено', 'Пройти первую тему', 'topics', 1], ['t10', '🧗', 'Набираю высоту', 'Пройти 10 тем', 'topics', 10], ['t50', '⛰️', 'Полсотни вершин', 'Пройти 50 тем', 'topics', 50], ['t150', '🏔️', 'Выше облаков', 'Пройти 150 тем', 'topics', 150],
    ['u1', '📗', 'Целый урок', 'Пройти урок до конца', 'units', 1], ['u10', '📚', 'Книжная полка', 'Пройти 10 уроков', 'units', 10], ['u34', '🎒', 'Основа готова', 'Пройти 34 урока', 'units', 34], ['exam', '🏅', 'Подтверждено', 'Сдать проверку уровня', 'exams', 1], ['exam3', '🎓', 'Три диплома', 'Сдать три проверки уровня', 'exams', 3],
    ['w25', '🌱', 'Первые ростки', 'Познакомиться с 25 словами', 'met', 25], ['w100', '🌿', 'Сотня знакомых', 'Познакомиться со 100 словами', 'met', 100], ['w500', '🌳', 'Роща', 'Познакомиться с 500 словами', 'met', 500], ['w1000', '🌲', 'Тысяча!', 'Познакомиться с 1000 слов', 'met', 1000], ['w3000', '🗺️', 'Большой запас', 'Познакомиться с 3000 слов', 'met', 3000],
    ['m50', '🧠', 'Не забывается', 'Удержать в памяти 50 слов', 'kept', 50], ['m300', '💎', 'Надолго', 'Удержать в памяти 300 слов', 'kept', 300], ['m1500', '🏛️', 'Хранитель', 'Удержать в памяти 1500 слов', 'kept', 1500],
    ['s3', '🔥', 'Разогрев', 'Три дня подряд', 'streak', 3], ['s7', '🕯️', 'Неделя огня', 'Семь дней подряд', 'streak', 7], ['s30', '🌋', 'Месяц без остановки', '30 дней подряд', 'streak', 30], ['s100', '☀️', 'Сто дней', '100 дней подряд', 'streak', 100],
    ['r100', '🎯', 'Меткий', '100 верных ответов', 'right', 100], ['r1000', '🏹', 'Тысяча попаданий', '1000 верных ответов', 'right', 1000], ['c5', '✨', 'Чистая работа', 'Пять занятий без ошибок', 'clean', 5], ['rep200', '🔁', 'Вторая жизнь слов', 'Повторить 200 слов', 'rep', 200],
    ['h50', '🎧', 'Тонкий слух', '50 верных ответов на слух', 'hear', 50], ['k100', '⌨️', 'Своими руками', 'Собрать или написать 100 ответов', 'typed', 100], ['d5', '💬', 'Есть о чём поговорить', 'Пройти пять разговоров', 'talks', 5], ['read5', '📖', 'Читатель', 'Прочитать пять текстов', 'reads', 5],
    ['sec1', '🧩', 'Раздел закрыт', 'Познакомиться со всеми словами раздела набора', 'parts', 1], ['sec20', '🧱', 'Кладка', 'Закрыть 20 разделов наборов', 'parts', 20], ['job', '🧑‍💼', 'Знаток дела', 'Познакомиться с 80 словами отраслей', 'job', 80], ['irr', '🌀', 'Укротитель форм', 'Знать 50 неправильных форм', 'irregular', 50], ['idi', '🦜', 'Живая речь', 'Знать 50 выражений', 'phrases', 50], ['gr5', '⏳', 'Хозяин времени', 'Пять тем грамматики на 80 %', 'grammar', 5], ['gr20', '📐', 'Стройная речь', '20 тем грамматики на 80 %', 'grammar', 20],
    ['g10', '⚡', 'Азарт', 'Сыграть 10 быстрых игр', 'game', 10], ['g20', '🚀', 'Молния', '20 верных ответов в игре на скорость', 'fast', 20], ['hour5', '⏱️', 'Пять часов', 'Заниматься пять часов', 'minutes', 300], ['hour50', '🕰️', 'Полсотни часов', 'Заниматься 50 часов', 'minutes', 3000], ['lv5', '🌟', 'Рассказчик', 'Дойти до пятого уровня', 'level', 5], ['goals', '🏁', 'День удался', 'Закрыть все цели дня', 'goals', 1], ['weeks', '🏆', 'Испытатель', 'Пройти три испытания недели', 'week', 3]
  ];
  /** Что посчитать для достижений. more — то, что знает только экран: units, topics, parts… */
  function stats(S, day, more = {}) {
    const all = [...Object.values(S.w), ...Object.values(S.x)], n = S.gm.n, st = streak(S, day);
    return { ...n, topics: Object.keys(S.done).length, exams: Object.values(S.lvl).filter(v => v >= 80).length, met: all.filter(w => w[0] > 0).length, kept: all.filter(w => w[0] >= 3).length, streak: st.best, minutes: Math.floor(Object.values(S.days).reduce((a, b) => a + b, 0) / 60), level: level(total(S)).n, fast: Math.max(0, ...Object.entries(S.gm.best).filter(([k]) => k.startsWith('speed')).map(([, v]) => v[0])), grammar: Object.values(S.tp).filter(t => t[0] >= 80).length, ...more };
  }
  const list = (S, st) => ACH.map(([id, icon, name, text, k, need]) => ({ id, icon, name, text, need, have: Math.min(need, st[k] || 0), day: S.gm.ach[id] || 0 }));

  /** После занятия: какие цели, испытание и достижения только что закрыты. Очки начисляются здесь же, один раз. */
  function settle(S, day, min, more) {
    const g = turn(S, day), out = { goals: [], week: null, ach: [], xp: 0 }, add = n => { out.xp += n; give(S, day, n); }, l = goals(S, day, min);
    for (const x of l) if (!x.done && x.have >= x.need) { g.day.got[x.id] = 1; out.goals.push(x); add(XP.goal); }
    if (!g.day.got.all && l.every(x => g.day.got[x.id])) { g.day.got.all = 1; g.n.goals = (g.n.goals || 0) + 1; add(XP.goals); out.all = true; }
    const w = week(S, day); if (!w.done && w.have >= w.need) { g.week.got.w = 1; g.n.week = (g.n.week || 0) + 1; out.week = w; add(XP.week); }
    for (let i = 0; i < 2; i++) for (const a of list(S, stats(S, day, more))) if (!a.day && a.have >= a.need) { g.ach[a.id] = day; out.ach.push(a); add(XP.ach); }      // второй круг: очки могли поднять уровень
    return out;
  }
  /** Рекорд быстрой игры. Для игр на время храним отрицательные секунды: больше — всегда лучше. Возвращает прежний рекорд или null, если новый не лучше. */
  function record(S, day, key, score) { const was = S.gm.best[key]; if (was && was[0] >= score) return null; S.gm.best[key] = [score, day]; return { was: was ? was[0] : undefined }; }
  return { LEVELS, XP, ACH, fresh, load, total, level, streak, hit, goals, week, weekOf, stats, list, settle, record };
})();
if (typeof module !== 'undefined') module.exports = Game;
