'use strict';
/* «Claude в чате»: адрес для подключения, кто подключён, что сделал Claude, отмена и отключение.
 * Сам сервер — supabase/functions/finance; журнал — finance_log, отмена — теми же правилами, что на сервере (changes.js). */
const Chat = (() => {
  const cloud = () => { try { return window.parent !== window && window.parent.KuCloud || null; } catch { return null; } };
  const address = () => { return cloud()?.configured ? location.origin + '/api/mcp' : ''; };
  const ready = () => !!(cloud()?.configured && cloud().user && address());
  const SCOPE = { finance: 'Мой учёт', diary: 'Мой дневник', 'finance diary': 'Мой учёт и Мой дневник' };
  let log = null, grants = null, err = '', run = 0;
  const card = () => `<section class="card"><h3>Claude в чате</h3><p>Ведите учёт прямо в Claude: «обед 380 с карты», фото чека, «сколько ушло на еду?». Ключ не нужен.</p><button type="button" class="btn" data-act="chatOpen">${ic('spark')}Подключить и посмотреть журнал</button></section>`;
  const when = v => FinCore.stampRu(Math.floor(+new Date(v) / 1000 - new Date(v).getTimezoneOffset() * 60));
  async function load() {
    const my = ++run, c = cloud(); err = '';
    try {
      const [l, g] = await Promise.all([c.rpc('finance_log', { p_limit: 50 }), c.rpc('connect_list')]);
      if (my !== run) return; log = l; grants = g;
    } catch (e) { if (my !== run) return; err = e.message; }
    if (page === 'chat') refresh();
  }
  function draw(main) {
    if (!ready()) { main.innerHTML = `<div class="narrow"><section class="card"><h3>Нужен аккаунт</h3><p>Claude работает с записями из облака. Откройте «Мой учёт» из KuApp и войдите в аккаунт.</p>${cloud()?.configured ? '<button type="button" class="btn main" data-act="chatLogin">Войти</button>' : ''}</section></div>`; return; }
    const linked = grants?.length, list = !log ? `<p class="hint">${err ? esc(err) : 'Загружаем…'}</p>${err ? '<button type="button" class="btn" data-act="chatLoad">Повторить</button>' : ''}` : !log.length ? '<p>Пока ничего. Здесь появится всё, что Claude запишет, изменит или удалит.</p>'
      : `<div class="rows chat-log">${log.map(x => `<div class="row"><span><b>${esc(x.note)}</b><small>${esc(when(x.at))}${x.undone && !x.note.startsWith('Отменено') ? ', отменено' : ''}</small></span>${x.undone ? '' : `<button type="button" class="btn" data-act="chatUndo" data-id="${x.id}">Отменить</button>`}</div>`).join('')}</div>`;
    main.innerHTML = `<div class="narrow">
      <section class="card"><h3>${linked ? 'Подключено' : 'Как подключить'}</h3>${linked ? `<div class="rows">${grants.map(g => `<div class="row"><span><b>${esc(g.name)}</b><small>${SCOPE[g.scope] || SCOPE.finance}, с ${esc(when(g.at))}</small></span><button type="button" class="btn danger" data-act="chatOff" data-id="${g.id}">Отключить</button></div>`).join('')}</div><details><summary>Как подключить ещё</summary>` : ''}
        <ol class="steps"><li>Скопируйте адрес.</li><li>На сайте claude.ai откройте «Настройки» → «Коннекторы» и добавьте свой коннектор. Вставьте адрес, название — «KuApp».</li><li>Нажмите «Подключить», войдите в KuApp, отметьте разделы и выберите «Разрешить».</li></ol>
        <label class="fld"><span class="lbl">Адрес</span><input id="chat-url" readonly value="${esc(address())}"></label><button type="button" class="btn main" data-act="chatCopy">Скопировать адрес</button><p class="hint">Подключённое на сайте работает и в приложении Claude на телефоне.</p>${linked ? '</details>' : ''}</section>
      <section class="card"><h3>Что сделал Claude</h3>${list}</section>
      <section class="card"><h3>Что важно знать</h3><p>Claude видит только разделы, которые вы отметили при подключении: игры, пароль и управление сайтом ему закрыты. Он видит записи, которые уже в облаке. Правку, удаление и длинный список он сначала показывает и ждёт вашего «да».</p></section></div>`;
  }
  Object.assign(Acts, {
    chatOpen: () => { run = 0; log = grants = null; err = ''; go('chat'); },
    chatLoad: () => { err = ''; load(); refresh(); },
    chatLogin: () => { try { window.parent.PlatformAPI.ui.openLogin(); } catch {} },
    async chatCopy() { const i = $('chat-url'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } toast('Адрес скопирован'); },
    async chatOff(d) {
      if (!await KuArcade.confirm(`Claude больше не увидит ${grants?.find(g => g.id === +d.id)?.scope === 'finance diary' ? 'ни учёт, ни дневник' : 'эти записи'} и не сможет ничего записать. Уже записанное останется.`, { title: 'ОТКЛЮЧИТЬ ДОСТУП?', ok: 'Отключить', cancel: 'Отмена', danger: true })) return;
      try { await cloud().rpc('connect_revoke', { p_id: +d.id }); toast('Доступ отключён'); load(); } catch (e) { KuArcade.alert(e.message, { title: 'Не отключено' }); }
    },
    async chatUndo(d, btn) {
      const c = cloud(), id = +d.id; if (Chat.busy) return; Chat.busy = true; if (btn) btn.disabled = true;
      try {
        await window.parent.PlatformAPI.system.pull?.();                        // записи Claude могли ещё не дойти до этого устройства
        const [x] = await c.rpc('finance_log', { p_id: id }); if (!x || x.undone) throw new Error('Это действие уже отменено');
        const probe = FinCore.deserialize(Store.raw).data, can = FinChanges.undo(probe, x.ops); if (!can.done) throw new Error('Эти записи с тех пор изменили или их ещё нет на этом устройстве');
        if (!await c.rpc('finance_undone', { p_id: id })) throw new Error('Это действие уже отменено');
        let r; if (Store.change(D => { r = FinChanges.undo(D, x.ops); })) toast(r.kept ? `Отменено, но часть записей (${r.kept}) оставлена: их потом правили` : 'Отменено');
      } catch (e) { KuArcade.alert(e.message, { title: 'Не отменено' }); }
      Chat.busy = false; load();
    }
  });
  Pages.chat = { title: 'Claude в чате', tab: 'more', up: 'data', add: () => [], draw(main) { if (ready() && !log && !err && !run) load(); draw(main); } };
  addEventListener('ku-cloud', () => { if (page === 'chat' && ready() && !log && !run) load(); });
  return { card, busy: false };
})();
