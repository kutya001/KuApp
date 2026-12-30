'use strict';
/* Выписки банков и таблицы → записи. Без экрана и сети; читает книгу FinXlsx.
 * parse(book) → [{ bank, acc, from, to, open, close, client, rows }] — что написано в файлах; строка: { key, d, at, t in|out, a, who, det, tech, fee, to номер своего счёта }.
 * plan(statements, D, wallets) → что с этим делать: новое, уже записано, вторая сторона перевода. Ничего не записывает. */
const CoBank = (() => {
  const txt = v => String(v ?? '').replace(/\s+/g, ' ').trim(), low = s => txt(s).toLowerCase().replace(/ё/g, 'е');
  const money = v => typeof v === 'number' ? Math.round(v * 100) : FinCore.parseMoney(String(v ?? '').replace(/\s/g, '')) ?? null;
  const ACC = /(?<!\d)\d{16}(?!\d)/g, digits = s => String(s ?? '').replace(/[^0-9A-Za-z]/g, '');
  const day = s => { const m = /^(\d\d)[./](\d\d)[./](\d{4})(?:,?\s+(\d\d:\d\d(?::\d\d)?))?/.exec(txt(s)); if (m) { const d = FinCore.iso(m[3], m[2], m[1]); return d && { d, at: m[4] ? `${d} ${m[4].length === 5 ? m[4] + ':00' : m[4]}` : '' }; } const i = /^(\d{4}-\d\d-\d\d)(?: (\d\d:\d\d:\d\d))?/.exec(txt(s)); return i && FinCore.isDate(i[1]) ? { d: i[1], at: i[2] ? i[0] : '' } : null; };
  /** Где шапка таблицы: строка, в которой есть все эти слова. */
  const head = (rows, need) => { for (let i = 0; i < Math.min(rows.length, 60); i++) { const h = rows[i].c.map(low); if (need.every(n => h.some(x => x === n || x.startsWith(n)))) return { i, at: n => h.findIndex(x => x === n || x.startsWith(n)) }; } return null; };

  const firm = s => low(s).replace(/\d{8,}/g, ' ').replace(/[^a-zа-яңөү0-9]+/g, ' ').trim();

  /* ── Бакай Банк ── */
  function bakai(rows) {
    const h = head(rows, ['дата опер', '№ док', 'пополнение', 'списание', 'остаток']); if (!h) return null;
    const top = rows.slice(0, h.i).map(r => txt(r.c.find(v => v !== null && v !== ''))), acc = top.join(' ').match(ACC)?.[0], per = /с (\S+) по (\S+)/i.exec(top.find(s => /^с \d/i.test(s)) || '');
    if (!acc) throw new Error('В выписке не найден номер счёта');
    const cur = /([A-Z]{3})\s+\d{16}/.exec(top.join(' '))?.[1] || CoCore.BASE, client = txt(top.find(s => /^клиент/i.test(s))).replace(/^клиент:?\s*/i, ''), sum = s => { const m = /остаток:?\s*(-?[\d\s\u00a0]+(?:[.,]\d+)?)/i.exec(s || ''); return m ? money(m[1]) : null; };
    const S = { bank: 'Бакай Банк', acc, cur, client, from: day(per?.[1])?.d || '', to: day(per?.[2])?.d || '', open: sum(top.find(s => /входящий остаток/i.test(s))) ?? 0, close: null, rows: [], broken: 0 }, c = n => h.at(n), seen = new Map(); let bal = S.open;
    for (const { c: r } of rows.slice(h.i + 1)) {
      const first = txt(r.find(v => v !== null && v !== '')), d = day(r[c('дата опер')]);
      if (/исходящий остаток/i.test(first)) S.close = sum(first);
      if (!d) continue;
      const a = money(r[c('пополнение')]) || 0, b = money(r[c('списание')]) || 0; if (!a && !b) continue;
      const who = txt(r[c('отправитель')]), det = txt(r[c('детализация')]), doc = txt(r[c('№ док')]), at = day(r[c('дата исполнения')])?.at || '', left = money(r[c('остаток')]);
      let key = `${acc}:${d.d}:${doc}:${a}:${b}`; const n = (seen.get(key) || 0) + 1; seen.set(key, n); if (n > 1) key += ':' + n;
      bal += a - b; if (left !== null && left !== bal) { S.broken++; bal = left; }
      S.rows.push({ key, d: d.d, at, t: a > b ? 'in' : 'out', a: Math.abs(a - b), who, det, tech: /техническ\S* превышени/i.test(det), own: !!client && firm(who) === firm(client), accs: who.match(ACC) || [] });
    }
    S.close ??= bal; S.from ||= S.rows[0]?.d || ''; S.to ||= S.rows.at(-1)?.d || ''; return S;
  }

  /* ── Finik ── */
  function finik(rows) {
    const h = head(rows, ['дата', 'сумма', 'тип транзакции', 'статус', 'id']); if (!h) return null; const c = n => h.at(n), id = rows[h.i].c.findIndex(v => low(v) === 'id');
    const per = /с (\S+) по (\S+)/i.exec(rows.slice(0, h.i).map(r => r.c.map(txt).join(' ')).find(s => /за период/i.test(s)) || ''), S = { bank: 'Finik', acc: 'finik', cur: CoCore.BASE, client: '', from: day(per?.[1])?.d || '', to: day(per?.[2])?.d || '', open: null, close: null, rows: [], broken: 0, skipped: 0 }, seen = new Map();
    for (const { c: r } of rows.slice(h.i + 1)) {
      const d = day(r[c('дата')]), a = money(r[c('сумма')]), type = low(r[c('тип')]); if (!d || !a) continue;
      if (!low(r[c('статус')]).startsWith('успеш')) { S.skipped++; continue; }
      const fee = type.includes('комисси'), t = type.startsWith('пополнен') ? 'in' : 'out', at = n => c(n) < 0 ? '' : txt(r[c(n)]);
      let key = `finik:${txt(r[id]).slice(0, 100) || d.at || d.d}:${fee ? 'fee' : t}:${Math.abs(a)}`; const n = (seen.get(key) || 0) + 1; seen.set(key, n); if (n > 1) key += ':' + n;
      S.rows.push({ key, d: d.d, at: d.at, t, a: Math.abs(a), who: fee ? 'Finik' : t === 'in' ? at('отправитель') : at('получатель'), det: fee ? 'Комиссия: ' + at('название') : [at('название'), at('услуга'), at('комментарий')].filter(Boolean).join('. '), tech: false, own: false, fee, accs: [], all: t === 'out' && !fee ? r.map(digits).join(' ') : '' });
    }
    S.rows.reverse(); S.rows.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0); S.from ||= S.rows[0]?.d || ''; S.to ||= S.rows.at(-1)?.d || ''; return S;
  }

  /** Все выписки книги. Листы, которые не похожи на выписку, пропускаем; если не похож ни один — ошибка. */
  function parse(book) {
    const out = []; for (const s of book.sheets) { const x = bakai(s.rows) || finik(s.rows); if (x) out.push(x); }
    if (!out.length) throw new Error('Это не похоже на выписку. Понимаю выписки Бакай Банка и Finik в .xlsx и таблицу в виде «Выгрузить в Excel»');
    return out;
  }

  /* ── Память: как похожие строки разнесены раньше ── */
  const words = s => new Set(low(s).replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/g, ' ').replace(/\d[\d.:*\-/]*/g, ' ').replace(/[^a-zа-яңөү]+/g, ' ').split(' ').filter(w => w.length > 2));
  const alike = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n); };
  /** Оплата картой: банк пишет один и тот же длинный текст, а магазин — в самом конце. Сравниваем только магазин, без кодов вида «5AB2C». */
  const shop = s => { const x = /торговая точка(?: другого банка)?\s+(\S.*)$/.exec(low(s)); return x ? x[1].split(/[^a-z0-9а-яңөү]+/).filter((q, i, l) => q && q !== 'purchase' && (q === l.find(Boolean) || !/\d/.test(q))) : []; };
  const about = s => { const q = shop(s); return q.length ? new Set(q) : words(s); };
  const lead = (r, w) => `${w}|${r.t}|${low(r.who).replace(/\d+/g, '').trim()}|${shop(r.det)[0] || ''}`;
  function memory(D) {
    const m = new Map(); for (const x of D.ops) if (x.src && CoCore.MONEY(x) && (x.art || x.p)) { const k = lead(x, x.w), l = m.get(k) || m.set(k, []).get(k); l.push({ x, w: about(x.det) }); }
    return m;
  }
  /** Подсказка: самая похожая прежняя запись. Один и тот же получатель с разными статьями — только если описание очень похоже. */
  function guess(m, r, w) {
    const l = m.get(lead(r, w)); if (!l) return null; const me = about(r.det); let best = null, top = 0;
    for (let i = l.length - 1; i >= 0; i--) { const s = me.size || l[i].w.size ? alike(me, l[i].w) : 1; if (s > top + 1e-9) { top = s; best = l[i].x; } }
    if (!best) return null; const one = l.length > 1 && l.every(q => q.x.art === best.art && q.x.p === best.p);
    return top >= .6 || one && top >= .25 ? { art: best.art, p: best.p, pr: best.pr } : null;
  }
  /** Похожие строки одной загрузки — чтобы выбрать статью сразу всем. */
  const likeness = (r, w) => lead(r, w) + '|' + [...about(r.det)].slice(0, 8).join(' ');

  const mins = (a, b) => a.at && b.at ? Math.abs(Date.parse(a.at.replace(' ', 'T') + 'Z') - Date.parse(b.at.replace(' ', 'T') + 'Z')) / 6e4 : Math.abs(Date.parse(a.d) - Date.parse(b.d)) / 6e4;
  /** list — выписки, map — номер счёта → id кошелька. → { items: [{ key, st new|done|join, op, id, r, like, st0 }], checks }.
   *  join — запись уже есть: дополняем её второй стороной перевода или строкой выписки. ask — { x похожая запись, def }: спросить человека; ответы — say: ключ → same | other. */
  function plan(list, D, map, say = {}) {
    const have = new Map(); for (const x of D.ops) for (const k of x.src || []) have.set(k, x);
    const mem = memory(D), items = [], fresh = [], techAcc = new Set(), ownAcc = new Map(Object.entries(map).filter(([a]) => /^\d{16}$/.test(a)));
    for (const w of D.wallet.values()) if (w.acc && !ownAcc.has(w.acc) && w.acc.length === 16) ownAcc.set(w.acc, w.id);
    const fin = map.finik || [...D.wallet.values()].find(w => w.acc === 'finik')?.id, seen = new Set();
    for (const S of list) for (const r of S.rows) if (r.tech) for (const a of r.accs) if (a !== S.acc) techAcc.add(a);
    for (const S of list) for (const r of S.rows) {
      if (seen.has(r.key)) continue; seen.add(r.key); const w = map[S.acc], old = have.get(r.key), it = { key: r.key, r, w, S, st: 'new' }; items.push(it);
      if (old) { it.st = 'done'; it.id = old.id; continue; }
      const mate = r.accs.find(a => a !== S.acc && ownAcc.has(a)), away = r.all && [...ownAcc].find(([a]) => r.all.includes(a));
      it.w2 = mate ? ownAcc.get(mate) : away ? away[1] : /quickpay/i.test(r.det) && r.t === 'in' && fin && fin !== w ? fin : null;
      if (it.w2 === w) it.w2 = null;
      it.via = !it.w2 && !r.tech && /перевод/i.test(r.det) && (r.own || r.accs.some(a => techAcc.has(a)));      // перевод самой себе, а другая сторона не названа. Без слова «перевод» так выглядит и обычная оплата по QR
      fresh.push(it);
    }
    /* Перевод: у второй стороны та же сумма, обратный знак и близкое время. Если стороны называют друг друга — ищем до пяти дней, иначе — рядом по времени */
    const cur = id => D.wallet.get(id)?.cur || CoCore.BASE, HOUR = 60, DAY = 1440, close = (it, o) => it.r.at && o.at ? HOUR : DAY, names = (x, acc) => (x.who + ' ' + x.det).includes(acc);
    /** Ближайшая по времени из подходящих: max(q) — сколько минут допустимо, −1 — не подходит. */
    const near = (it, l, max) => { let best = null, t = Infinity; for (const q of l) { const lim = max(q); if (lim < 0) continue; const m = mins(it.r, q.r?.key ? q.r : q); if (m <= lim && m < t) { t = m; best = q; } } return best; };
    const raw = r => ({ who: r.who.slice(0, 300), det: r.det.slice(0, 700), ...(r.at ? { at: r.at } : {}) });
    const move = (it, w2, pal) => ({ t: 'move', d: it.r.d, m: it.r.d.slice(0, 7), a: it.r.a, ...(pal && pal.r.a !== it.r.a ? { a2: pal.r.a } : {}), ...(it.r.t === 'out' ? { w: it.w, w2 } : { w: w2, w2: it.w }), src: pal ? [it.key, pal.key] : [it.key], ...raw(it.r) });
    const done = new Set(), taken = new Set();
    for (const far of [0, 1]) for (const it of fresh) if (!done.has(it) && (it.w2 || it.via)) {
      const pal = near(it, fresh, q => {
        if (q === it || done.has(q) || q.r.t === it.r.t || q.w === it.w || q.r.tech) return -1; const both = it.w2 === q.w && q.w2 === it.w;
        if (cur(q.w) !== cur(it.w)) return !both ? -1 : far ? 2 * DAY : close(it, q.r); if (q.r.a !== it.r.a) return -1;
        if (both) return far ? 5 * DAY : close(it, q.r); if (!far) return -1;
        return it.w2 ? q.w === it.w2 && !q.w2 ? close(it, q.r) : -1 : q.via || q.w2 === it.w ? 10 : -1;
      });
      if (pal) { const [a, b] = it.r.t === 'out' ? [it, pal] : [pal, it]; a.op = move(a, b.w, b); a.pal = b; b.st = 'pair'; done.add(a); done.add(b); }
    }
    /** Записано вручную и похоже на эту строку: в тот же день — считаем той же операцией, до трёх дней — разными. Решает человек. */
    const byHand = (it, w2) => near(it, D.ops, x => x.src || taken.has(x.id) || x.a !== it.r.a || !(w2 ? x.t === 'move' && x.w === it.w && x.w2 === w2 : x.t === 'move' ? (it.r.t === 'out' ? x.w : x.w2) === it.w : x.t === it.r.t && x.w === it.w) ? -1 : 3 * DAY);
    const ask = (it, x, def) => { it.ask = { x, def }; return (say[it.key] ?? def) === 'same'; }, sameDay = (it, x) => x.d === it.r.d ? 'same' : 'other';
    const join = (it, x, op) => { taken.add(x.id); it.st = 'join'; it.id = x.id; it.op = op; };
    for (const it of done) if (it.op) { const x = byHand(it, it.op.w2); if (x && ask(it, x, sameDay(it, x))) { const { id, r, ...rest } = x; join(it, x, { ...rest, ...(it.op.a2 ? { a2: it.op.a2 } : {}), src: it.op.src, ...raw(it.r) }); } }
    /** Записана одна сторона перевода, а эта строка — вторая? [сколько минут допустимо, уверены ли: 1 — да, 0 — спросить (предлагаем «то же»), −1 — спросить (предлагаем «разные»)] */
    const half = (it, x) => {
      if (taken.has(x.id) || x.src?.length !== 1 || x.src[0].startsWith(it.S.acc + ':')) return null; const out = it.r.t === 'out';
      if (x.t === 'move') return x.a2 || x.a !== it.r.a || (out ? x.w : x.w2) !== it.w || it.w2 && it.w2 !== (out ? x.w2 : x.w) ? null : it.w2 || it.via ? [5 * DAY, 1] : [30, 0];
      if (x.t === it.r.t || x.w === it.w) return null; const named = names(x, it.S.acc);
      if (cur(x.w) !== cur(it.w)) return it.w2 === x.w && x.tech && named ? [2 * DAY, 1] : null; if (x.a !== it.r.a) return null;
      if (it.via) return x.tech ? [10, 1] : null; if (it.w2 !== x.w) return null;
      return named ? [5 * DAY, 1] : x.art || x.p ? [close(it, x), -1] : [close(it, x), 1];
    };
    const late = [...fresh.filter(it => it.w2), ...fresh.filter(it => it.via), ...fresh.filter(it => !it.w2 && !it.via)].filter(it => !done.has(it));      // сначала те, кто называет вторую сторону
    for (const it of late) {
      let x = near(it, D.ops, q => { const h = half(it, q); return h && h[1] === 1 ? h[0] : -1; }), yes = !!x;
      if (!x && (x = near(it, D.ops, q => { const h = half(it, q); return h && h[1] < 1 ? h[0] : -1; }))) yes = ask(it, x, half(it, x)[1] ? 'other' : 'same');
      if (yes) {
        const { id, r, art, tech, p, pr, rep, per, t, w, w2, a, ...rest } = x, out = it.r.t === 'out';
        join(it, x, t === 'move' ? { ...rest, t, w, w2, a, src: [...x.src, it.key] } : { ...rest, t: 'move', a: out ? it.r.a : a, ...(a !== it.r.a ? { a2: out ? a : it.r.a } : {}), ...(out ? { w: it.w, w2: w } : { w, w2: it.w }), src: [...x.src, it.key] }); continue;
      }
      const cross = it.w2 && cur(it.w2) !== cur(it.w), h = !it.ask && byHand(it);
      if (h && ask(it, h, sameDay(it, h))) { const { id, r, ...rest } = h; join(it, h, { ...rest, src: [it.key], ...raw(it.r) }); continue; }
      if (it.w2 && !cross) { it.op = move(it, it.w2); continue; }
      const own = it.via || cross, g = !it.r.tech && !own && guess(mem, it.r, it.w); it.hint = !!g; it.like = likeness(it.r, it.w);      // другая валюта: сколько пришло, скажет только вторая выписка — пока техническая сумма
      it.op = { t: it.r.t, d: it.r.d, m: it.r.d.slice(0, 7), a: it.r.a, w: it.w, src: [it.key], ...raw(it.r), ...(it.r.tech || own ? { tech: 1 } : {}), ...(g?.art ? { art: g.art } : {}), ...(g?.p ? { p: g.p } : {}), ...(g?.pr ? { pr: g.pr } : {}) };
    }
    return items;
  }
  /** Сверка: сколько выйдет в кошельке после записи и сколько пишет банк. */
  function checks(list, items, D, map) {
    const after = [...D.ops.filter(x => !items.some(i => i.st === 'join' && i.id === x.id)), ...items.filter(i => i.op && !i.skip).map(i => i.op)];
    return list.map(S => {
      const w = map[S.acc], W = D.wallet.get(w); let bal = (W ? W.open : S.open) || 0;      // кошелёк уже есть, а начального остатка нет — значит, ноль, а не остаток из выписки
      for (const x of after) if (!S.to || x.d <= S.to) { if (x.w === w) bal += x.t === 'in' ? x.a : -x.a; if (x.t === 'move' && x.w2 === w) bal += x.a2 ?? x.a; }
      const early = D.ops.some(x => (x.w === w || x.w2 === w) && x.d < S.from);
      return { S, w, bal, close: S.close, diff: S.close === null ? null : S.close - bal, early };
    });
  }

  /* ── Своя таблица: те же столбцы, что в «Выгрузить в Excel», и лист курсов «Дата, Валюта, Курс» ── */
  const isTable = book => book.sheets.some(s => head(s.rows, ['дата', 'тип', 'сумма', 'кошелек']) || head(s.rows, ['дата', 'валюта', 'курс']));
  /** → { items для сохранения, n записей, made: сколько завели в справочниках, same: уже были (строка выписки или точно такая же запись), bad: [строка, причина] } */
  function table(book, D, newId = FinCore.newId) {
    const R = { items: [], n: 0, made: 0, same: 0, bad: [] }, add = (k, d) => { const i = newId(); R.items.push({ k, i, r: 0, d }); return i; };
    const plain = s => txt(s).replace(/^'(?=[=+\-@])/, ''), names = {}; for (const k of ['wallet', 'group', 'art', 'party', 'project']) names[k] = new Map([...D[k].values()].map(x => [low(x.n) + (k === 'art' ? x.t : ''), x.id]));
    const ref = (k, n, more = {}) => { n = plain(n); if (!n) return ''; const key = low(n) + (more.t || ''); let id = names[k].get(key); if (!id) { id = add(k, { n: n.slice(0, 200), ...more }); names[k].set(key, id); R.made++; } return id; };
    const curs = new Map([...D.wallet.values()].map(w => [low(w.n), w.cur])), wrong = (n, c) => !!c && curs.has(low(plain(n))) && curs.get(low(plain(n))) !== c, purse = (n, c) => { const k = low(plain(n)); if (!curs.has(k)) curs.set(k, c || CoCore.BASE); return ref('wallet', n, { cur: curs.get(k) }); };
    const print = x => [x.d, x.t, x.a, x.w, x.w2 || '', x.art || '', x.p || '', txt(x.n)].join('|'), twin = new Map(); for (const x of D.ops) twin.set(print(x), (twin.get(print(x)) || 0) + 1);
    const have = new Set(D.ops.flatMap(x => x.src || [])), rates = new Set(Object.entries(D.rates).flatMap(([c, l]) => l.map(x => c + ':' + x[0])));
    for (const s of book.sheets) {
      const q = head(s.rows, ['дата', 'валюта', 'курс']), h = !q && head(s.rows, ['дата', 'тип', 'сумма', 'кошелек']), H = q || h; if (!H) continue;
      const cols = s.rows[H.i].c.map(low), at = n => cols.indexOf(n);
      for (const { r: no, c } of s.rows.slice(H.i + 1)) {
        const v = n => at(n) < 0 ? '' : c[at(n)] ?? '', d = day(v('дата'))?.d; if (!c.some(x => x !== null && x !== '')) continue;
        if (q) { const k = txt(v('валюта')).toUpperCase(), n = Number(String(v('курс')).replace(',', '.')); if (!d || !/^[A-Z]{3}$/.test(k) || !(n > 0)) { R.bad.push([no, 'курс не читается']); continue; } const i = k + ':' + d; if (rates.has(i)) { R.same++; continue; } rates.add(i); R.items.push({ k: 'rate', i, r: 0, d: { c: k, d, v: n } }); R.n++; continue; }
        const type = low(v('тип')), t = /перевод/.test(type) ? 'move' : /приход|доход|пополн/.test(type) ? 'in' : /расход|списан/.test(type) ? 'out' : '', a = money(v('сумма')), mv = v('месяц начисления'), m = txt(mv) ? FinCore.parseMonth(mv) : d?.slice(0, 7), code = n => { const c = txt(v(n)).toUpperCase(); return /^[A-Z]{3}$/.test(c) ? c : ''; };
        if (!d || !t || !(a > 0) || !txt(v('кошелек'))) { R.bad.push([no, !d ? 'нет даты' : !t ? 'непонятный тип' : !(a > 0) ? 'нет суммы' : 'нет кошелька']); continue; }
        const src = txt(v('строка выписки')).split(' | ').filter(Boolean); if (src.some(k => have.has(k))) { R.same++; continue; }
        const cur = code('валюта'), cur2 = code('валюта пришло'), to = txt(v('кошелек на')), b = money(v('пришло'));
        if (!m) { R.bad.push([no, 'месяц начисления не читается']); continue; }
        if (t === 'move' && (!to || low(to) === low(v('кошелек')))) { R.bad.push([no, 'перевод без второго кошелька']); continue; }
        if (wrong(v('кошелек'), cur) || t === 'move' && wrong(to, cur2)) { R.bad.push([no, 'валюта не та, что у кошелька']); continue; }
        const tech = type.startsWith('технич') && t !== 'move';
        const op = { t, d, m, a, w: purse(v('кошелек'), cur) }, set = (k, x) => { if (x) op[k] = x; };
        if (t === 'move') { op.w2 = purse(to, cur2 || (b > 0 ? '' : cur)); if (b > 0 && (b !== a || cur2 && cur2 !== cur)) op.a2 = b; if (!op.a2 && curs.get(low(plain(to))) !== curs.get(low(plain(v('кошелек'))))) { R.bad.push([no, 'нет суммы в валюте второго кошелька']); continue; } }
        else if (tech) op.tech = 1; else set('art', ref('art', v('статья'), { t, ...(txt(v('вид операции')) ? { g: ref('group', v('вид операции')) } : {}) }));
        set('p', ref('party', v('контрагент'))); set('pr', ref('project', v('проект'))); set('n', plain(v('примечание')).slice(0, 500)); const l = txt(v('документ')); if (/^https?:\/\//i.test(l)) op.link = l.slice(0, 500);
        const time = /^\d\d:\d\d:\d\d$/.exec(txt(v('время'))); if (src.length) { set('who', plain(v('кто в выписке')).slice(0, 300)); set('det', plain(v('описание банка')).slice(0, 700)); if (time) op.at = `${d} ${time[0]}`; op.src = src.slice(0, 2); for (const k of op.src) have.add(k); } const twins = !src.length && twin.get(print(op)); if (twins) { twin.set(print(op), twins - 1); R.same++; continue; } add('op', op); R.n++;
      }
    }
    return R;
  }
  return { parse, plan, checks, isTable, table, memory, guess, likeness, words };
})();
globalThis.CoBank = CoBank;
