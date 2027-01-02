'use strict';
/* Возраст: четыре ступени, у каждой своя дорожка. Курс сам говорит, для каких он ступеней: ages — строка цифр ('01' — 5–6 и 7–8 лет), kind — раздел на главной.
 * У шага a — то же самое: a: '23' увидят только старшие, без a — все, кому показан курс. Остальное ребёнок находит в «Ещё» и через «Показать все шаги». */
const STAGES = ['5–6 лет', '7–8 лет', '9–11 лет', '12–15 лет'];
const KINDS = { chess: 'Шахматы', board: 'Игры на доске', logic: 'Логика', num: 'Числа', mind: 'Внимание и память', code: 'Программирование' };
const BASE = { ttt: ['board', '012'], checkers: ['board', '0123'], chess: ['chess', '0123'], sudoku: ['logic', '01'], pattern: ['logic', '01'], memory: ['mind', '012'], road: ['code', '01'] };
for (const c of COURSES) if (BASE[c.id]) [c.kind, c.ages] = BASE[c.id];
if (typeof module !== 'undefined') module.exports = { STAGES, KINDS };
