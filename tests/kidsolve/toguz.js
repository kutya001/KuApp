/* Тогуз коргоол в «Школе логики»: решатель считает ответ сам (TgKid) и нажимает настоящие лунки. */
(() => {
  const pit = (st, i) => st.querySelector(`.tgb [data-i="${i}"]`);
  Object.assign(window.KID_SOLVE, {
    async tgfind({ q, st }) { const n = q.me.length; pit(st, q.want[0] === 'k' ? q.want : (q.want[0] === 'f' ? n : 0) + +q.want[1] - 1).click(); },
    async tglast({ q, st }) { pit(st, Toguz.look(TgKid.pos(q), q.from - 1).last).click(); },
    async tgmove({ q, st }) { pit(st, TgKid.good(q)[0]).click(); },
    async tgcount({ q, st }) { st.querySelector(`.opt[data-q="${TgKid.count(q)}"]`).click(); },
    async tgplan({ q, st, until }) { let a = TgKid.pos(q); const w = TgKid.solo(a, q.k, q.get); for (const [i, m] of w.entries()) { await until(() => cur.done || st.querySelector('.tgi b').textContent.startsWith('Ход ' + (i + 1))); pit(st, m).click(); } },
    async tgduo({ q, st, until }) { const a = TgKid.pos(q), m = TgKid.firsts(a, q.get)[0], b = Toguz.after(a, m), c = Toguz.after(b, TgKid.reply(b)); pit(st, m).click(); await until(() => st.querySelector('.tgi b').textContent === 'Второй ход'); pit(st, Toguz.legal(c).find(x => Toguz.kaz(Toguz.after(c, x), 0) >= q.get)).click(); }
  });
})();
