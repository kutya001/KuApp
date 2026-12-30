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

  /* ── Сводная таблица ── */
  /** items: [{ t: in | out, g вид, i статья, m «ГГГГ-ММ», a }], rows — движение денег по месяцам [{ m, was, now, tech, diff }].
   *  Суммы лежат в v по ключам: месяц, год и '' — за всё время. */
  function cross(items, months, rows = null) {
    const line = id => ({ id, v: {} }), add = (o, m, a) => { for (const k of [m, m.slice(0, 4), '']) o.v[k] = (o.v[k] || 0) + a; };
    const R = { months, years: [...new Set(months.map(m => m.slice(0, 4)))], in: { ...line('in'), groups: new Map() }, out: { ...line('out'), groups: new Map() }, net: line('net') };
    for (const x of items) {
      const s = R[x.t], g = x.g || '', i = x.i || ''; let G = s.groups.get(g); if (!G) s.groups.set(g, G = { ...line(g), arts: new Map() });
      let A = G.arts.get(i); if (!A) G.arts.set(i, A = line(i)); for (const o of [s, G, A]) add(o, x.m, x.a); add(R.net, x.m, x.t === 'in' ? x.a : -x.a);
    }
    const sort = m => [...m.values()].sort((a, b) => !a.id - !b.id || b.v[''] - a.v['']);      // без вида и без статьи — в конце
    for (const s of [R.in, R.out]) s.groups = sort(s.groups).map(g => ({ ...g, arts: sort(g.arts) }));
    if (rows) {
      for (const k of ['was', 'now', 'tech', 'diff']) R[k] = line(k);
      for (const r of rows) { for (const k of [r.m, r.m.slice(0, 4), '']) { R.was.v[k] ??= r.was; R.now.v[k] = r.now; } add(R.tech, r.m, r.tech || 0); add(R.diff, r.m, r.diff || 0); }
    }
    return R;
  }
  /** Строки таблицы по порядку: { c вид строки, a, b — два столбца слева, v, t, g, i }. name(t, g), item(t, i) — названия. */
  function lines(R, name, item) {
    const out = [], one = (c, a, b, o, more) => out.push({ c, a, b, v: o.v, ...more });
    for (const [t, n] of [['in', 'Доходы'], ['out', 'Расходы']]) {
      one('s', n, '', R[t], { t });
      for (const g of R[t].groups) if (g.arts.length === 1) one('g', name(t, g.id), item(t, g.arts[0].id), g, { t, g: g.id || '-', i: g.arts[0].id || '-' });
        else { one('g', name(t, g.id), 'Всего', g, { t, g: g.id || '-', many: 1 }); for (const a of g.arts) one('a', name(t, g.id), item(t, a.id), a, { t, g: g.id || '-', i: a.id || '-' }); }
    }
    one('s', 'Разница', '', R.net);
    if (R.was) { one('m', 'Было на начало', '', R.was); const some = o => Object.values(o.v).some(a => Math.abs(a) >= 50); if (some(R.tech)) one('m', 'Технические суммы', '', R.tech); if (some(R.diff)) one('m', 'Курсовая разница', '', R.diff); one('s', 'Стало на конец', '', R.now); }
    return out;
  }
  /** Та же таблица для Excel: в каждой строке оба названия, чтобы работали фильтры. */
  function csv(R, list, heads) {
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const cols = R.years.flatMap(y => [...R.months.filter(m => m.startsWith(y)), y]).concat(''), sum = a => ((a || 0) / 100).toFixed(2).replace('.', ',');
    return '\ufeff' + [['Раздел', ...heads, ...cols.map(k => !k ? 'Всего' : k.length === 4 ? k + ', итог' : `${k.slice(5)}.${k.slice(0, 4)}`)], ...list.map(l => [l.t ? { in: 'Доходы', out: 'Расходы' }[l.t] : 'Итоги', l.c === 's' && l.t ? 'Всего' : l.a, l.b, ...cols.map(k => sum(l.v[k]))])].map(r => r.map(cell).join(';')).join('\r\n');
  }
  return { EVERY, lastDay, span, side, dueDay, isDue, agenda, forecast, onceBy, matcher, cross, lines, csv };
})();
globalThis.PlanCore = PlanCore;
