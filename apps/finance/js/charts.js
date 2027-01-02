'use strict';
/* Графики без библиотек. Касание, мышь и стрелки клавиатуры ведут строку под графиком; те же числа всегда есть в таблице рядом. */
const Chart = (() => {
  const nice = (lo, hi) => {
    const span = Math.max(100, hi - lo), pow = 10 ** Math.floor(Math.log10(span)), step = [.2, .25, .5, 1, 2, 2.5].map(k => k * pow).find(s => span / s <= 4) || pow * 5;
    return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
  };
  function frame(box, vals, { free, axis = FinCore.fmtAxis } = {}) {
    const W = Math.max(260, box.clientWidth), H = +box.dataset.h || (Desk.on && !box.closest('.sheet') ? Math.round(Math.max(240, Math.min(400, innerHeight * .4))) : W > 700 ? 260 : 200), L = 58, B = 22, T = 8, near = free && vals.length ? [Math.min(...vals), Math.max(...vals)] : null, s = near ? near[1] - near[0] < near[1] * .02 ? nice(near[0] * .9, near[1] * 1.1) : nice(...near) : nice(Math.min(0, ...vals), Math.max(1, ...vals));
    const y = a => T + (H - T - B) * (1 - (a - s.lo) / (s.hi - s.lo)); let grid = '';
    for (let a = s.lo; a <= s.hi + 1; a += s.step) grid += `<line class="grid${Math.abs(a) < 1 && s.lo < 0 ? ' zero' : ''}" x1="${L}" x2="${W}" y1="${y(a)}" y2="${y(a)}"/><text x="${L - 6}" y="${y(a) + 4}" text-anchor="end">${axis(a)}</text>`;
    return { W, H, L, T, B, y, grid };
  }
  const svg = (f, label, body, more = '') => `<svg viewBox="0 0 ${f.W} ${f.H}" width="${f.W}" height="${f.H}" role="group" aria-label="${esc(label)}" ${more}>${body}</svg>`;

  /** Линии по месяцам или годам: точка на каждый срок. rows: [{ key, name, tick, v: [суммы] }], cls — класс каждой линии; read(row) — строка под графиком, open(key) — Enter. Величины может не быть (null): линия прерывается. free — ось не от нуля, axis(a) — подпись оси, more(key) — что добавить к строке, pick — щелчок мышью сразу открывает. Срок один — вместо линии остаётся точка. */
  function trend(box, rows, { cls, label, read, open, on, free, axis, more, pick }) {
    const f = frame(box, rows.flatMap(r => r.v).filter(a => a !== null), { free, axis }), bw = (f.W - f.L) / rows.length, at = i => (f.L + (i + .5) * bw).toFixed(1), y = a => f.y(a).toFixed(1), few = bw >= 16, skip = Math.max(1, Math.ceil(30 / bw));
    const path = n => rows.map((r, i) => r.v[n] === null ? '' : `${i && rows[i - 1].v[n] !== null ? 'L' : 'M'}${at(i)} ${y(r.v[n])}`).join(''), last = rows.length - 1;
    box.innerHTML = svg(f, label, f.grid + (cls.length === 1 && last && !free && rows.every(r => r.v[0] !== null) ? `<path class="wash ${cls[0]}" d="${path(0)}L${at(last)} ${y(0)}L${at(0)} ${y(0)}z"/>` : '') + (last ? cls.map((c, n) => `<path class="ln ${c}" d="${path(n)}"/>`).join('') : '') + rows.map((r, i) =>
      `<g class="band" role="button" tabindex="0" data-key="${esc(r.key)}" aria-label="${esc(read(r).replace(/<[^>]+>/g, ''))}"><rect class="hit" x="${(f.L + i * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${f.H}" rx="8"/><line class="vline" x1="${at(i)}" x2="${at(i)}" y1="${f.T}" y2="${f.H - f.B}"/>${r.v.map((a, n) => a === null ? '' : `<circle class="dot ${cls[n]}${few ? '' : ' far'}" cx="${at(i)}" cy="${y(a)}" r="${few ? 4 : 5}"/>`).join('')}${(last - i) % skip ? '' : `<text x="${at(i)}" y="${f.H - 6}" text-anchor="middle">${esc(r.tick)}</text>`}</g>`).join(''));
    const out = box.nextElementSibling, find = e => e.target.closest('.band');
    const show = g => { if (!g || g.classList.contains('on')) return; box.querySelectorAll('.band').forEach(b => b.classList.toggle('on', b === g)); out.innerHTML = read(rows.find(r => r.key === g.dataset.key)) + (more ? more(g.dataset.key) : ''); };
    box.onpointerover = e => show(find(e)); box.addEventListener('focusin', e => show(find(e))); box.onclick = e => { const g = find(e); show(g); if (g && pick && e.pointerType === 'mouse') open(g.dataset.key); };
    box.onkeydown = e => { const g = find(e); if (!g) return;
      if (open && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(g.dataset.key); }
      else if (/^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); const n = e.key === 'ArrowLeft' ? g.previousElementSibling : g.nextElementSibling; if (n?.classList.contains('band')) n.focus(); } };
    show([...box.querySelectorAll('.band')].find(b => b.dataset.key === on));
  }

  /** Линии. lines: [{ cls, v: [сумма | null] }] — главная последней; area — залить под ней; tick(i) — подпись под осью или ''. */
  function line(box, { lines, area, label, tick, read, on }) {
    const n = Math.max(...lines.map(l => l.v.length)), f = frame(box, lines.flatMap(l => l.v.filter(a => a !== null))), main = lines.at(-1);
    const x = i => f.L + 6 + i * (f.W - f.L - 14) / Math.max(1, n - 1), last = l => { let i = l.v.length - 1; while (i > 0 && l.v[i] === null) i--; return i; };
    const path = l => l.v.slice(0, last(l) + 1).map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${f.y(a).toFixed(1)}`).join('');
    let ticks = ''; for (let i = 0; i < n; i++) { const t = tick(i); if (t) ticks += `<text x="${Math.min(x(i), f.W - 14)}" y="${f.H - 6}" text-anchor="middle">${esc(t)}</text>`; }
    box.innerHTML = svg(f, label, f.grid + ticks + (area ? `<path class="wash ${main.cls}" d="${path(main)}L${x(last(main)).toFixed(1)} ${f.y(0)}L${x(0)} ${f.y(0)}z"/>` : '') + lines.map(l => `<path class="ln ${l.cls}" d="${path(l)}"/>`).join('')
      + `<line class="vline" y1="${f.T}" y2="${f.H - f.B}"/>` + lines.map(l => `<circle class="dot ${l.cls}" r="5"/>`).join(''), 'tabindex="0" class="scrub"');
    const el = box.firstChild, out = box.nextElementSibling, cross = el.querySelector('.vline'), dots = [...el.querySelectorAll('.dot')]; let at = -1;
    const show = i => {
      i = Math.max(0, Math.min(n - 1, i)); if (i === at) return; at = i; cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
      dots.forEach((d, k) => { const a = lines[k].v[i]; d.style.display = a === null || a === undefined ? 'none' : ''; if (a !== null && a !== undefined) { d.setAttribute('cx', x(i)); d.setAttribute('cy', f.y(a)); } });
      out.innerHTML = read(i);
    };
    const move = e => { const r = el.getBoundingClientRect(); show(Math.round(((e.clientX - r.left) * f.W / r.width - f.L - 6) / ((f.W - f.L - 14) / Math.max(1, n - 1)))); };
    el.onpointermove = move; el.onpointerdown = move;
    el.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -6, PageDown: 6, Home: -n, End: n }[e.key]; if (d) { e.preventDefault(); show(at + d); } };
    show(on ?? last(main));
  }
  /* ── График на весь экран: кнопка у заголовка карточки. Последнее нарисованное помним по подписи графика — окно обновляется вместе с экраном ── */
  const drawn = new Map(), DRAW = { trend, line }, FULL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>';
  const fullBtn = (attrs, n) => `<button type="button" class="full-b" ${attrs} title="На весь экран" aria-label="На весь экран: ${esc(n)}">${FULL}</button>`;
  /** Окно во весь экран. draw(тело) рисует содержимое — сразу, после каждой правки и при повороте. */
  function fullSheet(title, draw) {
    const s = openSheet({ title, cls: 'max', focus: 'header button', body: '' }); s.max = true; s.draw = () => draw(s.$('.sheet-body'), s); s.draw(); return s;
  }
  function open(label) {
    const src = drawn.get(label), legend = src.card?.querySelector('.legend')?.outerHTML || '';
    const s = fullSheet(src.title, body => {
      const { how, a, b } = drawn.get(label), o = how === 'trend' ? { ...b, open: b.open && (k => { s_().close(); b.open(k); }) } : a; body.innerHTML = `${legend}<div class="chart"></div><p class="hint read" aria-live="polite"></p>`;
      const box = body.querySelector('.chart'); box.dataset.h = Math.max(150, box.clientHeight); if (how === 'trend') trend(box, a, o); else line(box, o);
    }), s_ = () => s;
    s.$('.sheet-body').addEventListener('click', e => { if (e.target.closest('[data-act]')) s.close(); });      // ссылка под графиком ведёт дальше: окно больше не нужно
  }
  const withFull = how => (box, a, b) => {
    DRAW[how](box, a, b); const label = (b || a).label, card = box.closest('section,.card'); if (!card || box.closest('.max')) return;
    const hs = [...card.querySelectorAll('h3')].filter(h => h.compareDocumentPosition(box) & 4), h = hs.at(-1), name = h ? (h.firstChild?.textContent || h.textContent).trim() : '', title = name && name !== 'На графике' ? name : label; drawn.set(label, { how, a, b, card, title }); if (card.querySelector('.full-b')) return;
    let row = h?.closest('.card-head'); if (!row) { row = document.createElement('div'); row.className = 'card-head'; if (h) { h.replaceWith(row); row.append(h); } else box.before(row); }
    row.insertAdjacentHTML('beforeend', fullBtn('', title)); row.lastElementChild.onclick = () => open(label);
  };

  /** Маленькая линия без осей: ход величины рядом с её числом. */
  function spark(v, cls = '') {
    if (v.length < 2) return '';
    const lo = Math.min(...v), hi = Math.max(...v), y = a => (36 - (hi === lo ? 16 : (a - lo) / (hi - lo) * 32)).toFixed(1), d = v.map((a, i) => `${i ? 'L' : 'M'}${(i * 200 / (v.length - 1)).toFixed(1)} ${y(a)}`).join('');
    return `<svg class="spark ${cls}" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path class="wash" d="${d}L200 40L0 40z"/><path class="ln" d="${d}"/></svg>`;
  }
  return { trend: withFull('trend'), line: withFull('line'), spark, fullBtn, fullSheet };
})();
