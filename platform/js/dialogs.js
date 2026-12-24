'use strict';
/* Сообщения и вопросы платформы (вместо системных alert/confirm/prompt) */
function toast(msg, type = '') {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (type ? ' ' + type : '');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = 'toast'; }, Math.min(6000, 2400 + String(msg).length * 30));
}

/** ask({title, text, ok, cancel, alt, danger, input}) → true | false | 'alt' | строка (если есть input) */
function ask(o) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'dlg';
    d.innerHTML = `<form method="dialog"><h2>${esc(o.title)}</h2>${o.text ? `<p class="muted">${esc(o.text)}</p>` : ''}
      ${o.input !== undefined ? `<label class="field"><span>${esc(o.label || '')}</span><input value="${esc(o.input)}" maxlength="${o.max || 120}"></label>` : ''}
      <div class="dlg-btns">${o.cancel === null ? '' : `<button class="btn ghost" value="no" type="button">${esc(o.cancel || 'Отмена')}</button>`}
      ${o.alt ? `<button class="btn" value="alt" type="button">${esc(o.alt)}</button>` : ''}
      <button class="btn primary${o.danger ? ' danger' : ''}" value="ok">${esc(o.ok || 'Да')}</button></div></form>`;
    document.body.append(d);
    let result = false;
    const inp = d.querySelector('input');
    d.querySelectorAll('button[type=button]').forEach(b => { b.onclick = () => { result = b.value === 'alt' ? 'alt' : false; d.close(); }; });
    d.querySelector('form').onsubmit = () => { result = inp ? inp.value.trim() : true; };
    d.onclose = () => { d.remove(); resolve(result); };
    d.showModal();
    if (inp) inp.select();
  });
}

function errorState(e, retry) {
  return `<div class="empty"><b>Не получилось загрузить</b>${esc(e?.message || 'Ошибка')}<br><button class="btn sm" onclick="${retry}()">Повторить</button></div>`;
}
