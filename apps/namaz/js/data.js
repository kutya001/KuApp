'use strict';
/* Джума-намаз: порядок шагов и тексты — только из файла владельца, без изменений. Пока файла нет, ready: false:
 * приложение честно пишет «Тексты ещё не добавлены», а вместо молитв стоят пустые «Текст 1». */
const NAMAZ = (() => {
  const t = n => ({ title: 'Текст ' + n, text: 'Текст ' + n });
  const rak = r => [
    { rak: r, pose: 'stand', title: 'Стоя', texts: [t(1), t(2)] }, { rak: r, pose: 'bow', title: 'Поклон', texts: [t(3)] }, { rak: r, pose: 'stand', title: 'Стоя', texts: [t(4)] },
    { rak: r, pose: 'sujud', title: 'Саджда', texts: [t(5)] }, { rak: r, pose: 'sit', title: 'Сидя', texts: [t(6)] }, { rak: r, pose: 'sujud', title: 'Саджда', texts: [t(5)] }
  ];
  const part = (name, raks) => ({ name, raks, steps: Array.from({ length: raks }, (_, i) => rak(i + 1)).flat() });
  return {
    ready: false,
    modes: [
      { id: 'full', name: 'Весь джума-намаз', parts: ['before', 'hutba', 'fard', 'after'] }, { id: 'before', name: '4 ракаата сунны до', parts: ['before'] },
      { id: 'fard', name: '2 ракаата фарза', parts: ['fard'] }, { id: 'after', name: '4 ракаата сунны после', parts: ['after'] }
    ],
    parts: {
      before: part('4 сунны до', 4), hutba: { name: 'Хутба', raks: 0, steps: [{ rak: 0, pose: 'sit', title: 'Хутба', texts: [t(1)] }] },
      fard: part('2 фарза', 2), after: part('4 сунны после', 4)
    }
  };
})();
if (typeof module !== 'undefined') module.exports = { NAMAZ };
