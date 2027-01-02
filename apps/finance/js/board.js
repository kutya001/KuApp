'use strict';
/* Отчёты: единый дэшборд и вкладка «Платежи» — общие для «Моего учёта» и «Учёта компаний». Сроки, отбор и расстановка — board-core.js, сводная таблица — plan-view.js.
 * A — что даёт приложение: { key — под каким именем вид лежит в аккаунте, own() — чьи данные (у каждой компании свой отбор), rev() — номер версии данных, flat — у доходов нет вида, pr — есть проекты,
 *  reports — вкладки { id: { n, board — рисует этот файл, per, draw(box, срок) } }, dock(вкладка) — выбор срока у остальных отчётов, data(by) → { items, months, rows, miss }, name(поле, сторона, номер), open({ ids, idn, t }), cal — страница календаря, one — действие «открыть операцию»,
 *  rest(день, кошельки) → { a, sub }, line(месяцы) → остатки на конец, turn(с, по) → обороты кошельков, pays() → { list, paid, sum, got, row, field(платёж) → { k, i, p } }, cross() — настройка сводной таблицы, who(items, dims), blocks(вкладка, B) — свои карточки, warn() — предупреждение сверху }.
 * Запись: { t: in | out, d, m, k вид, i статья, p контрагент, w кошелёк, pr проект, a сумма, x номер операции }. */
const Board = (() => {
  const { AT, STEPS, unitKey, move, kName, kTick, under, path, hit, nice, th } = BoardCore;
  const FRESH = { tab: 'dash', per: 'y', at: null, from: '', to: '', t: '', f: {}, unit: 'm', type: {}, all: {}, wide: 0 }, DIM = { c: 'Вид и статья', p: 'Контрагент', w: 'Кошелёк', pr: 'Проект' }, LAB = { k: 'Вид', i: 'Статья', p: 'Контрагент', w: 'Кошелёк', pr: 'Проект' }, FD = { k: 'c', i: 'c', p: 'p', w: 'w', pr: 'pr' };
  const SIDE = { c: { out: 'Расходы', in: 'Доходы' }, p: { out: 'Кому платим — поставщики', in: 'От кого получаем — покупатели' } }, TYPES = { donut: 'Пончик', pie: 'Круг', bars: 'Полосы', cols: 'Столбцы', line: 'Линия', table: 'Таблица' };
  const IC = { donut: '<circle cx="9" cy="9" r="6.500"/><path d="M9 2.500V6M14 13l-2.500-2"/><circle cx="9" cy="9" r="2.500"/>', pie: '<circle cx="9" cy="9" r="6.500"/><path d="M9 9V2.500M9 9l5 4"/>', bars: '<path d="M3 4h12M3 9h8M3 14h5"/>', cols: '<path d="M4 15V8M9 15V3M14 15v-5"/>', line: '<path d="M2.500 13l4-5 4 3 5-7"/>', table: '<path d="M3 4h12M3 9h12M3 14h12M8 4v10"/>' };
  let A = null, S = { ...FRESH }, BOX = { st: {}, lay: {} }, raw, own, edit = null, drag = false, timed = false, nar = false, mid = false, mem = {};
  const today = () => FinCore.today(), sum = l => l.reduce((s, x) => s + x.a, 0), som = a => a / 100, full = a => planRound(a), sh = a => { const b = Math.abs(som(a)), v = som(a); return (b >= 1e6 ? (v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' млн' : b >= 1e3 ? (v / 1e3).toLocaleString('ru-RU', { maximumFractionDigits: b < 1e4 ? 1 : 0 }) + ' тыс' : Math.round(v).toLocaleString('ru-RU')).replace('-', '−'); }, pct = (a, s) => s > 0 && a > 0 ? (a / s < .01 ? '<1' : Math.round(a / s * 100)) + '%' : '', tk = a => th(som(a));
  const empty = '<p class="empty">За этот период ничего нет</p>';

  /* ── Что видит пользователь: срок, отбор, виды диаграмм, расстановка. Лежит в аккаунте и открывается так же на любом устройстве ── */
  const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {}, strs = l => Array.isArray(l) ? l.filter(v => typeof v === 'string') : [];
  function tidy(o) {
    o = obj(o); const s = { ...FRESH, tab: A.reports[o.tab] ? o.tab : 'dash', per: 'yqmac'.includes(o.per || '-') ? o.per : 'y', t: ['in', 'out'].includes(o.t) ? o.t : '', unit: 'dmqy'.includes(o.unit || '-') ? o.unit : 'm', wide: o.wide ? 1 : 0, f: {}, type: {}, all: {} }, y = today().slice(0, 4);
    s.at = AT[s.per]?.test(o.at || '') ? o.at : null; s.from = FinCore.isDate(o.from) ? o.from : y + '-01-01'; s.to = FinCore.isDate(o.to) ? o.to : today(); for (const k in DIM) { const l = strs(obj(o.f)[k]); if (l.length) s.f[k] = l; }
    for (const [k, v] of Object.entries(obj(o.type))) if (TYPES[v]) s.type[k] = v; for (const [k, v] of Object.entries(obj(o.all))) if (v) s.all[k] = 1; return s;
  }
  /** Настройка сводной таблицы обычно у каждого устройства своя; у дэшборда она едет в аккаунт вместе с видом. Ширины столбцов — нет. */
  const tblNow = () => { const l = Grid.look('cross-cross'); return Object.fromEntries([...CROSS_SET, 'views'].filter(k => l[k] !== undefined).map(k => [k, l[k]])); };
  function load() {
    let v = null; try { v = localStorage.getItem(A.key); } catch {} const me = A.own(); if (v === raw && own === me) return; raw = v; own = me; edit = null;
    try { v = JSON.parse(v); } catch { v = null; } BOX = { st: obj(v?.st), lay: obj(v?.lay), t: +v?.t || 0, tbl: v?.tbl && obj(v.tbl) }; S = tidy(BOX.st[own || '-']);
    if (BOX.tbl) {      // виды, которые это устройство хранило до аккаунта, не теряем: один раз добавляем к тем, что в аккаунте
      const look = Grid.look('cross-cross'), acc = look.acc || [], L = { ...BOX.tbl }, have = L.views || [], more = acc.includes(A.key) ? [] : (look.views || []).filter(q => !have.some(x => x.n === q.n && (x.own || '') === (q.own || ''))); if (more.length) L.views = [...have, ...more];
      if (JSON.stringify(L) !== JSON.stringify(tblNow()) || !acc.includes(A.key)) Grid.keep('cross-cross', { ...Object.fromEntries([...CROSS_SET, 'views'].map(k => [k, L[k]])), acc: [...new Set([...acc, A.key])] });
    }
  }
  /** Запомнить, если что-то поменялось. Идущий сейчас год, квартал или месяц помним как «текущий». */
  function keep() {
    const st = { ...S, at: S.at === unitKey(today(), S.per) ? null : S.at }; S.at = st.at; if (S.per !== 'c') delete st.from, delete st.to; const tbl = tblNow(), pack = o => JSON.stringify([o.st, o.lay, o.tbl]), next = { st: { ...BOX.st, [own || '-']: st }, lay: BOX.lay, tbl: BOX.tbl || Object.keys(tbl).length ? tbl : undefined };
    if (pack(next) === pack(BOX) || raw === null && JSON.stringify([st, next.lay, next.tbl]) === JSON.stringify([(({ from, to, ...o }) => o)(tidy({})), {}, undefined])) return; BOX = { ...next, t: Date.now() }; try { const v = JSON.stringify(BOX); localStorage.setItem(A.key, v); raw = v; } catch {}
  }

  /* ── Данные ── */
  function data(by = 'd') {
    const rev = A.rev() + '/' + A.own() + today(); if (mem.rev !== rev) mem = { rev }; if (mem[by]) return mem[by]; const q = A.data(by), z = { ...q, first: today(), end: today() }; if (by === 'd') for (const x of q.items) { if (x.d < z.first) z.first = x.d; if (x.d > z.end) z.end = x.d; } return mem[by] = z;
  }
  const range = (s = S) => BoardCore.range(s, today(), data().first, data().end), keys = (u, R, far) => BoardCore.keys(u, R, data().end, far), dims = () => Object.keys(DIM).filter(k => k !== 'pr' || A.pr), fdims = () => S.tab === 'pay' ? ['c', 'p'] : dims();
  const only = () => BoardCore.only(S.t, S.f), pass = (x, skip, l = dims()) => l.every(k => k === skip || hit(x, k, S.f, A.flat)), take = ([a, b], skip) => data().items.filter(x => x.d >= a && x.d <= b && (!S.t || x.t === S.t) && pass(x, skip));
  /** По дням больше чем за год не показать: точки сольются. */
  const days = () => { const [a, b] = range(); return (Date.parse(b > data().end ? data().end : b) - Date.parse(a)) / 864e5; }, unit = () => S.unit === 'd' && days() > 370 ? 'm' : S.unit;
  const group = (l, k) => { const m = new Map(); for (const x of l) m.set(x[k] || '', (m.get(x[k] || '') || 0) + x.a); return [...m].map(([id, a]) => ({ id, a })).sort((a, b) => b.a - a.a); }, name = (k, t, id) => A.name(k, t, id);
  /** Цвет закреплён за названием, а не за местом: отбор его не меняет. */
  const color = (side, k, id) => { const q = 'col' + side + k; data(); mem[q] ||= new Map(group(data().items.filter(x => x.t === side), k).slice(0, 8).map((g, i) => [g.id, i + 1])); return `var(--s${mem[q].get(id) || 0})`; };
  const bucket = (l, u, f = x => x.a) => { const m = {}; for (const x of l) { const k = unitKey(x.d, u); m[k] = (m[k] || 0) + f(x); } return m; };

  /* ── Диаграммы. Суммы подписаны прямо на них, в тысячах ── */
  const lvl = box => +(box.closest('.blk')?.dataset.h || 2), grow = (box, base) => lvl(box) === 4 ? Math.max(-70, box.clientHeight - base) : [0, -64, 0, 150][lvl(box)], btn = (a, d, html, more = '') => `<button type="button" data-act="bd" data-a="${a}" ${Object.entries(d).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${more}>${html}</button>`;
  const types = (id, list, def) => `<div class="types" role="group" aria-label="Вид диаграммы">${list.map(t => btn('type', { id, v: t }, `<svg viewBox="0 0 18 18" aria-hidden="true">${IC[t]}</svg>`, `aria-pressed="${(S.type[id] || def) === t}" title="${TYPES[t]}" aria-label="${TYPES[t]}"`)).join('')}</div>`, side9 = (ts, bw) => Math.max(0, ...ts.map(t => t.length)) * 6.6 + 3 > bw;
  /** Подписи значений: в ряд, если помещаются, иначе боком; накладывающиеся пропускаются, крупные важнее. */
  function marks(pts, turn, bottom) {
    const busy = []; let g = ''; for (const p of pts.sort((a, b) => b.a - a.a)) {
      const n = p.t.length * 6.6; for (const low of p.low ? [true, false] : [false, true]) {
        if (low && p.bar) continue; const w = turn ? 10 : n, h = turn ? n : 11, y0 = low ? p.y + 7 : p.y - 7 - h, b = [p.x - w / 2, y0, p.x + w / 2, y0 + h];
        if (b[3] > bottom || b[1] < 0 || busy.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue; busy.push(b);
        g += turn ? `<text class="v" transform="translate(${p.x + 4} ${b[3]}) rotate(-90)">${p.t}</text>` : `<text class="v" x="${p.x}" y="${b[3] - 1}" text-anchor="middle">${p.t}</text>`; break;
      }
    } return g;
  }
  const many = ks => new Set(ks.map(k => k.slice(0, 4))).size > 1, ticks = (ks, W, at, y) => { const e = Math.ceil(ks.length / (W / 46)), m = many(ks); return ks.map((k, i) => i % e ? '' : `<text x="${at(i)}" y="${y}" text-anchor="middle">${kTick(k, m)}</text>`).join(''); };
  const lines = (hi, s, l, W, y, f) => { let g = ''; for (let a = 0; a <= hi + 1e-9; a += s) g += `<line class="gl" x1="${l}" x2="${W}" y1="${y(a)}" y2="${y(a)}"/><text x="${l - 6}" y="${y(a) + 4}" text-anchor="end">${f(a)}</text>`; return g; };
  /** Строка под графиком идёт за мышью, пальцем и стрелками клавиатуры. act(i) — Enter или, если hitAct, само нажатие. */
  function scrub(box, n, show, at, act, hitAct) {
    const svg = box.firstChild, hits = [...svg.querySelectorAll('.hitb')]; let i = -1; const to = v => { v = Math.max(0, Math.min(n - 1, v)); if (v === i) return; hits[i]?.classList.remove('on'); i = v; hits[i].classList.add('on'); show(i); };
    const find = e => { const b = e.target.closest?.('.hitb'); return b ? hits.indexOf(b) : -1; }; svg.onpointerover = e => { const q = find(e); if (q >= 0) to(q); }; svg.onclick = e => { const q = find(e); if (q >= 0) { to(q); if (hitAct) act(q); } };
    svg.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key]; if (d) { e.preventDefault(); to(i + d); } else if (act && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(i); } }; to(at);
  }
  /** Линия или столбцы по времени. L: [{ n, c — цвет, v: [] }], o: { bars, axis(a) — подпись оси, mark(a) — у точки, text(a) — в строке, ops(срок) }. */
  function plot(box, ks, L, { bars, axis = sh, mark = tk, text = full, unit: k1 = 100, ops, label = '' } = {}) {
    timed = true; const W = Math.max(260, box.clientWidth), l = 54, b = 24, bw = (W - l) / ks.length, turn = side9(L.flatMap(x => x.v.map(a => a ? mark(a) : '')), bw), t = turn ? 44 : 22, H = (turn ? 246 : 222) + grow(box, turn ? 246 : 222), q = nice(Math.max(0, ...L.flatMap(x => x.v.map(a => (a || 0) / k1)))), hi = q.hi * k1, y = a => t + (H - t - b) * (1 - Math.max(0, a) / hi), x = i => l + (i + .5) * bw;
    let g = lines(hi, q.s * k1, l, W, y, axis) + ticks(ks, W, x, H - 6);
    g += L.map(r => bars ? r.v.map((a, i) => { if (!(a > 0)) return ''; const w = Math.min(28, Math.max(1, bw - 2)), h = H - b - y(a), c = Math.min(4, w / 2, h); return `<path fill="${r.c}" d="M${x(i) - w / 2} ${H - b}v${-(h - c)}q0 ${-c} ${c} ${-c}h${w - 2 * c}q${c} 0 ${c} ${c}v${h - c}z"/>`; }).join('')
      : `<path fill="none" stroke="${r.c}" stroke-width="2" stroke-linejoin="round" d="${r.v.map((a, i) => a == null ? '' : `${i && r.v[i - 1] != null ? 'L' : 'M'}${x(i)} ${y(a)}`).join('')}"/>${ks.length < 40 ? r.v.map((a, i) => a == null ? '' : `<circle cx="${x(i)}" cy="${y(a)}" r="${ks.length < 15 ? 4 : 2.5}" fill="${r.c}" stroke="var(--bd-c)" stroke-width="1.500"/>`).join('') : ''}`).join('');
    g += marks(L.flatMap(r => r.v.flatMap((a, i) => a ? [{ x: x(i), y: y(a) + (bars ? 3 : 0), t: mark(a), a, bar: bars, low: !bars && i > 0 && i < r.v.length - 1 && r.v[i - 1] > a && r.v[i + 1] > a }] : [])), turn, H - b - 1) + ks.map((k, i) => `<rect class="hitb" x="${l + i * bw}" y="0" width="${bw}" height="${H - b}"/>`).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" tabindex="0" role="img" aria-label="${esc(label)}. Стрелки — по срокам">${g}</svg>`; const out = box.nextElementSibling;
    scrub(box, ks.length, i => { out.innerHTML = `<b>${kName(ks[i])}:</b> ${L.map(r => `${L.length > 1 ? esc(r.n) + ' ' : ''}${r.v[i] == null ? '—' : text(r.v[i], i)}`).join(' · ')}${ops && L[0].v[i] ? ' ' + btn('ops', { c: ks[i], t: ops }, 'Операции', 'class="link"') : ''}`; }, ks.length - 1, ops && (i => A_.ops({ c: ks[i], t: ops })));
  }
  /** Столбцы из трёх частей: оплачено, просрочено, осталось. */
  function stack(box, ks, rows, t) {
    timed = true; const W = Math.max(260, box.clientWidth), l = 54, b = 24, bw = (W - l) / ks.length, all = rows.map(q => q.done + q.late + q.wait), turn = side9(all.map(a => a ? tk(a) : ''), bw), top = turn ? 44 : 22, H = (turn ? 246 : 222) + grow(box, turn ? 246 : 222), z = nice(Math.max(...all) / 100), hi = z.hi * 100, y = a => top + (H - top - b) * (1 - a / hi), w = Math.min(44, Math.max(2, bw - 3)), x = i => l + (i + .5) * bw, at = ks.indexOf(unitKey(today(), payUnit()));
    let g = lines(hi, z.s * 100, l, W, y, sh) + (at >= 0 ? `<rect class="nowb" x="${l + at * bw}" y="${top - 18}" width="${bw}" height="${H - b - top + 18}" rx="6"/>` : '') + ticks(ks, W, x, H - 6);
    rows.forEach((q, i) => { let a = 0; const two = ST.filter(k => q[k]).length > 1; for (const k of ST) { if (!q[k]) continue; const y1 = y(a), y0 = y(a += q[k]), h = Math.max(1.5, y1 - y0 - 2), n = tk(q[k]), fit = n.length * 6.6 + 4; g += `<rect class="p-${k}" x="${x(i) - w / 2}" y="${y0 + 1}" width="${w}" height="${h}" rx="3"/>`;
      if (two && h >= 13 && fit <= w) g += `<text class="in-${k}" x="${x(i)}" y="${y0 + 1 + h / 2 + 4}" text-anchor="middle">${n}</text>`; else if (two && h >= fit && w >= 11) g += `<text class="in-${k}" transform="translate(${x(i) + 4} ${y0 + 1 + h / 2}) rotate(-90)" text-anchor="middle">${n}</text>`; } });
    g += marks(all.flatMap((a, i) => a ? [{ x: x(i), y: y(a) + 3, t: tk(a), a, bar: 1 }] : []), turn, H - b - 1) + ks.map((k, i) => `<rect class="hitb tap" x="${l + i * bw}" y="0" width="${bw}" height="${H - b}"/>`).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" tabindex="0" role="img" aria-label="${t === 'in' ? 'Поступления' : 'Платежи'} по срокам. Стрелки — по срокам, Enter — список">${g}</svg>`; const out = box.nextElementSibling;
    scrub(box, ks.length, i => { out.innerHTML = `<b>${kName(ks[i])}:</b> ${ST.filter(k => rows[i][k]).map(k => `${SN[t][k].toLowerCase()} ${full(rows[i][k])}`).join(' · ') || 'платежей нет'}`; }, at >= 0 ? at : 0, i => A_.pays({ c: ks[i], t }), 1);
  }
  const P = (a, r) => `${75 + r * Math.cos(a)} ${75 + r * Math.sin(a)}`;
  function round(list, hole, side, k) {
    const all = sum(list), r = hole ? 44 : 0; let a0 = -Math.PI / 2; const d = g => g.rest ? '' : `data-act="bd" data-a="pick" data-k="${side}:${k}" data-v="${esc(g.id)}"`;
    return `<div class="dn"><svg viewBox="0 0 150 150" role="img" aria-label="Доли">${list.length === 1 ? `<circle cx="75" cy="75" r="70" fill="${list[0].c}"/>${hole ? `<circle cx="75" cy="75" r="${r}" fill="var(--bd-c)"/>` : ''}` : list.map(g => { const a1 = a0 + g.a / all * 2 * Math.PI, b = a1 - a0 > Math.PI ? 1 : 0, p = `M${P(a0, 70)}A70 70 0 ${b} 1 ${P(a1, 70)}L${P(a1, r)}${r ? `A${r} ${r} 0 ${b} 0 ${P(a0, r)}` : ''}z`; a0 = a1; return `<path d="${p}" fill="${g.c}" ${d(g)}><title>${esc(g.n)}: ${full(g.a)}</title></path>`; }).join('')}${hole ? `<text class="total" x="75" y="80" text-anchor="middle">${sh(all)}</text>` : ''}</svg>
      <div class="lg">${list.map(g => `<button type="button" ${d(g) || 'disabled'}><i style="background:${g.c}"></i><span>${esc(g.n)}</span><b>${sh(g.a)}</b><em>${pct(g.a, all)}</em></button>`).join('')}</div></div>`;
  }
  function colsBy(box, G, side, k) {
    const W = Math.max(260, box.clientWidth), H = 216 + grow(box, 216), l = 54, b = 40, t = 22, q = nice(Math.max(...G.map(g => g.a)) / 100), hi = q.hi * 100, y = a => t + (H - t - b) * (1 - a / hi), bw = (W - l) / G.length, fit = (n, m) => n.length > m ? n.slice(0, Math.max(1, m - 1)) + '…' : n;
    let g = lines(hi, q.s * 100, l, W, y, sh); G.forEach((e, i) => { const x = l + (i + .5) * bw, w = Math.min(34, bw - 4); g += `<rect x="${x - w / 2}" y="${y(e.a)}" width="${w}" height="${H - b - y(e.a)}" rx="3" fill="${e.c}"/><text class="v" x="${x}" y="${y(e.a) - 5}" text-anchor="middle">${tk(e.a)}</text><text x="${x}" y="${H - b + (i % 2 ? 30 : 16)}" text-anchor="middle">${esc(fit(e.n, Math.floor((i === G.length - 1 || !i ? bw * 1.05 : bw * 1.9) / 7.2)))}</text><rect class="hitb${e.rest ? '' : ' tap'}" x="${l + i * bw}" y="0" width="${bw}" height="${H - b}"/>`; });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" tabindex="0" role="img" aria-label="Столбцы. Стрелки — по столбцам, Enter — отобрать">${g}</svg>`; const out = box.nextElementSibling; scrub(box, G.length, i => { out.innerHTML = `<b>${esc(G[i].n)}:</b> ${full(G[i].a)}`; }, 0, i => { if (!G[i].rest) act({ a: 'pick', k: `${side}:${k}`, v: G[i].id }, box); }, 1);
  }
  const sect = (box, html) => { const e = document.createElement('section'); e.className = 'card'; e.innerHTML = html; box.append(e); return e; }, head = (t, small, more = '') => `<div class="hd"><h3>${t}${small ? `<small>${small}</small>` : ''}</h3>${more}</div>`, chart = '<div class="ch"></div><p class="hint read" aria-live="polite"></p>', table = (h, rows, foot = '') => `<div class="sc"><table><thead><tr>${h.map(n => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>${foot}</table></div>`;
  /** Показатель по срокам: линия, столбцы или таблица. */
  function series(box, { id, n, sub, ks, v, def = 'line', c, o = {} }) {
    const t = S.type[id] || def, text = o.text || full, e = sect(box, head(n, sub, types(id, ['line', 'cols', 'table'], def)) + (!v.some(a => a) ? empty : t === 'table' ? table(['Срок', 'Значение'], ks.map((k, i) => `<tr><th scope="row">${kName(k)}</th><td>${v[i] == null ? '—' : text(v[i], i)}</td></tr>`).join('')) : chart)), ch = e.querySelector('.ch'); if (ch) plot(ch, ks, [{ n: '', c, v }], { bars: t === 'cols', label: n, ...o });
  }

  /* ── Карточки дэшборда ── */
  const CARDS = [['out', 'k', 'Расходы по видам', 'donut'], ['out', 'i', 'Расходы по статьям', 'bars'], ['in', 'p', 'От кого доходы', 'bars'], ['out', 'p', 'Кому платили', 'bars'], ['in', 'i', 'Доходы по статьям', 'donut'], ['out', 'w', 'Из каких кошельков', 'pie'], ['out', 'pr', 'Расходы по проектам', 'donut'], ['in', 'pr', 'Доходы по проектам', 'cols']];
  const PER = { d: 'день', m: 'месяц', q: 'квартал', y: 'год' };
  function card(box, [side, k, title, def]) {
    const id = side + k, R = range(), D = FD[k], F = S.f[D] || [], l = take(R, D).filter(x => x.t === side && (k !== 'i' || !F.length || F.some(v => under(path(x, 'c', A.flat), v) || under(v, A.flat && side === 'in' ? 'in' : `${side}|${x.k}`)))), have = new Set(l.map(x => x[k] || '')), sel = F.length ? [...new Set(l.filter(x => hit(x, D, S.f, A.flat)).map(x => x[k] || ''))] : [], on = sel.length < have.size ? sel : [];
    const G = group(l, k).filter(g => g.a > 0).map(g => ({ ...g, n: name(k, side, g.id), c: color(side, k, g.id) })), all = sum(G), t = S.type[id] || def, n = [0, 4, 6, 12, 1e3][lvl(box)], one = `${side}:${k}`, cut = () => { const m = G.filter(g => g.c !== 'var(--s0)').slice(0, Math.min(n, 8)), r = G.filter(g => !m.includes(g)); return r.length ? [...m, { id: '', n: 'Остальные', rest: 1, a: sum(r), c: 'var(--s0)' }] : m; }, G2 = on.length ? G.filter(g => on.includes(g.id)) : G; let body = chart;
    if (t === 'donut' || t === 'pie') body = round(cut(), t === 'donut', side, k);
    else if (t === 'bars') { const v = S.all[id] ? G : G.slice(0, n); body = `<div class="hb">${v.map(g => btn('pick', { k: one, v: g.id }, `<span class="n">${esc(g.n)}</span><b>${full(g.a)}</b><em>${pct(g.a, all)}</em><span class="br"><i style="width:${Math.max(1, g.a / G[0].a * 100)}%;background:${g.c}"></i></span>`)).join('')}</div>${G.length > n ? btn('all', { id }, S.all[id] ? 'Свернуть' : 'Ещё ' + (G.length - n), 'class="link"') : ''}`; }
    else if (t === 'table') body = table([LAB[k], 'Сумма', 'Доля'], G.map(g => `<tr><th scope="row">${btn('pick', { k: one, v: g.id }, esc(g.n), 'class="link"')}</th><td>${full(g.a)}</td><td>${pct(g.a, all)}</td></tr>`).join(''), `<tfoot><tr><th scope="row">Всего</th><td>${full(all)}</td><td></td></tr></tfoot>`);
    else if (t === 'line') body += `<p class="leg">${G2.slice(0, lvl(box) === 4 ? 8 : 4).map(g => `<span><i style="background:${g.c}"></i>${esc(g.n)}</span>`).join('')}</p>`;
    const e = sect(box, head(title, full(all) + (on.length ? ' · выбрано: ' + esc(on.map(v => name(k, side, v)).join(', ')) : ''), types(id, Object.keys(TYPES), def)) + (G.length ? body : empty)); e.dataset.card = id;
    if (on.length) for (const b of e.querySelectorAll('button[data-a=pick]')) b.classList.toggle('dim', !on.includes(b.dataset.v)); for (const b of e.querySelectorAll('button[data-a=pick]')) b.setAttribute('aria-pressed', on.includes(b.dataset.v));
    const c = e.querySelector('.ch'); if (!c) return; if (t === 'cols') return colsBy(c, cut(), side, k); const u = unit(), ks = keys(u, R); plot(c, ks, G2.slice(0, lvl(e) === 4 ? 8 : 4).map(g => { const m = bucket(l.filter(x => (x[k] || '') === g.id), u); return { n: g.n, c: g.c, v: ks.map(q => m[q] || 0) }; }), { label: title });
  }
  function trend(box, side) { const R = range(), l = take(R).filter(x => x.t === side), u = unit(), ks = keys(u, R), m = bucket(l, u), all = sum(l); series(box, { id: 't' + side, n: side === 'in' ? 'Доходы' : 'Расходы', sub: `${full(all)} · в среднем ${sh(all / ks.length)} за ${PER[u]}`, ks, v: ks.map(k => m[k] || 0), c: `var(--${side === 'in' ? 'inc' : 'exp'})`, o: { ops: side } }); }
  const num = (id, n, v, sm, cls = '') => ({ id, n, w: 3, num: 1, go: b => sect(b, `<dl class="nm"><dt>${n}</dt><dd class="${cls}">${v}</dd><small>${sm || ''}</small></dl>`) });
  const delta = (a, b) => { if (!b) return a ? 'раньше не было' : ''; const p = Math.round((a - b) / Math.abs(b) * 100); return p ? `${p > 0 ? '+' : '−'}${Math.abs(p).toLocaleString('ru-RU')}% к прошлому` : 'как раньше'; };
  /** Сводная таблица под тем же отбором, что и весь дэшборд. */
  function pivot(box) {
    const C = { ...A.cross(), id: 'cross' }, [a, b] = range(), m0 = a.slice(0, 7), m1 = b.slice(0, 7), whole = S.per !== 'c' || a.endsWith('-01') && b === PlanCore.lastDay(m1), part = !!S.t || dims().some(k => S.f[k]?.length), T = crossState(C), F = { per: S.per === 'a' ? '' : `@${S.per}:${S.per === 'c' ? a + ':' + b : S.at || ''}`, t: S.t, f: S.f }, was = JSON.stringify(T.F); if (was !== JSON.stringify(F)) { crossClean(T); T.left = null; } T.F = JSON.parse(JSON.stringify(F));
    crossTable(box, { ...C, id: 'cross', title: 'Сводная таблица', by: [['d', 'По дате оплаты'], ['m', 'По начислению']], from: 1, tail: 1, label: 'Доходы и расходы по месяцам', bar: false, apply, text: () => perText_(), build({ by, dims: l, sort, only: o }) {
      const q = data(by), at = m => m >= m0 && m <= m1, items = q.items.filter(x => at(x.m) && (whole || by !== 'd' || x.d >= a && x.d <= b) && (!S.t || x.t === S.t) && pass(x)); let months = q.months.filter(at); if (!months.length) months = [m0]; const rows = q.rows && whole && !part ? q.rows.filter(r => at(r.m)) : null;
      return { months, items, lines: PlanCore.pivot(A.who(items, l), l, rows?.length ? rows : null, C.name, { sort: sort(months), only: o || only() }) };
    } });
  }
  /** Сохранённый вид таблицы приносит и свой отбор — он становится отбором дэшборда. Виды прошлых версий хранили его по-другому. */
  function apply(F) {
    const old = F.per || '', p = old.startsWith('@') ? old.slice(1).split(':') : null, f = {}, put = (d, v) => { (f[d] ||= []).includes(v) || f[d].push(v); };
    if (p) { S.per = AT[p[0]] || p[0] === 'c' ? p[0] : 'y'; if (S.per === 'c') [S.from, S.to] = [p[1], p[2]]; else S.at = p[1] || null; } else if (old) { const r = PlanCore.range(old, today()); S.per = 'c'; S.from = r.from ? r.from + '-01' : data().first; S.to = r.to ? PlanCore.lastDay(r.to) : today(); if (old === 'year' || old === 'prev') { S.per = 'y'; S.at = old === 'year' ? null : r.from.slice(0, 4); } } else S.per = 'a';
    for (const [k, l] of Object.entries(F.f || {})) for (const v of l) {
      if (k === 'c' || k === 'w' || k === 'pr' || k === 'p' && v.includes('|')) { if (DIM[k]) put(k, v); continue; }
      const [t, id] = v.includes('/') ? v.split('/') : ['', v], fld = { g: 'k', art: 'i' }[k] || k;      // прежний отбор: вид, статья и контрагент по номеру
      for (const x of data().items) { const who = fld === 'p' || fld === 'k' && A.flat && x.t === 'in'; if ((!t || x.t === t) && ((who ? x.p : x[fld]) || '') === id) put(who ? 'p' : 'c', who ? path(x, 'p') : fld === 'k' ? `${x.t}|${BoardCore.part(x.k)}` : path(x, 'c', A.flat)); }
    }
    S.f = f; S.t = F.t || ''; S.unit = S.per === 'm' ? 'd' : S.per === 'a' ? 'q' : 'm';
  }
  function big(box, t, n) {
    const q = take(range()).filter(x => x.t === t).sort((a, c) => c.a - a.a).slice(0, [0, 4, 7, 15, 200][lvl(box)]);
    sect(box, head(n) + (q.length ? table(['Статья', 'Контрагент', 'Дата', 'Сумма'], q.map(x => `<tr><th scope="row"><button type="button" class="link" data-act="${A.one}" data-id="${esc(x.x)}">${esc(name('i', t, x.i))}</button></th><td class="l">${x.p ? esc(name('p', t, x.p)) : ''}</td><td>${dateRu(x.d)}</td><td>${full(x.a)}</td></tr>`).join('')) : empty));
  }
  function dash() {
    const R = range(), l = take(R), of = (q, t) => sum(q.filter(x => x.t === t)), inc = of(l, 'in'), exp = of(l, 'out'), b = BoardCore.before(S, today(), data().first), W = b && take(b), net = inc - exp, rest = A.rest(R[1], S.f.w || null);
    return [num('kin', 'Доходы', full(inc), W ? delta(inc, of(W, 'in')) : ''), num('kout', 'Расходы', full(exp), W ? delta(exp, of(W, 'out')) : ''), num('knet', 'Разница', full(net), inc > 0 ? net >= 0 ? `осталось ${Math.round(net / inc * 100)}% дохода` : 'расходы больше доходов' : '', net < 0 ? 'bad' : ''), num('krest', 'Остаток на конец', full(rest.a), rest.sub, rest.a < 0 ? 'bad' : ''),
      ...CARDS.filter(c => c[1] !== 'pr' || A.pr).map(c => ({ id: 'c' + c[0] + c[1], n: c[2], t: c[0], w: c[1] === 'pr' ? 6 : 4, go: b => card(b, c) })),
      { id: 'tin', n: 'График доходов', t: 'in', w: 6, go: b => trend(b, 'in') }, { id: 'tout', n: 'График расходов', t: 'out', w: 6, go: b => trend(b, 'out') },
      { id: 'pout', n: 'Платежи по календарю', t: 'out', w: 6, min: 4, flat: 1, go: b => payTop(b, 'out') }, { id: 'pin', n: 'Поступления по календарю', t: 'in', w: 6, min: 4, flat: 1, go: b => payTop(b, 'in') }, { id: 'cout', n: 'График «Надо заплатить»', t: 'out', w: 6, go: b => payCard(b, 'out', 1) }, { id: 'cin', n: 'График «Должны получить»', t: 'in', w: 6, go: b => payCard(b, 'in', 1) },
      { id: 'mat', n: 'Сводная таблица', w: 12, min: 6, flat: 1, go: pivot }, { id: 'bout', n: 'Самые крупные расходы', t: 'out', w: 6, min: 4, go: b => big(b, 'out', 'Самые крупные расходы') }, { id: 'bin', n: 'Самые крупные доходы', t: 'in', w: 6, min: 4, go: b => big(b, 'in', 'Самые крупные доходы') },
      { id: 'line', n: 'Остаток по месяцам', w: 6, spare: 1, go: rests }, { id: 'turn', n: 'Кошельки: было и стало', w: 6, min: 4, spare: 1, flat: 1, go: b => { const q = A.turn(...R).filter(r => !S.f.w || S.f.w.includes(r.id)); sect(b, head('Кошельки: было и стало', A.pr ? 'в валюте кошелька' : '') + (q.length ? table(['Кошелёк', 'Было', 'Пришло', 'Ушло', 'Переводы', 'Стало'], q.map(r => `<tr><th scope="row">${esc(r.n)}</th>${[r.was, r.in, r.out, r.move, r.now].map(a => `<td>${Math.round(a / 100) ? full(a) : '—'}</td>`).join('')}</tr>`).join('')) : empty)); } }, ...(A.blocks?.('dash', api) || [])];
  }
  function rests(box) { const u = unit() === 'd' ? 'm' : unit(), ks = keys(u, range()), v = A.line(ks.map(k => BoardCore.range({ per: u, at: k }, today(), data().first)[1]), S.f.w || null); series(box, { id: 'line', n: 'Остаток по месяцам', sub: 'на конец каждого срока', ks, v, c: 'var(--accent)' }); }

  const plans = () => { data(); return mem.plans ||= A.pays(); };

  /* ── Платежи: что надо заплатить и получить, что уже прошло ── */
  const ST = ['done', 'late', 'wait'], SG = { done: '✓', late: '!', wait: '○' }, SN = { out: { done: 'Оплачено', late: 'Просрочено', wait: 'Осталось' }, in: { done: 'Пришло', late: 'Не пришло в срок', wait: 'Ждём' } }, PD = ['c', 'p'];
  const payUnit = () => unit() === 'd' && S.per !== 'm' && days() > 92 ? 'm' : unit();
  function pays() {      // со сроком раньше начала — только просроченное
    const R = range(), b = S.per === 'a' ? today().slice(0, 4) + '-12-31' : R[1], k = 'pay' + R[0] + b; data(); if (mem[k]) return mem[k]; const q = plans(), cm = today().slice(0, 7), a = S.per === 'a' ? q.list.reduce((m, r) => r.m < m ? r.m : m, R[0].slice(0, 7)) + '-01' : R[0], back = Math.max(6, a.slice(0, 7) < cm ? PlanCore.span(a.slice(0, 7), cm).length : 0);
    const all = PlanCore.agenda(q.list, { now: today(), to: b > today() ? b : today(), paid: q.paid, back }).map(e => ({ e, t: PlanCore.side(e.r), id: e.r.id, n: e.r.n, d: e.d, a: e.paid ? q.got(e.paid) : q.sum(e.r), st: e.paid ? 'done' : e.late ? 'late' : 'wait', ...q.field(e.r) })); return mem[k] = { R: [a, b], in: all.filter(x => x.d >= a && x.d <= b), old: all.filter(x => x.d < a && x.st === 'late') };
  }
  const pfit = skip => x => (!S.t || x.t === S.t) && pass(x, skip, PD), ptake = skip => pays().in.filter(pfit(skip)), split = l => Object.fromEntries(ST.map(q => [q, sum(l.filter(x => x.st === q))])), noPlans = () => !plans().list.length;
  const none = t => `<p class="empty">${noPlans() ? `Постоянных ${t === 'in' ? 'поступлений' : 'платежей'} пока нет. ` + btn('cal', {}, 'Открыть календарь', 'class="link"') : 'За этот период ничего нет'}</p>`;
  const tri = (l, t, old) => { const q = split(l), all = sum(l); return `<div class="tri">${ST.map(k => btn('payst', { v: k, t }, `<span class="dt"><i class="sq b-${k}">${SG[k]}</i>${SN[t][k]}</span><b>${full(q[k])}</b><small>${k === 'late' && old ? `и ${full(old)} раньше` : pct(q[k], all) || '0%'}</small>`)).join('')}</div>`; };
  function payTop(box, t) { const l = ptake().filter(x => x.t === t), old = sum(pays().old.filter(x => x.t === t && pfit()(x))); sect(box, head(t === 'in' ? 'Поступления по календарю' : 'Платежи по календарю', full(sum(l)) + ' за период') + (noPlans() ? none(t) : tri(l, t, old))); }
  function payCard(box, t, brief) {
    const l = ptake().filter(x => x.t === t), all = sum(l), q = split(l), u = payUnit(), ks = keys(u, pays().R, 1), m = Object.fromEntries(ks.map(k => [k, []])); for (const x of l) m[unitKey(x.d, u)]?.push(x);
    const e = sect(box, head(t === 'in' ? 'Должны получить' : 'Надо заплатить', full(all) + ' за период') + (all ? `<div class="prog">${ST.filter(k => q[k]).map(k => `<i class="b-${k}" style="flex:${q[k]}"></i>`).join('')}</div>${brief ? `<p class="leg">${ST.map(k => `<span><i class="sq b-${k}">${SG[k]}</i>${SN[t][k]}</span>`).join('')}</p>` : tri(l, t, 0)}${chart}` : none(t))); if (all) stack(e.querySelector('.ch'), ks, ks.map(k => split(m[k])), t);
  }
  const worst = l => l.some(x => x.st === 'late') ? 'late' : l.some(x => x.st === 'wait') ? 'wait' : 'done';
  function pgrid(box) {
    const L = ptake(), R = pays().R, sides = ['out', 'in'].filter(t => !only() || only() === t); if (!L.length) return sect(box, head(S.per === 'm' ? 'Календарь' : 'Кому и когда') + none('out'));
    if (S.per === 'm') { const a = R[0], lead = (new Date(a + 'T12:00:00Z').getUTCDay() + 6) % 7; return sect(box, head('Календарь', 'Минус — заплатить, плюс — получить. Суммы в тысячах') + `<div class="pcal">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => `<span class="wd">${d}</span>`).join('')}${'<span></span>'.repeat(lead)}${keys('d', R, 1).map((d, i) => `<div class="pd${d === today() ? ' td' : ''}"><b>${i + 1}</b>${L.filter(x => x.d === d).map(x => btn('pays', { c: d, t: x.t, id: x.id }, `<span>${SG[x.st]} ${x.t === 'in' ? '+' : '−'}${tk(x.a)}</span><em>${esc(x.n)}</em>`, `class="pb b-${x.st}" aria-label="${esc(x.n)}: ${SN[x.t][x.st].toLowerCase()}, ${full(x.a)}"`)).join('')}</div>`).join('')}</div>`); }
    const u = payUnit() === 'd' ? 'm' : payUnit(), ks = keys(u, R, 1), y = many(ks), now = unitKey(today(), u), cell = (c, k, t, id, n) => `<td>${c.length ? btn('pays', { c: k, t, id }, `${SG[worst(c)]} ${tk(sum(c))}`, `class="cl b-${worst(c)}" aria-label="${esc(n)}, ${kName(k)}: ${SN[t][worst(c)].toLowerCase()}, ${full(sum(c))}"`) : ''}</td>`;
    const e = sect(box, head('Кому и когда', '✓ прошло, ! просрочено, ○ ещё впереди. Суммы в тысячах') + `<div class="sc"><table class="pgr"><thead><tr><th scope="col">Платёж</th>${ks.map(k => `<th scope="col" class="${k === now ? 'td' : ''}">${u === 'm' ? kTick(k) + (y ? ' ' + k.slice(2, 4) : '') : kTick(k, y)}</th>`).join('')}<th scope="col">Всего</th></tr></thead><tbody>${sides.map(t => { const q = L.filter(x => x.t === t); return q.length ? `<tr class="t"><th scope="row">${t === 'in' ? 'Получить' : 'Заплатить'}</th>${ks.map(k => `<td>${tk(sum(q.filter(x => unitKey(x.d, u) === k)))}</td>`).join('')}<td>${tk(sum(q))}</td></tr>` + [...new Set(q.map(x => x.id))].map(id => { const z = q.filter(x => x.id === id); return `<tr><th scope="row">${esc(z[0].n)}</th>${ks.map(k => cell(z.filter(x => unitKey(x.d, u) === k), k, t, id, z[0].n)).join('')}<td>${tk(sum(z))}</td></tr>`; }).join('') : ''; }).join('')}</tbody></table></div>`), sc = e.querySelector('.sc'), th1 = sc.querySelector('th.td'); if (th1) sc.scrollLeft = th1.offsetLeft - sc.querySelector('th').offsetWidth - 70;
  }
  function due(box, t) { const q = [...pays().old, ...pays().in.filter(x => x.st !== 'done')].filter(x => x.t === t && pfit()(x)).sort((a, b) => a.d < b.d ? -1 : 1).slice(0, [0, 4, 7, 20, 200][lvl(box)]); sect(box, head(t === 'in' ? 'Кто должен заплатить вам' : 'Что оплатить дальше', 'Просроченное видно всегда, даже из прошлых месяцев') + (q.length ? `<div class="sc">${q.map(x => plans().row(x.e)).join('')}</div>` : noPlans() ? none(t) : '<p class="empty">Всё закрыто</p>')); }
  const payBlocks = () => [{ id: 'cout', n: 'Надо заплатить', t: 'out', w: 6, min: 4, go: b => payCard(b, 'out') }, { id: 'cin', n: 'Должны получить', t: 'in', w: 6, min: 4, go: b => payCard(b, 'in') }, { id: 'grid', n: S.per === 'm' ? 'Календарь' : 'Кому и когда', w: 12, min: 8, flat: S.per === 'm', go: pgrid }, { id: 'dout', n: 'Что оплатить дальше', t: 'out', w: 6, min: 4, go: b => due(b, 'out') }, { id: 'din', n: 'Кто должен заплатить вам', t: 'in', w: 6, min: 4, go: b => due(b, 'in') }];
  /** Окно со списком платежей. Отметили оплату — список обновляется сам. */
  function paySheet(title, get) { const s = openSheet({ title, cls: 'nar bd-pay', body: '<div class="pl-b"></div>' }); s.draw = () => { const l = get(); s.$('.pl-b').innerHTML = `<p class="hint">${l.length ? `${payWord(l.length)}, сумма ${full(sum(l))}` : 'Ничего нет'}</p>${l.map(x => plans().row(x.e)).join('')}`; }; s.draw(); }

  /* ── Расстановка: порядок, ширина, высота, что убрано — своя у каждой вкладки ── */
  const lay = () => obj(BOX.lay[S.tab]), setLay = f => { const L = JSON.parse(JSON.stringify(lay())); f(L); BOX = { ...BOX, lay: { ...BOX.lay, [S.tab]: L } }; }, bare = () => S.tab === 'dash' ? dash() : S.tab === 'pay' ? payBlocks() : A.blocks(S.tab, api), blocks = () => BoardCore.arrange(bare(), lay());
  function place(box) {
    const all = blocks(), t = S.tab === 'fuel' ? '' : only(), wide = !nar && box.clientWidth >= 2200, V = all.filter(b => !b.off && (edit || !b.t || !t || b.t === t)).map(b => ({ ...b, sp: nar ? b.pw : mid && !b.num ? Math.max(6, b.cw) : wide && !b.mine && b.w === 4 ? 2 : b.cw }));
    if (t && !edit && !nar) { let n = 0; V.forEach((b, i) => { n += b.sp; const nx = V[i + 1]?.sp; if (!nx || n + nx > 12) { b.sp += 12 - n; n = 0; } else if (n >= 12) n = 0; }); }      // показана одна сторона — ряды растягиваем, чтобы не было дыр
    for (const b of V) {
      const e = document.createElement('div'); e.className = 'blk'; e.dataset.id = b.id; e.dataset.h = b.h; e.style.cssText = `grid-column:span ${b.sp};${b.h === 2 ? '' : `--sh:${b.h === 1 ? 170 : 760}px;--dn:${b.h === 1 ? 110 : 220}px`}`; box.append(e); if (edit) e.insertAdjacentHTML('beforeend', bar(b)); let z = e; if (edit) { z = document.createElement('div'); z.className = 'in'; z.inert = true; e.append(z); } b.go(z); if (!edit && b.id !== 'mat') { const hd = z.querySelector('.hd'), t = hd?.querySelector('.types'); if (hd && z.querySelector('.ch,.dn,.hb,.sc,.pcal')) (t ? t.insertAdjacentHTML.bind(t, 'beforebegin') : hd.insertAdjacentHTML.bind(hd, 'beforeend'))(Chart.fullBtn(`data-act="bd" data-a="full" data-v="${b.id}"`, b.n)); } if (edit && (!nar || b.num || !b.flat)) e.insertAdjacentHTML('beforeend', '<i class="rs" title="Потяните, чтобы изменить размер"></i>');
    }
    if (edit) { const off = all.filter(b => b.off); $('bd-tray').innerHTML = off.length ? `<span>Убрано:</span>${off.map(b => btn('back', { v: b.id }, '+ ' + b.n, 'class="chip"')).join('')}` : ''; }
  }
  /** Одна карточка на весь экран: срок, отбор и вид диаграммы меняются прямо там и остаются на дэшборде. */
  function full1(id) {
    const find = () => bare().find(b => b.id === id); let b = find();
    Chart.fullSheet(b.n, (body, s) => {
      b = find() || b; s.$('h2').textContent = b.n; body.innerHTML = `<div class="bd"><div class="isle bd-f">${filters().replace(/id="bd-/g, 'id="bx-')}</div><div class="bd-t">${units()}</div><div class="blk" data-id="${id}" data-h="4"></div></div>`; const w = body.firstChild, z = w.lastChild; w.classList.toggle('nr', body.clientWidth <= 720);
      timed = false; b.go(z); if (!timed) { w.children[1].hidden = true; z.innerHTML = ''; b.go(z); } dates(w, 'bx-');
    });
  }
  /** Закрыть окна выбора, но не график на весь экран под ними. */
  const shut = () => { while (sheets.length && !sheets.at(-1).max) sheets.at(-1).close(); };
  const bar = b => {
    const bt = (a, d, s, l, no) => btn(a, { v: b.id, d }, s, `aria-label="${esc(l)}: ${esc(b.n)}" title="${esc(l)}" ${no ? 'disabled' : ''}`), wn = nar ? { 1: '½', 2: 'вся' }[b.pw] : { 2: '⅙', 3: '¼', 4: '⅓', 6: '½', 8: '⅔', 9: '¾', 12: 'вся' }[b.cw];
    return `<div class="ed"><div class="e1"><span class="grip" title="Перетащить">⠿</span><b>${esc(b.n)}</b>${bt('off', 0, '✕', 'Убрать')}</div><div class="e2"><span>${bt('mv', -1, nar ? '↑' : '←', 'Раньше')}${bt('mv', 1, nar ? '↓' : '→', 'Позже')}</span>${!nar || b.num ? `<span>${bt('wd', -1, '−', 'Уже', nar ? b.pw === 1 : b.cw <= b.min)}<em>ширина ${wn}</em>${bt('wd', 1, '+', 'Шире', nar ? b.pw === 2 : b.cw === 12)}</span>` : ''}${b.num || b.flat ? '' : `<span>${bt('ht', -1, '−', 'Ниже', b.h === 1)}<em>высота ${b.h}</em>${bt('ht', 1, '+', 'Выше', b.h === 3)}</span>`}</div></div>`;
  };
  const reorder = ids => setLay(L => { let i = 0; L.o = blocks().map(b => b.id).map(id => ids.includes(id) ? ids[i++] : id); }), resize = (id, f) => { const b = blocks().find(x => x.id === id); setLay(L => f(b, L)); }, put = (L, k, id, v) => { (L[k] ||= {})[id] = v; };
  /* Перетаскивание меняет порядок показа, сами узлы не двигаются — иначе на телефоне палец «теряет» карточку */
  function grab(e) {
    const g = edit && e.target.closest('.grip,.rs'); if (!g || e.button) return; e.preventDefault(); const el = g.closest('.blk'), grid = el.parentNode, main = $('main'), id = el.dataset.id, N = [...grid.children], b = blocks().find(x => x.id === id), rs = g.classList.contains('rs'), x0 = e.clientX, y0 = e.clientY + main.scrollTop, sw = el.offsetWidth, h0 = el.offsetHeight, cw = (grid.clientWidth + 12) / (nar ? 2 : 12); let px = x0, py = e.clientY, last = null, nw = nar ? b.pw : b.cw, nh = b.h; drag = true; N.forEach((n, i) => { n.style.order = i; }); el.classList.add(rs ? 'sizing' : 'drag');
    const over = () => { const t = document.elementFromPoint(px, py)?.closest('.blk'); if (!t || t === el) { last = null; return; } if (t === last) return; last = t; const s = [...N].sort((a, c) => a.style.order - c.style.order), j = s.indexOf(t); s.splice(s.indexOf(el), 1); s.splice(j, 0, el); s.forEach((n, k) => { n.style.order = k; }); };
    const tick = () => { if (!drag) return; const r = main.getBoundingClientRect(), v = py < r.top + 100 ? -12 : py > r.bottom - (nar ? 130 : 60) ? 12 : 0; if (v) { main.scrollTop += v; if (rs) size(); else over(); } requestAnimationFrame(tick); };
    const size = () => { const want = (sw + px - x0 + 12) / cw, q = nar ? b.num ? [1, 2] : [2] : STEPS.filter(x => x >= b.min), dy = py + main.scrollTop - y0; nw = q.reduce((a, c) => Math.abs(c - want) < Math.abs(a - want) ? c : a); if (!b.num && !b.flat) nh = Math.max(1, Math.min(3, b.h + Math.round(dy / 90))); el.style.gridColumn = 'span ' + nw; el.style.minHeight = Math.max(120, h0 + (nh - b.h) * 90) + 'px'; };
    const mv = v => { if (v.pointerId !== e.pointerId) return; px = v.clientX; py = v.clientY; if (rs) size(); else over(); };
    const end = v => { if (v.pointerId !== e.pointerId) return; drag = false; removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (v.type === 'pointerup') { if (rs) setLay(L => { put(L, nar ? 'p' : 'w', id, nw); if (!b.num && !b.flat) put(L, 'h', id, nh); }); else reorder([...N].sort((a, c) => a.style.order - c.style.order).map(n => n.dataset.id)); } refresh(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end); tick();
  }

  /* ── Срок и отбор ── */
  const perText_ = () => S.per === 'c' ? kName(range()[0]) + ' – ' + kName(range()[1]) : BoardCore.perName(S, today()), tail = (v, d) => { const q = v.split('|'), t = q[0]; if (d === 'c' || d === 'p') return q.length === 1 ? SIDE[d][t] : d === 'p' ? name('p', t, q[1]) : q.length === 3 || A.flat && t === 'in' ? name('i', t, q.at(-1)) : name('k', t, q[1]); return name(d, 'out', v); };
  function filters() {
    const R = range(), at = S.at || unitKey(today(), S.per), lim = S.tab === 'pay' ? FinCore.addMonths(today().slice(0, 7), 24) + '-28' : data().end, step = (v, no, l) => btn('go', { v }, ic(v < 0 ? 'back' : 'next'), `class="icon-btn" aria-label="${l}" ${no ? 'disabled' : ''}`), rg = n => range({ ...S, at: move(S.per, at, n) }), f = S.tab === 'fuel' ? [] : fdims(), n = f.reduce((s, k) => s + (S.f[k]?.length || 0), 0);
    return `<div class="seg" role="group" aria-label="Срок">${[['y', 'Год'], ['q', 'Квартал'], ['m', 'Месяц'], ['a', 'Всё'], ['c', 'Даты']].map(([v, t]) => btn('per', { v }, t, `aria-pressed="${S.per === v}"`)).join('')}</div>${S.per === 'c' ? `<div class="dates"><input type="date" id="bd-from" aria-label="С какого дня" value="${R[0]}"><span>—</span><input type="date" id="bd-to" aria-label="По какой день" value="${R[1]}"></div>` : S.per === 'a' ? '' : `<div class="step">${step(-1, rg(-1)[1] < data().first, 'Раньше')}<b aria-live="polite">${perText_()}</b>${step(1, rg(1)[0] > lim, 'Позже')}</div>`}${S.tab === 'fuel' ? '' : `<div class="seg" role="group" aria-label="Доходы или расходы">${[['', 'Всё'], ['in', 'Доходы'], ['out', 'Расходы']].map(([v, t]) => btn('side', { v }, t, `aria-pressed="${S.t === v}"`)).join('')}</div>${btn('allf', {}, `${ic('filter')}<span>Фильтры${n ? ': ' + n : ''}</span>`, `class="chip ph${n ? ' sel' : ''}"`)}${f.map(k => { const l = S.f[k] || []; return btn('dim', { v: k }, `<span>${DIM[k]}${l.length ? ': ' + (l.length > 1 ? l.length : esc(tail(l[0], k))) : ''}</span>${ic('down')}`, `class="chip pc${l.length ? ' sel' : ''}"`); }).join('')}${S.t || n ? btn('reset', {}, 'Сбросить', 'class="link"') : ''}`}`;
  }
  const units = () => `<span>По срокам</span><div class="seg" role="group" aria-label="Шаг графиков">${[['d', 'Дни'], ['m', 'Месяцы'], ['q', 'Кварталы'], ['y', 'Годы']].map(([v, n]) => btn('unit', { v }, n, `aria-pressed="${unit() === v}" ${v === 'd' && (S.tab === 'fuel' || days() > 370) ? 'disabled' : ''}`)).join('')}</div>`;
  const tools = () => edit ? `<p>Перетащите карточку за ⠿, тяните за угол, чтобы изменить размер.</p>${btn('edreset', {}, 'Как было вначале', 'class="chip"')}${btn('edno', {}, 'Отменить', 'class="chip"')}${btn('edok', {}, 'Готово', 'class="chip sel"')}<div id="bd-tray"></div>` : `${units()}${btn('ed', {}, 'Настроить вид', 'class="chip"')}`;
  /** Дерево выбора: отметка на ветке берёт всё, что под ней; частично выбранная ветка — с чертой. */
  function tree(d) {
    const pay = S.tab === 'pay', all = (pay ? [...pays().in, ...pays().old] : data().items).filter(x => !S.t || x.t === S.t), now = pay ? ptake(d) : take(range(), d), amt = {}, leaf = new Set(all.map(x => path(x, d, A.flat))); for (const v of S.f[d] || []) if (![...leaf].some(p => under(p, v)) && (!S.t || under(v, S.t))) leaf.add(v);
    for (const x of now) { const q = path(x, d, A.flat).split('|'); q.forEach((_, i) => { const v = q.slice(0, i + 1).join('|'); amt[v] = (amt[v] || 0) + x.a; }); }
    const L = [...leaf], pick = new Set(L.filter(p => (S.f[d] || []).some(v => under(p, v)))), of = v => L.filter(p => under(p, v)), kids = v => [...new Set(L.filter(p => p.startsWith(v + '|')).map(p => p.split('|').slice(0, v.split('|').length + 1).join('|')))].sort((a, b) => (amt[b] || 0) - (amt[a] || 0)), state = v => { const q = of(v), n = q.filter(p => pick.has(p)).length; return n === q.length ? 2 : n ? 1 : 0; }, both = new Set(d === 'p' ? L.filter(p => p.startsWith('out|') && p !== 'out|' && leaf.has('in|' + p.slice(4))).map(p => p.slice(4)) : []), open = new Set(['out', 'in']); for (const t of ['out', 'in']) for (const v of kids(t)) if (state(v) === 1) open.add(v); let find = '';
    const s = openSheet({ title: DIM[d], cls: 'pick bd-tree', focus: Desk.on ? '.search input' : '.tk', body: `<label class="search">${ic('search')}<input type="search" placeholder="Найти" aria-label="Найти" autocomplete="off"></label><div class="tb"><button type="button" class="link" data-t="open">Раскрыть всё</button><button type="button" class="link" data-t="none">Снять всё</button></div><div class="tree" role="tree"></div>`, foot: '<button type="button" class="btn" data-t="close">Отмена</button><button type="button" class="btn main" data-t="ok"></button>' }), box = s.$('.tree');
    const line = (v, deep) => { const ks = kids(v), n = tail(v, d), m = !find || FinCore.norm(n).includes(find), sub = ks.map(q => line(q, deep + 1)).join(''); if (find && !m && !sub) return ''; const st = state(v), o = find ? true : open.has(v), inner = find && m && !sub ? ks.map(q => { const f = find; find = ''; const h = line(q, deep + 1); find = f; return h; }).join('') : sub;
      return `<div class="tl d${deep}${amt[v] ? '' : ' nil'}" role="treeitem" aria-level="${deep + 1}" ${ks.length ? `aria-expanded="${o}"` : ''}>${ks.length ? `<button type="button" class="ar" data-t="fold" data-v="${esc(v)}" aria-label="${o ? 'Свернуть' : 'Раскрыть'} ${esc(n)}">${o ? '▾' : '▸'}</button>` : '<span class="ar"></span>'}<button type="button" class="tk" data-t="tick" data-v="${esc(v)}" role="checkbox" aria-checked="${['false', 'mixed', 'true'][st]}"><i class="cb">${['', '–', '✓'][st]}</i><span>${esc(n)}${deep && both.has(v.split('|')[1]) ? '<small>и поставщик, и покупатель</small>' : ''}</span><b>${amt[v] ? full(amt[v]) : '—'}</b></button></div>${o ? inner : ''}`; };
    const paint = () => { const y = box.scrollTop; box.innerHTML = ['out', 'in'].filter(t => L.some(p => p.startsWith(t + '|'))).map(t => line(t, 0)).join('') || '<p class="empty">Ничего не нашлось</p>'; box.scrollTop = y; s.$('[data-t=ok]').textContent = pick.size && pick.size < L.length ? `Показать: ${full([...pick].reduce((q, p) => q + (amt[p] || 0), 0))}` : 'Показать всё'; };
    s.$('input').oninput = e => { find = FinCore.norm(e.target.value); paint(); };
    s.el.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const v = b.dataset.v, q = b.dataset.t; if (q === 'close') return s.close();
      if (q === 'fold') { if (!open.delete(v)) open.add(v); } else if (q === 'tick') { const on = state(v) < 2; for (const p of of(v)) if (on) pick.add(p); else pick.delete(p); } else if (q === 'none') pick.clear(); else if (q === 'open') { const every = L.flatMap(p => { const w = p.split('|'); return w.slice(0, -1).map((_, i) => w.slice(0, i + 1).join('|')); }), full_ = every.every(p => open.has(p)); for (const p of every) if (full_ && p.includes('|')) open.delete(p); else open.add(p); b.textContent = full_ ? 'Раскрыть всё' : 'Свернуть всё'; }
      else { const out = [], walk = w => { const st = state(w); if (st === 2) out.push(w); else if (st) kids(w).forEach(walk); }; if (pick.size < L.length) ['out', 'in'].filter(t => of(t).length).forEach(walk); if (out.length) S.f[d] = out; else delete S.f[d]; shut(); return refresh(); }
      paint(); if (v) s.$(`[data-t=${q}][data-v="${CSS.escape(v)}"]`)?.focus(); }); paint();
  }

  /* ── Нажатия ── */
  const openOps = (l, idn, t) => { const b = { page, arg: null, y: $('main').scrollTop, id: '', at: null }; A.open({ ids: [...new Set(l.map(x => x.x))], idn, t }); CrossBack = b; crossHead(); };
  const A_ = {      // вернули true — экран перерисовывать не надо
    tab: d => { go('reports', d.v); return true; }, wide: () => { S.wide = S.wide ? 0 : 1; }, per: d => { const e = range()[1], b = e > today() ? today() : e; if (d.v === 'c' && S.per !== 'c') [S.from, S.to] = [range()[0], b]; S.per = d.v; S.at = AT[d.v] ? unitKey(b, d.v) : null; S.unit = d.v === 'm' ? 'd' : d.v === 'a' ? 'q' : 'm'; }, go: d => { S.at = move(S.per, S.at || unitKey(today(), S.per), +d.v); }, side: d => { S.t = d.v; }, unit: d => { S.unit = d.v; }, type: d => { S.type[d.id] = d.v; }, all: d => { if (S.all[d.id]) delete S.all[d.id]; else S.all[d.id] = 1; }, reset: () => { S.f = {}; S.t = ''; },
    pick: d => { const [t, k] = d.k.split(':'), D = FD[k], f = S.f[D] || [], v = BoardCore.part(d.v), Q = k === 'k' || k === 'p' ? [`${t}|${v}`] : k === 'i' ? [...new Set(data().items.filter(x => x.t === t && (x.i || '') === d.v).map(x => path(x, 'c', A.flat)))] : [v], l = Q.every(q => f.includes(q)) ? f.filter(q => !Q.includes(q)) : [...f.filter(q => !Q.some(z => under(z, q) || under(q, z))), ...Q]; if (l.length) S.f[D] = l; else delete S.f[D]; },
    dim: d => { if (d.v === 'c' || d.v === 'p') { tree(d.v); return true; } const l = group(take(range(), d.v), d.v).map(g => ({ id: g.id, n: `${name(d.v, 'out', g.id)} — ${full(g.a)}` })); for (const v of S.f[d.v] || []) if (!l.some(g => BoardCore.part(g.id) === v)) l.push({ id: v, n: name(d.v, 'out', v) }); pickMany({ title: DIM[d.v], groups: [{ list: l }], sel: S.f[d.v] || [], onOk: v => { if (v.length) S.f[d.v] = v.map(BoardCore.part); else delete S.f[d.v]; shut(); refresh(); } }); return true; },
    allf: () => { openSheet({ title: 'Фильтры', cls: 'small', focus: '.btn', body: `<div class="btns col">${fdims().map(k => btn('dim', { v: k }, `<span>${DIM[k]}<small>${S.f[k]?.length ? esc(S.f[k].map(v => tail(v, k)).join(', ')) : 'все'}</small></span>${ic('next')}`, 'class="btn fl"')).join('')}</div>` }); return true; },
    ops: d => { const u = d.c.length === 10 ? 'd' : d.c.length === 4 ? 'y' : d.c.includes('q') ? 'q' : 'm'; openOps(take(range()).filter(x => x.t === d.t && unitKey(x.d, u) === d.c), `${d.t === 'in' ? 'Доходы' : 'Расходы'}, ${kName(d.c).toLowerCase()}`, d.t); return true; },
    payst: d => { paySheet(`${d.t === 'in' ? 'Поступления' : 'Платежи'}: ${SN[d.t][d.v].toLowerCase()}`, () => { const l = [...(d.v === 'late' ? pays().old.filter(pfit()) : []), ...ptake().filter(x => x.st === d.v)].filter(x => x.t === d.t); return d.v === 'done' ? l.reverse() : l; }); return true; },
    pays: d => { const c = d.c, u = c.length === 10 ? 'd' : c.length === 4 ? 'y' : c.includes('q') ? 'q' : 'm', get = () => ptake().filter(x => x.t === d.t && (!d.id || x.id === d.id) && unitKey(x.d, u) === c); paySheet(`${d.id ? get()[0]?.n || '' : d.t === 'in' ? 'Должны получить' : 'Надо заплатить'}, ${kName(c).toLowerCase()}`, get); return true; }, cal: () => { go(A.cal); return true; },
    full: d => { full1(d.v); return true; }, ed: () => { edit = JSON.stringify(BOX.lay); }, edok: () => { edit = null; }, edno: () => { BOX = { ...BOX, lay: JSON.parse(edit) }; edit = null; }, edreset: () => { const l = { ...BOX.lay }; delete l[S.tab]; BOX = { ...BOX, lay: l }; },
    off: d => { const b = blocks().find(x => x.id === d.v); setLay(L => { if (b.spare) L.on = (L.on || []).filter(v => v !== d.v); else (L.off ||= []).push(d.v); }); }, back: d => { const b = blocks().find(x => x.id === d.v); setLay(L => { if (b.spare) (L.on ||= []).push(d.v); else L.off = L.off.filter(v => v !== d.v); }); },
    mv: d => { const ids = blocks().filter(b => !b.off).map(b => b.id), i = ids.indexOf(d.v), j = i + +d.d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; reorder(ids); }, wd: d => resize(d.v, (b, L) => { if (nar) return put(L, 'p', b.id, +d.d > 0 ? 2 : 1); const q = STEPS.filter(x => x >= b.min); put(L, 'w', b.id, q[Math.max(0, Math.min(q.length - 1, q.indexOf(b.cw) + +d.d))]); }), ht: d => resize(d.v, (b, L) => put(L, 'h', b.id, Math.max(1, Math.min(3, b.h + +d.d))))
  };
  function act(d, el) {
    const max = el?.closest('.max'), y = el?.closest('.blk')?.getBoundingClientRect().top, id = el?.closest('.blk')?.dataset.id; if (A_[d.a](d)) return; refresh(); const main = $('main'), blk = max || id && document.querySelector(`.bd .blk[data-id="${id}"]`); if (blk && !max) main.scrollTop += blk.getBoundingClientRect().top - y;      // карточка остаётся под пальцем
    const keys_ = Object.entries(d).filter(([k]) => k !== 'act').map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join(''); (blk || document).querySelector('button' + keys_)?.focus({ preventScroll: true });
  }

  const dates = (root, pre) => { for (const k of ['from', 'to']) { const i = root.querySelector(`#${pre}${k}`); if (i) i.onchange = e => { if (!FinCore.isDate(e.target.value)) return; S[k] = e.target.value; if (S.from > S.to) [S.from, S.to] = [S.to, S.from]; refresh(); }; } };

  /* ── Экран ── */
  function draw(main) {
    if (drag) return; load(); if (A.reports[pageArg]) { if (S.tab !== pageArg) edit = null; S.tab = pageArg; } const R = A.reports[S.tab];
    main.innerHTML = `<div class="bd"><div class="tabs bd-tabs"><div class="seg" role="group" aria-label="Отчёт">${Object.entries(A.reports).map(([id, r]) => btn('tab', { v: id }, r.n, `aria-pressed="${id === S.tab}"`)).join('')}</div>${btn('wide', {}, S.wide ? 'По центру' : 'Расширить', 'class="chip" id="bd-wide" hidden')}</div><div id="bd-in"></div></div>`; const bd = main.firstChild, box = $('bd-in'); $('bd-wide').hidden = main.clientWidth < 1400; bd.classList.toggle('wide', !!S.wide); nar = bd.clientWidth <= 720; mid = bd.clientWidth <= 1000; bd.classList.toggle('nr', nar);
    if (!A.data('d').items.length && !plans().list.length) { box.innerHTML = '<section class="card"><p class="empty">Отчёты появятся после первой операции — нажмите «+»</p></section>'; return; }
    if (!R.board) { box.className = `report r-${S.tab}`; box.id = 'rep'; R.draw(box, A.per?.(S.tab) ?? ''); keep(); return; }
    bd.classList.toggle('editing', !!edit); box.innerHTML = `${edit ? '' : `<div class="isle bd-f">${filters()}</div>`}<div class="bd-t${edit ? ' isle on' : ''}">${tools()}</div>${A.warn()}<div class="bd-g" id="rep"></div>`; place($('rep')); keep(); $('rep').onpointerdown = grab;
    dates(box, 'bd-');
  }
  const api = { get S() { return S; }, range, keys, num, series, sect, head, table, full, empty, today, unit, data, name, take, delta, before: () => BoardCore.before(S, today(), data().first), clip: (k, u) => { const [a, b] = range(), [c, d] = BoardCore.range({ per: u, at: k }, today(), data().first); return [a > c ? a : c, b < d ? b : d]; } };
  return {
    use(a) { A = a; Pages.reports = { title: 'Отчёты', tab: 'reports', dock: () => { load(); const t = A.reports[pageArg] ? pageArg : S.tab; return A.reports[t].board ? '' : A.dock(t); }, draw }; }, act, get state() { return S; }, get tab() { return A.reports[pageArg] ? pageArg : S.tab; },
    /** Открыть дэшборд с нужным сроком: 2026 — год, 2026-09 — месяц. Прежний отбор снимается. */
    show(at, tab = 'dash') { load(); S.per = at.length === 4 ? 'y' : 'm'; S.at = at; S.unit = at.length === 4 ? 'm' : 'd'; S.f = {}; S.t = ''; go('reports', tab); } };
})();
Acts.bd = (d, el) => Board.act({ ...d }, el);
