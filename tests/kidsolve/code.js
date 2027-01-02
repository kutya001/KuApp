/* Решатели курсов про алгоритмы: только нажатия на настоящие кнопки, ответы — из KidCode. */
Object.assign(window.KID_SOLVE, (() => {
  const K = KidCode, press = (st, s) => { const b = st.querySelector(s); if (!b) throw Error('нет кнопки ' + s); b.click(); };
  return {
    async hanoi({ q, st, wait }) { const pegs = st.querySelectorAll('.hn-peg'); for (const [a, b] of K.hWay(q)) { pegs[a].click(); await wait(2); pegs[b].click(); await wait(2); } },
    async river({ q, st, until, wait }) { let s = K.rvStart(q); for (const g of K.rvWay(q)) { for (const x of g) if (!st.querySelector(`.rv-boat [data-p="${x}"]`)) press(st, `.rv-bank [data-p="${x}"]`); const r = K.rvGo(q, s, g); s = r.s; const was = st.querySelector('.cd-info b').textContent; press(st, '.rv-go'); await until(() => cur.done || st.querySelector('.cd-info b').textContent !== was); await wait(5); } },
    async crack({ q, st, until, wait }) {
      const clues = q.live ? [] : q.clues, put = code => { for (const k of code) press(st, `.ck-key[data-k="${k}"]`); press(st, '.ck-ok'); }; if (!q.live) return put(K.ckLeft(q, clues)[0]);
      for (let n = 0; n < q.live && !cur.done; n++) { put(K.ckNext(q, clues)); if (cur.done) return; clues.push(JSON.parse([...st.querySelectorAll('.ck-row')].at(-1).dataset.g)); await wait(5); }
    },
    async nim({ q, st, until }) {
      const solo = q.heaps.length === 1, left = () => [...st.querySelectorAll('.nm-heap')].map(h => h.querySelectorAll('i:not(.no)').length); if (q.pick) press(st, `.nm-first[data-f="${K.nmWin(q, q.heaps) ? 1 : 0}"]`);
      while (!cur.done) { await until(() => cur.done || st.querySelector(solo ? '.nm-take:not(:disabled)' : '.cd-chip.on') && !st.querySelector('.out') && /твой/.test(st.textContent) || q.find); if (cur.done) return; const h = left(), m = K.nmGood(q, h)[0]; if (solo) press(st, `.nm-take[data-n="${m[1]}"]`); else { for (let i = 0; i < m[1]; i++) press(st, `.nm-heap[data-h="${m[0]}"]`); press(st, '.nm-take'); } await until(() => cur.done || left().join() !== h.join()); if (q.find) return; }
    },
    async stick({ q, st }) { const [a, b] = K.stSolve(q)[0]; if (q.do === 'move') a.forEach((x, i) => { press(st, `.st-b[data-i="${x}"]`); press(st, `.st-b[data-i="${b[i]}"]`); }); else for (const i of q.do === 'add' ? b : a) press(st, `.st-b[data-i="${i}"]`); },
    async prog({ q, st }) {
      const put = l => { for (const x of l) { press(st, `.pg-key[data-c="${x.k ? x.c + x.k : x.c}"]`); if (x.b) { for (let n = 2; n < x.n; n++) { const c = [...st.querySelectorAll('.pg-car')][0].closest('.pg-blk'); c.querySelector(':scope > .pg-t').click(); } put(x.b); st.querySelector('.pg-car').closest('.pg-blk').querySelector(':scope > .pg-cap').click(); } } }, P = K.pgParse(q.way);
      put(P.main); if (P.a.length) { press(st, '.pg-strip.proc'); put(P.a); } press(st, '.pg-go');
    },
    async progbug({ q, st, wait }) { const [i, fix] = K.pgBugs(q)[0]; st.querySelectorAll('.pg-prog .pg-t')[i].click(); await wait(20); press(st, `.pg-key[data-c="${fix}"]`); },
    async progask({ q, at }) { at(K.pgRun(K.pgMap(q.map), K.pgParse(q.from)).i); },
    async codeask({ q, st }) { press(st, `.qa-n[data-n="${K.answer(q)}"]`); }
  };
})());
