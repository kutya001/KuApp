'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АТЛЕТ — движок без DOM (его используют игра и тесты в Node).
 * Экономика и покупки ×1/×10/максимум, энергия, ограничение темпа тапов,
 * события-бонусы, соревнования, офлайн-доход, сезоны (престиж) и медали,
 * «Зал славы», звания, достижения, сохранение v2 и перенос v1.
 * Время экономики — реальное, шагами фиксированной длины TICK (0,1 с):
 * доход не зависит от частоты кадров.
 * ═════════════════════════════════════════════════════════════ */
const CE = (() => {

const TICK = 0.1;                       // шаг экономики, с
const MAXV = 1e300;                     // предел чисел (дальше — бесконечность, её не допускаем)
const TAP_MAX = 18, TAP_WIN = 1000;     // засчитывается не больше 18 тапов за любые 1000 мс
const E_BASE = 100, E_TAP = 2, E_DECAY = 0.08;   // энергия: запас, +за тап, таяние (доля в секунду)
const OFF_RATE = 0.5, OFF_CAP_H = 8, OFF_SHOW = 60, CLOCK_FIX = 2 * 86400;
const EV_MIN = 60, EV_MAX = 180, EV_LIFE = 12;   // бонус появляется раз в 1–3 мин, живёт 12 с
const COMP_CD = 120, COMP_COUNT = 3;     // перерыв между соревнованиями, отсчёт перед стартом (с)
const MEDAL_K = 1e7, MEDAL_P = 0.25, MEDAL_VAL = 0.1, RANK_VAL = 0.1, ACH_VAL = 0.02;

const fin = (x, d) => (typeof x === 'number' && isFinite(x)) ? x : d;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);

/* ═══ Улучшения ═══
 * kind: add — +val к силе тапа за уровень; gen — +val очков в секунду за уровень (у add и gen рубежи
 * 10/25/50/100/… удваивают отдачу); tapx — сила тапа ×val; tech — тап получает val от дохода в секунду;
 * emax — запас энергии +val; egain — +val энергии за тап; ebonus — +val бонуса за единицу энергии;
 * eregen — энергия копится сама (+val/с) и не тает, а доход в секунду +5 %; allx — весь доход ×val; passp — доход в секунду +val;
 * evp — бонусы-события сильнее; prize — призы соревнований больше.
 * old — номер улучшения в сохранении первой версии (clicker_save v1). */
const MILES = [10, 25, 50, 100, 200, 300];
const BRANCHES = [
  { id: 'tap', icon: '💪', name: 'Сила' },
  { id: 'team', icon: '👥', name: 'Команда' },
  { id: 'energy', icon: '⚡', name: 'Энергия' },
  { id: 'boost', icon: '✨', name: 'Бусты' }
];
const UPG = [
  { id: 'train',   br: 'tap',    icon: '💪', name: 'Тренировка',     kind: 'add',  val: 1,      base: 15,     g: 1.15, max: 300, old: 0 },
  { id: 'spar',    br: 'tap',    icon: '🥊', name: 'Спарринг',       kind: 'add',  val: 4 ,      base: 1000 ,    g: 1.15, max: 300 },
  { id: 'barbell', br: 'tap',    icon: '🏋️', name: 'Штанга',         kind: 'add',  val: 20 ,     base: 4e4 ,   g: 1.15, max: 300 },
  { id: 'gear',    br: 'tap',    icon: '🎽', name: 'Экипировка',     kind: 'tapx', val: 1.5,    base: 5000 ,   g: 100 ,   max: 10, old: 3 },
  { id: 'tech',    br: 'tap',    icon: '🧠', name: 'Техника',        kind: 'tech', val: 0.01,   base: 1e4 ,   g: 1.5 , max: 25 },
  { id: 'protein', br: 'team',   icon: '🥤', name: 'Протеин',        kind: 'gen',  val: 0.5,    base: 50,     g: 1.15, max: 300, old: 1 },
  { id: 'cardio',  br: 'team',   icon: '🏃', name: 'Кардио',         kind: 'gen',  val: 2,      base: 300,    g: 1.15, max: 300, old: 4 },
  { id: 'coach',   br: 'team',   icon: '🧑‍🏫', name: 'Тренер',     kind: 'gen',  val: 10,     base: 4800,   g: 1.15, max: 300 },
  { id: 'squad',   br: 'team',   icon: '👥', name: 'Команда',        kind: 'gen',  val: 50,     base: 7.7e4,  g: 1.15, max: 300 },
  { id: 'gym',     br: 'team',   icon: '🏢', name: 'Спортзал',       kind: 'gen',  val: 250,    base: 1.23e6,  g: 1.15, max: 300 },
  { id: 'academy', br: 'team',   icon: '🎓', name: 'Академия',       kind: 'gen',  val: 1250,   base: 1.97e7,  g: 1.15, max: 300 },
  { id: 'stadium', br: 'team',   icon: '🏟️', name: 'Стадион',        kind: 'gen',  val: 6250,  base: 3.15e8,  g: 1.15, max: 300 },
  { id: 'olymp',   br: 'team',   icon: '🏅', name: 'Олимпийский центр', kind: 'gen', val: 3.1e4,  base: 5e9,  g: 1.15, max: 300 },
  { id: 'league',  br: 'team',   icon: '🌐', name: 'Спортивная лига', kind: 'gen', val: 1.56e5,    base: 8e10,  g: 1.15, max: 300 },
  { id: 'lab',     br: 'team',   icon: '🧬', name: 'НИИ спорта',     kind: 'gen',  val: 7.8e5,    base: 1.3e12, g: 1.15, max: 300 },
  { id: 'sleep',   br: 'energy', icon: '😴', name: 'Сон',            kind: 'emax', val: 20,     base: 300,     g: 3.4,  max: 10, old: 2 },
  { id: 'stamina', br: 'energy', icon: '🍌', name: 'Выносливость',   kind: 'egain', val: 1,     base: 2000 ,    g: 6 ,    max: 4 },
  { id: 'pulse',   br: 'energy', icon: '❤️', name: 'Адреналин',      kind: 'ebonus', val: 0.0005, base: 1e4 ,  g: 5 ,    max: 5 },
  { id: 'medit',   br: 'energy', icon: '🧘', name: 'Медитация',      kind: 'eregen', val: 5,    base: 1e5 ,  g: 4 ,    max: 10, old: 5 },
  { id: 'champ',   br: 'boost',  icon: '🏆', name: 'Чемпион',        kind: 'allx', val: 2,      base: 1e5 ,    g: 1000 ,   max: 6, old: 6 },
  { id: 'sponsor', br: 'boost',  icon: '📣', name: 'Спонсор',        kind: 'passp', val: 0.25,  base: 2e4 ,   g: 2.5 ,  max: 20 },
  { id: 'media',   br: 'boost',  icon: '📺', name: 'Телетрансляция', kind: 'evp',  val: 0.15,   base: 5e4 ,    g: 3.5 ,    max: 8 },
  { id: 'prize',   br: 'boost',  icon: '💰', name: 'Призовой фонд',  kind: 'prize', val: 0.1,   base: 3e4 ,    g: 3 ,  max: 10 }
];
const BYID = {};
UPG.forEach(u => { BYID[u.id] = u; });
const OLD_IDS = ['train', 'protein', 'sleep', 'gear', 'cardio', 'medit', 'champ'];   // порядок улучшений v1

/* ═══ Звания (по очкам, заработанным за сезон) ═══
 * Награда за звание: +10 % ко всему доходу до конца сезона, «сундук» (10 % порога) и новое соревнование. */
const RANKS = [
  { at: 0,      name: 'Новичок',             short: 'Новичок',        icon: '🏋️' },
  { at: 1e3,    name: 'Любитель',            short: 'Любитель',       icon: '💪' },
  { at: 3e4,    name: 'Разрядник',           short: 'Разрядник',      icon: '🤸' },
  { at: 6e5,    name: 'КМС',                 short: 'КМС',            icon: '🏃' },
  { at: 1.5e7,  name: 'Мастер спорта',       short: 'Мастер спорта',  icon: '🤾' },
  { at: 4e8,    name: 'МСМК',                short: 'МСМК',           icon: '⛹️' },
  { at: 1e10,   name: 'Заслуженный мастер',  short: 'Засл. мастер',   icon: '🏆' },
  { at: 3e11,   name: 'Чемпион мира',        short: 'Чемпион мира',   icon: '🥇' },
  { at: 1e13,   name: 'Олимпийский чемпион', short: 'Олимп. чемпион', icon: '🏅' },
  { at: 5e14,   name: 'Легенда спорта',      short: 'Легенда',        icon: '👑' }
];
const rankOf = earned => { let r = 0; for (let i = 1; i < RANKS.length; i++) if (earned >= RANKS[i].at) r = i; return r; };

/* ═══ «Зал славы» — особые улучшения за медали (навсегда, сезон их не сбрасывает) ═══ */
const PERKS = [
  { id: 'talent',  icon: '⭐', name: 'Талант',            costs: [2, 5, 12, 30, 75] },
  { id: 'legacy',  icon: '👑', name: 'Наследие',          costs: [5, 15, 40, 100, 250] },
  { id: 'capital', icon: '🎒', name: 'Стартовый капитал', costs: [3, 8, 20, 50, 120], vals: [0, 2e3, 1e5, 5e6, 2.5e8, 1e10] },
  { id: 'robot',   icon: '🤖', name: 'Робот-партнёр',     costs: [3, 8, 20, 45, 100] },
  { id: 'night',   icon: '🌙', name: 'Ночной тренер',     costs: [2, 4, 8, 15, 30] },
  { id: 'dream',   icon: '🛌', name: 'Долгий отдых',      costs: [3, 6, 12, 24] },
  { id: 'luck',    icon: '🍀', name: 'Фан-клуб',          costs: [2, 5, 10, 20, 40] },
  { id: 'science', icon: '🧪', name: 'Спортивная наука',  costs: [4, 10, 25, 60, 150] }
];
const PERK = {};
PERKS.forEach(p => { PERK[p.id] = p; });

/* ═══ События-бонусы ═══ */
const EVENTS = [
  { id: 'shake',  icon: '🥤', name: 'Протеиновый коктейль', w: 5 },   // весь доход ×2 на 30 с
  { id: 'cheque', icon: '💰', name: 'Спонсорский чек',      w: 3 },   // мгновенно: ~60 с дохода
  { id: 'drink',  icon: '⚡', name: 'Энергетик',            w: 2 }    // энергия на максимум, тап ×3 на 15 с
];

/* ═══ Соревнования ═══
 * Набрать тапами за отведённое время больше очков, чем соперники. Очки соперников заданы заранее (K — итог
 * лидера; второй ≈ 78 %, третий ≈ 58 %), разброс ±5 % в каждой попытке. Открываются званиями.
 * Первое «золото» в турнире — медали (один раз за всё время), каждое место на пьедестале — приз очками. */
const TIERS = [
  { icon: '🏘️', name: 'Дворовый турнир',       rank: 1, dur: 20, K: 1.25e04,    medals: 1 },
  { icon: '🏫', name: 'Школьная спартакиада',  rank: 2, dur: 30, K: 1.38e05,  medals: 1 },
  { icon: '🏙️', name: 'Первенство района',     rank: 3, dur: 30, K: 1.25e06,    medals: 1 },
  { icon: '🌆', name: 'Чемпионат Бишкека',     rank: 4, dur: 30, K: 9.25e06,  medals: 2 },
  { icon: '🏔️', name: 'Чемпионат Кыргызстана', rank: 5, dur: 30, K: 1.5e08,    medals: 2 },
  { icon: '🌏', name: 'Чемпионат Азии',        rank: 6, dur: 30, K: 1.75e09,    medals: 2 },
  { icon: '🌍', name: 'Чемпионат мира',        rank: 7, dur: 30, K: 3.75e10, medals: 3 },
  { icon: '🔥', name: 'Олимпийские игры',      rank: 8, dur: 30, K: 4.25e11, medals: 3 }
];
const RIVAL_SHARE = [1, 0.78, 0.58];
const RIVALS_LOCAL = ['Айбек К.', 'Нурлан Т.', 'Бекзат А.', 'Азамат Р.', 'Эрлан М.', 'Тимур С.', 'Данияр Ж.', 'Улан Б.',
  'Мирлан О.', 'Чынгыз Э.', 'Айгерим Н.', 'Айпери С.', 'Жылдыз К.', 'Нурай А.', 'Бермет Т.', 'Асель Д.', 'Алина В.',
  'Дарья П.', 'Максим Л.', 'Канат И.', 'Самат У.', 'Элиза Ш.', 'Медина Ж.', 'Илья Г.'];
const RIVALS_WORLD = ['Ли Вэй (Китай)', 'Кэндзи Сато (Япония)', 'Пак Мин Джун (Корея)', 'Арман С. (Казахстан)',
  'Шерзод Р. (Узбекистан)', 'Джеймс Картер (США)', 'Лукас Силва (Бразилия)', 'Ханс Вебер (Германия)',
  'Пьер Дюбуа (Франция)', 'Марко Риччи (Италия)', 'Амир Хасан (Египет)', 'Рави Шарма (Индия)'];
const STYLES = ['even', 'fast', 'late'];

/* ═══ Достижения (каждое — +2 % ко всему доходу навсегда) ═══ */
const ACH = [
  { id: 'tap1',    icon: '👆', name: 'Первый шаг',       desc: 'Сделайте первый тап' },
  { id: 'tap1k',   icon: '🔥', name: 'Разминка',         desc: '1 000 тапов' },
  { id: 'tap10k',  icon: '💥', name: 'Трудяга',          desc: '10 000 тапов' },
  { id: 'tap100k', icon: '🦾', name: 'Железная рука',    desc: '100 000 тапов' },
  { id: 'speed',   icon: '🌪️', name: 'Скорострел',       desc: '12 засчитанных тапов за одну секунду' },
  { id: 'earn1m',  icon: '💰', name: 'Миллион',          desc: 'Заработайте 1M очков за всё время' },
  { id: 'earn1b',  icon: '💎', name: 'Миллиард',         desc: 'Заработайте 1B очков за всё время' },
  { id: 'earn1t',  icon: '🚀', name: 'Триллион',         desc: 'Заработайте 1T очков за всё время' },
  { id: 'ps1k',    icon: '📈', name: 'Своя команда',     desc: 'Доход 1K очков в секунду' },
  { id: 'ps1m',    icon: '🏭', name: 'Спортивная империя', desc: 'Доход 1M очков в секунду' },
  { id: 'buy100',  icon: '🛒', name: 'Шопоголик',        desc: 'Купите 100 уровней улучшений' },
  { id: 'fullteam', icon: '👥', name: 'Полный состав',   desc: 'Наймите всех из ветки «Команда»' },
  { id: 'energy',  icon: '⚡', name: 'Полный заряд',     desc: 'Наберите 200 энергии' },
  { id: 'ev10',    icon: '🥤', name: 'Ловкач',           desc: 'Поймайте 10 бонусов' },
  { id: 'win1',    icon: '🏆', name: 'Первая победа',    desc: 'Займите 1-е место в соревновании' },
  { id: 'olymp',   icon: '🔥', name: 'Олимпиец',         desc: 'Победите на Олимпийских играх' },
  { id: 'season2', icon: '🎖️', name: 'Новый сезон',      desc: 'Начните второй сезон' },
  { id: 'season5', icon: '🗓️', name: 'Ветеран',          desc: 'Начните пятый сезон' },
  { id: 'legend',  icon: '👑', name: 'Легенда',          desc: 'Получите звание «Легенда спорта»' },
  { id: 'night4',  icon: '🌙', name: 'Тренер не спит',   desc: 'Получите офлайн-доход за 4 часа и больше' }
];
const ACHID = {};
ACH.forEach(a => { ACHID[a.id] = a; });

/* ═══ Случайные числа (детерминированные — для тестов и соперников) ═══ */
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/* ═══ Состояние ═══ */
function newState() {
  return {
    pts: 0, energy: 0, lv: {},
    season: { n: 1, earned: 0, taps: 0, rank: 0, sec: 0 },
    medals: 0,                    // медали, полученные за сезоны (по очкам за всё время)
    perks: {},                    // уровни «Зала славы»
    ach: {},                      // достижения: id → время получения
    comp: { cd: 0, rec: {} },     // перерыв (с) и рекорды: номер турнира → { best, place, g, s, b, n }
    ev: { next: 60, live: null, shake: 0, drink: 0 },   // первый бонус — через минуту игры
    stats: { taps: 0, earned: 0, tapEarned: 0, offEarned: 0, evCaught: 0, evMissed: 0, buys: 0, playSec: 0,
      bestPs: 0, bestTap: 0, bestTps: 0, comps: 0, gold: 0, silver: 0, bronze: 0, bestRank: 0, offMax: 0, cut: 0 },
    t: 0                          // время последнего сохранения (часы устройства, мс) — для офлайн-дохода
  };
}
const lvl = (S, id) => S.lv[id] || 0;
const TEAM = UPG.filter(u => u.kind === 'gen');
/* Источник дохода открывается, когда куплен предыдущий (или уже есть уровни — например, из старого сохранения). */
function unlocked(S, id) {
  const u = BYID[id];
  if (!u || u.kind !== 'gen') return !!u;
  const i = TEAM.indexOf(u);
  return i <= 0 || lvl(S, id) > 0 || lvl(S, TEAM[i - 1].id) > 0;
}
const perk = (S, id) => S.perks[id] || 0;
const mile = n => { let m = 1; for (const x of MILES) if (n >= x) m *= 2; return m; };
const nextMile = n => { for (const x of MILES) if (n < x) return x; return 0; };

/* ── медали ── */
const medalsAt = earned => Math.floor(Math.pow(Math.max(0, earned) / MEDAL_K, MEDAL_P) + 1e-9);
const compMedals = S => { let m = 0; TIERS.forEach((t, i) => { const r = S.comp.rec[i + 1]; if (r && r.g > 0) m += t.medals; }); return m; };
const medalTotal = S => S.medals + compMedals(S);
const perkSpent = S => { let m = 0; for (const p of PERKS) { const n = perk(S, p.id); for (let i = 0; i < n; i++) m += p.costs[i]; } return m; };
const medalFree = S => medalTotal(S) - perkSpent(S);
const achCount = S => ACH.reduce((a, x) => a + (S.ach[x.id] ? 1 : 0), 0);

/* ═══ Производные показатели (всё считается из уровней — порядок покупок не важен) ═══ */
function derive(S) {
  const allM = Math.pow(2, lvl(S, 'champ')) * (1 + MEDAL_VAL * medalTotal(S)) * (1 + ACH_VAL * achCount(S)) *
    (1 + RANK_VAL * S.season.rank) * Math.pow(1.5, perk(S, 'legacy'));
  let tapAdd = 1, gen = 0;
  for (const u of UPG) {
    const n = lvl(S, u.id);
    if (!n) continue;
    if (u.kind === 'add') tapAdd += u.val * n;
    else if (u.kind === 'gen') gen += u.val * n * mile(n);
  }
  const passM = (1 + 0.25 * lvl(S, 'sponsor')) * (1 + 0.05 * lvl(S, 'medit'));
  const perSecGen = Math.min(MAXV, gen * passM * allM);
  const tapM = Math.pow(1.5, lvl(S, 'gear')) * Math.pow(2, perk(S, 'talent'));
  const tech = 0.01 * lvl(S, 'tech');
  const perTap = Math.min(MAXV, tapAdd * tapM * allM + tech * perSecGen);
  const auto = perk(S, 'robot');                 // автотапы в секунду (без бонуса энергии)
  return {
    perTap, perSecGen, auto, perSec: Math.min(MAXV, perSecGen + auto * perTap),
    allM, tapM, passM, tapAdd, gen, tech,
    emax: E_BASE + 20 * lvl(S, 'sleep'), egain: E_TAP + lvl(S, 'stamina'),
    ebonus: 0.01 + 0.0005 * lvl(S, 'pulse'), eregen: 5 * lvl(S, 'medit'),
    offRate: Math.min(1, OFF_RATE + 0.1 * perk(S, 'night')), offCap: (OFF_CAP_H + 2 * perk(S, 'dream')) * 3600,
    evPow: 1 + 0.15 * lvl(S, 'media') + 0.2 * perk(S, 'luck'), evLife: EV_LIFE + 3 * perk(S, 'luck'),
    prizeM: 1 + 0.1 * lvl(S, 'prize'), disc: 1 - 0.04 * perk(S, 'science')
  };
}
const energyBonus = (S, D) => S.energy * D.ebonus;                 // доля: 1 = +100 %
const incomeMult = S => S.ev.shake > 0 ? 2 : 1;                    // активный «коктейль»
const tapMult = S => incomeMult(S) * (S.ev.drink > 0 ? 3 : 1);    // + «энергетик»
const tapValue = (S, D) => D.perTap * (1 + energyBonus(S, D)) * tapMult(S);

/* ═══ Цены: геометрическая прогрессия, цена уровня округляется вверх ═══ */
function price(u, n, disc) { return Math.ceil(u.base * (disc || 1) * Math.pow(u.g, n) * (1 - 1e-12)); }
function costN(u, n, k, disc) {                 // цена k уровней подряд, начиная с уровня n
  let s = 0;
  for (let i = 0; i < k; i++) s += price(u, n + i, disc);
  return s;
}
function maxAffordable(u, n, pts, disc) {       // сколько уровней можно купить на pts
  let s = 0, k = 0;
  while (n + k < u.max) {
    const p = price(u, n + k, disc);
    if (s + p > pts) break;
    s += p; k++;
  }
  return k;
}
/* План покупки: mode = 1, 10 или 'max'. k — сколько уровней, cost — цена, can — хватает ли очков. */
function plan(S, D, id, mode) {
  const u = BYID[id], n = lvl(S, id), room = u.max - n;
  if (room <= 0) return { k: 0, cost: 0, can: false, max: true };
  if (!unlocked(S, id)) return { k: 0, cost: price(u, n, D.disc), can: false, max: false, locked: true };
  let k = mode === 'max' ? maxAffordable(u, n, S.pts, D.disc) : Math.min(mode === 10 ? 10 : 1, room);
  if (k < 1) k = 1;
  const cost = costN(u, n, k, D.disc);
  return { k, cost, can: S.pts >= cost, max: false };
}
function buy(S, D, id, mode) {
  const p = plan(S, D, id, mode);
  if (!p.k || !p.can) return Object.assign({ ok: false }, p);
  S.pts = Math.max(0, S.pts - p.cost);
  S.lv[id] = lvl(S, id) + p.k;
  S.stats.buys += p.k;
  return Object.assign({ ok: true }, p);
}
/* Что даст покупка k уровней: прирост силы тапа и дохода в секунду (с учётом всех множителей). */
function preview(S, id, k) {
  const D0 = derive(S), n = lvl(S, id);
  S.lv[id] = n + k;
  const D1 = derive(S);
  if (n) S.lv[id] = n; else delete S.lv[id];
  return { tap: D1.perTap - D0.perTap, ps: D1.perSec - D0.perSec, D0, D1 };
}

/* ═══ Начисление очков (+ звания) ═══ */
function add(S, x, src) {
  if (!(x > 0)) return 0;
  x = Math.min(x, MAXV);
  S.pts = Math.min(MAXV, S.pts + x);
  S.season.earned = Math.min(MAXV, S.season.earned + x);
  S.stats.earned = Math.min(MAXV, S.stats.earned + x);
  if (src === 'tap') S.stats.tapEarned = Math.min(MAXV, S.stats.tapEarned + x);
  else if (src === 'off') S.stats.offEarned = Math.min(MAXV, S.stats.offEarned + x);
  return x;
}
/* Повысить звание, если очков сезона хватает. Возвращает список новых званий (для окна «Новое звание»). */
function promote(S) {
  const out = [];
  const r = rankOf(S.season.earned);
  while (S.season.rank < r) {
    S.season.rank++;
    const chest = RANKS[S.season.rank].at * 0.1;
    add(S, chest, 'rank');
    out.push({ rank: S.season.rank, chest });
  }
  if (S.season.rank > S.stats.bestRank) S.stats.bestRank = S.season.rank;
  return out;
}

/* ═══ Ограничение темпа тапов: «скользящее окно» — не больше TAP_MAX засчитанных тапов за любые TAP_WIN мс.
 * Мультитач считается (каждое касание — тап), лишние касания сверх темпа просто не засчитываются. */
function limiter(max, win) {
  max = max || TAP_MAX; win = win || TAP_WIN;
  const ring = new Array(max).fill(-Infinity);
  let i = 0;
  return {
    allow(t) {
      if (t - ring[i] < win) return false;
      ring[i] = t; i = (i + 1) % max;
      return true;
    },
    // сколько тапов засчитано за последнюю секунду (для рекорда темпа)
    rate(t) { let c = 0; for (const x of ring) if (t - x < win) c++; return c; },
    reset() { ring.fill(-Infinity); i = 0; }
  };
}

/* Засчитанный тап: очки (сила × бонус энергии × бонусы событий) и энергия. */
function tap(S, D) {
  const gain = tapValue(S, D);
  S.energy = Math.min(D.emax, S.energy + D.egain);
  add(S, gain, 'tap');
  S.stats.taps++; S.season.taps++;
  if (gain > S.stats.bestTap) S.stats.bestTap = gain;
  return gain;
}

/* ═══ Шаг экономики (dt — реальное время, с). active — игрок на экране тренировки, окна закрыты:
 * только тогда идут таймеры бонусов и появляются события (в меню и окнах они стоят). ═══ */
function step(S, D, dt, active, rand) {
  const boost = active ? incomeMult(S) : 1;
  add(S, D.perSec * boost * dt, 'pass');
  if (D.eregen > 0) S.energy = Math.min(D.emax, S.energy + D.eregen * dt);
  else { S.energy *= Math.exp(-E_DECAY * dt); if (S.energy < 0.05) S.energy = 0; }
  if (S.energy > D.emax) S.energy = D.emax;
  const out = { spawned: null, missed: false };
  if (active) {
    const ev = S.ev;
    ev.shake = Math.max(0, ev.shake - dt);
    ev.drink = Math.max(0, ev.drink - dt);
    if (ev.live) {
      ev.live.left -= dt;
      if (ev.live.left <= 0) { ev.live = null; S.stats.evMissed++; ev.next = nextEventIn(rand); out.missed = true; }
    } else {
      ev.next -= dt;
      if (ev.next <= 0) out.spawned = spawnEvent(S, D, rand);
    }
  }
  if (S.comp.cd > 0) S.comp.cd = Math.max(0, S.comp.cd - dt);
  S.stats.playSec += dt; S.season.sec += dt;
  if (D.perSec > S.stats.bestPs) S.stats.bestPs = D.perSec;
  return out;
}

/* ═══ События-бонусы ═══ */
const nextEventIn = rand => EV_MIN + (EV_MAX - EV_MIN) * (rand || Math.random)();
function spawnEvent(S, D, rand) {
  rand = rand || Math.random;
  const tot = EVENTS.reduce((a, e) => a + e.w, 0);
  let r = rand() * tot, type = EVENTS[0].id;
  for (const e of EVENTS) { if (r < e.w) { type = e.id; break; } r -= e.w; }
  S.ev.live = { type, left: D.evLife, life: D.evLife, x: 0.12 + 0.76 * rand(), y: 0.15 + 0.6 * rand() };
  return S.ev.live;
}
/* Поймать бонус: возвращает { type, amount?, sec? } */
function catchEvent(S, D, rand) {
  const live = S.ev.live;
  if (!live) return null;
  S.ev.live = null;
  S.ev.next = nextEventIn(rand);
  S.stats.evCaught++;
  const res = { type: live.type };
  if (live.type === 'shake') { res.sec = Math.round(30 * D.evPow); S.ev.shake = Math.max(S.ev.shake, res.sec); }
  else if (live.type === 'drink') { res.sec = Math.round(15 * D.evPow); S.ev.drink = Math.max(S.ev.drink, res.sec); S.energy = D.emax; }
  else { res.amount = Math.max(60 * D.perSec, 40 * D.perTap, 50) * D.evPow; add(S, res.amount, 'ev'); }
  return res;
}

/* ═══ Офлайн-доход ═══
 * За время отсутствия — базовый доход в секунду × коэффициент (50 %), не больше лимита (8 ч).
 * Часы переведены вперёд — награда всё равно не больше лимита. Часы переведены назад — ничего не начисляем
 * и ждём, пока время догонит прошлую отметку (так нельзя «крутить» часы туда-обратно ради награды);
 * если часы ушли назад больше чем на 2 суток — считаем, что их исправили, и начинаем отсчёт заново. */
function offline(S, D, now, perfSec) {
  const res = { sec: 0, used: 0, gain: 0, capped: false, back: 0, rate: D.offRate, cap: D.offCap };
  if (!(S.t > 0)) { S.t = now; return res; }
  let el = (now - S.t) / 1000;
  // если вкладка была жива (perfSec — по монотонным часам), берём меньшее: перевод часов вперёд не помогает
  if (typeof perfSec === 'number' && perfSec >= 0 && el > perfSec) el = perfSec;
  if (el < 0) {
    res.back = -el;
    if (-el > CLOCK_FIX) S.t = now;
    return res;
  }
  res.sec = el;
  res.used = Math.min(el, D.offCap);
  res.capped = el > D.offCap;
  res.gain = D.perSec * D.offRate * res.used;
  S.t = now;
  if (S.comp.cd > 0) S.comp.cd = Math.max(0, S.comp.cd - res.used);   // перерыв между турнирами тоже проходит
  if (res.gain > 0) {
    add(S, res.gain, 'off');
    if (res.used > S.stats.offMax) S.stats.offMax = res.used;
  }
  // энергия за это время: копится (Медитация) или тает
  if (D.eregen > 0) S.energy = Math.min(D.emax, S.energy + D.eregen * res.used);
  else { S.energy *= Math.exp(-E_DECAY * res.used); if (S.energy < 0.05) S.energy = 0; }
  return res;
}
const touch = (S, now) => { if (now > S.t) S.t = now; };     // отметка времени (только вперёд)

/* ═══ Сезон (престиж) ═══
 * Медали за все сезоны = ⌊(очки за всё время / 10M)^0,25⌋ — не зависит от того, как делить игру на сезоны
 * (пологая степень: иначе каждый сезон множитель рос бы в степени и числа «взрывались»).
 * Новый сезон даёт разницу с уже полученными. Каждая медаль — +10 % ко всему доходу навсегда. */
function seasonInfo(S) {
  const total = medalsAt(S.stats.earned);
  const gain = Math.max(0, total - S.medals);
  const m0 = medalTotal(S);
  const nextAt = Math.pow(S.medals + gain + 1, 1 / MEDAL_P) * MEDAL_K;    // очки за всё время для следующей медали
  return { gain, now: m0, after: m0 + gain, multNow: 1 + MEDAL_VAL * m0, multAfter: 1 + MEDAL_VAL * (m0 + gain),
    need: Math.max(0, nextAt - S.stats.earned), nextAt };
}
function newSeason(S) {
  const info = seasonInfo(S);
  if (info.gain < 1) return null;
  S.medals += info.gain;
  S.pts = PERK.capital.vals[perk(S, 'capital')] || 0;
  S.lv = {};
  S.energy = 0;
  S.season = { n: S.season.n + 1, earned: 0, taps: 0, rank: 0, sec: 0 };
  S.ev.shake = 0; S.ev.drink = 0; S.ev.live = null; S.ev.next = 60;
  return info;
}
function buyPerk(S, id) {
  const p = PERK[id], n = perk(S, id);
  if (!p || n >= p.costs.length) return false;
  if (medalFree(S) < p.costs[n]) return false;
  S.perks[id] = n + 1;
  return true;
}

/* ═══ Соревнования ═══ */
function tierOpen(S, i) { return S.season.rank >= TIERS[i].rank; }
function compSetup(S, i, rand) {
  rand = rand || Math.random;
  const T = TIERS[i], pool = i >= 5 ? RIVALS_WORLD : RIVALS_LOCAL, r0 = rng(1000 + i * 7919);
  const names = [], used = new Set();
  while (names.length < 3) { const k = Math.floor(r0() * pool.length); if (!used.has(k)) { used.add(k); names.push(pool[k]); } }
  const rivals = names.map((name, j) => {
    const final = T.K * RIVAL_SHARE[j] * (0.95 + 0.1 * rand());
    // «уровень» соперника — для вида: растёт от турнира к турниру (двор — 4–9, Олимпиада — 74–79)
    return { name, lvl: 9 + 10 * i - 2 * j - Math.floor(r0() * 2), final, style: STYLES[Math.floor(rand() * 3)], ph: rand() * 6.28 };
  });
  return { tier: i, dur: T.dur, t: 0, cd: COMP_COUNT, score: 0, taps: 0, rivals, done: false };
}
const curve = (style, x) => style === 'fast' ? 1 - Math.pow(1 - x, 1.7) : style === 'late' ? Math.pow(x, 1.45) : x;
/* очки соперника к моменту t (плавная кривая + лёгкое «дыхание», к финишу — ровно final) */
function rivalAt(r, t, dur) {
  const x = clamp(t / dur, 0, 1);
  const wob = 1 + 0.03 * Math.sin(r.ph + x * 19) * x * (1 - x) * 4;
  return r.final * clamp(curve(r.style, x) * wob, 0, 1);
}
function compPlace(C) { return 1 + C.rivals.filter(r => r.final >= C.score).length; }   // чтобы обойти — нужно больше
/* Итог: место, приз (очки), медали за первое золото, рекорд. */
function compFinish(S, D, C) {
  C.done = true;
  const place = compPlace(C), i = C.tier, T = TIERS[i];
  const rec = S.comp.rec[i + 1] || (S.comp.rec[i + 1] = { best: 0, place: 0, g: 0, s: 0, b: 0, n: 0 });
  const firstGold = place === 1 && !rec.g;
  const record = C.score > rec.best;
  rec.n++;
  if (record) rec.best = C.score;
  if (!rec.place || place < rec.place) rec.place = place;
  if (place === 1) rec.g++; else if (place === 2) rec.s++; else if (place === 3) rec.b++;
  S.stats.comps++;
  if (place === 1) S.stats.gold++; else if (place === 2) S.stats.silver++; else if (place === 3) S.stats.bronze++;
  const share = [0, 1, 0.5, 0.25, 0][place] || 0;
  const prize = share * 30 * (D.perSec + 5 * D.perTap) * D.prizeM;
  if (prize > 0) add(S, prize, 'comp');
  S.comp.cd = COMP_CD;
  return { place, prize, medals: firstGold ? T.medals : 0, record, score: C.score };
}

/* Сдаться: без места и приза, но перерыв идёт (нельзя «перебросить» соперников выходом). */
function compAbandon(S, C) {
  C.done = true;
  const i = C.tier, rec = S.comp.rec[i + 1] || (S.comp.rec[i + 1] = { best: 0, place: 0, g: 0, s: 0, b: 0, n: 0 });
  rec.n++;
  S.stats.comps++;
  S.comp.cd = COMP_CD;
}

/* ═══ Достижения ═══ */
function checkAch(S, D, extra) {
  const st = S.stats, got = [];
  const team = UPG.filter(u => u.br === 'team');
  const conds = {
    tap1: st.taps >= 1, tap1k: st.taps >= 1e3, tap10k: st.taps >= 1e4, tap100k: st.taps >= 1e5,
    speed: st.bestTps >= 12,
    earn1m: st.earned >= 1e6, earn1b: st.earned >= 1e9, earn1t: st.earned >= 1e12,
    ps1k: D.perSec >= 1e3, ps1m: D.perSec >= 1e6, buy100: st.buys >= 100,
    fullteam: team.every(u => lvl(S, u.id) > 0), energy: S.energy >= 200 - 1e-9, ev10: st.evCaught >= 10,
    win1: st.gold >= 1, olymp: !!(S.comp.rec[8] && S.comp.rec[8].g), season2: S.season.n >= 2, season5: S.season.n >= 5,
    legend: st.bestRank >= RANKS.length - 1, night4: st.offMax >= 4 * 3600
  };
  if (extra) Object.assign(conds, extra);
  for (const a of ACH) if (conds[a.id] && !S.ach[a.id]) { S.ach[a.id] = Date.now(); got.push(a); }
  return got;
}

/* ═══ Сохранение ═══
 * Формат v2: {"v":2,"sum":"<FNV-1a>","d":{…}} — контрольная сумма по данным. Испорченное сохранение
 * восстанавливается из резервной копии (clicker_save_bak), иначе — поле за полем (неверное → по умолчанию). */
function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}
const r6 = x => Math.round(x * 1e6) / 1e6;
function toData(S) {
  const lv = {};
  for (const u of UPG) if (lvl(S, u.id)) lv[u.id] = lvl(S, u.id);
  const pk = {};
  for (const p of PERKS) if (perk(S, p.id)) pk[p.id] = perk(S, p.id);
  const live = S.ev.live ? { type: S.ev.live.type, left: r6(S.ev.live.left), life: S.ev.live.life, x: r6(S.ev.live.x), y: r6(S.ev.live.y) } : null;
  return {
    pts: S.pts, energy: r6(S.energy), lv, t: S.t,
    season: Object.assign({}, S.season), medals: S.medals, perks: pk, ach: Object.assign({}, S.ach),
    comp: { cd: r6(S.comp.cd), rec: JSON.parse(JSON.stringify(S.comp.rec)) },
    ev: { next: r6(S.ev.next), live, shake: r6(S.ev.shake), drink: r6(S.ev.drink) },
    stats: Object.assign({}, S.stats)
  };
}
function serialize(S) {
  const d = toData(S);
  return JSON.stringify({ v: 2, sum: hash(JSON.stringify(d)), d });
}
/* число ≥ 0 (иначе — по умолчанию), не больше MAXV */
const num = (x, d, max) => { x = fin(x, NaN); return x >= 0 ? Math.min(x, max || MAXV) : d; };
const int = (x, d, a, b) => { x = fin(x, NaN); return Number.isFinite(x) ? clamp(Math.floor(x), a, b) : d; };
/* Собрать состояние из данных, проверяя каждое поле. issues — что пришлось исправить. */
function fromData(d, issues) {
  const S = newState(), bad = m => issues.push(m);
  if (!isObj(d)) { bad('нет данных'); return S; }
  S.pts = num(d.pts, -1);
  if (S.pts < 0) { bad('очки'); S.pts = 0; }
  if (isObj(d.lv)) {
    for (const k in d.lv) {
      const u = BYID[k];
      if (!u) { bad('неизвестное улучшение ' + k); continue; }
      const n = int(d.lv[k], -1, 0, u.max);
      if (n < 0) bad('уровень ' + k); else if (n) S.lv[k] = n;
    }
  } else if (d.lv !== undefined) bad('уровни');
  const s = isObj(d.season) ? d.season : (d.season !== undefined && bad('сезон'), {});
  S.season.n = int(s.n, 1, 1, 1e9);
  S.season.earned = num(s.earned, 0);
  S.season.taps = num(s.taps, 0);
  S.season.sec = num(s.sec, 0);
  const st = isObj(d.stats) ? d.stats : (d.stats !== undefined && bad('статистика'), {});
  for (const k in S.stats) S.stats[k] = num(st[k], 0);
  // высшее звание: только целое из допустимого диапазона (иначе 0 — и пересчёт по сезону ниже)
  if (!(Number.isInteger(st.bestRank) && st.bestRank >= 0 && st.bestRank < RANKS.length)) S.stats.bestRank = 0;
  // очков за всё время не меньше, чем за сезон
  if (S.stats.earned < S.season.earned) S.stats.earned = S.season.earned;
  S.season.rank = rankOf(S.season.earned);        // звание не храним «на веру» — считаем по очкам
  if (S.stats.bestRank < S.season.rank) S.stats.bestRank = S.season.rank;
  // медали за сезоны не могут превышать заработанные по очкам за всё время
  S.medals = int(d.medals, 0, 0, medalsAt(S.stats.earned));
  if (isObj(d.perks)) for (const p of PERKS) { const n = int(d.perks[p.id], 0, 0, p.costs.length); if (n) S.perks[p.id] = n; }
  if (isObj(d.ach)) for (const a of ACH) { const v = fin(d.ach[a.id], 0); if (v > 0) S.ach[a.id] = v; }
  if (isObj(d.comp)) {
    S.comp.cd = Math.min(COMP_CD, num(d.comp.cd, 0));
    if (isObj(d.comp.rec)) for (let i = 1; i <= TIERS.length; i++) {
      const r = d.comp.rec[i];
      if (!isObj(r)) continue;
      S.comp.rec[i] = { best: num(r.best, 0), place: int(r.place, 0, 0, 4), g: int(r.g, 0, 0, 1e9), s: int(r.s, 0, 0, 1e9), b: int(r.b, 0, 0, 1e9), n: int(r.n, 0, 0, 1e9) };
    }
  }
  // особые улучшения: если потрачено больше, чем есть медалей (испорченные данные) — снимаем с конца
  for (let guard = 0; medalFree(S) < 0 && guard < 100; guard++) {
    const p = PERKS.slice().reverse().find(x => perk(S, x.id) > 0);
    if (!p) break;
    S.perks[p.id]--; if (!S.perks[p.id]) delete S.perks[p.id];
    bad('особые улучшения');
  }
  if (isObj(d.ev)) {
    S.ev.next = clamp(num(d.ev.next, 45), 1, EV_MAX);
    S.ev.shake = clamp(num(d.ev.shake, 0), 0, 300);
    S.ev.drink = clamp(num(d.ev.drink, 0), 0, 300);
    const l = d.ev.live;
    if (isObj(l) && EVENTS.some(e => e.id === l.type)) {
      const left = clamp(num(l.left, 0), 0, 60);
      if (left > 0) S.ev.live = { type: l.type, left, life: clamp(num(l.life, EV_LIFE), 1, 60), x: clamp(num(l.x, 0.5), 0, 1), y: clamp(num(l.y, 0.5), 0, 1) };
    }
  }
  const D = derive(S);
  S.energy = clamp(num(d.energy, 0), 0, D.emax);
  S.t = num(d.t, 0);
  return S;
}
/* Перенос сохранения первой версии: {v:1, pts, lv:[7 уровней], energy, t} — очки, уровни и энергия те же. */
function fromV1(o, issues) {
  const S = newState();
  S.pts = num(o.pts, -1);
  if (S.pts < 0) { issues.push('очки'); S.pts = 0; }
  if (Array.isArray(o.lv)) OLD_IDS.forEach((id, i) => {
    const n = int(Number(o.lv[i]), 0, 0, BYID[id].max);
    if (n) S.lv[id] = n;
  });
  const D = derive(S);
  S.energy = clamp(num(o.energy, 0), 0, D.emax);
  S.t = num(o.t, 0);
  // заработано не меньше, чем есть сейчас + потрачено на улучшения (по ценам первой версии)
  const OLD = [[15, 1.6], [50, 1.7], [80, 1.5], [200, 2], [300, 1.8], [500, 2], [2000, 3]];
  let spent = 0;
  OLD_IDS.forEach((id, i) => { for (let k = 0; k < lvl(S, id); k++) spent += Math.floor(OLD[i][0] * Math.pow(OLD[i][1], k)); });
  S.season.earned = S.stats.earned = S.pts + spent;
  S.season.rank = rankOf(S.season.earned);
  S.stats.bestRank = S.season.rank;
  S.stats.buys = OLD_IDS.reduce((a, id) => a + lvl(S, id), 0);
  return S;
}
/* Разобрать строку сохранения. ok — данные целы (сумма сошлась), S — состояние (всегда валидное). */
function parse(str) {
  const issues = [];
  if (typeof str !== 'string' || !str) return { ok: false, empty: true, S: null, issues };
  let o;
  try { o = JSON.parse(str); } catch (e) { return { ok: false, S: null, issues: ['не JSON'] }; }
  if (!isObj(o)) return { ok: false, S: null, issues: ['не объект'] };
  if (o.v === 1) { const S = fromV1(o, issues); return { ok: true, v: 1, S, issues }; }
  if (o.v === 2 && isObj(o.d)) {
    const sumOk = o.sum === hash(JSON.stringify(o.d));
    const S = fromData(o.d, issues);
    if (!sumOk) issues.unshift('контрольная сумма');
    return { ok: sumOk && !issues.length, v: 2, S, issues };
  }
  return { ok: false, S: null, issues: ['неизвестная версия'] };
}
/* Загрузка с восстановлением: основное → резервная копия → по полям → новая игра. */
function load(main, bak) {
  const a = parse(main);
  if (a.ok) return { S: a.S, from: a.v === 1 ? 'v1' : 'main', issues: [] };
  if (a.empty && !bak) return { S: newState(), from: 'new', issues: [] };
  const b = parse(bak);
  if (b.ok && (!a.S || !a.ok)) return { S: b.S, from: 'bak', issues: a.issues.length ? a.issues : ['основное сохранение испорчено'] };
  if (a.S) return { S: a.S, from: 'repaired', issues: a.issues };
  if (b.S) return { S: b.S, from: 'bak-repaired', issues: b.issues };
  return { S: newState(), from: a.empty ? 'new' : 'reset', issues: a.issues };
}

/* ═══ Формат чисел ═══
 * short: 1 250 · 12,5K · 4,5M · 1,2B · … (дальше — 1,2e45); full: 1 234 567 (до 10^15); sci: 1,23e6. */
const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
const comma = s => s.replace('.', ',');
function sci(n) {
  const e = Math.floor(Math.log10(n));
  let m = Math.floor(n / Math.pow(10, e) * 100 * (1 + 1e-12)) / 100;   // запас на погрешность деления
  if (m >= 10) return sci(Math.pow(10, e + 1));
  return comma(String(m)) + 'e' + e;
}
const group = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
function fmt(n, mode, dec) {
  n = Number(n);
  if (!Number.isFinite(n) || n < 0) n = 0;
  if (n < 1000 && dec && n % 1 !== 0) {
    const v = Math.floor(n * 10) / 10;
    return v % 1 ? comma(v.toFixed(1)) : group(v);
  }
  if (n < 1e4) return group(n);
  if (mode === 'sci') return sci(n);
  if (mode === 'full') return n < 1e15 ? group(n) : sci(n);
  let i = 0;
  while (n >= 1000 && i < SUF.length - 1) { n /= 1000; i++; }
  if (n >= 1000) return sci(n * Math.pow(1000, i));
  const s = n >= 100 ? String(Math.floor(n * (1 + 1e-12))) : comma(String(Math.floor(n * 10 * (1 + 1e-12)) / 10));
  return s + SUF[i];
}
/* длительность: 45 с · 3 мин 05 с · 2 ч 14 мин · 3 д 4 ч */
function dur(sec) {
  sec = Math.max(0, Math.floor(sec));
  if (sec < 60) return sec + ' с';
  const m = Math.floor(sec / 60), s = sec % 60;
  if (m < 60) return m + ' мин' + (s ? ' ' + String(s).padStart(2, '0') + ' с' : '');
  const h = Math.floor(m / 60), mm = m % 60;
  if (h < 24) return h + ' ч' + (mm ? ' ' + mm + ' мин' : '');
  const d = Math.floor(h / 24);
  return d + ' д' + (h % 24 ? ' ' + (h % 24) + ' ч' : '');
}
const plural = (n, a, b, c) => { n = Math.abs(Math.floor(n)); const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };

return {
  TICK, MAXV, TAP_MAX, TAP_WIN, E_BASE, E_TAP, E_DECAY, OFF_RATE, OFF_CAP_H, OFF_SHOW, CLOCK_FIX, EV_MIN, EV_MAX, EV_LIFE,
  COMP_CD, COMP_COUNT, MEDAL_K, MEDAL_P, MEDAL_VAL, RANK_VAL, ACH_VAL, MILES,
  BRANCHES, UPG, BYID, OLD_IDS, RANKS, PERKS, PERK, EVENTS, TIERS, ACH, ACHID,
  rng, newState, lvl, perk, mile, nextMile, rankOf, medalsAt, compMedals, medalTotal, perkSpent, medalFree, achCount,
  TEAM, unlocked, derive, energyBonus, incomeMult, tapMult, tapValue, price, costN, maxAffordable, plan, buy, preview,
  add, promote, limiter, tap, step, nextEventIn, spawnEvent, catchEvent, offline, touch,
  seasonInfo, newSeason, buyPerk, tierOpen, compSetup, rivalAt, compPlace, compFinish, compAbandon, checkAch,
  hash, toData, serialize, fromData, fromV1, parse, load, fmt, sci, dur, plural
};
})();
