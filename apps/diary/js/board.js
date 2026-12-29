'use strict';
/* Поле во весь экран: древо семьи или граф всего дневника. На графе выбранная страница открыта рядом целиком: справа, а на телефоне снизу. */
let graphOn = false, boardKey = '', pick = 0, root = 0, hide = new Set(['day']), G = null, find = ''; const cam = { x: 0, y: 0, k: 1 };
const boardOn = () => graphOn || sec === 'family' && tab.family === 'tree' && document.body.dataset.view === 'list' && q === null;
const card = () => { const p = Store.get(pick); if (!p) return ''; const me = self(), k = me && isWho(p) && p !== me ? kinOf(me.id).get(p.id) : '';
  return `<div class="pick isle">${ava(p)}<div class="txt"><b>${esc(nameOf(p))}</b><small>${esc(cap(k) || p.note)}</small></div><button type="button" class="ib" data-act="unpick" aria-label="Закрыть">${ic('close')}</button><div class="acts"><button type="button" class="btn p" data-go="${p.id}">Открыть</button>${p.id !== root ? `<button type="button" class="btn" data-act="root" data-page="${p.id}">${ic('aim')}В центр</button>` : ''}${isWho(p) ? `<button type="button" class="btn" data-act="link" data-page="${p.id}">${ic('link')}Связь</button>` : ''}</div></div>`; };
const tools = (more = '') => `<div class="zoom isle"><button type="button" class="ib" data-act="zoom" data-n="1.4" aria-label="Приблизить">${ic('plus')}</button><button type="button" class="ib" data-act="zoom" data-n=".71" aria-label="Отдалить">${ic('minus')}</button><button type="button" class="ib" data-act="fit" aria-label="Показать всё">${ic('aim')}</button>${more}</div>`;
const LEG = [['family', 'Семья'], ['people', 'Люди'], ['places', 'Места'], ['me', 'Я'], ['notes', 'Заметки'], ['work', 'Работа'], ['day', 'Дни']];
let ctl = null;
function drawBoard() {
  const b = $('#board'), key = [graphOn, root, Store.ver, [...hide], document.documentElement.dataset.theme].join(); if (graphOn && pick && !Store.get(pick)) { pick = 0; cur = kept; } if (!graphOn && !root) root = self()?.id || Store.of('family')[0]?.id;
  if (key !== boardKey || !b.firstChild) {
    boardKey = key; if (graphOn) openGraph(b); else openTree(b);
  }
  mark();
}
function mark() { if (graphOn) { leaf(); return repaint(); } $('#card').innerHTML = card(); $('#board').querySelectorAll('.kin').forEach(e => e.classList.toggle('on', +e.dataset.pick === pick)); }
function openTree(b) {
  const F = fam(), me = self(); if (!me || !F.has(me.id)) { b.innerHTML = `<div class="bar">${seg()}</div><div class="field"></div><div id="card"></div>`; b.querySelector('.field').innerHTML = '<p class="none">Древо появится, когда у вас будут связи: добавьте папу, маму, супругу или детей.</p>'; return; }
  if (!F.by.has(root)) root = me.id; const t = Tree.html(F, root, kinOf(me.id));
  b.innerHTML = `<div class="bar">${seg()}${root !== me.id ? `<button type="button" class="btn back" data-act="root" data-page="${me.id}">${ic('back')}Ко мне</button>` : ''}</div><div class="field" tabindex="0" aria-label="Древо семьи"><div class="stage">${t.html}</div></div>${tools()}<div id="card"></div>`;
  const f = b.querySelector('.field'), s = b.querySelector('.stage'), move = () => { s.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`; };
  const all = () => { Graph.fit(cam, t.box, f.clientWidth, f.clientHeight, pads(), 1.15); move(); }; fitAll = all; ctl = pane(f, cam, { move, min: .2, max: 2 });
  all(); if (cam.k < .72) { cam.k = f.clientWidth < 700 ? .82 : .85; cam.x = f.clientWidth / 2 - t.focus.x * cam.k; cam.y = f.clientHeight * (low() ? .48 : .56) - t.focus.y * cam.k; move(); }
}
let fitAll = () => {}; const low = () => is('strip'), pads = () => low() ? { l: Math.min(442, innerWidth * .6) + 10, r: 14, t: 56, b: 84 } : wide.matches ? { l: 30, r: 30, t: 70, b: 40 } : { l: 14, r: 14, t: 66, b: 160 };
/* ── Граф ── */
const aim = { x: 0, y: 0, k: 1 }, Net = { heat: 0, warm: 0, hov: 0, on: 0, last: 0, left: 0, F: { ...Graph.FORCE } };      // aim — куда плывёт камера; heat — насколько всё подвижно, warm — к чему heat стремится
let colors = null, kept = 0, trail = [], leafBig = false, forceOn = false;      // kept — что было открыто до графа; trail — пройденные в панели страницы
/** Что светится: точка под мышью, иначе выбранная, иначе найденное. */
const hotNow = () => { const id = Net.hov || pick, key = [id, find, boardKey].join('|'); if (Net.key !== key) { Net.key = key; Net.hot = id && G.N.some(n => n.id === id) ? Graph.near(G.E, id) : find.trim() ? new Set(G.N.filter(n => DiaryText.found(n.p, find)).map(n => n.id)) : null; } return Net.hot; };
/** Один цикл на всё: физика, камера и яркость. Останавливается, когда всё замерло. */
function frame(t) {
  const cv = $('#net-c'); if (!cv || !G || !graphOn) { Net.on = 0; return; } const dt = Math.min(50, t - (Net.last || t - 16)); Net.last = t; let go = false;
  if (Net.heat > .004 || Net.warm) { Net.left += dt; const t0 = performance.now(); for (let i = 0; i < 3 && Net.left >= 16 && performance.now() - t0 < 7; i++) { Net.left -= 16; Net.heat += (Net.warm - Net.heat) * .024; Graph.tick(G.N, G.E, Net.heat, Net.F); } if (Net.left > 48) Net.left = 0; go = true; } else Net.heat = 0;
  if (Math.abs(aim.x - cam.x) + Math.abs(aim.y - cam.y) > .3 || Math.abs(aim.k / cam.k - 1) > .001) { const e = Motion.still() ? 1 : 1 - Math.exp(-dt / 85); for (const k of ['x', 'y', 'k']) cam[k] += (aim[k] - cam[k]) * e; go = true; } else Object.assign(cam, aim);
  if (Graph.paint(cv, cam, G, colors, { pick, lead: Net.hov || pick, hot: hotNow(), ease: Motion.still() ? 1 : 1 - Math.exp(-dt / 75) })) go = true;
  Net.on = go ? requestAnimationFrame(frame) : 0;
}
const repaint = () => { if (!Net.on) { Net.last = 0; Net.on = requestAnimationFrame(frame); } }, stir = h => { Net.heat = Math.max(Net.heat, h); repaint(); };
/** Свободное от панели и кнопок место на поле. */
const room = () => { const b = $('#board'), w = b.clientWidth, h = b.clientHeight, side = pick && duo(), p = low() ? { l: 16, r: 16, t: 116, b: 16 } : wide.matches ? { l: 40, r: 40, t: 84, b: 40 } : { l: 46, r: 46, t: 118, b: 150 }; return { ...p, w, h, r: p.r + (side ? leafW() : 0), b: pick && !duo() ? h * .56 + 24 : p.b }; }, leafW = () => ($('#card').offsetWidth || 380) + 12;
/** Подвинуть камеру к точке: always — всегда в середину свободного места, иначе только если её не видно. */
function bring(id, always) { const n = G?.N.find(x => x.id === id); if (!n) return; const r = room(), x = n.x * aim.k + aim.x, y = n.y * aim.k + aim.y; if (!always && x > r.l && x < r.w - r.r && y > r.t && y < r.h - r.b) return; if (always) aim.k = Math.max(aim.k, .95); aim.x = (r.l + r.w - r.r) / 2 - n.x * aim.k; aim.y = (r.t + r.h - r.b) / 2 - n.y * aim.k; repaint(); }
function openGraph(b) {
  const live = b.querySelector('#net-c'), was = G && new Map(G.N.map(n => [n.id, n])); G = Graph.data(Store.all().filter(p => !Work.isNote(p)), Store.links(), hide); G.N.forEach(n => { n.held = false; });      // записей по работе много: на графе только сами работы
  Graph.seat(G.N, was, G.E); colors = Graph.css(); const say = `Граф связей: страниц ${G.N.length}, связей ${G.E.length}`;
  if (live) { live.setAttribute('aria-label', say); b.querySelectorAll('[data-act=leg]').forEach(x => x.setAttribute('aria-pressed', !hide.has(x.dataset.s))); return stir(.35); }      // поле уже открыто: точки доезжают сами, панель и поиск остаются
  const rest = Graph.settle(G.N, G.E, was ? 90 : 300, Net.F); const f = Graph.bounds(G.N), w = b.clientWidth * (low() ? .6 : 1), h = b.clientHeight - (low() ? 60 : 216); if (!was && (f.Y - f.y > f.X - f.x) !== h > w) for (const n of G.N) [n.x, n.y] = [n.y, n.x]; find = '';   // граф вытянут туда же, куда экран
  b.innerHTML = `<div class="bar"><input class="inp" id="g-q" type="search" placeholder="Найти на графе" aria-label="Найти на графе" enterkeyhint="search"><div class="leg">${LEG.map(([s, n]) => `<button type="button" data-act="leg" data-s="${s}" aria-pressed="${!hide.has(s)}"><i class="${s}"></i>${n}</button>`).join('')}</div></div><div class="field"><canvas id="net-c" role="img" aria-label="${say}"></canvas></div>${tools(`<button type="button" class="ib" data-act="force" aria-label="Настроить движение" aria-expanded="false">${ic('tune')}</button>`)}<div id="force" class="isle" hidden></div><aside id="card" aria-label="Выбранная страница"></aside>`;
  const cv = live || b.querySelector('canvas'), at = p => ({ x: (p.x - cam.x) / cam.k, y: (p.y - cam.y) / cam.k }), hit = (p, more = 12) => { const w = at(p); let best = null, d = 1e9; for (const n of G.N) { const r = Math.hypot(n.x - w.x, n.y - w.y) - n.r; if (r < more / cam.k && r < d) { d = r; best = n; } } return best; };
  fitAll = now => { const r = room(); Graph.fit(aim, Graph.bounds(G.N), r.w, r.h, r); if (now === true) Object.assign(cam, aim); repaint(); };
  ctl = pane(cv, cam, { aim, move: repaint, tap: p => choose(hit(p)?.id || 0), grab: p => hit(p), drag: (n, p) => { const w = at(p); n.held = true; n.x = w.x; n.y = w.y; Net.hov = n.id; Net.warm = .3; stir(.12); }, drop: n => { n.held = false; Net.hov = 0; Net.warm = 0; repaint(); },
    hover: p => { const id = p && hit(p, 5)?.id || 0; if (id !== Net.hov) { Net.hov = id; cv.style.cursor = id ? 'pointer' : ''; repaint(); } } });
  const s = b.querySelector('#g-q'); s.oninput = e => { find = e.target.value; repaint(); }; s.onkeydown = e => { if (e.key !== 'Enter' || !find.trim()) return; const n = G.S.find(x => DiaryText.found(x.p, find)); if (n) { s.blur(); choose(n.id, { go: true }); } else toast('На графе такого нет'); };
  if (pick && !G.N.some(n => n.id === pick)) { pick = 0; cur = kept; } $('#card').html = ''; leaf(); fitAll(true); if (pick) { bring(pick, true); Object.assign(cam, aim); }
  Net.heat = Net.warm = 0; if (!was && !Motion.still()) { for (const n of G.N) { n.x *= .45; n.y *= .45; } stir(Math.max(.55, rest)); } else if (rest) stir(rest); else repaint();      // первый раз граф раскрывается из середины
}
/** Выбрать точку: её страница открывается в панели. step — перешли по связи внутри панели, go — подвести камеру. */
function choose(id, { step, go } = {}) {
  if (id === pick && id) return; shut(); if (step && pick) trail.push(pick); else if (!step) trail = []; if (!id) leafBig = false; pick = id; cur = id || kept; Net.hov = 0; mark(); if (id) bring(id, step || go);
}
/** Панель страницы: то же, что на самой странице, с теми же кнопками; окна правки открываются на её месте. */
function leaf() {
  const c = $('#card'), p = Store.get(pick), was = c.dataset.id, body = c.querySelector('.lf'), top = body?.scrollTop, open = body && [...body.querySelectorAll('details')].map(d => d.open), n = p && G.N.some(x => x.id === pick) ? Graph.near(G.E, pick).size - 1 : 0, foot = p ? dock(p) : '';
  c.classList.toggle('leafp', !!p); c.classList.toggle('big', leafBig); document.body.classList.toggle('leafed', !!p); c.dataset.id = p ? p.id : ''; if (forceOn && p && !duo()) Acts.force();
  const html = !p ? '' : `<header class="lf-h">${trail.length ? `<button type="button" class="ib" data-act="leafBack" aria-label="К прошлой странице">${ic('back')}</button>` : ''}<span class="txt">${n ? `Связей: ${n}` : secName(p.section)}</span><button type="button" class="ib grow" data-act="leafBig" aria-label="${leafBig ? 'Уменьшить' : 'Развернуть'}" aria-expanded="${leafBig}">${ic(leafBig ? 'down' : 'up')}</button><button type="button" class="btn q" data-act="leafGo">Открыть</button><button type="button" class="ib" data-act="unpick" aria-label="Закрыть">${ic('close')}</button></header><div class="lf" tabindex="-1">${pageOf(p)}</div>${foot ? `<footer>${foot}</footer>` : ''}`;
  if (c.html === html) return; paint(c, html); const l = c.querySelector('.lf'); if (!l) { c.style.height = ''; return; }
  if (was === String(pick)) { l.scrollTop = top; l.querySelectorAll('details').forEach((d, i) => { if (open?.[i] !== undefined) d.open = open[i]; }); } else if (was) Motion.show(l, 14, 0, 200); else Motion.show(c, duo() ? 36 : 0, duo() ? 0 : 60);
}
/** Правка с графа: остаёмся на нём и показываем эту страницу. */
const landed = id => { if (!graphOn) return false; pick = id && Store.get(id) ? id : 0; trail = trail.filter(x => x !== pick && Store.get(x)); cur = pick || kept; draw(); if (pick) bring(pick); return true; };
/* На телефоне панель тянут за шапку: вверх — на весь экран, вниз — меньше или закрыть. */
{
  let d = null;
  document.addEventListener('pointerdown', e => { const h = e.target.closest?.('.lf-h'); if (!h || duo() || e.button || e.target.closest('button')) return; const c = $('#card'); d = { id: e.pointerId, y: e.clientY, t: e.timeStamp, h: c.offsetHeight, c, dy: 0 }; c.style.transition = 'none'; });
  document.addEventListener('pointermove', e => { if (e.pointerId !== d?.id) return; d.dy = e.clientY - d.y; d.c.style.height = Math.max(60, Math.min($('#board').clientHeight, d.h - d.dy)) + 'px'; });
  const end = e => { if (e.pointerId !== d?.id) return; const g = d, v = g.dy / Math.max(1, e.timeStamp - g.t); d = null; g.c.style.transition = g.c.style.height = ''; if (Math.abs(g.dy) < 8) return; const down = g.dy > 0, much = Math.abs(g.dy) > 70 || Math.abs(v) > .5; if (!much) return; if (!down) leafBig = true; else if (leafBig) { leafBig = false; if (g.dy > $('#board').clientHeight * .55) return choose(0); } else return choose(0); leaf(); };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
}
const SLIDE = [['pull', 'Притяжение к середине', .2, 3], ['push', 'Отталкивание', .2, 3], ['len', 'Длина связей', .5, 2.5]];
function forceBox() { const e = $('#force'); e.innerHTML = `<h3>Движение графа</h3>${SLIDE.map(([k, t, a, z]) => `<label>${t}<input type="range" data-k="${k}" min="${a}" max="${z}" step=".05" value="${Net.F[k]}"></label>`).join('')}<button type="button" class="btn" data-act="forceBack">Как было</button>`; e.oninput = x => { Net.F[x.target.dataset.k] = +x.target.value; stir(.5); Store.draft.set('graph', { ...Net.F }); }; }
const boardBack = () => { if (!document.body.classList.contains('board')) return false; if (graphOn && forceOn) { Acts.force(); return true; } if (graphOn && pick) { if (trail.length) Acts.leafBack(); else choose(0); return true; } if (pick) { pick = 0; mark(); return true; } if (graphOn) { graphOn = false; cur = kept; draw(); return true; } if (root !== self()?.id) { root = self()?.id; boardKey = ''; draw(); return true; } tab.family = 'list'; draw(); return true; };
Object.assign(Acts, {
  unpick: () => { if (graphOn) return choose(0); pick = 0; mark(); }, root: d => { root = +d.page; pick = 0; draw(); }, zoom: d => ctl?.zoom(+d.n), fit: () => fitAll(), leg: d => { hide.has(d.s) ? hide.delete(d.s) : hide.add(d.s); draw(); },
  leafBack: () => { const id = trail.pop(); shut(); pick = id; cur = id; mark(); bring(id, true); }, leafBig: () => { leafBig = !leafBig; leaf(); }, leafGo: () => go(pick),
  force: () => { forceOn = !forceOn; const e = $('#force'); if (!e) { forceOn = false; return; } e.hidden = !forceOn; $('[data-act=force]').setAttribute('aria-expanded', forceOn); if (forceOn) forceBox(); }, forceBack: () => { Object.assign(Net.F, Graph.FORCE); Store.draft.set('graph', null); forceBox(); stir(.5); }
});
document.addEventListener('click', e => { const k = e.target.closest('[data-pick]'); if (k) { pick = +k.dataset.pick; mark(); } });
/** Маленький граф на странице: сама страница и соседи. */
function miniGraph() {
  const cv = $('#mini'); if (!cv || !cv.clientWidth) return; const all = Graph.data(Store.all(), Store.links(), new Set(['day'])), g = Graph.data(Store.all(), Store.links(), new Set(['day']), Graph.near(all.E, cur));
  Graph.seat(g.N); const me = g.N.find(n => n.id === cur); if (me) me.r = 13; Graph.settle(g.N, g.E, 200); g.S = null; const c = { x: 0, y: 0, k: 1 }; Graph.fit(c, Graph.bounds(g.N), cv.clientWidth, cv.clientHeight, { l: 46, r: 46, t: 16, b: 22 }, 1.3); Graph.paint(cv, c, g, Graph.css(), { mini: true, pick: cur, hot: null });
}
addEventListener('resize', () => { if (fit()) { boardKey = ''; return draw(); } if (document.body.classList.contains('board')) { if (graphOn) fitAll(); else { boardKey = ''; draw(); } } else miniGraph(); });
