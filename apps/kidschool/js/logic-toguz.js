'use strict';
/* Тогуз коргоол для «Школы логики»: задания и их верные ответы. Правила — из apps/toguz/js/rules.js, здесь без экрана, проверяется Node (tests/toguz.test.mjs).
 * Позиция задания: me — свои лунки слева направо, foe — лунки соперника (его первая — справа сверху), kaz: [твой, его], tuz: [мой, его] — 0 «ещё нет», без поля tuz игра идёт без туза. Лунок сколько угодно: от трёх до девяти.
 * Номера лунок в заданиях — с единицы, ходы в коде — с нуля. */
const makeTgKid = T => {
  const pos = q => T.make(q.me, q.foe, { kaz: q.kaz, tuz: q.tuz ? q.tuz.map(t => t - 1) : [-2, -2] }), n = a => T.size(a), again = a => { const b = T.copy(a); b[b.length - 1] = 0; return b; };
  /** Сколько станет в последней лунке до взятия. */
  const sum = (a, m) => { const L = T.look(a, m); return (L.last === L.from ? 0 : a[L.last]) + L.way.filter(i => i === L.last).length; };
  /** Сколько прибавит ход тому, кто ходит: взятое и упавшее в туз. */
  const gain = (a, m) => { const s = T.turn(a); return T.kaz(T.after(a, m), s) - T.kaz(a, s); };
  /** Самое большое, что заберёт тот, чей ход. */
  const risk = a => Math.max(0, ...T.legal(a).map(m => gain(a, m)));
  const pass = a => { const b = T.copy(a); b[b.length - 1] = 1 - T.turn(a); return b; };
  /** Верные ходы для цели: land:m2 | land:f1 — последний в свою вторую или чужую первую лунку, take — взять, most — взять больше всех, tuz, safe — чтобы соперник ничего не взял. */
  function good(q) {
    const a = pos(q), l = T.legal(a), [g, to] = q.goal.split(':'), L = m => T.look(a, m);
    if (g === 'land') { const i = (to[0] === 'f' ? n(a) : 0) + +to[1] - 1; return l.filter(m => L(m).last === i); } if (g === 'take') return l.filter(m => L(m).take && !L(m).tuz); if (g === 'tuz') return l.filter(m => L(m).tuz);
    if (g === 'most') { const top = Math.max(...l.map(m => L(m).take)); return top ? l.filter(m => L(m).take === top) : []; } return l.filter(m => !risk(T.after(a, m)));
  }
  /** Ответ на вопрос: last — сколько станет в последней лунке, kaz — сколько будет в твоём казане после хода, need — сколько не хватает до победы. */
  const count = q => { const a = pos(q); return q.ask === 'need' ? T.total(a) / 2 + 1 - T.kaz(a, 0) : q.ask === 'kaz' ? T.kaz(T.after(a, q.from - 1), 0) : sum(a, q.from - 1); };
  /** Самый короткий список своих ходов подряд (соперник ждёт), чтобы в казане прибавилось get. */
  function solo(a, k, get) { let l = [[a, []]]; for (let d = 0; d < k; d++) { const next = []; for (const [b, w] of l) for (const m of T.legal(b)) { const c = again(T.after(b, m)), v = [...w, m]; if (T.kaz(c, 0) >= get) return v; next.push([c, v]); } l = next; } return null; }
  /** Два хода с ответом соперника. best(b) — сколько наберём вторым ходом; reply — ответ, после которого набираем меньше всего; firsts — первые ходы, после которых цель достижима при любом ответе. */
  const best = b => T.legal(b).reduce((v, m) => Math.max(v, T.kaz(T.after(b, m), 0)), T.kaz(b, 0));
  const reply = b => { let r = -1, v = 1e9, g = -1; for (const m of T.legal(b)) { const c = T.after(b, m), w = best(c), e = gain(b, m); if (w < v || w === v && e > g) { v = w; r = m; g = e; } } return r; };
  const firsts = (a, get) => T.legal(a).filter(m => { const b = T.after(a, m); return T.legal(b).length > 0 && best(T.after(b, reply(b))) >= get; });
  return { pos, sum, gain, risk, pass, good, count, solo, best, reply, firsts, again };
};
const TgKid = makeTgKid(Toguz);
if (typeof module !== 'undefined') module.exports = { makeTgKid };
