'use strict';
/* Ярлык игры на рабочий стол. Сайт не может поставить его сам: страница link.html?app=<id> подключает описание
 * links/<id>.json со своим именем и картинкой, а подтверждает установку игрок. Файлы links/ делает scripts/make-links.py. */
const isStandalone = () => matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches && !document.fullscreenElement || navigator.standalone === true;

function openShortcutPage(id) {
  const url = new URL('link.html?app=' + encodeURIComponent(id), location.href);
  // из установленного KuApp новый значок не поставить — нужна обычная вкладка браузера
  if (isStandalone() && /Android/.test(navigator.userAgent)) location.href = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
  else window.open(url.href, '_blank', 'noopener');
}
async function offerShortcut(id) {
  const g = appMeta[id];
  if (g && canPlay(id) && await ask({ title: `${g.icon || ''} ${g.name}`, text: 'Сделать ярлык на рабочий стол? Он сразу откроет это приложение.', ok: 'Сделать ярлык' })) openShortcutPage(id);
}
function openShortcuts() {
  const d = document.createElement('dialog');
  d.className = 'dlg wide news'; d.setAttribute('aria-labelledby', 'sc-title');
  d.innerHTML = `<header><div><h2 id="sc-title">Ярлык на рабочий стол</h2><p class="muted small">Выберите игру или приложение</p></div><button type="button" class="icon-btn" data-sc-close aria-label="Закрыть">${icon('close')}</button></header>
    <div class="news-list sc-list" tabindex="-1">${catalog.map(c => ({ ...c, games: c.games.filter(g => !g.lock) })).filter(c => c.games.length).map(c => `<h4>${esc(catLabel(c))}</h4><div class="row">${c.games.map(g => `<button type="button" class="mini" style="${cardVars(g)}" data-sc="${esc(g.id)}">${art(g)}<span>${esc(g.name)}</span></button>`).join('')}</div>`).join('')}</div>`;
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-sc]');
    if (b || e.target === d || e.target.closest('[data-sc-close]')) d.close();
    if (b) openShortcutPage(b.dataset.sc);
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
}
