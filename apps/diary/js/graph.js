'use strict';
/* Поле, которое двигают и приближают (древо и граф), и сам граф: страницы — точки, связи — линии. */
/** Перетаскивание, щипок, колесо. cam: { x, y, k } — где начало координат и масштаб. */
function pane(el, cam, { move, tap, grab, drag, drop, min = .25, max = 3 }) {
  const P = new Map(); let far = 0, held = null, last = 0;
  const pos = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const zoom = (x, y, f) => { const k = Math.min(max, Math.max(min, cam.k * f)); f = k / cam.k; cam.x = x - (x - cam.x) * f; cam.y = y - (y - cam.y) * f; cam.k = k; move(); };
  el.onpointerdown = e => { if (e.button) return; P.set(e.pointerId, pos(e)); far = P.size > 1 ? 99 : 0; held = P.size === 1 ? grab?.(pos(e)) : null; };
  el.onpointermove = e => {
    const p = P.get(e.pointerId); if (!p) return; const n = pos(e), dx = n.x - p.x, dy = n.y - p.y; far += Math.hypot(dx, dy); if (far < 6) { return; } if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
    if (P.size > 1) { const o = [...P].find(x => x[0] !== e.pointerId)[1], a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(n.x - o.x, n.y - o.y); cam.x += dx / 2; cam.y += dy / 2; if (a) zoom((n.x + o.x) / 2, (n.y + o.y) / 2, b / a); }
    else if (held) drag(held, n); else { cam.x += dx; cam.y += dy; move(); } P.set(e.pointerId, n);
  };
  el.onpointerup = el.onpointercancel = e => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (held) drop?.(held); held = null; last = far >= 6 ? Date.now() : 0; if (far < 6 && e.type === 'pointerup') tap?.(pos(e)); };
  el.addEventListener('click', e => { if (Date.now() - last < 300) { e.stopPropagation(); e.preventDefault(); } }, true);      // конец перетаскивания — не нажатие
  el.onwheel = e => { e.preventDefault(); const p = pos(e); if (e.ctrlKey || !e.shiftKey) zoom(p.x, p.y, Math.exp(-e.deltaY * .0016)); else { cam.x -= e.deltaY; move(); } };
  return { zoom: f => zoom(el.clientWidth / 2, el.clientHeight / 2, f) };
}

const Graph = (() => {
  /** Точки и линии из страниц. day — показывать ли дни, off — скрытые разделы. */
  function data(pages, links, off, only) {
    const on = pages.filter(p => !off.has(p.section) && (!only || only.has(p.id))), by = new Map(on.map(p => [p.id, { p, id: p.id, deg: 0 }])), seen = new Map(), E = [];
    const add = (a, b, l) => { if (a === b || !by.has(a) || !by.has(b)) return; const k = a < b ? a + '-' + b : b + '-' + a, e = seen.get(k); if (e) { if (l && !e.l) e.l = l; return; } const n = { a: by.get(a), b: by.get(b), l }; seen.set(k, n); E.push(n); n.a.deg++; n.b.deg++; };
    for (const l of links) add(l.a, l.b, l); for (const p of on) { if (p.own) add(p.id, p.own, { kind: 'chapter', word: 'глава' }); for (const t of DiaryText.links(p.body)) { const o = DiaryText.named(pages, t); if (o) add(p.id, o.id, null); } }
    return { N: [...by.values()], E };
  }
  const size = n => (n.p.day ? 3.5 : 5.5) + Math.min(13, Math.sqrt(n.deg) * 2.3);
  /** Начальные места по спирали: одинаковые данные — одинаковая картинка. */
  function seat(N, was) { N.forEach((n, i) => { const o = was?.get(n.id), r = 26 * Math.sqrt(i + .5), t = i * 2.39996; n.x = o ? o.x : r * Math.cos(t); n.y = o ? o.y : r * Math.sin(t); n.vx = n.vy = 0; n.r = size(n); }); }
  function tick(N, E, heat) {
    const R = 260, cell = new Map(); for (const n of N) { const k = (Math.floor(n.x / R) + 5e3) * 1e4 + Math.floor(n.y / R) + 5e3; (cell.get(k) || cell.set(k, []).get(k)).push(n); }
    for (const [k, l] of cell) for (const dk of [0, 1, 1e4 - 1, 1e4, 1e4 + 1]) { const m = cell.get(k + dk); if (m) l.forEach((a, i) => { for (let j = dk ? 0 : i + 1; j < m.length; j++) { const b = m[j]; let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 1; if (d2 > R * R) continue; const d = Math.sqrt(d2), f = Math.min(12, 3400 / d2 + (d < a.r + b.r + 16 ? 3 : 0)) * heat / d; dx *= f; dy *= f; a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy; } }); }
    for (const e of E) { const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.hypot(dx, dy) || 1, want = (e.l ? 70 : 100) + 5 * Math.sqrt(Math.min(e.a.deg, e.b.deg)), f = (d - want) / d * (e.l ? .07 : .02) * heat, s = e.a.deg / (e.a.deg + e.b.deg); e.a.vx += dx * f * (1 - s) * 2; e.a.vy += dy * f * (1 - s) * 2; e.b.vx -= dx * f * s * 2; e.b.vy -= dy * f * s * 2; }
    for (const n of N) { n.vx -= n.x * .006 * heat; n.vy -= n.y * .006 * heat; if (!n.held) { n.x += n.vx; n.y += n.vy; } n.vx *= .62; n.vy *= .62; }
  }
  const settle = (N, E, t = 260) => { for (let i = 0; i < t; i++) tick(N, E, 1 - i / t * .93); };
  const near = (E, id) => { const s = new Set([id]); for (const e of E) if (e.a.id === id) s.add(e.b.id); else if (e.b.id === id) s.add(e.a.id); return s; };
  /** Форма точки по разделу: люди — круги, места — квадраты, заметки — ромбы, работа — треугольник; цвет не единственный признак. */
  function shape(c, n, r) { c.beginPath(); if (n.p.section === 'places') c.roundRect(n.x - r * .9, n.y - r * .9, r * 1.8, r * 1.8, r * .4); else if (n.p.section === 'notes') { c.moveTo(n.x, n.y - r * 1.2); c.lineTo(n.x + r * 1.2, n.y); c.lineTo(n.x, n.y + r * 1.2); c.lineTo(n.x - r * 1.2, n.y); c.closePath(); } else if (n.p.section === 'work') { c.moveTo(n.x, n.y - r * 1.2); c.lineTo(n.x + r * 1.15, n.y + r * .85); c.lineTo(n.x - r * 1.15, n.y + r * .85); c.closePath(); } else c.arc(n.x, n.y, r, 0, 7); }
  const bounds = N => N.reduce((b, n) => ({ x: Math.min(b.x, n.x - n.r), y: Math.min(b.y, n.y - n.r), X: Math.max(b.X, n.x + n.r), Y: Math.max(b.Y, n.y + n.r + 12) }), { x: 1e9, y: 1e9, X: -1e9, Y: -1e9 });
  function fit(cam, b, w, h, pad, max = 1.6) { cam.k = Math.min(max, Math.max(.25, Math.min((w - pad.l - pad.r) / (b.X - b.x || 1), (h - pad.t - pad.b) / (b.Y - b.y || 1)))); cam.x = pad.l + (w - pad.l - pad.r) / 2 - (b.x + b.X) / 2 * cam.k; cam.y = pad.t + (h - pad.t - pad.b) / 2 - (b.y + b.Y) / 2 * cam.k; }
  const css = () => { const s = getComputedStyle(document.documentElement), v = k => s.getPropertyValue(k).trim(); return { text: v('--text'), muted: v('--muted'), sheet: v('--sheet'), accent: v('--accent'), font: getComputedStyle(document.body).fontFamily, day: v('--g-day'), me: v('--g-me'), family: v('--g-family'), people: v('--g-people'), places: v('--g-places'), notes: v('--g-notes'), work: v('--g-work') }; };
  function paint(cv, cam, { N, E }, C, { pick, hot, mini } = {}) {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = w * dpr; cv.height = h * dpr; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.translate(cam.x, cam.y); c.scale(cam.k, cam.k); const k = 1 / cam.k, set = hot;
    const on = n => !set || set.has(n.id), lit = e => !pick || e.a.id === pick || e.b.id === pick;
    for (const e of E) { const l = set ? on(e.a) && on(e.b) && lit(e) : true; c.globalAlpha = l ? (e.l ? .75 : .4) : .07; c.strokeStyle = set && l && pick ? C.accent : C.muted; c.lineWidth = (e.l ? 2 : 1) * Math.max(k, .7); c.beginPath(); c.moveTo(e.a.x, e.a.y); c.lineTo(e.b.x, e.b.y); c.stroke(); }
    for (const n of N) { c.globalAlpha = on(n) ? 1 : .16; shape(c, n, n.r + 1.6 * k); c.fillStyle = C.sheet; c.fill(); shape(c, n, n.r); c.fillStyle = C[n.p.section] || C.muted; c.fill(); if (n.id === pick) { c.lineWidth = 2.4 * k; c.strokeStyle = C.text; shape(c, n, n.r + 3.4 * k); c.stroke(); } }
    // Подписи: сначала у крупных, налезающие пропускаем
    const put = N.filter(on).map(n => [n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]), fs = 12.5, label = (t, x, y, col, must) => { const tw = c.measureText(t).width, b = [x - tw / 2 - 3 * k, y - fs * k * .62, x + tw / 2 + 3 * k, y + fs * k * .62]; if (!must && put.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return; put.push(b); c.lineWidth = 3.5 * k; c.strokeStyle = C.sheet; c.lineJoin = 'round'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = 1; c.font = `500 ${fs * k}px ${C.font}`; const cut = t => t.length > 22 ? t.slice(0, 21) + '…' : t;
    for (const n of [...N].sort((a, b) => (b.id === pick) - (a.id === pick) || b.deg - a.deg)) if (on(n) && (set || mini || n.r * cam.k > (n.p.day ? 8 : 6))) label(cut(n.p.section === 'day' ? short(n.p.day) : nameOf(n.p)), n.x, n.y + n.r + 11 * k, C.text, n.id === pick);
    if (pick || mini) { c.font = `400 ${11.5 * k}px ${C.font}`; for (const e of E) if (e.l && lit(e) && (!mini || pick)) { const o = e.a.id === pick ? e.b : e.a; label(e.l.kind === 'chapter' ? 'глава' : wordOf(e.l, o.p), (e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2, C.muted); } }
  }
  return { data, seat, tick, settle, near, bounds, fit, css, paint };
})();
