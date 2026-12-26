'use strict';
/* Прыгучий мячик, правила без рисования. Башня: столб с площадками через GAP; площадка — круг из N кусков: 0 — просвет, 1 — обычный, 2 — опасный, 3 — финиш.
 * Мячик всегда спереди (угол 0), крутится башня. y — низ мячика, площадка i лежит на высоте −i·GAP.
 * S: { seed, lvl — уровень или 0 (бесконечно), a — поворот башни, t, y, vy, i — следующая площадка снизу, combo — пролётов подряд без касания, score, hits — касаний, fl — площадки, r, dead, won, ev } */
const Helix = (() => {
  const N = 24, U = Math.PI * 2 / N, GAP = 2.5, TH = .34, G = 27, V = 8.4, MAXV = 17, RB = .33, RC = 1, RO = 2.65, RM = 1.95, TAU = Math.PI * 2, mix = (a, b, k) => a + (b - a) * k;
  const total = n => Math.min(44, 11 + Math.floor(n * .7)), mod = (a, m) => (a % m + m) % m;
  const hard = (S, i) => S.lvl ? Math.min(1, (S.lvl - 1) / 48 + i / total(S.lvl) * .12) : 1 - Math.exp(-i / 65);
  /** Площадка i. Куски под просветом прошлой площадки никогда не опасны: пролетел — есть куда встать; рядом с просветом тоже безопасно. */
  function floor(S, i) {
    const r = S.r, d = hard(S, i), s = new Array(N).fill(1), last = S.lvl && i === total(S.lvl), p = S.fl[i - 1]; if (last) return { s: s.fill(3), sp: 0, g: 0, w: 0 };
    if (!i) { for (let j = 0; j < 6; j++) s[mod(10 + j, N)] = 0; return { s, sp: 0, g: 10, w: 6 }; }
    const w = Math.max(3, Math.round(mix(6, 3, d) + r() - .5)), g = r() < .22 ? mod(p.g + r.int(3) - 1, N) : mod(p.g + 5 + r.int(15), N), safe = new Set(); for (let j = 0; j < w; j++) s[mod(g + j, N)] = 0;
    if (r() < .34 - d * .12) { const q = g + w + 5 + r.int(5), k = 2 + r.int(2); for (let j = 0; j < k; j++) s[mod(q + j, N)] = 0; }
    for (let j = -1; j <= p.w; j++) safe.add(mod(p.g + j, N)); safe.add(mod(g - 1, N)); safe.add(mod(g + w, N)); const spin = (S.lvl ? S.lvl > 12 : i > 25) && r() < mix(.05, .3, d) ? (r() < .5 ? -1 : 1) * mix(.35, .8, d) : 0;
    let m = i < 2 ? 0 : Math.round(mix(S.lvl === 1 ? .4 : .9, 3.4, d) + r() * .9 - .3); if (spin) m = Math.min(1, m); for (let c = 0; c < m; c++) { const q = r.int(N), k = 1 + r.int(Math.round(mix(2, 4, d))); for (let j = 0; j < k; j++) { const e = mod(q + j, N); if (s[e] === 1 && !safe.has(e)) s[e] = 2; } }
    while (s.filter(v => v === 2).length > N - 8 - s.filter(v => !v).length) s[s.indexOf(2)] = 1; return { s, sp: spin, g, w };
  }
  function fill(S) { const max = S.lvl ? total(S.lvl) : 1e9; while (S.fl.length < S.i + 9 && S.fl.length <= max) S.fl.push(floor(S, S.fl.length)); }
  const make = (seed, lvl, rnd) => { const S = { seed, lvl: lvl || 0, a: 0, t: 0, y: 1.6, vy: 0, i: 0, combo: 0, best: 0, score: 0, hits: 0, fl: [], r: rnd(lvl ? lvl * 7717 + 5 : seed), dead: '', won: false, ev: [] }; fill(S); return S; };
  /** Угол мячика на площадке f (в кусках) и что под ним. Край просвета держит: опора считается по ширине мячика, опасность — только по его середине. */
  const local = (S, f) => mod(-(S.a + f.sp * S.t) / U, N);
  function under(S, f) { const p = local(S, f), at = q => f.s[Math.floor(mod(q, N))], m = .34, l = [at(p - m), at(p), at(p + m)]; if (l.includes(3)) return 3; if (l[1] === 2) return 2; if (l.includes(1)) return 1; return l[1] === 0 && !l.includes(2) ? 0 : at(p) || 0; }
  function step(S, dt) {
    S.t += dt; S.vy = Math.max(-MAXV, S.vy - G * dt); S.y += S.vy * dt; if (S.vy > 0 || S.y > -S.i * GAP) return; const f = S.fl[S.i], y = -S.i * GAP, k = under(S, f), th = local(S, f) * U;
    if (k === 0) { S.combo++; S.best = Math.max(S.best, S.combo); S.score += S.lvl ? S.combo * 2 : S.combo; S.ev.push({ k: 'pass', i: S.i, n: S.combo }); S.i++; fill(S); return; }
    S.hits++; S.y = y; if (k === 3) { S.won = true; S.vy = V; S.ev.push({ k: 'win', th }); return; }
    if (S.combo >= 3) { S.score += S.combo + 2; S.ev.push({ k: 'smash', i: S.i, n: S.combo }); S.combo = 0; S.vy = V * .9; S.i++; fill(S); return; }      // разогнался — площадка разлетается, даже опасная
    if (k === 2) { S.dead = 'spike'; S.ev.push({ k: 'dead' }); return; }
    S.combo = 0; S.vy = V; S.ev.push({ k: 'hit', i: S.i, th });
  }
  const clone = S => ({ ...S, ev: [] });
  const pack = S => ({ seed: S.seed, i: S.i, a: +S.a.toFixed(3), score: S.score, hits: S.hits, best: S.best, t: +S.t.toFixed(2) });
  function load(s, lvl, rnd) {
    if (!s || !['seed', 'i', 'a', 'score', 'hits', 'best', 't'].every(k => Number.isFinite(s[k])) || s.i < 0 || s.i > 5000 || s.i % 1 || lvl && s.i > total(lvl)) throw new Error('Испорченная партия');
    const S = make(s.seed, lvl, rnd); for (S.i = 0; S.i < s.i; S.i++) fill(S); fill(S); Object.assign(S, { a: s.a, score: s.score, hits: s.hits, best: s.best, t: s.t }); S.y = -S.i * GAP + 1.6;      // площадки те же: они выводятся из зерна
    for (let j = 0; j < N * 2 && under(S, S.fl[S.i]) === 2; j++) S.a += U / 2; return S;                       // не начинать над шипами
  }
  return { N, U, GAP, TH, G, V, RB, RC, RO, RM, TAU, total, make, clone, step, under, local, pack, load, mod };
})();
