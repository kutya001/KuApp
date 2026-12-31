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
    ev: { names: ['События по пробегу'], need: ['name', 'km'], cols: { id: ['UID', 'ID'], ts: ['Дата и время'], b: ['Напомнить за'], km: ['Пробег'], name: ['Описание'], n: ['Примечание'], car: ['Машина'] } },
    pcats: { names: ['Категории Продуктов'], need: ['name'], cols: { id: ['ID'], name: ['Категория продукта', 'Категория'], on: ['Is Active', 'Активный'] } },
    prods: { names: ['Продукты'], need: ['name'], cols: { id: ['ID'], k: ['Категория продукта', 'Категория'], name: ['Продукт'], on: ['Is Active', 'Активный'] } },
    buys: { names: ['Закупки'], need: ['date', 'p'], cols: { id: ['ID'], date: ['Дата Запроса', 'Дата'], d2: ['Дата Факт'], k: ['Категория продукта', 'Категория'], p: ['Продукт'], q: ['Кол-во Запрос', 'Кол-во'], q2: ['Кол-во Факт'], a: ['Цена Запрос', 'Цена'], a2: ['Цена Факт'],
      sum: ['Сумма Запрос', 'Сумма'], sum2: ['Сумма Факт'], n: ['Примечание', 'Примечания'], s: ['Статус'] } },
    views: { names: ['Просмотры Резюме'], need: ['date', 'ip'], cols: { date: ['Дата записи'], ip: ['IP-адрес'] } },
    own: { names: [], need: ['date', 't', 'sum'], cols: { id: ['ID'], date: ['Дата'], t: ['Тип'], sum: ['Сумма'], w: ['Кошелёк'], w2: ['Кошелёк на'], k: ['Вид расхода'], i: ['Статья'], p: ['Контрагент'], m: ['Месяц начисления'], n: ['Примечание'] } }
  };
  const TITLE = { exp: 'Расходы', inc: 'Доходы, начисления и удержания', mov: 'Переводы', wallets: 'Кошельки', kinds: 'Виды расходов', items: 'Статьи расходов', srcs: 'Статьи доходов', parties: 'Контрагенты',
    pkinds: 'Виды контрагентов', ikinds: 'Виды доходов', cars: 'Машины', odo: 'Пробег', own: 'Операции из .csv', ev: 'События по пробегу', pcats: 'Категории продуктов', prods: 'Продукты', buys: 'Закупки', views: 'Просмотры резюме' };
  const WHAT = { wallets: 'кошелёк', kinds: 'вид расхода', items: 'статья расхода', srcs: 'статья дохода', parties: 'контрагент', pkinds: 'вид контрагента', ikinds: 'вид дохода', pcats: 'категория продукта', prods: 'продукт' };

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
      : has('Кол-во Запрос') ? 'buys' : has('Продукт', 'Категория продукта') ? 'prods' : has('Категория продукта') ? 'pcats' : has('IP-адрес', 'Дата записи') ? 'views' : has('Напомнить за', 'Пробег') ? 'ev' : has('Пробег', 'Машина') ? 'odo' : has('Название', 'Дата покупки') ? 'cars' : has('Кошелёк', 'Активный') ? 'wallets' : has('Вид дохода') ? 'ikinds' : null;
  }
  const isTrue = v => v === true || v === 1 || /^(true|истина|да|1|yes)$/i.test(String(v ?? '').trim());
  const isOff = v => v === false || v === 0 || /^(false|ложь|нет|0|no)$/i.test(String(v ?? '').trim());
  const str = v => v === null || v === undefined ? '' : String(v).trim();
  /** Выгрузка .csv ставит апостроф перед «=», «+», «-» и «@», чтобы таблица не приняла текст за формулу: при чтении его убираем. */
  const bare = (v, csv) => csv && typeof v === 'string' ? v.replace(/^'(?=[=+\-@\t])/, '') : v;
  const cap = (s, n) => s.length > n ? s.slice(0, n) : s;
  const looksId = s => /^[0-9a-f]{6,}$/i.test(s) || /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(s) || /^(?=.*\d)[\w-]{8,}$/.test(s);
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
  const opType = v => { const s = norm(v); return s.startsWith('начисл') ? 'a' : s.startsWith('удерж') ? 'h' : s.startsWith('выплат') || s.startsWith('доход') ? 'i' : s.startsWith('расход') ? 'e' : s.startsWith('перевод') ? 'm' : null; };

  function plan(book, cur, mode) {
    const merge = mode === 'merge', next = C.emptyData();
    if (merge) { for (const l of C.ALL) next.ref[l] = cur.ref[l].map(x => ({ ...x })); next.ref.dead = cur.ref.dead.slice(); next.tx = cur.tx.slice(); next.buys = cur.buys.slice(); next.plans = cur.plans.slice(); next.views = { cols: cur.views.cols.slice(), rows: cur.views.rows.slice() };
      next.auto = { cars: cur.auto.cars.map(x => ({ ...x })), log: cur.auto.log.slice(), ev: cur.auto.ev.slice() }; }
    next.ref.cur = cur.ref.cur;
    const res = { mode, next, counts: {}, period: null, skipped: [], warnings: [], notMoved: [], left: [], kassa: null, added: 0, more: 0, dup: 0, changed: 0, removed: 0, found: false };
    const warn = new Map(), note = (key, text, ex) => { let w = warn.get(key); if (!w) { warn.set(key, w = { text, n: 0, ex: [] }); res.warnings.push(w); } w.n++; if (ex && w.ex.length < 5 && !w.ex.includes(ex)) w.ex.push(ex); };
    const skip = (sheet, row, reason) => res.skipped.push({ sheet, row, reason });

    /* Листы по назначению */
    const src = {};
    for (const sh of book.sheets) {
      let key = sh.csv ? guess(sh.rows) : Object.keys(SHEETS).find(k => SHEETS[k].names.some(n => norm(n) === norm(sh.name)));
      if (!key) { if (sh.rows.length) res.notMoved.push({ name: sh.name, rows: Math.max(0, sh.rows.length - 1) }); continue; }
      const h = header(sh.rows, SHEETS[key]);
      if (!h) { if (sh.rows.length > 1) note('head' + sh.name, `Лист «${sh.name}» пропущен: не найдены нужные столбцы (${SHEETS[key].need.map(f => '«' + SHEETS[key].cols[f][0] + '»').join(', ')})`); continue; }
      const rows = sh.rows.slice(h.from).map(({ r, c }) => { const o = { r }; for (const f in h.at) o[f] = bare(c[h.at[f]] ?? null, sh.csv); return o; })
        .filter(o => Object.keys(o).some(f => f !== 'r' && o[f] !== null && o[f] !== '' && !isOff(o[f])));
      if (key === 'views') { const names = sh.rows[h.from - 1].c.map(str); (src.views ||= { name: sh.name, rows: [], parts: [] }).parts.push({ names, rows: sh.rows.slice(h.from) }); src.views.rows.push(...rows); continue; }
      if (key !== 'kassa') {                                           // столбцы, которым в приложении нет места, называем вслух
        const used = new Set(Object.values(h.at)), extra = sh.rows[h.from - 1].c.filter((n, i) => str(n) && !used.has(i) && sh.rows.slice(h.from).some(o => str(o.c[i]) !== ''));
        if (extra.length) res.left.push({ name: sh.name, cols: extra.map(str) });
      }
      if (src[key]) src[key].rows.push(...rows); else src[key] = { name: sh.name, rows };
    }
    res.found = ['exp', 'inc', 'mov', 'own', ...C.ALL, 'odo', 'cars', 'ev', 'buys', 'views'].some(k => src[k] && src[k].rows.length);
    if (!res.found) return res;

    /* Даты с косой чертой: если второе число бывает больше 12, а первое нет — месяц впереди */
    let over1 = false, over2 = false;
    for (const k of ['exp', 'inc', 'mov', 'odo', 'kassa', 'buys']) for (const o of src[k]?.rows || []) { const m = /^(\d{1,2})\/(\d{1,2})\/\d{2,4}/.exec(str(o.date)); if (m) { if (+m[1] > 12) over1 = true; if (+m[2] > 12) over2 = true; } }
    const D = { d1904: book.d1904, mdy: over2 && !over1 };

    /* Справочники */
    const tables = {}, missing = new Set(), twins = new Map();          // twins: ID → записи справочника с одним и тем же ID
    for (const l of C.ALL) {
      const list = next.ref[l], byId = new Map(), byName = new Map(), up = C.NEST[l], nk = (n, k) => norm(n) + (up ? '|' + (k || '') : '');
      const index = x => { byId.set(x.id, x); if (x.src) byId.set(x.src, x); if (!byName.has(nk(x.n, x.k))) byName.set(nk(x.n, x.k), x); if (up && !byName.has(norm(x.n))) byName.set(norm(x.n), x); };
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
          const x = byId.get(s) || (up && byName.get(nk(s, parent))) || byName.get(norm(s) || '\0');
          if (x) return x;
          const id = looksId(s), y = { id: cap(s, 60), n: cap(id ? `Не найдено (${s})` : s, 80) }; if (up && parent) y.k = parent;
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
      let n = 0; const seen = new Map();
      for (const o of S.rows) {
        const id = str(o.id), name = str(o.name);
        if (!id && !name) continue;
        if (!name) { skip(S.name, o.r, 'нет названия'); continue; }
        let key = cap(id || name, 60); const first = key;
        if (seen.has(key)) {
          if (seen.get(key) === norm(name)) { skip(S.name, o.r, 'повтор строки с ID ' + key); continue; }
          for (let i = 2; seen.has(key); i++) key = first + '~' + i;
          note('twin' + l, `Один ID у двух записей (${WHAT[l]}): перенесены обе${l === 'srcs' ? ', операции разнесены по виду' : ', операции — у первой'}`, `${S.name}, ID ${id}: «${cap(name, 40)}»`);
        }
        seen.set(key, norm(name)); n++;
        const x = { id: key, n: cap(name, 80), ...make(o) };
        if (isOff(o.on)) x.off = 1;
        if (tables[l].add(x)) res.more++;
        if (key !== first) { const t = twins.get(l + first) || [tables[l].get(first)]; t.push(tables[l].get(key)); twins.set(l + first, t); }
      }
      res.counts[l] = n;
    };
    refRows('pkinds', () => ({})); refRows('ikinds', () => ({})); refRows('kinds', () => ({}));
    refRows('items', o => { const k = idOf('kinds', o.k); return k ? { k } : {}; });
    refRows('srcs', o => { const t = opType(o.t); return t && 'iah'.includes(t) ? { t } : {}; });
    refRows('parties', o => { const x = {}, k = idOf('pkinds', o.k), inc = idOf('ikinds', o.inc); if (k) x.k = k; if (inc) x.inc = inc; return x; });
    refRows('pcats', () => ({})); refRows('prods', o => { const k = idOf('pcats', o.k); return k ? { k } : {}; });
    const freshWallets = new Set();
    { const had = new Set(next.ref.wallets.map(w => w.id)), noDef = !next.ref.wallets.some(w => w.def);
      refRows('wallets', o => isTrue(o.def) && !isOff(o.on) ? { def: 1 } : {});
      let one = false; for (const w of next.ref.wallets) { if (!had.has(w.id)) { freshWallets.add(w.id); if (!noDef) delete w.def; } if (w.def) { if (one) delete w.def; one = true; } } }

    /* Операции */
    const old = new Map(next.tx.map(x => [x.id, x])), dead = new Set(next.ref.dead), used = new Map(), fresh = [], patch = new Map();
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
      } else { x.i = idOf('srcs', o.i); const t = twins.get('srcs' + str(o.i))?.find(s => s.t === type); if (t) x.i = t.id; x.p = idOf('parties', o.p); x.m = C.parseMonth(o.m, D) || d.slice(0, 7); }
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
      x.id = id; const st = C.parseStamp(o.ts, D); if (st) x.ts = st;
      res.counts[S.key] = (res.counts[S.key] || 0) + 1;
      if (!lo || d < lo) lo = d; if (d > hi) hi = d;
      if (dead.has(id)) { res.removed++; return; }
      const prev = old.get(id);
      if (prev) {                                                      // дополняем то, чего прежний перенос не умел: время записи и статью с повторным ID
        const more = {}; if (st && !prev.ts) more.ts = st;
        if (prev.i !== x.i && prev.i && x.i.startsWith(prev.i + '~')) more.i = x.i;
        if (Object.keys(more).length) { patch.set(id, more); res.more++; }
        res.dup++; if (FIELDS.some(f => prev[f] !== x[f] && !(f in more))) res.changed++; return; }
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
    if (patch.size) next.tx = next.tx.map(x => patch.has(x.id) ? { ...x, ...patch.get(x.id) } : x);
    next.tx = C.sortTx(next.tx.concat(fresh.map(f => f[0])));
    if (lo) res.period = { from: lo, to: hi };
    if (!next.ref.wallets.some(w => w.def)) { const w = next.ref.wallets.find(x => !x.off); if (w) w.def = 1; }

    /* Машины и пробег */
    if (src.cars || src.odo || src.ev) {
      const { cars, log, ev } = next.auto, ids = new Set(cars.map(c => c.id)), have = new Set(log.map(x => x.id));
      let n = 0;
      for (const o of src.cars?.rows || []) { const id = str(o.id) || str(o.name); if (!str(o.name)) continue; n++; const buy = C.parseDate(o.buy, D);
        if (ids.has(id)) { const c = cars.find(c => c.id === id); if (buy && !c.buy) { c.buy = buy; res.more++; } continue; }
        ids.add(id); const c = { id, n: cap(str(o.name), 80) }; if (isOff(o.on)) c.off = 1; if (buy) c.buy = buy; cars.push(c); res.more++; }
      if (src.cars) res.counts.cars = n;
      n = 0;
      const carOf = raw => { const car = str(raw); if (!car || ids.has(car)) return car; const c = cars.find(c => norm(c.n) === norm(car)); if (c) return c.id; ids.add(car); cars.push({ id: car, n: looksId(car) ? `Не найдено (${car})` : cap(car, 80) }); return car; };
      for (const o of src.odo?.rows || []) {
        const d = C.parseDate(o.date, D) || C.parseDate(o.ts, D), a = C.parseMoney(o.km);
        if (!d || a === null) { skip(src.odo.name, o.r, d ? 'нет пробега' : 'нет даты'); continue; }
        const car = carOf(o.car);
        const id = str(o.id) ? 'O' + cap(str(o.id), 60) : 'O#' + hash([d, a, car].join('|')); n++;
        if (dead.has(id)) { res.removed++; continue; }
        if (!have.has(id)) { have.add(id); log.push({ id, d, c: car, km: Math.round(a / 100), n: cap(str(o.n), 200) }); res.more++; }
      }
      if (src.odo) res.counts.odo = n;
      log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km);
      n = 0; const evs = new Set(ev.map(x => x.id));
      for (const o of src.ev?.rows || []) {
        const a = C.parseMoney(o.km), b = C.parseMoney(o.b), name = str(o.name) || str(o.n), ts = C.parseStamp(o.ts, D);
        if (a === null || !name) { skip(src.ev.name, o.r, name ? 'нет пробега' : 'нет описания'); continue; }
        const x = { id: '', n: cap(name, 200), km: Math.round(a / 100), b: Math.max(0, Math.round((b || 0) / 100)), c: carOf(o.car), x: name === str(o.n) ? '' : cap(str(o.n), 300) }; if (ts) x.ts = ts;
        x.id = str(o.id) ? 'V' + cap(str(o.id), 60) : 'V#' + hash([x.n, x.km, x.c].join('|')); n++;
        if (dead.has(x.id)) { res.removed++; continue; }
        if (!evs.has(x.id)) { evs.add(x.id); ev.push(x); res.more++; }
      }
      if (src.ev) res.counts.ev = n;
    }

    /* Закупки: цена и количество по запросу и по факту; сумма считается сама и сверяется со столбцом таблицы */
    if (src.buys) {
      const S = src.buys, have = new Set(next.buys.map(x => x.id)); let n = 0;
      for (const o of S.rows) {
        const d = C.parseDate(o.date, D) || C.parseDate(o.d2, D), k = idOf('pcats', o.k), p = idOf('prods', o.p, k), at = `${S.name}, строка ${o.r}`;
        if (!d || !p) { skip(S.name, o.r, d ? 'не указан продукт' : 'нет даты'); continue; }
        const st = norm(o.s), x = { id: '', s: /выполн|куплен|закры/.test(st) ? 'd' : /отмен/.test(st) ? 'x' : 'o', d, p, q: C.parseQty(o.q) ?? 1, a: C.parseMoney(o.a) || 0, n: cap(str(o.n), 300) };
        if (st && x.s === 'o' && !/откры|нов/.test(st)) note('bst', 'Незнакомый статус закупки: перенесена как открытая', `${at}: «${cap(str(o.s), 24)}»`);
        const sum = C.parseMoney(o.sum), sum2 = C.parseMoney(o.sum2), d2 = C.parseDate(o.d2, D), q2 = C.parseQty(o.q2), a2 = C.parseMoney(o.a2);
        if (!x.a && sum) x.a = Math.round(sum / (x.q || 1));
        if (d2) x.d2 = d2; if (q2) x.q2 = q2; if (a2) x.a2 = a2;
        if (sum && Math.abs(Math.round(x.q * x.a) - sum) > 1 || x.s === 'd' && sum2 && Math.abs(C.buySum(x) - sum2) > 1) note('bsum', 'Сумма закупки не равна количеству × цене: взяты количество и цена', at);
        x.id = str(o.id) ? 'B' + cap(str(o.id), 60) : 'B#' + hash([d, p, x.q, x.a, x.n].join('|')); n++;
        if (dead.has(x.id)) { res.removed++; continue; }
        if (!have.has(x.id)) { have.add(x.id); next.buys.push(x); res.more++; }
      }
      next.buys.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); res.counts.buys = n;
    }

    /* Просмотры резюме: все столбцы как есть. Время без даты приходит долей суток */
    if (src.views) {
      let n = 0;
      for (const { names, rows } of src.views.parts) {
        const day = names.map(x => norm(x).startsWith('время') && !/странице/.test(norm(x)));
        const cells = rows.map(o => o.c.map((v, i) => day[i] && typeof v === 'number' && v < 1 ? new Date(Math.round(v * 86400) * 1000).toISOString().slice(11, 19) : v)); n += cells.length;
        res.more += C.addViews(next.views, names, cells, true);
      }
      const at = next.views.cols.findIndex(x => norm(x) === norm('Дата записи')); next.views.rows.sort((a, b) => String(a[at]) < String(b[at]) ? -1 : String(a[at]) > String(b[at]) ? 1 : 0);
      res.counts.views = n;
    }

    if (src.kassa) res.kassa = checkKassa(src.kassa, next, tables.wallets, D, freshWallets, note);
    // в таблице платежей календаря нет: при замене они остаются, а ссылки на исчезнувшие записи снимаются
    if (!merge) next.plans = cur.plans.map(x => { const y = { ...x }; for (const [f, l] of [['w', 'wallets'], ['k', 'kinds'], ['i', x.t === 'in' ? 'srcs' : 'items'], ['p', 'parties']]) if (y[f] && !next.ref[l].some(r => r.id === y[f])) delete y[f]; return y; });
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
