'use strict';
/* Доступ к играм и приложениям. Что открыто, решает база (my_access), настраивает администратор: Управление → Доступ.
 * Последний ответ хранится на устройстве, чтобы меню работало без сети. Меню — не защита: очки, игру по сети
 * и доступ Claude база проверяет сама. */
const Access = (() => {
  const WAIT_MS = 4000, STALE_MS = 60000;
  let data = null, job = null, at = 0, failed = null, key = '', peek = null;       // peek — меню глазами другого человека (только администратор)
  const who = () => KuCloud.user?.playerId || '';
  const free = () => !KuCloud.configured || isAdmin();
  const now = () => { if (data?.who !== who()) data = store.json(LS.access, null); return data?.who === who() && Array.isArray(data.open) ? data : null; };

  /** Детский аккаунт: вид и правила — в kids.js. Нет ответа о доступе — ребёнку закрыто всё, а не открыто. */
  const kid = () => !!KuCloud.user && !!(KuCloud.user.kid || now()?.kid);
  const open = id => { if (peek) return peek.open.has(id); const d = now(); return free() || (d ? !!d.all || d.open.includes(id) : failed === who() && !kid()); };
  /** Гостю это откроет регистрация — в меню показываем с замком. */
  const later = id => peek ? peek.later.has(id) : !free() && !KuCloud.user && !!now()?.later?.includes(id);
  /** Известно ли, что показывать. Нет ни связи, ни прошлого ответа — показываем всё. */
  const ready = () => !!peek || free() || !!now() || failed === who();

  function load() {
    if (!KuCloud.configured) return Promise.resolve();
    const mine = who();
    if (job?.who === mine) return job.done;
    const run = { who: mine }; job = run;
    const ask = KuCloud.rpc('my_access').then(d => {
      if (who() !== mine) return;
      const next = { who: mine, all: !!d.all, open: d.open || [], later: d.later || [], kid: !!d.kid }, was = JSON.stringify(data);      // именно то, по чему построено меню: в хранилище ответ могла уже положить другая вкладка
      data = next; failed = null; at = Date.now(); store.set(LS.access, JSON.stringify(next)); window.KuKids?.set(d.kid);
      if (!!KuCloud.user?.kid !== next.kid && KuCloud.user) KuCloud.patchUser({ kid: next.kid });      // режим переключили, пока человек был на сайте
      if (was !== JSON.stringify(next)) buildCatalog();
    }).catch(() => { if (who() === mine && !now()) { failed = mine; buildCatalog(); } }).finally(() => { if (job === run) job = null; });
    // связь есть, но сервер молчит: не держать человека перед пустым меню
    const slow = new Promise(r => setTimeout(r, WAIT_MS)).then(() => { if (who() === mine && !ready()) { failed = mine; buildCatalog(); } });
    return run.done = Promise.race([ask, slow]);
  }
  KuCloud.onUser(() => { const k = who() + (isAdmin() ? '!' : ''); if (k === key) return; key = k; peek = null; buildCatalog(); load(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > STALE_MS) load(); });
  key = who() + (isAdmin() ? '!' : '');

  return { open, later, ready, load, get kid() { return kid(); }, get peek() { return peek; },
    look(p) { peek = p; buildCatalog(); go(p ? 'games' : 'admin'); } };
})();
