'use strict';
/* ═══ Достижения ═══ */
const ACHIEVEMENTS = [
  { id: 'first_win', icon: '🏆', title: 'Первый сапёр', desc: 'Выиграйте первую игру' },
  { id: 'master_easy', icon: '🌱', title: 'Мастер Новичка', desc: 'Пройдите уровень Новичок' },
  { id: 'master_medium', icon: '🌿', title: 'Опытный минёр', desc: 'Пройдите уровень Любитель' },
  { id: 'master_hard', icon: '🔥', title: 'Виртуоз Профи', desc: 'Пройдите уровень Профи' },
  { id: 'sprint_master', icon: '⚡', title: 'Молния', desc: 'Пройдите Забег — три поля подряд' },
  { id: 'fast_click', icon: '⏱️', title: 'Спринтер', desc: 'Пройдите Новичка быстрее 30 секунд' },
  { id: 'hard_200', icon: '🏎️', title: 'Профи-гонщик', desc: 'Пройдите Профи быстрее 200 секунд' },
  { id: 'ng_win', icon: '🧠', title: 'Чистая логика', desc: 'Пройдите поле без угадывания (Любитель или Профи) без подсказок' },
  { id: 'nf_win', icon: '🚫', title: 'Без флагов', desc: 'Пройдите Любителя или Профи, не поставив ни одного флага' },
  { id: 'eff_100', icon: '🎯', title: 'Ни одного лишнего', desc: 'Эффективность 100 % и выше на Любителе или Профи' },
  { id: 'rate_2', icon: '💨', title: 'Скорострел', desc: '3BV/с не меньше 2 на Любителе или Профи' },
  { id: 'daily_7', icon: '📅', title: 'Неделя подряд', desc: 'Решите Сапёра дня 7 дней подряд' },
  { id: 'custom_dense', icon: '🛠️', title: 'Минное поле', desc: 'Пройдите своё поле: не меньше 50 мин и плотность от 20 %' },
  { id: 'chord_pro', icon: '🎹', title: 'Маэстро аккордов', desc: 'Откройте соседей числа 10 раз за одну игру' },
  { id: 'flag_master', icon: '🚩', title: 'Флагоносец', desc: 'Держите на поле 50 флагов одновременно' },
  { id: 'games10', icon: '🎮', title: 'Втянулся', desc: 'Сыграйте 10 игр' },
  { id: 'games50', icon: '🎖️', title: 'Ветеран', desc: 'Сыграйте 50 игр' },
  { id: 'mines100', icon: '💣', title: 'Разминировщик', desc: 'Обезвредьте 100 мин' }
];
const achQueue = []; let achTimer = 0;
function nextAchToast() { const m = achQueue.shift(); if (!m) { achTimer = 0; return; } toast(m, 'gold', 2600); achTimer = setTimeout(nextAchToast, 2800); }
function award(id) {
  if (unlocked[id]) return;
  unlocked[id] = Date.now(); store.set(KEYS.ach, unlocked);
  const a = ACHIEVEMENTS.find(x => x.id === id);
  if (a) { sfx.ach(); vib([50, 50, 100]); achQueue.push(`🏅 Достижение: ${a.title}`); if (!achTimer) nextAchToast(); }
}
