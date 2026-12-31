'use strict';
/* Слова о ходах: чем плох ход, что было сильнее, насколько это ошибка. Без экрана: этим говорят тренер, задачи и разбор партии.
 * Оценки — в сотых пешки глазами ходящего, как их отдаёт движок (engine.js). Проверяет tests/chess.test.mjs. */
const makeTalk = C => {
  const MATE = 30000, VAL = [0, 100, 300, 320, 500, 900, 0], ACC = ['', 'пешку', 'коня', 'слона', 'ладью', 'ферзя', 'короля'], isMate = v => Math.abs(v) > MATE - 300;
  /** Ходов до мата: положительное число — мат ставит ходящий. */
  const mateIn = v => v > 0 ? MATE - v + 1 >> 1 : -(MATE + v >> 1), count = n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'ход' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'хода' : 'ходов'}`;
  /** Шансы на победу в процентах: перевес в пешку в равной игре важнее, чем в выигранной. */
  const win = v => isMate(v) ? v > 0 ? 100 : 0 : 50 + 50 * (2 / (1 + Math.exp(-.00368 * v)) - 1), taken = (S, m) => C.kind(m) === 1 ? C.P : Math.abs(S.b[C.to(m)]);
  /** Что даёт цепочка ходов ходящему по фигурам, когда размены закончатся, и что он взял самого дорогого. */
  function run(fen, pv) {
    const S = C.load(fen); let d = 0, sum = null, big = 0, n = 0; const s = S.s;
    for (let i = 0; i < pv.length && i < 9; i++) { const m = pv[i], x = taken(S, m), k = S.s === s ? 1 : -1; if (i && !x && sum === null) sum = d; if (x || C.promo(m)) { d += k * (VAL[x] + (C.promo(m) ? VAL[C.promo(m)] - 100 : 0)); if (k > 0 && VAL[x] > VAL[big]) big = x; n = i; } C.make(S, m); if (!(i + 1 < pv.length && taken(S, pv[i + 1])) && i - n < 2) sum = d; }
    return { gain: sum === null ? d : sum, big };
  }
  /** Чем плох ход m. a — лучшее до хода { m, v, pv }, b — лучший ответ соперника { m, v, pv }; hush — не называть верный ход. */
  function why(fen, m, a, b, hush) {
    const S = C.load(fen), best = a ? C.san(S, a.m, true) : '', got = taken(S, m); C.make(S, m); const f2 = C.save(S), ans = b ? C.san(S, b.m, true) : '';
    if (!b) return C.check(S) ? 'Это мат.' : 'Это пат: ходов у соперника нет, но и шаха нет. Ничья.';
    if (isMate(b.v) && b.v > 0) { const n = mateIn(b.v); return n < 2 ? `Ответ ${ans} — сразу мат.` : `После ответа ${ans} соперник ставит мат за ${count(n)}.`; }
    if (a && isMate(a.v) && a.v > 0 && !(isMate(b.v) && b.v < 0)) { const n = mateIn(a.v); return hush ? `Здесь был мат ${n < 2 ? 'в один ход' : `за ${count(n)}`}.` : n < 2 ? `Упущен мат в один ход: ${best}.` : `Упущен мат за ${count(n)}: первый ход ${best}.`; }
    const r = run(f2, b.pv), net = VAL[got] - r.gain;
    if (net <= -80 && r.big) { if (got && VAL[got] < VAL[r.big]) return `Невыгодный размен: за ${ACC[got]} отдают ${ACC[r.big]}. Ответ — ${ans}.`; const own = b.pv.length && taken(S, b.m) === r.big; return own ? `Ответ ${ans} забирает ${ACC[r.big]}.` : `После ${ans} не спасти ${ACC[r.big]}.`; }
    if (a) { const q = run(fen, a.pv); if (q.gain - VAL[got] >= 150 && q.big) return hush ? `Здесь можно выиграть ${ACC[q.big]}.` : `Упущен выигрыш: ход ${best} забирает ${ACC[q.big]}.`; }
    return hush ? 'Есть ход сильнее.' : a && a.m !== m ? `Сильнее ${best}.` : '';
  }
  /** Насколько ход хуже лучшего: 0 — хороший, 1 — неточность, 2 — ошибка, 3 — грубая ошибка. */
  const grade = (a, b) => { const d = win(a) - win(-b); return d >= 24 ? 3 : d >= 12 ? 2 : d >= 6 ? 1 : 0; }, exact = d => Math.max(0, Math.min(100, 103.17 * Math.exp(-.04354 * Math.max(0, d)) - 3.17));
  const show = v => isMate(v) ? `мат за ${count(Math.max(1, Math.abs(mateIn(v))))}` : (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 100).toFixed(1).replace('.', ',');
  return { win, why, grade, exact, run, show, mateIn, isMate, count, ACC, MATE, MARK: ['', '?!', '?', '??'], WORD: ['', 'Неточность', 'Ошибка', 'Грубая ошибка'] };
};
if (typeof module !== 'undefined') module.exports = { makeTalk };
