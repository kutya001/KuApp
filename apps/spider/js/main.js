'use strict';
/* Экраны, ход партии, перетаскивание и касания, клавиатура, «Назад» и запуск. */
const OVERLAYS = ['ov-pause', 'ov-over', 'ov-rules', 'ov-set'], isOpen = id => $(id).classList.contains('open'), DLG = '.ku-dialog.open';
let scr = 'menu', backTo = null, G = null;             // G — партия: { S, sec, over, plan: продолжение подсказки }
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c;
const paused = () => document.hidden || OVERLAYS.some(isOpen) || !!document.querySelector(DLG);
const say = (t, kind) => KuArcade.toast(t, kind, 3200);
function openOv(id) { backTo = document.activeElement; $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary, .ku-btn'); if (b) b.focus({ preventScroll: true }); }
function closeOv(id) { $(id).classList.remove('open'); if (backTo && backTo.isConnected && !OVERLAYS.some(isOpen)) backTo.focus({ preventScroll: true }); }
function show(s) { scr = s; document.querySelectorAll('.s').forEach(e => e.classList.toggle('on', e.dataset.s === s)); OVERLAYS.forEach(id => $(id).classList.remove('open')); relayout(); }
function relayout() {
  drop(); document.documentElement.classList.toggle('calm', calm()); L = measure(); if (!L) return; root.classList.toggle('four', settings.four);
  if (scr === 'menu') hero(); else if (G) { settle(); paint(G.S, { still: true }); hud(); }
}

/* ── Меню ── */
/** Веер карт в свободном месте над кнопками, лёжа — слева. */
function hero() {
  const h = $('hero'), m = document.querySelector('.m-head').getBoundingClientRect(), c = document.querySelector('.m-card').getBoundingClientRect(), o = root.getBoundingClientRect(); h.innerHTML = '';
  const p = L.m === 'p', cx = L.m === 'l' ? (72 + c.left - o.left) / 2 : L.W / 2, room = p ? m.top - o.top - 60 : L.m === 'l' ? L.H - (m.bottom - o.top) - 6 : m.top - o.top - 30; if (room < 70) return;
  const w = Math.min(L.m === 'd' ? 124 : 108, room / 1.750, (p ? L.W - 16 : L.m === 'l' ? c.left - 80 : L.W) / 3.700), y = p ? 60 + room * .46 : L.m === 'l' ? m.bottom - o.top + room * .5 : 30 + room * .48;
  [[12, 0], [11, 3], [10, 0], [9, 3], [8, 0]].forEach(([r, s], i) => { const e = document.createElement('div'), t = i - 2; e.className = 'card'; e.style.cssText = `--w:${w}px;transform:translate(${cx + t * w * .56 - w / 2}px,${y - w * .7 + t * t * w * .055}px) rotate(${t * 11}deg)`; e.innerHTML = `<span>${Card.face(r, s, false)}</span>`; h.append(e); });
}
function menuState() {
  document.querySelectorAll('#seg-n button').forEach(b => { const on = +b.dataset.v === settings.n; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
  const s = Save.get(), r = Stats.get(settings.n); $('btn-continue').hidden = !s; $('btn-new').classList.toggle('primary', !s);
  if (s) $('continue-sub').textContent = `${LEVELS[s.S.n]}, собрано ${s.S.done.length} из 8, ${clock(s.sec)}`;
  $('rec').innerHTML = [['Очки', r.score || '—'], ['Ходы', r.steps || '—'], ['Время', r.sec ? clock(r.sec) : '—'], ['Победы', `${r.wins} из ${r.games}`]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('');
  relayout();
}
function toMenu() { stop(); if (G && !G.over) Save.put(G); G = null; clearTable(); show('menu'); menuState(); }
$('seg-n').onclick = e => { const b = e.target.closest('button'); if (b) { settings.n = +b.dataset.v; saveSettings(); menuState(); } };

/* ── Партия ── */
let mid = 0, end = 0, hintT = 0;                        // таймеры: ряд ещё на столе, окно победы, подсветка
function stop() { drop(); clearTimeout(mid); clearTimeout(end); mid = end = 0; unhint(); }
/** Ряд уже собран, а на экране ещё лежит — досмотреть сразу. */
function settle() { if (mid) { clearTimeout(mid); mid = 0; } }
function play(S, sec) {
  stop(); clearTable(); G = { S, sec, over: false, plan: [] }; show('game'); clearTable();
  paint(S, { delay: (c, i) => i * 90 + c * 16 }); if (!calm()) beep('deal'); hud(); Save.put(G);
}
/** Партия сдана: засчитывается, только если в ней ходили. Очки сданной партии рекордом не считаются. */
function surrender(S) { if (!S.steps) return; Stats.add(S.n, false); Save.drop(); KuArcade.finish('loss', { mode: LEVELS[S.n] }); }
/** Новая раскладка; начатая партия — после вопроса — считается сданной. */
async function fresh() {
  const old = G && !G.over ? G.S : G ? null : (Save.get() || {}).S;
  if (old && old.steps) { if (!await KuArcade.confirm('Незаконченная партия засчитается как сданная.', { title: 'Новая партия?', ok: 'Начать новую', cancel: 'Отмена' })) return; surrender(old); }
  play(Spider.start(settings.n, Spider.shuffle()), 0);
}
async function again() {
  if (G.S.steps && !await KuArcade.confirm('Карты лягут так же, как в начале. Ходы и время обнулятся.', { title: 'Начать заново?', ok: 'Начать заново', cancel: 'Отмена' })) return;
  play(Spider.start(G.S.n, G.S.deck), 0);
}
function hud() {
  if (!G) return; const S = G.S; $('h-score').textContent = Spider.score(S); $('h-steps').textContent = S.steps; $('h-time').textContent = clock(G.sec);
  $('btn-undo').disabled = !S.hist.length || G.over; const k = $('stock'); k.style.transform = `translate(${Math.min(pile(L.stock, 0).x, pile(L.stock, 4).x)}px,${Math.min(pile(L.stock, 0).y, pile(L.stock, 4).y)}px)`; k.style.width = L.w + Math.abs(L.stock.dx) * 4 + 'px'; k.style.height = L.h + Math.abs(L.stock.dy) * 4 + 'px';
  const x0 = Math.min(0, L.stock.dx * 4), y0 = Math.min(0, L.stock.dy * 4), key = [S.left, L.w, L.m].join(); k.disabled = !S.left || G.over; k.setAttribute('aria-label', S.left ? `Раздать по карте, осталось раздач: ${S.left}` : 'Колода кончилась');
  if (k._k !== key) { k._k = key; k.innerHTML = S.left ? Array.from({ length: S.left }, (_, i) => `<i class="card shut" style="transform:translate(${L.stock.dx * i - x0}px,${L.stock.dy * i - y0}px)"><span>${Card.back()}</span></i>`).join('') : `<i class="slot" style="transform:translate(${-x0}px,${-y0}px)"></i>`; }
  const d = $('done'); d.style.transform = `translate(${L.done.x}px,${L.done.y}px)`; d.setAttribute('aria-label', `Собрано рядов: ${S.done.length} из 8`);
}
/** Ход: { f, i, t } или { deal: true }. */
function act(m) {
  if (!G || G.over) return false; settle(); unhint();
  const next = G.plan[0], r = Spider.apply(G.S, m); if (!r) return false;
  G.plan = next && JSON.stringify(next) === JSON.stringify(r.m) ? G.plan.slice(1) : [];
  const S = G.S, won = Spider.won(S), fly = { delay: (c, i) => m.deal && i === (r.mid || S).cols[c].length - 1 ? c * 45 : 0 };
  if (won) { G.over = true; Save.drop(); } else Save.put(G);
  beep(m.deal ? 'deal' : 'card'); buzz(8); hud();
  if (r.mid) { paint(r.mid, fly); mid = setTimeout(() => { mid = 0; paint(S); beep('row'); buzz([20, 40, 20]); }, calm() ? 0 : m.deal ? 760 : 280); $('live').textContent = `Ряд собран, всего ${S.done.length} из 8`; } else paint(S, fly);
  if (won) finish(); return true;
}
function finish() {
  const S = G.S, res = { score: Spider.score(S), steps: S.steps, sec: G.sec }, hit = Stats.add(S.n, true, res); KuArcade.finish('win', { score: res.score, mode: LEVELS[S.n] });
  $('o-s').textContent = LEVELS[S.n]; $('o-n').hidden = !(hit.score || hit.steps || hit.sec); $('o-n').textContent = hit.score ? 'Новый рекорд!' : hit.steps ? 'Меньше всего ходов!' : 'Лучшее время!';
  const best = Stats.get(S.n); $('o-st').innerHTML = [['Очки', res.score, best.score], ['Ходы', res.steps, best.steps], ['Время', clock(res.sec), clock(best.sec)]].map(([a, b, c]) => `<div><span>${a}</span><b>${b}</b><small>рекорд ${c}</small></div>`).join('');
  end = setTimeout(() => { end = 0; if (G && G.over) { beep('win'); openOv('ov-over'); } }, calm() ? 100 : 1500);
}
function undo() {
  if (!G || G.over || !G.S.hist.length) return; settle(); unhint(); drop(); G.plan = []; const r = Spider.undo(G.S);
  Save.put(G); beep('back'); hud(); paint(G.S, { home: r.got.length ? pile(L.done, G.S.done.length) : null });
}
/** Раздать; при пустом столбце — объяснить, почему нельзя, и показать этот столбец. */
function deal() {
  if (!G || G.over || !G.S.left) return; if (act({ deal: true })) return;
  const k = Spider.empties(G.S); say(k > 1 ? `Раздать нельзя: пусты ${k} ${plural(k, 'столбец', 'столбца', 'столбцов')}. Положите в каждый по карте` : 'Раздать нельзя: есть пустой столбец. Сначала положите в него карту');
  unhint(); G.S.cols.forEach((c, i) => slots[i].classList.toggle('aim', !c.length)); hintT = setTimeout(unhint, 2600); beep('no'); buzz(30);
}

/* ── Подсказка ── */
function unhint() { clearTimeout(hintT); document.querySelectorAll('.aim, .pick').forEach(e => e.classList.remove('aim', 'pick')); }
function hint() {
  if (!G || G.over) return; settle(); drop(); unhint(); const S = G.S;
  const h = G.plan.length ? G.plan[0].deal ? G.plan[0] : { m: G.plan[0], plan: G.plan.slice(1) } : Spider.hint(S);
  if (!h) return say(S.hist.length ? 'Полезных ходов не видно. Отмените несколько ходов или начните новую партию' : 'Полезных ходов не видно. Начните новую партию');
  if (h.deal) { $('stock').classList.add('aim'); say('Полезных ходов не видно — раздайте карты из колоды'); }
  else {
    G.plan = [h.m, ...h.plan]; const { f, i, t } = h.m; S.cols[f].slice(i).forEach(id => sprites.get(id).classList.add('pick')); const b = S.cols[t]; (b.length ? sprites.get(b[b.length - 1]) : slots[t]).classList.add('aim');
    $('live').textContent = `Подсказка: ${sprites.get(S.cols[f][i]).getAttribute('aria-label')} — в столбец ${t + 1}`; if (h.fill) say('Полезных ходов не видно. Займите пустой столбец, чтобы раздать карты');
  }
  hintT = setTimeout(unhint, 3000);
}

/* ── Касание и перетаскивание ── */
let D = null;                                           // что держит палец: { pid, f, i, els, x, y, go: уже тащим }
const local = e => { const o = layer.getBoundingClientRect(); return { x: e.clientX - o.left, y: e.clientY - o.top }; };
/** Лёгкая дрожь: этой картой хода нет. */
function shake(ids) { beep('no'); if (!calm()) for (const id of ids) { const e = sprites.get(id); if (e) e.firstChild.animate([{ transform: 'none' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], 180); } }
function tap(f, i) {
  const S = G.S, m = Spider.best(S, f, i); if (m) return act(m);
  if (i >= S.down[f]) shake(S.cols[f].slice(i)); return false;
}
/** Отпустить карты без хода. */
function drop() {
  if (!D) return; const d = D; D = null; try { layer.releasePointerCapture(d.pid); } catch (e) {} layer.classList.remove('drags'); slots.forEach(s => s.classList.remove('can')); document.querySelectorAll('.card.can').forEach(e => e.classList.remove('can'));
  d.els.forEach(e => e.classList.remove('drag')); if (d.go && G && L) { d.els.forEach(e => { e._at = ''; }); paint(G.S); }
}
layer.addEventListener('pointerdown', e => {
  if (!G || G.over || D || paused() || e.button) return; const c = e.target.closest('.card'); if (!c || c._c < 0 || c._c === undefined) return;
  settle(); if (shown !== G.S) paint(G.S); unhint(); const id = +c.dataset.c, f = G.S.cols.findIndex(a => a.includes(id)); if (f < 0) return; const i = G.S.cols[f].indexOf(id);
  D = { pid: e.pointerId, f, i, ...local(e), go: false, can: Spider.movable(G.S, f, i), els: G.S.cols[f].slice(i).map(q => sprites.get(q)) }; try { layer.setPointerCapture(e.pointerId); } catch (x) {}
});
layer.addEventListener('pointermove', e => {
  if (!D || e.pointerId !== D.pid || !D.can) return; const p = local(e), dx = p.x - D.x, dy = p.y - D.y;
  if (!D.go) {
    if (Math.hypot(dx, dy) < 7) return; D.go = true; D.home = places(G.S, D.f).slice(D.i); layer.classList.add('drags');
    D.els.forEach((q, k) => { q.classList.add('drag'); q.style.transitionDelay = '0ms'; q.style.zIndex = 3000 + k; });
    G.S.cols.forEach((a, t) => { if (Spider.can(G.S, { f: D.f, i: D.i, t })) (a.length ? sprites.get(a[a.length - 1]) : slots[t]).classList.add('can'); });
  }
  const lift = e.pointerType === 'touch' ? L.h * .25 : 0;                 // чуть выше пальца, чтобы карту было видно
  D.els.forEach((q, k) => put(q, { x: D.home[k].x + dx, y: D.home[0].y + dy - lift + k * Math.min(L.band * 1.200, D.home[k].y - D.home[Math.max(0, k - 1)].y || L.band) })); D.at = D.home[0].x + dx + L.w / 2;
});
layer.addEventListener('pointerup', e => {
  if (!D || e.pointerId !== D.pid) return; const d = D; if (!d.go) { drop(); tap(d.f, d.i); return; }
  // столбец под серединой карты; если туда нельзя — соседний, на который карта заходит хотя бы на треть
  const near = [...Array(Spider.COLS).keys()].map(t => ({ t, r: Math.abs(colX(t) + L.w / 2 - d.at) })).filter(q => q.r < L.w * .7).sort((a, b) => a.r - b.r).find(q => q.t !== d.f && Spider.can(G.S, { f: d.f, i: d.i, t: q.t }));
  if (near) { d.go = false; drop(); d.els.forEach(q => { q._at = ''; }); act({ f: d.f, i: d.i, t: near.t }); } else drop();
});
for (const ev of ['pointercancel', 'lostpointercapture']) layer.addEventListener(ev, e => { if (D && e.pointerId === D.pid) drop(); });

/* ── Кнопки и окна ── */
function openPause() { if (!G) return; if (G.over) return openOv('ov-over'); drop(); $('pause-p').textContent = `${LEVELS[G.S.n]}, собрано ${G.S.done.length} из 8. Партия сохраняется сама`; openOv('ov-pause'); }
$('btn-new').onclick = fresh; $('btn-continue').onclick = () => { const s = Save.get(); if (s) play(s.S, s.sec); else menuState(); };
$('btn-pause').onclick = openPause; $('btn-undo').onclick = undo; $('btn-hint').onclick = hint; $('stock').onclick = deal; $('btn-same').onclick = again; $('btn-next').onclick = () => { settings.n = G.S.n; fresh(); }; $('btn-again').onclick = () => { settings.n = G.S.n; fresh(); };
$('btn-quit').onclick = $('btn-over-menu').onclick = toMenu;
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), c = e.target.closest('[data-close]'); if (o) openOv(o.dataset.open); else if (c) closeOv(c.closest('.ku-overlay').id); else if (OVERLAYS.includes(e.target.id) && e.target.id !== 'ov-over') closeOv(e.target.id);
});
for (const k of ['snd', 'vib', 'calm', 'four']) { $('s-' + k).checked = settings[k]; $('s-' + k).onchange = e => { settings[k] = e.target.checked; saveSettings(); relayout(); }; }

/* ── Клавиатура: стрелки выбирают карту, Enter — ход, H — подсказка, Z — отмена, D — раздать, P — пауза ── */
function focusCard(f, i) { const id = G.S.cols[f][i], e = id !== undefined && sprites.get(id); if (e) e.focus({ preventScroll: true }); }
function walk(key) {
  const S = G.S, a = document.activeElement, on = a && a._c >= 0 && a.classList.contains('card'), f = on ? a._c : 0, i = on ? a._i : 0;
  if (!on) { const c = S.cols.findIndex(q => q.length); return focusCard(c, Spider.head(S, c)); }
  if (key === 'ArrowUp') return i > S.down[f] && focusCard(f, i - 1); if (key === 'ArrowDown') return focusCard(f, i + 1);
  for (let k = 1, d = key === 'ArrowLeft' ? 9 : 1; k <= 10; k++) { const c = (f + d * k) % 10; if (S.cols[c].length) return focusCard(c, Spider.head(S, c)); }
}
addEventListener('keydown', e => {
  if (document.querySelector(DLG)) return; const top = OVERLAYS.filter(isOpen).pop(), at = e.target, sg = at.closest && at.closest('.ku-seg'), d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (top) { if (e.key === 'Escape' && top !== 'ov-over') { e.preventDefault(); closeOv(top); } return; }
  if (sg && d) { const all = [...sg.children], i = all.findIndex(b => b.classList.contains('active')) + d; if (all[i]) { e.preventDefault(); all[i].click(); all[i].focus(); } return; }
  if (scr !== 'game' || !G || e.altKey) return; if (e.key === 'Escape' || e.code === 'KeyP') { e.preventDefault(); return openPause(); } if (G.over) return;
  if (d) { e.preventDefault(); settle(); if (shown !== G.S) paint(G.S); walk(e.key); }
  else if (e.key === 'Enter' && at._c >= 0) { e.preventDefault(); const id = +at.dataset.c; if (tap(at._c, at._i)) { const c = G.S.cols.findIndex(q => q.includes(id)); if (c >= 0) focusCard(c, G.S.cols[c].indexOf(id)); } }
  else if (e.code === 'KeyZ' || e.key === 'Backspace') { e.preventDefault(); undo(); } else if (e.ctrlKey || e.metaKey) return;
  else if (e.code === 'KeyH') hint(); else if (e.code === 'KeyD') deal();
});
/** «Назад» платформы: один шаг. */
window.kuBack = () => {
  const top = OVERLAYS.filter(isOpen).pop();
  if (top === 'ov-rules' || top === 'ov-set') closeOv(top); else if (scr === 'menu') return false; else if (top || !G || G.over) toMenu(); else openPause();
  return true;
};
/* Время идёт с первого хода и стоит в окнах и на скрытой вкладке */
let tick = performance.now();
setInterval(() => { const t = performance.now(), dt = Math.min(1, (t - tick) / 1000); tick = t; if (scr === 'game' && G && !G.over && G.S.steps && !paused()) { G.sec += dt; $('h-time').textContent = clock(G.sec); } }, 250);
const keep = () => { if (G && !G.over) Save.put(G); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { drop(); keep(); } }); addEventListener('pagehide', keep);
addEventListener('resize', relayout); media.addEventListener('change', relayout); for (const ev of ['ku-theme', 'ku-art']) addEventListener(ev, relayout);
show('menu'); menuState(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
