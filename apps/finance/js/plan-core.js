'use strict';
/* Платёжный календарь и сводная таблица: расчёты без экрана и сети. Общие для «Моего учёта» и «Учёта компаний» (tests/plans.test.mjs).
 * Платёж r: { id, n, t: in | out (пусто — out), a, ev: 0 один раз | 1 | 3 | 12 месяцев, m первый месяц, day день месяца, off больше не платим }. */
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
  /** Разовые платежи: каждая непривязанная операция закрывает только один, по порядку сроков. list — ещё не отмеченные, like(r, x) — подходит ли операция. То же — private.co_paid на сервере. */
  function onceBy(list, ops, like) {
    const got = new Map(), used = new Set(), l = list.filter(r => !r.ev && !r.off).sort((a, b) => a.m < b.m ? -1 : a.m > b.m ? 1 : a.day - b.day || (a.id < b.id ? -1 : 1)); if (!l.length) return got;
    const all = ops.filter(x => l.some(r => like(r, x))).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.id < b.id ? -1 : 1);
    for (const r of l) { const x = all.find(x => !used.has(x.id) && like(r, x)); if (x) { used.add(x.id); got.set(r.id, x); } }
    return got;
  }
  /** «Мой учёт»: чем оплачен месяц ym. Сначала отметка в самом платеже (x2026-01: номер операции или «-» — пропущен), потом похожая операция:
   *  тот же контрагент, а если его нет — та же статья и та же сумма. Операция, отмеченная за другой месяц, второй раз не считается. */
  function matcher(tx, plans) {
    const byId = new Map(tx.map(x => [x.id, x])), taken = new Set();
    for (const r of plans) for (const k in r) if (/^x\d{4}-\d\d$/.test(k)) taken.add(r[k]);
    const like = (r, x) => x.a > 0 && (r.p || r.i) && x.t === (side(r) === 'in' ? 'i' : 'e') && !taken.has(x.id) && (r.ev || x.a === r.a && x.d >= r.m + '-01') && (!r.p || x.p === r.p) && (!r.i || x.i === r.i) && (r.p || x.a === r.a);
    const once = onceBy(plans.filter(r => !byId.has(r['x' + r.m]) && r['x' + r.m] !== '-'), tx, like);
    return (r, ym) => {
      const mark = r['x' + ym]; if (mark === '-') return true; if (mark && byId.has(mark)) return byId.get(mark);
      return (r.ev ? tx.find(x => x.d.startsWith(ym) && like(r, x)) : once.get(r.id)) || null;
    };
  }

  /* ── Таблицы по месяцам: сводная и движение денег ── */
  /** Операция для таблицы: { t: in | out, m «ГГГГ-ММ», a сумма, x номер операции, … поля, по которым группируем }.
   *  Суммы лежат в v по ключам: месяц, квартал «2026-Q4», год и '' — за всё время. */
  const quarter = m => `${m.slice(0, 4)}-Q${Math.ceil(+m.slice(5) / 3)}`, keysOf = m => [m, quarter(m), m.slice(0, 4), ''];
  const tally = list => { const v = {}; for (const x of list) for (const k of keysOf(x.m)) v[k] = (v[k] || 0) + x.a; return v; };
  /** Сложить суммы со знаком: mix([v, 1], [w, -1]). */
  const mix = (...list) => { const r = {}; for (const [v, k] of list) for (const m in v) r[m] = (r[m] || 0) + v[m] * k; return r; };
  /** Дерево по полям dims. Крупные сверху, «без вида» и «без статьи» — в конце. */
  function tree(items, dims) {
    if (!dims.length) return []; const [k, ...rest] = dims, m = new Map(); for (const x of items) { const id = x[k] || ''; if (m.has(id)) m.get(id).push(x); else m.set(id, [x]); }
    return [...m].map(([id, l]) => ({ id, k, v: tally(l), items: l, sub: tree(l, rest) })).sort((a, b) => !a.id - !b.id || b.v[''] - a.v['']);
  }
  /** Строка: { c вид (s итог раздела, g группа, a внутри группы, r результат, p проценты, m остаток), lv уровень, key, up — внутри каких строк, n название, path — названия от раздела, v, items, t, many — есть что раскрыть }.
   *  Узлы дерева → строки. У группы с единственной статьёй в таблице на два столбца оба названия стоят в одной строке (n2). */
  function rowsOf(out, nodes, { t, lv, up, path, name, pair }) {
    for (const x of nodes) {
      const n = name(x.k, t, x.id), key = up.at(-1) + '/' + x.id, one = x.sub.length === 1 && !x.sub[0].sub.length ? x.sub[0] : null, base = { c: lv > 1 ? 'a' : 'g', lv, key, up, n, v: x.v, items: x.items, t };
      if (one && pair) { const n2 = name(one.k, t, one.id); out.push({ ...base, n2, path: [...path, n, n2] }); continue; }
      const sub = one && !one.id ? [] : x.sub; out.push({ ...base, path: [...path, n], many: sub.length > 0 });
      rowsOf(out, sub, { t, lv: lv + 1, up: [...up, key], path: [...path, n], name });
    }
  }
  const SIDES = [['in', 'Доходы'], ['out', 'Расходы']], row0 = (c, n, v, more) => ({ c, lv: 0, key: n, up: [], n, path: [n], v, ...more }), some = v => Object.values(v).some(a => Math.abs(a) >= 50);
  /** Остатки: на начало — первый месяц срока, на конец — последний. rows: [{ m, was, now, tech, diff }]. */
  function rests(rows) {
    const was = {}, now = {}; for (const r of rows) for (const k of keysOf(r.m)) { was[k] ??= r.was; now[k] = r.now; }
    const sum = k => tally(rows.map(r => ({ m: r.m, a: r[k] || 0 }))), tech = sum('tech'), diff = sum('diff');
    return { first: row0('m', 'Было на начало', was), last: [...(some(tech) ? [row0('m', 'Технические суммы', tech)] : []), ...(some(diff) ? [row0('m', 'Курсовая разница', diff)] : []), row0('s', 'Стало на конец', now)] };
  }
  /** Сводная таблица: доходы и расходы, внутри — по полям dims (от одного до трёх). name(поле, t, номер) — название. */
  function pivot(items, dims, rows, name) {
    const out = [], v = {}, R = rows && rests(rows);
    for (const [t, n] of SIDES) { const l = items.filter(x => x.t === t); v[t] = tally(l); out.push(row0('s', n, v[t], { key: t, t, items: l, many: l.length > 0 })); rowsOf(out, tree(l, dims), { t, lv: 1, up: [t], path: [n], name, pair: dims.length === 2 }); }
    out.push(row0('r', 'Разница', mix([v.in, 1], [v.out, -1]))); return R ? [...out, R.first, ...R.last] : out;
  }
  /** Отчёт о движении денег: деятельность (s у операции: op, inv, fin) → поступило и заплачено → dims. */
  const FLOWS = { op: 'Операционная деятельность', inv: 'Инвестиционная деятельность', fin: 'Финансовая деятельность' };
  function cashflow(items, dims, rows, name, net = 'Чистый денежный поток') {
    const R = rests(rows), out = [R.first], all = [];
    for (const s in FLOWS) {
      const l = items.filter(x => x.s === s), side = t => l.filter(x => x.t === t), v = mix([tally(side('in')), 1], [tally(side('out')), -1]); all.push([v, 1]); out.push(row0('s', FLOWS[s], v, { key: s, items: l, many: l.length > 0 }));
      for (const [t, n] of [['in', 'Поступило'], ['out', 'Заплачено']]) { const q = side(t); if (!q.length) continue; const key = s + '/' + t; out.push({ c: 'g', lv: 1, key, up: [s], n, path: [FLOWS[s], n], v: tally(q), items: q, t, many: true }); rowsOf(out, tree(q, dims), { t, lv: 2, up: [s, key], path: [FLOWS[s], n], name }); }
    }
    return [...out, row0('r', net, mix(...all)), ...R.last];
  }
  const yearsOf = months => [...new Set(months.map(m => m.slice(0, 4)))], quartersOf = (months, y) => [...new Set(months.filter(m => m.startsWith(y)).map(quarter))], inQuarter = (months, q) => months.filter(m => quarter(m) === q);
  const ROMAN = ['I', 'II', 'III', 'IV'], quarterName = q => `${ROMAN[q.slice(6) - 1]} кв`;
  /** Та же таблица для Excel: каждая группа — своим столбцом, чтобы работали фильтры. */
  function csv(months, list, heads) {
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(,\d+)?%?$/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, dec = (a, n) => a.toFixed(n).replace('.', ',');
    const cols = [...yearsOf(months).flatMap(y => [...quartersOf(months, y).flatMap(q => [...inQuarter(months, q), q]), y]), ''], title = k => !k ? 'Всего' : k.length === 4 ? k + ', итог' : k.includes('Q') ? `${quarterName(k)} ${k.slice(0, 4)}` : `${k.slice(5)}.${k.slice(0, 4)}`;
    const names = l => { const p = l.many ? [...l.path, 'Всего'] : l.path; return heads.map((_, i) => p[i] || ''); }, sum = (l, k) => l.c === 'p' ? l.v[k] === undefined ? '' : dec(l.v[k] * 100, 1) + '%' : dec((l.v[k] || 0) / 100, 2);
    return '\ufeff' + [[...heads, ...cols.map(title)], ...list.map(l => [...names(l), ...cols.map(k => sum(l, k))])].map(r => r.map(cell).join(';')).join('\r\n');
  }
  return { EVERY, lastDay, span, side, dueDay, isDue, agenda, forecast, onceBy, matcher, quarter, keysOf, tally, mix, tree, rowsOf, row0, pivot, FLOWS, cashflow, yearsOf, quartersOf, inQuarter, quarterName, csv };
})();
globalThis.PlanCore = PlanCore;
