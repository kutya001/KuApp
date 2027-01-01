'use strict';
/* Облако: сохранены ли записи в аккаунте. Сама синхронизация — в платформе (platform/js/saves.js); открыто отдельно от неё — записи только здесь. */
const Cloud = (() => {
  const api = () => { try { return window.parent !== window ? window.parent.PlatformAPI : null; } catch { return null; } };
  const get = () => { const c = api()?.system?.cloud; return c ? c() : { state: 'alone', text: '' }; };
  const INFO = {
    alone: ['Записи только на этом устройстве', 'Откройте «Мой учёт» из KuApp и войдите — записи сохранятся в вашем аккаунте.', 'Открыть KuApp'],
    guest: ['Записи только на этом устройстве', 'Войдите в аккаунт — они сохранятся в облаке и появятся на других устройствах.', 'Войти'],
    off: ['Записи только на этом устройстве', 'У этой копии сайта нет облака. Сохраните резервную копию: Ещё → Данные.', ''],
    error: ['Не сохранено в облаке', '', 'Повторить'], wait: ['Облако ждёт', '', ''], offline: ['Нет связи', 'Записи целы на устройстве и уйдут в облако, когда появится интернет.', ''],
    busy: ['Сохраняем в облако…', '', ''], ok: ['Сохранено в облаке', '', '']
  };
  /** Остров «записи не в облаке» для Обзора; если всё в порядке — пусто. */
  function island() {
    const c = get(); if (Store.empty || !['alone', 'guest', 'off', 'error', 'wait'].includes(c.state)) return '';
    const [n, text, btn] = INFO[c.state];
    return `<section class="card cloud">${ic('cloud')}<div><b>${n}</b><small>${esc(Desk.on ? (text || c.text).replace('Ещё → ', '') : text || c.text)}</small></div>${btn ? `<button type="button" class="btn" data-act="cloud">${btn}</button>` : ''}</section>`;
  }
  /** Строка для раздела «Данные»: состояние есть всегда. */
  function line() {
    const c = get(), [n, text, btn] = INFO[c.state] || INFO.busy, ok = c.state === 'ok';
    return `<div class="row cloud-line"><span><b class="${ok ? 'good' : ['busy', 'offline', 'wait'].includes(c.state) ? '' : 'bad'}">${ok ? ic('check') : ''}${n}</b><small>${esc(ok ? c.text.replace('Сохранено в облаке, ', '') : text || c.text)}</small></span>${btn ? `<button type="button" class="btn" data-act="cloud">${btn}</button>` : ''}</div>`;
  }
  Acts.cloud = () => { const s = get().state, p = api(); if (s === 'guest') p.ui.openLogin(); else if (s === 'error') p.system.saved(); else location.href = '../../?app=finance'; };
  let last = '';
  const heard = () => { if (document.readyState === 'loading') return; const s = get().state; if (s === last) return; last = s; if (['home', 'data'].includes(page) && !sheets.length) refresh(); };      // ответ сервера раньше конца загрузки ждёт: остальных файлов приложения ещё нет
  addEventListener('ku-cloud', heard); document.addEventListener('DOMContentLoaded', heard);
  return { island, line, saved: () => api()?.system?.saved?.() };
})();
