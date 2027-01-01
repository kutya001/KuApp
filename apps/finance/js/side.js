'use strict';
/* Левая панель компьютера и плавность, общие для «Моего учёта» и «Учёта компаний».
 * Панель — парящий островок: значки с подписями или одни значки. Выбор помнит устройство (kuapp_device_side — тот же, что у «Моего дневника»);
 * пока не выбрали, на узком окне стоят одни значки. Двигаем только готовые слои (сдвиг и прозрачность), таблицы во время движения не пересчитываются. */
const Side = (() => {
  const KEY = 'kuapp_device_side', EASE = 'cubic-bezier(.2,.75,.25,1)', still = matchMedia('(prefers-reduced-motion:reduce)'), root = document.documentElement, nav = document.querySelector('nav');
  let pick = null; try { pick = localStorage.getItem(KEY); } catch {}
  nav.insertAdjacentHTML('afterbegin', `<div class="side-top"><b>${esc($('title').textContent)}</b><button type="button" class="icon-btn" id="side-btn" data-act="side"></button></div>`);
  const btn = $('side-btn'), mini = () => pick ? pick === 'mini' : innerWidth < 1500;
  function put() {
    const m = Desk.on && mini(); root.classList.toggle('mini', m); btn.innerHTML = ic(m ? 'next' : 'back'); btn.title = m ? 'Развернуть панель' : 'Свернуть панель'; btn.setAttribute('aria-label', btn.title); btn.setAttribute('aria-expanded', !m);
    for (const b of nav.querySelectorAll('button[data-ic]')) { const n = b.querySelector('span').textContent; if (m) { b.title = n; b.setAttribute('aria-label', n); } else { b.removeAttribute('title'); b.removeAttribute('aria-label'); } }
  }
  const move = (el, from, ms = 220) => { if (!still.matches && !document.hidden) el.animate([from, { transform: 'none', opacity: 1 }], { duration: ms, easing: EASE }); };
  Acts.side = () => {
    const a = nav.offsetWidth, x = $('body').getBoundingClientRect().left; pick = mini() ? 'full' : 'mini'; try { localStorage.setItem(KEY, pick); } catch {} put(); refresh();
    const d = x - $('body').getBoundingClientRect().left; if (!still.matches) nav.animate([{ width: a + 'px' }, { width: nav.offsetWidth + 'px' }], { duration: 240, easing: EASE }); for (const e of [$('body'), $('top')]) move(e, { transform: `translateX(${d}px)`, opacity: 1 }, 240); btn.focus({ preventScroll: true });
  };
  /** Раздел дальше по меню выезжает справа, ближе — слева; вкладка того же раздела — чуть снизу. */
  const at = () => [...nav.querySelectorAll('button')].findIndex(b => b.hasAttribute('aria-current')), open = go;
  go = (name, arg) => { const a = at(), was = page + '/' + pageArg; open(name, arg); const b = at(); if (was !== page + '/' + pageArg) move($('main'), { transform: a === b ? 'translateY(10px)' : `translateX(${b > a ? 24 : -24}px)`, opacity: .2 }); };
  put(); addEventListener('resize', put); matchMedia('(pointer:fine)').addEventListener('change', put);
  /** Окно закрыли — затемнение гаснет, а не пропадает. */
  function fade() { if (still.matches || document.hidden) return; const e = document.createElement('div'); e.className = 'bg-out'; document.body.append(e); e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out' }).onfinish = () => e.remove(); }
  return { fade, move };
})();
