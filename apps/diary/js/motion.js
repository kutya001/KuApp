'use strict';
/* Плавные переходы. draw() перерисовывает экран разом; здесь старая колонка уходит копией в сторону, а новая выезжает ей навстречу.
 * Вперёд (глубже, следующий раздел, более поздний день) — справа налево, «Назад» — наоборот. При «меньше движения» переходов нет. */
const Motion = (() => {
  const still = matchMedia('(prefers-reduced-motion:reduce)'), EASE = 'cubic-bezier(.2,.75,.25,1)', TABS_OF = { day: ['cal', 'time'], family: ['list', 'tree', 'ata'], notes: ['all', 'plain', 'tags'] }, WHEN = ['imp', 'lists', 'days', 'done'];
  let was = null, plan = null, ghosts = []; const M = { back: false, pull: 0, n: 0 };      // back — идём назад; pull — куда палец уже увёл колонку; n — сколько переходов было
  const now = () => {
    const p = Store.get(cur), task = sec === 'task' && q === null, w = task ? [Work.when, duo() || /imp|done/.test(Work.when) ? '' : Work.showCol().k].join() : '';
    return { ok: Store.state === 'ok' || Store.state === 'offline', board: boardOn() ? graphOn ? 'graph' : 'tree' : '', sec, tab: tab[sec] || '', find: q !== null, read: document.body.dataset.view === 'read', duo: duo(), main: sec === 'main' && q === null, cur, day: p?.day || '', own: p?.own || 0, when: Work.when, col: task && w ? Work.cols().indexOf(Work.showCol()?.k) : 0,
      list: [sec, tab[sec], q !== null, duo() ? '' : w].join(), page: [task ? 'task' + (duo() ? w : '') : cur, p?.section === 'work' && !p.own && !is('roomy') ? Work.part : ''].join(), part: Work.part };
  };
  /** 1 — вперёд, -1 — назад. */
  function side(a, b) {
    if (M.back) return -1; const s = x => SEC.findIndex(y => y[0] === (x === 'places' ? 'people' : x)) + (x === 'places' ? .5 : 0), d = (x, y) => y > x ? 1 : -1;
    if (!b.duo && a.read !== b.read && (b.read || a.sec === b.sec)) return b.read ? 1 : -1; if (a.sec !== b.sec) return d(s(a.sec), s(b.sec)); if (a.tab !== b.tab) return d(TABS_OF[b.sec]?.indexOf(a.tab), TABS_OF[b.sec]?.indexOf(b.tab));
    if (a.when !== b.when) return d(WHEN.indexOf(a.when), WHEN.indexOf(b.when)); if (a.col !== b.col) return d(a.col, b.col); if (a.cur !== b.cur) return a.day && b.day ? d(a.day, b.day) : a.own === b.cur ? -1 : 1; return a.part !== b.part && b.part === 'notes' ? -1 : 1;
  }
  /** Копия колонки ровно там, где она стоит: без номеров и действий, чтобы её нельзя было ни нажать, ни найти. */
  function ghost(e) {
    const r = e.getBoundingClientRect(); if (!r.width || e.getElementsByTagName('*').length > 4000) return null; const g = e.cloneNode(true), s = getComputedStyle(e);
    g.querySelectorAll('canvas').forEach((c, i) => { const o = e.querySelectorAll('canvas')[i]; if (o.width) c.getContext('2d').drawImage(o, 0, 0); });
    for (const x of [g, ...g.querySelectorAll('[id],[data-act],[data-go],[data-drop],[data-drag],[name]')]) for (const a of ['id', 'data-act', 'data-go', 'data-drop', 'data-drag', 'name']) x.removeAttribute(a);
    g.classList.add('ghost'); g.inert = true; g.setAttribute('aria-hidden', 'true'); Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', padding: s.padding });
    const flat = e.querySelectorAll('.flt,.brd'); return () => { document.body.append(g); g.scrollTop = e.top0; g.querySelectorAll('.flt,.brd').forEach((x, i) => { x.scrollLeft = flat[i]?.left0 || 0; }); ghosts.push(g); return g; };
  }
  /** До перерисовки: что сменится и как выглядело. */
  M.before = () => {
    const a = was, b = was = now(); plan = null; if (!a || !a.ok || !b.ok || still.matches || document.hidden || a.duo !== b.duo) return;
    const pairs = a.board || b.board ? a.board === b.board ? [] : [['', b.board ? '#board' : b.duo ? '#cols' : b.read ? '#read' : '#list']] : b.duo && a.main !== b.main ? [[a.main ? '#list' : '#cols', b.main ? '#list' : '#cols']] : b.duo ? [a.list !== b.list && ['#list', '#list'], a.page !== b.page && ['#read', '#read']].filter(Boolean) : (a.read ? a.page : a.list) !== (b.read ? b.page : b.list) || a.read !== b.read ? [[a.read ? '#read' : '#list', b.read ? '#read' : '#list']] : [];
    if (!pairs.length) return; for (const g of ghosts) g.remove(); ghosts = []; const B = document.body.dataset, v = B.view; B.view = a.read ? 'read' : 'list';      // вид уже сменили, а копию снимаем с прежнего
    plan = { dir: side(a, b), pairs: pairs.map(([o, n]) => { const e = o && $(o); if (e) { e.top0 = e.scrollTop; e.querySelectorAll('.flt,.brd').forEach(x => { x.left0 = x.scrollLeft; }); } return [e && ghost(e), $(n)]; }), title: $('#title').textContent }; B.view = v;
  };
  /** После перерисовки: разъезжаемся. */
  M.after = () => {
    const p = plan; plan = null; if (!p) return; M.n++; const d = p.dir, far = M.pull ? 70 : 30;
    for (const [make, to] of p.pairs) {
      const g = make && make(); if (g) g.animate([{ transform: `translateX(${M.pull}px)`, opacity: 1 }, { transform: `translateX(${M.pull - d * far}px)`, opacity: 0 }], { duration: 170, easing: 'ease-out', fill: 'forwards' }).onfinish = () => { g.remove(); ghosts = ghosts.filter(x => x !== g); };
      to.animate(to.id === 'board' ? [{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }] : [{ transform: `translateX(${d * far}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: EASE });
    }
    const t = $('#title'); if (t.textContent !== p.title) t.animate([{ transform: `translateX(${d * 14}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: EASE });
  };
  /** Появление и смена одной части экрана (панель на графе). */
  M.show = (e, x, y, ms = 240) => still.matches || e.animate([{ transform: `translate(${x}px,${y}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: ms, easing: EASE });
  /** Панель слева свернули или раскрыли: она меняет ширину, экран рядом подъезжает. */
  M.rail = (r, a) => { const b = r.offsetWidth; if (still.matches || a === b) return; r.animate([{ width: a + 'px' }, { width: b + 'px' }], { duration: 240, easing: EASE }); for (const e of [$('#cols'), $('#board')]) e.animate([{ transform: `translateX(${a - b}px)` }, { transform: 'none' }], { duration: 240, easing: EASE }); };
  M.still = () => still.matches; return M;
})();
