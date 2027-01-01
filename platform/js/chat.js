'use strict';
/* Чат в меню. Сам чат — shared/js/ku-chat.js; здесь окно и счётчик непрочитанных.
 * Открыть откуда угодно: кнопка с атрибутом data-chat; счётчик новых внутри неё — элемент с data-chat-n. Пока чат недоступен, такие кнопки спрятаны. */
const Chat = (() => {
  let dlg = null, off = null, unread = null, want = new URLSearchParams(location.search).get('go') === 'chat';      // ?go=chat — кнопка «Открыть чат» из Telegram
  const ready = () => !!KuCloud.user && !KuCloud.user.gate;
  function draw() {
    const on = ready() && unread !== null, n = dlg ? 0 : unread;
    document.querySelectorAll('[data-chat]').forEach(b => { b.hidden = !on; b.setAttribute('aria-label', n ? `Чат, новых: ${n}` : 'Чат'); });
    document.querySelectorAll('[data-chat-n]').forEach(b => { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; });
  }
  /** Сколько непрочитанных: приходит с отметкой «я на сайте». null — чат этому игроку закрыт, undefined — база его ещё не знает. */
  function count(n) {
    unread = n ?? null; draw();
    if (unread !== null && !off) off = KuChat.hub.on('chat:' + KuCloud.user.playerId, (event, m) => {
      if (event === 'new' && m.to === KuCloud.user?.playerId) unread++; else if (event === 'read') unread = m.unread ?? unread; else return;      // прочитал здесь, в игре или на другом устройстве
      draw();
    });
    if (unread === null) { off?.(); off = null; }
  }
  function open() {
    want = false;
    if (dlg) return;
    if (!ready()) { if (!KuCloud.user) openLogin('login'); return; }
    dlg = document.createElement('dialog'); dlg.className = 'chat-dlg'; dlg.setAttribute('aria-label', 'Чат');
    document.body.append(dlg);
    dlg.showModal();      // сначала показать: чат сам решает по ширине, одна колонка или две
    const view = KuChat.mount(dlg, { notify: true, onClose: () => dlg.close() });
    dlg.addEventListener('keydown', e => { if (KuChat.key(e)) e.stopPropagation(); });
    dlg.addEventListener('cancel', e => { if (view.back()) e.preventDefault(); });      // «Назад» телефона — сначала шаг внутри чата
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.onclose = () => { if (unread !== null) unread = view.unread ?? unread; view.destroy(); dlg.remove(); dlg = null; draw(); };
    draw();
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-chat]')) open(); });
  let who = KuCloud.user?.playerId;
  KuCloud.onUser(u => {
    if (u?.playerId !== who) { who = u?.playerId; off?.(); off = null; unread = null; dlg?.close(); }
    draw(); if (want && ready()) open();
  });
  window.addEventListener('load', () => { if (want) { if (ready()) open(); else if (!KuCloud.user) openLogin('login'); } });
  return { open, count };
})();
