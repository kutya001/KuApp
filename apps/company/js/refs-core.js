'use strict';
/* Справочники таблицей: правила правки, группы, отбор и порядок — без экрана (tests/company.test.mjs). */
const RefCore = (() => {
  /** Поля-ссылки: поле → [справочник, на который ссылается, подпись пустого]. */
  const LINKS = { g: ['group', 'Без вида'], ty: ['ptype', 'Без вида'], p: ['party', 'Без заказчика'] };
  /** Чем можно группировать каждый справочник: первое — обычное. */
  const BY = { art: { g: 'По видам операций', t: 'Приход и расход', pl: 'По строкам ОПУ', cf: 'По разделам ОДДС' }, party: { ty: 'По видам', '': 'Без групп' }, project: { p: 'По заказчикам', '': 'Без групп' }, wallet: { cur: 'По валютам' }, group: { '': 'Без групп' }, ptype: { '': 'Без групп' } };
  /** Сколько на строке записей: у видов — сколько внутри строк, у остальных — сколько операций. */
  function used(D, k) {
    const m = new Map(), add = id => { if (id) m.set(id, (m.get(id) || 0) + 1); };
    if (k === 'group') for (const a of D.art.values()) add(a.g); else if (k === 'ptype') for (const p of D.party.values()) add(p.ty);
    else for (const x of D.ops) if (k === 'wallet') { add(x.w); if (x.w2 !== x.w) add(x.w2); } else add(x[{ art: 'art', party: 'p', project: 'pr' }[k]]);
    return m;
  }
  /** Крупная покупка: делится на срок службы. То же правило, что у CoCore.isBuy. */
  const buy = (D, a) => a.t === 'out' && !!a.np && !a.inv && CoCore.cfOf(D, 'out', a) === 'inv';
  /** Правка строки вместе с тем, что она за собой тянет: вложения всегда не в прибыли, лишние строка ОПУ и срок убираются. */
  function patch(D, k, x, p) {
    const o = { ...x, ...p }; if (k !== 'art') return o;
    if (p.inv) o.np = 1; else if ('np' in p && !p.np) o.inv = 0;
    if (o.np || !CoCore.PL[o.t][o.pl]) o.pl = ''; if (!buy(D, o)) o.life = 0; return o;
  }
  /** Почему так нельзя: текст или ''. */
  function bad(D, k, o, id, busy) {
    const was = id && D[k].get(id), same = f => [...D[k].values()].some(y => y.id !== id && f(y));
    if (!String(o.n || '').trim()) return 'Впишите название'; if (same(y => CoCore.low(y.n) === CoCore.low(o.n) && (k !== 'art' || y.t === o.t))) return 'Такое название уже есть';
    if (k === 'wallet' && o.acc && same(y => y.acc === o.acc)) return 'Этот счёт уже есть у другого кошелька';
    if (was && busy) for (const f of ['t', 'cur']) if (was[f] !== o[f]) return f === 't' ? 'По этой статье уже есть операции: приход и расход не меняются' : 'По этому кошельку уже есть операции: валюта не меняется';
    return '';
  }
  /** Группа строки: { id, n, o — порядок, set — что вписать новой строке этой группы }. */
  function group(D, k, by, x) {
    if (!by) return { id: '', n: '', o: 0, set: {} };
    if (LINKS[by] && !(k === 'wallet')) { const v = D[LINKS[by][0]].get(x[by]); return v ? { id: v.id, n: v.n, o: 0, set: { [by]: v.id } } : { id: '', n: LINKS[by][1], o: 1, set: {} }; }
    if (by === 'cur') return { id: x.cur, n: x.cur, o: x.cur === D.base ? 0 : 1, set: { cur: x.cur } };
    if (by === 't') return { id: x.t, n: x.t === 'in' ? 'Приход' : 'Расход', o: x.t === 'in' ? 0 : 1, set: { t: x.t } };
    if (by === 'pl') { if (x.np) return { id: 'np', n: 'Не в прибыли', o: 9, set: { t: x.t, np: 1 } }; const v = CoCore.plOf(D, x.t, x); return { id: v, n: CoCore.PL[x.t][v], o: ['rev', 'oinc', 'cogs', 'opex', 'oth'].indexOf(v), set: { t: x.t, pl: v } }; }
    const v = CoCore.cfOf(D, x.t, x); return { id: v, n: PlanCore.FLOWS[v], o: Object.keys(PlanCore.FLOWS).indexOf(v), set: { t: x.t, cf: v } };
  }
  const FILTERS = { none: { art: 'Без вида', party: 'Без вида' }, idle: { art: 'Без операций', party: 'Без операций', project: 'Без операций', wallet: 'Без операций', group: 'Пустые', ptype: 'Пустые' }, off: { art: 'Скрытые', party: 'Скрытые', project: 'Скрытые', wallet: 'Скрытые', group: 'Скрытые', ptype: 'Скрытые' } };
  /** Группы со строками: [{ id, n, set, rows }]. o: { by, q — поиск, f — отборы, sort: { k, d }, val(x, k) — значение столбца }. Скрытые — в конце группы; пустые виды видны, пока нет отбора. */
  function table(D, k, { by = '', q = '', f = [], sort, val, use = used(D, k) } = {}) {
    const words = CoCore.low(q).split(/\s+/).filter(Boolean), m = new Map(), link = LINKS[by], cmp = new Intl.Collator('ru', { numeric: true }).compare;
    const hay = x => CoCore.low([x.n, x.det, x.acc, ...Object.keys(LINKS).map(l => D[LINKS[l][0]].get(x[l])?.n)].filter(Boolean).join(' '));
    if (link && by !== 'p' && !words.length && !f.length) for (const v of D[link[0]].values()) if (!v.off) m.set(v.id, { ...group(D, k, by, { [by]: v.id }), rows: [] });
    for (const x of D[k].values()) {
      if (f.includes('none') && x[k === 'art' ? 'g' : 'ty'] || f.includes('off') && !x.off || f.includes('idle') && use.get(x.id) || words.length && !words.every(w => hay(x).includes(w))) continue;
      const g = group(D, k, by, x), r = m.get(g.id) || m.set(g.id, { ...g, rows: [] }).get(g.id); r.rows.push(x);
    }
    const name = (a, b) => cmp(a.n, b.n), v = (x, s) => { const a = val(x, s.k); return a === undefined || a === null ? '' : a; };
    const line = (a, b) => { if (!sort) return (a.off || 0) - (b.off || 0) || name(a, b); const p = v(a, sort), r = v(b, sort); return (p === '') - (r === '') || (typeof p === 'number' && typeof r === 'number' ? p - r : cmp(String(p), String(r))) * sort.d || name(a, b); };
    const out = [...m.values()].sort((a, b) => a.o - b.o || name(a, b)); for (const g of out) g.rows.sort(line);
    for (const g of out) if (k === 'art' && by === 'g' && g.rows.length) g.set = { ...g.set, t: g.rows.filter(x => x.t === 'in').length * 2 > g.rows.length ? 'in' : 'out' };      // в «Продажах» новая статья — приход
    return out;
  }
  return { LINKS, BY, FILTERS, used, buy, patch, bad, group, table };
})();
