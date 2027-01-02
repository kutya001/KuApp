/* Шахматные курсы «Школы логики»: нажимаем то, что подсказывает решатель (ctl.next), пока задание не решено. Кнопки настоящие, соперник отвечает сам. */
(() => {
  const go = async ({ wait, ctl }) => { for (let k = 0; k < 900 && !cur.done; k++) { const l = ctl.next(); for (const b of l) { b.click(); await wait(8); } await wait(l.length ? 20 : 30); } };
  Object.assign(window.KID_SOLVE, Object.fromEntries(['chrun', 'chsolo', 'chput', 'chpick', 'chnum', 'chstate', 'chvote', 'chgame', 'chmove', 'chline', 'chend'].map(t => [t, go])));
})();
