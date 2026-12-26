'use strict';
/* Указатели: выпустить с поля все стрелки. Уровни — levels.js, правила — logic.js.
 * G: { n — уровень, B — поле, gone — кто ушёл, fly — улетающие, bump — упёршиеся, hp — жизни, miss, hints, tip — подсказанная стрелка, sel — под пальцем, cur — выбор клавиатурой, k — решено в гонке, set, fx — искры }. */
const RUN = 15, HP = 3, INK = ['#26424f', '#33406b', '#5a3a63', '#2f5140', '#6b3f35'], SKY = ['#cfeef7', '#dbe4fb', '#f3e1f5', '#daf2e2', '#fbe6dc'], BR = ['#19c3f0', '#7c8cff', '#e07cf5', '#4fe39b', '#ff9b6a'];
let G = null, A = null, S = 30, X = 0, Y = 0, now = 0, fast = null;

const tone = () => (G.n - 1) / 10 % INK.length | 0;
function open(n) { const s = LEVELS[n - 1]; if (!s) throw new Error('Нет такого уровня'); G.n = n; G.B = Arr.parse(s); G.gone = []; G.fly = []; G.bump = {}; G.hp = HP; G.miss = 0; G.tip = -1; G.sel = -1; G.cur = -1; G.won = 0; G.fx = []; G.born = now; G.hurt = 0; pill(); }
function pill() { if (!K.race) K.pill(`${G.B.list.length - G.B.left} из ${G.B.list.length}`, 'уровень ' + G.n); }
const alive = i => i >= 0 && G.B.occ[G.B.list[i].c[0]] === i, last = a => a.c[a.c.length - 1];

/** Выпустить стрелку: свободна — уходит, занята — упирается и отнимает жизнь. */
function fire(i) {
  if (G.won || !alive(i) || G.bump[i]) return; const b = Arr.block(G.B, i); G.sel = -1;
  if (b < 0) {
    Arr.remove(G.B, i); G.gone.push(i); G.fly.push({ i, t: 0 }); if (G.tip === i) G.tip = -1; const k = G.gone.length / G.B.list.length; K.tone(300 + 340 * k, .2, 'triangle', .14, 700 + 500 * k); K.noise(.16, 2400, .05); K.buzz(10); pill(); if (!G.B.left) win(); return;
  }
  G.bump[i] = { t: 0, b, by: G.B.occ[G.B.list[i].ray[b]], hit: false }; G.hp--; G.miss++; if (G.hp <= 0) lose(); else if (G.miss === 1) K.tip('Путь занят. Сначала выпустите ту, что мешает', 2600);
}
function win() {
  G.won = 1e-6; G.wonAt = now; K.tip(''); K.tone('good'); K.buzz([10, 30, 20]); if (!K.race) return K.levelDone({ stars: 3 - G.miss - G.hints, stats: [['стрелок', G.B.list.length], ['ошибок', G.miss], ['подсказок', G.hints]], delay: 1300 }); K.score(++G.k); if (G.k >= G.set.length) K.finish({});
}
/** Жизни кончились. В гонке поле просто начинается сначала: потерянное время и есть наказание. */
function lose() { G.won = 1e-6; G.lost = true; if (!K.race) K.finish({ win: false, title: 'Жизни кончились', sub: `Осталось стрелок: ${G.B.left}`, again: 'Ещё раз', mode: 'level', stats: [['уровень', G.n]], delay: 1100 }); else K.toast('Жизни кончились, поле сначала'); }
function again() { if (G.won || !G.gone.length && !G.miss) return; const h = G.hints; open(G.n); G.hints = h; K.tone('tap'); }
/** Подсказка: из свободных — та, что открывает больше других. */
function hint() {
  if (G.won) return; if (K.race) return K.toast('В гонке подсказок нет'); if (alive(G.tip)) return K.tip('Стрелка уже подсвечена', 1400); const f = Arr.free(G.B).filter(i => !G.bump[i]); if (!f.length) return;
  const open = i => { const Q = { ...G.B, occ: G.B.occ.slice() }; Arr.remove(Q, i); return Arr.free(Q).length; }; G.tip = f.map(i => [i, open(i)]).sort((a, b) => b[1] - a[1])[0][0]; G.hints++; K.tone('ok'); K.tip('Эта стрелка может уйти', 1400);
}
/** Ближайшая к пальцу стрелка: на больших полях клетки мельче подушечки пальца. */
function pick(x, y) { let best = -1, d0 = Math.max(S * .8, 20); G.B.list.forEach((a, i) => { if (!alive(i)) return; a.c.forEach((c, j) => { const d = Math.hypot(x - (X + (c % G.B.w + .5) * S), y - (Y + ((c / G.B.w | 0) + .5) * S)) - (j === a.c.length - 1 ? S * .12 : 0); if (d < d0) { d0 = d; best = i; } }); }); return best; }
function key(code) {
  const v = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[code], w = G.B.w, at = i => { const c = last(G.B.list[i]); return [c % w, c / w | 0]; };
  if (v) { const l = G.B.list.map((a, i) => i).filter(alive); if (!l.length) return true; if (!alive(G.cur)) { G.cur = l[0]; return true; } const [x, y] = at(G.cur); let b = -1, d0 = 1e9; for (const i of l) { const [a, c] = at(i), f = (a - x) * v[0] + (c - y) * v[1], s = Math.abs((a - x) * v[1]) + Math.abs((c - y) * v[0]); if (i !== G.cur && f > 0 && f + s * 2.2 < d0) { d0 = f + s * 2.2; b = i; } } if (b >= 0) G.cur = b; return true; }
  if (code === 'Space' || code === 'Enter') { if (alive(G.cur)) fire(G.cur); else { const l = Arr.free(G.B); if (l.length) G.cur = l[0]; } return true; } const t = { KeyR: again, KeyH: hint }[code]; if (t) t(); return !!t;
}

/* ── Рисование ── */
function layout(a) { A = a; if (!G || !G.B) return; const B = G.B; S = Math.min((a.w - 22) / B.w, (a.h - 46) / B.h, 74); X = a.x + (a.w - S * B.w) / 2; Y = a.y + 32 + (a.h - 40 - S * B.h) / 2; }
const DIR = { R: [1, 0], L: [-1, 0], D: [0, 1], U: [0, -1] };
/** Точки стрелки, сдвинутой вдоль себя на s клеток. */
function pts(a, w, s) {
  const n = a.c.length - 1, d = DIR[a.d], at = q => { if (q >= n) { const c = a.c[n]; return [c % w + .5 + d[0] * (q - n), (c / w | 0) + .5 + d[1] * (q - n)]; } const i = Math.floor(q), f = q - i, c = a.c[i], e = a.c[i + 1]; return [c % w + .5 + (e % w - c % w) * f, (c / w | 0) + .5 + ((e / w | 0) - (c / w | 0)) * f]; };
  const out = [at(s)]; for (let i = Math.floor(s) + 1; i < s + n && i <= n; i++) out.push(at(i)); out.push(at(s + n)); return out;
}
/** Стрелка: толстая линия со скруглёнными поворотами и наконечник. */
function shape(g, a, w, s, u, x, y, color, wide = .24) {
  const p = pts(a, w, s).map(q => [x + q[0] * u, y + q[1] * u]), d = DIR[a.d], e = p[p.length - 1], tip = [e[0] + d[0] * u * .06, e[1] + d[1] * u * .06]; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = color; g.lineWidth = u * wide; g.beginPath(); g.moveTo(...p[0]);
  for (let i = 1; i < p.length - 1; i++) { const q = p[i], b = i + 1 < p.length - 1 ? p[i + 1] : tip, r = Math.min(u * .36, Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) * .5, Math.hypot(b[0] - q[0], b[1] - q[1]) * .5); g.arcTo(q[0], q[1], b[0], b[1], r); } g.lineTo(...tip); g.stroke();
  const k = u * (.27 + (wide - .24) * .5), h = [e[0] + d[0] * u * .02, e[1] + d[1] * u * .02]; g.lineWidth = u * .13; g.beginPath(); g.moveTo(h[0] + d[0] * u * .34, h[1] + d[1] * u * .34); g.lineTo(h[0] - d[1] * k, h[1] + d[0] * k); g.lineTo(h[0] + d[1] * k, h[1] - d[0] * k); g.closePath(); g.fill(); g.stroke();
}
function rainbow(g, a, w, s, u, x, y) { const p = pts(a, w, s), b = p[0], e = p[p.length - 1], d = DIR[a.d], gr = g.createLinearGradient(x + b[0] * u, y + b[1] * u, x + (e[0] + d[0] * .3) * u + .1, y + (e[1] + d[1] * .3) * u); gr.addColorStop(0, '#1e9bf0'); gr.addColorStop(.35, '#c13cf0'); gr.addColorStop(.7, '#ff5a7a'); gr.addColorStop(1, '#ffc51f'); return gr; }
function paint(g, a, w, s, u, x, y, color, glow) { if (K.neon) shape(g, a, w, s, u, x, y, (typeof color === 'string' ? color : '#ffffff') + '38', .42); else if (glow) shape(g, a, w, s, u, x, y, glow, .46); shape(g, a, w, s, u, x, y, color, K.neon ? .17 : .24); }
function back(g, W, H, k) { const gr = g.createLinearGradient(0, 0, 0, H); if (K.neon) { gr.addColorStop(0, '#080c1d'); gr.addColorStop(1, '#111a35'); } else if (K.dark) { gr.addColorStop(0, '#1b2a33'); gr.addColorStop(1, '#22303f'); } else { gr.addColorStop(0, SKY[k]); gr.addColorStop(1, K.mix(SKY[k], .45)); } g.fillStyle = gr; g.fillRect(0, 0, W, H); }
const inkNow = k => K.neon ? BR[k] : K.dark ? K.mix(BR[k], .55) : INK[k];
function heart(g, x, y, r, c, line) { g.beginPath(); g.moveTo(x, y + r * .9); g.bezierCurveTo(x - r * 1.7, y - r * .2, x - r * .8, y - r * 1.3, x, y - r * .4); g.bezierCurveTo(x + r * .8, y - r * 1.3, x + r * 1.7, y - r * .2, x, y + r * .9); if (line) { g.strokeStyle = c; g.lineWidth = 2; g.stroke(); } else { g.fillStyle = c; g.fill(); } }
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - (now || t))), B = G.B, k = tone(), ink = inkNow(k); now = t; back(g, A.W, A.H, k);
  for (let i = 0; i < HP; i++) { const x = X + S * B.w / 2 + (i - 1) * 30, y = A.y + 15, on = i < G.hp, z = G.hurt && i === G.hp ? t - G.hurt : 9; heart(g, x, y, z < .4 && !K.calm ? 10 + z * 16 : 10, on ? '#f0476a' : K.dark || K.neon ? '#ffffff55' : '#00000033', !on); }
  g.fillStyle = K.neon ? '#ffffff22' : K.dark ? '#ffffff20' : ink + '30'; B.list.forEach(a => { for (const c of a.c) if (B.occ[c] < 0) { g.beginPath(); g.arc(X + (c % B.w + .5) * S, Y + ((c / B.w | 0) + .5) * S, Math.max(1.5, S * .06), 0, 7); g.fill(); } });
  const sel = G.sel >= 0 ? G.sel : G.cur; if (alive(sel) && !G.won) { const a = B.list[sel], b = Arr.block(B, sel), l = b < 0 ? a.ray : a.ray.slice(0, b); g.fillStyle = b < 0 ? K.pal.good : K.pal.bad; for (const c of l) { g.beginPath(); g.arc(X + (c % B.w + .5) * S, Y + ((c / B.w | 0) + .5) * S, S * .1, 0, 7); g.fill(); } }
  B.list.forEach((a, i) => {
    if (!alive(i)) return; const z = G.bump[i]; let s = 0, color = ink, glow = '', x = X, y = Y; const born = K.calm ? 1 : Math.min(1, Math.max(0, (t - G.born) * 3 - i / B.list.length * 1.2)); if (!born) return;
    if (z) { z.t += dt; const far = Math.max(.22, z.b + .12), go = far / RUN; s = z.t < go ? z.t * RUN : Math.max(0, far - (z.t - go) * 9); color = z.t > go * .8 ? '#e5394f' : ink; if (z.t >= go && !z.hit) { z.hit = true; G.hurt = t; K.tone('bad'); K.noise(.12, 500, .2); K.buzz(60); } if (z.t > go + far / 9 + .35) delete G.bump[i]; }
    else for (const q in G.bump) { const h = G.bump[q]; if (h.by === i && h.hit && !K.calm) { const d = DIR[B.list[q].d], f = Math.max(0, .3 - (h.t - h.b / RUN)) * Math.sin(h.t * 60) * S * .3; x += d[0] * f; y += d[1] * f; } }
    if (i === G.tip) glow = `rgba(255,190,40,${K.calm ? .7 : .45 + .35 * Math.sin(t * 6)})`; if (i === sel) { glow = K.dark ? '#ffffff40' : '#ffffffd0'; if (K.neon) color = '#ffffff'; } if (K.neon && i === G.tip) color = Math.sin(t * 6) > 0 || K.calm ? '#ffd24a' : ink; g.globalAlpha = born; paint(g, a, B.w, s, S, x, y, color, glow); g.globalAlpha = 1;
  });
  for (const f of G.fly) { const a = B.list[f.i]; f.t += dt; const s = f.t * 5 + f.t * f.t * 34; f.s = s; paint(g, a, B.w, s, S, X, Y, rainbow(g, a, B.w, s, S, X, Y), K.calm ? '' : '#ffffff70'); if (!K.calm && Math.random() < .6) { const p = pts(a, B.w, s)[0]; G.fx.push({ x: X + p[0] * S, y: Y + p[1] * S, vx: (Math.random() - .5) * 60, vy: (Math.random() - .5) * 60, t: 0, c: ['#ffc51f', '#ff5a7a', '#c13cf0', '#1e9bf0'][Math.random() * 4 | 0] }); } }
  G.fly = G.fly.filter(f => f.s < Math.max(A.W, A.H) / S + B.list[f.i].c.length); for (const q of G.fx) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; const r = S * .16 * (1 - q.t / .6); if (r > 0) star(g, q.x, q.y, r, q.c); } G.fx = G.fx.filter(q => q.t < .6).slice(-70);
}
function star(g, x, y, r, c) { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * .35 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fillStyle = c; g.fill(); }
const K = KuGame({
  id: 'arrows', title: 'Указатели', sub: 'Выпустите с поля все стрелки по одной', color: '#1f9fc4', heroText: '#0b6f8c',
  rules: '<p>Нажмите на стрелку — она уползёт туда, куда смотрит её наконечник. Если на пути стоит другая стрелка, она упрётся и вернётся, а вы потеряете одну жизнь из трёх.</p><p>Уберите все стрелки. Порядок есть всегда: ищите ту, перед которой свободно до самого края.</p><p>Пока палец на стрелке, видно, куда она пойдёт. Передумали — уведите палец в сторону. Ошибки и подсказки уменьшают число звёзд.</p>', keys: 'С клавиатуры: стрелки выбирают указатель, пробел выпускает, R — заново, H — подсказка, P — пауза.',
  modes: [{ v: 'next', title: 'Играть', sub: K => K.data.lvl >= LEVELS.length ? 'все уровни пройдены' : 'уровень ' + (K.data.lvl + 1) }, { v: 'levels', title: 'Уровни', sub: K => `пройдено ${Math.min(K.data.lvl, LEVELS.length)} из ${LEVELS.length}` }],
  levels: { total: LEVELS.length, group: n => n < 9 ? 'Разминка' : n < 31 ? 'Просто' : n < 61 ? 'Средне' : n < 91 ? 'Сложно' : 'Очень сложно' },
  duel: { secs: 180, goal: 3 },
  tools: [{ id: 'again', icon: 'again', title: 'Заново', on: () => again() }, { id: 'hint', icon: 'hint', title: 'Подсказка', on: () => hint() }],
  start(mode, o) {
    if (mode === 'next') return K.play('level', { n: Math.min(LEVELS.length, K.data.lvl + 1) });
    G = { hints: 0, k: 0 }; if (mode === 'duel') { const r = K.rnd(o.seed); G.set = [26 + r.int(12), 40 + r.int(15), 58 + r.int(16)]; open(G.set[0]); K.tip('Кто первым очистит три поля'); return; }
    open(o.n); if (o.load) {
      const s = o.load; if (!Array.isArray(s.gone) || !(s.hp > 0 && s.hp <= HP)) throw new Error('Испорченная партия'); for (const i of s.gone) { if (!Number.isInteger(i) || !G.B.list[i] || !alive(i) || Arr.block(G.B, i) >= 0) throw new Error('Испорченный порядок'); Arr.remove(G.B, i); G.gone.push(i); } if (!G.B.left) throw new Error('Пустое поле');
      G.hp = s.hp | 0; G.miss = HP - G.hp; G.hints = Math.max(0, s.hints | 0); pill();
    } else if (o.n < 3) K.tip('Нажмите на стрелку, перед которой нет других');
  },
  save: () => G && !G.won && (G.gone.length || G.miss || G.hints) ? { gone: G.gone, hp: G.hp, hints: G.hints } : null,
  step(dt) { if (G.won && K.race && (G.won += dt) > (G.lost ? 1.3 : .9)) { open(G.lost ? G.n : G.set[G.k]); G.lost = false; layout(K.A); } },
  layout, draw, key,
  down(x, y, id) { if (fast !== null) return; fast = id; G.cur = -1; G.sel = pick(x, y); }, move(x, y, id) { if (id === fast && G.sel >= 0 && pick(x, y) !== G.sel) G.sel = -1; }, up(x, y, id, off) { if (id !== fast) return; fast = null; const i = G.sel; G.sel = -1; if (i >= 0 && !off && K.on) fire(i); },
  hero(g, w, h, t, Z) {
    const gr = g.createLinearGradient(0, 0, 0, h); if (K.neon) { gr.addColorStop(0, '#9fdcf0'); gr.addColorStop(.3, '#17304a'); gr.addColorStop(1, '#0a1022'); } else { gr.addColorStop(0, '#d5f1f8'); gr.addColorStop(1, '#a9dcea'); } g.fillStyle = gr; g.fillRect(0, 0, w, h); if (Z.h < 40) return;
    const B = HERO[Z.w > Z.h * 1.5 ? 1 : 0], s = Math.min(Z.w / B.w, Z.h / B.h, 96), x = Z.x + (Z.w - s * B.w) / 2, y = Z.y + (Z.h - s * B.h) / 2, k = K.calm ? 1.12 : t * .8 % (B.list.length + 2); g.beginPath(); g.rect(Z.x, Z.y, Z.w, Z.h); g.clip();
    HERORD[B === HERO[0] ? 0 : 1].forEach((i, j) => { const q = (k - j - .6) / .8, a = B.list[i]; if (q <= 0) paint(g, a, B.w, 0, s, x, y, K.neon ? '#19c3f0' : '#26424f'); else { const m = q * 4 + q * q * 14; if (m < 26) paint(g, a, B.w, m, s, x, y, rainbow(g, a, B.w, m, s, x, y), '#ffffff70'); } });
  }
});
const HERO = [Arr.parse('5x5:20UUURRD,22RR,18RUU,8ULL'), Arr.parse('8x3:16UURRD,17RRR,4RRR,12RRR,21RR')], HERORD = HERO.map(B => (Arr.order(B) || [B.list.map((a, i) => i)]).flat());
K.ready();
