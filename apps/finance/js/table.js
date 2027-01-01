'use strict';
/* Таблица для компьютера — одна на все списки. Закреплённая шапка, строка добавления под ней, сортировка, отбор по столбцам, поиск,
 * правка в ячейке, итоги внизу; группы, страницы, свой порядок столбцов и меню по правой кнопке мыши. В страницу попадают только видимые строки, поэтому тысячи операций листаются ровно.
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
 *   gfoot(list) → [html] — итоги в строке группы, если короче, чем foot; gsum(list) → html — главная сумма рядом с названием группы;
 *   auto: { id, g } — группы, с которых таблица начинает: раскрыты, при сортировке по другому столбцу уступают ей. Свой выбор пользователя помним отдельно для каждого id;
 *   save(было, стало) → true | функция отмены | false, said(было, стало) — что сказать, open(x), copy(x) → заготовка, del(x), acts(x) → html, slot — html в строке поиска, chips() → html.
 *   Много ячеек сразу. Выделение, копирование и сумма есть в каждой таблице; вставка и массовая правка — только там, где передан
 *   bulk(fn) → отмена | false — выполнить много save одним действием (Store.batch); word: [операцию, операции, операций] — что добавляем; also([[было, стало]]) → [[стало, столбец, текст]] — что не так у всех вместе;
 *   у столбца: by(y) — от чего, кроме самой записи, зависит список opts (вид операции), sg(x) → ±1 — знак числа на экране для суммы выделенного. */
/** Сроки для отбора по дате; общие для обоих учётов. */
function periodOf(kind) {
  const t = FinCore.today(), m = t.slice(0, 7);
  return kind === 'month' ? [m + '-01', m + '-31'] : kind === 'prev' ? [FinCore.addMonths(m, -1) + '-01', FinCore.addMonths(m, -1) + '-31'] : kind === 'year' ? [m.slice(0, 4) + '-01-01', m.slice(0, 4) + '-12-31'] : ['', ''];
}
const Grid = (() => {
  const RH = 36, OVER = 12, mem = {}, live = new Set(), coll = new Intl.Collator('ru', { numeric: true }).compare, pen = document.createElement('canvas').getContext('2d'); let last = '', down = false;
  addEventListener('pointerdown', () => { down = true; }, true); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { down = false; }, true);
  document.addEventListener('focusin', e => { last = e.target.closest?.('[data-grid]')?.dataset.grid || (e.target.closest?.('.sheet-bg,.ku-dialog') ? last : ''); });
  const state = id => mem[id] ||= { sort: null, f: {}, q: '', top: 0, left: 0, at: null, draft: null, pend: null, ed: null, next: null, flash: '', w: null, g: [], open: new Set(), wide: false, p: 0, sel: null };
  /* Порядок столбцов и строк на странице — свои у каждого устройства: в облако и в копию не уходят */
  const KEY = 'kuapp_device_tables', SIZES = [25, 50, 100, 500, 0]; let looks; try { looks = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { looks = {}; }
  const look = id => { const l = looks[id]; return l && typeof l === 'object' ? l : {}; }, keep = (id, patch) => { const l = { ...look(id), ...patch }; for (const k in l) if (l[k] === undefined) delete l[k]; looks[id] = l; try { localStorage.setItem(KEY, JSON.stringify(looks)); } catch {} };
  const ordered = (cols, ord) => Array.isArray(ord) ? [...cols].map((c, i) => [ord.includes(c.k) ? ord.indexOf(c.k) : i - .5, c]).sort((a, b) => a[0] - b[0]).map(x => x[1]) : cols, BY = { d: 'по дням', m: 'по месяцам', y: 'по годам' };
  const num = n => n.toLocaleString('ru-RU'), low = s => String(s).toLowerCase().replace(/ё/g, 'е').replace(/\u00a0/g, ' ');
  const SHOW = { date: v => v ? dateRu(v) : '', month: v => v ? FinCore.monthShort(v) + ' ' + v.slice(0, 4) : '', money: v => v ? fmtShort(v) : '', num: v => v === null || v === undefined || v === '' ? '' : typeof v === 'number' ? num(v) : String(v), check: v => v ? 'Да' : 'Нет' };
  const isNum = t => t === 'money' || t === 'num', LISTED = t => ['pick', 'text', 'check', 'month'].includes(t);
  const btn = (act, id, icon, label) => `<button type="button" tabindex="-1" class="g-btn" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${ic(icon)}</button>`;

  /* ── Буфер обмена: текст с табуляциями, как его понимают Excel и Google Таблицы ── */
  /** Текст ячейки. То, что Excel принял бы за формулу, — с апострофом; в кавычках — только с табуляцией или переводом строки. */
  const safe = s => /^[=@]|^[+-](?![\d\s.,()]*$)/.test(s) ? "'" + s : s, quote = s => /[\t\r\n]/.test(s) || s[0] === '"' && s.includes('""') ? '"' + s.replace(/"/g, '""') + '"' : s;
  /** Текст из буфера → строки ячеек. Кавычки снимаем, только если ими обёрнута ячейка с табуляцией, переводом строки или кавычками: «"Ромашка"» — просто название. */
  function cellsIn(s) {
    const out = [[]], n = (s = s.replace(/^\ufeff/, '')).length; let i = 0; if (!n) return [];
    for (;;) {
      let v = null;
      if (s[i] === '"') { let j = i + 1, q = '', k; while ((k = s.indexOf('"', j)) >= 0 && s[k + 1] === '"') { q += s.slice(j, k + 1); j = k + 2; } if (k >= 0 && (k + 1 >= n || /[\t\r\n]/.test(s[k + 1])) && /[\t\r\n]|""/.test(s.slice(i + 1, k))) { v = q + s.slice(j, k); i = k + 1; } }
      if (v === null) { let j = i; while (j < n && s[j] !== '\t' && s[j] !== '\r' && s[j] !== '\n') j++; v = s.slice(i, j); i = j; }
      out.at(-1).push(v.replace(/^'(?=[=@+-])/, '').replace(/\s*[\r\n]+\s*/g, ' ').trim()); if (i >= n) return out;
      if (s[i] === '\t') { i++; continue; } i += s[i] === '\r' && s[i + 1] === '\n' ? 2 : 1; if (i >= n) return out; out.push([]);
    }
  }
  const here = () => { const a = document.activeElement; return a?.classList.contains('g-scroll') ? [...live].find(g => g.el.contains(a)) : null; };
  document.addEventListener('copy', e => { const g = here(), t = g && getSelection().isCollapsed ? g.text() : ''; if (t) { e.preventDefault(); e.clipboardData.setData('text/plain', t); } });
  document.addEventListener('paste', e => { const g = here(); if (g) { e.preventDefault(); g.paste(e.clipboardData.getData('text/plain')); } });
  /** Выделение протягиванием. Таблицу могут перерисовать посреди движения, поэтому каждый раз берём нынешнюю. */
  let swept = false;
  function sweep(id, r, c, e0) {
    let x = e0.clientX, y = e0.clientY, on = false, raf = 0;
    const step = last => {
      raf = 0; let M = mem[id].G; if (!M.el.isConnected) return end(); const h = M.hit(x, y); if (!on) { if (h.r === r && h.c === c) return; on = swept = true; M.flush(); M = mem[id].G; if (!M.get(r)) return end(); M.select(r, c); M.focus(); }
      const t = M.hit(x, y); if (t.r !== undefined) M.extend(t.r, t.c, true); if (!last && M.drift(x, y)) raf = requestAnimationFrame(() => step());
    };
    const move = e => { if (!e.buttons) return end(); x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(() => step()); };
    const up = e => { x = e.clientX; y = e.clientY; step(true); end(); setTimeout(() => { swept = false; }, 0); };      // щелчок, которым кончается протягивание, — не щелчок по ячейке
    const end = () => { cancelAnimationFrame(raf); removeEventListener('mousemove', move); removeEventListener('mouseup', up, true); removeEventListener('blur', end); };
    addEventListener('mousemove', move); addEventListener('mouseup', up, true); addEventListener('blur', end);
  }

  function mount(box, o) {
    const S = state(o.id), C = o.bare ? o.cols : ordered(o.cols, look(o.id).ord), size = SIZES.includes(look(o.id).n) ? look(o.id).n : 100, at = k => C.findIndex(c => c.k === k), text = (c, x) => c.show ? c.show(x) : (SHOW[c.t] || (v => String(v ?? '')))(c.get(x));
    const can = (c, y) => !!(o.save && c.set) && (!c.can || c.can(y)), acts = !!(o.open || o.copy || o.del || o.acts), G = {}, isBand = x => x && x._g; let list = [], all = [], base = [], lines = 0, index = new Map(), from = 0, to = 0, ed = null, pop = null, raf = 0, flat = null, place0 = null, R = null, sumT = 0;
    if (o.blank && !S.draft) S.draft = o.blank();
    if (o.auto && S.fam !== o.auto.id) { const g = look(o.id)['g_' + o.auto.id], mine = Array.isArray(g); S.fam = o.auto.id; S.std = !mine; S.g = (mine ? g.filter(x => x && x.k) : o.auto.g).map(x => ({ ...x })); S.wide = !mine; S.open = new Set(); S.p = 0; }
    box.innerHTML = `<section class="grid isle ${o.cls || ''}" data-grid="${o.id}">${o.bare ? '' : `<div class="g-tools">${o.title ? `<h3>${esc(o.title)}</h3>` : ''}<label class="search">${ic('search')}<input type="search" id="${o.id}-q" placeholder="${esc(o.find || 'Поиск')}" aria-label="Поиск: ${esc(o.label.toLowerCase())}" autocomplete="off" value="${esc(S.q)}"></label>${o.slot || ''}<div class="g-chips"></div><button type="button" class="icon-btn g-help" data-g="groups" aria-label="Сгруппировать" title="Сгруппировать" aria-haspopup="menu">${ic('layers')}</button>${o.save && !o.quiet ? `<button type="button" class="icon-btn g-help" data-act="gridHelp" aria-label="Как работать с таблицей" title="Как работать с таблицей">?</button>` : ''}</div>`}
      <div class="g-wrap"><div class="g-scroll" tabindex="0" role="grid" aria-multiselectable="true" aria-label="${esc(o.label)}" aria-colcount="${C.length + (acts ? 1 : 0)}"><table role="presentation"><colgroup></colgroup><thead role="rowgroup"></thead><tbody role="rowgroup"></tbody></table><p class="empty g-none" hidden></p></div></div>
      <div class="g-foot" hidden><div class="g-pages" role="group" aria-label="Страницы"></div><div class="g-sums" role="status"></div><div class="g-sel" role="status" hidden></div></div></section>`;
    const el = box.firstElementChild, wrap = el.querySelector('.g-wrap'), sc = el.querySelector('.g-scroll'), head = sc.querySelector('thead'), body = sc.querySelector('tbody');

    /* ── Что показываем ── */
    const words = () => low(S.q).split(/\s+/).filter(Boolean), memo = new Map(), full = x => { let s = memo.get(x); if (s === undefined) memo.set(x, s = o.text ? o.text(x) : low(C.map(c => c.t === 'check' ? '' : text(c, x)).join(' '))); return s; };
    const pass = (x, skip) => { for (const k in S.f) { if (k === skip) continue; const c = C[at(k)], f = S.f[k]; if (!c) continue; if (f.in) { if (!f.in.includes(text(c, x))) return false; } else if (f.no) { if (f.no.includes(text(c, x))) return false; } else { const v = c.get(x); if (v === null || v === undefined || v === '' || f.a !== undefined && v < f.a || f.b !== undefined && v > f.b) return false; } } return true; };
    function compute() {
      const w = words(); base = o.rows(); all = base.filter(x => pass(x) && (!w.length || w.every(s => full(x).includes(s))));
      const c = S.sort && C[at(S.sort.k)];
      if (c) { const d = S.sort.d, keys = all.map((x, i) => [c.key ? c.key(x) : isNum(c.t) || c.t === 'date' || c.t === 'month' ? c.get(x) : text(c, x), i, x]), no = v => v === '' || v === null || v === undefined;
        all = keys.sort((a, b) => no(a[0]) || no(b[0]) ? no(a[0]) - no(b[0]) || a[1] - b[1] : (typeof a[0] === 'string' ? coll(a[0], b[0]) : a[0] - b[0]) * d || a[1] - b[1]).map(k => k[2]); }
      S.g = S.g.filter(g => at(g.k) >= 0); const by = S.g.length && !(S.std && c && S.sort.k !== S.g[0].k), L = by ? tree(all, 0, '') : all, ends = [];       // страницу считаем по строкам; название раскрытой группы — не строка
      if (by) L.forEach((x, i) => { if (!isBand(x) || !x._g.on) ends.push(i + 1); }); lines = by ? ends.length : L.length; S.p = size ? Math.max(0, Math.min(S.p, Math.ceil(lines / size) - 1)) : 0;
      const u = S.p * size, a = by && u ? ends[u - 1] : u; list = size ? L.slice(a, by ? ends[u + size - 1] ?? L.length : a + size) : L;
      if (a && by && list.length) { const up = []; let lv = isBand(list[0]) ? list[0]._g.lv : S.g.length; for (let i = a - 1; i >= 0 && lv > 0; i--) if (isBand(L[i]) && L[i]._g.lv < lv) { up.unshift(L[i]); lv = L[i]._g.lv; } list = [...up, ...list]; }      // страница началась посреди группы — повторяем её название
      index = new Map(list.map((x, i) => [x.id, i])); flat = null; rows0 = () => by ? L.filter(x => !isBand(x)) : L;
      R = S.at && S.sel && S.at.r !== '' ? span() : null; if (!R || R.key !== S.sel.key) S.sel = R = null;      // строки или столбцы уже другие — прежнее выделение ничего не значит
    }
    /** Строки по группам: перед каждой группой — строка-заголовок { id, _g }. Свёрнутая группа показывает только её. */
    const isOpen = path => S.wide !== S.open.has(path), label = (g, x) => { const c = C[at(g.k)], v = c.get(x); return c.t !== 'date' ? text(c, x) : !v ? '' : g.by === 'y' ? v.slice(0, 4) : g.by === 'm' ? monthName(v.slice(0, 7)) : dateRu(v); };
    function tree(rows, lv, up) {
      const g = S.g[lv], c = C[at(g.k)], m = new Map(), so = S.sort, sc1 = so && so.k !== g.k && C[at(so.k)], time = c.t === 'date' || c.t === 'month', out = [];
      for (const x of rows) { const n = label(g, x), e = m.get(n); if (e) e.rows.push(x); else m.set(n, { n, v: c.get(x) || '', rows: [x], a: 0 }); }
      let l = [...m.values()];                                                                       // по самому столбцу — порядок уже верный
      if (sc1 && isNum(sc1.t)) { for (const e of l) e.a = e.rows.reduce((s, x) => s + (+sc1.get(x) || 0), 0); l.sort((a, b) => (a.a - b.a) * so.d); }
      else if ((sc1 || !so) && time) l.sort((a, b) => a.v < b.v ? 1 : -1); else if (so?.k !== g.k && !time) l.sort((a, b) => !a.n - !b.n || coll(a.n, b.n));
      for (const e of l) { const path = up + '\u0001' + e.n, on = isOpen(path); out.push({ id: path, _g: { lv, k: g.k, by: g.by, n: e.n, v: e.v, rows: e.rows, on } }); if (on) for (const x of S.g[lv + 1] ? tree(e.rows, lv + 1, path) : e.rows) out.push(x); }
      return out;
    }

    /* ── Выделенный диапазон ──
     * S.at — ячейка, с которой начали (в ней и правка), S.sel — углы { a, b }. Строки — все видимые записи подряд, на всех страницах; названия групп в диапазон не входят. */
    let rows0;
    const rowsAll = () => { if (!flat) { flat = rows0(); place0 = new Map(flat.map((x, i) => [x.id, i])); } return flat; }, ordOf = id => { rowsAll(); return place0.get(id); };
    function span() {
      const { a, b } = S.sel, i = ordOf(a.r), j = ordOf(b.r); if (i === undefined || j === undefined) return null;
      const i0 = Math.min(i, j), i1 = Math.max(i, j), rows = flat.slice(i0, i1 + 1), c0 = Math.min(a.c, b.c), c1 = Math.max(a.c, b.c); return { i0, i1, c0, c1, rows, n: rows.length * (c1 - c0 + 1), key: C.map(c => c.k).join() + '|' + c0 + '|' + c1 + '|' + rows.map(x => x.id).join() };
    }
    function setSel(a, b) { S.sel = a.r === b.r && a.c === b.c ? null : { a, b }; R = S.sel && span(); if (!R) S.sel = null; else S.sel.key = R.key; mark(); sums(); }
    const drop = () => { if (S.sel) { S.sel = R = null; sums(); } }, within = (r, c) => { const i = R && ordOf(r); return !!R && i >= R.i0 && i <= R.i1 && c >= R.c0 && c <= R.c1; };
    /** Растянуть от начальной ячейки до этой; quiet — не листать. */
    function extend(r, c, quiet) { if (!S.at || !r || posOf(S.at.r) === undefined || S.at.r === '' || isBand(row(S.at.r)) || S.sel && S.sel.b.r === r && S.sel.b.c === c && S.sel.a.r === S.at.r && S.sel.a.c === S.at.c) return; setSel({ r: S.at.r, c: S.at.c }, { r, c }); if (!quiet) { show(posOf(r), c); mark(); } }
    /** Shift со стрелками: di, dc — направление, edge — сразу до края. */
    function reach(di, dc, edge) {
      const b = S.sel?.b && posOf(S.sel.b.r) !== undefined ? S.sel.b : S.at, d = di > 0 ? 1 : -1; let i = posOf(b.r), c = b.c; if (dc) c = edge ? dc > 0 ? C.length - 1 : 0 : Math.max(0, Math.min(C.length - 1, c + dc));
      if (di) { let n = edge ? di > 0 ? list.length - 1 : 0 : Math.max(0, Math.min(list.length - 1, i + di)); while (isBand(list[n])) n += d; if (!list[n]) { n = d > 0 ? list.length - 1 : 0; while (isBand(list[n])) n -= d; } i = n; }
      extend(idAt(i), c);
    }
    /** Выделить всё, столбцы (cols) или строки (rows) нынешнего выделения. */
    function whole(cols, rows) {
      const l = rowsAll(); if (!l.length) return; if (!S.at || S.at.r === '' || ordOf(S.at.r) === undefined) { const i = list.findIndex(x => !isBand(x)); if (i < 0) return; select(idAt(i), S.at?.c || 0); }
      const c0 = cols ? R?.c0 ?? S.at.c : 0, c1 = cols ? R?.c1 ?? S.at.c : C.length - 1; setSel({ r: rows ? (R ? l[R.i0].id : S.at.r) : l[0].id, c: c0 }, { r: rows ? (R ? l[R.i1].id : S.at.r) : l.at(-1).id, c: c1 });
    }
    /** Ячейка под указателем; за краем — ближайшая видимая. */
    function hit(x, y) {
      const b = sc.getBoundingClientRect(), hh = head.offsetHeight, px = Math.max(0, Math.min(sc.clientWidth - 1, x - b.left)) + sc.scrollLeft, py = Math.max(0, Math.min(sc.clientHeight - hh - 1, y - b.top - hh)) + sc.scrollTop; let i = Math.max(0, Math.min(list.length - 1, Math.floor(py / RH))), c = 0, w = S.w.w[0];
      while (c < C.length - 1 && px >= w) w += S.w.w[++c]; const d = i < (posOf(S.at?.r) ?? 0) ? 1 : -1; while (isBand(list[i])) i += d; return { r: list[i]?.id, c };
    }
    /** Указатель у края — листаем, пока держат кнопку. */
    function drift(x, y) {
      const b = sc.getBoundingClientRect(), top = b.top + head.offsetHeight, go = (v, a, z) => v < a + 6 ? -Math.min(36, 4 + (a + 6 - v) / 3) : v > z - 6 ? Math.min(36, 4 + (v - z + 6) / 3) : 0, t = sc.scrollTop, l = sc.scrollLeft;
      sc.scrollTop += go(y, top, b.top + sc.clientHeight); sc.scrollLeft += go(x, b.left, b.left + sc.clientWidth); return sc.scrollTop !== t || sc.scrollLeft !== l;
    }
    /** Отметить диапазон в видимых строках: фон и рамка по краям. */
    function paint() {
      for (const tr of body.children) { const x = list[tr.dataset.i]; if (!x || isBand(x)) continue; const i = R ? ordOf(x.id) : -1, on = R && i >= R.i0 && i <= R.i1;
        for (let c = 0; c < C.length; c++) { const t = tr.children[c], s = !!on && c >= R.c0 && c <= R.c1; if (!s && !t.classList.contains('sel')) { const at = t.classList.contains('at'); if ((t.getAttribute('aria-selected') === 'true') !== at) t.setAttribute('aria-selected', at); continue; } t.classList.toggle('sel', s); t.classList.toggle('s-t', s && i === R.i0); t.classList.toggle('s-b', s && i === R.i1); t.classList.toggle('s-l', s && c === R.c0); t.classList.toggle('s-r', s && c === R.c1); t.setAttribute('aria-selected', s || t.classList.contains('at')); } }
    }
    /** Число для Excel: без пробелов между разрядами, с запятой. */
    const plain = v => String(Math.round(v * 1000) / 1000).replace('.', ','), isPct = (c, s) => c.t === 'num' && /%$/.test(s);
    /** Ячейка текстом — как её потом поймёт вставка. Пустое на экране остаётся пустым. */
    function out(c, x) {
      const s = text(c, x), v = c.get(x); if (!s) return ''; if (isNum(c.t) && typeof v === 'number') return isPct(c, s) ? plain(Math.round(v * 1000) / 10) + '%' : c.t === 'money' ? (v / 100).toFixed(v % 100 ? 2 : 0).replace('.', ',') : plain(v);
      return c.t === 'date' ? dateRu(v) : c.t === 'month' ? monthName(v) : s.replace(/\u00a0/g, ' ');
    }
    const clip = () => { const one = S.at && row(S.at.r); if (!R) return !one || isBand(one) ? '' : quote(isNum(C[S.at.c].t) || C[S.at.c].t === 'date' ? out(C[S.at.c], one) : safe(out(C[S.at.c], one))); const cols = C.slice(R.c0, R.c1 + 1); return R.rows.map(x => cols.map(c => { const s = out(c, x); return quote(isNum(c.t) || c.t === 'date' ? s : safe(s)); }).join('\t')).join('\r\n'); };
    /** Внизу вместо итогов — про выделенное. Знак суммы — как на экране; у одинаковых по знаку операций — просто сколько. */
    function sums() { if (!sumT) sumT = requestAnimationFrame(() => { sumT = 0; drawSums(); }); }
    function drawSums() {
      const ft = el.querySelector('.g-foot'), box = ft.querySelector('.g-sel'), on = !!R; box.hidden = !on; ft.querySelector('.g-sums').hidden = on; ft.hidden = !on && !o.foot && ft.querySelector('.g-pages').hidden; if (!on) { box.textContent = ''; return; }
      const v = [], kinds = new Set(); let sg = 0; for (const c of C.slice(R.c0, R.c1 + 1)) if (isNum(c.t)) for (const x of R.rows) { const n = c.get(x), s = typeof n === 'number' ? text(c, x) : ''; if (!s) continue; const g = c.sg?.(x) ?? 1; sg = sg && sg !== g ? 2 : sg || g; kinds.add(isPct(c, s) ? '%' : c.t); v.push([c.t === 'money' ? n : Math.round(n * 1e5), g, c.t]); }
      const same = sg !== 2, pc = kinds.size === 1 && kinds.has('%'), n = v.length, a = v.reduce((s, q) => s + (same ? 1 : q[1]) * (q[2] === 'money' ? q[0] : q[0] / 1000), 0), say = t => kinds.size === 1 && kinds.has('num') ? (Math.round(t * 10) / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 3 }).replace('-', '−') : pc ? plain(Math.round(t * 10) / 10) + '%' : fmtShort(Math.round(t));
      box.innerHTML = [`Выделено: <b>${num(R.n)}</b>`, ...(n && !(S.ed && o.bulk) ? [`Сумма <b>${say(a)}</b>`, `Среднее <b>${say(a / n)}</b>`, `Количество <b>${num(n)}</b>`] : []), S.ed && o.bulk && 'Ctrl+Enter — записать во все выделенные'].filter(Boolean).map(t => `<span>${t}</span>`).join('');
    }

    /* ── Ширина столбцов: числа и даты видны целиком, остальное место делят тексты по их длине ── */
    function widths() {
      const W = sc.clientWidth, mine = manual(), key = [W, C.map(c => c.k).join('.'), base.length > 0, document.fonts?.status, JSON.stringify(mine)].join(); if (!W) return; if (S.w?.key !== key) {
        const font = getComputedStyle(sc).fontFamily, size = s => { pen.font = `500 ${getComputedStyle(sc.firstElementChild).fontSize} ${font}`; return pen.measureText(s.replace(/\d/g, '0')).width; }, step = Math.max(1, Math.floor(base.length / 400)), some = [...base.filter((x, i) => i % step === 0), ...(S.draft ? [S.draft] : [])];
        const need = C.map(c => {
          const top = Math.max(size(c.n) * .97, c.u ? size(c.u) * .86 : 0) + 20, hard = isNum(c.t) || ['date', 'month', 'check'].includes(c.t) || c.fit;
          let l = (hard && isNum(c.t) ? base : some).map(x => text(c, x)); if (isNum(c.t)) { const n = Math.max(0, ...l.map(s => s.length)); l = l.filter(s => s.length >= n - 1).slice(0, 40); }
          const w = l.filter(Boolean).map(size).sort((a, b) => a - b), p = Math.max((hard ? w.at(-1) : Math.min(240, w[Math.floor(w.length * .94)])) || 0, c.set ? c.t === 'date' ? size('00.00.0000') : c.t === 'money' ? size('00 000,00') : 0 : 0);
          if (mine[c.k] > 0) return { hard: true, own: true, want: mine[c.k], min: mine[c.k] };                      // ширину задали вручную
          const want = Math.ceil(Math.max(top, p + 20 + (c.pad || 0), hard ? 0 : 80));
          return { hard, want, min: Math.max(top, Math.min(want, 80)) };
        });
        const A = acts ? o.actW || 102 : 0, sum = f => need.reduce((s, c) => s + f(c), 0), free = W - A - sum(c => c.want), soft = need.filter(c => !c.hard);
        if (free >= 0) { const g = soft.length ? soft : need.filter(c => !c.own), all = g.reduce((s, c) => s + c.want, 0); for (const c of need) c.w = c.want + (g.includes(c) ? free * c.want / all : 0); }
        else { const give = soft.reduce((s, c) => s + c.want - c.min, 0), k = give ? Math.min(1, -free / give) : 0; for (const c of need) c.w = c.hard ? c.want : c.want - (c.want - c.min) * k; }
        S.w = { key, w: [...need.map(c => Math.floor(c.w)), ...(acts ? [A] : [])] };
      }
      const w = S.w.w; sc.querySelector('colgroup').innerHTML = w.map(n => `<col style="width:${n}px">`).join(''); sc.style.setProperty('--gw', W + 'px'); const sum = w.reduce((a, b) => a + b, 0); sc.firstElementChild.style.width = (C.some(c => mine[c.k]) ? sum : Math.max(W, sum)) + 'px';
    }
    /** Ширина, заданная вручную: { столбец: точек }. v не задана — снова сама. */
    const manual = () => { const w = look(o.id).w; return w && typeof w === 'object' && !o.bare ? w : {}; }, setWidth = (k, v) => { const w = { ...manual() }; if (v) w[k] = Math.round(Math.max(44, Math.min(700, v))); else delete w[k]; keep(o.id, { w: Object.keys(w).length ? w : undefined }); widths(); slice(true); mark(); seat(); };
    const fitWidth = c => { const st = getComputedStyle(sc.firstElementChild); pen.font = `500 ${st.fontSize} ${st.fontFamily}`; const l = base.map(x => c.t === 'check' ? '' : text(c, x)).sort((a, b) => b.length - a.length).slice(0, 40); setWidth(c.k, Math.max(pen.measureText(c.n).width + 44, ...l.map(s => pen.measureText(s).width + 24 + (c.pad || 0)))); };

    /* ── Рисуем ── */
    const cid = (i, c) => `${o.id}-${i}-${c}`, active = (i, c) => S.at && S.at.c === c && (i < 0 ? S.at.r === '' : S.at.r === list[i]?.id);
    function header() {
      head.innerHTML = `<tr role="row" aria-rowindex="1">${C.map((c, ci) => { const s = S.sort?.k === c.k ? S.sort.d : 0, on = !!S.f[c.k];
        return `<th role="columnheader" scope="col" data-ci="${ci}" class="${isNum(c.t) ? 'r' : ''} ${on ? 'on' : ''}" aria-sort="${s ? s > 0 ? 'ascending' : 'descending' : 'none'}"><button type="button" class="g-sort" tabindex="${c === C[0] ? 0 : -1}" data-k="${c.k}" title="Сортировать: ${esc(c.n)}${c.u ? ', ' + c.u : ''}"><span>${esc(c.n)}${c.u ? `<small>${esc(c.u)}</small>` : ''}</span>${s ? `<i aria-hidden="true">${s > 0 ? '▲' : '▼'}</i>` : ''}</button>${o.bare ? '' : `<button type="button" class="g-fil" tabindex="-1" data-k="${c.k}" aria-label="Отбор: ${esc(c.n)}${c.u ? ', ' + c.u : ''}${on ? ' (включён)' : ''}" aria-haspopup="dialog">${ic('filter')}</button><i class="rz" aria-hidden="true"></i>`}</th>`; }).join('')}${acts ? '<th role="columnheader" scope="col"><span class="sr">Действия</span></th>' : ''}</tr>${o.blank ? '<tr role="row" aria-rowindex="2" class="g-add" data-i="-1"></tr>' : ''}`;
      if (o.blank) drawAdd();
    }
    const td = (c, ci, i, x, inner, ttl, more = '') => `<td role="gridcell" id="${cid(i, ci)}" data-c="${ci}" class="${isNum(c.t) ? 'r ' : ''}${active(i, ci) ? 'at ' : ''}${c.cls?.(x) || ''}${more}" aria-selected="${!!active(i, ci)}" ${can(c, x) ? '' : 'aria-readonly="true"'}${ttl && ttl.length > 12 ? ` title="${esc(ttl)}"` : ''}>${inner}</td>`;
    const tick = v => `<i class="g-tick ${v ? 'on' : ''}">${v ? ic('check') : ''}</i>`;
    const inner = (c, x) => c.t === 'check' ? `${tick(c.get(x))}<span class="sr">${text(c, x)}</span>` : c.html ? c.html(x) : esc(text(c, x));
    function drawAdd() {
      const tr = head.querySelector('.g-add'), y = S.draft;
      tr.innerHTML = C.map((c, ci) => { if (!c.set) return td(c, ci, -1, y, ''); const ok = can(c, y), s = ok ? text(c, y) : '', full = c.t === 'check' ? true : s && c.get(y) !== '' && c.get(y) !== 0;
        return td(c, ci, -1, y, full ? inner(c, y) : ok ? `<span class="ph">${esc(c.ph || c.n)}</span>` : '', '', ok ? ' in' : ''); }).join('') + (acts ? `<td role="gridcell"><button type="button" class="g-ok" data-g="ok" title="Записать строку (Ctrl+Enter)" aria-label="Записать строку">${ic('check')}${(o.actW || 102) > 100 ? 'Записать' : ''}</button></td>` : '');
    }
    function band(i) {
      const g = list[i]._g, c = C[at(g.k)], s = (o.gfoot || o.foot)?.(g.rows).filter(Boolean) || [num(g.rows.length)];
      return `<tr role="row" aria-rowindex="${i + (o.blank ? 3 : 2)}" data-i="${i}" class="g-band ${S.at?.r === list[i].id ? 'cur' : ''}"><td role="gridcell" id="${cid(i, 0)}" colspan="${C.length + (acts ? 1 : 0)}" aria-expanded="${g.on}"><div style="padding-left:${10 + g.lv * 20}px"><i class="g-arr ${g.on ? 'on' : ''}">${ic('next')}</i><b>${esc(!g.n ? c.none || (c.t === 'month' ? 'Месяц не указан' : 'Пусто') : c.t === 'month' ? monthName(g.v) : g.by === 'd' ? FinCore.dayName(g.v, FinCore.today()) : g.n)}</b>${o.gsum ? `<i class="pill">${o.gsum(g.rows)}</i>` : ''}<small>${s[0]}</small><span>${s.slice(1).map(v => `<em>${v}</em>`).join('')}</span></div></td></tr>`;
    }
    const shown = x => S.pend?.id === x.id ? S.pend.y : x;
    function slice(force) {
      const h = sc.clientHeight, a = Math.max(0, Math.floor(sc.scrollTop / RH)), b = Math.min(list.length, a + Math.ceil(h / RH) + 1); if (!force && a >= from && b <= to) return;
      from = Math.max(0, a - OVER); to = Math.min(list.length, b + OVER); let t = from ? `<tr aria-hidden="true" class="g-gap" style="height:${from * RH}px"></tr>` : '';
      for (let i = from; i < to; i++) { if (isBand(list[i])) { t += band(i); continue; } const x = shown(list[i]);
        t += `<tr role="row" aria-rowindex="${i + (o.blank ? 3 : 2)}" data-i="${i}" class="${S.at?.r === x.id ? 'cur ' : ''}${S.pend?.id === x.id ? 'pend ' : ''}${S.flash === x.id ? 'flash ' : ''}${o.row?.(x, i && !isBand(list[i - 1]) ? list[i - 1] : null, S.sort) || ''}">${C.map((c, ci) => td(c, ci, i, x, inner(c, x), c.t === 'check' ? '' : text(c, x))).join('')}${acts ? `<td role="gridcell" class="g-acts">${o.acts ? o.acts(x) : ''}${o.open ? `<button type="button" tabindex="-1" class="g-btn" data-g="open" aria-label="Открыть карточку" title="Открыть карточку">${ic('eye')}</button>` : ''}${o.copy ? `<button type="button" tabindex="-1" class="g-btn" data-g="copy" aria-label="Повторить строку" title="Повторить строку">${ic('repeat')}</button>` : ''}${o.del ? `<button type="button" tabindex="-1" class="g-btn del" data-g="del" aria-label="Удалить строку" title="Удалить строку">${ic('trash')}</button>` : ''}</td>` : ''}</tr>`; }
      if (to < list.length) t += `<tr aria-hidden="true" class="g-gap" style="height:${(list.length - to) * RH}px"></tr>`;
      body.innerHTML = t; if (R) paint();
    }
    function rest() {
      sc.setAttribute('aria-rowcount', list.length + (o.blank ? 2 : 1));
      const none = sc.querySelector('.g-none'); none.hidden = all.length > 0; none.textContent = base.length ? 'Под отбор ничего не подошло' : o.none || 'Пока пусто';
      const ft = el.querySelector('.g-foot'); { const many = !o.bare && lines > SIZES[0]; ft.hidden = !o.foot && !many; ft.querySelector('.g-sums').innerHTML = o.foot ? o.foot(all).filter(Boolean).map(s => `<span>${s}</span>`).join('') : ''; pager(ft.querySelector('.g-pages'), many); drawSums(); }
      const chips = el.querySelector('.g-chips'); if (!chips) return;
      const mine = Object.entries(S.f).map(([k, f]) => { const c = C[at(k)]; if (!c) return ''; const v = f.in || f.no ? (f.no ? 'кроме ' : '') + ((f.in || f.no).length > 2 ? (f.no ? '' : 'выбрано ') + (f.in || f.no).length : (f.in || f.no).map(s => s || 'пусто').join(', ')) : [f.a !== undefined && 'от ' + SHOW[c.t](f.a), f.b !== undefined && 'до ' + SHOW[c.t](f.b)].filter(Boolean).join(' ');
        return `<button type="button" class="chip on" data-g="drop" data-k="${k}" aria-label="Убрать отбор: ${esc(c.n)}">${esc(c.n)}: ${esc(v)}${ic('close')}</button>`; }).join('');
      const by = S.std ? '' : S.g.map((g, i) => `<button type="button" class="chip on" data-g="ungroup" data-n="${i}" aria-label="Убрать группы: ${esc(C[at(g.k)].n)}">${ic('layers')}${esc(C[at(g.k)].n)}${g.by ? ' ' + BY[g.by] : ''}${ic('close')}</button>`).join('') + (S.g.length ? `<button type="button" class="link" data-g="wide">${S.wide ? 'Свернуть все' : 'Развернуть все'}</button>` : '');
      chips.innerHTML = by + (o.chips?.() || '') + mine;
    }
    /** Страницы: появляются, когда строк больше самой маленькой страницы. */
    function pager(p, many) {
      p.hidden = !many; if (!many) { p.innerHTML = ''; return; } const n = size ? Math.ceil(lines / size) : 1, was = p.contains(document.activeElement) && document.activeElement.dataset.pg, b = (d, icon, name, off) => `<button type="button" class="g-btn" data-pg="${d}" aria-label="${name}" title="${name}" ${off ? 'disabled' : ''}>${ic(icon)}</button>`;
      p.innerHTML = `${n > 1 ? `${b(-1, 'back', 'Прошлая страница (Alt+PageUp)', !S.p)}<span>${num(S.p * size + 1)}–${num(Math.min(lines, (S.p + 1) * size))} из ${num(lines)}</span>${b(1, 'next', 'Следующая страница (Alt+PageDown)', S.p >= n - 1)}` : ''}<label>по <select data-pg="n" aria-label="Строк на странице">${SIZES.map(v => `<option value="${v}" ${v === size ? 'selected' : ''}>${v || 'все'}</option>`).join('')}</select></label>`;
      if (was) (p.querySelector(`[data-pg="${was}"]:not(:disabled)`) || p.querySelector('select')).focus({ preventScroll: true });
    }
    const turn = d => { const n = S.p + d; if (!size || n < 0 || n * size >= lines) return; flush(); const M = mem[o.id].G; M.top(); S.p = n; S.at = null; M.update(); };
    const home = () => { sc.scrollTop = 0; S.p = 0; };
    function update() { compute(); header(); widths(); slice(true); rest(); mark(); }
    /** Отметить выбранную ячейку, не перерисовывая строки. */
    function mark() {
      for (const x of sc.querySelectorAll('td.at')) x.classList.remove('at'); for (const x of sc.querySelectorAll('tr.cur')) x.classList.remove('cur');
      const i = !S.at ? undefined : S.at.r === '' ? -1 : index.get(S.at.r); if (i === undefined) { sc.removeAttribute('aria-activedescendant'); return paint(); }
      const c = $(cid(i, isBand(list[i]) ? 0 : S.at.c)); if (c) { c.classList.add('at'); if (i >= 0) c.parentNode.classList.add('cur'); sc.setAttribute('aria-activedescendant', c.id); } paint();
    }
    const place = ci => { let x = 0; for (let i = 0; i < ci; i++) x += S.w.w[i]; return x; };
    function show(i, ci) {
      if (i >= 0) { const y = i * RH, room = sc.clientHeight - head.offsetHeight - RH; if (y < sc.scrollTop) sc.scrollTop = y; else if (y > sc.scrollTop + room) sc.scrollTop = y - room; }
      if (S.w) { const x = place(ci), w = S.w.w[ci]; if (x < sc.scrollLeft) sc.scrollLeft = x; else if (x + w > sc.scrollLeft + sc.clientWidth) sc.scrollLeft = x + w - sc.clientWidth; }
      slice();
    }
    const row = r => r === '' ? S.draft : S.pend?.id === r ? S.pend.y : list[index.get(r)], posOf = r => r === '' ? -1 : index.get(r), idAt = i => i < 0 ? '' : list[i]?.id;
    function select(r, c, keep) { const i = posOf(r); if (i === undefined) return; if (!keep) drop(); S.at = { r, c, i }; show(i, c); mark(); }
    const top = () => o.blank ? -1 : 0, step = (i, c) => { const n = Math.max(top(), Math.min(list.length - 1, i)); if (n >= 0 ? list[n] : o.blank) select(idAt(n), Math.max(0, Math.min(C.length - 1, c))); };

    /* ── Правка в ячейке ── */
    const startText = (c, y) => { const v = c.get(y); return c.t === 'money' ? v ? fmtShort(v) : '' : c.t === 'date' ? v ? dateRu(v) : '' : c.t === 'num' ? v === null || v === undefined || v === '' ? '' : String(v).replace('.', ',') : c.t === 'pick' || c.t === 'month' ? '' : String(v ?? ''); };
    const months = () => { const m = FinCore.today().slice(0, 7), l = []; for (let i = 1; i > -25; i--) { const x = FinCore.addMonths(m, i); l.push({ id: x, n: monthName(x) }); } return l; };
    function edit(r, ci, typed) {
      const y = row(r), c = C[ci]; if (!y || isBand(y) || !c || !can(c, y)) return false;
      shut(); select(r, ci, within(r, ci)); if (c.t === 'check') { put(r, ci, c.get(y) ? 0 : 1); return true; }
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
        else if (k === 'Enter' && (e.ctrlKey || e.metaKey) && R && o.bulk && r !== '') { e.preventDefault(); commitAll(); }
        else if (k === 'Enter') { e.preventDefault(); commit(r === '' ? e.ctrlKey || e.metaKey ? 'save' : 'next' : e.shiftKey ? 'up' : 'down'); }
        else if (k === 'Tab') { e.preventDefault(); commit(e.shiftKey ? 'prev' : 'next'); }
        else if (pick && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); if (opts.length) { sel = (sel + (k === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length; S.ed.moved = true; paint(); } }
        else if (c.t === 'date' && (k === 'ArrowDown' || k === 'ArrowUp')) { const d = FinCore.dayIn(inp.value); if (d) { e.preventDefault(); inp.value = S.ed.text = dateRu(FinCore.addDays(d, k === 'ArrowUp' ? 1 : -1)); S.ed.typed = true; } }
      };
      // ушли мышью — запишем после щелчка, иначе он попадёт в уже перерисованную строку; ушли с окна браузера — ждём возвращения
      inp.onblur = () => { const E = S.ed, end = () => { if (S.ed === E && mem[o.id].G === G && !sheets.length && !ed?.contains(document.activeElement)) flush(); }; if (!E || !document.hasFocus()) return; if (down) addEventListener('pointerup', () => setTimeout(end, 0), { once: true }); else setTimeout(end, 0); };
      inp.focus({ preventScroll: true }); if (typed === undefined) inp.select(); else inp.setSelectionRange(inp.value.length, inp.value.length);
      if (R) sums(); return true;
    }
    function seat() { if (!ed || !S.ed || !S.w) return; const i = posOf(S.ed.r); if (i === undefined) return; const y = i < 0 ? head.lastElementChild.offsetTop : head.offsetHeight + i * RH - sc.scrollTop, w = S.w.w[S.ed.c]; ed.style.cssText = `left:${place(S.ed.c) - sc.scrollLeft}px;top:${y}px;width:${w}px`; ed.classList.toggle('away', i >= 0 && (y < head.offsetHeight - 4 || y > sc.clientHeight - 8)); }
    function shut() { const e = ed; ed = null; S.ed = null; e?.remove(); if (R) sums(); }
    /** Набранное → значение: { same } | { v } | { neu } | { err }. */
    function read() {
      const E = S.ed, c = C[E.c], y = row(E.r), s = E.inp ? E.inp.value.trim() : E.text.trim(), was = y && c.get(y); if (!y) return { same: true };
      if (c.t === 'pick' || c.t === 'month') { const p = E.pick?.(); if (!p) return s ? { err: `«${s}» — такого в списке нет` } : { same: true }; return p.neu ? { neu: p.neu } : p.id === (was || '') ? { same: true } : { v: p.id }; }
      if (!E.typed || s === startText(c, y)) return { same: true };
      return value(c, s, was);
    }
    /** Текст → значение столбца: { v } | { err }. Одно правило для набора в ячейке, вставки и массовой правки. */
    function value(c, s, was) {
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

    /* ── Много ячеек одним действием ──
     * Задание — { id записи ('' — новая), line — строка вставки, cells: столбец → { s текст } или { v значение, s подпись } }. Сначала проверяем всё, пишем только подходящее и один раз. */
    const tidy = s => low(s).replace(/\s+/g, ' ').trim(), YES = ['да', '1', 'true', 'истина', '+', '✓'], NO = ['', 'нет', '0', 'false', 'ложь', '-'], BY_SELF = 'считается само, изменить нельзя';
    /** Списки для выбора: скрытых в них нет. by — вид записи, от которого зависит список. */
    function lister() {
      const m = new Map(); return (c, y) => { const k = c.k + '|' + (c.by ? c.by(y) : ''); let l = m.get(k); if (l) return l; const all = c.opts({ ...y, [c.k]: '' }), names = new Map(); for (const p of all) { const n = tidy(p.n); if (names.has(n)) names.get(n).push(p); else names.set(n, [p]); } m.set(k, l = { all, names, ids: new Set(all.map(p => p.id)) }); return l; };
    }
    /** Одна ячейка: { skip } | { v } | { err }. */
    function take(c, y, q, lists, j) {
      const was = c.get(y), typed = q.v !== undefined, s = typed ? '' : q.s, none = c.none !== undefined, shown = s => `«${s.length > 40 ? s.slice(0, 39) + '…' : s}»`;
      if (!can(c, y)) return !typed && (!s || tidy(s) === tidy(out(c, y))) ? { skip: 1 } : { err: 'в такой строке не заполняется' };
      if (c.t === 'check') { const v = typed ? q.v ? 1 : 0 : YES.includes(tidy(s)) ? 1 : NO.includes(tidy(s)) ? 0 : null; return v === null ? { err: `${shown(s)} — нужно «Да» или «Нет»` } : !!v === !!was ? { skip: 1 } : { v }; }
      if (typed ? q.v === '' : !s) { if (!was) return { skip: 1, blank: !none }; return none ? { v: isNum(c.t) ? 0 : '' } : { err: 'пустым оставить нельзя' }; }
      if (!typed && tidy(s) === tidy(out(c, y))) return { skip: 1 };
      let v = q.v;
      if (c.t === 'pick') {
        const L = lists(c, y); if (typed) return v === was ? { skip: 1 } : L.ids.has(v) ? { v } : { err: `${shown(q.s || '')} — для такой строки не подходит` };
        if (none && tidy(s) === tidy(c.none)) return was ? { v: '' } : { skip: 1 }; let l = L.names.get(tidy(s)) || [];
        if (l.length > 1) { const near = l.filter(p => p.sub && [...j.cells.values()].some(z => z !== q && z.s && tidy(z.s) === tidy(p.sub))); if (near.length === 1) l = near; }
        if (!l.length) return { err: `${shown(s)} — такого в списке нет или оно скрыто` }; if (l.length > 1) return { err: `${shown(s)} — таких несколько (${l.map(p => p.sub || 'без вида').join(', ')}), выберите вручную` }; v = l[0].id;
      } else if (c.t === 'month') { if (!typed) { const m = /^([а-яё]{3,})\.?[\s-]*(\d\d)$/i.exec(s); v = /^\d+$/.test(s) ? null : FinCore.monthIn(m ? `${m[1]} 20${m[2]}` : s); if (!v) return { err: `${shown(s)} — месяц не распознан` }; } }
      else if (!typed) {
        if (c.t === 'date' && /^\d+([.,]\d+)?$/.test(s) && !/^\d\d?\.\d\d?$/.test(s)) return { err: `${shown(s)} — дата не распознана` };      // просто число — не дата: так в дату не попадёт чужой столбец
        if (c.t === 'text' && s.length > (c.len || 200)) return { err: `${shown(s)} — длиннее ${c.len || 200} знаков` };
        const day = c.t === 'date' && FinCore.parseDate(s), r = day ? { v: day } : value(c, s, was); if (r.err) return { err: `${shown(s)} — ${low(r.err.split('.')[0])}` }; v = r.v;
      }
      return v === was ? { skip: 1 } : { v };
    }
    /** Проверить задания. Строка с ошибкой не пишется целиком; расчётные столбцы просто пропускаются. */
    function plan(jobs, notes = []) {
      const byId = new Map(base.map(x => [x.id, x])), cols = o.cols.filter(c => C.includes(c)), lists = lister(), bad = new Map(), ids = new Set(), P = { pairs: [], bad, cells: 0, add: 0, off: 0, far: 0 }, line = new Map(); let pairs = [];
      const note = (c, why, j, soft) => { const k = (c?.n || '') + '|' + (c?.u || '') + '|' + why, e = bad.get(k) || { c, why, l: [], n: 0, soft }; e.n++; if (j?.line) e.l.push(j.line); bad.set(k, e); }; for (const [why, n] of notes) { note(null, why, null, true); bad.get('||' + why).n = n; }
      for (const j of jobs) {
        const x = j.id ? byId.get(j.id) : null; if (j.id && !x) continue; const y = x ? { ...x } : { ...o.blank() }; let n = 0, off = false; if (!x) { while (ids.has(y.id) || byId.has(y.id)) y.id = FinCore.newId(); ids.add(y.id); }
        for (const c of cols) { const q = j.cells.get(c.k); if (!q || !c.set || !x && c.t === 'month' && q.s === '') continue; const r = take(c, y, q, lists, j); if (r.err || !x && r.blank) { note(c, r.err || 'пусто, а здесь нужно значение', j); off = true; if (c.k === 't') break; } else if (!r.skip) { c.set(y, r.v, !x); n++; } }
        if (!off) for (const c of cols) { const q = j.cells.get(c.k); if (q && !c.set && (q.v !== undefined || q.s && tidy(q.s) !== tidy(out(c, y)))) note(c, BY_SELF, j, true); }
        if (!off && (n || !x)) { const e = o.check?.(y, x); if (e) { note(C[at(e[0])], e[1].toLowerCase(), j); off = true; } }
        if (off) P.off++; else if (n || !x) { pairs.push([x, y, n]); line.set(y, j); }
      }
      for (const [y, k, why] of (pairs.length > 1 && o.also?.(pairs)) || []) { if (!line.has(y)) continue; note(C[at(k)], why, line.get(y)); line.delete(y); P.off++; }
      for (const p of pairs) if (line.has(p[1])) { P.pairs.push(p); P.cells += p[2]; if (!p[0]) P.add++; else if (!index.has(p[0].id)) P.far++; }
      P.sign = [P.pairs.length, P.cells, ...bad.keys()].join('\n'); return P;
    }
    const word = n => `${num(n)} ${plural(n, ...(o.word || ['строку', 'строки', 'строк']))}`, linesOf = n => `${num(n)} ${plural(n, 'строка', 'строки', 'строк')}`;
    /** Что не подошло: пока не нажмут «Записать подходящие», ничего не пишем. */
    const askBad = P => new Promise(done => {
      const all = P.pairs.length + P.off, l = [...P.bad.values()].sort((a, b) => !!a.soft - !!b.soft || b.n - a.n), where = e => e.l.length ? `${plural(e.l.length, 'строка', 'строки', 'строки')} ${e.l.slice(0, 6).join(', ')}${e.l.length > 6 ? ` и ещё ${num(e.l.length - 6)}` : ''}` : linesOf(e.n);
      const s = openSheet({ title: P.pairs.length ? 'Не всё подходит' : 'Ничего не подошло', cls: 'small g-ask', focus: 'footer button:last-child', onClose: () => done(false), body: `<p>Пока ничего не записано. ${P.pairs.length ? `Подходит: ${num(P.pairs.length)} из ${num(all)} ${plural(all, 'строки', 'строк', 'строк')}${P.add ? `, новых — ${num(P.add)}` : ''}${P.far ? `, на других страницах — ${num(P.far)}` : ''}.${P.off ? ' Строки с ошибками останутся как были.' : ''}` : ''}</p><ul class="g-bad">${l.slice(0, 60).map(e => `<li>${e.c ? `<b>${esc(e.c.n)}${e.c.u ? ', ' + esc(e.c.u) : ''}</b> ` : ''}${esc(e.why)}${e.c ? ` <small>${where(e)}</small>` : ''}</li>`).join('')}${l.length > 60 ? `<li>…и ещё ${num(l.length - 60)}</li>` : ''}</ul>`,
        foot: P.pairs.length ? `<button type="button" class="btn main" data-ok="1">Записать подходящие: ${linesOf(P.pairs.length)}</button><button type="button" class="btn" data-ok="0">Отменить</button>` : '<button type="button" class="btn main" data-ok="0">Понятно</button>' });
      s.el.querySelector('footer').onclick = e => { const b = e.target.closest('[data-ok]'); if (b) { done(b.dataset.ok === '1'); s.close(); } };
    });
    /** Проверить, при нужде спросить и записать. Пока спрашивали, записи могли измениться — проверяем снова. */
    async function apply(jobs, notes) {
      flush(); let M = mem[o.id].G, P = M.plan(jobs, notes); if (!P.pairs.length && !P.bad.size) return toast('Менять нечего: значения уже такие');
      while (P.bad.size || P.add || P.far) {
        const ok = await (P.bad.size ? askBad(P) : P.add ? KuArcade.confirm(P.pairs.length > P.add ? `И изменить: ${linesOf(P.pairs.length - P.add)}.` : 'Они появятся в этой таблице. Это можно отменить.', { title: `Добавить ${word(P.add)}?`, ok: 'Добавить', cancel: 'Не добавлять' }) : KuArcade.confirm(`Из них на других страницах: ${num(P.far)}. Это можно отменить.`, { title: `Изменить ${linesOf(P.pairs.length)}?`.replace('строка', 'строку'), ok: 'Изменить', cancel: 'Отменить' }));
        if (!ok || !P.pairs.length || !(M = Grid.of(o.id))) return; const now = M.plan(jobs, notes); if (now.sign === P.sign) { P = now; break; } P = now; if (!P.pairs.length && !P.bad.size) return;
      }
      M.write(P);
    }
    function write(P) {
      const done = o.bulk(() => P.pairs.every(([x, y]) => o.save(x, y))); if (!done) return refresh(); S.pend = null; last = o.id; refresh();
      const edit = P.pairs.length - P.add, t = [P.add && `Добавлено: ${linesOf(P.add)}`, edit && `Изменено ячеек: ${num(P.cells - P.pairs.reduce((s, p) => s + (p[0] ? 0 : p[2]), 0))}${edit > 1 ? `, строк: ${num(edit)}` : ''}`, P.off && `не подошло строк: ${num(P.off)}`].filter(Boolean).join(', ');
      toast(t, 'Отменить', () => { const r = done(); if (r) { refresh(); toast(r.kept ? `Отменено. Изменённые позже записи не тронуты: ${r.kept}` : 'Отменено'); } });
    }
    const MAX = 5000;
    /** Одно значение во все выделенные: q — для столбца ci, в остальных столбцах — тот же текст. */
    function fill(ci, q, only, ids) { const rows = ids || R.rows.map(x => x.id), k = C[ci].k, other = only ? [] : C.slice(R.c0, R.c1 + 1).filter(c => c.k !== k), rest = other.map(c => [c.k, { s: q.s }]); return apply(rows.map(id => ({ id, cells: new Map([[k, q], ...rest]) }))); }
    function commitAll() {
      const E = S.ed, c = C[E.c], y = row(E.r), got = read(), no = t => { toast(t); ed?.classList.add('bad'); E.inp?.focus(); }; if (got.err) return no(got.err);
      if (got.neu) return no(`«${got.neu}» в списке нет. Сначала добавьте: правка сразу многих ячеек нового не заводит`);
      const v = (got.same ? c.get(y) : got.v) ?? '', s = c.t === 'pick' ? c.opts(y).find(p => p.id === v)?.n || '' : c.t === 'month' ? v && monthName(v) : E.inp.value.trim(); shut(); sc.focus({ preventScroll: true }); fill(E.c, { v, s });
    }
    /** Очистить выделенное — там, где пустое допустимо. */
    function wipe() {
      const jobs = [], cols = C.slice(R.c0, R.c1 + 1).filter(c => c.set && c.none !== undefined); for (const x of R.rows) { const l = cols.filter(c => can(c, x) && c.get(x)); if (l.length) jobs.push({ id: x.id, cells: new Map(l.map(c => [c.k, { v: '' }])) }); }
      if (jobs.length) apply(jobs); else toast(cols.length ? 'Здесь уже пусто' : 'Эти ячейки пустыми не бывают');
    }
    function paste(s) {
      if (!s) return; if (!o.bulk || !o.save) return toast('Сюда вставить нельзя: эта таблица только для просмотра'); if (!S.at) return; const fresh = S.at.r === '', from = fresh ? 0 : R ? R.i0 : ordOf(S.at.r), ca = R ? R.c0 : S.at.c; if (from === undefined) return toast('Выберите ячейку, с которой вставлять');
      let T = cellsIn(s); if (T.length > 1 && T[0].every((v, b) => v && C[ca + b] && tidy(v) === tidy(C[ca + b].n))) T = T.slice(1);      // шапка, скопированная вместе с данными
      const m = T.length, w = Math.max(0, ...T.map(r => r.length)); if (!m) return; if (m > MAX) return toast(`Слишком много строк: за один раз — до ${num(MAX)}`);
      const H = R ? R.i1 - R.i0 + 1 : 1, W = R ? R.c1 - R.c0 + 1 : 1, rows = H % m ? m : Math.max(H, m), cols = W % w ? w : Math.max(W, w), L = fresh ? [] : rowsAll(), jobs = []; let over = 0, low = 0;
      for (let a = 0; a < rows; a++) {
        const src = T[a % m], x = L[from + a], cells = new Map(); if (!x && !src.some(Boolean)) continue; for (let b = 0; b < cols; b++) { const v = src[b % w], c = C[ca + b]; if (v === undefined) continue; if (c) cells.set(c.k, { s: v }); else if (v) over++; }
        if (!x && !o.blank) low++; else jobs.push({ id: x ? x.id : '', line: m > 1 ? a + 1 : 0, cells });
      }
      const notes = [over && [`Справа не хватило столбцов, лишние значения пропущены: ${num(over)}`, over], low && [`Ниже последней строки сюда добавить нельзя, пропущено строк: ${num(low)}`, low]].filter(Boolean);
      if (fresh && m === 1) return draftIn(jobs[0]); return apply(jobs, notes);
    }
    /** Одна строка в строку добавления: заполняем её, запишет человек. */
    function draftIn(j) { if (!j) return; const y = { ...S.draft }, lists = lister(); for (const c of o.cols) { const q = C.includes(c) && c.set && j.cells.get(c.k); if (!q) continue; const r = take(c, y, q, lists, j); if (r.err) return toast(`${c.n}: ${r.err}`); if (!r.skip) c.set(y, r.v, true); } S.draft = y; drawAdd(); mark(); }
    /** Окно «Изменить выделенные»: поле — по виду столбца. */
    function many(ci) {
      const rows = R.rows, ids = rows.map(x => x.id), free = C.map((c, i) => i).filter(i => i >= R.c0 && i <= R.c1 && C[i].set && rows.some(x => can(C[i], x))); if (!free.length) return toast('Эти столбцы считаются сами — изменить их нельзя'); if (!free.includes(ci)) ci = free[0]; const lists = lister(); let got, n;
      const s = openSheet({ title: 'Изменить выделенные', cls: 'small g-many', body: `<div class="form">${free.length > 1 ? `<label>Столбец<select id="g-m-c">${free.map(i => `<option value="${i}" ${i === ci ? 'selected' : ''}>${esc(C[i].n)}${C[i].u ? ', ' + esc(C[i].u) : ''}</option>`).join('')}</select></label>` : ''}<div id="g-m-f"></div></div>`, foot: '<button type="button" class="btn main" id="g-m-ok"></button>' }), ok = s.$('#g-m-ok'), f = s.$('#g-m-f');
      const draw = () => {
        const c = C[ci], name = esc(c.n) + (c.u ? ', ' + esc(c.u) : ''); n = ids.filter((id, i) => can(c, rows[i])); ok.textContent = `Записать в ${num(n.length)} ${plural(n.length, 'ячейку', 'ячейки', 'ячеек')}`; const lbl = h => `<label class="fld"><span class="lbl">${name}</span>${h}</label>`;
        if (c.t === 'check' || c.t === 'month') { const l = c.t === 'check' ? [[1, 'Да'], [0, 'Нет']] : months().map(m => [m.id, m.n]); f.innerHTML = lbl(`<select id="g-m-v">${l.map(([v, t]) => `<option value="${v}" ${v === FinCore.today().slice(0, 7) ? 'selected' : ''}>${t}</option>`).join('')}</select>`); got = () => { const e = f.querySelector('select'); return { v: c.t === 'check' ? +e.value : e.value, s: e.selectedOptions[0].text }; }; }
        else if (c.t === 'pick') {
          const all = new Map(); for (const x of rows) if (can(c, x)) for (const p of lists(c, x).all) all.set(p.id, p); let cur; const l = [...(c.none ? [{ id: '', n: c.none, soft: 1 }] : []), ...all.values()];
          f.innerHTML = `<span class="lbl">${name}</span>${l.length > 9 ? `<label class="search">${ic('search')}<input type="search" placeholder="Найти" aria-label="Найти в списке" autocomplete="off"></label>` : ''}<div class="opts"></div>`; const inp = f.querySelector('input'), box = f.querySelector('.opts');
          const list = () => { const q = tidy(inp?.value || ''); box.innerHTML = l.filter(p => !q || tidy(p.n).includes(q) || p.sub && tidy(p.sub).includes(q)).map(p => `<button type="button" class="opt ${p.soft ? 'soft' : ''}" data-id="${esc(p.id)}" aria-pressed="${p.id === cur?.id}"><span>${esc(p.n)}</span>${p.id === cur?.id ? ic('check') : p.sub ? `<small>${esc(p.sub)}</small>` : ''}</button>`).join('') || '<p class="empty">Ничего не нашлось</p>'; };
          list(); if (inp) inp.oninput = list; box.onclick = e => { const b = e.target.closest('.opt'); if (!b) return; const y = box.scrollTop; cur = l.find(p => p.id === b.dataset.id); list(); box.scrollTop = y; box.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }; got = () => cur ? { v: cur.id, s: cur.n } : { err: 'Выберите значение из списка' };
        } else {
          f.innerHTML = lbl(`<input id="g-m-v" ${c.t === 'date' ? `type="date" value="${FinCore.today()}"` : `${isNum(c.t) ? 'inputmode="decimal"' : ''} maxlength="${c.len || 200}"`} autocomplete="off">`) + (c.none !== undefined ? '<p class="hint">Оставьте пустым, чтобы очистить</p>' : '');
          got = () => { const v = f.querySelector('input').value.trim(); if (!v) return c.none !== undefined ? { v: '', s: '' } : { err: 'Введите значение' }; const r = c.t === 'date' ? { v } : value(c, v); return r.err ? r : { v: r.v, s: v }; };
        }
      };
      const go = () => { const q = got(); if (q.err) return toast(q.err); s.close(); const M = Grid.of(o.id); M?.fill(ci, q, true, n); }; draw(); ok.onclick = go; if (s.$('#g-m-c')) s.$('#g-m-c').onchange = e => { ci = +e.target.value; draw(); }; f.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (e.target.type !== 'search') go(); else f.querySelector('.opt:not(.soft)')?.click(); } }; f.querySelector('input,select,button')?.focus({ preventScroll: true });
    }
    const copyText = () => { navigator.clipboard?.writeText(clip()).then(() => toast('Скопировано')).catch(() => toast('Нажмите Ctrl+C')); };
    const rangeItems = ci => [o.bulk && ['edit', 'Изменить выделенные…', () => many(ci)], ['check', 'Скопировать выделенные', copyText], o.bulk && C.slice(R.c0, R.c1 + 1).some(c => c.set && c.none !== undefined) && ['close', 'Очистить выделенные', wipe], 0, ['list', R.c0 === R.c1 ? 'Выделить весь столбец' : 'Выделить столбцы целиком', () => whole(true)], ['list', R.rows.length > 1 ? 'Выделить строки целиком' : 'Выделить всю строку', () => whole(false, true)], ['close', 'Снять выделение', () => { drop(); mark(); }]];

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
    sc.addEventListener('mousedown', e => { if (e.target.closest('td') && e.button === 0) { e.preventDefault(); if (!S.ed) sc.focus({ preventScroll: true }); }
      const t = e.target.closest('td[data-c]'), r = idAt(+(t?.parentNode.dataset.i ?? -1)); swept = false; if (e.button === 0 && t && r && !e.shiftKey && !isBand(list[index.get(r)]) && !e.target.closest('button')) sweep(o.id, r, +t.dataset.c, e); });
    sc.onclick = e => {
      if (swept) return;
      const s = e.target.closest('.g-sort'), f = e.target.closest('.g-fil'), b = e.target.closest('[data-g]'), cell = e.target.closest('td[data-c]'), tr = e.target.closest('tr[data-i]');
      if (s) { flush(); const k = s.dataset.k, first = isNum(C[at(k)].t) || C[at(k)].t === 'date' ? -1 : 1, S1 = S.sort; S.sort = S1?.k !== k ? { k, d: first } : S1.d === first ? { k, d: -first } : null; home(); mem[o.id].G.update(); sel1(`.g-sort[data-k="${k}"]`); return; }
      if (f) return filter(f.dataset.k);
      const i = tr && +tr.dataset.i, r = tr && idAt(i), again = !R && cell && S.at?.r === r && S.at.c === +cell.dataset.c && document.activeElement === sc;
      if (b?.dataset.g === 'ok') { flush(); return mem[o.id].G.submit(); }
      if (tr && isBand(list[i])) { flush(); mem[o.id].G.fold(r); return; }
      if (S.ed && tr) flush(); const M = mem[o.id].G;                              // запись могла перерисовать таблицу — дальше работаем с новой
      if (b && tr) { const x = M.get(r); if (x) M[b.dataset.g](x); return; }
      if (!cell) return; const c = +cell.dataset.c; if (e.shiftKey && r && S.at?.r && M.get(S.at.r)) { M.extend(r, c); return M.focus(); } M.select(r, c); M.focus();
      if (r === '' || C[c].t === 'check' || again || o.tap) M.edit(r, c) || (again || o.tap) && r !== '' && M.open(M.get(r));
    };
    const sel1 = q => mem[o.id].G.el.querySelector(q)?.focus({ preventScroll: true });
    sc.onkeydown = e => {
      if (e.target !== sc) return; const k = e.key, ctrl = e.ctrlKey || e.metaKey, A = S.at, i = A ? posOf(A.r) ?? Math.min(A.i ?? 0, list.length - 1) : null, y = A && row(A.r), page = Math.max(1, Math.floor((sc.clientHeight - head.offsetHeight) / RH) - 1);
      const ok = fn => { e.preventDefault(); e.stopPropagation(); fn(); };
      if (ctrl && !e.shiftKey && !e.altKey && e.code === 'KeyA') return ok(() => whole());
      if (e.altKey) { if (k === 'PageDown' || k === 'PageUp') ok(() => turn(k === 'PageDown' ? 1 : -1)); return; }
      if (isBand(y) && (k === 'ContextMenu' || k === 'F10' && e.shiftKey)) return ok(keyMenu);
      if (isBand(y) && ['Enter', ' ', 'ArrowLeft', 'ArrowRight'].includes(k)) return ok(() => { if (!k.startsWith('Arrow') || (k === 'ArrowRight') !== y._g.on) fold(A.r); });
      if (!A) { if (/^(Arrow|Enter|Home|End|Page)/.test(k)) ok(() => step(list.length ? Math.floor(sc.scrollTop / RH) : top(), 0)); else if (k === 'Insert' && o.blank) ok(add); return; }
      const d = e.shiftKey && y && !isBand(y) && A.r !== '' && { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [page, 0], PageUp: [-page, 0], Home: ctrl ? [-1, 0, 1] : [0, -1, 1], End: ctrl ? [1, 0, 1] : [0, 1, 1] }[k]; if (d) return ok(() => reach(d[0], d[1], d[2] || ctrl));
      if (k === ' ' && (ctrl || e.shiftKey) && y && !isBand(y) && A.r !== '') return ok(() => whole(ctrl, !ctrl));
      if (k === 'ArrowDown') ok(() => step(ctrl ? list.length - 1 : i + 1, A.c)); else if (k === 'ArrowUp') ok(() => step(ctrl ? 0 : i - 1, A.c));
      else if (k === 'ArrowRight') ok(() => step(i, A.c + 1)); else if (k === 'ArrowLeft') ok(() => step(i, A.c - 1));
      else if (k === 'PageDown') ok(() => step(i + page, A.c)); else if (k === 'PageUp') ok(() => step(Math.max(0, i - page), A.c));
      else if (k === 'Home') ok(() => step(ctrl ? 0 : i, ctrl ? A.c : 0)); else if (k === 'End') ok(() => step(ctrl ? list.length - 1 : i, ctrl ? A.c : C.length - 1));
      else if (k === 'Insert' && o.blank) ok(add);
      else if (!y || isBand(y)) return;
      else if (!o.bare && A.r !== '' && (k === 'ContextMenu' || k === 'F10' && e.shiftKey)) ok(keyMenu);
      else if (k === 'Enter' && ctrl) ok(() => A.r === '' ? submit() : o.open?.(y)); else if (k === 'Enter' || k === 'F2') ok(() => edit(A.r, A.c) || A.r !== '' && o.open?.(y));
      else if (k === 'Escape') { if (R) ok(() => { drop(); mark(); }); else if (A.r === '') ok(() => { S.draft = o.blank(); drawAdd(); mark(); }); else if (S.pend) ok(() => { S.pend = null; slice(true); mark(); }); }
      else if (ctrl && e.code === 'KeyD' && o.copy && A.r !== '') ok(() => copy(y));
      else if (ctrl && (k === 'Delete' || k === 'Backspace') && o.del && A.r !== '') ok(() => remove(y));
      else if ((k === 'Delete' || k === 'Backspace') && R) ok(() => o.bulk && wipe());
      else if (k === 'Delete' || k === 'Backspace') { const c = C[A.c]; if (can(c, y) && c.none !== undefined && c.get(y)) ok(() => put(A.r, A.c, isNum(c.t) ? 0 : '')); else e.preventDefault(); }
      else if (k === ' ') ok(() => C[A.c].t === 'check' && R && o.bulk && can(C[A.c], y) ? fill(A.c, C[A.c].get(y) ? { v: 0, s: 'Нет' } : { v: 1, s: 'Да' }, true) : C[A.c].t === 'check' ? edit(A.r, A.c) : A.r !== '' && o.open?.(y));
      else if (k.length === 1 && !ctrl && can(C[A.c], y) && C[A.c].t !== 'check') ok(() => edit(A.r, A.c, k));
    };
    // в шапке одна остановка Tab, дальше — стрелками
    head.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], l = [...head.firstElementChild.querySelectorAll('button')], i = l.indexOf(e.target); if (d && i >= 0) { e.preventDefault(); l[(i + d + l.length) % l.length].focus(); } };
    sc.onfocus = () => { if (!S.at && list.length) select(idAt(Math.min(list.length - 1, Math.floor(sc.scrollTop / RH))), 0); };
    sc.onscroll = () => { S.top = sc.scrollTop; S.left = sc.scrollLeft; if (!raf) raf = requestAnimationFrame(() => { raf = 0; slice(); seat(); mark(); }); if (pop?.classList.contains('g-menu')) unpop(); };
    if (!o.bare) { let t = 0; const q = el.querySelector('.search input'); q.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.q = q.value; o.onq?.(S.q); home(); compute(); slice(true); rest(); mark(); }, 120); }; q.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); sc.focus(); if (list.length) step(0, S.at?.c || 0); } }; }
    el.addEventListener('click', e => { const b = e.target.closest('[data-g=drop]'); if (b) { delete S.f[b.dataset.k]; home(); update(); return; }
      const g = e.target.closest('[data-g=ungroup],[data-g=wide],[data-g=groups]'), pg = e.target.closest('button[data-pg]'); if (pg) return turn(+pg.dataset.pg); if (!g) return;
      if (g.dataset.g === 'groups') { const r = g.getBoundingClientRect(); menu(groupItems(), r.left, r.bottom + 4, 'Сгруппировать', g); } else if (g.dataset.g === 'wide') unfold(!S.wide); else group(S.g.filter((_, i) => i !== +g.dataset.n)); });
    el.addEventListener('change', e => { if (e.target.dataset.pg !== 'n') return; flush(); keep(o.id, { n: +e.target.value }); S.p = 0; S.top = 0; S.at = null; remount(); Grid.of(o.id)?.el.querySelector('select[data-pg]')?.focus({ preventScroll: true }); });

    /* ── Отбор по столбцу ── */
    function unpop(back) { if (!pop) return; const k = pop.dataset.k, from = pop.from; pop.remove(); pop = null; removeEventListener('pointerdown', away, true); if (back) from ? from.focus({ preventScroll: true }) : sel1(`.g-fil[data-k="${k}"]`); }
    function away(e) { if (pop && !pop.contains(e.target) && !e.target.closest('.g-fil')) unpop(); }
    function filter(k) {
      if (pop) { const same = pop.dataset.k === k; unpop(true); if (same) return; } flush();
      const ci = at(k), c = C[ci], f = S.f[k] || {}; pop = document.createElement('div'); pop.className = 'g-pop'; pop.dataset.k = k; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Отбор: ' + c.n);
      const apply = v => { if (v) S.f[k] = v; else delete S.f[k]; home(); compute(); header(); slice(true); rest(); mark(); };
      if (LISTED(c.t)) {
        const w = words(), n = new Map(); for (const x of base) if (pass(x, k) && (!w.length || w.every(s => full(x).includes(s)))) { const s = text(c, x); n.set(s, (n.get(s) || 0) + 1); } for (const s of f.in || []) if (!n.has(s)) n.set(s, 0);
        const all = [...n].sort((a, b) => c.t === 'month' ? 0 : !a[0] - !b[0] || coll(a[0], b[0])), on = new Set(f.in || (f.no ? all.map(a => a[0]).filter(s => !f.no.includes(s)) : []));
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

    /* ── Группы, порядок столбцов, меню ── */
    const remount = () => { S.w = null; refresh(); };
    function group(g) { flush(); S.g = g; S.open = new Set(); S.std = !!o.auto && JSON.stringify(g) === JSON.stringify(o.auto.g); S.wide = S.std; if (o.auto) keep(o.id, { ['g_' + o.auto.id]: S.std ? undefined : g }); S.at = null; const M = mem[o.id].G; M.top(); M.update(); M.focus(); }
    function unfold(on) { flush(); S.wide = on; S.open = new Set(); S.at = null; const M = mem[o.id].G; M.top(); M.update(); }
    function fold(id) { if (!S.open.delete(id)) S.open.add(id); compute(); S.at = index.has(id) ? { r: id, c: 0, i: index.get(id) } : null; widths(); slice(true); rest(); mark(); sc.focus({ preventScroll: true }); }
    function move(from, to) { if (to === from || to < 0 || to >= C.length) return; flush(); const l = C.map(c => c.k); l.splice(to, 0, l.splice(from, 1)[0]); keep(o.id, { ord: [...l, ...(look(o.id).ord || []).filter(k => !l.includes(k))] }); S.at = null; remount(); }
    const mayGroup = c => !isNum(c.t), grouped = (k, by) => S.g.some(g => g.k === k && g.by === by), short = s => s.length > 34 ? s.slice(0, 33) + '…' : s;
    const addGroup = (k, by) => () => group([...S.g.filter(g => g.k !== k), by ? { k, by } : { k }].slice(-3)), setF = (k, f) => () => { flush(); if (f) S.f[k] = f; else delete S.f[k]; S.at = null; const M = mem[o.id].G; M.top(); M.update(); M.focus(); }, setSort = (k, d) => () => { flush(); S.sort = d ? { k, d } : null; const M = mem[o.id].G; M.top(); M.update(); M.focus(); };
    const byItems = c => !mayGroup(c) ? [] : c.t === 'date' ? ['m', 'd', 'y'].map(b => !grouped(c.k, b) && ['layers', `Сгруппировать ${BY[b]}`, addGroup(c.k, b)]) : [!grouped(c.k) && ['layers', `Сгруппировать: ${c.n}`, addGroup(c.k)]];
    const groupItems = () => [...C.filter(mayGroup).flatMap(c => c.t === 'date' ? ['d', 'm', 'y'].map(b => [grouped(c.k, b) ? 'check' : 'layers', `${c.n}${c.u ? ', ' + c.u : ''} ${BY[b]}`, grouped(c.k, b) ? () => group(S.g.filter(g => g.k !== c.k)) : addGroup(c.k, b)]) : [[grouped(c.k) ? 'check' : 'layers', c.n, grouped(c.k) ? () => group(S.g.filter(g => g.k !== c.k)) : addGroup(c.k)]]), ...(S.g.length ? [0, ['close', 'Без групп', () => group([])]] : [])];
    const sortItems = c => { const s = S.sort?.k === c.k ? S.sort.d : 0, w = isNum(c.t) ? ['от меньшего к большему', 'от большего к меньшему'] : c.t === 'date' || c.t === 'month' ? ['сначала старые', 'сначала новые'] : ['от А до Я', 'от Я до А']; return [s !== 1 && ['up', 'Сортировать: ' + w[0], setSort(c.k, 1)], s !== -1 && ['down', 'Сортировать: ' + w[1], setSort(c.k, -1)], s && ['close', 'Без сортировки', setSort(c.k, 0)]]; };
    function filterItems(c, v, s) {
      if (c.t === 'date') { if (!v) return []; const m = v.slice(0, 7), y = v.slice(0, 4), p = (n, a, b) => ['filter', 'Только ' + n, setF(c.k, { a, b })]; return [p(dateRu(v), v, v), p(monthName(m).toLowerCase(), m + '-01', FinCore.addDays(FinCore.addMonths(m, 1) + '-01', -1)), p(y + ' год', y + '-01-01', y + '-12-31')]; }
      if (isNum(c.t)) return typeof v !== 'number' ? [] : [['filter', 'Только ' + s, setF(c.k, { a: v, b: v })], ['filter', s + ' и больше', setF(c.k, { a: v })], ['filter', s + ' и меньше', setF(c.k, { b: v })]];
      const n = s ? `«${short(s)}»` : 'пустые', no = S.f[c.k]?.no || []; return [['filter', 'Только ' + n, setF(c.k, { in: [s] })], ['close', 'Кроме ' + (s ? n : 'пустых'), setF(c.k, { no: [...no, s] })]];
    }
    const cellItems = (x, c) => { const v = c.get(x), s = c.t === 'money' && typeof v === 'number' ? fmtShort(v) : text(c, x); return [...filterItems(c, v, s), S.f[c.k] && ['filter', 'Снять отбор столбца', setF(c.k, null)], 0, ...byItems(c), 0, ...sortItems(c), 0, ...(o.bare ? [] : [['list', 'Выделить весь столбец', () => whole(true)]]), s && ['check', 'Скопировать значение', () => { navigator.clipboard?.writeText(s).then(() => toast('Скопировано')).catch(() => {}); }], o.open && ['eye', 'Открыть карточку', () => o.open(x)], o.copy && ['repeat', 'Повторить строку', () => copy(x)], o.del && ['trash', 'Удалить строку', () => remove(x)]]; };
    const headItems = ci => { const c = C[ci]; return [...sortItems(c), 0, ...byItems(c), ['filter', 'Отбор…', () => filter(c.k)], 0, ci > 0 && ['back', 'Сдвинуть влево', () => move(ci, ci - 1)], ci < C.length - 1 && ['next', 'Сдвинуть вправо', () => move(ci, ci + 1)], 0, ['swap', 'Ширина по содержимому', () => fitWidth(c)], manual()[c.k] && ['undo', 'Обычная ширина', () => setWidth(c.k)], look(o.id).ord && ['undo', 'Вернуть порядок столбцов', () => { flush(); keep(o.id, { ord: undefined }); S.at = null; remount(); }]]; };
    const bandItems = x => { const g = x._g, c = C[at(g.k)], l = g.by === 'm' ? 1 : g.by === 'y' ? 2 : 0; return [[g.on ? 'up' : 'down', g.on ? 'Свернуть' : 'Развернуть', () => fold(x.id)], S.wide ? ['up', 'Свернуть все', () => unfold(false)] : ['down', 'Развернуть все', () => unfold(true)], 0, ...(c.t === 'date' ? filterItems(c, g.v, '').slice(l, l + 1) : filterItems(c, g.v, g.n)), 0, ['close', 'Без групп', () => group([])]]; };
    /** Меню у курсора: [значок, текст, действие], 0 — черта. */
    function menu(items, x, y, name, from) {
      unpop(); const l = items.filter(i => i === 0 || i).filter((i, n, a) => i || n && a[n - 1] && a.slice(n).some(Boolean)); if (!l.length) return;
      pop = document.createElement('div'); pop.className = 'g-pop g-menu'; pop.from = from || sc; pop.setAttribute('role', 'menu'); pop.setAttribute('aria-label', name);
      pop.innerHTML = l.map((i, n) => i ? `<button type="button" role="menuitem" data-n="${n}">${ic(i[0])}<span>${esc(i[1])}</span></button>` : '<hr>').join(''); document.body.appendChild(pop);
      pop.style.left = Math.max(6, Math.min(x, innerWidth - pop.offsetWidth - 6)) + 'px'; pop.style.top = Math.max(6, Math.min(y, innerHeight - pop.offsetHeight - 6)) + 'px';
      pop.onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; unpop(true); l[+b.dataset.n][2](); }; pop.oncontextmenu = e => e.preventDefault();
      pop.onkeydown = e => { e.stopPropagation(); const b = [...pop.querySelectorAll('button')], i = b.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); b[(i + d + b.length) % b.length].focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); unpop(true); } };
      pop.querySelector('button').focus({ preventScroll: true }); addEventListener('pointerdown', away, true);
    }
    if (!o.bare) sc.oncontextmenu = e => {                                          // Shift — обычное меню браузера
      if (e.shiftKey || e.target.closest('.g-ed')) return; const th = e.target.closest('th[data-ci]'), tr = e.target.closest('tr[data-i]'); let r, c = +e.target.closest('td[data-c]')?.dataset.c || 0, x = e.clientX, y = e.clientY;
      if (th) { e.preventDefault(); flush(); return mem[o.id].G.menu('head', +th.dataset.ci, x, y); }
      if (tr) r = idAt(+tr.dataset.i);       if (!r) return; e.preventDefault(); flush(); const M = mem[o.id].G; if (!M.get(r)) return; if (!M.within(r, c)) M.select(r, c); M.menu('cell', c, x, y);
    };
    function keyMenu() { const { r, c } = S.at, b = $(cid(posOf(r), isBand(row(r)) ? 0 : c))?.getBoundingClientRect(); if (b) G.menu('cell', c, b.left + 12, b.bottom); }
    /* Столбец можно перетащить за название */
    let tap = { k: '', t: 0 };
    if (!o.bare) head.onpointerdown = e => {
      if (e.target.closest('.rz')) {                                                 // край столбца: тянут — ширина, двойное нажатие — по содержимому
        e.preventDefault(); if (e.button) return; const h = e.target, ci = +h.closest('th').dataset.ci, c = C[ci], col = sc.querySelectorAll('colgroup col')[ci], w0 = S.w.w[ci], x0 = e.clientX, W0 = sc.firstElementChild.offsetWidth; let v = 0; h.setPointerCapture(e.pointerId);
        h.onpointermove = m => { const d = m.clientX - x0; if (!v && Math.abs(d) < 4) return; v = Math.max(44, Math.min(700, w0 + d)); col.style.width = v + 'px'; sc.firstElementChild.style.width = W0 + v - w0 + 'px'; };
        h.onpointerup = h.onpointercancel = u => { h.onpointermove = h.onpointerup = h.onpointercancel = null; if (v) return setWidth(c.k, v); if (u.type !== 'pointerup') return; if (tap.k !== c.k || Date.now() - tap.t > 450) { tap = { k: c.k, t: Date.now() }; return; } tap = { k: '', t: 0 }; fitWidth(c); };
        return;
      }
      const th = e.target.closest('th[data-ci]'); if (!th || e.button || e.target.closest('.g-fil')) return; const from = +th.dataset.ci, x0 = e.clientX; let to = from, line = null;
      const over = m => { if (!line && Math.abs(m.clientX - x0) < 7) return; if (!line) { line = document.createElement('i'); line.className = 'g-line'; wrap.appendChild(line); th.classList.add('drag'); document.documentElement.classList.add('g-drag'); } const x = m.clientX - sc.getBoundingClientRect().left + sc.scrollLeft; let n = 0; while (n < C.length && place(n) + S.w.w[n] / 2 < x) n++; to = n > from ? n - 1 : n; line.style.left = Math.max(0, Math.min(place(n) - sc.scrollLeft, sc.clientWidth - 3)) + 'px'; };
      const end = ev => { removeEventListener('pointermove', over); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (!line) return; line.remove(); th.classList.remove('drag'); document.documentElement.classList.remove('g-drag'); const stop = c => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => { removeEventListener('click', stop, true); if (ev.type === 'pointerup') move(from, to); }, 0); };
      addEventListener('pointermove', over); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    };

    /** Встать на строку добавления; preset — что уже известно. */
    function add(preset) { flush(); const M = mem[o.id].G; if (preset && typeof preset === 'object') { S.draft = { ...o.blank(), ...preset }; } M.redraft(); M.edit('', Math.max(0, at(o.first))); }
    Object.assign(G, { el, extend, within, hit, drift, text: clip, paste, plan, write, fill, update, select, edit, put, flush, submit, add, copy, id: o.id, redraft: () => { sc.scrollLeft = 0; drawAdd(); }, open: x => o.open?.(x), del: remove, get: r => list[index.get(r)], focus: () => sc.focus({ preventScroll: true }), filter, fold, top: home, menu: (what, c, x, y) => { const v = row(S.at?.r); if (what === 'head') menu(headItems(c), x, y, 'Столбец: ' + C[c].n); else if (R) menu(rangeItems(c), x, y, 'Действия с выделенным'); else menu(isBand(v) ? bandItems(v) : cellItems(v, C[c]), x, y, 'Действия с ячейкой'); }, count: () => all.length, stop: () => { watch.disconnect(); cancelAnimationFrame(sumT); unpop(); } });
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
    reset(id) { const S = state(id); S.f = {}; S.sort = null; S.top = 0; S.at = null; S.q = ''; S.pend = null; S.g = []; S.fam = null; S.p = 0; }, state, look, keep,
    get first() { return [...live].find(g => g.el.querySelector('.g-add')) || null; }, of: id => [...live].find(g => g.id === id) || null,
    refocus() { [...live].find(g => g.id === last)?.focus(); } };
})();

Acts.gridHelp = () => openSheet({ title: 'Как работать с таблицей', cls: 'small', focus: 'header button', body: `<table class="plain keys"><tbody>${[['Изменить ячейку', 'второй щелчок, Enter или просто начните печатать'], ['Дальше', 'Tab — вправо, Enter — вниз'], ['Отменить правку', 'Esc'], ['Новая строка', 'первая строка таблицы, клавиша Insert'], ['Записать новую строку', 'Enter в последней ячейке или Ctrl+Enter'], ['Повторить строку', 'Ctrl+D'], ['Удалить строку', 'Ctrl+Delete'], ['Очистить ячейку', 'Delete'], ['Вернуть, как было', 'Ctrl+Z'], ['Открыть карточку', 'Пробел'], ['Сортировка', 'щелчок по названию столбца'], ['Отбор', 'воронка в шапке столбца'], ['Выделить несколько ячеек', 'протяните мышью, Shift + щелчок или Shift + стрелки; Ctrl+Shift + стрелки — до края'], ['Выделить всё, столбец, строку', 'Ctrl+A, Ctrl+Пробел, Shift+Пробел'], ['Копировать и вставить', 'Ctrl+C и Ctrl+V, в том числе из Excel и Google Таблиц и обратно'], ['Одно значение во все выделенные', 'наберите его и нажмите Ctrl+Enter либо правая кнопка → «Изменить выделенные…»'], ['Очистить выделенные', 'Delete'], ['Меню ячейки', 'правая кнопка мыши или Shift+F10: отобрать, сгруппировать, отсортировать'], ['Порядок столбцов', 'перетащите название столбца'], ['Группы', 'кнопка со слоями или меню ячейки, до трёх уровней'], ['Страницы', 'Alt+PageUp и Alt+PageDown']].map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>` });
