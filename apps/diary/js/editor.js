'use strict';
/* Редактор текста на весь экран: «Просмотр», «Смешанный», «Только текст». Печатает CodeMirror (shared/vendor), правила правки — DiaryEdit, вид — здесь и в style.css.
 * Что за строка перед нами (код, выносной блок, таблица), решает общий с показом разбор DiaryMd; панель сбоку — Aside.
 * Текст по-прежнему живёт в <textarea> окна: редактор пишет в неё каждую букву, поэтому сохранение и черновики о нём не знают. Не загрузился — пишут прямо в ней. */
const Editor = (() => {
  const MODES = [['read', 'eye', 'Просмотр'], ['live', 'edit', 'Смешанный'], ['text', 'code', 'Только текст']], MAX = 200000, D = DiaryEdit;
  const TOOLS = [['undo', 'Отменить', 'undo', 'Ctrl+Z'], ['redo', 'Вернуть', 'redo', 'Ctrl+Shift+Z'], 0, ['h', 'Заголовок', '', '', 'H'], ['b', 'Жирный', '', 'Ctrl+B', 'Ж'], ['i', 'Курсив', '', 'Ctrl+I', 'К'], ['s', 'Зачёркнутый', '', '', 'З'], 0, ['ul', 'Список', 'ul'], ['ol', 'Нумерация', 'ol'], ['todo', 'Дело с галочкой', 'tick'], ['in', 'Сдвинуть вправо', 'inn', 'Tab'], ['out', 'Сдвинуть влево', 'out', 'Shift+Tab'], 0,
    ['page', 'Ссылка на страницу', 'link', 'Ctrl+K'], ['quote', 'Цитата', 'quote'], ['call', 'Выносной блок', 'call'], ['hl', 'Выделить цветом', 'hl'], ['code', 'Код', 'fence'], ['table', 'Таблица', 'table'], ['hr', 'Черта', 'hr'], ['find', 'Найти и заменить', 'search', 'Ctrl+F']];
  const ready = () => window.CM || document.readyState === 'complete' ? Promise.resolve(window.CM) : new Promise(r => addEventListener('load', () => r(window.CM), { once: true }));
  const SAY = { Find: 'Найти', Replace: 'Заменить на', next: 'Дальше', previous: 'Раньше', all: 'Все', 'match case': 'Аа', replace: 'Заменить', 'replace all': 'Заменить все', close: 'Закрыть', regexp: 'Шаблон', 'by word': 'Слово', 'current match': 'найдено', 'on line': 'в строке', 'replaced $ matches': 'Заменено: $', 'replaced match on line $': 'Заменено в строке $', Completions: 'Страницы' };
  let kit = null;

  /* ── Как выглядит текст в смешанном режиме ── */
  function make(C) {
    const { Decoration: K, WidgetType, ViewPlugin, StateField, StateEffect, EditorView } = C, fresh = StateEffect.define();
    const model = StateField.define({ create: s => DiaryMd.parse(s.doc.toString()), update: (v, tr) => tr.docChanged ? DiaryMd.parse(tr.newDoc.toString()) : v });      // разбор текста: один на букву
    const widget = (key, dom, block) => new (class extends WidgetType { eq(o) { return o.key === key; } get key() { return key; } toDOM(v) { return dom(v); } ignoreEvent() { return true; } get estimatedHeight() { return block || -1; } })();
    const span = (cls, text = '') => { const e = document.createElement('span'); e.className = cls; e.textContent = text; return e; };
    const head = (type, title) => widget('call' + type + title, () => { const e = span('cm-callt'); e.innerHTML = ic(DiaryMd.CALLS[type][1]); if (title) e.append(title); return e; });
    const dot = widget('dot', () => span('cm-dot', '•')), hr = widget('hr', () => span('cm-hr'));
    const tick = on => widget('tick' + on, v => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cm-tick'; b.tabIndex = -1; b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', on ? 'Сделано' : 'Не сделано'); b.innerHTML = ic(on ? 'check' : 'box'); b.onmousedown = e => e.preventDefault(); b.onclick = e => { e.stopPropagation(); flip(v, v.state.doc.lineAt(v.posAtDOM(b)).number - 1); }; return b; });
    const mark = {}, cls = c => mark[c] ??= K.mark({ class: c }), lineCls = {}, line = (c, d = 0) => lineCls[c + d] ??= K.line({ class: c, attributes: { style: `--deep:${d}` } }), HIDE = K.replace({}), GREY = 'cm-sign';

    /* Таблицы рисуются целиком, пока в них нет курсора. Это блок из нескольких строк, поэтому он в состоянии, а не в том, что видно на экране. */
    const scan = state => state.field(model).tables.map(({ n, t }) => ({ from: state.doc.line(n + 1).from, to: state.doc.line(n + t.n).to, t }));
    const drawT = (list, state) => K.set(list.filter(x => !state.selection.ranges.some(r => r.from <= x.to && r.to >= x.from)).map(x => K.replace({ block: true, widget: widget('t' + state.sliceDoc(x.from, x.to), v => {
      const e = document.createElement('div'); e.className = 'md cm-table'; e.innerHTML = tableOf(x.t); e.title = 'Нажмите, чтобы править';
      e.onmousedown = m => { if (m.button) return; m.preventDefault(); const tr = m.target.closest('tr'), i = tr ? [...e.querySelectorAll('tr')].indexOf(tr) : 0, n = v.state.doc.lineAt(v.posAtDOM(e)).number + (i ? i + 1 : 0); v.dispatch({ selection: { anchor: v.state.doc.line(Math.min(n, v.state.doc.lines)).to } }); v.focus(); }; return e;
    }, 30 * x.t.rows.length) }).range(x.from, x.to)));
    const tables = StateField.define({ create: s => { const list = scan(s); return { list, deco: drawT(list, s) }; }, update(v, tr) { if (!tr.docChanged && !tr.selection) return v; const list = tr.docChanged ? scan(tr.state) : v.list; return list.length || v.list.length ? { list, deco: drawT(list, tr.state) } : v; }, provide: f => EditorView.decorations.from(f, v => v.deco) });

    function build(view) {
      const { state } = view, on = view.hasFocus, sel = state.selection.ranges, out = [], tab = state.field(tables).list, Z = state.field(model).Z; let last = -1;
      const within = ([a, b]) => { const f = state.doc.line(Math.min(a + 1, state.doc.lines)).from, t = state.doc.line(Math.min(b + 1, state.doc.lines)).to; return sel.some(r => r.from <= t && r.to >= f); };      // курсор где-то в этом блоке
      for (const { from, to } of view.visibleRanges) for (let pos = from; pos <= to;) {
        const l = state.doc.lineAt(pos), at = l.from, z = Z[l.number - 1] || {}; pos = l.to + 1; if (at <= last) continue; last = at;
        if (tab.some(t => at >= t.from && at <= t.to)) { out.push(line('cm-raw').range(at)); continue; }
        const live = on && sel.some(r => r.from <= l.to && r.to >= at), hide = (a, b) => { if (a < b) out.push((live ? cls(GREY) : HIDE).range(at + a, at + b)); }, off = Math.min(z.at || 0, l.length), s = l.text.slice(off), p = at + off; let m, skip = 0;
        if (z.q) { out.push(line(z.call ? `cm-call c-${z.call}${z.head !== undefined ? ' cm-call0' : ''}` : 'cm-quote', Math.min(z.q, 5) - 1).range(at)); if (z.head === undefined) hide(0, off); }
        if (z.head !== undefined) { if (live) { out.push(cls(GREY).range(at, p + z.head)); } else out.push(K.replace({ widget: head(z.call, z.title.trim() ? '' : DiaryMd.callName(z.call, /\[!([^\]|]+)/.exec(s)[1])) }).range(at, p + z.head)); skip = z.head; }
        if (z.k === 'yaml') { out.push(line(`cm-yaml${l.number - 1 === z.of[0] ? ' cm-cb0' : l.number - 1 === z.of[1] ? ' cm-cb1' : ''}`).range(at)); continue; }
        if (z.k === 'rem') { out.push(line('cm-remark').range(at)); continue; }
        if (z.k === 'code' || z.k === 'fence') {
          const n = l.number - 1, a = n === z.of[0], e = n === z.of[1] && z.k === 'fence' && !a; out.push(line(`cm-cb${a ? ' cm-cb0' : ''}${e ? ' cm-cb1' : ''}`).range(at)); if (z.k === 'code') continue;
          if (on && within(z.of)) { if (off < l.length) out.push(cls(GREY).range(p, l.to)); } else if (e) { if (off < l.length) out.push(HIDE.range(p, l.to)); } else { const k = p + z.w + z.n, g = k + /^\s*/.exec(l.text.slice(k - at))[0].length; out.push(HIDE.range(p, g)); if (g < l.to) out.push(cls('cm-lang').range(g, l.to)); } continue;
        }
        const dim = (a, b) => hide(off + a, off + b);
        if (z.k === 'under') { if (live) out.push(cls(GREY).range(p, l.to)); else out.push(line('cm-under').range(at), HIDE.range(p, l.to)); continue; }
        if (z.set) out.push(line('cm-h cm-h' + Math.min(3, z.set)).range(at));
        else if (m = /^(#{1,6})\s+/.exec(s)) { out.push(line('cm-h cm-h' + Math.min(3, m[1].length)).range(at)); dim(0, m[0].length); }
        else if (/^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(s)) { if (live) out.push(cls(GREY).range(p, l.to)); else out.push(K.replace({ widget: hr }).range(p, l.to)); continue; }
        else if (m = D.LI.exec(s)) {
          const d = D.depth(m[1]), k = m[0].length, inside = on && sel.some(r => r.to >= p && r.from < p + k), num = /\d/.test(m[2]), todo = !num && m[4], done = todo && !/\[ \]/.test(todo); skip = num ? m[1].length + m[2].length + m[3].length : k; out.push(line(`cm-li${num ? ' cm-ol' : ''}${done ? ' cm-done' : ''}`, d).range(at));
          if (num) { if (m[1] && !inside) out.push(HIDE.range(p, p + m[1].length)); out.push(cls('cm-num').range(p + m[1].length, p + skip)); } else if (inside) out.push(cls(GREY).range(p, p + k)); else out.push(K.replace({ widget: todo ? tick(done) : dot }).range(p, p + k));
        }
        for (const x of D.spans(s)) { if (x.a < skip) continue; out.push(cls(x.k === 'page' ? Store.named(x.to) ? 'cm-page' : 'cm-page no' : 'cm-' + x.k).range(p + x.a, p + x.b)); for (const [a, b] of x.hide) dim(a, b); }
      }
      return K.set(out, true);
    }
    const look = ViewPlugin.fromClass(class { constructor(v) { this.deco = build(v); } update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || u.transactions.some(t => t.effects.some(e => e.is(fresh)))) this.deco = build(u.view); } }, { decorations: p => p.deco });
    return { model, live: [tables, look], fresh };
  }

  /* ── Действия с текстом ── */
  const put = (view, r) => { if (!r) return false; view.dispatch({ changes: { from: r.from, to: r.to, insert: r.insert }, selection: { anchor: r.a, head: r.b }, scrollIntoView: true, userEvent: 'input' }); return true; };
  const flip = (view, n) => { const l = view.state.doc.line(n + 1), t = D.flip(l.text); if (t === l.text) return; let i = 0; while (l.text[i] === t[i]) i++; view.dispatch({ changes: { from: l.from + i, to: l.from + i + 1, insert: t[i] } }); };
  const by = f => view => { const s = view.state.selection.main; return !view.state.readOnly && put(view, f(view.state.doc.toString(), s.from, s.to, s)); };
  const at1 = f => by((d, a, b) => a === b ? f(d, a) : null), kind = k => by((d, a, b, s) => D.lines(d, s.anchor, s.head, k)), sign = m => by((d, a, b) => D.wrap(d, a, b, m));
  const RUN = {
    undo: v => CM.undo(v), redo: v => CM.redo(v), h: kind('h'), b: sign('**'), i: sign('*'), s: sign('~~'), ul: kind('ul'), ol: kind('ol'), todo: kind('todo'), in: kind('in'), out: kind('out'), quote: kind('quote'), hl: sign('=='), call: by((d, a, b) => D.call(d, a, b)),
    code: by((d, a, b) => { const l = d.slice(d.lastIndexOf('\n', a - 1) + 1, a); return a === b && !l.trim() || d.slice(a, b).includes('\n') ? D.fence(d, a, b) : D.wrap(d, a, b, '`'); }),
    table: by((d, a) => D.block(d, a, D.TABLE, 'Столбец 1')), hr: by((d, a) => D.block(d, a, D.HR)), find: v => CM.openSearchPanel(v),
    page: v => {      // выделено имя страницы — сразу ссылка, иначе скобки и подсказка
      const s = v.state.selection.main, t = v.state.sliceDoc(s.from, s.to).trim(); if (/[\n\[\]|]/.test(t)) return true;
      if (t && Store.named(t)) return put(v, { from: s.from, to: s.to, insert: `[[${t}]]`, a: s.from + t.length + 4, b: s.from + t.length + 4 });
      put(v, { from: s.from, to: s.to, insert: t ? `[[|${t}]]` : '[[]]', a: s.from + 2, b: s.from + 2 }); return CM.startCompletion(v);
    }
  };
  /** Подсказка после «[[»: страницы дневника; нет такой — завести заметку или человека прямо отсюда. */
  function pages(ctx) {
    const m = ctx.matchBefore(/\[\[[^\]|\n]*$/); if (!m) return null; const typed = m.text.slice(2), q = DiaryText.norm(typed), from = m.from + 2;
    const rank = p => { const n = [p.title, ...(p.names || [])].map(DiaryText.norm); return n.includes(q) ? 0 : n.some(x => x.startsWith(q)) ? 1 : n.some(x => x.split(' ').some(w => w.startsWith(q))) ? 2 : n.some(x => x.includes(q)) ? 3 : 9; };
    const put1 = t => (v, c, a, b) => { const after = v.state.sliceDoc(b, b + 200), k = /^(?:\|[^\]\n]*)?\]\]/.exec(after)?.[0].length, end = k ? '' : ']]'; v.dispatch({ changes: { from: a, to: b, insert: t + end }, selection: { anchor: a + t.length + (k || 2) }, userEvent: 'input.complete' }); };
    const own = Store.all().filter(p => !p.day && !p.own).map(p => [rank(p), p]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || (a[1].title < b[1].title ? -1 : 1)).slice(0, 30).map(([, p]) => ({ label: p.title, detail: secName(p.section), apply: put1(p.title) }));
    const t = typed.replace(/\s+/g, ' ').trim().slice(0, 120), add = t && !Store.named(t) ? [['notes', 'Новая заметка'], ['people', 'Новый человек']].map(([section, say]) => ({ label: `${say} «${t}»`, type: 'new', apply: (v, c, a, b) => { put1(t)(v, c, a, b); born(v, section, t); } })) : [];
    return own.length + add.length ? { from, options: [...own, ...add], filter: false } : null;
  }
  /** Подсказка после «#»: теги, которые уже есть в дневнике. */
  function tags(ctx) {
    const m = ctx.matchBefore(/(?:^|[\s(])#[\p{L}\p{N}_\/-]+$/u); if (!m) return null; const i = m.text.indexOf('#'), q = DiaryText.norm(m.text.slice(i + 1)), l = Tags.all().filter(t => { const k = DiaryText.norm(t.tag); return k !== q && (k.startsWith(q) || k.includes('/' + q)); }).slice(0, 12);
    return l.length ? { from: m.from + i + 1, options: l.map(t => ({ label: t.tag, detail: String(t.n) })), filter: false } : null;
  }
  const inCode = v => /^(?:code|fence|yaml)$/.test(v.state.field(kit.model).Z[v.state.doc.lineAt(v.state.selection.main.head).number - 1]?.k);
  const plain = f => v => inCode(v) ? false : f(v), hints = f => c => /^(?:code|yaml)$/.test(c.state.field(kit.model).Z[c.state.doc.lineAt(c.pos).number - 1]?.k) ? null : f(c);      // в коде свои правила: списки и ссылки там не продолжаются
  async function born(view, section, title) {
    try { const r = await Store.save(() => [{ section, title, note: '', names: [], body: '' }], 'Создано на сайте: ' + title); if (!r.ok) throw new Error('Страница с таким названием уже есть.'); toast(`Страница «${title}» создана`, r.id); view.dispatch({ effects: kit.fresh.of(null) }); }
    catch (e) { toast(e.code === 'OFFLINE' ? 'Нет связи: ссылка осталась, страницу создайте позже' : e.message); }
  }

  /* ── Окно ── */
  /** Разметка окна: название, свойства под кнопкой, текст. open — свойства сразу раскрыты. */
  const form = o => `${o.top || ''}<div class="ed-name">${o.title}</div><section class="ed-props" ${o.open ? '' : 'hidden'} aria-label="Свойства">${o.head ? `<h3>${esc(o.head)}</h3>` : ''}${o.props}</section><div class="ed">${o.text}</div><div class="acts">${o.ok}</div>`;
  async function mount(el, o = {}) {
    const S = el.querySelector('.sheet'), H = S.querySelector('header'), box = S.querySelector('.ed'), area = box.querySelector('textarea'), props = S.querySelector('.ed-props'), one = s => S.querySelector(s); el.classList.add('full'); area.spellcheck = true;
    const typed = document.activeElement; H.querySelector('h2').remove(); const x = H.querySelector('[data-act=shut]');
    x.insertAdjacentHTML('beforebegin', `<div class="seg ed-modes" role="group" aria-label="Вид текста">${MODES.map(m => `<button type="button" data-mode="${m[0]}" aria-label="${m[2]}" title="${m[2]}">${ic(m[1])}</button>`).join('')}</div><button type="button" class="ib ed-more" data-ed="props" aria-expanded="${!props.hidden}" aria-label="Свойства" title="Свойства">${ic('tune')}</button><button type="button" class="ib ed-full" data-ed="full" aria-label="На весь экран" title="На весь экран">${ic('full')}</button>`);
    H.prepend(one('.ed-name')); x.before(one('.acts .btn.p')); one('.in-sheet>.acts').remove();
    box.insertAdjacentHTML('beforeend', `<div class="ed-cm" hidden></div><div class="ed-read md" tabindex="0" aria-label="Просмотр" hidden></div>`);
    box.insertAdjacentHTML('afterend', `<div class="ed-bar"><div class="ed-tools" role="toolbar" aria-label="Оформление">${TOOLS.map(t => t ? `<button type="button" data-tool="${t[0]}" aria-label="${t[1]}" title="${t[1]}${t[3] ? ` (${t[3]})` : ''}">${t[2] ? ic(t[2]) : `<b class="l-${t[0]}">${t[4]}</b>`}</button>` : '<i></i>').join('')}</div><button type="button" class="ed-count" data-ed="side" aria-expanded="false" aria-label="Граф, содержание и сведения" title="Граф, содержание и сведения">${ic('graph')}<span></span></button></div>`);
    if (S.contains(typed)) typed.focus({ preventScroll: true });      // перестановка шапки сбила бы курсор в названии
    const tools = one('.ed-tools'), readBox = one('.ed-read'), cmBox = one('.ed-cm'), slot = el.matches('.slot'); let view = null, comp = null, mode = 'live', timer = 0;
    const text = () => view ? view.state.doc.toString() : area.value, quiet = matchMedia('(pointer:coarse)').matches, pref = {}, roomy = () => S.offsetWidth >= 900;
    /* Поле «Теги»: у заметки — строкой над текстом, у остальных страниц — в свойствах. Пишет в сам текст, поэтому отменяется и сохраняется вместе с ним. */
    const th = document.createElement('div'); th.className = o.tags ? 'ed-tags' : 'fld'; if (!o.tags) th.append('Теги'); th.append(document.createElement('div')); if (o.tags) box.before(th); else { const z = props.querySelector('.btn.bad'); z ? z.before(th) : props.append(th); }
    const tagged = Tags.field(th.lastChild, { onchange: l => { const was = text(), now = Tags.put(was, l); if (now === was) return; let a = 0, b = 0; while (a < was.length && was[a] === now[a]) a++; while (b < was.length - a && b < now.length - a && was.at(-1 - b) === now.at(-1 - b)) b++; if (view) { const c = view.state.changes({ from: a, to: was.length - b, insert: now.slice(a, now.length - b) }); view.dispatch({ changes: c, selection: { anchor: c.mapPos(view.state.selection.main.head, 1) }, userEvent: 'input' }); } else { area.value = now; area.dispatchEvent(new Event('input', { bubbles: true })); } if (mode === 'read') draw(); } });
    const retag = () => { const t = Tags.split(text()); tagged.set(t.own, t.fixed); }; retag();
    const side = Aside.mount(S, { page: o.page, section: o.section || 'notes', text, title: () => one('.ed-name input')?.value.trim() || '', pref, wide: roomy, keep: () => Store.draft.set('editor', { ...pref }), line: () => view && mode !== 'read' ? view.state.doc.lineAt(view.state.selection.main.head).number - 1 : topLine(), to: n => { toLine(n, true); if (mode !== 'read' && !quiet) view?.focus(); }, shown: on => { one('[data-ed=side]').setAttribute('aria-expanded', on); view?.requestMeasure(); } });

    /* Телефонная клавиатура: её высоту знает только окно платформы. На айфоне она ещё и сдвигает страницу вверх. */
    let vv = null, frame = null; try { vv = parent.visualViewport; frame = window.frameElement; } catch {}
    const stand = () => { if (!vv || vv.scale > 1.05) return; const r = frame ? frame.getBoundingClientRect() : { top: 0, bottom: innerHeight }, kb = Math.max(0, Math.round(r.bottom - vv.offsetTop - vv.height)); el.style.setProperty('--kb', kb + 'px'); document.body.style.setProperty('--ekb', kb + 'px'); el.style.setProperty('--vt', Math.max(0, Math.round(vv.offsetTop - r.top)) + 'px'); el.classList.toggle('typing', kb > 120); view?.requestMeasure(); side.fit(); };
    for (const n of ['resize', 'scroll']) vv?.addEventListener(n, stand); addEventListener('resize', stand); stand();

    const say = () => { const c = D.count(text()); one('.ed-count span').textContent = `${c.words} ${plural(c.words, 'слово', 'слова', 'слов')}`; };
    const glow = () => { if (!view) return; const s = view.state, l = s.doc.lineAt(s.selection.main.head), c = s.selection.main.head - l.from, m = D.LI.exec(l.text), inn = D.spans(l.text).filter(x => c >= x.a && c <= x.b).map(x => x.k), on = { h: /^#{1,6}\s/.test(l.text), b: inn.includes('strong'), i: inn.includes('em'), s: inn.includes('del'), todo: !!m?.[4], ol: /\d/.test(m?.[2] || ''), ul: !!m && !m[4] && !/\d/.test(m[2]), quote: /^>/.test(l.text) };
      for (const b of tools.children) { const k = b.dataset.tool; if (k in on) b.setAttribute('aria-pressed', on[k]); else if (k === 'undo' || k === 'redo') b.disabled = !CM[k + 'Depth'](s); } };
    const draw = () => { const y = readBox.scrollTop, seen = new Map([...readBox.querySelectorAll('details')].map(d => [d.dataset.l, d.open])); readBox.innerHTML = `<div>${md(text(), true, null, true) || '<p class="soft">Пока пусто</p>'}</div>`; for (const d of readBox.querySelectorAll('details')) if (seen.has(d.dataset.l)) d.open = seen.get(d.dataset.l); readBox.scrollTop = y; };
    /** Какая строка сейчас у верхнего края и как к ней вернуться: одинаково для текста и просмотра. */
    const topLine = () => { if (mode === 'read') { const t = readBox.getBoundingClientRect().top, l = [...readBox.querySelectorAll('[data-l]')]; return readBox.scrollTop < 4 ? 0 : +(l.find(e => e.getBoundingClientRect().bottom > t + 8) || l.at(-1))?.dataset.l || 0; } if (!view || view.scrollDOM.scrollTop < 4) return 0; return view.state.doc.lineAt(view.lineBlockAtHeight(view.scrollDOM.scrollTop + 8).from).number - 1; };
    const toLine = (n, cursor) => { if (mode === 'read') { const e = [...readBox.querySelectorAll('[data-l]')].filter(x => +x.dataset.l <= n && x.checkVisibility()).at(-1); readBox.scrollTop = !e || !n ? 0 : readBox.scrollTop + e.getBoundingClientRect().top - readBox.getBoundingClientRect().top - 8; } else if (view) { const l = view.state.doc.line(Math.min(n + 1, view.state.doc.lines)); view.dispatch({ ...(cursor ? { selection: { anchor: l.to } } : {}), effects: CM.EditorView.scrollIntoView(l.from, { y: 'start', yMargin: n ? 8 : 40 }) }); } };
    function set(m, keep = true) {
      const n = keep ? topLine() : 0, was = mode, typing = view?.hasFocus; mode = S.dataset.mode = m; for (const b of S.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === m); 
      readBox.hidden = m !== 'read'; (view ? cmBox : area).hidden = m === 'read'; area.hidden ||= !!view; tools.hidden = m === 'read' || !view; if (m === 'read') { if (view) { CM.closeCompletion(view); CM.closeSearchPanel(view); } readBox.innerHTML = ''; draw(); if (typing) readBox.focus({ preventScroll: true }); }
      else { if (view) view.dispatch({ effects: comp.reconfigure(m === 'live' ? kit.live : []) }); if (keep) { pref.mode = m; Store.draft.set('editor', { ...pref }); } if (keep && !quiet) (view || area).focus(); }
      if (keep && !(S.contains(document.activeElement) && document.activeElement.checkVisibility())) S.focus({ preventScroll: true });      // фокус не теряем: иначе молчат Ctrl+E и Ctrl+S
      if (keep && (was === 'read') !== (m === 'read')) { toLine(n); if (m !== 'read') view?.requestMeasure(); }
    }
    const less = () => !roomy() && side.shut();      // на телефоне панель лежит поверх текста и закрывается первой
    function grow(on) { if (on === !el.matches('.slot')) return false; el.classList.toggle('slot', !on); (on ? document.body : $('#board')).append(el); S.setAttribute('aria-modal', on); const b = one('.ed-full'); b.setAttribute('aria-pressed', on); b.title = on ? 'Вернуть на место' : 'На весь экран'; b.setAttribute('aria-label', b.title); view?.requestMeasure(); if (!on) side.shut(false); else if (roomy() && pref.side !== false) side.show(pref.tab || 'net', false); return true; }
    if (!slot) one('.ed-full').remove();

    S.addEventListener('pointerdown', e => { if (e.target.closest('.ed-tools button,.ed-modes button')) e.preventDefault(); if (!e.target.closest('.ed-side,[data-ed=side]')) less(); });      // курсор остаётся в тексте: клавиатура не прячется
    S.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (d.mode) set(d.mode); else if (d.tool) { RUN[d.tool](view); if (d.tool !== 'find') view.focus(); } else if (d.ed === 'props') { props.hidden = !props.hidden; b.setAttribute('aria-expanded', !props.hidden); }
      else if (d.ed === 'full') grow(el.matches('.slot')); else if (d.ed === 'side') { if (!side.shut()) { if (!roomy()) document.activeElement?.blur(); side.show(pref.tab || 'net'); } }      // клавиатура телефона уходит: панели нужно место
      else if (b.closest('.ed-read') && d.act === 'tick') { e.stopPropagation(); if (view) flip(view, +d.line); else { const l = area.value.split('\n'); l[d.line] = D.flip(l[d.line]); area.value = l.join('\n'); area.dispatchEvent(new Event('input', { bubbles: true })); } draw(); readBox.querySelector(`[data-line="${d.line}"]`)?.focus({ preventScroll: true }); }
    });
    S.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) { if (e.key === 'Enter' && !e.isComposing && e.target.closest?.('.ed-name')) { e.preventDefault(); if (mode !== 'read') (view || area).focus(); } return; }
      if (e.code === 'KeyS') { e.preventDefault(); one('header .btn.p').click(); } else if (e.code === 'KeyE') { e.preventDefault(); set(MODES[(MODES.findIndex(m => m[0] === mode) + 1) % 3][0]); }
    });
    area.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { say(); retag(); }, 250); side.touch(); });
    one('.ed-name').addEventListener('input', () => side.touch());
    el.ed = { get view() { return view; }, get mode() { return mode; }, set,
      back: () => less() || (view && CM.searchPanelOpen(view.state) ? CM.closeSearchPanel(view) : false) || slot && grow(false),
      off: () => { for (const n of ['resize', 'scroll']) vv?.removeEventListener(n, stand); removeEventListener('resize', stand); clearTimeout(timer); side.off(); view?.destroy(); } };
    set('live', false); say();

    const [C, kept] = await Promise.all([ready(), Store.draft.get('editor')]); if (sheetEl !== el) return; Object.assign(pref, kept, pref); if (roomy() && pref.side !== false && !el.matches('.slot')) side.show(pref.tab || 'net', false); if (!C) { S.classList.add('plain'); return set('text', false); }
    kit ||= make(C); comp = new C.Compartment(); const had = document.activeElement === area, km = (key, run) => ({ key, run });
    view = new C.EditorView({ parent: cmBox, state: C.EditorState.create({ doc: area.value, selection: { anchor: o.fresh ? area.value.replace(/\r\n?/g, '\n').length : 0 }, extensions: [
      C.Prec.high(C.keymap.of([km('Enter', plain(at1(D.enter))), km('Backspace', plain(at1(D.back))), km('Mod-b', RUN.b), km('Mod-i', RUN.i), km('Mod-k', RUN.page), km('Tab', v => inCode(v) ? put(v, { from: v.state.selection.main.from, to: v.state.selection.main.to, insert: '  ', a: v.state.selection.main.from + 2, b: v.state.selection.main.from + 2 }) : RUN.in(v)), km('Shift-Tab', RUN.out)])),
      kit.model, C.autocompletion({ override: [hints(pages), hints(tags)], icons: false, closeOnBlur: true }), C.history(), C.drawSelection({ cursorBlinkRate: 1100 }), C.search({ top: true }), C.keymap.of([...C.completionKeymap, ...C.searchKeymap, ...C.historyKeymap, ...C.defaultKeymap]),
      C.EditorView.lineWrapping, C.EditorState.phrases.of(SAY), C.placeholder(area.placeholder || 'Пишите здесь'), C.EditorView.contentAttributes.of({ 'aria-label': 'Текст', spellcheck: 'true', autocapitalize: 'sentences', autocorrect: 'on', lang: 'ru' }), comp.of([]),
      C.EditorState.transactionFilter.of(t => t.docChanged && t.newDoc.length > MAX && t.newDoc.length > t.startState.doc.length ? (setTimeout(() => toast('Страница слишком длинная: не больше 200 000 знаков')), []) : t),
      C.EditorView.updateListener.of(u => { if (u.docChanged) { area.value = u.state.doc.toString(); area.dispatchEvent(new Event('input', { bubbles: true })); } if (u.docChanged || u.selectionSet) glow(); if (u.selectionSet && !u.docChanged) side.touch(); }),
      C.EditorView.domEventHandlers({ click(e, v) { if (!(e.ctrlKey || e.metaKey)) return false; const p = v.posAtCoords({ x: e.clientX, y: e.clientY }); if (p === null) return false; const l = v.state.doc.lineAt(p), x = D.spans(l.text).find(s => s.to && p - l.from >= s.a && p - l.from <= s.b); if (!x) return false; if (x.k === 'url') window.open(x.to, '_blank', 'noopener'); else { const g = Store.named(x.to); if (g) go(g.id); } return true; } })
    ] }) });
    const now = mode === 'read' ? 'read' : kept?.mode === 'text' ? 'text' : 'live'; set(now, false); glow(); if (now !== 'read' && (had || !quiet && !o.fresh)) view.focus();
  }
  return { form, mount };
})();
