'use strict';
/* Расчёты «Учёта компаний»: ничего не знает об экране и сети, проверяется отдельно (tests/company.test.mjs).
 * Данные D: { base, wallet, group, art, ptype, party, project, repeat, op } — в каждом Map номер → запись, и rates: валюта → [[дата, курс]] по порядку дат.
 * Операция: t in | out | move; d — дата оплаты, m — месяц начисления; a — сумма в сотых долях валюты кошелька w; у перевода w2 и, если валюты разные, a2.
 * tech — деньги банка на минуту (временное превышение остатка): остаток меняют, но это не доход и не расход. */
const CoCore = (() => {
  const KINDS = ['wallet', 'group', 'art', 'ptype', 'party', 'project', 'repeat', 'asset', 'set', 'op'], BASE = 'KGS';
  const CUR = { KGS: 'сом', USD: '$', EUR: '€', RUB: '₽', KZT: '₸', CNY: '¥', TRY: '₺', AED: 'AED', UZS: 'UZS' };
  const TYPES = { in: 'Приход', out: 'Расход', move: 'Перевод' }, { EVERY, span, lastDay, dueDay, isDue, side } = PlanCore;
  const empty = () => { const D = { base: BASE, rates: {}, ops: [] }; for (const k of KINDS) D[k] = new Map(); return D; };
  /** Строки с сервера → данные. Удалённых здесь уже нет. */
  function build(rows) {
    const D = empty();
    for (const { k, i, r, d } of rows) if (k === 'rate') (D.rates[d.c] ||= []).push([d.d, d.v]); else D[k]?.set(i, { ...d, id: i, r });
    for (const c in D.rates) D.rates[c].sort((a, b) => a[0] < b[0] ? -1 : 1);
    D.ops = [...D.op.values()].sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.at || '') < (b.at || '') ? -1 : (a.at || '') > (b.at || '') ? 1 : a.r - b.r || (a.id < b.id ? -1 : 1));
    return D;
  }

  /* ── Валюты ── */
  /** Курс на день: последний известный к этому дню, а если раньше ничего нет — первый. null — курса нет совсем. */
  function rate(D, c, d) {
    if (c === D.base) return 1; const l = D.rates[c]; if (!l?.length) return null;
    let a = 0, b = l.length; while (a < b) { const m = a + b >> 1; if (l[m][0] <= d) a = m + 1; else b = m; }
    return l[Math.max(0, a - 1)][1];
  }
  const toBase = (D, a, c, d) => { const r = rate(D, c, d); return r === null ? null : Math.round(a * r); };
  const fromBase = (D, a, c, d) => { const r = rate(D, c, d); return r === null ? null : Math.round(a / r); };
  const curOf = (D, w) => D.wallet.get(w)?.cur || D.base;
  /** Сумма операции в основной валюте; без курса — 0, а валюта попадает в miss: отчёт обязан об этом сказать. */
  const val = (D, x, miss) => { const c = curOf(D, x.w), v = toBase(D, x.a, c, x.d); if (v === null) { miss?.add(c); return 0; } return v; };

  /* ── Остатки ── */
  function balances(D, upto = '9999', { before = false } = {}) {
    const m = new Map([...D.wallet.values()].map(w => [w.id, w.open || 0])), add = (w, a) => { if (m.has(w)) m.set(w, m.get(w) + a); };
    for (const x of D.ops) { if (before ? x.d >= upto : x.d > upto) break; if (x.t === 'in') add(x.w, x.a); else add(x.w, -x.a); if (x.t === 'move') add(x.w2, x.a2 ?? x.a); }
    return m;
  }
  function total(D, bal, d, miss) { let s = 0; for (const [w, a] of bal) { const c = curOf(D, w), v = toBase(D, a, c, d); if (v === null) { if (a) miss?.add(c); } else s += v; } return s; }

  /* ── Отбор ── */
  const MONEY = x => x.t !== 'move' && !x.tech;                       // настоящий доход или расход
  const inPeriod = (s, p) => !p || s.startsWith(p);
  const artOf = (D, x) => D.art.get(x.art);
  const low = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е');
  const text = (D, x) => low([x.n, x.who, x.det, artOf(D, x)?.n, D.party.get(x.p)?.n, D.project.get(x.pr)?.n, D.wallet.get(x.w)?.n, D.wallet.get(x.w2)?.n].join(' '));
  /** f: { t, w, art ('-' без статьи), g ('-' статья без вида), p, ty вид контрагента, pr, m период, by 'd'|'m', q текст, ids — только эти операции } */
  function filter(D, f = {}) {
    const words = low(f.q).split(/\s+/).filter(Boolean), sum = f.q && FinCore.parseMoney(f.q), ids = f.ids && new Set(f.ids);
    return D.ops.filter(x => {
      if (ids && !ids.has(x.id)) return false;
      if (f.t && (f.t === 'tech' ? !x.tech : x.t !== f.t || x.tech)) return false;
      if (f.w && x.w !== f.w && x.w2 !== f.w || f.p && (f.p === '-' ? x.p || !MONEY(x) : x.p !== f.p) || f.pr && (f.pr === '-' ? x.pr || !MONEY(x) : x.pr !== f.pr)) return false;
      if (f.art && (f.art === '-' ? x.art || !MONEY(x) : x.art !== f.art) || f.g && (!MONEY(x) || !x.art || (artOf(D, x)?.g || '-') !== f.g) || f.ty && (!MONEY(x) || !x.p || (D.party.get(x.p)?.ty || '-') !== f.ty)) return false;
      if (f.m && !inPeriod(f.by === 'm' ? x.m : x.d, f.m)) return false;
      if (!words.length || sum && x.a === sum) return true;
      const hay = text(D, x);
      return words.every(w => hay.includes(w));
    });
  }

  /* ── Срезы ── */
  /** Сумма списка в основной валюте: t — вкладка (in, out, move), без неё — приход минус расход; w — на сколько изменился этот кошелёк. */
  function sum(D, list, t, w, miss) {
    let s = 0; for (const x of list) {
      if (w && x.t === 'move') { const to = x.w2 === w, v = to ? toBase(D, x.a2 ?? x.a, curOf(D, w), x.d) : val(D, x, miss); if (v === null) miss?.add(curOf(D, w)); else s += to ? v : -v; }
      else if (t === 'move' || t === 'tech' ? true : w || MONEY(x)) s += t ? val(D, x, miss) : x.t === 'in' ? val(D, x, miss) : -val(D, x, miss);
    } return s;
  }
  const SLICES = { d: 'По дням', m: 'По месяцам', art: 'По статьям', p: 'По контрагентам', pr: 'По проектам', w: 'По кошелькам' };
  /** Какие поля отбора занимает срез: выбор в нём заменяет только их, остальной отбор остаётся. */
  const SLICE_F = { d: ['m', 'by'], m: ['m', 'by'], art: ['g', 'art'], p: ['ty', 'p'], pr: ['pr'], w: ['w'] };
  /** Список → дерево среза: [{ id, n название, f отбор, rows, w?, sub? }]. Крупные сверху, месяцы — новые сверху. Каждая запись попадает в один узел; только перевод виден у обоих кошельков. */
  function slice(D, list, by) {
    const split = (l, f) => { const m = new Map(); for (const x of l) { const k = f(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); } return m; }, all = l => l.reduce((s, x) => s + val(D, x), 0);
    const size = l => l.map(e => [all(e.rows), e]).sort((a, b) => (a[1].id.endsWith(':-') - b[1].id.endsWith(':-')) || b[0] - a[0]).map(e => e[1]), name = (k, id) => D[k].get(id)?.n ?? 'Не найдено';
    if (by === 'd' || by === 'm') return [...split(list, x => x.d.slice(0, 4))].sort((a, b) => a[0] < b[0] ? 1 : -1).map(([y, l]) => ({ id: 'm:' + y, n: y, f: { m: y }, rows: l, sub: [...split(l, x => x.d.slice(0, 7))].sort((a, b) => a[0] < b[0] ? 1 : -1).map(([m, q]) => ({ id: 'm:' + m, n: FinCore.MONTHS[+m.slice(5) - 1], f: { m }, rows: q })) }));
    if (by === 'w') { const m = new Map(); for (const x of list) for (const w of new Set([x.w, x.w2])) if (w) m.set(w, [...m.get(w) || [], x]); return size([...m].map(([w, l]) => ({ id: 'w:' + w, n: name('wallet', w), f: { w }, rows: l, w }))); }
    const money = list.filter(MONEY), rest = [['move', 'Переводы'], ['tech', 'Технические']].map(([t, n]) => ({ id: 't:' + t, n, f: { t }, rows: list.filter(x => t === 'tech' ? x.tech : x.t === 'move') })).filter(e => e.rows.length);
    const flat = (l, key, k, none) => size([...split(l, x => x[key] || '')].map(([i, q]) => ({ id: key + ':' + (i || '-'), n: i ? name(k, i) : none, f: { [key]: i || '-' }, rows: q })));
    const deep = (key, k, up, upKey, upK, none, noUp) => { const l = money.filter(x => x[key]), no = money.filter(x => !x[key]); return size([...split(l, x => D[k].get(x[key])?.[up] || '')].map(([g, q]) => ({ id: upKey + ':' + (g || '-'), n: g ? name(upK, g) : noUp, f: { [upKey]: g || '-' }, rows: q, sub: flat(q, key, k, none) }))).concat(flat(no, key, k, none)); };
    if (by === 'pr') return [...flat(money, 'pr', 'project', 'Без проекта'), ...rest];
    if (by === 'art') return [...deep('art', 'art', 'g', 'g', 'group', 'Без статьи', 'Без вида'), ...rest];
    return [...(money.some(x => D.party.get(x.p)?.ty) ? deep('p', 'party', 'ty', 'ty', 'ptype', 'Без контрагента', 'Вид не указан') : flat(money, 'p', 'party', 'Без контрагента')), ...rest];
  }

  /* ── Отчёты ── */
  /** Движение денег по датам оплаты: было, пришло, ушло, стало. tech — технические суммы банка, diff — переоценка валют. */
  function flow(D, months) {
    const miss = new Set(), per = new Map(months.map(m => [m, { m, in: 0, out: 0, tech: 0 }]));
    for (const x of D.ops) { const r = per.get(x.d.slice(0, 7)); if (!r || x.t === 'move') continue; const v = val(D, x, miss); if (x.tech) r.tech += x.t === 'in' ? v : -v; else r[x.t] += v; }
    const rows = months.map(m => { const r = per.get(m), a = m + '-01', z = lastDay(m); r.was = total(D, balances(D, a, { before: true }), FinCore.addDays(a, -1), miss); r.now = total(D, balances(D, z), z, miss); r.diff = r.now - r.was - r.in + r.out - r.tech; return r; });
    return { rows, miss };
  }
  /** Кошельки за период: было, пришло, ушло, переводы, стало — в валюте кошелька. */
  function wallets(D, p) {
    const [a, z] = Array.isArray(p) ? p : p ? p.length === 4 ? [p + '-01-01', p + '-12-31'] : [p + '-01', lastDay(p)] : ['', '9999'], was = a ? balances(D, a, { before: true }) : new Map([...D.wallet.values()].map(w => [w.id, w.open || 0])), now = balances(D, z);
    const m = new Map([...D.wallet.values()].map(w => [w.id, { w, was: was.get(w.id), in: 0, out: 0, move: 0, tech: 0, now: now.get(w.id) }]));
    for (const x of D.ops) if (x.d >= a && x.d <= z) { const r = m.get(x.w), q = m.get(x.w2); if (x.t === 'move') { if (r) r.move -= x.a; if (q) q.move += x.a2 ?? x.a; } else if (r) { if (x.tech) r.tech += x.t === 'in' ? x.a : -x.a; else r[x.t] += x.a; } }
    return [...m.values()].filter(r => !r.w.off || r.was || r.now || r.in || r.out || r.move);
  }
  /* Строка ОПУ и раздел ОДДС: свои у статьи (pl, cf), а если не заданы — по названиям вида и статьи */
  const PL = { in: { rev: 'Выручка', oinc: 'Прочие доходы' }, out: { cogs: 'Себестоимость', opex: 'Операционные расходы', oth: 'Банк, проценты, налоги' } }, LIFE = 36, SMALL = 1000000;
  /** Настройки амортизации компании: life — обычный срок в месяцах, min — дешевле этого сразу расход, same — списывать с месяца покупки, а не со следующего. */
  const setOf = D => ({ life: LIFE, min: SMALL, ...D.set.get('assets') }), lifeOf = (D, art) => art?.life || setOf(D).life;
  const plOf = (D, t, a) => {
    if (!a) return t === 'in' ? 'oinc' : 'opex'; if (PL[t][a.pl]) return a.pl; const g = low(D.group.get(a.g)?.n), n = low(a.n);
    return t === 'in' ? /прочи[ей] доход|процент/.test(g + ' ' + n) ? 'oinc' : 'rev' : /себестоим/.test(g || n) ? 'cogs' : /банк|налог|процент/.test(g || n) ? 'oth' : 'opex';
  };
  const cfOf = (D, t, a) => a?.cf || (!a?.np ? 'op' : a.inv || t === 'in' || /займ|заем|кредит|дивид|вложен|возврат/.test(low((D.group.get(a.g)?.n || '') + ' ' + a.n)) ? 'fin' : 'inv');
  /** Крупная покупка: в прибыль попадает не сразу, а частями. */
  const isBuy = (D, x) => { const a = artOf(D, x); return MONEY(x) && x.t === 'out' && !!a?.np && !a.inv && cfOf(D, 'out', a) === 'inv'; };
  /** Имущество на месяц upto. Крупная покупка попадает сюда сама; своя запись (asset) нужна, когда у вещи что-то задано вручную: ops — её покупки (несколько оплат — одна вещь), v и d — стоимость и дата, если покупки в учёте нет,
   *  m — с какого месяца списывать, life — срок, res — сколько вещь будет стоить в конце срока, wo — месяц, когда продали или списали, got или приход sop — за сколько.
   *  Стоимость без res делится поровну на срок. Списали — остаток уходит в расход, продали — в результат продажи. items: [{ m, a, off | sale, got }] — сколько списано по месяцам. */
  function assets(D, upto, miss) {
    const S = setOf(D), out = [], taken = new Set(), none = { id: '', n: '' };
    const add = (id, r, ops, rec) => {
      const v = ops.length ? ops.reduce((s, x) => s + val(D, x, miss), 0) : rec.v || 0; if (!v) return; const z = ops.at(-1), x = { ...(ops[0] || {}), ...(rec ? { n: rec.n, d: ops[0]?.d || rec.d, p: rec.p || ops[0]?.p, art: rec.art || ops[0]?.art } : {}) }, art = artOf(D, x) || none, bought = z ? z.m : rec.d.slice(0, 7);
      const life = r.life || lifeOf(D, art), from = r.m || (S.same ? bought : FinCore.addMonths(bought, 1)), sop = r.sop && D.op.get(r.sop), wo = sop ? sop.m : r.wo, low = from < bought ? from : bought, gone = wo && wo <= upto ? wo < low ? low : wo : '', base = Math.max(0, v - (r.res || 0)), items = []; let done = 0;
      for (let i = 0; i < life; i++) { const m = FinCore.addMonths(from, i); if (m > upto || gone && m >= gone) break; const to = Math.round(base * (i + 1) / life); items.push({ m, a: to - done }); done = to; }
      const got = gone ? sop ? val(D, sop, miss) : r.got || 0 : 0, sale = got > 0 ? { got, rest: v - done, op: sop ? sop.id : '' } : null;
      if (gone && (done < v || sale)) { items.push({ m: gone, a: v - done, ...(sale ? { sale: 1, got } : { off: 1 }) }); done = v; }
      for (const q of ops) taken.add(q.id); out.push({ id, x, art, rec, ops, v, res: r.res || 0, life, per: Math.round(base / life), from, to: FinCore.addMonths(from, life - 1), done, left: v - done, gone, sale, items });
    };
    for (const r of D.asset.values()) { const ops = (r.ops || []).map(i => D.op.get(i)).filter(x => x && x.t === 'out' && MONEY(x) && !taken.has(x.id)).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); if (ops.length || r.v && !r.ops?.length) add(r.id, r, ops, r); }
    for (const x of D.ops) if (!taken.has(x.id) && isBuy(D, x) && (x.life || val(D, x, miss) >= S.min)) add(x.id, { life: x.life, wo: x.wo }, [x], null);
    return out;
  }
  /** Чем показать сумму имущества в отчёте: покупка — одна операция, иначе вся вещь. */
  const assetKey = a => a.ops.length === 1 ? a.ops[0].id : 'asset:' + a.id;
  /** Отчёт о прибылях и убытках по месяцу начисления: строки для таблицы (PlanCore.rowsOf). p — год или пусто; dims, sift, sort — группировка, отбор и порядок таблицы; rest — чего в прибыли нет: вложения, займы и покупки, которые списываются частями. */
  function profit(D, now, p = '', name = (k, t, id) => id, { dims = ['g', 'art'], sift = q => q, sort } = {}) {
    const miss = new Set(), rest = { in: 0, out: 0 }, cm = now.slice(0, 7), seen = new Set([cm]), own = assets(D, cm, miss), big = new Set(own.flatMap(a => a.ops.map(x => x.id))), sold = new Set(own.map(a => a.sale?.op).filter(Boolean)), first = D.ops.reduce((m, x) => x.m < m ? x.m : m, cm), bare = new Set(); let items = [];
    for (const x of D.ops) if (MONEY(x)) {
      const art = artOf(D, x), small = isBuy(D, x) && !big.has(x.id), a = val(D, x, miss); seen.add(x.m); if (!inPeriod(x.m, p) || sold.has(x.id)) continue; if (!art && !big.has(x.id)) bare.add(x.id);
      if (big.has(x.id) || art?.np && !small) { rest[x.t] += a; continue; } items.push({ s: small ? 'opex' : plOf(D, x.t, art), t: x.t, x: x.id, m: x.m, a, g: art ? art.g || '~' : '', art: x.art, p: x.p, pr: x.pr });
    }
    for (const q of own) for (const i of q.items) { if (!q.ops.length && i.m < first) continue;      // списанное до начала учёта в отчёт не идёт
      seen.add(i.m); const at = { x: assetKey(q), m: i.m, g: q.art.id ? q.art.g || '~' : '', p: q.x.p, pr: q.x.pr }; if (inPeriod(i.m, p)) items.push(i.sale ? { ...at, x: 'asset:' + q.id, s: 'sale', t: 'in', a: i.got - i.a, art: q.art.id } : { ...at, s: 'am', t: 'out', a: i.a, art: i.off ? '~off' : q.art.id }); }
    let months = FinCore.monthsOf(seen).filter(m => inPeriod(m, p)); if (!months.length) months = [p + '-01']; const all = items; ({ items, months } = sift({ items, months, rows: null }));
    const lines = [], V = {}, { tally, mix, tree, rowsOf, row0 } = PlanCore;
    const part = (s, n, t) => { const l = items.filter(x => x.s === s), nodes = tree(l, dims, sort); V[s] = tally(l); lines.push(row0('s', n, V[s], { key: s, t, items: l, many: l.length > 0 })); rowsOf(lines, nodes, { t, lv: 1, up: [s], path: [n], name }); };
    const result = (k, n, pc, ...list) => { V[k] = mix(...list); const v = {}; for (const m in V.rev) if (V.rev[m] > 0) v[m] = (V[k][m] || 0) / V.rev[m]; lines.push(row0('r', n, V[k], { key: k }), row0('p', pc, v, { key: k + '%' })); };
    part('rev', 'Выручка', 'in'); part('cogs', 'Себестоимость', 'out'); result('gross', 'Валовая прибыль', 'Валовая рентабельность', [V.rev, 1], [V.cogs, -1]);
    part('opex', 'Операционные расходы', 'out'); result('ebitda', 'Прибыль до амортизации (EBITDA)', 'Рентабельность по EBITDA', [V.gross, 1], [V.opex, -1]);
    part('am', 'Амортизация', 'out'); result('oper', 'Операционная прибыль', 'Операционная рентабельность', [V.ebitda, 1], [V.am, -1]);
    if (own.some(a => a.sale)) part('sale', 'Результат от продажи имущества', 'in');
    part('oinc', 'Прочие доходы', 'in'); part('oth', 'Банк, проценты, налоги', 'out'); result('net', 'Чистая прибыль', 'Чистая рентабельность', [V.oper, 1], [V.sale || {}, 1], [V.oinc, 1], [V.oth, -1]);
    return { months, lines, V, rest, miss, bare: [...bare], items: all };
  }
  /** Сумма по полю f (art, p, pr) за период: [{ id, in, out, n }] — крупные сверху. by — по какой дате. */
  function by(D, f, p, date = 'd') {
    const m = new Map(), miss = new Set();
    for (const x of D.ops) if (MONEY(x) && inPeriod(x[date], p)) { const k = x[f] || '', r = m.get(k) || m.set(k, { id: k, in: 0, out: 0, n: 0 }).get(k); r[x.t] += val(D, x, miss); r.n++; }
    return { rows: [...m.values()].sort((a, b) => (b.in + b.out) - (a.in + a.out)), miss };
  }
  /** Вложения: операции по статьям с отметкой inv. Инвестор — контрагент записи. Возврат уменьшает. */
  function invest(D, p = '') {
    const m = new Map(), miss = new Set(), ops = [];
    for (const x of D.ops) if (MONEY(x) && artOf(D, x)?.inv && inPeriod(x.d, p)) { const v = val(D, x, miss), r = m.get(x.p || '') || m.set(x.p || '', { id: x.p || '', in: 0, out: 0, n: 0, first: x.d, last: x.d }).get(x.p || ''); r[x.t] += v; r.n++; r.last = x.d; ops.push({ ...x, v }); }
    return { rows: [...m.values()].sort((a, b) => (b.in - b.out) - (a.in - a.out)), ops, miss };
  }

  /* ── Платежи и поступления. Правило «оплачен» — то же, что в private.co_paid на сервере ── */
  /** Операция, закрывшая платёж: привязанная к нему, а иначе — с тем же контрагентом (и статьёй). У разового без привязки должна совпасть и сумма.
   *  Примерный (ap) закрывает любая сумма, и без контрагента хватает статьи. */
  const own = (D, r) => D.ops.find(x => x.t === side(r) && x.rep === r.id && (x.per || x.d.slice(0, 7)) >= r.m), ONCE = new WeakMap(), like = (r, x) => x.t === side(r) && !x.rep && (r.p ? x.p === r.p : r.ap && r.art) && (!r.art || x.art === r.art);
  function once(D) {
    if (!ONCE.has(D)) ONCE.set(D, PlanCore.onceBy([...D.repeat.values()].filter(r => !r.skip?.includes(r.m) && !own(D, r)), D.ops, (r, x) => like(r, x) && (r.ap || x.a === r.a) && x.d >= PlanCore.since(r)));
    return ONCE.get(D);
  }
  function paidBy(D, r, ym) {
    const t = side(r);
    if (!r.ev) return own(D, r) || once(D).get(r.id) || null;
    return D.ops.find(x => x.t === t && x.rep === r.id && (x.per || x.d.slice(0, 7)) === ym) || D.ops.find(x => like(r, x) && x.d.startsWith(ym)) || null;
  }
  const paid = (D, r, ym) => !!r.skip?.includes(ym) || !!paidBy(D, r, ym);
  /** Для календаря: true — пропущен, операция — оплачен, null — ждёт. */
  const paidFor = D => (r, ym) => r.skip?.includes(ym) || paidBy(D, r, ym);
  /** Что ждёт оплаты: просроченное (постоянные — не дальше полугода) и ближайший срок каждого платежа впереди. */
  function dues(D, now, back = 6) {
    const next = new Set();
    return PlanCore.agenda([...D.repeat.values()], { now, to: lastDay(FinCore.addMonths(now.slice(0, 7), 12)), paid: paidFor(D), back }).filter(e => !e.paid && (e.late || !next.has(e.r.id) && next.add(e.r.id)));
  }
  /** Для сводной таблицы и движения денег: доходы и расходы по дате оплаты (d) или месяцу начисления (m); s — раздел движения денег. Без статьи — вид '', статья без вида — «~». p — год или пусто. */
  function crossData(D, by, now, p = '') {
    const miss = new Set(), items = [], seen = new Set([now.slice(0, 7)]), sold = new Set([...D.asset.values()].map(a => a.sop).filter(Boolean));
    for (const x of D.ops) if (MONEY(x) || by === 'd') { const m = by === 'm' ? x.m : x.d.slice(0, 7), art = artOf(D, x); seen.add(m); if (MONEY(x) && inPeriod(m, p)) items.push({ t: x.t, x: x.id, d: x.d, m, a: val(D, x, miss), g: x.art ? art?.g || '~' : '', art: x.art, p: x.p, pr: x.pr, w: x.w, s: sold.has(x.id) ? 'inv' : cfOf(D, x.t, art) }); }
    let months = FinCore.monthsOf(seen).filter(m => inPeriod(m, p)); if (!months.length) months = [p + '-01'];
    const f = by === 'd' && flow(D, months); if (f) for (const c of f.miss) miss.add(c); return { items, months, rows: f ? f.rows : null, miss };
  }

  /* ── Начальные справочники новой компании: названия общие, их можно переименовать ── */
  function seed(id = FinCore.newId) {
    const items = [], add = (k, d) => { const i = id(); items.push({ k, i, r: 0, d }); return i; };
    const G = (n, t, arts) => { const g = add('group', { n }); for (const a of arts) { const [name, f] = Array.isArray(a) ? a : [a, {}]; add('art', { n: name, t, g, ...f }); } };
    G('Продажи', 'in', ['Оплата от клиентов', 'Абонентская плата', 'Услуги']);
    G('Прочие доходы', 'in', ['Проценты банка', 'Возврат от поставщика', 'Прочий доход']);
    G('Вложения', 'in', [['Вложения инвестора', { np: 1, inv: 1 }], ['Займ получен', { np: 1 }]]);
    G('Себестоимость', 'out', ['Подрядчики', 'Материалы и товар', 'Серверы и сервисы', 'Комиссия с оплат']);
    G('Зарплата', 'out', ['Зарплата', 'Премии', 'Взносы и налоги с зарплаты']);
    G('Маркетинг', 'out', ['Реклама', 'Продвижение']);
    G('Административные', 'out', ['Бухгалтерия', 'Аренда', 'Связь и интернет', 'Канцелярия и офис', 'Юридические услуги', 'Прочие расходы']);
    G('Банк и налоги', 'out', ['Комиссия банка', 'Налоги']);
    G('Крупные покупки', 'out', [['Оборудование', { np: 1 }], ['Разработка продукта', { np: 1 }]]);
    G('Возвраты и выплаты', 'out', [['Возврат вложений', { np: 1, inv: 1 }], ['Дивиденды', { np: 1 }], ['Возврат займа', { np: 1 }]]);
    for (const n of ['Клиент', 'Поставщик', 'Подрядчик', 'Инвестор', 'Сотрудник', 'Госорган']) add('ptype', { n });
    add('wallet', { n: 'Касса', cur: BASE });
    return items;
  }

  /* ── Таблица для Excel и обратно: одни и те же столбцы ── */
  const HEAD = ['Дата', 'Тип', 'Сумма', 'Валюта', 'Кошелёк', 'Кошелёк на', 'Пришло', 'Валюта пришло', 'Месяц начисления', 'Вид операции', 'Статья', 'Контрагент', 'Проект', 'Примечание', 'Документ', 'Строка выписки', 'Кто в выписке', 'Описание банка', 'Время'];
  const dec = a => (a / 100).toFixed(2).replace('.', ',');
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };      // текст, похожий на формулу, Excel не выполнит
  function toCsv(D, ops = D.ops) {
    const n = (k, id) => D[k].get(id)?.n || '';
    return '\ufeff' + [HEAD, ...ops.map(x => [x.d, x.tech ? (x.t === 'in' ? 'Технический приход' : 'Технический расход') : TYPES[x.t], dec(x.a), curOf(D, x.w), n('wallet', x.w), n('wallet', x.w2), x.a2 ? dec(x.a2) : '', x.w2 ? curOf(D, x.w2) : '', x.m, n('group', artOf(D, x)?.g), n('art', x.art), n('party', x.p), n('project', x.pr), x.n || '', x.link || '', (x.src || []).join(' | '), x.who || '', x.det || '', (x.at || '').slice(11)])].map(r => r.map(cell).join(';')).join('\r\n');
  }
  return { KINDS, BASE, CUR, TYPES, EVERY, HEAD, empty, build, rate, toBase, fromBase, curOf, val, balances, total, MONEY, artOf, text, filter, sum, SLICES, SLICE_F, slice, span, lastDay, flow, wallets, PL, LIFE, plOf, cfOf, isBuy, setOf, lifeOf, assets, assetKey, profit, by, invest, paid, paidBy, paidFor, crossData, dueDay, isDue, dues, seed, toCsv, low };
})();
globalThis.CoCore = CoCore;
