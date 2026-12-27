'use strict';
/* Компьютер для «Дурака». Чужих карт и порядка колоды не видит: сложный уровень раскладывает невидимые карты наугад и доигрывает много раз.
 * easy — часто ходит как попало; mid — простой разумный ход; hard — перебор раскладов. */
const DurakAI = (() => {
  const D = typeof Durak !== 'undefined' ? Durak : require('./rules.js');
  /** Что могло бы быть у других: известное (взяли со стола, открытый козырь) на месте, остальное — наугад. */
  function guess(F, s, rnd) {
    const G = D.copy(F), seen = new Set([...F.hands[s], ...F.bin, ...F.tbl.flat()]);
    if (F.stock.length) seen.add(F.trump);
    F.kn.forEach((k, q) => { if (q !== s) k.forEach(c => seen.add(c)); });
    const rest = []; for (let c = 0; c < 36; c++) if (!seen.has(c)) rest.push(c);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    for (let q = 0; q < F.n; q++) if (q !== s) { G.hands[q] = F.kn[q].slice(); while (G.hands[q].length < F.hands[q].length) G.hands[q].push(rest.pop()); }
    G.stock = F.stock.length ? [...rest.splice(0, F.stock.length - 1), F.trump] : [];
    return G;
  }
  /** Доиграть простыми ходами. Чем меньше, тем хуже: дурак — 0, вышел раньше — лучше. */
  function play(G, s) {
    for (let i = 0; i < 400 && G.ph === 'play' && !G.out.includes(s); i++) D.apply(G, G.turn, D.auto(G, G.turn));
    if (G.out.includes(s)) return G.fool === -1 ? .5 : 1 - G.out.indexOf(s) * .04;
    return G.fool === s ? 0 : .5;
  }
  /** ms — сколько можно думать; runs — не больше стольких раскладов. */
  function pick(F, s, level, rnd = Math.random, ms = 70, runs = 90) {
    const all = D.legal(F, s); if (all.length < 2) return all[0];
    if (level === 'easy' && rnd() < .4) { const m = all.filter(q => q.a !== 'take' && !(q.c !== undefined && D.isTrump(F, q.c))); return (m.length ? m : all)[Math.floor(rnd() * (m.length || all.length))]; }
    const base = D.auto(F, s); if (level !== 'hard') return base;
    const sum = all.map(() => 0), t = Date.now(); let k = 0;
    for (; k < runs && (k < 6 || Date.now() - t < ms); k++) { const G = guess(F, s, rnd); all.forEach((m, i) => { const H = D.copy(G); D.apply(H, s, m); sum[i] += play(H, s); }); }
    const same = m => m.a === base.a && m.c === base.c && m.i === base.i; let best = all.findIndex(same); if (best < 0) best = 0;
    all.forEach((m, i) => { if (sum[i] > sum[best] + .02 * k) best = i; });       // при равных — простой ход
    return all[best];
  }
  return { pick, guess };
})();
if (typeof module !== 'undefined') module.exports = DurakAI;
