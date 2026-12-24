'use strict';
/* ═════ Блоки. Номер (id) хранится в сохранениях: не менять и не переиспользовать, новые — только в конец ═════ */
const CATS = ['Строительные', 'Природа', 'Плиты и ступени', 'Свет и декор', 'Шерсть', 'Бетон', 'Животные'];
const NB = 256, B = [];
const SHAPE = new Uint8Array(NB), OCC = new Uint8Array(NB), SOLID = new Uint8Array(NB), CUT = new Uint8Array(NB), TRANS = new Uint8Array(NB),
  EMIT = new Uint8Array(NB), AXIS = new Uint8Array(NB), REPL = new Uint8Array(NB), LEAFY = new Uint8Array(NB), TT = new Uint8Array(NB * 3);
// Форма: 0 куб, 1 крест (растения), 2 плита, 3 ступени, 4 факел.
// Флаги: c — вырезы (стекло, листва), t — полупрозрачный, n — не твёрдый, e — светится, a — ось как у бревна,
//        r — заменяемый (трава, вода), x — крест, s — плита, S — ступени, T — факел, l — листва.
function def(id, name, cat, tex, fl) {
  fl = fl || '';
  const t = typeof tex === 'string' ? [tex, tex, tex] : tex;           // [верх, низ, бок]
  const sh = fl.includes('x') ? 1 : fl.includes('s') ? 2 : fl.includes('S') ? 3 : fl.includes('T') ? 4 : 0;
  B[id] = { id, name, cat };
  SHAPE[id] = sh; CUT[id] = +(fl.includes('c') || sh === 1 || sh === 4); TRANS[id] = +fl.includes('t'); EMIT[id] = +fl.includes('e');
  SOLID[id] = +!fl.includes('n'); AXIS[id] = +fl.includes('a'); REPL[id] = +fl.includes('r'); LEAFY[id] = +fl.includes('l');
  OCC[id] = +(sh === 0 && !CUT[id] && !TRANS[id]);
  for (let k = 0; k < 3; k++) { if (!(t[k] in TX)) throw new Error('Нет текстуры ' + t[k]); TT[id * 3 + k] = TX[t[k]]; }
}
const LOG = n => [n + '_top', n + '_top', n + '_log'];
const SANDSTONE = ['sandstone_top', 'sandstone_top', 'sandstone'];
def(1, 'Трава', 1, ['grass_top', 'dirt', 'grass_side']);
def(2, 'Земля', 1, 'dirt');
def(3, 'Камень', 0, 'stone');
def(4, 'Булыжник', 0, 'cobble');
def(5, 'Коренная порода', 1, 'bedrock');
def(6, 'Песок', 1, 'sand');
def(7, 'Гравий', 1, 'gravel');
def(8, 'Дубовое бревно', 0, LOG('oak'), 'a');
def(9, 'Дубовые доски', 0, 'oak_planks');
def(10, 'Дубовая листва', 1, 'oak_leaves', 'cl');
def(11, 'Стекло', 0, 'glass', 'c');
def(12, 'Кирпичи', 0, 'bricks');
def(13, 'Каменные кирпичи', 0, 'stone_bricks');
def(14, 'Вода', 1, 'water', 'tnr');
def(15, 'Снег', 1, 'snow');
def(16, 'Лёд', 1, 'ice', 't');
def(17, 'Берёзовое бревно', 0, LOG('birch'), 'a');
def(18, 'Берёзовые доски', 0, 'birch_planks');
def(19, 'Еловое бревно', 0, LOG('spruce'), 'a');
def(20, 'Еловые доски', 0, 'spruce_planks');
def(21, 'Песчаник', 0, SANDSTONE);
def(22, 'Светокамень', 3, 'glowstone', 'e');
def(23, 'Обсидиан', 0, 'obsidian');
def(24, 'Золотой блок', 3, 'gold_block');
def(25, 'Железный блок', 3, 'iron_block');
def(26, 'Алмазный блок', 3, 'diamond_block');
def(27, 'Изумрудный блок', 3, 'emerald_block');
def(28, 'Книжная полка', 3, ['oak_planks', 'oak_planks', 'bookshelf']);
def(29, 'Динамит', 3, ['tnt_top', 'tnt_top', 'tnt']);
def(30, 'Тыква', 3, ['pumpkin_top', 'pumpkin_top', 'pumpkin']);
def(31, 'Арбуз', 3, ['melon_top', 'melon_top', 'melon']);
def(32, 'Глина', 1, 'clay');
def(33, 'Терракота', 0, 'terracotta');
def(34, 'Лампа', 3, 'lamp', 'e');
def(35, 'Сноп сена', 3, ['hay_top', 'hay_top', 'hay'], 'a');
def(36, 'Кварцевый блок', 0, 'quartz');
def(37, 'Угольная руда', 1, 'coal_ore');
def(38, 'Железная руда', 1, 'iron_ore');
def(39, 'Золотая руда', 1, 'gold_ore');
def(40, 'Алмазная руда', 1, 'diamond_ore');
def(41, 'Замшелый булыжник', 0, 'mossy');
def(42, 'Тёмные доски', 0, 'dark_planks');
def(43, 'Берёзовая листва', 1, 'birch_leaves', 'cl');
def(44, 'Еловая листва', 1, 'spruce_leaves', 'cl');
def(45, 'Высокая трава', 1, 'tallgrass', 'xnr');
def(46, 'Мак', 1, 'poppy', 'xn');
def(47, 'Одуванчик', 1, 'dandelion', 'xn');
def(48, 'Василёк', 1, 'cornflower', 'xn');
def(49, 'Факел', 3, 'torch', 'Tne');
[['Каменная плита', 'stone'], ['Булыжниковая плита', 'cobble'], ['Дубовая плита', 'oak_planks'], ['Кирпичная плита', 'bricks'],
 ['Плита из каменных кирпичей', 'stone_bricks'], ['Песчаниковая плита', SANDSTONE], ['Кварцевая плита', 'quartz']]
  .forEach((s, i) => def(50 + i, s[0], 2, s[1], 's'));
[['Дубовые ступени', 'oak_planks'], ['Булыжниковые ступени', 'cobble'], ['Кирпичные ступени', 'bricks'], ['Ступени из каменных кирпичей', 'stone_bricks'],
 ['Песчаниковые ступени', SANDSTONE], ['Кварцевые ступени', 'quartz'], ['Еловые ступени', 'spruce_planks']]
  .forEach((s, i) => def(57 + i, s[0], 2, s[1], 'S'));
COLORS.forEach((c, i) => { def(64 + i, c[0] + ' шерсть', 4, 'wool' + i); def(80 + i, c[1] + ' бетон', 5, 'conc' + i); });
const BEDROCK = 5, WATER = 14, STONE = 3;
const VALID = new Uint8Array(NB); VALID[0] = 1; B.forEach((b, i) => { if (b) VALID[i] = 1; });
