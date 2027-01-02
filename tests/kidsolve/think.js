/* Решатели курсов «Счёт», «Весы», «Фигуры», «Отличия», «Кто где живёт»: нажимают те же кнопки, что и ребёнок. Ответы — из Think (logic-think.js). */
{
  const nth = (st, sel, i) => st.querySelectorAll(sel)[i].click(), type = (st, n) => { for (const d of String(n)) st.querySelector(`.th-keys [data-d="${d}"]`).click(); };
  const shape = ({ q, st }) => nth(st, '.th-opts .opt', Think.shape(q).ok), pointAt = (b, x, y) => { const p = new DOMPoint(x, y).matrixTransform(b.querySelector('svg').getScreenCTM()); b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: p.x, clientY: p.y })); };
  Object.assign(window.KID_SOLVE, {
    numTally: async ({ q, st }) => { Think.things(q).forEach((x, i) => { if (!q.find || x === q.find) nth(st, '.th-it', i); }); const n = Think.tally(q); nth(st, '.th-opts .opt', Think.near(n).indexOf(n)); },
    numMore: async ({ q, st }) => nth(st, 'button.th-plate', Think.more(q)),
    numEven: async ({ q, st }) => { const to = q.to ?? (q.l[0] + q.l[1]) / 2, k = q.l[0] > to ? 0 : 1; for (let n = Math.abs(q.l[0] - to); n; n--) st.querySelector(`[data-p="${k}"] .th-it`).click(); },
    numCalc: async ({ q, st }) => { const n = Think.val(q.e); if (q.pick) nth(st, '.th-one', Think.near(n).indexOf(n)); else type(st, n); },
    numSign: async ({ q, st }) => nth(st, '.th-opts .opt', ['<', '=', '>'].indexOf(Think.sign(q))),
    numFill: async ({ q, st }) => { const f = Think.cellsOf(q).flat(), a = Think.fill(q)[0]; const hole = [...st.querySelectorAll('.hole')]; f.flatMap((x, i) => x === null ? [i] : []).forEach((i, k) => { hole[k].click(); type(st, a[i]); }); },
    numPick: async ({ q, st }) => { for (const i of Think.pick(q)[0]) nth(st, '.th-opts .opt', i); },
    scHeavy: async ({ q, st }) => nth(st, '.th-opts .opt', Think.mix(Think.names(q.s), q.id).indexOf(Think.heavy(q))),
    scRank: async ({ q, st }) => { for (const k of Think.rank(q)) st.querySelector(`.th-tray [data-k="${k}"]`).click(); },
    scBal: async ({ q, st }) => { Think.balance(q)[0].forEach((x, i) => { for (let n = x < 0 ? 2 : x; n; n--) st.querySelector(`.th-tray [data-i="${i}"]`).click(); }); st.querySelector('.th-go')?.click(); },
    scSwap: async ({ q, st }) => type(st, Think.swap(q)[0]),
    scCoin: async ({ q, st }) => { let s = Think.coins(q); for (let w = q.w; w && Think.left(s) > 1; w--) { const p = Think.place(s, w), on = [...st.querySelectorAll('.th-coins .opt')]; on.forEach(b => { if (b.matches('.lf, .rt')) b.click(); }); p.L.forEach((a, i) => { on[a].click(); on[p.R[i]].click(); }); s = Think.answer(s, p.L, p.R, w - 1).s; st.querySelector('.th-acts .primary').click(); } if (!st.querySelector('.th-coins.ask')) nth(st, '.th-acts .ku-btn', 1); nth(st, '.th-coins .opt', s.findIndex(x => x !== 'g')); },
    shShade: async x => shape(x), shLack: async x => shape(x), shTurn: async x => shape(x),
    shCubes: async x => { if (x.q.o) shape(x); else type(x.st, Think.cubes(x.q)); },
    shNet: async x => { if (x.q.ask === 'against') x.st.querySelector(`.th-net [data-c="${Think.against(x.q.net, x.q.q)}"]`).click(); else shape(x); },
    /* повернуть кнопкой и нажать на место; поворот узнаём по рисунку фигуры */
    shTan: async ({ q, st }) => {
      const pts = b => b.querySelector('polygon').getAttribute('points'), want = p => Think.turned(p.k, p.r, p.f).map(a => a.join()).join(' ');
      for (const p of Think.tangram(q)) { const b = st.querySelector(`.th-tray [data-i="${p.i}"]`); if (!b.classList.contains('glow')) b.click(); for (let f = 0; f < 2 && pts(b) !== want(p); f++) { for (let n = 0; n < 4 && pts(b) !== want(p); n++) st.querySelector('.th-rot').click(); if (pts(b) !== want(p)) st.querySelector('.th-flip').click(); } const [w, h] = Think.size(Think.turned(p.k, p.r, p.f)); let at = null; for (const e of p.c) { const x = (e >> 2) % 12 + [.5, .8, .5, .2][e % 4], y = Math.floor((e >> 2) / 12) + [.2, .5, .8, .5][e % 4], d = Math.hypot(x - p.x - w / 2, y - p.y - h / 2); if (!at || d < at[2]) at = [x, y, d]; } pointAt(st.querySelector('.th-board'), at[0], at[1]); }
    },
    dfScene: async ({ q, st }) => { Think.diffs(q).forEach((d, i) => { const [, x, y] = TH_SCENES[q.s].p[d.id].split(' ').map(Number); pointAt(st.querySelectorAll('.th-scene')[i % 2], d.op === 'm' ? x + (x > 120 ? -8 : 8) : x, d.op === 'v' ? y - 6 : y); }); },
    dfSpot: async ({ q, at }) => at(Think.lone(Think.spot(q))),
    dfTwin: async ({ q, st }) => { for (const i of Think.twins(q.l)) nth(st, '.th-twins .opt', i); },
    dfLaw: async ({ q, st }) => { const ok = Think.law(q); nth(st, '.th-opts .opt', Think.mix([ok, ...q.o], q.id + q.p).indexOf(ok)); },
    /* половину — «предмет, потом место», половину — «место, потом предмет» */
    hmHome: async ({ q, st }) => { const a = Think.homes(q)[0], e = Think.empty(q); let n = 0; a.forEach((r, y) => r.forEach((v, x) => { if (e[y][x]) return; const cell = () => st.querySelector(`.th-cell[data-r="${y}"][data-c="${x}"]`), item = () => st.querySelector(`.th-tray [data-v="${v}"]`); if (item() && n++ % 2) { item().click(); cell().click(); } else { cell().click(); item().click(); } })); },
    hmLiar: async ({ q, st }) => { for (const [k, v] of Object.entries(Think.liars(q)[0])) st.querySelector(`.th-tg[data-p="${k}"][data-v="${v}"]`).click(); st.querySelector('.th-go').click(); },
    hmChest: async ({ q, st }) => nth(st, '.th-chest', Think.chest(q)[0])
  });
}
