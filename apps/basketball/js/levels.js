'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Уровни кампании и правила режимов (данные + чистые функции — проверяются в Node).
 * Координаты: центр кольца x = 0, пол y = 0; spot — расстояние стрелка до кольца (м);
 * obs — препятствия: центр (x, y), ширина w, высота h; motion — движение по синусоиде
 * ({ kind: 'h' | 'v' | 'orbit', amp, ampY?, period, phase? }); wind — м/с (+ к кольцу, − навстречу).
 * Цели: hits — попадания, clean — только чистые, bank — только от щита, streak — серия подряд.
 * Звёзды: by 'miss' — ★★ при промахах ≤ s2, ★★★ при ≤ s3; by 'time' — по оставшимся секундам.
 * Уровни 1–16 — те же номера и названия, что в прежней версии (звёзды игроков сохраняются).
 * ═════════════════════════════════════════════════════════════ */
const BBLevels = (function () {
  'use strict';
  const FT = 4.2, THREE = 6.75, CORNER = 6.6;      // штрафная и трёхочковые (FIBA) — от центра кольца
  const wall = (x, top, w) => ({ x, y: top / 2, w: w || 0.24, h: top });          // стенка от пола до top
  const plate = (x, y, w, h) => ({ x, y, w, h: h || 0.18 });                        // горизонтальная планка

  const LEVELS = [
    { id: 1, name: 'Разминка', spot: 2.8, goal: 'hits', need: 1, balls: 3, stars: { s2: 1, s3: 0 },
      tip: 'Тяни назад и отпускай — пунктир покажет полёт.' },
    { id: 2, name: 'Пониже', spot: 4.6, hoop: { y: 2.75 }, goal: 'hits', need: 2, balls: 4, stars: { s2: 1, s3: 0 },
      tip: 'Кольцо ниже обычного, но стоишь дальше.' },
    { id: 3, name: 'Движение', spot: 3.8, hoop: { motion: { kind: 'h', amp: 0.5, period: 4.5 } }, goal: 'hits', need: 2, balls: 4, stars: { s2: 1, s3: 0 },
      tip: 'Кольцо ездит туда-сюда — лови момент.' },
    { id: 4, name: 'Ветерок', spot: FT, wind: -2.5, goal: 'hits', need: 3, balls: 5, stars: { s2: 1, s3: 0 },
      tip: 'Встречный ветер тормозит мяч — бросай сильнее.' },
    { id: 5, name: 'Барьер', spot: 4.0, obs: [wall(-1.5, 3.65)], goal: 'hits', need: 3, balls: 5, stars: { s2: 1, s3: 0 },
      tip: 'Перебрось мяч через стенку — нужна высокая дуга.' },
    { id: 6, name: 'Ветер + Движ', spot: 4.4, wind: 3, hoop: { motion: { kind: 'h', amp: 0.6, period: 4 } }, goal: 'hits', need: 3, balls: 6, stars: { s2: 2, s3: 0 },
      tip: 'Попутный ветер несёт мяч дальше, кольцо движется.' },
    { id: 7, name: 'Вверх-вниз', spot: FT, hoop: { motion: { kind: 'v', amp: 0.45, period: 3.2 } }, goal: 'hits', need: 4, balls: 6, stars: { s2: 1, s3: 0 },
      tip: 'Кольцо поднимается и опускается.' },
    { id: 8, name: 'Коридор', spot: 4.6, wind: 1.5, obs: [plate(-2.3, 3.1, 0.8, 0.18), plate(-2.3, 4.75, 0.8, 0.18)], goal: 'hits', need: 4, balls: 6, stars: { s2: 1, s3: 0 },
      tip: 'Брось в окно между планками.' },
    { id: 9, name: 'Динамика', spot: 4.4, hoop: { motion: { kind: 'h', amp: 0.45, period: 3.6 } },
      obs: [{ x: -2.2, y: 3.6, w: 0.5, h: 0.18, motion: { kind: 'h', amp: 0.8, period: 2.6 } }], goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: 'Движется всё: и кольцо, и планка.' },
    { id: 10, name: 'Сложный ветер', spot: 4.6, wind: -5, hoop: { motion: { kind: 'h', amp: 0.3, period: 5 } }, goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: 'Сильный встречный ветер и медленно едущее кольцо.' },
    { id: 11, name: 'Стена', spot: 4.4, obs: [wall(-0.95, 4.2)], goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: 'Высокая стена у самого кольца — бросай «свечой».' },
    { id: 12, name: 'Хаос', spot: 4.8, wind: 2.5, hoop: { motion: { kind: 'h', amp: 0.5, period: 3.4 } },
      obs: [{ x: -2.4, y: 3.0, w: 0.22, h: 1.2, motion: { kind: 'v', amp: 0.7, period: 2.4 } }], goal: 'hits', need: 5, balls: 8, stars: { s2: 2, s3: 0 },
      tip: 'Ветер, кольцо и «защитник» — всё в движении.' },
    { id: 13, name: 'Двойной барьер', spot: 4.8, obs: [wall(-3.2, 3.2), wall(-1.05, 3.95)], goal: 'hits', need: 5, balls: 8, stars: { s2: 2, s3: 0 },
      tip: 'Две стенки — дуга должна пройти над обеими.' },
    { id: 14, name: 'Шторм', spot: 4.4, winds: [-5, 3, -2, 5, -4, 1, -3, 4], hoop: { motion: { kind: 'v', amp: 0.35, period: 3.6 } }, goal: 'hits', need: 5, balls: 8, stars: { s2: 2, s3: 0 },
      tip: 'Ветер меняется перед каждым броском — смотри на стрелку.' },
    { id: 15, name: 'Лабиринт', spot: 5.0, obs: [plate(-3.3, 4.05, 1.6, 0.18), wall(-1.3, 2.7)], goal: 'hits', need: 5, balls: 8, stars: { s2: 2, s3: 0 },
      tip: 'Под потолком и над стенкой — найди путь.' },
    { id: 16, name: 'Рубеж', spot: 5.2, wind: -2, hoop: { motion: { kind: 'h', amp: 0.5, period: 3.2 } },
      obs: [wall(-1.4, 3.1), { x: -3.2, y: 4.3, w: 0.6, h: 0.18, motion: { kind: 'h', amp: 0.7, period: 3 } }], goal: 'hits', need: 6, balls: 9, stars: { s2: 2, s3: 0 },
      tip: 'Половина пути: всё, что было раньше, сразу.' },
    { id: 17, name: 'Только чистые', spot: FT, goal: 'clean', need: 3, balls: 7, stars: { s2: 2, s3: 1 },
      tip: 'Засчитываются только броски, не задевшие ни дужку, ни щит.' },
    { id: 18, name: 'От щита', spot: 3.4, goal: 'bank', need: 3, balls: 6, stars: { s2: 1, s3: 0 },
      tip: 'Засчитываются только броски от щита.' },
    { id: 19, name: 'Вслепую', spot: FT, hint: 'off', goal: 'hits', need: 3, balls: 6, stars: { s2: 2, s3: 1 },
      tip: 'Подсказки траектории нет — запоминай силу и угол.' },
    { id: 20, name: 'Из-за дуги', spot: THREE, goal: 'hits', need: 3, balls: 6, stars: { s2: 2, s3: 0 },
      tip: 'Трёхочковая дистанция — 6,75 м.' },
    { id: 21, name: 'Серия', spot: 4.8, goal: 'streak', need: 3, balls: 10, stars: { s2: 3, s3: 0 },
      tip: 'Забей 3 подряд. Промах — серия заново.' },
    { id: 22, name: 'Карусель', spots: [3.0, 5.4, 4.2, 6.2, 3.6, 5.0, 4.6], hint: 'short', goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: 'Каждый мяч — с новой точки. Подсказка короткая.' },
    { id: 23, name: 'Низкий потолок', spot: 5.4, obs: [plate(-3.4, 4.0, 4.6, 0.18)], goal: 'hits', need: 3, balls: 6, stars: { s2: 2, s3: 0 },
      tip: 'Потолок над тобой — бросай прямее.' },
    { id: 24, name: 'Защитник', spot: 4.4, obs: [{ x: -3.3, y: 2.6, w: 0.26, h: 1.0, motion: { kind: 'v', amp: 0.75, period: 1.7 } }], goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: '«Защитник» прыгает перед тобой — бросай, пока он внизу.' },
    { id: 25, name: 'Блиц', spot: 3.8, time: 30, balls: 0, goal: 'hits', need: 5, stars: { by: 'time', s2: 8, s3: 14 },
      tip: '5 попаданий за 30 секунд. Мячей сколько угодно — бросай, не дожидаясь.' },
    { id: 26, name: 'Порывы', spot: 4.6, winds: [-6, 4, -3, 6, -5, 2, 0, -4], hint: 'short', goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: 'Порывистый ветер до 6 м/с, подсказка короткая.' },
    { id: 27, name: 'Орбита', spot: 4.4, hoop: { motion: { kind: 'orbit', amp: 0.55, ampY: 0.35, period: 4.2 } }, goal: 'hits', need: 4, balls: 7, stars: { s2: 2, s3: 0 },
      tip: 'Кольцо ходит по кругу.' },
    { id: 28, name: 'Снайпер', spot: THREE, wind: -2, hint: 'short', goal: 'clean', need: 2, balls: 7, stars: { s2: 3, s3: 1 },
      tip: 'Только чистые с трёхочковой, встречный ветер.' },
    { id: 29, name: 'Буря', spot: 4.6, winds: [-4, 3, -2, 5, -5, 2, -3, 4], hint: 'off', hoop: { motion: { kind: 'v', amp: 0.35, period: 3.4 } },
      obs: [wall(-2.2, 2.9)], goal: 'hits', need: 4, balls: 8, stars: { s2: 2, s3: 0 },
      tip: 'Без подсказки, ветер меняется, кольцо движется.' },
    { id: 30, name: 'ФИНАЛ', spots: [FT, THREE, 5.4], wind: 2, hint: 'short', hoop: { motion: { kind: 'h', amp: 0.45, period: 3.4 } },
      obs: [{ x: -2.0, y: 4.4, w: 0.6, h: 0.18, motion: { kind: 'h', amp: 0.9, period: 2.8 } }], goal: 'hits', need: 6, balls: 10, stars: { s2: 2, s3: 0 },
      tip: 'Три точки по очереди, ветер, движение. Удачи!' }
  ];

  const GOAL_TEXT = {
    hits: n => `Забей ${n}`, clean: n => `Забей ${n} чистыми`, bank: n => `Забей ${n} от щита`, streak: n => `Забей ${n} подряд`
  };
  function goalText(L) {
    const g = (GOAL_TEXT[L.goal] || GOAL_TEXT.hits)(L.need);
    return L.time ? `${g} за ${L.time} с` : `${g} из ${L.balls}`;
  }
  function starsText(L) {
    const s = L.stars || {};
    if (s.by === 'time') return `★★ — осталось ≥ ${s.s2} с, ★★★ — ≥ ${s.s3} с`;
    const m = k => k === 0 ? 'без промахов' : `промахов ≤ ${k}`;
    return `★★ — ${m(s.s2)}, ★★★ — ${m(s.s3)}`;
  }

  // Сцена для k-го мяча уровня (точка и ветер могут меняться по кругу)
  function shotScene(L, k) {
    k = k | 0;
    const spot = L.spots ? L.spots[k % L.spots.length] : L.spot;
    const wind = L.winds ? L.winds[k % L.winds.length] : (L.wind || 0);
    return { spot, wind, hoop: L.hoop || {}, obs: L.obs || [] };
  }
  // засчитывается ли мяч в цель уровня
  function counts(L, ball) {
    if (!ball || !ball.scored) return false;
    if (L.goal === 'clean') return !!ball.clean;
    if (L.goal === 'bank') return !!ball.bank;
    return true;
  }
  function starsFor(L, misses, timeLeft) {
    const s = L.stars || {};
    if (s.by === 'time') return timeLeft >= s.s3 ? 3 : timeLeft >= s.s2 ? 2 : 1;
    return misses <= s.s3 ? 3 : misses <= s.s2 ? 2 : 1;
  }
  // главные «особенности» уровня — для подписи и значков
  function features(L) {
    const f = [];
    if (L.hoop && L.hoop.motion) f.push(L.hoop.motion.kind === 'v' ? '↕ кольцо' : L.hoop.motion.kind === 'orbit' ? '⟳ кольцо' : '↔ кольцо');
    if (L.winds) f.push('🌪 порывы');
    else if (L.wind) f.push('💨 ветер');
    if (L.obs && L.obs.length) f.push('🧱 препятствия');
    if (L.spots) f.push('📍 точки');
    if (L.hint === 'off') f.push('🙈 без подсказки');
    else if (L.hint === 'short') f.push('〰 короткая подсказка');
    if (L.time) f.push('⏱ время');
    return f;
  }
  const ICON = { hits: '🏀', clean: '✨', bank: '🪞', streak: '🔥' };

  /* ── Выживание: сцена по очкам (сложность растёт), детерминирована зерном ── */
  function survivalScene(score, rnd) {
    const d = Math.min(1, score / 25);                       // 0…1 — сложность
    const sc = { spot: +(3.0 + rnd() * (1.6 + 2.6 * d)).toFixed(2), wind: 0, hoop: {}, obs: [] };
    if (score >= 5 && rnd() < 0.35 + 0.4 * d) {
      const k = rnd();
      sc.hoop.motion = k < 0.5 ? { kind: 'h', amp: +(0.25 + 0.4 * d).toFixed(2), period: +(4.6 - 1.4 * d).toFixed(2), phase: rnd() }
        : k < 0.85 ? { kind: 'v', amp: +(0.2 + 0.3 * d).toFixed(2), period: +(4.2 - 1.2 * d).toFixed(2), phase: rnd() }
          : { kind: 'orbit', amp: +(0.3 + 0.25 * d).toFixed(2), ampY: 0.25, period: 4.2, phase: rnd() };
    }
    if (score >= 3 && rnd() < 0.3 + 0.5 * d) sc.wind = +((rnd() < 0.5 ? -1 : 1) * (1 + rnd() * (1.5 + 3 * d))).toFixed(1);
    if (score >= 10 && rnd() < 0.25 + 0.4 * d) {
      const x = -(1.2 + rnd() * Math.max(0.5, sc.spot - 2.4));
      if (rnd() < 0.5) { const top = +(2.6 + rnd() * 0.6).toFixed(2); sc.obs.push(wall(+x.toFixed(2), top)); }
      else sc.obs.push({ x: +x.toFixed(2), y: +(3.9 + rnd() * 0.5).toFixed(2), w: 0.6, h: 0.18, motion: { kind: 'h', amp: 0.5, period: 3, phase: rnd() } });
    }
    return sc;
  }

  /* ── На время (60 с): точки по кругу; из-за дуги (≥ 6,75 м) — 3 очка ── */
  const TIMED_SPOTS = [3.4, 4.2, 5.2, 6.75, 4.8, 3.8, 6.0, 7.2, 4.4, 5.6];
  function timedScene(k) {
    // движение кольца в последние 20 секунд задаёт игра (фаза — от момента старта)
    return { spot: TIMED_SPOTS[(k | 0) % TIMED_SPOTS.length], wind: 0, hoop: {}, obs: [] };
  }
  const TIMED = { time: 60, points: d => d >= THREE - 1e-6 ? 3 : 2, mult: s => s >= 6 ? 3 : s >= 3 ? 2 : 1 };

  /* ── Конкурс трёхочковых: 5 стоек по 5 мячей; последний мяч стойки — «денежный» (2 очка),
     одна стойка по выбору — вся из денежных. Время — 60 с (как в НБА). ── */
  const RACKS = [
    { name: 'Левый угол', short: 'Угол', spot: CORNER },
    { name: 'Левое крыло', short: 'Крыло', spot: THREE },
    { name: 'Верх дуги', short: 'Верх', spot: THREE },
    { name: 'Правое крыло', short: 'Крыло', spot: THREE },
    { name: 'Правый угол', short: 'Угол', spot: CORNER }
  ];
  const THREE_CFG = { time: 60, perRack: 5 };
  const isMoney = (rack, ball, moneyRack) => rack === moneyRack || ball === THREE_CFG.perRack - 1;
  const maxThree = () => { let s = 0; for (let r = 0; r < 5; r++) for (let b = 0; b < 5; b++) s += isMoney(r, b, 0) ? 2 : 1; return s; };

  const isThree = d => d >= CORNER - 1e-6;                // трёхочковая дистанция (угол 6,6 м, дуга 6,75 м)
  return { LEVELS, FT, THREE, CORNER, isThree, goalText, starsText, shotScene, counts, starsFor, features, ICON,
           survivalScene, timedScene, TIMED, TIMED_SPOTS, RACKS, THREE_CFG, isMoney, maxThree };
})();
