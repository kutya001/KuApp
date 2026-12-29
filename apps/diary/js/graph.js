'use strict';
/* Поле, которое двигают и приближают (древо и граф), и сам граф: страницы — точки, связи — линии. */
/** Перетаскивание, щипок, колесо. cam: { x, y, k } — где начало координат и масштаб. aim — куда камера плывёт: с ним масштаб меняется плавно,
 *  а отпущенное на ходу поле ещё немного скользит. hover — мышь над полем без нажатия. */
function pane(el, cam, { move, tap, grab, drag, drop, hover, aim, min = .25, max = 3 }) {
  const P = new Map(); let far = 0, held = null, last = 0, run = { x: 0, y: 0, t: 0 }; const both = aim ? [cam, aim] : [cam];
  const pos = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const zoom = (x, y, f, now) => { for (const c of aim && !now ? [aim] : both) { const k = Math.min(max, Math.max(min, c.k * f)), g = k / c.k; c.x = x - (x - c.x) * g; c.y = y - (y - c.y) * g; c.k = k; } move(); }, pan = (dx, dy) => { for (const c of both) { c.x += dx; c.y += dy; } };
  el.onpointerdown = e => { if (e.button) return; hover?.(null); if (aim) Object.assign(aim, cam); run = { x: 0, y: 0, t: e.timeStamp }; P.set(e.pointerId, pos(e)); far = P.size > 1 ? 99 : 0; held = P.size === 1 ? grab?.(pos(e)) : null; };
  el.onpointermove = e => {
    const p = P.get(e.pointerId); if (!p) { if (!P.size && e.pointerType === 'mouse') hover?.(pos(e)); return; } const n = pos(e), dx = n.x - p.x, dy = n.y - p.y; far += Math.hypot(dx, dy); if (far < 6) { return; } if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
    if (P.size > 1) { const o = [...P].find(x => x[0] !== e.pointerId)[1], a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(n.x - o.x, n.y - o.y); pan(dx / 2, dy / 2); if (a) zoom((n.x + o.x) / 2, (n.y + o.y) / 2, b / a, true); }
    else if (held) drag(held, n); else { const t = Math.max(1, e.timeStamp - run.t); run = { x: run.x * .6 + dx / t * .4, y: run.y * .6 + dy / t * .4, t: e.timeStamp }; pan(dx, dy); move(); } P.set(e.pointerId, n);
  };
  el.onpointerup = el.onpointercancel = e => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (held) drop?.(held); else if (aim && !P.size && far >= 6 && e.timeStamp - run.t < 60 && Math.hypot(run.x, run.y) > .15) { aim.x += run.x * 170; aim.y += run.y * 170; move(); } held = null; last = far >= 6 ? Date.now() : 0; if (far < 6 && e.type === 'pointerup') tap?.(pos(e)); };
  el.addEventListener('click', e => { if (Date.now() - last < 300) { e.stopPropagation(); e.preventDefault(); } }, true);      // конец перетаскивания — не нажатие
  el.onwheel = e => { e.preventDefault(); const p = pos(e); if (e.ctrlKey || !e.shiftKey) zoom(p.x, p.y, Math.exp(-e.deltaY * .0016)); else { pan(-e.deltaY, 0); move(); } }; el.onpointerleave = () => hover?.(null);
  return { zoom: f => zoom(el.clientWidth / 2, el.clientHeight / 2, f) };
}

const Graph = (() => {
  /** Точки и линии из страниц. off — скрытые разделы. */
  function data(pages, links, off, only) {
    const on = pages.filter(p => !off.has(p.section) && (!only || only.has(p.id))), by = new Map(on.map(p => [p.id, { p, id: p.id, deg: 0 }])), seen = new Map(), E = [];
    const add = (a, b, l) => { if (a === b || !by.has(a) || !by.has(b)) return; const k = a < b ? a + '-' + b : b + '-' + a, e = seen.get(k); if (e) { if (l && !e.l) e.l = l; return; } const n = { a: by.get(a), b: by.get(b), l }; seen.set(k, n); E.push(n); n.a.deg++; n.b.deg++; };
    for (const l of links) add(l.a, l.b, l); for (const p of on) { if (p.own) add(p.id, p.own, { kind: 'chapter', word: 'глава' }); for (const t of DiaryText.links(p.body)) { const o = DiaryText.named(pages, t); if (o) add(p.id, o.id, null); } }
    return { N: [...by.values()], E, S: [...by.values()].sort((a, b) => b.deg - a.deg) };
  }
  const size = n => (n.p.day ? 3 : 4.5) + Math.min(12, Math.sqrt(n.deg) * 2.1);
  /** Места: прежние точки остаются где были, новая встаёт рядом с соседом, а в пустом графе — по спирали: одинаковые данные — одинаковая картинка. */
  function seat(N, was, E = []) {
    N.forEach((n, i) => { const o = was?.get(n.id), r = 26 * Math.sqrt(i + .5), t = i * 2.39996; n.x = o ? o.x : r * Math.cos(t); n.y = o ? o.y : r * Math.sin(t); n.vx = n.vy = 0; n.r = size(n); n.f = o?.f ?? 1; n.la = o?.la ?? 0; });
    if (was) for (const e of E) for (const [n, o] of [[e.a, e.b], [e.b, e.a]]) if (!was.has(n.id) && was.has(o.id)) { n.x = o.x + 40 * Math.cos(n.id); n.y = o.y + 40 * Math.sin(n.id); }
  }
  /* Силы: push — точки отталкиваются, len — длина связи-пружины, pull — всё тянет к середине. Скорость затухает, поэтому движение плавное, без рывков. */
  const FORCE = { pull: 1, push: 1, len: 1 };
  const { sqrt, max, hypot, floor, min } = Math;
  function tick(N, E, heat, F = FORCE) {
    const push = 460 * F.push, near = (a, b, cut) => {
      let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy; if (!d2) { dx = (a.id % 7 - 3) * .1 + .05; dy = (b.id % 5 - 2) * .1 + .05; d2 = dx * dx + dy * dy; } if (cut && d2 > cut * cut) return;
      const d = sqrt(d2), lap = a.r + b.r + 9 - d, f = push * heat / max(d2, 90) - (cut ? push * heat / (cut * cut) : 0) + (lap > 0 ? lap / d * .22 : 0); dx *= f; dy *= f; a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy;
    };
    if (N.length < 400) for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) near(N[i], N[j]);
    else {                                                     // точек много: считаем только соседей по клеткам
      const R = 380, cell = new Map(); for (const n of N) { const k = (floor(n.x / R) + 5e3) * 1e4 + floor(n.y / R) + 5e3; (cell.get(k) || cell.set(k, []).get(k)).push(n); }
      for (const [k, l] of cell) for (const dk of [0, 1, 1e4 - 1, 1e4, 1e4 + 1]) { const m = cell.get(k + dk); if (m) l.forEach((a, i) => { for (let j = dk ? 0 : i + 1; j < m.length; j++) near(a, m[j], R); }); }
    }
    for (const e of E) { const dx = e.b.x + e.b.vx - e.a.x - e.a.vx, dy = e.b.y + e.b.vy - e.a.y - e.a.vy, d = hypot(dx, dy) || 1, want = (e.l ? 62 : 84) * F.len + e.a.r + e.b.r, f = (d - want) / d * heat * (e.l ? 1 : .6) / min(e.a.deg, e.b.deg), s = e.a.deg / (e.a.deg + e.b.deg); e.b.vx -= dx * f * s; e.b.vy -= dy * f * s; e.a.vx += dx * f * (1 - s); e.a.vy += dy * f * (1 - s); }
    const pull = .045 * F.pull * heat; for (const n of N) { if (n.held) { n.vx = n.vy = 0; continue; } n.vx = (n.vx - n.x * pull) * .64; n.vy = (n.vy - n.y * pull) * .64; n.x += n.vx; n.y += n.vy; }
  }
  /** Разложить заранее, но не дольше 0,25 с: у очень большого дневника остальное доедет уже на глазах. Ответ — сколько движения осталось. */
  const settle = (N, E, t = 260, F) => { const end = performance.now() + 250; let i = 0; for (; i < t && performance.now() < end; i++) tick(N, E, Math.pow(.004, i / t), F); return i < t ? Math.pow(.004, i / t) : 0; };
  const near = (E, id) => { const s = new Set([id]); for (const e of E) if (e.a.id === id) s.add(e.b.id); else if (e.b.id === id) s.add(e.a.id); return s; };
  /** Форма точки по разделу: люди — круги, места — квадраты, заметки — ромбы, работа — треугольник; цвет не единственный признак. */
  function shape(c, n, r) { c.beginPath(); if (n.p.section === 'places') c.roundRect(n.x - r * .9, n.y - r * .9, r * 1.8, r * 1.8, r * .4); else if (n.p.section === 'notes') { c.moveTo(n.x, n.y - r * 1.2); c.lineTo(n.x + r * 1.2, n.y); c.lineTo(n.x, n.y + r * 1.2); c.lineTo(n.x - r * 1.2, n.y); c.closePath(); } else if (n.p.section === 'work') { c.moveTo(n.x, n.y - r * 1.2); c.lineTo(n.x + r * 1.15, n.y + r * .85); c.lineTo(n.x - r * 1.15, n.y + r * .85); c.closePath(); } else c.arc(n.x, n.y, r, 0, 7); }
  const bounds = N => N.reduce((b, n) => ({ x: Math.min(b.x, n.x - n.r), y: Math.min(b.y, n.y - n.r), X: Math.max(b.X, n.x + n.r), Y: Math.max(b.Y, n.y + n.r + 12) }), { x: 1e9, y: 1e9, X: -1e9, Y: -1e9 });
  function fit(cam, b, w, h, pad, max = 1.6) { cam.k = Math.min(max, Math.max(.25, Math.min((w - pad.l - pad.r) / (b.X - b.x || 1), (h - pad.t - pad.b) / (b.Y - b.y || 1)))); cam.x = pad.l + (w - pad.l - pad.r) / 2 - (b.x + b.X) / 2 * cam.k; cam.y = pad.t + (h - pad.t - pad.b) / 2 - (b.y + b.Y) / 2 * cam.k; }
  const css = () => { const s = getComputedStyle(document.documentElement), v = k => s.getPropertyValue(k).trim(); return { text: v('--text'), muted: v('--muted'), sheet: v('--sheet'), accent: v('--accent'), font: getComputedStyle(document.body).fontFamily, day: v('--g-day'), me: v('--g-me'), family: v('--g-family'), people: v('--g-people'), places: v('--g-places'), notes: v('--g-notes'), work: v('--g-work') }; };
  /** hot — яркие точки (остальные тускнеют), lead — чьи связи светятся, pick — обведённая, ease — доля пути к новой яркости за этот кадр (1 — сразу). Ответ: ещё не доехали. */
  function paint(cv, cam, { N, E, S }, C, { pick, lead = pick, hot, mini, ease = 1 } = {}) {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    let busy = false; const go = (o, key, to) => { const d = to - (o[key] ?? to); if (Math.abs(d) < .012 || ease === 1) o[key] = to; else { o[key] += d * ease; busy = true; } return o[key]; };
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.translate(cam.x, cam.y); c.scale(cam.k, cam.k); const k = 1 / cam.k, on = n => !hot || hot.has(n.id), bright = [];
    c.strokeStyle = C.muted; for (const e of E) { const own = lead && (e.a.id === lead || e.b.id === lead), f = go(e, 'f', hot ? lead ? own ? 1 : .1 : on(e.a) && on(e.b) ? 1 : .1 : 1), g = go(e, 'g', hot && own ? 1 : 0); if (g > .02) bright.push(e); c.globalAlpha = f * (e.l ? .5 : .3) * (1 - g); c.lineWidth = (e.l ? 1.5 : 1) * Math.max(k, .55); c.beginPath(); c.moveTo(e.a.x, e.a.y); c.lineTo(e.b.x, e.b.y); c.stroke(); }
    c.strokeStyle = C.accent; for (const e of bright) { c.globalAlpha = e.g * .9; c.lineWidth = (e.l ? 2 : 1.4) * Math.max(k, .55); c.beginPath(); c.moveTo(e.a.x, e.a.y); c.lineTo(e.b.x, e.b.y); c.stroke(); }
    for (const n of N) { const f = go(n, 'f', on(n) ? 1 : .16), r = n.r * (1 + .16 * go(n, 'u', hot && n.id === lead ? 1 : 0)); c.globalAlpha = 1; shape(c, n, r + 1.4 * k); c.fillStyle = C.sheet; c.fill(); c.globalAlpha = f; shape(c, n, r); c.fillStyle = C[n.p.section] || C.muted; c.fill(); if (n.id === pick) { c.lineWidth = 2.2 * k; c.strokeStyle = C.text; shape(c, n, r + 3.4 * k); c.stroke(); } }
    // Подписи: сначала у крупных; те, которым нет места, плавно гаснут
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; const fs = 12.5, put = [], hits = b => put.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]), write = (t, x, y, col, a) => { c.globalAlpha = a; c.lineWidth = 3.5 * k; c.strokeStyle = C.sheet; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
    c.font = `500 ${fs}px ${C.font}`; const top = (S || N).filter(n => n.id === lead || n.id === pick), all = [...top, ...(S || N).filter(n => !top.includes(n))], cut = t => t.length > 22 ? t.slice(0, 21) + '…' : t;
    for (const n of all) if (on(n)) put.push([n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]); const word = n => { const t = cut(n.p.section === 'day' ? short(n.p.day) : nameOf(n.p)); if (n.t !== t || !n.tw) { n.t = t; n.tw = c.measureText(t).width; } return t; };
    const big = n => hot || mini ? 1 : Math.min(1, Math.max(0, (n.r * cam.k - (n.p.day ? 7 : 4)) / 1.2)), say = [];
    for (const n of all) { let to = on(n) ? big(n) : 0; if (to) { word(n); const y = n.y + n.r + 11 * k, W = n.tw * k / 2 + 3 * k, b = [n.x - W, y - fs * k * .62, n.x + W, y + fs * k * .62]; if (!top.includes(n) && hits(b)) to = 0; else put.push(b); } if (go(n, 'la', to) > .02) say.push(n); }
    c.font = `500 ${fs * k}px ${C.font}`; for (const n of say) write(word(n), n.x, n.y + n.r + 11 * k, C.text, n.la);
    if (pick && lead === pick || mini) { c.font = `400 ${11.5 * k}px ${C.font}`; for (const e of E) if (e.l && (!pick || e.a.id === pick || e.b.id === pick) && (!mini || pick)) { const o = e.a.id === pick ? e.b : e.a, t = e.l.kind === 'chapter' ? 'глава' : wordOf(e.l, o.p), x = (e.a.x + e.b.x) / 2, y = (e.a.y + e.b.y) / 2, W = c.measureText(t).width / 2 + 3 * k, b = [x - W, y - fs * k * .62, x + W, y + fs * k * .62]; if (!hits(b)) { put.push(b); write(t, x, y, C.muted, mini ? 1 : e.g); } } }
    c.globalAlpha = 1; return busy;
  }
  return { FORCE, data, seat, tick, settle, near, bounds, fit, css, paint };
})();
