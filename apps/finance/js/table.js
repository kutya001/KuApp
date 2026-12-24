'use strict';
/* Таблица для компьютера — одна на все списки. Закреплённая шапка, строка добавления под ней, сортировка, отбор по столбцам, поиск,
 * правка в ячейке, итоги внизу. В страницу попадают только видимые строки, поэтому тысячи операций листаются ровно.
 * Телефон и планшет таблиц не видят: там остаются карточки. */
const Desk = (() => {
  const mq = matchMedia('(min-width:1000px) and (min-height:481px) and (pointer:fine)'), put = () => document.documentElement.classList.toggle('desk', mq.matches);
  put(); mq.addEventListener('change', () => { put(); Grid.flush(); refresh(); });
  return { get on() { return mq.matches; } };
})();

/* Описание таблицы — mount(box, o):
 *   id — под этим именем помним сортировку, отбор, прокрутку и недописанную строку; label, title, rows() → записи, foot(list) → [html] итоги;
 *   cols: [{ k, n название, u строчка под названием, t: text | pick | date | month | money | num | check, get(x), show(x) текст, html(x), key(x) для сортировки,
 *           set(y, v, isNew) — можно править, can(y), opts(y) → [{ id, n, sub }], none — ячейку можно очистить (подпись пустого), neu(текст, y, готово) — завести новое, ph подсказка, cls(x), fit — не сжимать, pad — запас ширины под рисунок }]
 *   blank(prev) — заготовка строки добавления, first — с какого столбца начать следующую, check(y, было) → [столбец, текст] | null,
 *   actW — ширина столбца действий, quiet — без кнопки «?»;
 *   tap — таблица только для просмотра, щелчок сразу открывает; bare — без поиска и отбора;
 *   save(было, стало) → true | функция отмены | false, said(было, стало) — что сказать, open(x), copy(x) → заготовка, del(x), acts(x) → html, slot — html в строке поиска, chips() → html. */
const Grid = (() => {
  const RH = 36, OVER = 12, mem = {}, live = new Set(), coll = new Intl.Collator('ru', { numeric: true }).compare, pen = document.createElement('canvas').getContext('2d'); let last = '', down = false;
  addEventListener('pointerdown', () => { down = true; }, true); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { down = false; }, true);
  document.addEventListener('focusin', e => { last = e.target.closest?.('[data-grid]')?.dataset.grid || (e.target.closest?.('.sheet-bg,.ku-dialog') ? last : ''); });
  const state = id => mem[id] ||= { sort: null, f: {}, q: '', top: 0, left: 0, at: null, draft: null, pend: null, ed: null, next: null, flash: '', w: null };
  const num = n => n.toLocaleString('ru-RU'), low = s => String(s).toLowerCase().replace(/ё/g, 'е').replace(/\u00a0/g, ' ');
  const SHOW = { date: v => v ? dateRu(v) : '', month: v => v ? FinCore.monthShort(v) + ' ' + v.slice(0, 4) : '', money: v => v ? fmtShort(v) : '', num: v => v === null || v === undefined || v === '' ? '' : typeof v === 'number' ? num(v) : String(v), check: v => v ? 'Да' : 'Нет' };
  const isNum = t => t === 'money' || t === 'num', LISTED = t => ['pick', 'text', 'check', 'month'].includes(t);
  const btn = (act, id, icon, label) => `<button type="button" tabindex="-1" class="g-btn" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${ic(icon)}</button>`;

  function mount(box, o) {
    const S = state(o.id), C = o.cols, at = k => C.findIndex(c => c.k === k), text = (c, x) => c.show ? c.show(x) : (SHOW[c.t] || (v => String(v ?? '')))(c.get(x));
    const can = (c, y) => !!(o.save && c.set) && (!c.can || c.can(y)), acts = !!(o.open || o.copy || o.del || o.acts), G = {}; let list = [], base = [], index = new Map(), from = 0, to = 0, ed = null, pop = null, raf = 0;
    if (o.blank && !S.draft) S.draft = o.blank();
    box.innerHTML = `<section class="grid isle ${o.cls || ''}" data-grid="${o.id}">${o.bare ? '' : `<div class="g-tools">${o.title ? `<h3>${esc(o.title)}</h3>` : ''}<label class="search">${ic('search')}<input type="search" id="${o.id}-q" placeholder="${esc(o.find || 'Поиск')}" aria-label="Поиск: ${esc(o.label.toLowerCase())}" autocomplete="off" value="${esc(S.q)}"></label>${o.slot || ''}<div class="g-chips"></div>${o.save && !o.quiet ? `<button type="button" class="icon-btn g-help" data-act="gridHelp" aria-label="Как работать с таблицей" title="Как работать с таблицей">?</button>` : ''}</div>`}
      <div class="g-wrap"><div class="g-scroll" tabindex="0" role="grid" aria-label="${esc(o.label)}" aria-colcount="${C.length + (acts ? 1 : 0)}"><table role="presentation"><colgroup></colgroup><thead role="rowgroup"></thead><tbody role="rowgroup"></tbody></table><p class="empty g-none" hidden></p></div></div>
      ${o.foot ? '<div class="g-foot" role="status"></div>' : ''}</section>`;
    const el = box.firstElementChild, wrap = el.querySelector('.g-wrap'), sc = el.querySelector('.g-scroll'), head = sc.querySelector('thead'), body = sc.querySelector('tbody');

    /* ── Что показываем ── */
    const words = () => low(S.q).split(/\s+/).filter(Boolean), memo = new Map(), full = x => { let s = memo.get(x); if (s === undefined) memo.set(x, s = o.text ? o.text(x) : low(C.map(c => c.t === 'check' ? '' : text(c, x)).join(' '))); return s; };
    const pass = (x, skip) => { for (const k in S.f) { if (k === skip) continue; const c = C[at(k)], f = S.f[k]; if (!c) continue; if (f.in) { if (!f.in.includes(text(c, x))) return false; } else { const v = c.get(x); if (v === null || v === undefined || v === '' || f.a !== undefined && v < f.a || f.b !== undefined && v > f.b) return false; } } return true; };
    function compute() {
      const w = words(); base = o.rows(); list = base.filter(x => pass(x) && (!w.length || w.every(s => full(x).includes(s))));
      const c = S.sort && C[at(S.sort.k)];
      if (c) { const d = S.sort.d, keys = list.map((x, i) => [c.key ? c.key(x) : isNum(c.t) || c.t === 'date' || c.t === 'month' ? c.get(x) : text(c, x), i, x]), no = v => v === '' || v === null || v === undefined;
        list = keys.sort((a, b) => no(a[0]) || no(b[0]) ? no(a[0]) - no(b[0]) || a[1] - b[1] : (typeof a[0] === 'string' ? coll(a[0], b[0]) : a[0] - b[0]) * d || a[1] - b[1]).map(k => k[2]); }
      index = new Map(list.map((x, i) => [x.id, i]));
    }

    /* ── Ширина столбцов: числа и даты видны целиком, остальное место делят тексты по их длине ── */
    function widths() {
      const W = sc.clientWidth, key = [W, C.length, base.length > 0, document.fonts?.status].join(); if (!W) return; if (S.w?.key !== key) {
        const font = getComputedStyle(sc).fontFamily, size = s => { pen.font = `500 ${getComputedStyle(sc.firstElementChild).fontSize} ${font}`; return pen.measureText(s.replace(/\d/g, '0')).width; }, step = Math.max(1, Math.floor(base.length / 400)), some = [...base.filter((x, i) => i % step === 0), ...(S.draft ? [S.draft] : [])];
        const need = C.map(c => {
          const top = Math.max(size(c.n) * .97, c.u ? size(c.u) * .86 : 0) + 20, hard = isNum(c.t) || ['date', 'month', 'check'].includes(c.t) || c.fit;
          let l = (hard && isNum(c.t) ? base : some).map(x => text(c, x)); if (isNum(c.t)) { const n = Math.max(0, ...l.map(s => s.length)); l = l.filter(s => s.length >= n - 1).slice(0, 40); }
          const w = l.filter(Boolean).map(size).sort((a, b) => a - b), p = Math.max((hard ? w.at(-1) : Math.min(240, w[Math.floor(w.length * .94)])) || 0, c.set ? c.t === 'date' ? size('00.00.0000') : c.t === 'money' ? size('00 000,00') : 0 : 0);
          const want = Math.ceil(Math.max(top, p + 20 + (c.pad || 0), hard ? 0 : 80));
          return { hard, want, min: Math.max(top, Math.min(want, 80)) };
        });
        const A = acts ? o.actW || 102 : 0, sum = f => need.reduce((s, c) => s + f(c), 0), free = W - A - sum(c => c.want), soft = need.filter(c => !c.hard);
        if (free >= 0) { const g = soft.length ? soft : need, all = g.reduce((s, c) => s + c.want, 0); for (const c of need) c.w = c.want + (g.includes(c) ? free * c.want / all : 0); }
        else { const give = soft.reduce((s, c) => s + c.want - c.min, 0), k = give ? Math.min(1, -free / give) : 0; for (const c of need) c.w = c.hard ? c.want : c.want - (c.want - c.min) * k; }
        S.w = { key, w: [...need.map(c => Math.floor(c.w)), ...(acts ? [A] : [])] };
      }
      const w = S.w.w; sc.querySelector('colgroup').innerHTML = w.map(n => `<col style="width:${n}px">`).join(''); sc.firstElementChild.style.width = Math.max(W, w.reduce((a, b) => a + b, 0)) + 'px';
    }

    /* ── Рисуем ── */
    const cid = (i, c) => `${o.id}-${i}-${c}`, active = (i, c) => S.at && S.at.c === c && (i < 0 ? S.at.r === '' : S.at.r === list[i]?.id);
    function header() {
      head.innerHTML = `<tr role="row" aria-rowindex="1">${C.map(c => { const s = S.sort?.k === c.k ? S.sort.d : 0, on = !!S.f[c.k];
        return `<th role="columnheader" scope="col" class="${isNum(c.t) ? 'r' : ''} ${on ? 'on' : ''}" aria-sort="${s ? s > 0 ? 'ascending' : 'descending' : 'none'}"><button type="button" class="g-sort" tabindex="${c === C[0] ? 0 : -1}" data-k="${c.k}" title="Сортировать: ${esc(c.n)}${c.u ? ', ' + c.u : ''}"><span>${esc(c.n)}${c.u ? `<small>${esc(c.u)}</small>` : ''}</span>${s ? `<i aria-hidden="true">${s > 0 ? '▲' : '▼'}</i>` : ''}</button>${o.bare ? '' : `<button type="button" class="g-fil" tabindex="-1" data-k="${c.k}" aria-label="Отбор: ${esc(c.n)}${c.u ? ', ' + c.u : ''}${on ? ' (включён)' : ''}" aria-haspopup="dialog">${ic('filter')}</button>`}</th>`; }).join('')}${acts ? '<th role="columnheader" scope="col"><span class="sr">Действия</span></th>' : ''}</tr>${o.blank ? '<tr role="row" aria-rowindex="2" class="g-add" data-i="-1"></tr>' : ''}`;
      if (o.blank) drawAdd();
    }
    const td = (c, ci, i, x, inner, ttl, more = '') => `<td role="gridcell" id="${cid(i, ci)}" data-c="${ci}" class="${isNum(c.t) ? 'r ' : ''}${active(i, ci) ? 'at ' : ''}${c.cls?.(x) || ''}${more}" ${can(c, x) ? '' : 'aria-readonly="true"'}${ttl && ttl.length > 12 ? ` title="${esc(ttl)}"` : ''}>${inner}</td>`;
    const tick = v => `<i class="g-tick ${v ? 'on' : ''}">${v ? ic('check') : ''}</i>`;
    const inner = (c, x) => c.t === 'check' ? `${tick(c.get(x))}<span class="sr">${text(c, x)}</span>` : c.html ? c.html(x) : esc(text(c, x));
    function drawAdd() {
      const tr = head.querySelector('.g-add'), y = S.draft;
      tr.innerHTML = C.map((c, ci) => { if (!c.set) return td(c, ci, -1, y, ''); const ok = can(c, y), s = ok ? text(c, y) : '', full = c.t === 'check' ? true : s && c.get(y) !== '' && c.get(y) !== 0;
        return td(c, ci, -1, y, full ? inner(c, y) : ok ? `<span class="ph">${esc(c.ph || c.n)}</span>` : '', '', ok ? ' in' : ''); }).join('') + (acts ? `<td role="gridcell"><button type="button" class="g-ok" data-g="ok" title="Записать строку (Ctrl+Enter)" aria-label="Записать строку">${ic('check')}${(o.actW || 102) > 100 ? 'Записать' : ''}</button></td>` : '');
    }
    const shown = x => S.pend?.id === x.id ? S.pend.y : x;
    function slice(force) {
      const h = sc.clientHeight, a = Math.max(0, Math.floor(sc.scrollTop / RH)), b = Math.min(list.length, a + Math.ceil(h / RH) + 1); if (!force && a >= from && b <= to) return;
      from = Math.max(0, a - OVER); to = Math.min(list.length, b + OVER); let t = from ? `<tr aria-hidden="true" class="g-gap" style="height:${from * RH}px"></tr>` : '';
      for (let i = from; i < to; i++) { const x = shown(list[i]);
        t += `<tr role="row" aria-rowindex="${i + (o.blank ? 3 : 2)}" data-i="${i}" class="${S.at?.r === x.id ? 'cur ' : ''}${S.pend?.id === x.id ? 'pend ' : ''}${S.flash === x.id ? 'flash ' : ''}${o.row?.(x, i ? list[i - 1] : null, S.sort) || ''}">${C.map((c, ci) => td(c, ci, i, x, inner(c, x), c.t === 'check' ? '' : text(c, x))).join('')}${acts ? `<td role="gridcell" class="g-acts">${o.acts ? o.acts(x) : ''}${o.open ? `<button type="button" tabindex="-1" class="g-btn" data-g="open" aria-label="Открыть карточку" title="Открыть карточку">${ic('eye')}</button>` : ''}${o.copy ? `<button type="button" tabindex="-1" class="g-btn" data-g="copy" aria-label="Повторить строку" title="Повторить строку">${ic('repeat')}</button>` : ''}${o.del ? `<button type="button" tabindex="-1" class="g-btn del" data-g="del" aria-label="Удалить строку" title="Удалить строку">${ic('trash')}</button>` : ''}</td>` : ''}</tr>`; }
      if (to < list.length) t += `<tr aria-hidden="true" class="g-gap" style="height:${(list.length - to) * RH}px"></tr>`;
      body.innerHTML = t;
    }
    function rest() {
      sc.setAttribute('aria-rowcount', list.length + (o.blank ? 2 : 1));
      const none = sc.querySelector('.g-none'); none.hidden = list.length > 0; none.textContent = base.length ? 'Под отбор ничего не подошло' : o.none || 'Пока пусто';
      if (o.foot) el.querySelector('.g-foot').innerHTML = o.foot(list).filter(Boolean).map(s => `<span>${s}</span>`).join('');
      const chips = el.querySelector('.g-chips'); if (!chips) return;
      const mine = Object.entries(S.f).map(([k, f]) => { const c = C[at(k)]; if (!c) return ''; const v = f.in ? f.in.length > 2 ? 'выбрано ' + f.in.length : f.in.map(s => s || 'пусто').join(', ') : [f.a !== undefined && 'от ' + SHOW[c.t](f.a), f.b !== undefined && 'до ' + SHOW[c.t](f.b)].filter(Boolean).join(' ');
        return `<button type="button" class="chip on" data-g="drop" data-k="${k}" aria-label="Убрать отбор: ${esc(c.n)}">${esc(c.n)}: ${esc(v)}${ic('close')}</button>`; }).join('');
      chips.innerHTML = (o.chips?.() || '') + mine;
    }
    function update() { compute(); header(); widths(); slice(true); rest(); mark(); }
    /** Отметить выбранную ячейку, не перерисовывая строки. */
    function mark() {
      for (const x of sc.querySelectorAll('td.at')) x.classList.remove('at'); for (const x of sc.querySelectorAll('tr.cur')) x.classList.remove('cur');
      if (!S.at) return sc.removeAttribute('aria-activedescendant');
      const i = S.at.r === '' ? -1 : index.get(S.at.r); if (i === undefined) return sc.removeAttribute('aria-activedescendant');
      const c = $(cid(i, S.at.c)); if (c) { c.classList.add('at'); if (i >= 0) c.parentNode.classList.add('cur'); sc.setAttribute('aria-activedescendant', c.id); }
    }
    const place = ci => { let x = 0; for (let i = 0; i < ci; i++) x += S.w.w[i]; return x; };
    function show(i, ci) {
      if (i >= 0) { const y = i * RH, room = sc.clientHeight - head.offsetHeight - RH; if (y < sc.scrollTop) sc.scrollTop = y; else if (y > sc.scrollTop + room) sc.scrollTop = y - room; }
      if (S.w) { const x = place(ci), w = S.w.w[ci]; if (x < sc.scrollLeft) sc.scrollLeft = x; else if (x + w > sc.scrollLeft + sc.clientWidth) sc.scrollLeft = x + w - sc.clientWidth; }
      slice();
    }
    const row = r => r === '' ? S.draft : S.pend?.id === r ? S.pend.y : list[index.get(r)], posOf = r => r === '' ? -1 : index.get(r), idAt = i => i < 0 ? '' : list[i]?.id;
    function select(r, c) { const i = posOf(r); if (i === undefined) return; S.at = { r, c, i }; show(i, c); mark(); }
    const top = () => o.blank ? -1 : 0, step = (i, c) => { const n = Math.max(top(), Math.min(list.length - 1, i)); if (n >= 0 ? list[n] : o.blank) select(idAt(n), Math.max(0, Math.min(C.length - 1, c))); };

    /* ── Правка в ячейке ── */
    const startText = (c, y) => { const v = c.get(y); return c.t === 'money' ? v ? fmtShort(v) : '' : c.t === 'date' ? v ? dateRu(v) : '' : c.t === 'num' ? v === null || v === undefined || v === '' ? '' : String(v).replace('.', ',') : c.t === 'pick' || c.t === 'month' ? '' : String(v ?? ''); };
    const months = () => { const m = FinCore.today().slice(0, 7), l = []; for (let i = 1; i > -25; i--) { const x = FinCore.addMonths(m, i); l.push({ id: x, n: monthName(x) }); } return l; };
    function edit(r, ci, typed) {
      const y = row(r), c = C[ci]; if (!y || !c || !can(c, y)) return false;
      shut(); select(r, ci); if (c.t === 'check') { put(r, ci, c.get(y) ? 0 : 1); return true; }
      const pick = c.t === 'pick' || c.t === 'month', was = startText(c, y); S.ed = { r, c: ci, text: typed ?? was, typed: typed !== undefined };
      ed = document.createElement('div'); ed.className = 'g-ed' + (isNum(c.t) ? ' r' : '');
      ed.innerHTML = `<input type="text" ${isNum(c.t) ? 'inputmode="decimal"' : ''} autocomplete="off" spellcheck="${c.t === 'text'}" maxlength="${c.len || 200}" aria-label="${esc(c.n)}${c.u ? ', ' + esc(c.u) : ''}" ${pick ? `role="combobox" aria-expanded="true" aria-controls="g-opts" placeholder="${esc(c.t === 'month' ? text(c, y) : (c.opts(y).find(p => p.id === c.get(y))?.n || c.ph || 'Выберите'))}"` : ''}>${c.t === 'date' ? `<button type="button" tabindex="-1" class="g-cal" aria-label="Календарь">${ic('calendar')}</button><input type="date" tabindex="-1" aria-hidden="true" value="${c.get(y) || FinCore.today()}">` : ''}${pick ? '<div class="g-opts" id="g-opts" role="listbox"></div>' : ''}`;
      wrap.appendChild(ed); const inp = ed.firstChild; inp.value = S.ed.text; S.ed.inp = inp; seat(); let sel = -1, opts = [];
      const paint = () => { ed.querySelectorAll('.g-opt').forEach((b, i) => { b.classList.toggle('on', i === sel); b.setAttribute('aria-selected', i === sel); if (i === sel) { inp.setAttribute('aria-activedescendant', b.id); b.scrollIntoView({ block: 'nearest' }); } }); };
      const draw = () => {
        const q = low(inp.value).trim(), all = c.t === 'month' ? months() : c.opts(y), hit = p => low(p.n).includes(q) || p.sub && low(p.sub).includes(q); opts = q ? all.filter(hit).sort((a, b) => low(b.n).startsWith(q) - low(a.n).startsWith(q)) : [...(c.none ? [{ id: '', n: c.none, soft: 1 }] : []), ...all];
        if (c.t === 'month' && q && !opts.length) { const m = FinCore.monthIn(inp.value); if (m) opts = [{ id: m, n: monthName(m) }]; }
        if (c.neu && q && !all.some(p => low(p.n) === q)) opts.push({ id: '', neu: inp.value.trim(), n: `Добавить «${inp.value.trim()}»` });
        sel = q ? (opts.length ? 0 : -1) : opts.findIndex(p => p.id === c.get(y)); S.ed.pick = () => sel >= 0 && (inp.value.trim() || S.ed.moved) ? opts[sel] : null;
        ed.querySelector('.g-opts').innerHTML = opts.map((p, i) => `<div role="option" class="g-opt ${p.soft ? 'soft' : ''} ${p.neu ? 'neu' : ''}" id="g-opt-${i}" data-n="${i}">${p.neu ? ic('plus') : ''}<span>${esc(p.n)}</span>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</div>`).join('') || '<div class="g-opt soft">Ничего не нашлось</div>'; paint();
      };
      if (pick) { draw(); const box = ed.querySelector('.g-opts'); if (ed.offsetTop + RH + box.offsetHeight > wrap.clientHeight + 40 && ed.offsetTop > box.offsetHeight) box.classList.add('up'); }
      inp.oninput = () => { S.ed.text = inp.value; S.ed.typed = true; ed.classList.remove('bad'); if (pick) { S.ed.moved = false; draw(); } };
      ed.addEventListener('mousedown', e => { if (e.target !== inp) e.preventDefault(); });
      ed.onclick = e => { const b = e.target.closest('.g-opt[data-n]'); if (b) { sel = +b.dataset.n; S.ed.moved = true; S.ed.pick = () => opts[sel]; commit(r === '' ? 'next' : 'stay'); } else if (e.target.closest('.g-cal')) try { ed.querySelector('[type=date]').showPicker(); } catch {} };
      if (c.t === 'date') ed.querySelector('[type=date]').onchange = e => { if (e.target.value) { inp.value = S.ed.text = dateRu(e.target.value); S.ed.typed = true; commit(r === '' ? 'next' : 'stay'); } };
      inp.onkeydown = e => {
        const k = e.key; e.stopPropagation();
        if (k === 'Escape') { e.preventDefault(); shut(); sc.focus({ preventScroll: true }); }
        else if (k === 'Enter') { e.preventDefault(); commit(r === '' ? e.ctrlKey || e.metaKey ? 'save' : 'next' : e.shiftKey ? 'up' : 'down'); }
        else if (k === 'Tab') { e.preventDefault(); commit(e.shiftKey ? 'prev' : 'next'); }
        else if (pick && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); if (opts.length) { sel = (sel + (k === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length; S.ed.moved = true; paint(); } }
        else if (c.t === 'date' && (k === 'ArrowDown' || k === 'ArrowUp')) { const d = FinCore.dayIn(inp.value); if (d) { e.preventDefault(); inp.value = S.ed.text = dateRu(FinCore.addDays(d, k === 'ArrowUp' ? 1 : -1)); S.ed.typed = true; } }
      };
      // ушли мышью — запишем после щелчка, иначе он попадёт в уже перерисованную строку; ушли с окна браузера — ждём возвращения
      inp.onblur = () => { const E = S.ed, end = () => { if (S.ed === E && mem[o.id].G === G && !sheets.length && !ed?.contains(document.activeElement)) flush(); }; if (!E || !document.hasFocus()) return; if (down) addEventListener('pointerup', () => setTimeout(end, 0), { once: true }); else setTimeout(end, 0); };
      inp.focus({ preventScroll: true }); if (typed === undefined) inp.select(); else inp.setSelectionRange(inp.value.length, inp.value.length);
      return true;
    }
    function seat() { if (!ed || !S.ed || !S.w) return; const i = posOf(S.ed.r); if (i === undefined) return; const y = i < 0 ? head.lastElementChild.offsetTop : head.offsetHeight + i * RH - sc.scrollTop, w = S.w.w[S.ed.c]; ed.style.cssText = `left:${place(S.ed.c) - sc.scrollLeft}px;top:${y}px;width:${w}px`; ed.classList.toggle('away', i >= 0 && (y < head.offsetHeight - 4 || y > sc.clientHeight - 8)); }
    function shut() { const e = ed; ed = null; S.ed = null; e?.remove(); }
    /** Набранное → значение: { same } | { v } | { neu } | { err }. */
    function read() {
      const E = S.ed, c = C[E.c], y = row(E.r), s = E.inp ? E.inp.value.trim() : E.text.trim(), was = y && c.get(y); if (!y) return { same: true };
      if (c.t === 'pick' || c.t === 'month') { const p = E.pick?.(); if (!p) return s ? { err: `«${s}» — такого в списке нет` } : { same: true }; return p.neu ? { neu: p.neu } : p.id === (was || '') ? { same: true } : { v: p.id }; }
      if (!E.typed || s === startText(c, y)) return { same: true };
      if (c.t === 'date') { const d = s ? FinCore.dayIn(s, was || undefined) : ''; return d === null || !d && c.none === undefined ? { err: 'Дата не распознана. Например: 24, 24.12 или 24.12.2026' } : { v: d }; }
      if (c.t === 'money') { const a = s ? s.split('+').reduce((r, p) => { const v = p.trim() ? FinCore.parseMoney(p) : 0; return r === null || v === null ? null : r + v; }, 0) : 0; return a === null || Math.abs(a) > FinCore.MAX_SUM ? { err: 'Сумма не распознана' } : { v: a }; }
      if (c.t === 'num') { const v = s ? c.int ? /^\d{1,7}$/.test(s.replace(/\s/g, '')) ? +s.replace(/\s/g, '') : null : FinCore.parseQty(s) : c.none !== undefined ? 0 : null; return v === null ? { err: c.int ? 'Нужно целое число' : 'Число не распознано' } : { v }; }
      return { v: s };
    }
    function commit(move) {
      const E = S.ed; if (!E) return; const { r, c } = E, got = read();
      if (got.err) { toast(got.err); ed?.classList.add('bad'); E.inp?.focus(); return; }
      if (got.neu) { const y = row(r), name = got.neu; shut(); C[c].neu(name, y, id => mem[o.id].G.put(r, c, id, move)); return; }
      shut(); if (got.same) return go2(r, c, move); put(r, c, got.v, move);
    }
    /** Куда дальше: next / prev — соседняя ячейка сразу с правкой, down / up — строка ниже или выше, save — записать строку добавления. */
    function go2(r, c, move) {
      const y = row(r);
      if (move === 'save') return submit();
      if (move === 'next' || move === 'prev') { const d = move === 'next' ? 1 : -1; let n = c + d; while (C[n] && !(can(C[n], y) && C[n].t !== 'check' && !(r === '' && d > 0 && C[n].skip?.(y)))) n += d; if (C[n]) return edit(r, n); if (r === '' && d > 0) return submit(); }
      sc.focus({ preventScroll: true }); const i = posOf(r); if (move === 'down' && i !== undefined) step(i + 1, c); else if (move === 'up' && i !== undefined) step(i - 1, c); else mark();
    }
    /** Записать значение в ячейку: у строки добавления — в заготовку, у записи — сразу в данные. */
    function put(r, ci, v, move) {
      const c = C[ci], x = r === '' ? null : base.find(b => b.id === r); if (r !== '' && !x) return;
      const y = { ...row(r) }; c.set(y, v, r === '');
      if (r === '') { S.draft = y; drawAdd(); mark(); return go2(r, ci, move); }
      const bad = o.check?.(y, x);
      if (bad) { S.pend = { id: r, y }; slice(true); toast(bad[1]); const n = at(bad[0]); if (n >= 0 && n !== ci && edit(r, n)) return; select(r, ci); sc.focus({ preventScroll: true }); return; }
      const i = posOf(r); S.pend = null; S.at = { r, c: ci, i }; S.next = move ? { r: move === 'down' ? idAt(Math.min(list.length - 1, i + 1)) : move === 'up' ? idAt(Math.max(top(), i - 1)) : r, c: ci, move: ['next', 'prev'].includes(move) ? move : '' } : null;
      if (!store(x, y)) { S.next = null; slice(true); }
    }
    function store(x, y) {
      const done = o.save(x, y); if (!done) return false; last = o.id;
      refresh(); toast(o.said?.(x, y) || (x ? 'Изменено' : 'Записано'), 'Отменить', () => { if (typeof done === 'function' ? done() : o.save(y, x)) { refresh(); toast('Отменено'); } }); return true;
    }
    function submit() {
      const y = { ...S.draft }, bad = o.check?.(y, null); if (bad) { toast(bad[1]); const n = at(bad[0]); if (n < 0 || !edit('', n)) sc.focus(); return; }
      S.flash = y.id; S.draft = o.blank(y); S.at = { r: '', c: Math.max(0, at(o.first)), i: -1 }; S.next = { r: '', c: S.at.c, open: true };
      if (!store(null, y)) { S.draft = y; S.next = null; drawAdd(); }
    }
    /** Дописать начатую правку, не трогая фокус. */
    function flush(quiet) {
      if (!S.ed) return; const E = S.ed, got = read(), c = C[E.c]; shut(); if (got.same || got.neu) return; if (got.err) { toast(got.err + '. Ячейка не изменена'); return; }
      if (quiet) { const x = E.r === '' ? null : base.find(b => b.id === E.r), y = { ...row(E.r) }; c.set(y, got.v, !x); if (!x) S.draft = y; else if (!o.check?.(y, x)) o.save(x, y); }
      else if (E.r === '') { S.draft = { ...S.draft }; c.set(S.draft, got.v, true); drawAdd(); mark(); }
      else put(E.r, E.c, got.v);
    }
    const remove = x => { const i = index.get(x.id); S.at = { r: idAt(i + 1) ?? idAt(i - 1) ?? '', c: S.at?.c || 0, i }; last = o.id; o.del(x); };
    const copy = x => { S.draft = { ...o.blank(), ...o.copy(x) }; drawAdd(); edit('', at(o.stop || o.first)); };

    /* ── Мышь и клавиши ── */
    sc.addEventListener('mousedown', e => { if (e.target.closest('td') && e.button === 0) { e.preventDefault(); if (!S.ed) sc.focus({ preventScroll: true }); } });
    sc.onclick = e => {
      const s = e.target.closest('.g-sort'), f = e.target.closest('.g-fil'), b = e.target.closest('[data-g]'), cell = e.target.closest('td[data-c]'), tr = e.target.closest('tr[data-i]');
      if (s) { flush(); const k = s.dataset.k, first = isNum(C[at(k)].t) || C[at(k)].t === 'date' ? -1 : 1, S1 = S.sort; S.sort = S1?.k !== k ? { k, d: first } : S1.d === first ? { k, d: -first } : null; sc.scrollTop = 0; mem[o.id].G.update(); sel1(`.g-sort[data-k="${k}"]`); return; }
      if (f) return filter(f.dataset.k);
      const i = tr && +tr.dataset.i, r = tr && idAt(i), again = cell && S.at?.r === r && S.at.c === +cell.dataset.c && document.activeElement === sc;
      if (b?.dataset.g === 'ok') { flush(); return mem[o.id].G.submit(); }
      if (S.ed && tr) flush(); const M = mem[o.id].G;                              // запись могла перерисовать таблицу — дальше работаем с новой
      if (b && tr) { const x = M.get(r); if (x) M[b.dataset.g](x); return; }
      if (!cell) return; const c = +cell.dataset.c; M.select(r, c); M.focus();
      if (r === '' || C[c].t === 'check' || again || o.tap) M.edit(r, c) || (again || o.tap) && r !== '' && M.open(M.get(r));
    };
    const sel1 = q => mem[o.id].G.el.querySelector(q)?.focus({ preventScroll: true });
    sc.onkeydown = e => {
      if (e.target !== sc) return; const k = e.key, ctrl = e.ctrlKey || e.metaKey, A = S.at, i = A ? posOf(A.r) ?? Math.min(A.i ?? 0, list.length - 1) : null, y = A && row(A.r), page = Math.max(1, Math.floor((sc.clientHeight - head.offsetHeight) / RH) - 1);
      const ok = fn => { e.preventDefault(); e.stopPropagation(); fn(); };
      if (e.altKey) return;
      if (!A) { if (/^(Arrow|Enter|Home|End|Page)/.test(k)) ok(() => step(list.length ? Math.floor(sc.scrollTop / RH) : top(), 0)); else if (k === 'Insert' && o.blank) ok(add); return; }
      if (k === 'ArrowDown') ok(() => step(ctrl ? list.length - 1 : i + 1, A.c)); else if (k === 'ArrowUp') ok(() => step(ctrl ? 0 : i - 1, A.c));
      else if (k === 'ArrowRight') ok(() => step(i, A.c + 1)); else if (k === 'ArrowLeft') ok(() => step(i, A.c - 1));
      else if (k === 'PageDown') ok(() => step(i + page, A.c)); else if (k === 'PageUp') ok(() => step(Math.max(0, i - page), A.c));
      else if (k === 'Home') ok(() => step(ctrl ? 0 : i, ctrl ? A.c : 0)); else if (k === 'End') ok(() => step(ctrl ? list.length - 1 : i, ctrl ? A.c : C.length - 1));
      else if (k === 'Insert' && o.blank) ok(add);
      else if (!y) return;
      else if (k === 'Enter' && ctrl) ok(() => A.r === '' ? submit() : o.open?.(y)); else if (k === 'Enter' || k === 'F2') ok(() => edit(A.r, A.c) || A.r !== '' && o.open?.(y));
      else if (k === 'Escape') { if (A.r === '') ok(() => { S.draft = o.blank(); drawAdd(); mark(); }); else if (S.pend) ok(() => { S.pend = null; slice(true); mark(); }); }
      else if (ctrl && e.code === 'KeyC') { navigator.clipboard?.writeText(text(C[A.c], y)).catch(() => {}); }
      else if (ctrl && e.code === 'KeyD' && o.copy && A.r !== '') ok(() => copy(y));
      else if (ctrl && (k === 'Delete' || k === 'Backspace') && o.del && A.r !== '') ok(() => remove(y));
      else if (k === 'Delete' || k === 'Backspace') { const c = C[A.c]; if (can(c, y) && c.none !== undefined && c.get(y)) ok(() => put(A.r, A.c, isNum(c.t) ? 0 : '')); else e.preventDefault(); }
      else if (k === ' ') ok(() => C[A.c].t === 'check' ? edit(A.r, A.c) : A.r !== '' && o.open?.(y));
      else if (k.length === 1 && !ctrl && can(C[A.c], y) && C[A.c].t !== 'check') ok(() => edit(A.r, A.c, k));
    };
    // в шапке одна остановка Tab, дальше — стрелками
    head.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], l = [...head.firstElementChild.querySelectorAll('button')], i = l.indexOf(e.target); if (d && i >= 0) { e.preventDefault(); l[(i + d + l.length) % l.length].focus(); } };
    sc.onfocus = () => { if (!S.at && list.length) select(idAt(Math.min(list.length - 1, Math.floor(sc.scrollTop / RH))), 0); };
    sc.onscroll = () => { S.top = sc.scrollTop; S.left = sc.scrollLeft; if (!raf) raf = requestAnimationFrame(() => { raf = 0; slice(); seat(); mark(); }); };
    if (!o.bare) { let t = 0; const q = el.querySelector('.search input'); q.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.q = q.value; o.onq?.(S.q); sc.scrollTop = 0; compute(); slice(true); rest(); mark(); }, 120); }; q.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); sc.focus(); if (list.length) step(0, S.at?.c || 0); } }; }
    el.addEventListener('click', e => { const b = e.target.closest('[data-g=drop]'); if (b) { delete S.f[b.dataset.k]; update(); } });

    /* ── Отбор по столбцу ── */
    function unpop(back) { if (!pop) return; const k = pop.dataset.k; pop.remove(); pop = null; removeEventListener('pointerdown', away, true); if (back) sel1(`.g-fil[data-k="${k}"]`); }
    function away(e) { if (pop && !pop.contains(e.target) && !e.target.closest('.g-fil')) unpop(); }
    function filter(k) {
      if (pop) { const same = pop.dataset.k === k; unpop(true); if (same) return; } flush();
      const ci = at(k), c = C[ci], f = S.f[k] || {}; pop = document.createElement('div'); pop.className = 'g-pop'; pop.dataset.k = k; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Отбор: ' + c.n);
      const apply = v => { if (v) S.f[k] = v; else delete S.f[k]; sc.scrollTop = 0; compute(); header(); slice(true); rest(); mark(); };
      if (LISTED(c.t)) {
        const w = words(), n = new Map(); for (const x of base) if (pass(x, k) && (!w.length || w.every(s => full(x).includes(s)))) { const s = text(c, x); n.set(s, (n.get(s) || 0) + 1); } for (const s of f.in || []) if (!n.has(s)) n.set(s, 0);
        const all = [...n].sort((a, b) => c.t === 'month' ? 0 : !a[0] - !b[0] || coll(a[0], b[0])), on = new Set(f.in || []);
        pop.innerHTML = `${all.length > 9 ? `<label class="search">${ic('search')}<input type="search" placeholder="Найти" aria-label="Найти значение" autocomplete="off"></label>` : ''}<div class="g-vals"></div><div class="g-pf"><button type="button" class="link" data-p="none">Показать все</button><button type="button" class="link" data-p="ok">Готово</button></div>`;
        const inp = pop.querySelector('input'), draw = () => { const q = low(inp?.value || ''); pop.querySelector('.g-vals').innerHTML = all.filter(([s]) => !q || low(s).includes(q)).slice(0, 400).map(([s, m]) => `<label class="check"><input type="checkbox" value="${esc(s)}" ${on.has(s) ? 'checked' : ''}><span>${esc(s) || '<i>Пусто</i>'}</span><small>${num(m)}</small></label>`).join('') || '<p class="empty">Ничего не нашлось</p>'; };
        draw(); if (inp) inp.oninput = draw; pop.querySelector('.g-vals').onchange = e => { e.target.checked ? on.add(e.target.value) : on.delete(e.target.value); apply(on.size ? { in: [...on] } : null); };
      } else {
        const date = c.t === 'date', v = x => x === undefined ? '' : date ? x : c.t === 'money' ? fmtShort(x).replace(/\u00a0/g, '') : x;
        pop.innerHTML = `<div class="pair"><label>От<input ${date ? 'type="date"' : 'inputmode="decimal"'} autocomplete="off" value="${v(f.a)}"></label><label>До<input ${date ? 'type="date"' : 'inputmode="decimal"'} autocomplete="off" value="${v(f.b)}"></label></div>${date ? `<div class="chips">${[['month', 'Этот месяц'], ['prev', 'Прошлый'], ['year', 'Этот год']].map(([p, n]) => `<button type="button" class="chip" data-per="${p}">${n}</button>`).join('')}</div>` : ''}<div class="g-pf"><button type="button" class="link" data-p="none">Показать все</button><button type="button" class="link" data-p="ok">Готово</button></div>`;
        const [a, b] = pop.querySelectorAll('input'), val = i => { const s = i.value.trim(); if (!s) return undefined; const r = date ? s : c.t === 'money' ? FinCore.parseMoney(s) : FinCore.parseQty(s); return r === null ? undefined : r; }, read = () => { const r = {}; if (val(a) !== undefined) r.a = val(a); if (val(b) !== undefined) r.b = val(b); apply(Object.keys(r).length ? r : null); };
        a.oninput = b.oninput = read; pop.addEventListener('click', e => { const p = e.target.closest('[data-per]'); if (p) { [a.value, b.value] = periodOf(p.dataset.per); if (!b.value) b.value = FinCore.addDays(FinCore.addMonths(a.value.slice(0, 7), 1) + '-01', -1); read(); } });
      }
      pop.addEventListener('click', e => { const p = e.target.closest('[data-p]')?.dataset.p; if (p === 'none') { apply(null); unpop(true); } else if (p) unpop(true); });
      pop.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter' && e.target.type !== 'checkbox' && e.target.tagName === 'INPUT') { e.preventDefault(); unpop(true); } };
      wrap.appendChild(pop); const x = place(ci) - sc.scrollLeft; pop.style.left = Math.max(6, Math.min(x, wrap.clientWidth - pop.offsetWidth - 6)) + 'px'; pop.style.top = head.firstElementChild.offsetHeight + 2 + 'px';
      pop.querySelector('input,button').focus({ preventScroll: true }); addEventListener('pointerdown', away, true);
    }

    /** Встать на строку добавления; preset — что уже известно. */
    function add(preset) { flush(); const M = mem[o.id].G; if (preset && typeof preset === 'object') { S.draft = { ...o.blank(), ...preset }; } M.redraft(); M.edit('', Math.max(0, at(o.first))); }
    Object.assign(G, { el, update, select, edit, put, flush, submit, add, copy, id: o.id, redraft: () => { sc.scrollLeft = 0; drawAdd(); }, open: x => o.open?.(x), del: remove, get: r => list[index.get(r)], focus: () => sc.focus({ preventScroll: true }), filter, count: () => list.length, stop: () => { watch.disconnect(); unpop(); } });
    S.G = G; live.add(G);
    compute(); header(); widths(); body.innerHTML = `<tr class="g-gap" style="height:${list.length * RH}px"></tr>`; sc.scrollTop = S.top; sc.scrollLeft = S.left; from = to = 0; slice(true); rest();
    if (S.at) S.at.c = Math.min(S.at.c, C.length - 1); if (S.at && S.at.r !== '' && !index.has(S.at.r)) { const n = Math.min(S.at.i ?? 0, list.length - 1); S.at = n >= 0 ? { r: idAt(n), c: S.at.c, i: n } : null; }
    mark(); const watch = new ResizeObserver(() => { const k = S.w?.key; widths(); slice(S.w?.key !== k); mark(); seat(); }); watch.observe(sc);
    // продолжаем с того места, где были до перерисовки
    const free = !document.activeElement || document.activeElement === document.body, N = S.next, E = S.ed; S.next = S.ed = null; if (S.flash) { const id = S.flash; setTimeout(() => { if (S.flash === id) S.flash = ''; }, 1400); }
    if (last === o.id && !sheets.length && free) { sc.focus({ preventScroll: true }); if (N && (N.r === '' || index.has(N.r))) { select(N.r, N.c); if (N.open) edit(N.r, N.c); else if (N.move) go2(N.r, N.c, N.move); } else if (E && (E.r === '' || index.has(E.r))) edit(E.r, E.c, E.typed ? E.text : undefined); }
    return G;
  }
  return { mount, btn, num,
    /** Перед уходом с экрана или общей перерисовкой: дописать начатое, снять наблюдение. */
    flush() { for (const g of live) g.flush(true); }, clear() { for (const g of live) g.stop(); live.clear(); },
    reset(id) { const S = state(id); S.f = {}; S.sort = null; S.top = 0; S.at = null; S.q = ''; S.pend = null; }, state,
    get first() { return [...live].find(g => g.el.querySelector('.g-add')) || null; }, of: id => [...live].find(g => g.id === id) || null,
    refocus() { [...live].find(g => g.id === last)?.focus(); } };
})();

Acts.gridHelp = () => openSheet({ title: 'Как работать с таблицей', cls: 'small', focus: 'header button', body: `<table class="plain keys"><tbody>${[['Изменить ячейку', 'второй щелчок, Enter или просто начните печатать'], ['Дальше', 'Tab — вправо, Enter — вниз'], ['Отменить правку', 'Esc'], ['Новая строка', 'первая строка таблицы, клавиша Insert'], ['Записать новую строку', 'Enter в последней ячейке или Ctrl+Enter'], ['Повторить строку', 'Ctrl+D'], ['Удалить строку', 'Ctrl+Delete'], ['Очистить ячейку', 'Delete'], ['Вернуть, как было', 'Ctrl+Z'], ['Открыть карточку', 'Пробел'], ['Сортировка', 'щелчок по названию столбца'], ['Отбор', 'воронка в шапке столбца']].map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>` });
