'use strict';
/* ═══ Отрисовка ═══ */
function segEl(c, top, hidden) {
  const s = document.createElement('div');
  s.className = 'seg' + (top ? ' top' : '') + (hidden ? ' hid' : '') + (!hidden && DARK[c] ? ' dark' : '');
  if (hidden) { const q = document.createElement('i'); q.className = 'q'; q.textContent = '?'; s.appendChild(q); }
  else {
    s.style.setProperty('--c', COLORS[c] || '#888');
    if (settings.symbols) { const y = document.createElement('i'); y.className = 'sym'; y.textContent = SYMBOLS[c] || ''; s.appendChild(y); }
  }
  return s;
}
function tubeLabel(i) {
  const t = G.P.tubes[i], h = G.P.hid[i] | 0;
  if (!t.length) return `Пробирка ${i + 1}: пустая`;
  return `Пробирка ${i + 1}, снизу вверх: ` + t.map((c, k) => k < h ? 'скрыто' : COLOR_NAMES[c]).join(', ') + (WSE.isComplete(t, G.P.cap) ? ' — собрана' : '');
}
function tubeEl(tube, hidN, cap, i, opts) {
  const outer = document.createElement('div');
  const done = WSE.isComplete(tube, cap);
  outer.className = 'tube-outer' + (done ? ' done' : '');
  if (opts) {
    if (opts.sel) outer.classList.add('sel');
    if (opts.fresh) outer.classList.add('fresh');
    if (opts.cls) outer.classList.add(opts.cls);
    if (opts.cur) outer.classList.add('cur');
    if (opts.extra) outer.classList.add('extra');
  }
  if (i !== undefined) { outer.dataset.i = i; outer.setAttribute('role', 'button'); outer.setAttribute('aria-label', tubeLabel(i)); }
  if (done) outer.style.setProperty('--dc', COLORS[tube[0]]);
  const div = document.createElement('div');
  div.className = 'tube';
  const liq = document.createElement('div');
  liq.className = 'liq';
  tube.forEach((c, k) => liq.appendChild(segEl(c, k === tube.length - 1, k < hidN)));
  div.appendChild(liq);
  const shine = document.createElement('i'); shine.className = 'shine'; div.appendChild(shine);
  if (done) { const cork = document.createElement('i'); cork.className = 'cork'; div.appendChild(cork); }
  outer.appendChild(div);
  const lbl = document.createElement('div');
  lbl.className = 'tube-num';
  lbl.textContent = done ? '✓' : (i === undefined || !settings.numbers ? '' : i + 1);
  outer.appendChild(lbl);
  return outer;
}
function render() {
  const w = $('tubes');
  w.textContent = '';
  if (!G.P) return;
  const n0 = G.start.tubes.length;
  G.P.tubes.forEach((t, i) => w.appendChild(tubeEl(t, G.P.hid[i] | 0, G.P.cap, i, {
    sel: i === G.sel, fresh: i === G.fresh, cur: i === G.cursor, extra: i >= n0,
    cls: G.hint ? (i === G.hint.f ? 'hint-from' : i === G.hint.t ? 'hint-to' : '') : ''
  })));
  G.fresh = -1;
}
function setSel(i) {
  const els = $('tubes').children;
  if (G.sel !== null && els[G.sel]) els[G.sel].classList.remove('sel');
  G.sel = i;
  if (i !== null && els[i]) els[i].classList.add('sel');
}
function shake(i) {
  const el = $('tubes').children[i];
  if (!el) return;
  el.classList.remove('bad'); void el.offsetWidth; el.classList.add('bad');
  setTimeout(() => el.classList.remove('bad'), 380);
}
function starsHTML(n) { return '★'.repeat(n) + '<span class="off">' + '★'.repeat(3 - n) + '</span>'; }
function updateHUD() {
  const lv = G.lv, moves = G.hist.length;
  $('g-title').textContent = modeTitle();
  $('g-title').classList.toggle('long', G.mode !== 'level');
  $('moves').textContent = moves;
  $('time').textContent = fmtTime(G.sec);
  if (lv) {
    $('par').textContent = WSE.targets(lv).t3;
    $('g-sub').innerHTML = starsHTML(WSE.starsFor(lv, moves, G.extra));
    const doneT = G.P.tubes.filter(t => WSE.isComplete(t, G.P.cap)).length;
    $('prog-fill').style.width = (doneT / lv.colors * 100) + '%';
  } else { $('par').textContent = '—'; $('g-sub').innerHTML = starsHTML(0); $('prog-fill').style.width = '0%'; }
  $('hint-n').textContent = G.hintsLeft;
  const live = lv && !G.over && !G.busy;
  $('btn-undo').disabled = !live || !G.hist.length;
  $('btn-hint').disabled = !live || G.hintsLeft <= 0;
  $('btn-tube').disabled = !live || G.extra;
  $('btn-restart').disabled = !lv || G.busy;
}

// Размер пробирок под экран: 1 или 2 ряда. Пробирка может вытягиваться в высоту (отношение сторон
// от RMIN до RMAX), чтобы занять свободное место; 2 ряда — только если пробирки заметно крупнее.
function layoutTubes() {
  const area = $('tubes-area'), wrap = $('tubes');
  if (!G.P) return;
  if (area.clientHeight < 60) { requestAnimationFrame(() => { if (screen === 'game' && area.clientHeight >= 60) { layoutTubes(); render(); } }); return; }
  finishAnim();
  const n = G.P.tubes.length, cap = G.P.cap;
  const W = area.clientWidth - 4, H = area.clientHeight - 4;
  const RMIN = cap === 5 ? 4 : 3.4, RMAX = cap === 5 ? 5.4 : 4.6, EXTRA = 22 + 6 + 14 + 6, GY = 8;
  const opt = rows => {
    const per = Math.ceil(n / rows), cw = W / per;
    const rowH = (H - GY * (rows - 1)) / rows - EXTRA;
    const tw = Math.max(14, Math.min(cw * 0.76, rowH / RMIN, 66));
    const th = Math.max(tw * RMIN, Math.min(tw * RMAX, rowH));
    return { rows, per, cw, tw, th, area: tw * th };
  };
  const one = opt(1), two = opt(2);
  const best = n > 3 && (two.area > one.area * 1.3 || one.tw < 30) ? two : one;
  const tw = Math.floor(best.tw), th = Math.floor(best.th);
  const cw = Math.floor(Math.min(best.cw, tw * 1.9));
  G.per = best.per;
  wrap.style.setProperty('--tw', tw + 'px');
  wrap.style.setProperty('--th', th + 'px');
  wrap.style.setProperty('--cw', cw + 'px');
  wrap.style.setProperty('--cap', cap);
  wrap.style.setProperty('--gy', GY + 'px');
  wrap.style.width = (cw * best.per) + 'px';
}
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (screen === 'game') { layoutTubes(); render(); } }, 80); });

/* ── Анимация переливания: пробирка подлетает к цели, наклоняется, течёт струя, слои уходят/прибывают.
 * Модель уже обновлена; новое касание во время анимации мгновенно её завершает (finishAnim),
 * поэтому ввод не теряется и состояние всегда согласовано. Длительности — в мс, от частоты кадров не зависят. */
let anim = null;
function finishAnim() {
  if (!anim) return;
  const a = anim; anim = null;
  a.timers.forEach(clearTimeout);
  a.anims.forEach(x => { try { x.cancel(); } catch (e) {} });
  if (a.stream) a.stream.remove();
  a.done();
}
function animatePour(from, to, color, k, before, done) {
  finishAnim();
  const els = $('tubes').children, S = els[from], T = els[to], mode = animMode();
  if (!S || !T || mode === 'off' || !S.animate) { done(); return; }
  const sp = mode === 'fast' ? 0.55 : 1, D = x => Math.round(x * sp);
  const cap = G.P.cap, SEG = 100 / cap;
  const st = S.querySelector('.tube'), tt = T.querySelector('.tube');
  const sr = st.getBoundingClientRect(), tr = tt.getBoundingClientRect(), ar = $('tubes-area').getBoundingClientRect();
  const lift = S.classList.contains('sel') ? 16 : 0;
  const h = st.offsetHeight, w = st.offsetWidth;
  const cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2 + lift;
  const tcx = tr.left + tr.width / 2;
  // цель в левой половине — подлетаем справа и наклоняем влево (так пробирка не уходит за край)
  const sgn = tcx < ar.left + ar.width / 2 ? -1 : 1;
  const deg = 72 * sgn, rad = deg * Math.PI / 180;
  const mx = tcx - sgn * tr.width * 0.12, my = tr.top - 10;             // где окажется горлышко
  const dx = mx - (cx + h / 2 * Math.sin(rad)), dy = my - (cy - h / 2 * Math.cos(rad));
  const fly = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) rotate(${deg}deg)`;
  const a = { timers: [], anims: [], stream: null, done };
  anim = a;
  st.classList.add('flying');
  st.style.transition = 'none';     // CSS-переход подъёма иначе перебивает анимацию полёта
  a.anims.push(st.animate([{ transform: lift ? 'translateY(-16px)' : 'none' }, { transform: fly }],
    { duration: D(190), easing: 'cubic-bezier(.3,.7,.35,1)', fill: 'forwards' }));
  const tl = tt.querySelector('.liq'), sl = st.querySelector('.liq');
  const take = Array.from(sl.children).slice(-k);
  // перелитые порции видны: скрытые «?» в источнике по ходу окрашиваются
  take.forEach(s => { if (s.classList.contains('hid')) { s.classList.remove('hid'); s.textContent = ''; s.style.setProperty('--c', color); } });
  const add = [];
  tl.querySelectorAll('.seg.top').forEach(s => s.classList.remove('top'));
  for (let i = 0; i < k; i++) { const s = segEl(G.P.tubes[to][before + i], i === k - 1, false); s.style.height = '0%'; tl.appendChild(s); add.push(s); }
  a.timers.push(setTimeout(() => {
    const lr = tl.getBoundingClientRect();
    const surf = lr.bottom - lr.height * before / cap;
    const L = Math.max(8, surf - my), sw = Math.max(4, Math.round(w * 0.16));
    const s = document.createElement('div');
    s.className = 'ws-stream';
    s.style.setProperty('--c', color);
    s.style.left = (mx - sw / 2) + 'px'; s.style.top = my + 'px'; s.style.width = sw + 'px'; s.style.height = '0px';
    document.body.appendChild(s);
    a.stream = s;
    a.anims.push(s.animate([{ height: '0px' }, { height: L + 'px' }], { duration: D(90), fill: 'forwards' }));
    take.forEach(seg => a.anims.push(seg.animate([{ height: SEG + '%' }, { height: '0%' }], { duration: D(260), easing: 'ease-in', fill: 'forwards' })));
    add.forEach(seg => a.anims.push(seg.animate([{ height: '0%' }, { height: SEG + '%' }], { duration: D(260), delay: D(50), easing: 'ease-out', fill: 'forwards' })));
    a.timers.push(setTimeout(() => {
      a.anims.push(s.animate([{ top: my + 'px', height: L + 'px' }, { top: (my + L) + 'px', height: '0px' }], { duration: D(90), fill: 'forwards' }));
      a.anims.push(st.animate([{ transform: fly }, { transform: 'none' }], { duration: D(190), easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }));
      a.timers.push(setTimeout(() => { if (anim === a) finishAnim(); }, D(200)));
    }, D(320)));
  }, D(190)));
}
