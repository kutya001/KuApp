'use strict';
/* Поле во весь экран: древо семьи или граф всего дневника. */
let graphOn = false, boardKey = '', pick = 0, root = 0, hide = new Set(['day']), G = null, find = '', raf = 0; const cam = { x: 0, y: 0, k: 1 };
const boardOn = () => graphOn || sec === 'family' && tab.family === 'tree' && document.body.dataset.view === 'list' && q === null;
const card = () => { const p = Store.get(pick); if (!p) return ''; const me = self(), k = me && isWho(p) && p !== me ? kinOf(me.id).get(p.id) : '', c = graphOn ? Graph.near(G.E, p.id).size - 1 : 0;
  return `<div class="pick isle">${ava(p)}<div class="txt"><b>${esc(p.day ? long(p.day) : nameOf(p))}</b><small>${esc([p.day ? titleOf(p) : cap(k) || p.note, c && `связей: ${c}`].filter(Boolean).join(', '))}</small></div><button type="button" class="ib" data-act="unpick" aria-label="Закрыть">${ic('close')}</button><div class="acts"><button type="button" class="btn p" data-go="${p.id}">Открыть</button>${!graphOn && p.id !== root ? `<button type="button" class="btn" data-act="root" data-page="${p.id}">${ic('aim')}В центр</button>` : ''}${isWho(p) ? `<button type="button" class="btn" data-act="link" data-page="${p.id}">${ic('link')}Связь</button>` : ''}</div></div>`; };
const tools = `<div class="zoom isle"><button type="button" class="ib" data-act="zoom" data-n="1.4" aria-label="Приблизить">${ic('plus')}</button><button type="button" class="ib" data-act="zoom" data-n=".71" aria-label="Отдалить">${ic('minus')}</button><button type="button" class="ib" data-act="fit" aria-label="Показать всё">${ic('aim')}</button></div>`;
const LEG = [['family', 'Семья'], ['people', 'Люди'], ['places', 'Места'], ['me', 'Я'], ['notes', 'Заметки'], ['work', 'Работа'], ['day', 'Дни']];
let ctl = null;
function drawBoard() {
  const b = $('#board'), key = [graphOn, root, Store.ver, [...hide], document.documentElement.dataset.theme].join(); if (!graphOn && !root) root = self()?.id || Store.of('family')[0]?.id;
  if (key !== boardKey || !b.firstChild) {
    boardKey = key; if (graphOn) openGraph(b); else openTree(b);
  }
  mark();
}
function mark() { $('#card').innerHTML = card(); if (graphOn) repaint(); else $('#board').querySelectorAll('.kin').forEach(e => e.classList.toggle('on', +e.dataset.pick === pick)); }
function openTree(b) {
  const F = fam(), me = self(); if (!me || !F.has(me.id)) { b.innerHTML = `<div class="bar">${seg()}</div><div class="field"></div><div id="card"></div>`; b.querySelector('.field').innerHTML = '<p class="none">Древо появится, когда у вас будут связи: добавьте папу, маму, супругу или детей.</p>'; return; }
  if (!F.by.has(root)) root = me.id; const t = Tree.html(F, root, kinOf(me.id));
  b.innerHTML = `<div class="bar">${seg()}${root !== me.id ? `<button type="button" class="btn back" data-act="root" data-page="${me.id}">${ic('back')}Ко мне</button>` : ''}</div><div class="field" tabindex="0" aria-label="Древо семьи"><div class="stage">${t.html}</div></div>${tools}<div id="card"></div>`;
  const f = b.querySelector('.field'), s = b.querySelector('.stage'), move = () => { s.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`; };
  const all = () => { Graph.fit(cam, t.box, f.clientWidth, f.clientHeight, pads(), 1.15); move(); }; fitAll = all; ctl = pane(f, cam, { move, min: .2, max: 2 });
  all(); if (cam.k < .72) { cam.k = f.clientWidth < 700 ? .82 : .85; cam.x = f.clientWidth / 2 - t.focus.x * cam.k; cam.y = f.clientHeight * (low() ? .48 : .56) - t.focus.y * cam.k; move(); }
}
let fitAll = () => {}; const low = () => is('strip'), pads = () => low() ? { l: Math.min(442, innerWidth * .6) + 10, r: 14, t: 56, b: 84 } : wide.matches ? { l: 30, r: 30, t: 70, b: 40 } : { l: 14, r: 14, t: 66, b: 160 };
function openGraph(b) {
  const was = G && new Map(G.N.map(n => [n.id, n])), first = !was || !b.querySelector('canvas'); G = Graph.data(Store.all().filter(p => !Work.isNote(p)), Store.links(), hide);      // записей по работе много: на графе только сами работы
  Graph.seat(G.N, was); Graph.settle(G.N, G.E, was ? 120 : 320);
  const f = Graph.bounds(G.N), tall = f.Y - f.y > f.X - f.x, w = b.clientWidth * (low() ? .4 : 1), h = b.clientHeight - (low() ? 140 : 216); if (first && tall !== h > w) for (const n of G.N) [n.x, n.y] = [n.y, n.x]; find = '';   // граф вытянут туда же, куда экран
  b.innerHTML = `<div class="bar"><input class="inp" id="g-q" type="search" placeholder="Найти на графе" aria-label="Найти на графе"><div class="leg">${LEG.map(([s, n]) => `<button type="button" data-act="leg" data-s="${s}" aria-pressed="${!hide.has(s)}"><i class="${s}"></i>${n}</button>`).join('')}</div></div><div class="field"><canvas id="net-c" role="img" aria-label="Граф связей: страниц ${G.N.length}, связей ${G.E.length}"></canvas></div>${tools}<div id="card"></div>`;
  const cv = b.querySelector('canvas'), at = p => ({ x: (p.x - cam.x) / cam.k, y: (p.y - cam.y) / cam.k }), hit = p => { const w = at(p); let best = null, d = 1e9; for (const n of G.N) { const r = Math.hypot(n.x - w.x, n.y - w.y) - n.r; if (r < 12 / cam.k && r < d) { d = r; best = n; } } return best; };
  colors = Graph.css(); fitAll = () => { Graph.fit(cam, Graph.bounds(G.N), cv.clientWidth, cv.clientHeight, wide.matches || low() ? pads()   : { l: 14, r: 14, t: 116, b: 160 }); repaint(); };
  ctl = pane(cv, cam, { move: repaint, tap: p => { pick = hit(p)?.id || 0; mark(); }, grab: hit, drag: (n, p) => { const w = at(p); n.held = true; n.x = w.x; n.y = w.y; heat = .5; run(); }, drop: n => { n.held = false; } });
  b.querySelector('#g-q').oninput = e => { find = e.target.value; repaint(); }; if (pick && !G.N.some(n => n.id === pick)) pick = 0; if (first) { if (pick) { const s = Graph.near(G.E, pick); Graph.fit(cam, Graph.bounds(G.N.filter(n => s.has(n.id))), cv.clientWidth, cv.clientHeight, low() ? { l: 20, r: innerWidth * .5, t: 116, b: 84 } : wide.matches ? { l: 40, r: 40, t: 80, b: 170 } : { l: 40, r: 60, t: 130, b: 250 }, 1.3); } else fitAll(); }
}
let colors = null, heat = 0;
const repaint = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const cv = $('#net-c'); if (!cv || !G) return; const hot = pick ? Graph.near(G.E, pick) : find.trim() ? new Set(G.N.filter(n => DiaryText.found(n.p, find)).map(n => n.id)) : null; Graph.paint(cv, cam, G, colors, { pick, hot }); }); };
const run = () => { if (run.on) return; run.on = true; const step = () => { if (heat < .02 || !$('#net-c')) { run.on = false; return; } Graph.tick(G.N, G.E, heat); heat *= .97; repaint(); requestAnimationFrame(step); }; step(); };
const boardBack = () => { if (!document.body.classList.contains('board')) return false; if (pick) { pick = 0; mark(); return true; } if (graphOn) { graphOn = false; draw(); return true; } if (root !== self()?.id) { root = self()?.id; boardKey = ''; draw(); return true; } tab.family = 'list'; draw(); return true; };
Object.assign(Acts, { unpick: () => { pick = 0; mark(); }, root: d => { root = +d.page; pick = 0; draw(); }, zoom: d => ctl?.zoom(+d.n), fit: () => fitAll(), leg: d => { hide.has(d.s) ? hide.delete(d.s) : hide.add(d.s); draw(); } });
document.addEventListener('click', e => { const k = e.target.closest('[data-pick]'); if (k) { pick = +k.dataset.pick; mark(); } });
/** Маленький граф на странице: сама страница и соседи. */
function miniGraph() {
  const cv = $('#mini'); if (!cv || !cv.clientWidth) return; const all = Graph.data(Store.all(), Store.links(), new Set(['day'])), g = Graph.data(Store.all(), Store.links(), new Set(['day']), Graph.near(all.E, cur));
  Graph.seat(g.N); const me = g.N.find(n => n.id === cur); if (me) me.r = 13; Graph.settle(g.N, g.E, 200); const c = { x: 0, y: 0, k: 1 }; Graph.fit(c, Graph.bounds(g.N), cv.clientWidth, cv.clientHeight, { l: 46, r: 46, t: 16, b: 22 }, 1.3); Graph.paint(cv, c, g, Graph.css(), { mini: true, pick: cur, hot: null });
}
addEventListener('resize', () => { if (fit()) { boardKey = ''; return draw(); } if (document.body.classList.contains('board')) { boardKey = ''; draw(); } else miniGraph(); });
