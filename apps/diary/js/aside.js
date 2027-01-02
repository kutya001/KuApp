'use strict';
/* Панель рядом с редактором: «Граф» — связи этой страницы, «Содержание» — дерево заголовков, «Сведения» — счёт слов, дел и ссылок.
 * На просторном экране стоит справа, на телефоне выезжает снизу. Всё считается из набранного текста, ещё до сохранения; физика и рисунок — из graph.js. */
const Aside = (() => {
  const TABS = [['net', 'graph', 'Граф'], ['toc', 'toc', 'Содержание'], ['info', 'info', 'Сведения']], MAX = 60;      // больше точек на маленьком поле не разобрать
  /** Страницы, которые ссылаются сюда. Имя новой страницы ещё никому не принадлежит: ищем ссылки на него самого. */
  const backOf = (id, names) => { const own = new Set(names.map(DiaryText.norm).filter(Boolean)); return Store.all().filter(x => x.id !== id && x.body.includes('[[') && DiaryText.links(x.body).some(n => own.has(DiaryText.norm(n)) && (Store.named(n)?.id ?? -1) === id)); };
  /** Соседи страницы по набранному тексту: out — на кого ссылается, back — кто ссылается на неё, tied — записанные связи, lost — имена без страницы. */
  function around(id, page, title, text) {
    const names = DiaryText.links(text), out = [], lost = []; for (const n of names) { const p = Store.named(n); if (!p) lost.push(n); else if (p.id !== id && !out.includes(p)) out.push(p); }
    const tied = Store.links().filter(l => l.a === id || l.b === id).map(l => [Store.get(l.a === id ? l.b : l.a), l]).filter(x => x[0]), up = page?.own && Store.get(page.own); if (up) tied.push([up, { kind: 'chapter', word: 'глава' }]); for (const c of id > 0 ? Store.all().filter(x => x.own === id) : []) tied.push([c, { kind: 'chapter', word: 'глава' }]);
    return { out, lost, tied, back: backOf(id, page ? [title, page.title, ...(page.names || [])] : [title]) };
  }
  /** S — окно редактора; o: page, section, text(), line() — строка курсора, to(n) — перейти, title(), pref — запомненное, keep(). */
  function mount(S, o) {
    const box = document.createElement('aside'), id = o.page?.id ?? -1, one = s => box.querySelector(s); box.className = 'ed-side'; box.hidden = true; box.setAttribute('aria-label', 'О заметке');
    box.innerHTML = `<header><div class="seg" role="tablist" aria-label="О заметке">${TABS.map(t => `<button type="button" role="tab" data-side="${t[0]}" title="${t[2]}">${t[2]}</button>`).join('')}</div><button type="button" class="ib" data-side="shut" aria-label="Закрыть панель">${ic('close')}</button></header><div class="ed-sb" tabindex="-1"></div>`; S.querySelector('.in-sheet').append(box);
    const body = one('.ed-sb'); let tab = 'toc', G = null, sig = '', cam = { x: 0, y: 0, k: 1 }, aim = { x: 0, y: 0, k: 1 }, C = null, raf = 0, heat = 0, last = 0, warm = 0, picked = 0, timer = 0, off = false, theme = '', N = null;

    /* ── Граф ── */
    const room = { l: 40, r: 40, t: 18, b: 26 }, cv = () => one('canvas');
    function frame(t) {
      raf = 0; const c = cv(); if (off || !c || !G || !c.clientWidth) return; const dt = Math.min(50, t - (last || t - 16)), now = document.documentElement.dataset.theme; last = t; let go = false; if (theme !== now) { theme = now; C = Graph.css(); }
      if (heat > .006 || warm) { for (let i = 0; i < Math.max(1, Math.round(dt / 16)); i++) { heat += (warm - heat) * .035; Graph.tick(G.N, G.E, heat); } if (!warm) Graph.fit(aim, Graph.bounds(G.N), c.clientWidth, c.clientHeight, room, 1.25); go = true; }
      if (Math.abs(aim.x - cam.x) + Math.abs(aim.y - cam.y) > .3 || Math.abs(aim.k / cam.k - 1) > .002) { const e = Motion.still() ? 1 : 1 - Math.exp(-dt / 90); for (const k of ['x', 'y', 'k']) cam[k] += (aim[k] - cam[k]) * e; go = true; }
      if (Graph.paint(c, cam, G, C, { mini: true, pick: picked || id, lead: id, ease: Motion.still() ? 1 : .25 })) go = true; if (go) raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf && !off) { last = 0; raf = requestAnimationFrame(frame); } };
    function net() {
      const title = o.title() || 'Эта заметка', text = o.text(), me = (id > 0 && Store.get(id)) || o.page, p = { section: o.section, day: null, names: [], own: null, ...me, id, title, self: !!me?.self, body: text }, R = N = around(id, me, title, text);
      const by = new Map([[id, { p, id, deg: 0 }]]), E = []; let more = 0;
      const add = (q, l) => { let n = by.get(q.id); if (!n) { if (by.size > MAX) { more++; return; } by.set(q.id, n = { p: q, id: q.id, deg: 0 }); } const e = E.find(x => x.b === n); if (e) { e.l ||= l; return; } const c = by.get(id); E.push({ a: c, b: n, l }); c.deg++; n.deg++; };
      for (const [q, l] of R.tied) add(q, l); for (const q of R.out) add(q, null); for (const q of R.back) add(q, null);
      if (by.size > 2) for (const e of Home.edges()) { const a = by.get(e.a.id), b = by.get(e.b.id); if (a && b && a.id !== id && b.id !== id) { E.push({ a, b, l: e.l }); a.deg++; b.deg++; } }      // и связи соседей между собой
      if (!cv()) { body.innerHTML = '<div class="ed-net"><canvas role="img"></canvas></div><div class="ed-nl"></div>'; sig = ''; hands(); }
      const s = [...by.keys()].join() + '|' + E.map(e => `${e.a.id}-${e.b.id}${e.l ? 'l' : ''}`).join(), had = G; cv().setAttribute('aria-label', `Связи этой заметки: страниц ${by.size - 1}`);
      if (s !== sig || !G) {
        sig = s; const was = had && new Map(had.N.map(n => [n.id, n])); G = { N: [...by.values()], E, S: null }; Graph.seat(G.N, was, E); const c = by.get(id); c.r = 13; c.x = c.y = 0; c.held = true; if (picked && !by.has(picked)) picked = 0;
        if (!was) { Graph.settle(G.N, E, 220); const k = cv(); Graph.fit(aim, Graph.bounds(G.N), k.clientWidth, k.clientHeight, room, 1.25); Object.assign(cam, aim); } else if (Motion.still()) { Graph.settle(G.N, E, 160); Graph.fit(aim, Graph.bounds(G.N), cv().clientWidth, cv().clientHeight, room, 1.25); } else heat = Math.max(heat, .5);
      } else { const c = G.N.find(n => n.id === id); c.p = p; }
      if (G.N.length === 1) { aim = { x: cv().clientWidth / 2, y: cv().clientHeight / 2 - 6, k: 1 }; Object.assign(cam, aim); }
      C ||= Graph.css(); theme = document.documentElement.dataset.theme; lists(more); wake();
    }
    function hands() {
      const c = cv(), spot = q => ({ x: (q.x - cam.x) / cam.k, y: (q.y - cam.y) / cam.k }), hit = q => { const w = spot(q); let best = null, d = 1e9; for (const n of G?.N || []) { const r = Math.hypot(n.x - w.x, n.y - w.y) - n.r; if (r < 16 / cam.k && r < d) { d = r; best = n; } } return best; };
      pane(c, cam, { aim, move: wake, tap: q => { const n = hit(q); picked = n && n.id !== id && n.id !== picked ? n.id : 0; lists(); wake(); }, grab: q => { const n = hit(q); return n?.id === id ? null : n; }, drag: (n, q) => { const w = spot(q); n.held = true; n.x = w.x; n.y = w.y; warm = .3; heat = Math.max(heat, .12); wake(); }, drop: n => { n.held = false; warm = 0; wake(); }, hover: q => { c.style.cursor = q && hit(q) ? 'pointer' : ''; } });
    }
    /** Под графом: выбранная страница или списки «куда» и «откуда» — то же, что на рисунке, но буквами. */
    function lists(more) {
      const e = one('.ed-nl'), p = picked && Store.get(picked), chip = l => l.map(x => `<button type="button" data-near="${x.id}"><i class="mark s-${x.section}"></i>${esc(x.day ? short(x.day) : nameOf(x))}</button>`).join(''), part = (h, l) => l.length ? `<h3>${h}<span class="cnt">${l.length}</span></h3><div class="chips">${chip(l.slice(0, 40))}</div>` : ''; if (!e) return;
      const html = p ? `<div class="ed-card"><div class="txt"><small>${esc(p.day ? 'День, ' + long(p.day) : secName(p.section))}</small><b>${esc(p.day ? titleOf(p) : nameOf(p))}</b><p>${esc(lead(p).slice(0, 180)) || 'Текста пока нет'}</p></div><button type="button" class="ib" data-near="0" aria-label="Убрать">${ic('close')}</button><button type="button" class="btn p" data-open="${p.id}">Открыть</button></div>`
        : (part('Ссылается на', N.out) + part('Ссылаются сюда', N.back) + part('Записанные связи', [...new Map(N.tied.map(x => [x[0].id, x[0]])).values()]) || '<p class="soft">Связей пока нет. Напишите имя страницы в двойных скобках, например [[Мама]]: точка появится сразу.</p>') + (N.lost.length ? `<h3>Ещё без страницы<span class="cnt">${N.lost.length}</span></h3><p class="soft">${esc(N.lost.slice(0, 20).join(', '))}</p>` : '') + (more ? `<p class="soft">На рисунке первые ${MAX} страниц.</p>` : '');
      if (e.html !== html) e.innerHTML = e.html = html;
    }

    /* ── Содержание и сведения ── */
    function toc() {
      const l = DiaryEdit.outline(o.text()), at = o.line(), low = Math.min(...l.map(h => h.l)), cur = l.filter(h => h.n <= at).at(-1); const html = l.map(h => `<button type="button" class="toc" data-line="${h.n}" style="--deep:${h.l - low}" ${h === cur ? 'aria-current="true"' : ''}>${esc(h.t) || '…'}</button>`).join('') || '<p class="soft">Заголовков пока нет. Строка, начатая с «## », станет заголовком: по ним удобно ходить по длинному тексту.</p>';
      if (body.html !== html) { const y = body.scrollTop; body.innerHTML = body.html = html; body.scrollTop = y; }
    }
    function info() {
      const t = o.text(), c = DiaryEdit.count(t), f = DiaryMd.facts(t), tags = Tags.of(t), R = around(id, (id > 0 && Store.get(id)) || o.page, o.title(), t), min = Math.round(c.words / 180), p = o.page, n = x => x.toLocaleString('ru');
      const rows = [['Слов', n(c.words)], ['Знаков', n(c.signs)], ['Без пробелов', n([...t.replace(/\s/g, '')].length)], ['Читать', c.words ? min < 1 ? 'меньше минуты' : `${min} ${plural(min, 'минуту', 'минуты', 'минут')}` : ''], ['Заголовков', f.heads || ''], ['Дела', f.all ? `${f.done} из ${f.all}` : ''], ['Ссылок на страницы', R.out.length + R.lost.length || ''], ['Ссылаются сюда', R.back.length || ''], ['Ссылок в интернет', f.urls || ''], ['Картинок по ссылке', f.pics || ''], ['Блоков кода', f.code || ''], ['День', p?.day ? long(p.day) : ''], ['Изменена', p?.at ? when(p.at) : 'ещё не сохранена']];
      const html = `${f.all ? `<div class="ed-prog" role="img" aria-label="Сделано ${f.done} из ${f.all}"><i style="width:${100 * f.done / f.all}%"></i></div>` : ''}<dl>${rows.filter(r => r[1] !== '').map(r => `<div><dt>${r[0]}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>${tags.length ? `<h3>Теги</h3><p class="ed-tg">${tags.map(x => `<span class="tag">#${esc(x)}</span>`).join(' ')}</p>` : ''}`;
      if (body.html !== html) { const y = body.scrollTop; body.innerHTML = body.html = html; body.scrollTop = y; }
    }
    const draw = () => { if (box.hidden || off) return; if (tab === 'net') { body.html = null; net(); } else ({ toc, info })[tab](); };
    function open(t, keep = true) {
      tab = TABS.some(x => x[0] === t) ? t : 'toc'; const fresh = box.hidden || box.dataset.tab !== tab; box.hidden = false; box.dataset.tab = tab; for (const b of box.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', b.dataset.side === tab); if (fresh) { body.innerHTML = ''; body.html = null; body.scrollTop = 0; G = null; picked = 0; } draw(); o.shown(true); if (keep) { o.pref.tab = tab; if (o.wide()) o.pref.side = true; o.keep(); }
    }
    function shut(keep = true) { if (box.hidden) return false; box.hidden = true; G = null; o.shown(false); if (keep && o.wide()) { o.pref.side = false; o.keep(); } return true; }
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.side) { e.stopPropagation(); d.side === 'shut' ? shut() : open(d.side); } else if (d.near !== undefined) { e.stopPropagation(); picked = +d.near; lists(); wake(); body.scrollTop = 0; }
      else if (d.open) { e.stopPropagation(); go(+d.open); } else if (d.line) { e.stopPropagation(); if (!o.wide()) shut(); o.to(+d.line); }
    });
    return { get open() { return !box.hidden; }, show: open, shut, fit: () => { if (!box.hidden && tab === 'net' && G) { const c = cv(); Graph.fit(aim, Graph.bounds(G.N), c.clientWidth, c.clientHeight, room, 1.25); wake(); } },
      /** Текст или курсор изменились: пересчитываем, когда рука остановилась. */
      touch: () => { clearTimeout(timer); if (!box.hidden) timer = setTimeout(draw, 300); }, off: () => { off = true; clearTimeout(timer); cancelAnimationFrame(raf); } };
  }
  return { mount, around };
})();
