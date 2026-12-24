'use strict';
/* Перенос из Google Таблицы «Мой учёт» (база AppSheet) или из .csv: книга FinXlsx → план импорта. Без DOM, данные не меняет.
 *
 *   FinImport.plan(book, data, 'merge' | 'replace') → { next — новые данные, counts, period, skipped, warnings, notMoved, kassa, … }
 *
 * Связи в таблице — по ID. Незнакомый ID не теряет операцию: в справочник добавляется запись «Не найдено (ID)».
 * Операции получают свой ID: буква листа + ID из таблицы, поэтому повторный импорт не создаёт дублей. */
const FinImport = (() => {
  const C = FinCore, norm = C.norm;
  /* Листы: имена и столбцы (в скобках — другие написания). need — без них лист не разобрать. */
  const SHEETS = {
    wallets: { names: ['Кошельки'], need: ['name'], cols: { id: ['ID'], name: ['Кошелёк'], on: ['Активный', 'Активно', 'Is Active'], def: ['По умолчании', 'По умолчанию'] } },
    kinds: { names: ['Виды расходов'], need: ['name'], cols: { id: ['ID'], name: ['Виды расходов', 'Вид расхода', 'Вид расходов'], on: ['Is Active', 'Активный'] } },
    items: { names: ['Расходы'], need: ['name'], cols: { id: ['ID'], name: ['Расход'], k: ['Вид расхода'], on: ['Is Active', 'Активный'] } },
    srcs: { names: ['Статьи'], need: ['name'], cols: { id: ['ID'], name: ['Статья'], t: ['Вид операции'], on: ['Is Active', 'Активный'] } },
    ikinds: { names: ['Виды доходов'], need: ['name'], cols: { id: ['ID'], name: ['Вид дохода', 'Виды доходов'], on: ['Is Active'] } },
    pkinds: { names: ['Виды Контр.Агенты', 'Виды контрагентов'], need: ['name'], cols: { id: ['ID'], name: ['Вид Контр.Агент', 'Вид контрагента'], on: ['Is Active'] } },
    parties: { names: ['Контр.Агенты', 'Контрагенты'], need: ['name'], cols: { id: ['ID'], name: ['Контр.Агент', 'Контрагент'], k: ['Вид Контр.Агент', 'Вид контрагента'], inc: ['Вид дохода'], on: ['Is Active', 'Активный'] } },
    exp: { names: ['ТРАНЗАКЦИИ РАСХОДОВ', 'Транзакции'], need: ['sum', 'date'], cols: { id: ['ID'], ts: ['Отметка Времени'], w: ['Кошелёк'], date: ['Дата'], k: ['Вид расхода'], i: ['Расход'], p: ['Контр.Агент', 'Контрагент'], sum: ['Сумма'], n: ['Примечания', 'Примечание'] } },
    inc: { names: ['ДОХОДЫ'], need: ['sum', 'date', 't'], cols: { id: ['ID'], ts: ['Отметка Времени'], m: ['Месяц начисления'], date: ['Дата'], p: ['Контр.Агент', 'Контрагент'], t: ['Вид операции'], i: ['Статья'], sum: ['Сумма'], n: ['Примечание', 'Примечания'], w: ['Кошелёк'] } },
    mov: { names: ['Переводы'], need: ['sum', 'date', 'w', 'w2'], cols: { id: ['ID'], date: ['Дата'], ts: ['Отметка Времени'], sum: ['Сумма'], w: ['Кошелёк с'], w2: ['Кошелёк на'], n: ['Примечание', 'Примечания'] } },
    kassa: { names: ['Касса'], need: ['date', 'w', 'snk'], cols: { date: ['Дата'], w: ['Кошелёк'], snn: ['СНН'], inc: ['Выплата'], exp: ['Расход'], from: ['Перевод с'], to: ['Перевод на'], snk: ['СНК'] } },
    cars: { names: ['Машины'], need: ['name'], cols: { id: ['ID'], name: ['Название'], buy: ['Дата покупки'], on: ['Активность', 'Активно'] } },
    odo: { names: ['Пробег'], need: ['km', 'date'], cols: { id: ['ID'], ts: ['Отметка Времени'], date: ['Дата'], n: ['Примечание'], km: ['Пробег'], car: ['Машина'] } },
    own: { names: [], need: ['date', 't', 'sum'], cols: { id: ['ID'], date: ['Дата'], t: ['Тип'], sum: ['Сумма'], w: ['Кошелёк'], w2: ['Кошелёк на'], k: ['Вид расхода'], i: ['Статья'], p: ['Контрагент'], m: ['Месяц начисления'], n: ['Примечание'] } }
  };
  const TITLE = { exp: 'Расходы', inc: 'Доходы, начисления и удержания', mov: 'Переводы', wallets: 'Кошельки', kinds: 'Виды расходов', items: 'Статьи расходов', srcs: 'Статьи доходов', parties: 'Контрагенты',
    pkinds: 'Виды контрагентов', ikinds: 'Виды доходов', cars: 'Машины', odo: 'Пробег', own: 'Операции из .csv' };
  const WHAT = { wallets: 'кошелёк', kinds: 'вид расхода', items: 'статья расхода', srcs: 'статья дохода', parties: 'контрагент', pkinds: 'вид контрагента', ikinds: 'вид дохода' };

  function header(rows, spec) {
    for (let r = 0; r < Math.min(rows.length, 10); r++) {
      const names = rows[r].c.map(norm), at = {};
      for (const f in spec.cols) { const i = spec.cols[f].map(n => names.indexOf(norm(n))).find(x => x >= 0); if (i !== undefined) at[f] = i; }
      if (spec.need.every(f => f in at)) return { at, from: r + 1 };
    }
    return null;
  }
  /** Лист .csv называется как угодно — узнаём по заголовкам. */
  function guess(rows) {
    const h = (rows[0]?.c || []).map(norm), has = (...n) => n.every(x => h.includes(norm(x)));
    return has('Тип', 'Сумма', 'Дата') ? 'own' : has('СНК', 'Кошелёк') ? 'kassa' : has('Кошелёк с', 'Кошелёк на') ? 'mov' : has('Вид операции', 'Сумма') ? 'inc' : has('Сумма', 'Расход', 'Дата') ? 'exp'
      : has('Вид расхода', 'Расход') ? 'items' : has('Виды расходов') ? 'kinds' : has('Статья', 'Вид операции') ? 'srcs' : has('Контр.Агент') ? 'parties' : has('Вид Контр.Агент') ? 'pkinds'
      : has('Пробег', 'Машина') ? 'odo' : has('Название', 'Дата покупки') ? 'cars' : has('Кошелёк', 'Активный') ? 'wallets' : has('Вид дохода') ? 'ikinds' : null;
  }
  const isTrue = v => v === true || v === 1 || /^(true|истина|да|1|yes)$/i.test(String(v ?? '').trim());
  const isOff = v => v === false || v === 0 || /^(false|ложь|нет|0|no)$/i.test(String(v ?? '').trim());
  const str = v => v === null || v === undefined ? '' : String(v).trim();
  const cap = (s, n) => s.length > n ? s.slice(0, n) : s;
  const looksId = s => /^[0-9a-f]{6,}$/i.test(s) || /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(s) || /^(?=.*\d)[\w-]{8,}$/.test(s);
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
  const opType = v => { const s = norm(v); return s.startsWith('начисл') ? 'a' : s.startsWith('удерж') ? 'h' : s.startsWith('выплат') || s.startsWith('доход') ? 'i' : s.startsWith('расход') ? 'e' : s.startsWith('перевод') ? 'm' : null; };

  function plan(book, cur, mode) {
    const merge = mode === 'merge', next = C.emptyData();
    if (merge) { for (const l of C.LISTS) next.ref[l] = cur.ref[l].map(x => ({ ...x })); next.ref.dead = cur.ref.dead.slice(); next.tx = cur.tx.slice(); next.auto = { cars: cur.auto.cars.slice(), log: cur.auto.log.slice() }; }
    next.ref.cur = cur.ref.cur;
    const res = { mode, next, counts: {}, period: null, skipped: [], warnings: [], notMoved: [], kassa: null, added: 0, dup: 0, changed: 0, removed: 0, found: false };
    const warn = new Map(), note = (key, text, ex) => { let w = warn.get(key); if (!w) { warn.set(key, w = { text, n: 0, ex: [] }); res.warnings.push(w); } w.n++; if (ex && w.ex.length < 5 && !w.ex.includes(ex)) w.ex.push(ex); };
    const skip = (sheet, row, reason) => res.skipped.push({ sheet, row, reason });

    /* Листы по назначению */
    const src = {};
    for (const sh of book.sheets) {
      let key = sh.csv ? guess(sh.rows) : Object.keys(SHEETS).find(k => SHEETS[k].names.some(n => norm(n) === norm(sh.name)));
      if (!key) { if (sh.rows.length) res.notMoved.push({ name: sh.name, rows: Math.max(0, sh.rows.length - 1) }); continue; }
      const h = header(sh.rows, SHEETS[key]);
      if (!h) { if (sh.rows.length > 1) note('head' + sh.name, `Лист «${sh.name}» пропущен: не найдены нужные столбцы (${SHEETS[key].need.map(f => '«' + SHEETS[key].cols[f][0] + '»').join(', ')})`); continue; }
      const rows = sh.rows.slice(h.from).map(({ r, c }) => { const o = { r }; for (const f in h.at) o[f] = c[h.at[f]] ?? null; return o; })
        .filter(o => Object.keys(o).some(f => f !== 'r' && o[f] !== null && o[f] !== '' && !isOff(o[f])));
      if (src[key]) src[key].rows.push(...rows); else src[key] = { name: sh.name, rows };
    }
    res.found = ['exp', 'inc', 'mov', 'own', ...C.LISTS, 'odo', 'cars'].some(k => src[k] && src[k].rows.length);
    if (!res.found) return res;

    /* Даты с косой чертой: если второе число бывает больше 12, а первое нет — месяц впереди */
    let over1 = false, over2 = false;
    for (const k of ['exp', 'inc', 'mov', 'odo', 'kassa']) for (const o of src[k]?.rows || []) { const m = /^(\d{1,2})\/(\d{1,2})\/\d{2,4}/.exec(str(o.date)); if (m) { if (+m[1] > 12) over1 = true; if (+m[2] > 12) over2 = true; } }
    const D = { d1904: book.d1904, mdy: over2 && !over1 };

    /* Справочники */
    const tables = {}, missing = new Set();
    for (const l of C.LISTS) {
      const list = next.ref[l], byId = new Map(), byName = new Map(), nk = (n, k) => norm(n) + (l === 'items' ? '|' + (k || '') : '');
      const index = x => { byId.set(x.id, x); if (x.src) byId.set(x.src, x); if (!byName.has(nk(x.n, x.k))) byName.set(nk(x.n, x.k), x); if (l === 'items' && !byName.has(norm(x.n))) byName.set(norm(x.n), x); };
      list.forEach(index);
      const local = new Map(list.filter(x => /^L/.test(x.id) && !x.src).map(x => [nk(x.n, x.k), x]));
      tables[l] = {
        add(x) {                                                       // запись из листа
          if (byId.has(x.id)) return false;
          const same = local.get(nk(x.n, x.k));
          if (same) { same.src = x.id; byId.set(x.id, same); local.delete(nk(x.n, x.k)); return false; }
          list.push(x); index(x); return true;
        },
        get: id => byId.get(id),
        find(raw, parent) {                                            // ID или название → запись; незнакомое заводим сами
          const s = str(raw); if (!s) return null;
          const x = byId.get(s) || (l === 'items' && byName.get(nk(s, parent))) || byName.get(norm(s) || '\0');
          if (x) return x;
          const id = looksId(s), y = { id: cap(s, 60), n: cap(id ? `Не найдено (${s})` : s, 80) }; if (l === 'items' && parent) y.k = parent;
          if (id) missing.add(y);
          list.push(y); index(y); return y;
        }
      };
    }
    const idOf = (l, raw, parent) => {
      const x = tables[l].find(raw, parent);
      if (missing.has(x)) note('ref' + l, `Битая ссылка (${WHAT[l]}): такого ID в справочнике нет, строки перенесены с пометкой «Не найдено»`, x.id);
      return x ? x.id : '';
    };
    const refRows = (l, make) => {
      const S = src[l]; if (!S) return;
      let n = 0, seen = new Set();
      for (const o of S.rows) {
        const id = str(o.id), name = str(o.name);
        if (!id && !name) continue;
        if (!name) { skip(S.name, o.r, 'нет названия'); continue; }
        const key = cap(id || name, 60);
        if (seen.has(key)) { skip(S.name, o.r, 'повторяется ID ' + key); continue; }
        seen.add(key); n++;
        const x = { id: key, n: cap(name, 80), ...make(o) };
        if (isOff(o.on)) x.off = 1;
        tables[l].add(x);
      }
      res.counts[l] = n;
    };
    refRows('pkinds', () => ({})); refRows('ikinds', () => ({})); refRows('kinds', () => ({}));
    refRows('items', o => { const k = idOf('kinds', o.k); return k ? { k } : {}; });
    refRows('srcs', o => { const t = opType(o.t); return t && 'iah'.includes(t) ? { t } : {}; });
    refRows('parties', o => { const x = {}, k = idOf('pkinds', o.k), inc = idOf('ikinds', o.inc); if (k) x.k = k; if (inc) x.inc = inc; return x; });
    const freshWallets = new Set();
    { const had = new Set(next.ref.wallets.map(w => w.id)), noDef = !next.ref.wallets.some(w => w.def);
      refRows('wallets', o => isTrue(o.def) && !isOff(o.on) ? { def: 1 } : {});
      let one = false; for (const w of next.ref.wallets) { if (!had.has(w.id)) { freshWallets.add(w.id); if (!noDef) delete w.def; } if (w.def) { if (one) delete w.def; one = true; } } }

    /* Операции */
    const old = new Map(next.tx.map(x => [x.id, x])), dead = new Set(next.ref.dead), used = new Map(), fresh = [];
    let lo = '', hi = '';
    const FIELDS = ['t', 'd', 'a', 'w', 'w2', 'k', 'i', 'p', 'n', 'm'];
    const take = (letter, S, o, type) => {
      const a = C.parseMoney(o.sum), sum = str(o.sum);
      if (a === null || Math.abs(a) > C.MAX_SUM) return skip(S.name, o.r, sum ? `сумма не распознана: «${cap(sum, 24)}»` : 'нет суммы');
      if (!type) return skip(S.name, o.r, str(o.t) ? `незнакомый вид операции: «${cap(str(o.t), 24)}»` : 'нет вида операции');
      let d = C.parseDate(o.date, D);
      if (!d) {
        const ts = C.parseDate(o.ts, D);
        if (!ts) return skip(S.name, o.r, str(o.date) ? `дата не распознана: «${cap(str(o.date), 24)}»` : 'нет даты');
        note('ts', 'Дата пустая или непонятная — взята из «Отметки времени»', `${S.name}, строка ${o.r}`); d = ts;
      }
      const x = { id: '', t: type, d, a, w: idOf('wallets', o.w), w2: '', k: '', i: '', p: '', n: cap(str(o.n), 500), m: '' };
      if (type === 'm') {
        x.w2 = idOf('wallets', o.w2);
        if (!x.w || !x.w2) note('mov1', 'У перевода указан только один кошелёк: вторая сторона — «Без кошелька»', `строка ${o.r}`);
        else if (x.w === x.w2) note('mov2', 'Перевод из кошелька в него же: остаток не меняется', `строка ${o.r}`);
      } else if (type === 'e') {
        x.k = idOf('kinds', o.k); x.i = idOf('items', o.i, x.k); x.p = idOf('parties', o.p);
        if (!x.k && x.i) x.k = tables.items.get(x.i)?.k || '';
      } else { x.i = idOf('srcs', o.i); x.p = idOf('parties', o.p); x.m = C.parseMonth(o.m, D) || d.slice(0, 7); }
      if (!x.w && (type === 'e' || type === 'i')) note('now', 'Не указан кошелёк: операция попадёт в «Без кошелька»', `${S.name}, строка ${o.r}`);
      if (a < 0) note('neg', 'Сумма с минусом: перенесена как есть (возврат)', `${S.name}, строка ${o.r}`);
      if (a === 0) note('zero', 'Сумма 0', `${S.name}, строка ${o.r}`);
      if (Math.abs(+d.slice(0, 4) - +C.today().slice(0, 4)) > 30 || d > C.addDays(C.today(), 366)) note('far', 'Странная дата — проверьте', `${S.name}, строка ${o.r}: ${C.dateRu(d)}`);

      const own = str(o.id), sig = FIELDS.map(f => x[f]).join('\u0001');
      let id = letter === '' ? own : own && letter + cap(own, 60);
      if (!id) { id = (letter || 'C') + '#' + hash(sig); note('noid', 'Нет ID: строка узнаётся по содержанию', `${S.name}, строка ${o.r}`); }
      const base = id, was = used.get(base) || [];
      if (own && was.includes(sig)) return skip(S.name, o.r, 'полная копия строки с тем же ID');
      if (was.length) { if (own) note('sameid', 'Один ID у разных строк: перенесены обе', `${S.name}, ID ${own}`); id = base + '~' + (was.length + 1); }
      used.set(base, [...was, sig]);
      x.id = id;
      res.counts[S.key] = (res.counts[S.key] || 0) + 1;
      if (!lo || d < lo) lo = d; if (d > hi) hi = d;
      if (dead.has(id)) { res.removed++; return; }
      const prev = old.get(id);
      if (prev) { res.dup++; if (FIELDS.some(f => prev[f] !== x[f])) res.changed++; return; }
      const ts = o.ts === null || o.ts === undefined ? '' : typeof o.ts === 'number' ? o.ts : (C.parseDate(o.ts, D) || '') + str(o.ts).replace(/^\S+\s*/, '').padStart(8, '0');
      fresh.push([x, ts]); res.added++;
    };
    for (const k of ['exp', 'inc', 'mov', 'own']) if (src[k]) src[k].key = k;
    for (const o of src.exp?.rows || []) take('E', src.exp, o, 'e');
    for (const o of src.inc?.rows || []) {
      let t = opType(o.t);
      if (!t && (t = tables.srcs.get(str(o.i))?.t || null)) note('op', 'Вид операции пустой или незнакомый — взят из статьи', `строка ${o.r}: «${cap(str(o.t), 24)}»`);
      take('I', src.inc, o, t);
    }
    for (const o of src.mov?.rows || []) take('M', src.mov, o, 'm');
    for (const o of src.own?.rows || []) take('', src.own, o, opType(o.t));
    fresh.sort((a, b) => a[0].d < b[0].d ? -1 : a[0].d > b[0].d ? 1 : typeof a[1] !== typeof b[1] || a[1] === b[1] ? 0 : a[1] < b[1] ? -1 : 1);
    next.tx = C.sortTx(next.tx.concat(fresh.map(f => f[0])));
    if (lo) res.period = { from: lo, to: hi };
    if (!next.ref.wallets.some(w => w.def)) { const w = next.ref.wallets.find(x => !x.off); if (w) w.def = 1; }

    /* Машины и пробег */
    if (src.cars || src.odo) {
      const cars = next.auto.cars, log = next.auto.log, ids = new Set(cars.map(c => c.id)), have = new Set(log.map(x => x.id));
      let n = 0;
      for (const o of src.cars?.rows || []) { const id = str(o.id) || str(o.name); if (!str(o.name)) continue; n++; if (ids.has(id)) continue; ids.add(id); const c = { id, n: cap(str(o.name), 80) }; if (isOff(o.on)) c.off = 1; cars.push(c); }
      if (src.cars) res.counts.cars = n;
      n = 0;
      for (const o of src.odo?.rows || []) {
        const d = C.parseDate(o.date, D) || C.parseDate(o.ts, D), a = C.parseMoney(o.km);
        if (!d || a === null) { skip(src.odo.name, o.r, d ? 'нет пробега' : 'нет даты'); continue; }
        let car = str(o.car); if (car && !ids.has(car)) { const c = cars.find(c => norm(c.n) === norm(car)); if (c) car = c.id; else { ids.add(car); cars.push({ id: car, n: looksId(car) ? `Не найдено (${car})` : cap(car, 80) }); } }
        const id = str(o.id) ? 'O' + cap(str(o.id), 60) : 'O#' + hash([d, a, car].join('|')); n++;
        if (!have.has(id)) { have.add(id); log.push({ id, d, c: car, km: Math.round(a / 100), n: cap(str(o.n), 200) }); }
      }
      if (src.odo) res.counts.odo = n;
      log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km);
    }

    if (src.kassa) res.kassa = checkKassa(src.kassa, next, tables.wallets, D, freshWallets, note);
    return res;
  }

  /** Сверка с листом «Касса»: остаток каждого кошелька на его последнюю дату в листе и первый день расхождения. */
  function checkKassa(S, next, table, D, freshWallets, note) {
    const by = new Map(); let formula = 0;
    for (const o of S.rows) {
      const d = C.parseDate(o.date, D), snk = C.parseMoney(o.snk), w = table.get(str(o.w)) || next.ref.wallets.find(x => C.norm(x.n) === C.norm(o.w));
      if (!d || snk === null || !w) continue;
      const v = f => C.parseMoney(o[f]) || 0;
      if (v('snn') + v('inc') - v('exp') - v('from') + v('to') !== snk) formula++;
      let list = by.get(w.id); if (!list) by.set(w.id, list = []); list.push({ d, snk, snn: v('snn') });
    }
    if (formula) note('kf', `В листе «${S.name}» СНК не равно СНН + Выплата − Расход − Перевод с + Перевод на`, '');
    if (!by.size) return null;
    const days = new Map(next.ref.wallets.map(w => [w.id, []]));
    for (const x of next.tx) C.flow(x, (w, a) => { const l = days.get(w); if (l) l.push([x.d, a]); });
    const rows = [];
    for (const [id, list] of by) {
      list.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
      const w = next.ref.wallets.find(x => x.id === id), mine = days.get(id);
      // учёт в таблице начат не с нуля: первое СНН становится сальдо кошелька
      if (freshWallets.has(id) && !w.open && list[0].snn && !(mine[0] && mine[0][0] < list[0].d)) { w.open = list[0].snn; note('open', 'Сальдо на начало взято из листа «Касса»', w.n); }
      let sum = w.open || 0, i = 0, bad = null, last = null;
      for (let n = 0; n < list.length; n++) {
        const r = list[n]; if (list[n + 1] && list[n + 1].d === r.d) continue;       // за день несколько строк — верна последняя
        while (i < mine.length && mine[i][0] <= r.d) sum += mine[i++][1];
        if (sum !== r.snk) { if (!bad) bad = r.d; } else bad = null;
        last = r;
      }
      rows.push({ w: id, d: last.d, theirs: last.snk, ours: sum, diff: sum - last.snk, since: bad });
    }
    return { rows, ok: rows.every(r => !r.diff), formula };
  }
  return { SHEETS, TITLE, plan, guess };
})();
