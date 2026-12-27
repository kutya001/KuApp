'use strict';
/* Быстрое добавление задачи: одна строка, Enter — задача уже в списке, строка пуста и ждёт следующую. Срок и время понимает из слов («завтра в 15»),
 * остальное — кнопками под строкой или в полном окне («Подробнее»). Запись идёт следом (Store.quick), поэтому ждать не нужно. */
function quick(from) {
  const o = { day: '', list: 0, page: 0, refs: [], ...from }, home = o.day; let fixed = false, lists = false;
  const el = sheet('Новая задача', `<div class="q-line"><input class="inp big" id="q-t" data-f maxlength="200" enterkeyhint="send" autocomplete="off" placeholder="Новая задача" aria-label="Новая задача"><button type="button" class="btn p" id="q-ok" aria-label="Добавить">${ic('plus')}</button></div><div id="q-set"></div>`, 'quick'), i = el.querySelector('#q-t'), set = el.querySelector('#q-set'), S = el.querySelector('.sheet');
  const now = () => DiaryPlans.quick(i.value, today(), o.day, fixed), listNow = () => Store.lists.find(l => l.id === o.list);
  let html = '';
  const show = () => {
    const x = now(), hm = x.time ? ', ' + x.time.replace(/^0/, '') : '', far = x.day && x.day !== today() && x.day !== shift(1), chip = (d, t) => `<button type="button" data-d="${d}" aria-pressed="${x.day === d}">${t}${x.day === d ? hm : ''}</button>`, about = [Store.get(o.page), ...o.refs.map(Store.get)].filter(Boolean);
    const h = `<div class="chips">${chip(today(), 'Сегодня')}${chip(shift(1), 'Завтра')}<label class="chip${far ? ' on' : ''}">${ic('cal')}${far ? short(x.day) + hm : 'Дата'}<input type="date" id="q-day" aria-label="Другая дата" min="${today()}" value="${far ? x.day : ''}"></label><button type="button" data-lists="1" aria-expanded="${lists}" aria-pressed="${!!listNow()}">${ic('list')}${esc(listNow()?.title || 'Список')}</button>${about.map(p => `<button type="button" data-off="${p.id}" aria-pressed="true" aria-label="Убрать: ${esc(nameOf(p))}">${esc(nameOf(p))}${ic('close')}</button>`).join('')}<button type="button" data-full="1">Подробнее</button></div>`
      + (lists ? `<div class="chips q-lists">${[{ id: 0, title: 'Без списка' }, ...Store.lists].map(l => `<button type="button" data-l="${l.id}" aria-pressed="${l.id === o.list}">${esc(l.title)}</button>`).join('')}<button type="button" data-new="1">${ic('plus')}Новый список</button></div>` : '');
    if (h !== html) set.innerHTML = html = h;
  };
  const keep = () => Store.draft.set('quick', i.value.trim() ? { text: i.value } : null);
  i.oninput = () => { show(); keep(); };
  Store.draft.get('quick').then(d => { if (d?.text && !i.value && sheetEl === el) { i.value = d.text; show(); } });
  function add() {
    const line = i.value.trim(); i.focus(); if (!/[\p{L}\d]/u.test(line)) return toast('Напишите, что сделать');
    const x = now(), refs = [...new Set([...o.refs, ...DiaryPlans.who(line, Store.all(), Store.kin())])].slice(0, 10); i.value = ''; fixed = fixed && o.day !== home; keep(); show();
    const say = x.day ? near(x.day) + (x.time ? ' в ' + x.time.replace(/^0/, '') : '') : listNow() ? listNow().title : 'без срока';
    Store.quick({ title: x.title, day: x.day, time: x.time, remind: x.remind, refs, page: o.page || null, list: o.list || null }).then(r => toast(r.wait ? 'Нет связи. Задача на устройстве и запишется сама' : 'Добавлено: ' + say, r.id), e => { if (sheetEl === el && !i.value) { i.value = line; keep(); show(); } KuArcade.alert(e.message, { title: 'Не записано' }); });
  }
  i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } };
  const ok = el.querySelector('#q-ok'); ok.onpointerdown = e => e.preventDefault(); ok.onclick = add;      // фокус остаётся в строке: клавиатура не прячется
  set.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
  set.addEventListener('click', async e => {
    if (e.target.id === 'q-day') { try { e.target.showPicker(); } catch {} return; }
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.d !== undefined) { const on = b.getAttribute('aria-pressed') === 'true'; o.day = on ? '' : d.d; fixed = true; } else if (d.lists) lists = !lists; else if (d.l !== undefined) { o.list = +d.l; lists = false; } else if (d.off) { const id = +d.off; if (o.page === id) o.page = 0; o.refs = o.refs.filter(r => r !== id); }
    else if (d.new) return Acts.listNew(); else if (d.full) { const x = now(); await Store.draft.set('quick', null); return Work.taskWin(null, { any: 1, from: { title: i.value.trim() ? x.title : '', note: '', page: o.page, list: o.list, refs: [...new Set([...o.refs, ...DiaryPlans.who(i.value, Store.all(), Store.kin())])].slice(0, 10), day: x.day, time: x.time, remind: i.value.trim() ? x.remind : 'none' } }); }
    show();
  });
  set.addEventListener('change', e => { if (e.target.id === 'q-day') { o.day = e.target.value; fixed = true; show(); i.focus(); } });
  /* Где стоит: на широком экране — на месте нажатой «+ Задача», на телефоне — над клавиатурой (её высоту знает только окно платформы). */
  let vv = null, top = null; try { vv = parent.visualViewport; top = parent; } catch {}
  const place = () => {
    if (sheetEl !== el) { vv?.removeEventListener('resize', place); vv?.removeEventListener('scroll', place); return; }
    if (o.at) { const r = o.at.getBoundingClientRect(), w = Math.max(r.width, 330); Object.assign(S.style, { position: 'fixed', width: w + 'px', left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px', top: Math.max(8, Math.min(r.top - 8, innerHeight - S.offsetHeight - 8)) + 'px' }); }
    else if (vv) el.style.setProperty('--kb', Math.max(0, Math.round(top.innerHeight - vv.height - vv.offsetTop)) + 'px');
  };
  vv?.addEventListener('resize', place); vv?.addEventListener('scroll', place); show(); place();
}
addEventListener('diary-lost', e => KuArcade.alert(`«${e.detail.title}»: ${e.detail.why}`, { title: 'Задача не записалась' }));
