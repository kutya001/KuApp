'use strict';
/* Кнопка «Назад» телефона, «←» на экране и Escape: всегда ОДИН шаг назад, а не выход со всей платформы.
 * Порядок шагов: окно платформы → шаг внутри приложения → закрыть приложение → поиск и фильтр → Главная → выход с сайта.
 *
 * Приложение объявляет window.kuBack() → true, если само сделало шаг (закрыло окно, поставило паузу, вышло в меню);
 * false — оно на своём первом экране, и его можно закрыть. Диалоги KuArcade.confirm/alert закрываются здесь же.
 *
 * Как ловится системная «Назад». Браузер лишь ходит по истории, поэтому над первой записью держим запас одинаковых
 * записей { kuBack: n }: каждое нажатие снимает одну, а мы делаем шаг. Запас пополняется только по касанию или клавише:
 * записи, добавленные без действия человека, Chrome при «Назад» пропускает — и вышел бы с сайта. */
const Back = (() => {
  const SPARE = 8;
  let own = false, leaving = false, popAt = 0;                              // переход истории или выход из полного экрана затеяли мы сами
  const depth = () => history.state?.kuBack || 0;
  const url = () => location.pathname + (session && !Solo.id ? '#' + encodeURIComponent(session.appId) : '');

  /** Пополнить запас. Вызывать из обработчика касания или клавиши. */
  function arm() {
    try { for (let n = depth(); n < SPARE; n++) history.pushState({ kuBack: n + 1 }, '', url()); } catch {}
  }
  /** Адрес открытого приложения (им делятся): история при этом не растёт. */
  function mark() { try { history.replaceState({ kuBack: depth() }, '', url()); } catch {} }

  function closeDialog() {
    const d = [...document.querySelectorAll('dialog[open]')].pop();
    if (!d) return false;
    if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close();
    return true;
  }
  /** Шаг внутри приложения; ошибка в нём или чужой адрес не должны запирать человека в игре. */
  function appStep() {
    try {
      const w = $('app-iframe').contentWindow;
      return !!(w.KuArcade?.back?.() || w.kuBack?.() === true);
    } catch (e) { console.warn('«Назад» в приложении:', e?.message); return false; }
  }
  /** Один шаг. false — мы на Главной и закрывать нечего. */
  function step() {
    if (closeDialog()) return true;
    if (!$('theme-pop').hidden) { closeThemePop(); return true; }
    if (appOpen()) { if (appStep()) return true; if (Solo.id) return false; closeApp(); return true; }
    if (Solo.id) return false;
    if (catalogBack() || PAGES[page].back?.()) return true;
    if (page !== 'home') { go(PAGES[page].up || 'home'); return true; }
    return false;
  }

  window.addEventListener('popstate', () => {
    if (own) { own = false; return; }
    popAt = Date.now();
    const moved = step(), n = depth();
    if (moved) { if (!n) arm(); else mark(); return; }
    if (n) { own = true; history.go(-n); toast('Ещё раз «Назад» — выход'); }      // следующее нажатие браузер обработает сам
  });
  for (const t of ['pointerup', 'keydown']) document.addEventListener(t, arm, true);

  /* Полный экран на телефоне: первое «Назад» браузер тратит на выход из него и нам не сообщает. Считаем это тем же шагом,
   * а полный экран вернётся со следующим касанием. Свернули сайт или открылось системное окно — это не «Назад». */
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) { leaving = false; return; }
    if (leaving) { leaving = false; return; }
    if (!appOpen() || !FullScreen.touch.matches) return;
    const mine = session, at = Date.now();
    setTimeout(() => { if (popAt < at - 300 && session === mine && !document.hidden && document.hasFocus() && !document.fullscreenElement) step(); }, 180);
  });

  return { step, arm, mark, ownExit: () => { leaving = true; },
    watch(fr) { try { for (const t of ['pointerup', 'keydown']) fr.contentDocument.addEventListener(t, arm, true); } catch {} } };
})();
$('btn-float-back').addEventListener('click', () => { if (!Back.step()) Solo.out(); });      // false — первый экран отдельно установленного приложения
