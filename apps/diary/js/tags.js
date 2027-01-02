'use strict';
/* Теги: #работа/сайт прямо в тексте и строка tags: в свойствах файла. Отдельно они нигде не хранятся: всё читается из текста страниц,
 * поэтому отмена, черновики, версии и работа без сети у них такие же, как у любой правки. Личные страницы своих тегов не выдают, пока их показ выключен.
 * Поле «Теги» пишет в одно место: в tags: из свойств, если такая строка есть, иначе — в строку тегов в самом начале текста. Теги внутри фраз оно не трогает. */
globalThis.Tags = (() => {
  const ONE = '#[\\p{L}\\p{N}_-]+(?:\\/[\\p{L}\\p{N}_-]+)*', LINE = new RegExp(`^\\s*${ONE}(?:\\s+${ONE})*\\s*$`, 'u'), ROW = /^(?:tags?|теги?)$/i;
  const key = t => DiaryText.norm(t);
  /** Набранное → тег: пробелы становятся дефисами, лишние знаки уходят; из одних цифр тега не бывает. */
  const clean = s => { const t = String(s ?? '').trim().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_/-]/gu, '').replace(/\/{2,}/g, '/').slice(0, 80).replace(/^[/-]+|[/-]+$/g, ''); return /[\p{L}_]/u.test(t) ? t : ''; };
  const uniq = l => { const seen = new Set(); return l.filter(t => t && !seen.has(key(t)) && seen.add(key(t))); };
  /** Теги одной строки свойств: списком или через запятую и пробел. */
  const row = r => uniq(r.v.flatMap(v => v.split(/[\s,]+/)).map(clean));
  const inYaml = R => R.yaml ? R.yaml.rows.filter(r => ROW.test(r.key)) : [];
  const inText = R => { const out = []; DiaryMd.each(R, s => { if (s.includes('#')) for (const x of DiaryMd.spans(s)) if (x.k === 'tag') out.push(x.to); }); return out; };
  /** Все теги текста, без повторов: сначала из свойств, потом по порядку. */
  function of(text) { text = String(text ?? ''); if (!text.includes('#') && !text.startsWith('---')) return []; const R = DiaryMd.parse(text); return uniq([...inYaml(R).flatMap(row), ...inText(R)]); }
  /** Где теги стоят сейчас: own — те, что ведёт поле, fixed — внутри фраз. */
  function split(text) {
    text = String(text ?? ''); const L = text.split('\n'), R = DiaryMd.parse(text), y = inYaml(R), from = R.yaml ? R.yaml.e + 1 : 0; let n = from; while (n < L.length && !L[n].trim()) n++; const line = n < L.length && LINE.test(L[n]) && of(L[n]).length ? n : -1;
    const rest = L.filter((l, i) => i >= from && i !== line), own = uniq([...y.flatMap(row), ...(line < 0 ? [] : of(L[line]))]), fixed = of(rest.join('\n')).filter(t => !own.some(o => key(o) === key(t))); return { L, R, y, from, line, own, fixed };
  }
  /** Текст с такими тегами. Ничего не поменялось — текст возвращается как был. */
  function put(text, tags) {
    text = String(text ?? ''); const s = split(text), want = uniq((tags || []).map(t => clean(String(t).replace(/^#+/, '')))).filter(t => !s.fixed.some(f => key(f) === key(t))); if (want.join() === s.own.join()) return text;
    let head = s.L.slice(0, s.from), body = s.L.slice(s.from); if (s.line >= 0) { body.splice(s.line - s.from, 1); while (body.length && !body[0].trim()) body.shift(); }
    if (s.y.length) { const a = s.y[0], cut = new Set(s.y.flatMap(r => Array.from({ length: r.b - r.a + 1 }, (x, i) => r.a + i))); head = head.flatMap((l, i) => i === a.a ? [`${a.key}: [${want.join(', ')}]`] : cut.has(i) ? [] : [l]); return [...head, ...(s.line >= 0 && body.length ? [''] : []), ...body].join('\n'); }
    if (want.length) { while (body.length && !body[0].trim()) body.shift(); body = [want.map(t => '#' + t).join(' '), '', ...(body.length ? body : [''])]; if (head.length) head.push(''); } else if (head.length && body.length) head.push('');
    return [...head, ...body].join('\n');
  }

  /* ── По всему дневнику ── */
  const kept = new WeakMap(); let memo = null, now = '', from = 0;      // now — открытый тег; from — страница, на которой его нажали
  const page = p => { const k = kept.get(p); if (k) return k; const l = of(p.body); kept.set(p, l); return l; };
  const fresh = () => { if (memo?.ver === Store.ver) return memo; const by = new Map(); for (const p of Store.all()) for (const t of page(p)) { const k = key(t), e = by.get(k); if (e) e.n++; else by.set(k, { tag: t, n: 1 }); } return memo = { ver: Store.ver, all: [...by.values()].sort((a, b) => a.tag.localeCompare(b.tag, 'ru')) }; };
  /** Все теги с числом страниц: [{ tag, n }]. */
  const all = () => fresh().all;
  const under = (t, k) => { t = key(t); return t === k || t.startsWith(k + '/'); };
  /** Страницы с тегом и его подтегами, свежие сверху. */
  const pages = tag => { const k = key(tag); return Store.all().filter(p => page(p).some(t => under(t, k))).sort((a, b) => (a.at || '') < (b.at || '') ? 1 : -1); };
  /** Дерево: { tag, name, n — страниц вместе с подтегами, kids }. */
  function tree() {
    if (fresh().tree) return memo.tree; const root = { kids: new Map() };
    for (const p of Store.all()) { const seen = new Set(); for (const t of page(p)) { let at = root, path = ''; for (const w of t.split('/')) { path += (path && '/') + w; const k = key(w); if (!at.kids.has(k)) at.kids.set(k, { tag: path, name: w, n: 0, kids: new Map() }); at = at.kids.get(k); if (!seen.has(at)) { seen.add(at); at.n++; } } } }
    const list = m => [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')).map(x => ({ ...x, kids: list(x.kids) })); return memo.tree = list(root.kids);
  }
  const num = n => `${n} ${plural(n, 'страница', 'страницы', 'страниц')}`;
  const branch = (l, d = 0) => l.map(x => `<button type="button" class="trow" style="--deep:${Math.min(d, 6)}" data-act="tagGo" data-tag="${esc(x.tag)}" aria-label="Тег ${esc(x.tag)}, ${num(x.n)}">${ic('hash')}<b>${esc(x.name)}</b><span class="cnt">${x.n}</span></button>${branch(x.kids, d + 1)}`).join('');
  /** Строка страницы любого вида. */
  const brief = p => `<button type="button" class="lnb" data-go="${p.id}" ${chosen(p) ? 'aria-current="true"' : ''}><i class="mark s-${p.section}"></i><span class="txt"><b>${esc(p.day ? titleOf(p) : nameOf(p))}</b><small>${esc([p.day ? long(p.day) : p.section === 'work' ? Work.isNote(p) ? Store.get(p.own)?.title : 'Работа' : p.own ? nameOf(Store.get(p.own)) : p.section === 'notes' ? 'Заметка' : secName(p.section), p.day ? '' : p.note].filter(Boolean).join(', '))}</small></span></button>`;
  /** «Заметки → Теги»: дерево, а у открытого тега — его страницы. */
  function view() {
    const T = tree(); if (!T.length) return '<p class="none">Тегов пока нет. Напишите в любой записи, например, #работа/сайт или добавьте тег в поле над текстом заметки: записи соберутся здесь сами.</p>';
    if (!now) return `<div class="isle lns">${branch(T)}</div>`;
    let kids = T, node = null; for (const w of now.split('/')) { node = kids.find(x => key(x.name) === key(w)); kids = node?.kids || []; if (!node) break; }
    const l = pages(now), path = now.split('/'); return `<div class="tagh"><button type="button" class="btn q" data-act="tagGo" data-tag="">${ic('back')}Все теги</button><h2>${path.map((w, i) => i < path.length - 1 ? `<button type="button" data-act="tagGo" data-tag="${esc(path.slice(0, i + 1).join('/'))}">${esc(w)}</button><i>/</i>` : `<span>${esc(w)}</span>`).join('')}</h2><small>${num(l.length)}</small></div>
      ${kids.length ? `<div class="chips">${kids.map(x => `<button type="button" data-act="tagGo" data-tag="${esc(x.tag)}">${esc(x.name)} <span class="n">${x.n}</span></button>`).join('')}</div>` : ''}
      ${l.length ? `<div class="isle lns">${l.slice(0, 300).map(brief).join('')}</div>` : '<p class="none">С этим тегом больше ничего нет.</p>'}<button type="button" class="add" data-act="edit" data-sec-new="notes" data-tag="${esc(now)}">${ic('plus')}Заметка с этим тегом</button>`;
  }
  /** Частые теги одной строкой — для «Заметок → Все». */
  const top = () => { const l = tree(); return l.length ? `<div class="h2r"><h2>Теги</h2><button type="button" class="btn q" data-act="tagGo" data-tag="">Все теги</button></div><div class="chips">${[...l].sort((a, b) => b.n - a.n).slice(0, 8).map(x => `<button type="button" data-act="tagGo" data-tag="${esc(x.tag)}">#${esc(x.name)} <span class="n">${x.n}</span></button>`).join('')}</div>` : ''; };
  const open = (tag, was = 0) => { now = tag || ''; from = was; };
  /** «Назад»: к странице, на которой нажали тег, иначе к дереву. */
  function back() { if (sec !== 'notes' || tab.notes !== 'tags' || !now || q !== null) return false; const id = from; open(''); if (id && Store.get(id)) go(id); else view1(); return true; }
  const view1 = () => showAt('list');

  /* ── Поле ── */
  /** Поле выбора тегов с подсказками. value — теги, fixed — те, что стоят внутри текста (убрать их можно только там), onchange(теги). Ответ: { value, set(value, fixed), focus() }. */
  function field(el, { value = [], fixed = [], onchange, label = 'Теги' } = {}) {
    let list = uniq(value.map(clean)), fix = fixed, shown = ''; el.classList.add('tagf');
    el.innerHTML = `<div class="tagf-l"><span class="tagf-c"></span><input type="text" placeholder="Добавить тег" aria-label="${esc(label)}: добавить" enterkeyhint="done" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="80"></div><div class="tagf-h" role="group" aria-label="Подсказки" hidden></div>`;
    const inp = el.querySelector('input'), box = el.querySelector('.tagf-c'), tips = el.querySelector('.tagf-h'), have = t => [...list, ...fix].some(x => key(x) === key(t));
    const chips = () => { box.innerHTML = fix.map(t => `<span class="tagc fix" title="Стоит в тексте">#${esc(t)}</span>`).join('') + list.map(t => `<button type="button" class="tagc" data-off="${esc(t)}" aria-label="Убрать тег ${esc(t)}">#${esc(t)}${ic('close')}</button>`).join(''); };
    function hint(on = document.activeElement === inp) {
      const s = key(clean(inp.value)), l = on ? all().filter(x => !have(x.tag) && (!s || key(x.tag).startsWith(s) || key(x.tag).includes('/' + s) || s.length > 2 && key(x.tag).includes(s))).sort((a, b) => s && key(b.tag).startsWith(s) - key(a.tag).startsWith(s) || b.n - a.n).slice(0, 12) : [], add = on && s && !have(s) && !all().some(x => key(x.tag) === s) ? clean(inp.value) : '';
      const h = (add ? `<button type="button" data-add="${esc(add)}">${ic('plus')}#${esc(add)}</button>` : '') + l.map(x => `<button type="button" data-add="${esc(x.tag)}">#${esc(x.tag)} <span class="n">${x.n}</span></button>`).join(''); if (h !== shown) tips.innerHTML = shown = h; tips.hidden = !h;
    }
    const say = () => { chips(); hint(); onchange?.([...list]); }, add = s => { const t = clean(s); inp.value = ''; if (!t || have(t)) return hint(); list.push(all().find(x => key(x.tag) === key(t))?.tag || t); say(); el.querySelector('.tagf-l').scrollLeft = 1e6; };
    inp.addEventListener('input', e => { e.stopPropagation(); const w = inp.value.replace(/^#+/, ''); if (/[\s,;]$/.test(w)) add(w); else if (/[\s,;]/.test(w)) { for (const x of w.split(/[\s,;]+/)) add(x); } else hint(); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); add(inp.value); } else if (e.key === 'Backspace' && !inp.value && list.length) { e.preventDefault(); list.pop(); say(); } else if (e.key === 'Escape' && !tips.hidden) { e.preventDefault(); e.stopPropagation(); inp.value = ''; tips.hidden = true; } });
    inp.addEventListener('focus', () => hint(true)); inp.addEventListener('blur', () => { if (inp.value.trim()) add(inp.value); tips.hidden = true; });
    el.addEventListener('pointerdown', e => { if (e.target.closest('[data-add]')) e.preventDefault(); });      // подсказка не отбирает фокус: клавиатура телефона остаётся
    el.addEventListener('click', e => { const b = e.target.closest('[data-add],[data-off]'); if (!b) { if (e.target.closest('.tagf-l') && e.target !== inp) inp.focus(); return; } e.stopPropagation(); if (b.dataset.add) { add(b.dataset.add); inp.focus(); } else { list = list.filter(t => key(t) !== key(b.dataset.off)); say(); } });
    chips(); return { get value() { return [...list]; }, set(v, f = fix) { v = uniq(v.map(clean)); if (v.join() === list.join() && f.join() === fix.join()) return; list = v; fix = f; chips(); if (!tips.hidden) hint(); }, focus: () => inp.focus() };
  }
  return { LINE, clean, row, of, split, put, all, pages, tree, view, top, brief, open, back, field, get now() { return now; } };
})();
