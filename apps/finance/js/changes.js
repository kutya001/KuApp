'use strict';
/* Изменения «Моего учёта» по записям: что поменялось, как это отменить и как соединить правки с двух сторон. Без DOM и сети.
 * Нужен сайту (platform/js/saves.js — соединение правок с телефона и из Claude; chat.js — отмена) и серверу (supabase/functions/finance).
 *
 * Изменение: { l — список, id, a — было (null — не было), b — стало (null — удалено) }. Списки: tx, buys, log, cars, ev, dead и справочники. */
const FinChanges = (() => {
  const C = FinCore, REFS = C.ALL, LISTS = [...REFS, 'cars', 'log', 'ev', 'buys', 'plans', 'tx'], TOP = ['tx', 'buys', 'plans'];
  /** В каком порядке отменять: сначала записи, потом справочники, на которые они ссылаются. */
  const BACK = ['dead', 'tx', 'buys', 'plans', 'ev', 'log', 'cars', 'items', 'kinds', 'srcs', 'parties', 'pkinds', 'ikinds', 'wallets', 'prods', 'pcats'];
  /** Ключи хранилища, которыми владеет учёт. */
  const own = k => k === 'finance_ref' || k === 'finance_auto' || k === 'finance_extra' || k === 'finance_plan' || k.startsWith(C.VIEWS) || k.startsWith(C.PFX);
  const get = (D, l) => TOP.includes(l) ? D[l] : REFS.includes(l) ? D.ref[l] : D.auto[l];
  const set = (D, l, v) => { if (TOP.includes(l)) D[l] = v; else if (REFS.includes(l)) D.ref[l] = v; else D.auto[l] = v; };
  /** Запись → строка для сравнения: порядок полей и пустые поля не важны. */
  const print = x => x ? JSON.stringify(Object.keys(x).sort().filter(k => x[k]).map(k => [k, x[k]])) : '';
  const same = (a, b) => a === b || print(a) === print(b);
  const byId = list => new Map(list.map(x => [x.id, x]));
  const byDate = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
  function sort(D) { C.sortTx(D.tx); D.buys.sort(byDate); D.auto.log.sort((a, b) => byDate(a, b) || a.km - b.km); }

  /** Что изменилось между двумя состояниями. */
  function diff(was, now) {
    const out = [];
    for (const l of LISTS) {
      const A = byId(get(was, l)), B = byId(get(now, l));
      for (const [id, b] of B) if (!same(A.get(id), b)) out.push({ l, id, a: A.get(id) || null, b });
      for (const [id, a] of A) if (!B.has(id)) out.push({ l, id, a, b: null });
    }
    const A = new Set(was.ref.dead), B = new Set(now.ref.dead);
    for (const id of B) if (!A.has(id)) out.push({ l: 'dead', id, a: null, b: { id } });
    for (const id of A) if (!B.has(id)) out.push({ l: 'dead', id, a: { id }, b: null });
    return out;
  }

  /** Номера, на которые в данных кто-то ссылается: «список|id». */
  function used(D) {
    const s = new Set(), add = (l, id) => { if (id) s.add(l + '|' + id); };
    for (const x of D.tx) { add('wallets', x.w); add('wallets', x.w2); add('kinds', x.k); add(x.t === 'e' ? 'items' : 'srcs', x.i); add('parties', x.p); }
    for (const x of D.buys) add('prods', x.p);
    for (const x of D.plans) { add('wallets', x.w); add('kinds', x.k); add(x.t === 'in' ? 'srcs' : 'items', x.i); add('parties', x.p); }
    for (const x of [...D.auto.log, ...D.auto.ev]) add('cars', x.c);
    for (const x of D.ref.items) add('kinds', x.k); for (const x of D.ref.prods) add('pcats', x.k); for (const x of D.ref.parties) add('pkinds', x.k);
    return s;
  }
  /** Вернуть как было. Запись, которую после этого поправили, не трогаем. Возвращает { done, kept } — сколько возвращено и оставлено. */
  function undo(D, ops) {
    let done = 0, kept = 0;
    for (const o of [...ops].sort((x, y) => BACK.indexOf(x.l) - BACK.indexOf(y.l))) {
      if (o.l === 'dead') { D.ref.dead = o.b ? D.ref.dead.filter(id => id !== o.id) : [...new Set([...D.ref.dead, o.id])]; continue; }
      if (!LISTS.includes(o.l)) continue;
      const list = get(D, o.l), i = list.findIndex(x => x.id === o.id), now = i < 0 ? null : list[i];
      if (!same(now, o.b)) { if (!same(now, o.a)) kept++; continue; }
      if (!o.a && used(D).has(o.l + '|' + o.id)) { kept++; continue; }
      if (!o.a) list.splice(i, 1); else if (i < 0) list.push(o.a); else list[i] = o.a;
      done++;
    }
    sort(D); return { done, kept };
  }

  /** Поля, изменённые с двух сторон: чужие правки берём, при споре об одном поле остаётся mine. */
  function fields(b, m, c) {
    const o = {}; for (const k of new Set([...Object.keys(m), ...Object.keys(c)])) { const v = (m[k] || 0) === (b?.[k] || 0) ? c[k] : m[k]; if (v !== undefined) o[k] = v; } return o;
  }
  /** Соединить: base — последнее общее состояние, mine — на устройстве, cloud — в облаке. Удаление уступает правке: лучше лишняя запись, чем пропавшая. */
  function merge(base, mine, cloud) {
    const D = C.emptyData();
    for (const l of LISTS) {
      const B = byId(get(base, l)), M = byId(get(mine, l)), K = byId(get(cloud, l)), out = [];
      for (const id of new Set([...M.keys(), ...K.keys()])) {
        const b = B.get(id), m = M.get(id), c = K.get(id), x = same(m, b) ? c : same(c, b) || same(m, c) ? m : !m || !c ? m || c : fields(b, m, c);
        if (x) out.push(x);
      }
      set(D, l, out);
    }
    const dead = [base, mine, cloud].map(x => new Set(x.ref.dead));
    D.ref.dead = [...new Set([...dead[1], ...dead[2]])].filter(id => dead[0].has(id) ? dead[1].has(id) && dead[2].has(id) : true);
    D.ref.cur = mine.ref.cur === base.ref.cur ? cloud.ref.cur : mine.ref.cur;
    // ссылка на запись справочника, которую другая сторона удалила, — вернуть запись
    for (let again = true; again;) { again = false; const need = used(D);
      for (const l of [...REFS, 'cars']) { const have = byId(get(D, l)); for (const from of [mine, cloud, base]) for (const x of get(from, l)) if (need.has(l + '|' + x.id) && !have.has(x.id)) { get(D, l).push(x); have.set(x.id, x); again = true; } } }
    for (const l of ['wallets', 'items']) {      // «по умолчанию» — только одна запись списка
      const defs = D.ref[l].filter(w => w.def), keep = defs.find(w => mine.ref[l].some(x => x.id === w.id && x.def)) || defs[0];
      if (defs.length > 1) D.ref[l] = D.ref[l].map(w => { if (!w.def || w === keep) return w; const { def, ...rest } = w; return rest; });
    }
    const views = v => JSON.stringify(v), [vb, vm, vc] = [base, mine, cloud].map(x => views(x.views));
    if (vm === vb) D.views = cloud.views; else if (vc === vb) D.views = mine.views; else { D.views = { cols: [...mine.views.cols], rows: [...mine.views.rows] }; C.addViews(D.views, cloud.views.cols, cloud.views.rows, true); }
    sort(D); return D;
  }
  /** То же для наборов { ключ: строка }. null — какая-то сторона не читается: соединять нельзя, решает человек. */
  function mergeRaw(base, mine, cloud) {
    const all = [base, mine, cloud].map(raw => C.deserialize(raw)); if (all.some(r => Object.keys(r.bad).length)) return null;
    return C.serialize(merge(...all.map(r => r.data)));
  }
  return { own, diff, undo, merge, mergeRaw, same, used, sort };
})();
globalThis.FinChanges = FinChanges;
