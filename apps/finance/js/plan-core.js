'use strict';
/* Платёжный календарь и сводная таблица: расчёты без экрана и сети. Общие для «Моего учёта» и «Учёта компаний» (tests/plans.test.mjs).
 * Платёж r: { id, n, t: in | out (пусто — out), a, ev: 0 один раз | 1 | 3 | 12 месяцев, m первый месяц, day день месяца, off больше не платим,
 *  ap — сумма примерная: закрывает любая сумма, on — у разового примерного: с какого дня искать оплату }. Кошелёк w можно не указывать. */
const PlanCore = (() => {
  const EVERY = { 1: 'каждый месяц', 3: 'раз в квартал', 12: 'раз в год', 0: 'один раз' };
  const lastDay = ym => FinCore.addDays(FinCore.addMonths(ym, 1) + '-01', -1), side = r => r.t === 'in' ? 'in' : 'out';
  /** Месяцы от a до b подряд. */
  const span = (a, b) => { const l = []; for (let m = a; m <= b && l.length < 600; m = FinCore.addMonths(m, 1)) l.push(m); return l; };
  /** День платежа: 31-е в коротком месяце — его последний день. */
  const dueDay = (r, ym) => ym + '-' + String(Math.min(r.day, +lastDay(ym).slice(8))).padStart(2, '0');
  const isDue = (r, ym) => !r.ev ? ym === r.m : ym >= r.m && ((+ym.slice(0, 4) - +r.m.slice(0, 4)) * 12 + +ym.slice(5) - +r.m.slice(5)) % r.ev === 0;
  /** Платежи до дня to по порядку: [{ r, ym, d, paid, late }]. Постоянные — не дальше back месяцев назад, разовый неоплаченный — с любого дня. paid(r, ym): операция, true — пропущен, null — ждёт. */
  function agenda(list, { now, to, paid, back = 6 }) {
    const out = [], a = FinCore.addMonths(now.slice(0, 7), -back), z = to.slice(0, 7);
    for (const r of list) if (!r.off) for (const ym of r.ev ? span(r.m > a ? r.m : a, z) : [r.m]) {
      const d = dueDay(r, ym); if (d > to || !isDue(r, ym)) continue;
      const p = paid(r, ym); if (p === true || p && ym < a) continue;
      out.push({ r, ym, d, paid: p || null, late: !p && d < now });
    }
    return out.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : side(x.r) < side(y.r) ? 1 : -1);
  }
  /** Что будет с деньгами до конца списка: pay — заплатить (с просроченным), get — придёт, left — останется, low — первый день, когда денег не хватит. Просроченные поступления не считаем: придут ли они, неизвестно. sum(r) — в основной валюте.
   *  ahead: [{ d, in, out }] — уже записанные операции с будущей датой: в «денег сейчас» их ещё нет. */
  function forecast(events, money, now, sum = r => r.a, ahead = []) {
    const R = { pay: 0, get: 0, left: money, low: null, wait: 0 };
    const step = (d, v) => { R.left += v; if (R.left < 0 && !R.low) R.low = { d: d < now ? now : d, a: -R.left }; }, wait = [...ahead]; let i = 0;
    const until = d => { for (; i < wait.length && wait[i].d <= d; i++) { const x = wait[i]; R.get += x.in; R.pay += x.out; step(x.d, x.in - x.out); } };
    for (const e of events) if (!e.paid) {
      const a = sum(e.r); if (e.d >= now) until(e.d);
      if (side(e.r) === 'in') { if (e.late) { R.wait += a; continue; } R.get += a; step(e.d, a); } else { R.pay += a; step(e.d, -a); }
    }
    until('9999'); return R;
  }
  /** Деньги по дням от now до to, те же правила, что у forecast: [{ d, a — останется к концу дня, ev — платежи этого дня }]. Просроченное заплатим сегодня. */
  function daily(events, money, now, to, sum = r => r.a, ahead = []) {
    const at = new Map(), put = (d, v, e) => { const o = at.get(d) || { v: 0, ev: [] }; o.v += v; if (e) o.ev.push(e); at.set(d, o); }, out = [];
    for (const x of ahead) put(x.d, x.in - x.out); for (const e of events) if (!e.paid && !(e.late && side(e.r) === 'in')) put(e.d < now ? now : e.d, side(e.r) === 'in' ? sum(e.r) : -sum(e.r), e);
    for (let d = now, a = money; d <= to && out.length < 800; d = FinCore.addDays(d, 1)) { const o = at.get(d); a += o?.v || 0; out.push({ d, a, ev: o?.ev || [] }); } return out;
  }
  /** Сколько надо и сколько уже заплачено по месяцам from…to: [{ m, need, paid, late, n, wait — ждём, got — пришло }]. У оплаченного «надо» — то, что заплатили на самом деле: осталось всегда need − paid. */
  function planned(list, { now, from, to, paid, sum = r => r.a, got = x => Math.abs(x.a) }) {
    const rows = span(from, to).map(m => ({ m, need: 0, paid: 0, late: 0, n: 0, wait: 0, got: 0 })), at = new Map(rows.map(r => [r.m, r])), cm = now.slice(0, 7);
    for (const e of agenda(list, { now, to: lastDay(to), paid, back: from < cm ? span(from, cm).length : 0 })) { const r = at.get(e.ym); if (!r) continue; const a = e.paid ? got(e.paid) : sum(e.r), inc = side(e.r) === 'in';
      r[inc ? 'wait' : 'need'] += a; if (e.paid) r[inc ? 'got' : 'paid'] += a; if (!inc) { r.n++; if (e.late) r.late += a; } }
    return rows;
  }
  /** С какого дня разовый платёж ищет свою оплату. У примерного сумма не проверяется, поэтому прошлые покупки у того же продавца его закрывать не должны. */
  const since = r => r.ap && r.on || r.m + '-01';
  /** Разовые платежи: каждая непривязанная операция закрывает только один, по порядку сроков. list — ещё не отмеченные, like(r, x) — подходит ли операция. То же — private.co_paid на сервере. */
  function onceBy(list, ops, like) {
    const got = new Map(), used = new Set(), l = list.filter(r => !r.ev && !r.off).sort((a, b) => a.m < b.m ? -1 : a.m > b.m ? 1 : a.day - b.day || (a.id < b.id ? -1 : 1)); if (!l.length) return got;
    const all = ops.filter(x => l.some(r => like(r, x))).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.id < b.id ? -1 : 1);
    for (const r of l) { const x = all.find(x => !used.has(x.id) && like(r, x)); if (x) { used.add(x.id); got.set(r.id, x); } }
    return got;
  }
  /** «Мой учёт»: чем оплачен месяц ym. Сначала отметка в самом платеже (x2026-01: номер операции или «-» — пропущен), потом похожая операция:
   *  тот же контрагент, а если его нет — та же статья и та же сумма (у примерного — любая). Операция, отмеченная за другой месяц, второй раз не считается. */
  function matcher(tx, plans) {
    const byId = new Map(tx.map(x => [x.id, x])), taken = new Set();
    for (const r of plans) for (const k in r) if (/^x\d{4}-\d\d$/.test(k)) taken.add(r[k]);
    const like = (r, x) => x.a > 0 && (r.p || r.i) && x.t === (side(r) === 'in' ? 'i' : 'e') && !taken.has(x.id) && (r.ev || x.d >= since(r)) && (!r.p || x.p === r.p) && (!r.i || x.i === r.i) && (r.ap || r.ev && r.p || x.a === r.a);
    const once = onceBy(plans.filter(r => !byId.has(r['x' + r.m]) && r['x' + r.m] !== '-'), tx, like);
    return (r, ym) => {
      const mark = r['x' + ym]; if (mark === '-') return true; if (mark && byId.has(mark)) return byId.get(mark);
      return (r.ev ? tx.find(x => x.d.startsWith(ym) && like(r, x)) : once.get(r.id)) || null;
    };
  }

  /** Что повторяется: каждый месяц — три месяца подряд и больше, до этого или прошлого месяца, примерно раз в месяц; раз в квартал — три оплаты через 76–107 дней;
   *  раз в год — две и больше через 335–395 дней. Уже заведённое и то, что просили не предлагать (no), пропускаем.
   *  ops по порядку дней: [{ t, d, a, w, p, i, c — валюта, если не основная }]. → [{ t, p, i, w, a, ap — суммы были разные, a средняя, day, ev, m — с какого месяца, n — сколько раз подряд, ops — эти операции }], крупные сверху. */
  function repeats(ops, plans, now) {
    const cm = now.slice(0, 7), from = FinCore.addMonths(cm, -11), old = FinCore.addMonths(cm, -61), groups = new Map(), out = [], days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
    for (const x of ops) if (x.a > 0 && (x.p || x.i) && x.d >= old && x.d <= now) { const k = [x.t, x.p, x.i, x.c].map(v => v || '').join('/'); if (groups.has(k)) groups.get(k).push(x); else groups.set(k, [x]); }
    for (const l of groups.values()) {
      const { t, p, i, c } = l[0], own = r => side(r) === t && (r.no ? (r.p || '') === (p || '') && (r.i || '') === (i || '') : r.ev && !r.off && (r.p ? r.p === p && (!r.i || r.i === i) : r.i && r.i === i)); if (plans.some(own)) continue;
      const by = new Map(); for (const x of l) { const m = x.d.slice(0, 7); if (by.has(m)) by.get(m).push(x); else by.set(m, [x]); }
      let ev = 0, n = 0, run = []; for (let m = by.has(cm) ? cm : FinCore.addMonths(cm, -1); m >= from && by.has(m); m = FinCore.addMonths(m, -1)) { run.unshift(...by.get(m)); n++; }
      if (n >= 3) { if (run.length > n * 1.34) continue; ev = 1; }
      /* Реже раза в месяц: идём от последней оплаты назад, пока промежутки похожи. Между ними других таких же операций быть не должно, а суммы — не слишком разные */
      else for (const [e, lo, hi, min, k] of [[3, 76, 107, 3, 3], [12, 335, 395, 2, 1.5]]) {
        run = [l.at(-1)]; for (let j = l.length - 2; j >= 0; j--) { const g = days(l[j].d, run[0].d); if (g < lo || g > hi) break; run.unshift(l[j]); }
        const q = run.map(x => x.a), next = FinCore.addMonths(run.at(-1).d.slice(0, 7), e); if (run.length >= min && Math.max(...q) <= Math.min(...q) * k && next >= FinCore.addMonths(cm, -1)) { ev = e; n = run.length; break; }
      }
      if (!ev) continue;
      const near = run.slice(-6), ap = near.some(x => x.a !== near[0].a), avg = near.reduce((s, x) => s + x.a, 0) / near.length, step = avg >= 100000 ? 1000 : 100, day = near.map(x => +x.d.slice(8)).sort((a, b) => a - b), w = near.at(-1).w || '', next = FinCore.addMonths(run.at(-1).d.slice(0, 7), ev);
      out.push({ t, p: p || '', i: i || '', c: c || '', w: near.every(x => (x.w || '') === w) || c ? w : '', a: ap ? Math.max(step, Math.round(avg / step) * step) : near[0].a, ap: ap ? 1 : 0, day: day[day.length >> 1], ev, m: ev === 1 || next < cm ? cm : next, n, ops: run });
    }
    return out.sort((a, b) => b.a - a.a);
  }
  /** Что с платежом сейчас, для таблицы платежей: { k: wait — ждёт, done — разовый оплачен, skip — разовый убран, off — больше не нужен, ym, d, paid, late }.
   *  У постоянного — самый старый неоплаченный срок (не дальше back месяцев назад), а если всё оплачено — следующий. */
  function nextDue(r, { now, paid, back = 6 }) {
    if (r.off) return { k: 'off' }; const at = ym => { const d = dueDay(r, ym); return { k: 'wait', ym, d, paid: null, late: d < now }; };
    if (!r.ev) { const p = paid(r, r.m); return p === true ? { k: 'skip', ym: r.m, d: dueDay(r, r.m) } : p ? { ...at(r.m), k: 'done', paid: p, late: false } : at(r.m); }
    const cm = now.slice(0, 7), a = FinCore.addMonths(cm, -back), z = FinCore.addMonths(r.m > cm ? r.m : cm, 25);
    for (const ym of span(r.m > a ? r.m : a, z)) if (isDue(r, ym) && !paid(r, ym)) return at(ym);
    return { k: 'skip' };
  }
  /** «Сделать постоянным» из операции за день d: первый месяц — её собственный, если она свежая, иначе ближайший, где срок ещё не прошёл. */
  const firstMonth = (d, now) => { const cm = now.slice(0, 7), m = d.slice(0, 7); return m >= cm ? m : now.slice(8) <= d.slice(8) ? cm : FinCore.addMonths(cm, 1); };

  /* ── Таблицы по месяцам: сводная и движение денег ── */
  /** Операция для таблицы: { t: in | out, m «ГГГГ-ММ», a сумма, x номер операции, … поля, по которым группируем }.
   *  Суммы лежат в v по ключам: месяц, квартал «2026-Q4», год и '' — за всё время. */
  const quarter = m => `${m.slice(0, 4)}-Q${Math.ceil(+m.slice(5) / 3)}`, keysOf = m => [m, quarter(m), m.slice(0, 4), ''];
  const tally = list => { const v = {}; for (const x of list) for (const k of keysOf(x.m)) v[k] = (v[k] || 0) + x.a; return v; };
  /** Сложить суммы со знаком: mix([v, 1], [w, -1]). */
  const mix = (...list) => { const r = {}; for (const [v, k] of list) for (const m in v) r[m] = (r[m] || 0) + v[m] * k; return r; };
  /** Период отбора: '' всё время, year, prev — этот и прошлый год, 3 и 12 — последние месяцы, «2026-01:2026-06» → { from, to }. */
  function range(per, now) {
    const m = now.slice(0, 7), y = m.slice(0, 4); if (per === 'year') return { from: y + '-01', to: y + '-12' }; if (per === 'prev') return { from: y - 1 + '-01', to: y - 1 + '-12' }; if (per === '3' || per === '12') return { from: FinCore.addMonths(m, 1 - per), to: m };
    const [from = '', to = ''] = String(per || '').split(':'); return { from, to };
  }
  /** Чем операция отличается по полю k. У полей из sided номера доходов и расходов — из разных списков, поэтому впереди сторона: «out/a1». */
  const mark = (x, k, sided = []) => (sided.includes(k) ? x.t + '/' : '') + (x[k] || '');
  /** Отбор таблицы: q = { from, to, t, f: { поле: [отметки] } }. Остатки (rows) имеют смысл, только пока операции отобраны одним периодом. */
  function sift({ items, months, rows }, q, sided) {
    const F = Object.entries(q.f || {}).filter(e => e[1]?.length).map(([k, l]) => [k, new Set(l)]), at = m => (!q.from || m >= q.from) && (!q.to || m <= q.to), l = months.filter(at), r = rows && !q.t && !F.length ? rows.filter(r => at(r.m)) : null;
    return { items: items.filter(x => at(x.m) && (!q.t || x.t === q.t) && F.every(([k, s]) => s.has(mark(x, k, sided)))), months: l.length ? l : [q.from || q.to || months.at(-1)], rows: r?.length ? r : null };
  }
  /** С чем сравнить период from…to: целый год — с прошлым годом, иначе — столько же месяцев перед ним. Текущий месяц неполный, поэтому раньше берём его до того же числа (day).
   *  first — месяц первой записи: если за прежний период записей ещё не вели, сравнивать не с чем → null. */
  function before({ from, to }, now, first) {
    const cm = now.slice(0, 7), end = !to || to > cm ? cm : to; if (!from || from > end || !first) return null;
    const back = -(from.endsWith('-01') && to === from.slice(0, 4) + '-12' ? 12 : span(from, end).length), a = FinCore.addMonths(from, back), b = FinCore.addMonths(end, back); if (a < first) return null;
    return { from: a, to: b, day: end === cm && now !== lastDay(cm) ? now.slice(8) : '' };
  }
  const inBefore = (x, b) => x.m >= b.from && x.m <= b.to && !(b.day && x.m === b.to && x.d?.startsWith(x.m) && x.d.slice(8) > b.day);
  /** Итоги отобранного: { inc, exp, n — операций, avg — расход за месяц в среднем по законченным месяцам, rows: [{ m, inc, exp }] }. */
  function board(items, months, now) {
    const R = { inc: 0, exp: 0, n: new Set(items.map(x => x.x)).size, avg: 0, rows: months.map(m => ({ m, inc: 0, exp: 0 })) }, at = new Map(R.rows.map(r => [r.m, r])), cm = now.slice(0, 7);
    for (const x of items) { const k = x.t === 'in' ? 'inc' : 'exp', r = at.get(x.m); R[k] += x.a; if (r) r[k] += x.a; }
    const full = R.rows.filter(r => r.m < cm), l = full.length ? full : R.rows; R.avg = l.length ? l.reduce((s, r) => s + r.exp, 0) / l.length : 0; return R;
  }
  /** Группы одного поля: [{ id, k — отметка для отбора, a, was — в прежнем периоде, v — по месяцам }], крупные сверху. */
  function groups(items, old, k, months, sided) {
    const m = new Map(), at = new Map(months.map((x, i) => [x, i])), of = x => { const id = mark(x, k, sided); if (!m.has(id)) m.set(id, { id: x[k] || '', k: id, t: x.t, a: 0, was: 0, v: months.map(() => 0) }); return m.get(id); };
    for (const x of items) { const g = of(x); g.a += x.a; if (at.has(x.m)) g.v[at.get(x.m)] += x.a; } for (const x of old) of(x).was += x.a; return [...m.values()].filter(g => g.a).sort((a, b) => b.a - a.a);
  }
  /** Порядок групп: sum — крупные сверху, last — крупные в месяце m, name — по названию. «Без вида» и «без статьи» — всегда в конце. */
  const order = (mode, m, name) => { const by = mode === 'name' ? (a, b) => name(a.k, a.items[0].t, a.id).localeCompare(name(b.k, b.items[0].t, b.id), 'ru', { numeric: true }) : mode === 'last' ? (a, b) => (b.v[m] || 0) - (a.v[m] || 0) || b.v[''] - a.v[''] : (a, b) => b.v[''] - a.v['']; return (a, b) => !a.id - !b.id || by(a, b); };
  const BIG = order('sum');
  /** Дерево по полям dims. */
  function tree(items, dims, sort = BIG) {
    if (!dims.length) return []; const [k, ...rest] = dims, m = new Map(); for (const x of items) { const id = x[k] || ''; if (m.has(id)) m.get(id).push(x); else m.set(id, [x]); }
    return [...m].map(([id, l]) => ({ id, k, v: tally(l), items: l, sub: tree(l, rest, sort) })).sort(sort);
  }
  /** Строка: { c вид (s итог раздела, g группа, a внутри группы, r результат, p проценты, m остаток), lv уровень, key, up — внутри каких строк, n название, path — названия от раздела, v, items, t, many — есть что раскрыть }.
   *  Узлы дерева → строки. Все группы одинаковы: внутри даже единственная статья стоит своей строкой. */
  function rowsOf(out, nodes, { t, lv, up, path, name }) {
    for (const x of nodes) {
      const n = name(x.k, t, x.id), key = up.at(-1) + '/' + x.id; out.push({ c: lv > 1 ? 'a' : 'g', lv, key, up, n, v: x.v, items: x.items, t, path: [...path, n], many: x.sub.length > 0 });
      rowsOf(out, x.sub, { t, lv: lv + 1, up: [...up, key], path: [...path, n], name });
    }
  }
  /** Доли: строки внутри раздела — сколько это от строки уровня top, в которой они стоят (у сводной и ОПУ — раздел, у движения денег — «Поступило» или «Заплачено»). */
  function shares(lines, top = 0) {
    const by = new Map(lines.map(l => [l.key, l])); return lines.map(l => { const b = l.lv > top && by.get(l.up[top]); if (!b) return l; const pc = {}; for (const k in l.v) if (b.v[k]) pc[k] = l.v[k] / b.v[k]; return { ...l, pc }; });
  }
  const SIDES = [['in', 'Доходы'], ['out', 'Расходы']], row0 = (c, n, v, more) => ({ c, lv: 0, key: n, up: [], n, path: [n], v, ...more }), some = v => Object.values(v).some(a => Math.abs(a) >= 50);
  /** Остатки: на начало — первый месяц срока, на конец — последний. rows: [{ m, was, now, tech, diff }]. */
  function rests(rows) {
    const was = {}, now = {}; for (const r of rows) for (const k of keysOf(r.m)) { was[k] ??= r.was; now[k] = r.now; }
    const sum = k => tally(rows.map(r => ({ m: r.m, a: r[k] || 0 }))), tech = sum('tech'), diff = sum('diff');
    return { first: row0('m', 'Было на начало', was), last: [...(some(tech) ? [row0('m', 'Технические суммы', tech)] : []), ...(some(diff) ? [row0('m', 'Курсовая разница', diff)] : []), row0('s', 'Стало на конец', now)] };
  }
  /** Сводная таблица: доходы и расходы, внутри — по полям dims (от одного до трёх). name(поле, t, номер) — название; only — отобрана одна сторона. */
  function pivot(items, dims, rows, name, { sort, only } = {}) {
    const out = [], v = {}, R = rows && rests(rows);
    for (const [t, n] of SIDES) if (!only || t === only) { const l = items.filter(x => x.t === t); v[t] = tally(l); out.push(row0('s', n, v[t], { key: t, t, items: l, many: l.length > 0 })); rowsOf(out, tree(l, dims, sort), { t, lv: 1, up: [t], path: [n], name }); }
    if (!only) out.push(row0('r', 'Разница', mix([v.in, 1], [v.out, -1]))); return R ? [...out, R.first, ...R.last] : out;
  }
  /** Отчёт о движении денег: деятельность (s у операции: op, inv, fin) → поступило и заплачено → dims. */
  const FLOWS = { op: 'Операционная деятельность', inv: 'Инвестиционная деятельность', fin: 'Финансовая деятельность' };
  function cashflow(items, dims, rows, name, { net = 'Чистый денежный поток', sort } = {}) {
    const R = rows && rests(rows), out = R ? [R.first] : [], all = [];
    for (const s in FLOWS) {
      const l = items.filter(x => x.s === s), side = t => l.filter(x => x.t === t), v = mix([tally(side('in')), 1], [tally(side('out')), -1]); all.push([v, 1]); out.push(row0('s', FLOWS[s], v, { key: s, items: l, many: l.length > 0 }));
      for (const [t, n] of [['in', 'Поступило'], ['out', 'Заплачено']]) { const q = side(t); if (!q.length) continue; const key = s + '/' + t; out.push({ c: 'g', lv: 1, key, up: [s], n, path: [FLOWS[s], n], v: tally(q), items: q, t, many: true }); rowsOf(out, tree(q, dims, sort), { t, lv: 2, up: [s, key], path: [FLOWS[s], n], name }); }
    }
    return [...out, row0('r', net, mix(...all)), ...(R ? R.last : [])];
  }
  const yearsOf = months => [...new Set(months.map(m => m.slice(0, 4)))], quartersOf = (months, y) => [...new Set(months.filter(m => m.startsWith(y)).map(quarter))], inQuarter = (months, q) => months.filter(m => quarter(m) === q);
  const ROMAN = ['I', 'II', 'III', 'IV'], quarterName = q => `${ROMAN[q.slice(6) - 1]} кв`;
  /** Та же таблица для Excel: каждая группа — своим столбцом, чтобы работали фильтры. */
  function csv(months, list, heads) {
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(,\d+)?%?$/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, dec = (a, n) => a.toFixed(n).replace('.', ',');
    const cols = [...yearsOf(months).flatMap(y => [...quartersOf(months, y).flatMap(q => [...inQuarter(months, q), q]), y]), ''], title = k => !k ? 'Всего' : k.length === 4 ? k + ', итог' : k.includes('Q') ? `${quarterName(k)} ${k.slice(0, 4)}` : `${k.slice(5)}.${k.slice(0, 4)}`;
    const names = l => { const p = l.many ? [...l.path, 'Всего'] : l.path; return heads.map((_, i) => p[i] || ''); }, sum = (l, k) => l.pc || l.c === 'p' ? (l.pc || l.v)[k] === undefined ? '' : dec((l.pc || l.v)[k] * 100, 1) + '%' : dec((l.v[k] || 0) / 100, 2);
    return '\ufeff' + [[...heads, ...cols.map(title)], ...list.map(l => [...names(l), ...cols.map(k => sum(l, k))])].map(r => r.map(cell).join(';')).join('\r\n');
  }
  return { EVERY, lastDay, span, side, dueDay, isDue, agenda, forecast, daily, planned, since, onceBy, matcher, repeats, nextDue, firstMonth, range, mark, sift, before, inBefore, board, groups, order, shares, quarter, keysOf, tally, mix, tree, rowsOf, row0, pivot, FLOWS, cashflow, yearsOf, quartersOf, inQuarter, quarterName, csv };
})();
globalThis.PlanCore = PlanCore;
