'use strict';
const $ = id => document.getElementById(id);
/* ═══ ЯДРО: правила и экономика (без DOM) ═══
 * Всё время — по внутренним часам S.clock (мс): они идут от Date.now(), но не назад, поэтому перевод часов
 * телефона не ломает рост. Функции возвращают { ok, … } или { ok: false, why } и ничего не рисуют. */
const N = 24, CH = 6, CN = 4;                              // поле 24×24 клетки = 4×4 участка по 6×6
const MIN = 60000, SLOT = 15 * MIN, HOT = 20 * MIN;
const CROPS = {
  wheat:  { n: 'Пшеница',   lvl: 1,  t: .6,  cost: 1,  y: 2, xp: 1 },
  corn:   { n: 'Кукуруза',  lvl: 2,  t: 1.5, cost: 2,  y: 2, xp: 2 },
  carrot: { n: 'Морковь',   lvl: 3,  t: 3,   cost: 3,  y: 2, xp: 3 },
  potato: { n: 'Картофель', lvl: 5,  t: 6,   cost: 6,  y: 3, xp: 5 },
  tomato: { n: 'Помидор',   lvl: 7,  t: 10,  cost: 9,  y: 3, xp: 7 },
  sunfl:  { n: 'Подсолнух', lvl: 8,  t: 8,   cost: 8,  y: 3, xp: 6 },
  straw:  { n: 'Клубника',  lvl: 10, t: 16,  cost: 14, y: 3, xp: 9 },
  cabb:   { n: 'Капуста',   lvl: 12, t: 24,  cost: 18, y: 3, xp: 12 },
  pump:   { n: 'Тыква',     lvl: 14, t: 45,  cost: 26, y: 2, xp: 18 },
  grape:  { n: 'Виноград',  lvl: 17, t: 70,  cost: 36, y: 3, xp: 24 }
};
// товары: n — название, p — базовая цена, ic — значок (эмодзи или «m:модель:цвет» — рисует игра), vol — ёмкость рынка
const ITEMS = {
  wheat: { p: 3, ic: '🌾', vol: 60 }, corn: { p: 5, ic: '🌽', vol: 50 }, carrot: { p: 8, ic: '🥕', vol: 45 }, potato: { p: 10, ic: '🥔', vol: 45 },
  tomato: { p: 14, ic: '🍅', vol: 40 }, sunfl: { p: 13, ic: '🌻', vol: 40 }, straw: { p: 21, ic: '🍓', vol: 36 }, cabb: { p: 27, ic: '🥬', vol: 34 },
  pump: { p: 60, ic: '🎃', vol: 20 }, grape: { p: 62, ic: '🍇', vol: 26 },
  apple: { n: 'Яблоки', p: 12, ic: '🍎', vol: 36 }, apri: { n: 'Урюк', p: 24, ic: '🍑', vol: 30 }, cherry: { n: 'Вишня', p: 30, ic: '🍒', vol: 30 }, nut: { n: 'Грецкий орех', p: 52, ic: '🌰', vol: 26 },
  egg: { n: 'Яйца', p: 11, ic: '🥚', vol: 36 }, milk: { n: 'Молоко', p: 26, ic: '🥛', vol: 30 }, wool: { n: 'Шерсть', p: 44, ic: 'm:wool', vol: 24 },
  mare: { n: 'Кобылье молоко', p: 84, ic: 'm:jug', vol: 18 }, honey: { n: 'Мёд', p: 32, ic: '🍯', vol: 26 },
  compost: { n: 'Компост', p: 5, ic: 'm:sack:7a5230', vol: 40 }, feed: { n: 'Корм', p: 5, ic: 'm:sack:d9b25c', vol: 50 }, flour: { n: 'Мука', p: 13, ic: 'm:sack:f4efe2', vol: 30 },
  bread: { n: 'Хлеб', p: 54, ic: '🍞', vol: 16 }, pie: { n: 'Яблочный пирог', p: 124, ic: '🥧', vol: 13 }, boor: { n: 'Боорсоки', p: 148, ic: 'm:boor', vol: 13 }, samsa: { n: 'Самса с тыквой', p: 208, ic: '🥟', vol: 12 },
  butter: { n: 'Масло', p: 70, ic: '🧈', vol: 15 }, cheese: { n: 'Сыр', p: 108, ic: '🧀', vol: 14 }, ice: { n: 'Каймак с клубникой', p: 130, ic: '🍨', vol: 13 }, kumis: { n: 'Кумыс', p: 235, ic: 'm:bowl', vol: 11 },
  oil: { n: 'Масло из семечек', p: 58, ic: 'm:bottle:f0b429', vol: 15 }, ajuice: { n: 'Яблочный сок', p: 52, ic: '🧃', vol: 16 }, gjuice: { n: 'Виноградный сок', p: 245, ic: 'm:bottle:7b3fa0', vol: 11 },
  salad: { n: 'Салат', p: 138, ic: '🥗', vol: 13 }, jam: { n: 'Клубничное варенье', p: 134, ic: 'm:jar:e0304a', vol: 13 }, borsch: { n: 'Шорпо', p: 112, ic: '🍲', vol: 13 },
  lagman: { n: 'Лагман', p: 142, ic: '🍜', vol: 12 }, kompot: { n: 'Компот', p: 225, ic: 'm:jar:f08a3c', vol: 11 }, chak: { n: 'Чак-чак', p: 325, ic: 'm:chak', vol: 10 },
  yarn: { n: 'Пряжа', p: 122, ic: '🧶', vol: 12 }, felt: { n: 'Войлок', p: 185, ic: 'm:felt', vol: 12 }, rug: { n: 'Шырдак', p: 560, ic: 'm:rug', vol: 8 }
};
for (const k in CROPS) ITEMS[k].n = CROPS[k].n;
// рецепты: at — мастерская, in — сырьё, out — сколько выходит, t — минут
const RECIPES = {
  feed:   { at: 'mill', lvl: 3, in: { wheat: 2, corn: 1 }, out: 3, t: .5 },   flour: { at: 'mill', lvl: 3, in: { wheat: 3 }, out: 1, t: 1 },
  bread:  { at: 'bakery', lvl: 4, in: { flour: 2, egg: 1 }, out: 1, t: 2 },   pie: { at: 'bakery', lvl: 6, in: { flour: 2, egg: 2, apple: 3 }, out: 1, t: 5 },
  boor:   { at: 'bakery', lvl: 9, in: { flour: 2, milk: 1, oil: 1 }, out: 1, t: 6 }, samsa: { at: 'bakery', lvl: 15, in: { flour: 2, pump: 1, oil: 1 }, out: 1, t: 10 },
  butter: { at: 'dairy', lvl: 7, in: { milk: 2 }, out: 1, t: 4 },              cheese: { at: 'dairy', lvl: 8, in: { milk: 3 }, out: 1, t: 8 },
  ice:    { at: 'dairy', lvl: 11, in: { straw: 2, milk: 2 }, out: 1, t: 8 },   kumis: { at: 'dairy', lvl: 17, in: { mare: 2 }, out: 1, t: 14 },
  oil:    { at: 'press', lvl: 8, in: { sunfl: 3 }, out: 1, t: 4 },             ajuice: { at: 'press', lvl: 8, in: { apple: 3 }, out: 1, t: 4 },
  gjuice: { at: 'press', lvl: 17, in: { grape: 3 }, out: 1, t: 12 },
  salad:  { at: 'kitchen', lvl: 10, in: { tomato: 2, carrot: 2, oil: 1 }, out: 1, t: 5 }, jam: { at: 'kitchen', lvl: 11, in: { straw: 3, honey: 1 }, out: 1, t: 8 },
  borsch: { at: 'kitchen', lvl: 12, in: { cabb: 1, potato: 2, carrot: 2, tomato: 1 }, out: 1, t: 8 }, lagman: { at: 'kitchen', lvl: 13, in: { flour: 2, egg: 2, tomato: 2, cabb: 1 }, out: 1, t: 9 },
  kompot: { at: 'kitchen', lvl: 14, in: { apri: 3, cherry: 2, honey: 1 }, out: 1, t: 10 }, chak: { at: 'kitchen', lvl: 19, in: { flour: 2, egg: 2, honey: 2, nut: 2 }, out: 1, t: 18 },
  yarn:   { at: 'loom', lvl: 12, in: { wool: 2 }, out: 1, t: 7 },              felt: { at: 'loom', lvl: 13, in: { wool: 3 }, out: 1, t: 10 },
  rug:    { at: 'loom', lvl: 15, in: { yarn: 2, felt: 1 }, out: 1, t: 25 }
};
// что можно поставить: g — раздел магазина, s — сторона в клетках, cost, lvl, b — красота
const KINDS = {
  bed:    { n: 'Грядка', g: 'field', s: 1, lvl: 1, cost: 0, d: 'Здесь растут овощи и злаки' },
  apple_t:  { n: 'Яблоня', g: 'field', s: 1, lvl: 4, cost: 120, tree: 'apple', t: 8, y: 3, xp: 5, b: 1, d: 'Плодоносит снова и снова' },
  apri_t:   { n: 'Урюк', g: 'field', s: 1, lvl: 9, cost: 420, tree: 'apri', t: 20, y: 3, xp: 9, b: 1, d: 'Плодоносит снова и снова' },
  cherry_t: { n: 'Вишня', g: 'field', s: 1, lvl: 13, cost: 850, tree: 'cherry', t: 30, y: 4, xp: 14, b: 2, d: 'Плодоносит снова и снова' },
  nut_t:    { n: 'Грецкий орех', g: 'field', s: 1, lvl: 18, cost: 2200, tree: 'nut', t: 90, y: 5, xp: 30, b: 2, d: 'Растёт медленно, ценится высоко' },
  sprink: { n: 'Чигирь', g: 'field', s: 1, lvl: 6, cost: 350, d: 'Водяное колесо: само поливает 5×5 клеток вокруг' },
  coop:   { n: 'Курятник', g: 'animal', s: 3, lvl: 2, cost: 60, pen: 'hen', d: 'Куры несут яйца' },
  cows:   { n: 'Загон для коров', g: 'animal', s: 3, lvl: 6, cost: 650, pen: 'cow', d: 'Коровы дают молоко' },
  hive:   { n: 'Улей', g: 'animal', s: 1, lvl: 8, cost: 450, tree: 'honey', t: 14, y: 2, xp: 8, b: 1, d: 'Мёд без корма. Цветы и подсолнухи рядом (5×5) дают +1' },
  sheep:  { n: 'Кошара', g: 'animal', s: 3, lvl: 11, cost: 2400, pen: 'sheep', d: 'Овцы дают шерсть' },
  stable: { n: 'Загон для кобылиц', g: 'animal', s: 3, lvl: 16, cost: 7500, pen: 'horse', d: 'Кобылье молоко для кумыса' },
  mill:   { n: 'Мельница-тегирмен', g: 'work', s: 2, lvl: 3, cost: 120, fac: 1, d: 'Корм и мука' },
  bakery: { n: 'Юрта пекаря', g: 'work', s: 2, lvl: 4, cost: 280, fac: 1, d: 'Тандыр: хлеб, пироги, боорсоки' },
  dairy:  { n: 'Молочная юрта', g: 'work', s: 2, lvl: 7, cost: 950, fac: 1, d: 'Масло, сыр, каймак, кумыс' },
  press:  { n: 'Маслобойня', g: 'work', s: 2, lvl: 8, cost: 1100, fac: 1, d: 'Масло из семечек и соки' },
  kitchen:{ n: 'Юрта-ашкана', g: 'work', s: 2, lvl: 10, cost: 2600, fac: 1, d: 'Казан на огне: шорпо, лагман, варенье' },
  loom:   { n: 'Юрта мастерицы', g: 'work', s: 2, lvl: 12, cost: 4200, fac: 1, d: 'Пряжа, войлок, шырдаки' },
  path:   { n: 'Дорожка', g: 'decor', s: 1, lvl: 1, cost: 4, b: .2 },
  fence:  { n: 'Плетень', g: 'decor', s: 1, lvl: 1, cost: 6, b: .3 },
  flowers:{ n: 'Клумба', g: 'decor', s: 1, lvl: 2, cost: 25, b: 1 },
  tub:    { n: 'Бочка с цветами', g: 'decor', s: 1, lvl: 3, cost: 45, b: 1.5 },
  bush:   { n: 'Куст роз', g: 'decor', s: 1, lvl: 4, cost: 60, b: 2 },
  hay:    { n: 'Стог сена', g: 'decor', s: 1, lvl: 5, cost: 80, b: 2 },
  scare:  { n: 'Пугало', g: 'decor', s: 1, lvl: 5, cost: 110, b: 3 },
  bench:  { n: 'Лавка с войлоком', g: 'decor', s: 1, lvl: 6, cost: 140, b: 3 },
  sign:   { n: 'Указатель', g: 'decor', s: 1, lvl: 6, cost: 120, b: 3 },
  lamp:   { n: 'Светильник', g: 'decor', s: 1, lvl: 7, cost: 220, b: 4 },
  fir:    { n: 'Тянь-шаньская ель', g: 'decor', s: 1, lvl: 7, cost: 180, b: 3 },
  garl:   { n: 'Флажки с огоньками', g: 'decor', s: 1, lvl: 8, cost: 260, b: 4 },
  well:   { n: 'Колодец-журавль', g: 'decor', s: 1, lvl: 9, cost: 480, b: 7 },
  arch:   { n: 'Резные ворота', g: 'decor', s: 1, lvl: 10, cost: 620, b: 8 },
  pond:   { n: 'Пруд', g: 'decor', s: 2, lvl: 11, cost: 1500, b: 14 },
  wagon:  { n: 'Арба с цветами', g: 'decor', s: 2, lvl: 12, cost: 1900, b: 16 },
  swing:  { n: 'Алтыбакан', g: 'decor', s: 2, lvl: 13, cost: 2400, b: 18 },
  gazebo: { n: 'Топчан под навесом', g: 'decor', s: 2, lvl: 14, cost: 3600, b: 25 },
  yurt:   { n: 'Белая юрта', g: 'decor', s: 3, lvl: 15, cost: 6500, b: 40 },
  fount:  { n: 'Родник', g: 'decor', s: 2, lvl: 18, cost: 9500, b: 45 },
  shyrdak:{ n: 'Расстеленный шырдак', g: 'decor', s: 1, lvl: 3, cost: 40, b: 1.5 },
  mama:   { n: 'Коновязь', g: 'decor', s: 1, lvl: 4, cost: 70, b: 2 },
  kazan:  { n: 'Казан на очаге', g: 'decor', s: 1, lvl: 5, cost: 130, b: 3 },
  tug:    { n: 'Стяг с конским хвостом', g: 'decor', s: 1, lvl: 7, cost: 200, b: 3.5 },
  saba:   { n: 'Саба с кумысом', g: 'decor', s: 1, lvl: 9, cost: 420, b: 6 },
  balbal: { n: 'Балбал', g: 'decor', s: 1, lvl: 10, cost: 560, b: 7.5 },
  yurt_b: { n: 'Походная юрта', g: 'decor', s: 2, lvl: 11, cost: 1400, b: 14 },
  tunduk: { n: 'Тундук', g: 'decor', s: 1, lvl: 12, cost: 900, b: 11 },
  tuur:   { n: 'Беркут на насесте', g: 'decor', s: 1, lvl: 14, cost: 1300, b: 14 },
  camel_d:{ n: 'Верблюд на отдыхе', g: 'decor', s: 2, lvl: 16, cost: 5200, b: 32 },
  yurt_k: { n: 'Ханская юрта', g: 'decor', s: 3, lvl: 21, cost: 26000, b: 90 },
  house:  { n: 'Боз үй', s: 3, fixed: 1 }, barn: { n: 'Амбар', s: 3, fixed: 1 }, stall: { n: 'Базар', s: 2, fixed: 1 }, board: { n: 'Доска заказов', s: 1, fixed: 1 }
};
const PENS = {
  hen:   { n: 'Курица', cost: 20, item: 'egg', t: 2, xp: 2, k: 'Куры' },      cow: { n: 'Корова', cost: 180, item: 'milk', t: 9, xp: 5, k: 'Коровы' },
  sheep: { n: 'Овца', cost: 420, item: 'wool', t: 18, xp: 9, k: 'Овцы' },     horse: { n: 'Кобыла', cost: 1200, item: 'mare', t: 35, xp: 16, k: 'Лошади' }
};
const PEN_CAP = [0, 3, 5, 8], FAC_SLOTS = [0, 2, 3, 5], SPEED = [0, 1, .8, .62];
const LAND_COST = [250, 600, 1200, 2200, 3800, 6000, 9000, 13000, 18000, 25000, 34000, 45000], LAND_LVL = [3, 5, 7, 9, 10, 12, 13, 15, 16, 18, 19, 20];
const HOUSE = [null, null, { cost: 700, lvl: 6 }, { cost: 5000, lvl: 12 }, { cost: 20000, lvl: 18 }];
const FOLK = [['👵', 'Бабушка Сайра'], ['👨‍🍳', 'Ашпозчу Марат'], ['🧕', 'Айгуль-эже'], ['👴', 'Аксакал Бакыт'], ['⚒️', 'Темир-уста, кузнец'], ['🌿', 'Лекарь Нурлан'], ['🧒', 'Пастушок Азат'], ['🏹', 'Мерген Эрмек'], ['👩‍🌾', 'Соседка Гүля'], ['🪕', 'Акын Жеңиш'], ['🐫', 'Караван из Ферганы'], ['⛺', 'Айыл Ала-Тоо']];
/** Соседи и купец. x, z — где стоят (за краем поля); give / want — что меняют и что берут; like — любимые подарки; perk — помощь раз в день фермы, need — с какой дружбы. */
const NPCS = {
  aksakal: { e: '👴', n: 'Аксакал Бакыт', d: 'мудрый старец', x: 13.6, z: 24.9, ry: 1.57, give: ['honey', 'apple', 'nut'], want: ['bread', 'kumis', 'butter', 'borsch', 'wheat'], like: ['kumis', 'boor', 'honey', 'bread'], perk: { n: 'Попросить бата', d: 'Благословение: опыт сразу', need: 0 },
    say: ['«Ырыс алды — ынтымак»: счастье начинается с согласия. Помогай соседям, и они помогут тебе.', '«Жери байдын эли бай»: у кого богата земля, у того богат и народ. Береги свои грядки.', 'Балбалы у дороги помнят наших предков. Проезжая мимо, путник склоняет голову.', 'Тундук видит небо, очаг греет землю. Пока цел тундук, жив и дом.', 'Поливай посевы утром, а базар проверяй вечером: цены там меняются.'] },
  apa: { e: '👵', n: 'Сайра-апа', d: 'мастерица шырдаков', x: 6.5, z: 24.9, ry: 1.57, give: ['yarn', 'felt', 'egg', 'bread'], want: ['wool', 'milk', 'flour', 'egg', 'carrot'], like: ['wool', 'yarn', 'ice', 'jam', 'milk'], perk: { n: 'Попросить полить', d: 'Польёт все грядки', need: 1 },
    say: ['Кочкор мүйүз, бараний рог, — узор достатка. Я вплетаю его в каждый шырдак.', '«Эмгектин наны — таттуу»: хлеб, добытый трудом, сладок.', 'Шырдак шьют вдвоём: одна кроит узор, другая стегает. Вот и вся дружба.', 'Боз үй ставят женщины, а разбирают за один казан чая.', 'Принеси шерсти, а я отдам войлоком: так все останутся довольны.'] },
  merch: { e: '🐫', n: 'Купец Юсуф', d: 'караван из Кашгара', x: 18.5, z: 24.9, ry: 1.57, give: ['nut', 'apri', 'cherry', 'grape', 'oil', 'cheese', 'gjuice', 'rug', 'honey'], want: null, like: ['rug', 'kumis', 'felt', 'cheese'], perk: { n: 'Развязать другие тюки', d: 'Новые предложения сразу', need: 0 },
    say: ['Мой караван идёт по Великому шёлковому пути. Два дня до перевала, и снова в дорогу.', '«Сыйга — сый, сырга — бал»: на уважение отвечают уважением.', 'В Кашгаре за хороший шырдак дают двух верблюдов. Я дам чуть меньше.', 'Верблюд пьёт раз в неделю, а купец торгуется каждый день.', 'Дорога длинная, товар лёгкий, кошелёк тяжёлый. Помоги облегчить!'] },
  herder: { e: '🐑', n: 'Чабан Азат', d: 'пасёт отары на джайлоо', x: -1.5, z: 9.5, ry: 0, give: ['wool', 'milk', 'compost', 'mare', 'feed'], want: ['bread', 'wheat', 'corn', 'potato', 'cheese', 'samsa'], like: ['bread', 'samsa', 'lagman', 'cheese', 'boor'], perk: { n: 'Попросить накормить скот', d: 'Накормит животных без корма', need: 1 },
    say: ['«Ат — адамдын канаты»: конь — крылья человека.', 'Летом отары на джайлоо, зимой на кыштоо. Так кочевали наши отцы.', 'Собака у тебя добрая. Моя волка от овцы за версту отличит.', 'Сена накоси вдоволь: зима в горах длинная.', 'Кобылиц доят летом, и тогда в каждой юрте шумит саба с кумысом.'] },
  smith: { e: '⚒️', n: 'Темир-уста', d: 'кузнец', x: 25.3, z: 9.5, ry: 3.14, give: null, want: ['bread', 'borsch', 'lagman', 'butter', 'potato', 'tomato', 'corn'], like: ['borsch', 'lagman', 'samsa', 'kumis'], perk: { n: 'Попросить помочь в юртах', d: 'Начатая работа мастерских — вдвое быстрее', need: 2 },
    say: ['Железо куют, пока горячо, а торгуются, пока спокойны.', 'Подкова, стремя, нож: без кузнеца кочевье не тронется с места.', 'Дай мне горячей шорпо, и я расплачусь звонкой монетой.', 'Молот любит ровную руку. Грядка, думаю, тоже.', 'Хороший казан служит трём поколениям. Мой — уже четвёртому.'] },
  akyn: { e: '🪕', n: 'Акын Жеңиш', d: 'поёт под комуз', x: 12, z: -1.4, ry: -1.57, give: ['apple', 'straw', 'apri', 'flour'], want: ['kumis', 'boor', 'honey', 'pie', 'bread', 'straw', 'sunfl'], like: ['kumis', 'boor', 'honey', 'chak'], perk: { n: 'Попросить спеть', d: '10 минут заказы дороже на 10 %', need: 1 },
    say: ['Три струны у комуза, а песен — не счесть.', '«Манас» поют от заката до рассвета, и всё равно не допевают до конца.', 'Слышал я, твой айыл хвалят за рекой. Сложу об этом песню.', 'Акын без кумыса — что комуз без струн!', 'Кочевье уходит, а песня остаётся у очага.'] }
};
const HEARTS = [0, 4, 10, 20, 35, 55], DAY = 24 * MIN;      // очки дружбы для 0…5 сердец; день фермы
const TURNS = k => !['bed', 'path', 'fence', 'flowers', 'tub', 'bush', 'sprink', 'lamp', 'fir', 'well', 'pond', 'fount', 'shyrdak', 'kazan', 'tug', 'tunduk'].includes(k) && (!KINDS[k].tree || k === 'hive');      // что имеет перёд и может повернуться
const OPEN = { bed: 1, path: 1, flowers: 1, arch: 1, garl: 1, shyrdak: 1 };      // по чему и подо что можно пройти
const MAX_LVL = 30;
const lvlNeed = l => Math.round(17 * Math.pow(l, 1.9) + 4 * l);     // опыта от уровня l до l + 1
const xpAt = (() => { const a = [0, 0]; for (let l = 1; l < MAX_LVL; l++) a[l + 1] = a[l] + lvlNeed(l); return a; })();
const barnCap = l => 50 + 30 * (l - 1), barnCost = l => Math.round(60 * Math.pow(1.55, l - 1) / 10) * 10, BARN_MAX = 20;
const bedMax = l => 6 + 3 * l, bedCost = n => 3 + n * 2;
const chunkOf = (x, z) => Math.floor(z / CH) * CN + Math.floor(x / CH);
const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return ((h ^ h >>> 16) >>> 0) / 4294967296; };

// ── задания: цепочка обучения и целей; c(S, F) → [сделано, нужно]
const Q = (t, c, coins, xp, go) => ({ t, c, coins, xp, go });
const cnt = (o, k) => o[k] || 0;
const QUESTS = [
  Q('Собери 4 созревшие грядки', S => [S.st.beds, 4], 10, 5, 'ready'), Q('Посади пшеницу на 4 грядках', S => [cnt(S.st.planted, 'wheat'), 4], 10, 5, 'empty'),
  Q('Полей 3 грядки: растёт быстрее', S => [S.st.water, 3], 10, 5, 'dry'), Q('Выполни заказ с доски', S => [S.st.orders, 1], 20, 8, 'board'),
  Q('Построй курятник', S => [cnt(S.st.built, 'coop'), 1], 30, 10, 'shop'), Q('Посели двух кур', S => [cnt(S.st.animals, 'hen'), 2], 20, 10, 'coop'),
  Q('Покорми кур и собери 4 яйца', S => [cnt(S.st.got, 'egg'), 4], 25, 12, 'coop'), Q('Продай на базаре 10 товаров', S => [S.st.sold, 10], 30, 10, 'stall'),
  Q('Поставь мельницу', S => [cnt(S.st.built, 'mill'), 1], 50, 15, 'shop'), Q('Смели корм: 6 мешков', S => [cnt(S.st.got, 'feed'), 6], 40, 15, 'mill'),
  Q('Сделай 10 грядок', (S, F) => [F.count('bed'), 10], 40, 15, 'shop'), Q('Поставь юрту пекаря', S => [cnt(S.st.built, 'bakery'), 1], 80, 20, 'shop'),
  Q('Испеки 3 хлеба', S => [cnt(S.st.got, 'bread'), 3], 100, 25, 'bakery'), Q('Купи новый участок земли', S => [S.land.reduce((a, b) => a + b, 0) - 4, 1], 100, 30, 'land'),
  Q('Посади 2 яблони', S => [cnt(S.st.built, 'apple_t'), 2], 120, 30, 'shop'), Q('Расширь амбар до 3 уровня', S => [S.barn, 3], 120, 30, 'barn'),
  Q('Выполни 15 заказов', S => [S.st.orders, 15], 200, 50, 'board'), Q('Поставь загон и заведи 2 коров', S => [cnt(S.st.animals, 'cow'), 2], 250, 60, 'shop'),
  Q('Доведи красоту айыла до 15', (S, F) => [Math.floor(F.beauty()), 15], 250, 60, 'shop'), Q('Улучши любую постройку', S => [S.st.ups, 1], 250, 60, null),
  Q('Поставь чигирь', S => [cnt(S.st.built, 'sprink'), 1], 250, 60, 'shop'), Q('Сделай 5 головок сыра', S => [cnt(S.st.got, 'cheese'), 5], 400, 90, 'dairy'),
  Q('Собери 6 банок мёда', S => [cnt(S.st.got, 'honey'), 6], 400, 90, 'hive'), Q('Нажарь 5 порций боорсоков', S => [cnt(S.st.got, 'boor'), 5], 600, 120, 'bakery'),
  Q('Выполни 50 заказов', S => [S.st.orders, 50], 1000, 200, 'board'), Q('Свари 5 чаш шорпо', S => [cnt(S.st.got, 'borsch'), 5], 1000, 200, 'kitchen'),
  Q('Заведи 4 овцы', S => [cnt(S.st.animals, 'sheep'), 4], 1200, 220, 'sheep'), Q('Сотки 2 шырдака', S => [cnt(S.st.got, 'rug'), 2], 2000, 300, 'loom'),
  Q('Поставь белую юрту', S => [cnt(S.st.built, 'yurt'), 1], 2500, 400, 'shop'), Q('Приготовь 6 пиал кумыса', S => [cnt(S.st.got, 'kumis'), 6], 3000, 500, 'dairy'),
  Q('Купи всю землю', S => [S.land.reduce((a, b) => a + b, 0), 16], 10000, 1500, 'land'), Q('Заработай 250 000 монет', S => [S.st.earned, 250000], 20000, 2500, null)
];

function newState(seed) {
  const S = { v: 1, seed: (seed || 1) >>> 0, clock: 8 * MIN, coins: 60, xp: 0, barn: 1, house: 1, nid: 1, land: Array(16).fill(0), objs: [], inv: { wheat: 4, feed: 6 },
    press: {}, orders: [], quest: 0, day: null, led: [], npc: {}, song: 0, plan: [], st: { beds: 0, water: 0, orders: 0, sold: 0, ups: 0, earned: 0, spent: 0, planted: {}, built: {}, animals: {}, got: {}, play: 0, trades: 0 } };
  for (const c of [5, 6, 9, 10]) S.land[c] = 1;
  const F = farm(S), put = (k, x, z, e) => S.objs.push(Object.assign({ id: S.nid++, k, x, z }, F.fresh(k), e));
  put('house', 7, 7); put('barn', 14, 7); put('stall', 11, 7); put('board', 11, 10);
  for (let i = 0; i < 6; i++) put('bed', 9 + i % 3, 12 + (i / 3 | 0), i < 4 ? { c: 'wheat', s: 0, e: S.clock, w: 1 } : null);
  for (const [x, z] of [[10, 9], [11, 9], [12, 9], [13, 9], [12, 10], [12, 11]]) put('path', x, z);
  put('flowers', 6, 10); put('flowers', 9, 10);
  S.orders = [{ who: 8, need: { wheat: 6 }, coins: 30, xp: 6 }, { at: S.clock + MIN }, { at: S.clock + 3 * MIN }];
  return S;
}

function farm(S) {
  const F = { S, ev: [] }, no = why => ({ ok: false, why }), yes = o => Object.assign({ ok: true }, o);
  let occ = null;                                          // занятость клеток: id постройки
  const rnd = () => { S.seed = (S.seed + 0x6D2B79F5) >>> 0; let t = S.seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const bump = (o, k, n) => { o[k] = (o[k] || 0) + n; };
  F.lvl = () => { let l = 1; while (l < MAX_LVL && S.xp >= xpAt[l + 1]) l++; return l; };
  F.byId = id => S.objs.find(o => o.id === id);
  F.count = k => S.objs.reduce((n, o) => n + (o.k === k), 0);
  F.grid = () => { if (!occ) { occ = new Int32Array(N * N); for (const o of S.objs) { const s = KINDS[o.k].s; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) occ[(o.z + b) * N + o.x + a] = o.id; } } return occ; };
  F.at = (x, z) => x < 0 || z < 0 || x >= N || z >= N ? null : F.byId(F.grid()[z * N + x]) || null;
  F.beauty = () => S.objs.reduce((n, o) => n + (KINDS[o.k].b || 0), (S.house - 1) * 10);
  F.bonus = () => Math.min(.25, F.beauty() * .0025);       // красота → надбавка к заказам
  F.used = () => { let n = 0; for (const k in S.inv) n += S.inv[k]; return n; };
  F.cap = () => barnCap(S.barn);
  F.space = () => F.cap() - F.used();
  F.slots = () => 3 + (F.lvl() >= 5) + (S.house - 1);
  // ── деньги и книга учёта: последние 7 дней фермы (день — 24 минуты часов фермы)
  F.today = () => Math.floor(S.clock / (24 * MIN));
  const book = (cat, n) => {
    const d = F.today(); let e = S.led[S.led.length - 1];
    if (!e || e.d !== d) { S.led.push(e = { d, i: {}, o: {} }); if (S.led.length > 7) S.led.shift(); }
    if (n >= 0) { bump(e.i, cat, n); S.st.earned += n; } else { bump(e.o, cat, -n); S.st.spent -= n; }
    S.coins += n;
  };
  const xp = n => {
    const a = F.lvl(); S.xp += n; const b = F.lvl();
    for (let l = a + 1; l <= b; l++) { const c = 15 * l; book('награды', c); F.ev.push({ t: 'lvl', l, c }); }
  };
  const got = (it, n) => { bump(S.inv, it, n); bump(S.st.got, it, n); goal('got', it, n); };
  const take = need => { for (const k in need) { S.inv[k] -= need[k]; if (S.inv[k] <= 0) delete S.inv[k]; } };
  F.has = need => { for (const k in need) if ((S.inv[k] || 0) < need[k]) return false; return true; };
  // ── погода: отрезки по 15 минут, одинаковы для всех видов
  F.weather = c => { const s = Math.floor((c === undefined ? S.clock : c) / SLOT); if (s < 1) return 'sun'; const h = hash(s, 77); return h < .2 ? 'rain' : h < .38 ? 'cloud' : 'sun'; };
  const wet = (o, at) => { if (o.w || !o.c) return; const left = o.e - at; if (left <= 0) return; o.w = 1; o.e = Math.round(at + left * .72); };
  F.sprinkled = o => S.objs.some(p => p.k === 'sprink' && Math.abs(p.x - o.x) <= 2 && Math.abs(p.z - o.z) <= 2);
  // ── время
  F.advance = ms => {
    if (!(ms > 0)) return; ms = Math.min(ms, 14 * 24 * 60 * MIN);
    const from = S.clock, to = from + ms; S.clock = to;
    const beds = S.objs.filter(o => o.k === 'bed' && o.c && !o.w && o.e > from);
    if (beds.length) for (let s = Math.floor(from / SLOT), i = 0; s * SLOT <= to && i < 400; s++, i++) if (F.weather(s * SLOT) === 'rain') for (const o of beds) wet(o, Math.max(from, s * SLOT));
    for (const k in S.press) { S.press[k] *= Math.exp(-ms / (9 * MIN)); if (S.press[k] < .01) delete S.press[k]; }
    while (S.orders.length < F.slots()) S.orders.push({ at: S.clock });
    S.orders.forEach((o, i) => { if (o.till && S.clock > o.till) S.orders[i] = o = { at: S.clock + MIN }; if (o.at !== undefined && S.clock >= o.at) S.orders[i] = F.makeOrder(); });
  };
  // ── стройка
  F.fresh = k => { const d = KINDS[k]; return d.pen ? { n: 0, l: 1, e: 0, f: 0 } : d.fac ? { l: 1, q: [] } : d.tree ? { s: S.clock, e: S.clock + d.t * MIN } : {}; };
  F.fits = (k, x, z, skip) => {
    const s = KINDS[k].s, g = F.grid(); if (x < 0 || z < 0 || x + s > N || z + s > N) return false;
    for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { const id = g[(z + b) * N + x + a]; if (!S.land[chunkOf(x + a, z + b)] || (id && id !== skip)) return false; }
    return true;
  };
  F.price = k => k === 'bed' ? bedCost(F.count('bed')) : KINDS[k].pen || KINDS[k].fac ? Math.round(KINDS[k].cost * Math.pow(2.2, F.count(k))) : KINDS[k].cost;
  F.canBuy = k => {
    const l = F.lvl(); if (l < KINDS[k].lvl) return no('Откроется на уровне ' + KINDS[k].lvl);
    if (k === 'bed' && F.count('bed') >= bedMax(l)) return no('Больше грядок — на уровне ' + (l + 1));
    if (S.coins < F.price(k)) return no('Не хватает монет: нужно ' + F.price(k));
    return yes();
  };
  F.build = (k, x, z) => {
    if (KINDS[k].fixed) return no('Нельзя'); const c = F.canBuy(k); if (!c.ok) return c; if (!F.fits(k, x, z)) return no('Здесь занято');
    const pr = F.price(k); book(KINDS[k].g === 'decor' ? 'украшения' : 'стройка', -pr);
    const o = Object.assign({ id: S.nid++, k, x, z }, F.fresh(k)); S.objs.push(o); occ = null; bump(S.st.built, k, 1); xp(Math.ceil(Math.pow(pr, .6) / 2)); return yes({ o });
  };
  F.move = (o, x, z) => { if (!F.fits(o.k, x, z, o.id)) return no('Здесь занято'); o.x = x; o.z = z; occ = null; return yes(); };
  /** Поворот постройки четвертями круга: только вид, на правила не влияет. */
  F.turn = (o, r) => { if (!TURNS(o.k)) return; r = (r % 4 + 4) % 4; if (r) o.r = r; else delete o.r; };
  F.refund = o => Math.floor((KINDS[o.k].cost || 0) * .5);
  F.remove = o => {
    if (KINDS[o.k].fixed) return no('Это снести нельзя'); if (o.c) return no('Сначала собери урожай'); if (o.q && o.q.length) return no('Сначала забери товары'); if (o.n && o.f) return no('Сначала собери продукцию');
    S.objs.splice(S.objs.indexOf(o), 1); occ = null; const r = F.refund(o) + (o.n ? Math.floor(PENS[KINDS[o.k].pen].cost * o.n * .5) : 0); if (r) book('продажа построек', r); return yes({ r });
  };
  F.landNext = () => { const n = S.land.reduce((a, b) => a + b, 0) - 4; return n >= 12 ? null : { cost: LAND_COST[n], lvl: LAND_LVL[n] }; };
  F.landNear = c => { const x = c % CN, z = c / CN | 0; return !S.land[c] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = x + a, Z = z + b; return X >= 0 && Z >= 0 && X < CN && Z < CN && S.land[Z * CN + X]; }); };
  F.buyLand = c => { const q = F.landNext(); if (!q || !F.landNear(c)) return no('Сначала купи соседний участок'); if (F.lvl() < q.lvl) return no('Откроется на уровне ' + q.lvl); if (S.coins < q.cost) return no('Не хватает монет: нужно ' + q.cost); book('земля', -q.cost); S.land[c] = 1; xp(20 + Math.round(q.cost / 60)); return yes(); };
  // ── грядки, деревья, ульи
  F.ready = o => o.c || KINDS[o.k].tree ? S.clock >= o.e : KINDS[o.k].pen ? o.f > 0 && S.clock >= o.e : o.q ? o.q.some(q => S.clock >= q.e) : false;
  F.stage = o => { if (S.clock >= o.e) return 3; const d = KINDS[o.k], T = (o.c ? CROPS[o.c].t : d.t) * MIN; return Math.max(0, Math.min(2, Math.floor((1 - (o.e - S.clock) / T) * 3))); };
  F.plant = (o, c) => {
    const d = CROPS[c]; if (o.k !== 'bed' || o.c) return no('Грядка занята'); if (F.lvl() < d.lvl) return no('Откроется на уровне ' + d.lvl); if (S.coins < d.cost) return no('Не хватает монет на семена');
    book('семена', -d.cost); o.c = c; o.s = S.clock; o.e = S.clock + d.t * MIN; o.w = 0; o.m = 0; bump(S.st.planted, c, 1); goal('plant', c, 1);
    if (F.weather() === 'rain' || F.sprinkled(o)) wet(o, S.clock); return yes();
  };
  F.water = o => { if (!o.c || F.ready(o)) return no('Поливать нечего'); if (o.w) return no('Уже полито'); wet(o, S.clock); S.st.water++; goal('water', '', 1); return yes(); };
  F.fert = o => { if (!o.c || F.ready(o)) return no('Удобрять нечего'); if (o.m) return no('Уже удобрено'); if (!S.inv.compost) return no('Нет компоста: его дают животные'); take({ compost: 1 }); o.m = 1; return yes(); };
  F.yieldOf = o => {
    if (o.c) return CROPS[o.c].y + (o.m ? 1 : 0); const d = KINDS[o.k];
    if (o.k === 'hive') return d.y + (S.objs.some(p => Math.abs(p.x - o.x) <= 2 && Math.abs(p.z - o.z) <= 2 && (p.k === 'flowers' || p.k === 'bush' || p.c === 'sunfl')) ? 1 : 0); return d.y;
  };
  F.harvest = o => {
    if (!F.ready(o) || o.q || KINDS[o.k].pen) return no('Ещё не созрело'); const n = F.yieldOf(o); if (F.space() < n) return no('Амбар полон');
    const it = o.c || KINDS[o.k].tree;
    if (o.c) { xp(CROPS[o.c].xp); S.st.beds++; o.c = null; o.w = o.m = 0; } else { xp(KINDS[o.k].xp); o.s = S.clock; o.e = S.clock + KINDS[o.k].t * MIN; }
    got(it, n); return yes({ it, n });
  };
  // ── животные
  F.penCap = o => PEN_CAP[o.l];
  F.animalCost = o => Math.round(PENS[KINDS[o.k].pen].cost * (1 + .25 * o.n));
  F.buyAnimal = o => { const p = PENS[KINDS[o.k].pen], c = F.animalCost(o); if (o.n >= F.penCap(o)) return no('Мест нет: улучши постройку'); if (S.coins < c) return no('Не хватает монет: нужно ' + c); book('животные', -c); o.n++; bump(S.st.animals, KINDS[o.k].pen, 1); return yes(); };
  F.feed = o => { const p = PENS[KINDS[o.k].pen]; if (!o.n) return no('Сначала посели животных'); if (o.f) return no('Уже накормлены'); if (!S.inv.feed) return no('Нет корма: смели на мельнице'); const n = Math.min(o.n, S.inv.feed); take({ feed: n }); o.f = n; o.s = S.clock; o.e = S.clock + p.t * MIN * SPEED[o.l]; return yes({ n }); };
  F.collect = o => {
    const p = PENS[KINDS[o.k].pen]; if (!o.f || S.clock < o.e) return no('Ещё не готово'); if (F.space() < o.f) return no('Амбар полон');
    const n = o.f; o.f = 0; got(p.item, n); xp(p.xp * n); let c = 0; for (let i = 0; i < n; i++) if (rnd() < .4) c++; c = Math.min(c, F.space()); if (c) got('compost', c); return yes({ it: p.item, n, c });
  };
  // ── мастерские: очередь, готовое ждёт на месте
  F.facSlots = o => FAC_SLOTS[o.l];
  F.craft = (o, r) => {
    const R = RECIPES[r]; if (!R || R.at !== o.k) return no('Здесь это не делают'); if (F.lvl() < R.lvl) return no('Откроется на уровне ' + R.lvl); if (o.q.length >= F.facSlots(o)) return no('Очередь занята');
    if (!F.has(R.in)) return no('Не хватает сырья'); take(R.in); const last = o.q.length ? o.q[o.q.length - 1].e : 0, s = Math.max(S.clock, last); o.q.push({ r, s, e: s + R.t * MIN * SPEED[o.l] }); return yes();
  };
  F.takeOut = o => {
    const out = []; let full = false;
    o.q = o.q.filter(q => { if (S.clock < q.e) return true; const n = RECIPES[q.r].out; if (F.space() < n) { full = true; return true; } got(q.r, n); xp(Math.max(1, Math.round(ITEMS[q.r].p * n / 9))); out.push({ it: q.r, n }); return false; });
    return out.length ? yes({ out, full }) : no(full ? 'Амбар полон' : 'Ещё не готово');
  };
  F.upCost = o => o.k === 'barn' ? (S.barn < BARN_MAX ? { cost: barnCost(S.barn), lvl: 1 } : null) : o.k === 'house' ? HOUSE[S.house + 1] || null
    : o.l && o.l < 3 ? { cost: Math.round(KINDS[o.k].cost * (o.l === 1 ? 2.2 : 6) / 10) * 10, lvl: KINDS[o.k].lvl + (o.l === 1 ? 2 : 6) } : null;
  F.upgrade = o => { const u = F.upCost(o); if (!u) return no('Улучшать дальше некуда'); if (F.lvl() < u.lvl) return no('Откроется на уровне ' + u.lvl); if (S.coins < u.cost) return no('Не хватает монет: нужно ' + u.cost); book('улучшения', -u.cost); if (o.k === 'barn') S.barn++; else { if (o.k === 'house') S.house++; else o.l++; S.st.ups++; } xp(Math.ceil(Math.pow(u.cost, .6) / 2)); return yes(); };
  // ── рынок: цена = база × настроение × спрос / (1 + давление продаж)
  F.hot = () => { const s = Math.floor(S.clock / HOT), a = F.can().filter(k => k !== 'compost' && k !== 'feed'); return a.length < 3 ? [] : [a[Math.floor(hash(s, 5) * a.length)], a[Math.floor(hash(s, 9) * a.length)]]; };
  F.mood = k => 1 + .15 * Math.sin(S.clock / (37 * MIN) * 6.283 + ITEMS[k].p * 1.7);
  F.rate = (k, hot) => F.mood(k) * ((hot || F.hot()).includes(k) ? 1.5 : 1) / (1 + (S.press[k] || 0));
  F.quote = (k, n) => { const m = F.rate(k) * (1 + (S.press[k] || 0)); let q = S.press[k] || 0, sum = 0; for (let i = 0; i < n; i++) { sum += ITEMS[k].p * m / (1 + q); q += 1 / ITEMS[k].vol; } return Math.max(n ? 1 : 0, Math.round(sum)); };
  F.sell = (k, n) => { n = Math.min(n | 0, S.inv[k] || 0); if (n < 1) return no('Нечего продавать'); const c = F.quote(k, n); take({ [k]: n }); S.press[k] = (S.press[k] || 0) + n / ITEMS[k].vol; book('рынок', c); S.st.sold += n; goal('sell', '', n); return yes({ c, n }); };
  F.buyPrice = (k, n) => Math.ceil(ITEMS[k].p * 3 * n);
  F.buy = (k, n) => { const c = F.buyPrice(k, n); if (!F.can().includes(k)) return no('Ещё не продаётся'); if (F.space() < n) return no('Амбар полон'); if (S.coins < c) return no('Не хватает монет: нужно ' + c); book('закупки', -c); bump(S.inv, k, n); return yes({ c }); };
  // ── что ферма умеет производить сейчас
  F.can = () => {
    const l = F.lvl(), own = new Set(S.objs.map(o => o.k)), a = new Set();
    for (const c in CROPS) if (CROPS[c].lvl <= l) a.add(c);
    for (const o of S.objs) { const d = KINDS[o.k]; if (d.tree) a.add(d.tree); if (d.pen && o.n) { a.add(PENS[d.pen].item); a.add('compost'); } }
    if (own.has('coop')) a.add('feed');
    for (let i = 0; i < 4; i++) for (const r in RECIPES) if (!a.has(r) || r === 'feed') { const R = RECIPES[r]; if (own.has(R.at) && R.lvl <= l && Object.keys(R.in).every(k => a.has(k))) a.add(r); }
    return [...a];
  };
  // ── заказы
  F.makeOrder = () => {
    const l = F.lvl(), all = F.can().filter(k => k !== 'compost' && k !== 'feed' && k !== 'flour'), need = {}, kinds = 1 + (rnd() < .55) + (l > 5 && rnd() < .4);
    const budget = (14 + 9 * Math.pow(l, 1.45)) * (.7 + rnd() * .7); let left = budget;
    for (let i = 0; i < kinds; i++) {
      const pool = all.filter(k => !need[k] && ITEMS[k].p <= left * 1.3); if (!pool.length) break;
      pool.sort((a, b) => ITEMS[b].p - ITEMS[a].p); const k = pool[Math.floor(Math.pow(rnd(), 1.35) * pool.length)];
      const n = Math.max(1, Math.min(CROPS[k] ? 5 + Math.round(l * .6) : 5, Math.round(left / (kinds - i) / ITEMS[k].p))); need[k] = n; left -= n * ITEMS[k].p;
    }
    if (!Object.keys(need).length) need.wheat = 4;
    let v = 0; for (const k in need) v += need[k] * ITEMS[k].p; const fast = l > 3 && rnd() < .18, who = Math.floor(rnd() * FOLK.length);
    const o = { who, need, coins: Math.round(v * (fast ? 2 : 1.45) + 4), xp: Math.max(3, Math.round(v / 5)) }; if (fast) o.till = S.clock + 20 * MIN; return o;
  };
  F.orderPay = o => Math.round(o.coins * (1 + F.bonus()) * (S.song > S.clock ? 1.1 : 1));
  F.fill = i => { const o = S.orders[i]; if (!o || !o.need) return no('Заказа нет'); if (!F.has(o.need)) return no('Не всё собрано'); take(o.need); const c = F.orderPay(o); book('заказы', c); S.st.orders++; goal('order', '', 1); S.orders[i] = { at: S.clock + 20000 }; xp(o.xp); return yes({ c, xp: o.xp }); };
  F.drop = i => { if (!S.orders[i] || !S.orders[i].need) return no('Заказа нет'); S.orders[i] = { at: S.clock + 2 * MIN }; return yes(); };
  // ── соседи: разговор, подарок, просьба — раз в день фермы; мена — новые предложения каждые 12 минут
  const NONE = () => ({ h: 0, t: -1, g: -1, p: -1, s: -1, of: [] });
  /** Здесь ли человек: купец стоит у дороги 12 минут из каждых 20, остальные — всегда. */
  F.here = id => id !== 'merch' || S.clock % (20 * MIN) < 12 * MIN;
  F.merchIn = () => 20 * MIN - S.clock % (20 * MIN);        // через сколько приедет купец
  F.hearts = id => { const h = S.npc[id] ? S.npc[id].h : 0; let i = 0; while (i < 5 && h >= HEARTS[i + 1]) i++; return i; };
  const friend = (id, n) => { const a = F.hearts(id), q = F.npc(id); q.h += n; const b = F.hearts(id); if (b > a) { const c = 12 * b * F.lvl(); book('дружба', c); F.ev.push({ t: 'heart', id, h: b, c }); } };
  F.makeOffers = id => {
    const D = NPCS[id], l = F.lvl(), can = F.can().filter(k => k !== 'compost' && k !== 'feed'), k = 1.18 + .06 * F.hearts(id), of = [], pick = a => a[Math.floor(rnd() * a.length)];
    const want = (D.want || []).filter(k => can.includes(k)), pool = want.length > 2 ? want : can.slice(-6);
    for (let i = 0; i < 3; i++) {
      const w = pick(pool.filter(q => !of.some(o => o.w === q))) || pick(pool), B = (10 + 7 * Math.pow(l, 1.4)) * (.6 + rnd() * .7), n = Math.max(1, Math.min(12, Math.round(B / ITEMS[w].p))), v = n * ITEMS[w].p * k;
      const g = (D.give || []).filter(q => q !== w && ITEMS[q].p <= v * 1.15 && ITEMS[q].p > v / 14), o = { w, n }; if (g.length && (i || !D.want) && rnd() < .85) { o.g = pick(g); o.m = Math.max(1, Math.round(v / ITEMS[o.g].p)); } else o.c = Math.round(v * (D.want ? 1.08 : 1.2)) + 1; of.push(o);
    } return of;
  };
  /** Запись о соседе; предложения обновляются сами. */
  F.npc = id => { const q = S.npc[id] || (S.npc[id] = NONE()), s = Math.floor(S.clock / (12 * MIN)); if (q.s !== s) { q.s = s; q.of = F.makeOffers(id); } return q; };
  F.fresh1 = (id, k) => { const q = S.npc[id]; return !q || q[k] < F.today(); };      // k: t — разговор, g — подарок, p — просьба
  F.talk = id => { const D = NPCS[id], q = F.npc(id), i = Math.floor(hash(F.today(), id.length * 7 + q.h) * D.say.length), first = q.t < F.today(); if (first) { q.t = F.today(); friend(id, 1); } return yes({ say: D.say[i], first }); };
  F.gift = (id, k) => { const q = F.npc(id); if (q.g >= F.today()) return no('Сегодня подарок уже был'); if (!S.inv[k]) return no('Такого товара нет'); take({ [k]: 1 }); q.g = F.today(); const like = NPCS[id].like.includes(k), n = (like ? 4 : 1) + (ITEMS[k].p > 100 ? 1 : 0); friend(id, n); return yes({ like, n }); };
  F.trade = (id, i) => {
    const q = F.npc(id), o = q.of[i]; if (!F.here(id)) return no('Караван ушёл'); if (!o || o.x) return no('Уже обменяли'); if ((S.inv[o.w] || 0) < o.n) return no('Не хватает товара'); if (o.g && F.space() + o.n < o.m) return no('Амбар полон');
    take({ [o.w]: o.n }); if (o.g) got(o.g, o.m); else book('мена', o.c); o.x = 1; S.st.trades++; goal('trade', '', 1); xp(Math.max(2, Math.round(o.n * ITEMS[o.w].p / 6))); friend(id, 2); return yes({ o });
  };
  F.perk = id => {
    const D = NPCS[id], q = F.npc(id); if (F.hearts(id) < D.perk.need) return no('Сначала подружитесь'); if (q.p >= F.today()) return no('Сегодня уже помогли'); let txt = '';
    if (id === 'aksakal') { const n = 5 + 4 * F.lvl(); xp(n); txt = `Бата принята: ⭐ ${n}`; }
    else if (id === 'apa') { let n = 0; for (const o of S.objs) if (o.c && !o.w && !F.ready(o)) { wet(o, S.clock); n++; } if (!n) return no('Поливать нечего'); txt = 'Полито грядок: ' + n; }
    else if (id === 'merch') { q.of = F.makeOffers(id); txt = 'Юсуф развязал другие тюки'; }
    else if (id === 'herder') { let n = 0; for (const o of S.objs) if (o.n && !o.f) { o.f = o.n; o.s = S.clock; o.e = S.clock + PENS[KINDS[o.k].pen].t * MIN * SPEED[o.l]; n += o.n; } if (!n) return no('Кормить некого'); txt = 'Накормлено животных: ' + n; }
    else if (id === 'smith') { let n = 0; for (const o of S.objs) if (o.q) { let cut = 0; for (const w of o.q) { w.s -= cut; w.e -= cut; const s = Math.max(S.clock, w.s); if (w.e > s) { const d = Math.floor((w.e - s) / 2); w.e -= d; cut += d; n++; } } } if (!n) return no('Мастерские сейчас стоят'); txt = 'Работа пошла вдвое быстрее'; }
    else { S.song = S.clock + 10 * MIN; txt = 'Песня разнеслась по долине: заказы дороже на 10 %'; }
    q.p = F.today(); return yes({ txt });
  };
  // ── задания и цели дня
  F.quest = () => { const q = QUESTS[S.quest]; if (!q) return null; const [a, b] = q.c(S, F); return { q, a: Math.min(a, b), b, done: a >= b }; };
  F.claim = () => { const q = F.quest(); if (!q || !q.done) return no('Задание не выполнено'); S.quest++; book('награды', q.q.coins); xp(q.q.xp); return yes({ c: q.q.coins, xp: q.q.xp }); };
  F.newDay = d => {
    if (S.day && S.day.d === d) return; const l = F.lvl(), can = F.can(), crop = Object.keys(CROPS).filter(c => CROPS[c].lvl <= l).slice(-4), h = i => hash([...d].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7), i);
    const made = can.filter(k => RECIPES[k] && k !== 'feed'), c = crop[Math.floor(h(1) * crop.length)], m = made[Math.floor(h(2) * made.length)], G = [{ t: 'got', k: c, need: Math.max(6, Math.round(26 - CROPS[c].t / 3)) }];
    G.push(m ? { t: 'got', k: m, need: ITEMS[m].p > 150 ? 2 : 4 } : { t: 'water', k: '', need: 12 }); G.push(l > 2 && h(4) < .34 ? { t: 'trade', k: '', need: 2 } : h(3) < .5 ? { t: 'order', k: '', need: 5 } : { t: 'sell', k: '', need: 25 });
    S.day = { d, g: G.map(g => Object.assign(g, { a: 0, got: 0, coins: Math.round(25 + 11 * Math.pow(l, 1.5)), xp: Math.round(8 + 3 * Math.pow(l, 1.3)) })) };
  };
  function goal(t, k, n) { if (S.day) for (const g of S.day.g) if (g.t === t && (!g.k || g.k === k)) g.a = Math.min(g.need, g.a + n); }
  F.claimDay = i => { const g = S.day && S.day.g[i]; if (!g || g.got || g.a < g.need) return no('Цель не выполнена'); g.got = 1; book('награды', g.coins); xp(g.xp); return yes({ c: g.coins, xp: g.xp }); };
  F.changed = () => { occ = null; };
  return F;
}

/** Проверка сохранения: неизвестное и испорченное отбрасывается, числа приводятся к допустимым. */
function loadState(d) {
  if (!d || d.v !== 1 || !Array.isArray(d.objs) || !Array.isArray(d.land)) return null;
  const S = newState(1), num = (v, a, b, z) => Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : z, big = 1e15;
  S.seed = num(d.seed, 0, 4294967295, 1) >>> 0; S.clock = num(d.clock, 0, big, S.clock); S.coins = Math.floor(num(d.coins, 0, big, 0)); S.xp = Math.floor(num(d.xp, 0, big, 0));
  S.barn = num(d.barn, 1, BARN_MAX, 1) | 0; S.house = num(d.house, 1, 4, 1) | 0; S.land = S.land.map((v, i) => v || d.land[i] ? 1 : 0); S.quest = num(d.quest, 0, QUESTS.length, 0) | 0;
  const map = (o, ok, f) => { const r = {}; if (o && typeof o === 'object') for (const k in o) if (ok(k) && Number.isFinite(o[k]) && o[k] > 0) r[k] = f ? Math.floor(o[k]) : o[k]; return r; }, item = k => !!ITEMS[k];
  S.inv = map(d.inv, item, 1); S.press = map(d.press, item);
  const st = d.st || {}; for (const k in S.st) S.st[k] = typeof S.st[k] === 'object' ? map(st[k], () => true, 1) : num(st[k], 0, big, 0);
  const seen = {}, T = S.clock, end = (e, t) => num(e, 0, T + t * MIN, T); S.objs = []; S.nid = 1; const F = farm(S);
  for (const o of d.objs) {
    const D = o && KINDS[o.k]; if (!D || !Number.isInteger(o.x) || !Number.isInteger(o.z) || (D.fixed && seen[o.k])) continue; F.changed(); if (!F.fits(o.k, o.x, o.z)) continue;
    const r = Object.assign({ id: S.nid++, k: o.k, x: o.x, z: o.z }, F.fresh(o.k));
    if ([1, 2, 3].includes(o.r) && TURNS(o.k)) r.r = o.r;
    if (o.k === 'bed' && CROPS[o.c]) { r.c = o.c; r.e = end(o.e, CROPS[o.c].t); r.w = o.w ? 1 : 0; r.m = o.m ? 1 : 0; }
    if (D.tree) r.e = end(o.e, D.t);
    if (D.pen || D.fac) r.l = num(o.l, 1, 3, 1) | 0;
    if (D.pen) { r.n = num(o.n, 0, PEN_CAP[r.l], 0) | 0; r.f = num(o.f, 0, r.n, 0) | 0; r.e = end(o.e, PENS[D.pen].t); }
    if (r.c || D.tree || r.f) r.s = num(o.s, 0, r.e, Math.min(T, r.e));
    if (D.fac && Array.isArray(o.q)) { let acc = 0; r.q = o.q.filter(q => q && RECIPES[q.r] && RECIPES[q.r].at === o.k).slice(0, FAC_SLOTS[r.l]).map(q => { acc += RECIPES[q.r].t; const e = end(q.e, acc); return { r: q.r, s: Math.min(e, num(q.s, 0, e, e)), e }; }); }
    seen[o.k] = 1; S.objs.push(r);
  }
  F.changed();
  for (const k of ['house', 'barn', 'stall', 'board']) if (!seen[k]) {                 // без главных построек играть нельзя — вернуть на свободное место
    let ok = false; for (let i = 0; i < N * N && !ok; i++) { const x = i % N, z = i / N | 0; if (F.fits(k, x, z)) { S.objs.push({ id: S.nid++, k, x, z }); F.changed(); ok = true; } }
    if (!ok) return null;
  }
  S.orders = (Array.isArray(d.orders) ? d.orders : []).slice(0, 8).map(o => { const need = o && map(o.need, item, 1); return need && Object.keys(need).length ? Object.assign({ who: num(o.who, 0, FOLK.length - 1, 0) | 0, need, coins: Math.floor(num(o.coins, 1, 1e6, 10)), xp: Math.floor(num(o.xp, 1, 1e5, 3)) }, o.till ? { till: num(o.till, 0, T + 20 * MIN, T) } : {}) : { at: num(o && o.at, 0, T + 5 * MIN, T) }; });
  S.led = (Array.isArray(d.led) ? d.led : []).filter(e => e && Number.isInteger(e.d)).slice(-7).map(e => ({ d: e.d, i: map(e.i, () => true, 1), o: map(e.o, () => true, 1) }));
  if (d.npc && typeof d.npc === 'object') for (const id in NPCS) { const q = d.npc[id]; if (!q || typeof q !== 'object') continue; const T1 = Math.floor(T / DAY), day = v => num(v, -1, T1, -1) | 0; S.npc[id] = { h: Math.floor(num(q.h, 0, 1e6, 0)), t: day(q.t), g: day(q.g), p: day(q.p), s: num(q.s, -1, big, -1) | 0, of: (Array.isArray(q.of) ? q.of : []).slice(0, 3).filter(o => o && ITEMS[o.w] && o.n > 0 && (ITEMS[o.g] ? o.m > 0 : o.c > 0)).map(o => { const n = v => num(v, 1, 1e6, 1) | 0, x = { w: o.w, n: n(o.n) }; if (ITEMS[o.g]) { x.g = o.g; x.m = n(o.m); } else x.c = n(o.c); if (o.x) x.x = 1; return x; }) }; }
  S.song = num(d.song, 0, T + 10 * MIN, 0);
  // очередь дел фермера (tasks.js): t — дело, x, z — клетка, k / c / r — постройка, культура, рецепт
  S.plan = (Array.isArray(d.plan) ? d.plan : []).filter(j => j && typeof j.t === 'string' && Number.isFinite(j.x) && Number.isFinite(j.z)).slice(0, 400).map(j => { const q = { t: j.t.slice(0, 8), x: j.x, z: j.z }; for (const k of ['k', 'c', 'r', 'n', 'a']) if (typeof j[k] === 'string' || Number.isFinite(j[k])) q[k] = j[k]; return q; });
  const g = d.day; if (g && typeof g.d === 'string' && Array.isArray(g.g) && g.g.length === 3 && g.g.every(q => q && ['got', 'water', 'order', 'sell', 'trade'].includes(q.t) && (!q.k || ITEMS[q.k]) && q.need > 0)) S.day = { d: g.d.slice(0, 12), g: g.g.map(q => ({ t: q.t, k: q.k || '', need: num(q.need, 1, 999, 5) | 0, a: num(q.a, 0, 999, 0) | 0, got: q.got ? 1 : 0, coins: num(q.coins, 0, 1e5, 0) | 0, xp: num(q.xp, 0, 1e5, 0) | 0 })) };
  return S;
}
/* ═══ КОНЕЦ ЯДРА ═══ */
