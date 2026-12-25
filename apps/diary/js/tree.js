'use strict';
/* Древо семьи. Один человек в центре: выше — предки с братьями и сёстрами, рядом супруг со своей роднёй, ниже — дети и племянники.
 * Раскладка — блоками: у каждого блока известны края в каждом ряду, соседние блоки сдвигаются вплотную, но не налезают. */
const Tree = (() => {
  const CW = 138, CH = 70, GX = 16, GY = 52, SX = CW + GX, SY = CH + GY;
  const block = () => ({ at: new Map(), rows: new Map() });
  const put = (b, id, x, row) => { b.at.set(id, { x, row }); const r = b.rows.get(row); b.rows.set(row, r ? [Math.min(r[0], x), Math.max(r[1], x)] : [x, x]); };
  function join(b, c, dx) { for (const [id, p] of c.at) if (!b.at.has(id)) put(b, id, p.x + dx, p.row); return b; }
  /** На сколько сдвинуть c, чтобы он встал справа от b. */
  const room = (b, c, least = -1e9) => { let d = least; for (const [row, [l]] of c.rows) if (b.rows.has(row)) d = Math.max(d, b.rows.get(row)[1] + SX - l); return d === -1e9 ? 0 : d; };
  function layout(F, me) {
    const seen = new Set(), more = new Map();
    // Человек с супругами и всеми потомками
    function down(id, row, deep) {
      const b = block(); seen.add(id); put(b, id, 0, row); let x = 0;
      for (const m of F.mates(id)) if (!seen.has(m)) { seen.add(m); x += SX; put(b, m, x, row); }
      const kids = F.kids(id).filter(k => !seen.has(k)); if (kids.length && deep > 0) { const k = pack(kids.map(c => down(c, row + 1, deep - 1))); center(b, k, x / 2, kids); } else if (kids.length) more.set(id, kids.length);
      return b;
    }
    const pack = list => list.reduce((b, c) => b ? join(b, c, room(b, c)) : c, null);
    function center(b, k, mid, ids) { const xs = ids.map(i => k.at.get(i).x), c = (Math.min(...xs) + Math.max(...xs)) / 2; join(b, k, Math.max(mid - c, room(b, k))); }
    // Братья и сёстры сбоку от человека, над ними — родители
    function side(id, row, left, self) {
      const main = self || block(); if (!self) { seen.add(id); put(main, id, 0, row); }
      const sibs = F.sibs(id).filter(s => !seen.has(s)), near = row === 0; let b = main;
      if (sibs.length) { const s = pack(sibs.map(x => near ? down(x, row, 6) : lone(x, row))); b = left ? join(s, main, room(s, main)) : join(main, s, room(main, s)); }
      const up = F.parents(id).filter(p => !seen.has(p)); if (!up.length) return b;
      const xs = [id, ...sibs].map(i => b.at.get(i).x), mid = (Math.min(...xs) + Math.max(...xs)) / 2, top = couple(up, row - 1), px = up.map(i => top.at.get(i).x);
      return join(b, top, mid - (Math.min(...px) + Math.max(...px)) / 2);
    }
    const lone = (id, row) => { const b = block(); seen.add(id); put(b, id, 0, row); const m = F.mates(id).filter(x => !seen.has(x)); m.forEach((x, i) => { seen.add(x); put(b, x, SX * (i + 1), row); }); const n = F.kids(id).length; if (n) more.set(id, n); return b; };
    function couple(ids, row) { ids.forEach(i => seen.add(i)); const l = side2(ids[0], row, true); if (!ids[1]) return l; const r = side2(ids[1], row, false); return join(l, r, room(l, r)); }
    const side2 = (id, row, left) => { const b = block(); put(b, id, 0, row); return side(id, row, left, b); };

    const mates = F.mates(me); let b; seen.add(me); mates.forEach(m => seen.add(m)); const kids = [...new Set([me, ...mates].flatMap(F.kids))];
    b = side2(me, 0, true); for (const m of mates) { const r = side2(m, 0, false); join(b, r, room(b, r)); }
    const own = kids.filter(k => !seen.has(k)); if (own.length) { const k = pack(own.map(c => down(c, 1, 6))); center(b, k, (b.at.get(me).x + b.at.get(mates.at(-1) ?? me).x) / 2, own); }
    return { at: b.at, more };
  }
  /** Линии: пара — черта между карточками, дети — общая скоба от середины пары. */
  function lines(F, at) {
    const px = id => at.get(id).x, py = id => at.get(id).row * SY, out = [], done = new Set();
    for (const id of at.keys()) for (const m of F.mates(id)) if (at.has(m) && id < m) { const [a, b] = px(id) < px(m) ? [id, m] : [m, id]; out.push(`<path class="mate" d="M${px(a) + CW / 2} ${py(a)}H${px(b) - CW / 2}"/>`); }
    const groups = new Map(); for (const id of at.keys()) { const up = F.parents(id).filter(p => at.has(p)); if (up.length) { const k = up.join(); (groups.get(k) || groups.set(k, { up, kids: [] }).get(k)).kids.push(id); } }
    for (const { up, kids } of groups.values()) {
      const y0 = py(up[0]), y1 = py(kids[0]) - CH / 2, my = y1 - GY / 2 + (up.length > 1 && F.by.get(up[0]).sex !== 'm' ? 6 : 0), x0 = up.length > 1 ? (px(up[0]) + px(up[1])) / 2 : px(up[0]), xs = kids.map(px);
      if (up.length > 1 && !F.mates(up[0]).includes(up[1])) out.push(`<path class="mate" d="M${Math.min(px(up[0]), px(up[1])) + CW / 2} ${y0}H${Math.max(px(up[0]), px(up[1])) - CW / 2}"/>`);
      out.push(`<path d="M${x0} ${up.length > 1 ? y0 : y0 + CH / 2}V${my}M${Math.min(x0, ...xs)} ${my}H${Math.max(x0, ...xs)}${xs.map(x => `M${x} ${my}V${y1}`).join('')}"/>`);
    }
    // Братья и сёстры без известных родителей
    for (const id of at.keys()) if (!F.parents(id).some(p => at.has(p))) {
      const s = F.sibs(id).filter(s => at.has(s) && at.get(s).row === at.get(id).row).sort((a, b) => Math.abs(px(a) - px(id)) - Math.abs(px(b) - px(id)))[0], k = [id, s].sort().join(); if (!s || done.has(k)) continue;
      done.add(k); out.push(`<path class="sib" d="M${px(id)} ${py(id) - CH / 2}v-12H${px(s)}v12"/>`);
    }
    return out.join('');
  }
  function html(F, me, who) {
    const { at, more } = layout(F, me), xs = [...at.values()].map(p => p.x), rs = [...at.values()].map(p => p.row), box = { x: Math.min(...xs) - CW / 2, y: Math.min(...rs) * SY - CH / 2, X: Math.max(...xs) + CW / 2, Y: Math.max(...rs) * SY + CH / 2 }, focus = at.get(me);
    const cards = [...at].map(([id, p]) => { const g = F.by.get(id), t = who.get(id); return `<button type="button" class="kin ${g.sex || ''}${id === me ? ' me' : ''}" data-pick="${id}" style="left:${p.x - CW / 2}px;top:${p.row * SY - CH / 2}px;width:${CW}px;height:${CH}px"><b>${esc(id === who.self ? 'Я' : g.title)}</b><small>${esc(id === who.self ? (id === me ? '' : 'это вы') : t || '')}</small>${more.has(id) ? `<i aria-label="есть дети: ${more.get(id)}">+${more.get(id)}</i>` : ''}</button>`; }).join('');
    return { box, focus: { x: focus.x, y: 0 }, html: `<svg class="lines" style="left:${box.x}px;top:${box.y}px" width="${box.X - box.x}" height="${box.Y - box.y}" viewBox="${box.x} ${box.y} ${box.X - box.x} ${box.Y - box.y}" aria-hidden="true">${lines(F, at)}</svg>${cards}` };
  }
  return { html, layout, CW, CH };
})();
