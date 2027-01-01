'use strict';
/* Логика «Моего учёта» без DOM: деньги, даты, хранение, остатки, отчёты, выгрузка. Проверяется в node.
 *
 * Деньги — целые тыйыны. Даты — строки «ГГГГ-ММ-ДД», месяцы — «ГГГГ-ММ»: они сравниваются и сортируются как текст.
 * Операция: { id, t, d, a, w, w2, k, i, p, n, m, ts }
 *   t — вид: e расход, i выплата (доход в кошелёк), a начисление, h удержание, m перевод;
 *   d дата, a сумма, w кошелёк (у перевода — откуда), w2 куда, k вид расхода, i статья (расхода или дохода),
 *   p контрагент, n примечание, m месяц начисления, ts когда записана (секунды, местное время; может не быть).
 * Деньги кошелька = сальдо на начало + выплаты − расходы ± переводы. Начисление и удержание — расчёты с работодателем:
 * в остаток не входят, начислено − удержано − выплачено = долг контрагента. */
const FinCore = (() => {
  const TYPES = { e: 'Расход', i: 'Выплата', a: 'Начисление', h: 'Удержание', m: 'Перевод' }, ORDER = 'eiahm';
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MON_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const VERSION = 1, MAX_VALUE = 900000, PART = 850000, MAX_SUM = 1e13;
  const NB = '\u00a0', MINUS = '\u2212', pad = n => String(n).padStart(2, '0');
  /** Для сравнения названий: без регистра, «ё», пробелов и знаков. */
  const norm = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9ңөү]+/g, '');

  /* ── Деньги ── */
  /** Число или запись вида «5 000,00», «1,234.50», «(300)» → тыйыны; не сумма → null. */
  function parseMoney(v) {
    if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v) < MAX_SUM / 100 ? Math.round(v * 100) + 0 : null;
    let s = String(v ?? '').trim(), neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/[\s\u00a0\u202f']/g, '').replace(/(сом|kgs|с\.?|руб\.?|₽|₸|\$|€)$/i, '').replace(/^[$€₽₸]/, '');
    if (/^[-−–]/.test(s)) { neg = !neg; s = s.slice(1); }
    s = s.replace(/^\+/, '');
    if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
    const c = s.lastIndexOf(','), p = s.lastIndexOf('.'), many = ch => s.split(ch).length > 2;
    let dec = Math.max(c, p);
    if (c >= 0 && p >= 0) { if (many(s[dec])) return null; }
    else if (dec >= 0 && (many(s[dec]) || (s.length - dec - 1 === 3 && !/^0?[.,]/.test(s)))) dec = -1;      // 1,234 — разделитель тысяч
    let whole = dec < 0 ? s : s.slice(0, dec);
    if (/[.,]/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;                                   // «1.2.3» — не сумма
    whole = whole.replace(/[.,]/g, '') || '0';
    const frac = dec < 0 ? '' : s.slice(dec + 1);
    if (whole.length > 11) return null;
    const x = Number(whole) * 100 + Math.round(Number('0.' + (frac || '0')) * 100);
    return neg && x ? -x : x;
  }
  const group = n => String(n).replace(/\B(?=(\d{3})+$)/g, NB);
  /** 1 234,50 */
  const fmt = a => { const x = Math.abs(a); return (a < 0 ? MINUS : '') + group(Math.floor(x / 100)) + ',' + pad(x % 100); };
  /** То же, но без «,00» у целых сумм — для таблиц и подписей. */
  const fmtShort = a => fmt(a).replace(/,00$/, '');
  /** Для осей графика: 12 тыс., 1,5 млн. */
  function fmtAxis(a) {
    const x = Math.abs(a) / 100, cut = v => String(Math.round(v * 10) / 10).replace('.', ',');
    return (a < 0 ? MINUS : '') + (x >= 1e6 ? cut(x / 1e6) + NB + 'млн' : x >= 1e4 ? cut(x / 1e3) + NB + 'тыс.' : group(Math.round(x)));
  }

  /* ── Даты ── */
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const iso = (y, m, d) => (y = +y, m = +m, d = +d, y >= 1970 && y <= 2199 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m)) ? `${y}-${pad(m)}-${pad(d)}` : null;
  const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(...s.split('-')) === s;
  const isMonth = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  /** Число Excel → дата. */
  function fromSerial(n, d1904) {
    if (!(n > 0) || n > 110000) return null;
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(n + (d1904 ? 1462 : 0) + 1e-6) * 864e5);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  /** Число Excel, «31.12.2026», «31.12.2026 10:20», «2026-12-31», «31/12/2026» (mdy — месяц впереди) → «ГГГГ-ММ-ДД» или null. */
  function parseDate(v, o = {}) {
    if (typeof v === 'number') return v >= 25569 ? fromSerial(v, o.d1904) : null;
    const s = String(v ?? '').trim(); let m;
    if ((m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?=$|[T\s])/.exec(s))) return iso(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d\d)(?=$|[,\s])/.exec(s))) {
      const y = m[4].length === 2 ? 2000 + +m[4] : m[4];
      return m[2] === '/' && o.mdy ? iso(y, m[1], m[3]) : iso(y, m[3], m[1]);
    }
    if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(Number(s), o);
    return null;
  }
  /** «Январь 2026», «01.2026», «2026-01» или дата → «ГГГГ-ММ». */
  function parseMonth(v, o) {
    const d = parseDate(v, o); if (d) return d.slice(0, 7);
    const s = String(v ?? '').trim().toLowerCase(); let m;
    if ((m = /^(\d{4})[-./](\d{1,2})$/.exec(s)) || (m = /^(\d{1,2})[-./](\d{4})$/.exec(s) && [0, s.slice(-4), s.split(/[-./]/)[0]])) { const r = iso(m[1], m[2], 1); return r && r.slice(0, 7); }
    if ((m = /^([а-я]+)\.?[\s,]*(\d{4})/.exec(s))) {
      const i = MONTHS.findIndex(x => x.toLowerCase().slice(0, 3) === (m[1] === 'мая' ? 'май' : m[1].slice(0, 3)));
      if (i >= 0) return m[2] + '-' + pad(i + 1);
    }
    return null;
  }
  /** Набранная в ячейке дата: «24», «24.12», «24.12.26», «вчера». Чего не хватает, берём из base; не дата → null. */
  function dayIn(v, base) {
    const s = String(v ?? '').trim().toLowerCase(), b = base || today(), m = /^(\d{1,2})(?:[.\/\s-]+(\d{1,2}))?[.\/\s-]*$/.exec(s);
    if (s === 'сегодня') return today(); if (s === 'вчера') return addDays(today(), -1);
    return m ? iso(b.slice(0, 4), m[2] || b.slice(5, 7), m[1]) : parseDate(s.replace(/\s+/g, '.'));
  }
  /** Набранный месяц: «12», «12.2026», «декабрь», «дек 2026» → «ГГГГ-ММ» или null. */
  function monthIn(v, base) {
    const s = String(v ?? '').trim().toLowerCase(), y = (base || today()).slice(0, 4);
    return parseMonth(/^\d{1,2}$/.test(s) ? `${s}.${y}` : /^[а-я]{3,}\.?$/.test(s) ? `${s} ${y}` : s);
  }
  const addMonths = (ym, n) => { const i = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n; return Math.floor(i / 12) + '-' + pad(i % 12 + 1); };
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const today = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  /** Дата со временем → секунды по местным часам (без часового пояса) или null. */
  function parseStamp(v, o) {
    if (typeof v === 'number') return v >= 25569 && v < 110000 ? Math.round((v + (o?.d1904 ? 1462 : 0) - 25569) * 86400) : null;
    const d = parseDate(v, o), t = /(\d{1,2}):(\d\d)(?::(\d\d))?/.exec(String(v ?? '')); if (!d) return null;
    return Date.parse(d + 'T00:00:00Z') / 1000 + (t && +t[1] < 24 ? +t[1] * 3600 + +t[2] * 60 + +(t[3] || 0) : 0);
  }
  const nowStamp = () => { const t = new Date(); return Math.floor((+t - t.getTimezoneOffset() * 6e4) / 1000); };
  const stampRu = s => { const t = new Date(s * 1000).toISOString(); return dateRu(t.slice(0, 10)) + ' в ' + t.slice(11, 16); };
  const monthName = ym => MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
  const monthShort = ym => MONTHS[+ym.slice(5, 7) - 1].slice(0, 3).toLowerCase();
  const dateRu = d => d.slice(8) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4);
  function dayName(d, now) {
    const s = +d.slice(8) + ' ' + MON_GEN[+d.slice(5, 7) - 1] + (now && d.slice(0, 4) === now.slice(0, 4) ? '' : ' ' + d.slice(0, 4)) + ', ' + DAYS[new Date(d + 'T00:00:00Z').getUTCDay()];
    return now === d ? 'Сегодня, ' + s : now && addDays(now, -1) === d ? 'Вчера, ' + s : s;
  }

  /* ── Данные ──
   * Справочники: { id, n название, off скрыт, … }: кошельки open сальдо, def по умолчанию; статьи расхода k вид, def по умолчанию; статьи дохода t вид операции;
   * контрагенты k вид, inc вид дохода; виды расхода b лимит в месяц. src — прежний ID из таблицы, если запись совмещена с местной.
   * pcats категории продуктов, prods продукты (k категория) — хранятся вместе с закупками. dead — удалённое из перенесённого: импорт его не вернёт.
   * Закупка: { id, s: o открыта | d выполнена | x отменена, d дата, p продукт, q количество, a цена, d2, q2, a2 — то же по факту, n примечание }.
   * Авто: cars { id, n, buy дата покупки, off }, log { id, d, c машина, km, n }, ev напоминания { id, n что сделать, km на каком пробеге, b напомнить за, c, x примечание, ts, ok сделано }.
   * views — просмотры резюме как есть: { cols, rows }, ячейки строки идут по cols. */
  const LISTS = ['wallets', 'kinds', 'items', 'srcs', 'parties', 'pkinds', 'ikinds'], ALL = [...LISTS, 'pcats', 'prods'], NEST = { items: 'kinds', prods: 'pcats' };
  const emptyRef = () => ({ wallets: [], kinds: [], items: [], srcs: [], parties: [], pkinds: [], ikinds: [], pcats: [], prods: [], dead: [], cur: 'сом' });
  const emptyData = () => ({ ref: emptyRef(), tx: [], auto: { cars: [], log: [], ev: [] }, buys: [], plans: [], views: { cols: [], rows: [] } });
  let seq = 0;
  const newId = () => 'L' + Date.now().toString(36) + (seq++ % 1296).toString(36).padStart(2, '0') + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');
  const starter = () => {
    const ref = emptyRef(), add = (list, o) => { o.id = newId(); ref[list].push(o); return o.id; };
    add('wallets', { n: 'Наличные', def: 1 }); add('wallets', { n: 'Карта' });
    for (const [k, items] of [['Питание', ['Продукты', 'Кафе и обеды']], ['Транспорт', ['Проезд', 'Такси', 'Топливо']], ['Жильё', ['Аренда', 'Коммунальные услуги', 'Связь и интернет']],
      ['Здоровье', ['Аптека', 'Врачи']], ['Личное', ['Одежда', 'Подарки', 'Развлечения']], ['Прочее', ['Разное']]]) { const id = add('kinds', { n: k }); for (const n of items) add('items', { n, k: id }); }
    add('srcs', { n: 'Зарплата', t: 'a' }); add('srcs', { n: 'Аванс', t: 'i' }); add('srcs', { n: 'Выплата зарплаты', t: 'i' }); add('srcs', { n: 'Налоги', t: 'h' }); add('srcs', { n: 'Прочий доход', t: 'i' });
    return { ...emptyData(), ref };
  };
  /** По дате; внутри дня порядок не меняется. */
  const sortTx = list => list.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);

  /* ── Хранение ──
   * finance_ref  {v, ref}; finance_auto {v, cars, log}; finance_tx_2026 (и finance_tx_2026_2, если год не поместился) {v, y, r, t}:
   * finance_extra {v, pcats, prods, buys, ev}; finance_views (и _2, …) {v, cols, r, t} — r значения, t строки из их номеров.
   * finance_plan {v, plans} — платежи и поступления календаря (js/plan-core.js); отдельный ключ, чтобы прежние версии приложения его не затёрли.
   *   r — встреченные в файле ID справочников, t — строки [вид, id, ММДД, сумма, w, w2|k, i, p, примечание, ГГГГММ, ts];
   *   ссылка — номер в r, начиная с 1 (0 — нет); пустой хвост строки отброшен; месяц пишется, только если не совпал с датой. */
  function packYear(y, list) {
    const r = [], at = new Map(), ref = id => { if (!id) return 0; let n = at.get(id); if (!n) { r.push(id); at.set(id, n = r.length); } return n; };
    const t = list.map(x => {
      const row = [ORDER.indexOf(x.t), x.id, +(x.d.slice(5, 7) + x.d.slice(8)), x.a, ref(x.w), ref(x.t === 'm' ? x.w2 : x.k), ref(x.i), ref(x.p), x.n || '', x.m && x.m !== x.d.slice(0, 7) ? +x.m.replace('-', '') : 0, x.ts || 0];
      while (!row[row.length - 1] && row.length > 4) row.pop();
      return row;
    });
    return { v: VERSION, y, r, t };
  }
  const unpackErr = m => { const e = new Error(m); e.code = 'BAD_DATA'; return e; };
  function unpackYear(o) {
    if (!o || o.v > VERSION) throw unpackErr('Данные записаны более новой версией приложения');
    if (!Array.isArray(o.t) || !Array.isArray(o.r) || !/^\d{4}$/.test(o.y)) throw unpackErr('Незнакомый формат');
    const ref = n => { if (!n) return ''; const id = o.r[n - 1]; if (typeof id !== 'string') throw unpackErr('Битая ссылка'); return id; };
    return o.t.map(row => {
      const t = Array.isArray(row) && ORDER[row[0]], md = t && String(row[2]).padStart(4, '0'), d = t && iso(o.y, md.slice(0, 2), md.slice(2));
      if (!d || typeof row[1] !== 'string' || !Number.isSafeInteger(row[3])) throw unpackErr('Битая строка');
      const x = { id: row[1], t, d, a: row[3], w: ref(row[4]), w2: '', k: '', i: ref(row[6]), p: ref(row[7]), n: String(row[8] || ''), m: '' };
      x[t === 'm' ? 'w2' : 'k'] = ref(row[5]);
      if ('iah'.includes(t)) x.m = row[9] ? String(row[9]).slice(0, 4) + '-' + String(row[9]).slice(4) : d.slice(0, 7);
      if (Number.isSafeInteger(row[10]) && row[10] > 0) x.ts = row[10];
      return x;
    });
  }
  /* Просмотры: значения повторяются, поэтому каждое пишется один раз. Столбцы сводятся по названиям. */
  function packViews(cols, rows) {
    const r = [], at = new Map(), num = v => { if (v === null || v === undefined || v === '') return 0; const k = typeof v + v; let n = at.get(k); if (!n) { r.push(v); at.set(k, n = r.length); } return n; };
    return { v: VERSION, cols, r, t: rows.map(row => { const o = row.map(num); while (o.length && !o[o.length - 1]) o.pop(); return o; }) };
  }
  const viewKey = (cols, row) => cols.map((c, i) => row[i] === null || row[i] === undefined || row[i] === '' ? '' : c + '=' + row[i]).filter(Boolean).sort().join('\u0001');
  /** Визит узнаётся по времени и адресу, даже если у строки прибавились или изменились другие столбцы. Нет времени — узнать нельзя. */
  const viewMark = (cols, row) => { const at = n => { const i = cols.findIndex(c => norm(c) === norm(n)); return i < 0 || row[i] === null || row[i] === undefined ? '' : String(row[i]); }, d = at('Дата записи'); return /\d:\d\d:\d/.test(d) ? d + '\u0001' + at('IP-адрес') : ''; };
  /** Дописать строки в views; once — только те, которых там ещё нет (одинаковые строки считаются). Записанное не меняется. Возвращает, сколько добавлено. */
  function addViews(views, cols, rows, once) {
    const at = cols.map(c => { let i = views.cols.indexOf(c); if (i < 0) i = views.cols.push(c) - 1; return i; });
    let list = rows.map(row => { const o = []; row.forEach((v, i) => { if (v !== null && v !== undefined && v !== '' && at[i] !== undefined) { while (o.length < at[i]) o.push(null); o[at[i]] = v; } }); return o; }).filter(o => o.length);
    if (once) {
      // сначала полностью совпавшие, потом — по времени и адресу среди оставшихся: так визиты одной секунды не подменят друг друга
      let left = views.rows.slice();
      for (const key of [viewKey, viewMark]) {
        const have = new Map(); for (const row of left) { const k = key(views.cols, row); if (k) have.set(k, [...have.get(k) || [], row]); }
        const used = new Set(); list = list.filter(o => { const l = have.get(key(views.cols, o)); if (!l?.length) return true; used.add(l.shift()); return false; }); left = left.filter(r => !used.has(r));
      }
    }
    for (const o of list) views.rows.push(o);
    return list.length;
  }
  const PFX = 'finance_tx_', VIEWS = 'finance_views';
  /** Список → куски JSON, каждый помещается в один ключ. */
  function split(list, pack) {
    let parts = 1, json = [JSON.stringify(pack(list))];
    while (json.some(s => s.length > PART) && parts < list.length) {
      const size = Math.ceil(list.length / ++parts); json = [];
      for (let i = 0; i < list.length; i += size) json.push(JSON.stringify(pack(list.slice(i, i + size))));
    }
    return json;
  }
  /** Все данные → { ключ: строка }. */
  function serialize(data) {
    const { pcats, prods, ...ref } = data.ref, { buys, views } = data, { ev } = data.auto;
    const out = { finance_ref: JSON.stringify({ v: VERSION, ref }) }, years = new Map(), put = (key, json) => json.forEach((s, i) => { out[key + (i ? '_' + (i + 1) : '')] = s; });
    if (pcats.length || prods.length || buys.length || ev.length) out.finance_extra = JSON.stringify({ v: VERSION, pcats, prods, buys, ev });
    if (data.plans.length) out.finance_plan = JSON.stringify({ v: VERSION, plans: data.plans });
    if (views.rows.length) put(VIEWS, split(views.rows, rows => packViews(views.cols, rows)));
    if (data.auto.cars.length || data.auto.log.length) out.finance_auto = JSON.stringify({ v: VERSION, cars: data.auto.cars, log: data.auto.log });
    for (const x of data.tx) { const y = x.d.slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(x); }
    for (const [y, list] of years) put(PFX + y, split(list, part => packYear(+y, part)));
    return out;
  }
  function checkRef(o) {
    if (!o || o.v > VERSION) throw unpackErr('Данные записаны более новой версией приложения');
    const ref = o.ref; if (!ref || LISTS.some(l => !Array.isArray(ref[l]) || ref[l].some(x => !x || typeof x.id !== 'string' || typeof x.n !== 'string'))) throw unpackErr('Незнакомый формат');
    return Object.assign(emptyRef(), ref, { dead: Array.isArray(ref.dead) ? ref.dead : [] });
  }
  function checkAuto(o) {
    if (!o || o.v > VERSION || !Array.isArray(o.cars) || !Array.isArray(o.log) || o.log.some(x => !x || !isDate(x.d) || !Number.isFinite(x.km))) throw unpackErr('Незнакомый формат');
    return { cars: o.cars, log: o.log };
  }
  function checkExtra(o) {
    if (!o || o.v > VERSION) throw unpackErr('Данные записаны более новой версией приложения');
    const named = x => x && typeof x.id === 'string' && typeof x.n === 'string';
    if (['pcats', 'prods', 'buys', 'ev'].some(k => !Array.isArray(o[k])) || !o.pcats.every(named) || !o.prods.every(named) || !o.ev.every(x => named(x) && Number.isFinite(x.km))
      || !o.buys.every(x => x && typeof x.id === 'string' && isDate(x.d) && Number.isFinite(x.q) && Number.isSafeInteger(x.a))) throw unpackErr('Незнакомый формат');
    return o;
  }
  function checkPlans(o) {
    if (!o || o.v > VERSION) throw unpackErr('Данные записаны более новой версией приложения');
    if (!Array.isArray(o.plans) || o.plans.some(x => !x || typeof x.id !== 'string' || typeof x.n !== 'string' || !isMonth(x.m) || !(x.day >= 1 && x.day <= 31) || !Number.isSafeInteger(x.a) || ![0, 1, 3, 12].includes(x.ev || 0))) throw unpackErr('Незнакомый формат');
    return o.plans;
  }
  function unpackViews(o) {
    if (!o || o.v > VERSION) throw unpackErr('Данные записаны более новой версией приложения');
    if (![o.cols, o.r, o.t].every(Array.isArray) || !o.t.every(Array.isArray)) throw unpackErr('Незнакомый формат');
    return o.t.map(row => row.map(n => n ? o.r[n - 1] ?? null : null));
  }
  /** { ключ: строка } → { data, bad: { ключ: причина } }. Нечитаемое не выбрасывается: ключ попадает в bad и дальше не перезаписывается. */
  function deserialize(raw) {
    const data = emptyData(), bad = {}, seen = new Set();
    for (const key of Object.keys(raw).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))) {
      try {
        const o = JSON.parse(raw[key]);
        if (key === 'finance_ref') { const { pcats, prods } = data.ref; data.ref = Object.assign(checkRef(o), { pcats, prods }); }
        else if (key === 'finance_auto') Object.assign(data.auto, checkAuto(o));
        else if (key === 'finance_extra') { const x = checkExtra(o); data.ref.pcats = x.pcats; data.ref.prods = x.prods; data.buys = x.buys; data.auto.ev = x.ev; }
        else if (key === 'finance_plan') data.plans = checkPlans(o);
        else if (key.startsWith(VIEWS)) { const rows = unpackViews(o); addViews(data.views, o.cols, rows); }
        else if (key.startsWith(PFX)) for (const x of unpackYear(o)) if (!seen.has(x.id)) { seen.add(x.id); data.tx.push(x); }
      } catch (e) { bad[key] = e.code === 'BAD_DATA' ? e.message : 'Запись повреждена'; }
    }
    sortTx(data.tx);
    return { data, bad };
  }

  /* ── Расчёты ── */
  /** Как операция меняет кошельки: fn(кошелёк, изменение). */
  function flow(x, fn) {
    if (x.t === 'e') fn(x.w, -x.a); else if (x.t === 'i') fn(x.w, x.a); else if (x.t === 'm') { fn(x.w, -x.a); fn(x.w2, x.a); }
  }
  /** Остатки кошельков (на конец дня upto, если задан): Map id → тыйыны. */
  function balances(data, upto) {
    const m = new Map(data.ref.wallets.map(w => [w.id, w.open || 0]));
    for (const x of data.tx) { if (upto && x.d > upto) break; flow(x, (w, a) => m.set(w, (m.get(w) || 0) + a)); }
    return m;
  }
  /** Доходы (выплаты) и расходы по месяцам: Map «ГГГГ-ММ» → { inc, exp }. */
  function months(tx) {
    const m = new Map();
    for (const x of tx) if (x.t === 'e' || x.t === 'i') { const k = x.d.slice(0, 7); let r = m.get(k); if (!r) m.set(k, r = { inc: 0, exp: 0 }); r[x.t === 'e' ? 'exp' : 'inc'] += x.a; }
    return m;
  }
  /** Расходы периода по видам и статьям, крупные сверху: [{ id, a, items: [{ id, a, c }] }]. period — «ГГГГ-ММ» или «ГГГГ». */
  function byKind(tx, period, t = 'e') {
    const m = new Map();
    for (const x of tx) if (x.t === t && x.d.startsWith(period)) {
      let r = m.get(x.k); if (!r) m.set(x.k, r = { id: x.k, a: 0, items: new Map() });
      r.a += x.a; const it = r.items.get(x.i) || { id: x.i, a: 0, c: 0 }; it.a += x.a; it.c++; r.items.set(x.i, it);
    }
    return [...m.values()].map(r => ({ ...r, items: [...r.items.values()].sort((a, b) => b.a - a.a) })).sort((a, b) => b.a - a.a);
  }
  /** Расчёты с контрагентами: [{ p, acc, hold, paid, debt, months: [{ m, acc, hold, paid, debt }] }]. debt — сколько ещё должны выплатить. */
  function settle(tx, period = '') {
    const m = new Map(), blank = o => ({ ...o, acc: 0, hold: 0, paid: 0, debt: 0 }), F = { a: 'acc', h: 'hold', i: 'paid' };
    for (const x of tx) if (F[x.t] && (x.m || x.d).startsWith(period)) {
      let r = m.get(x.p); if (!r) m.set(x.p, r = blank({ p: x.p, months: new Map() }));
      const k = x.m || x.d.slice(0, 7); let q = r.months.get(k); if (!q) r.months.set(k, q = blank({ m: k }));
      for (const o of [r, q]) { o[F[x.t]] += x.a; o.debt = o.acc - o.hold - o.paid; }
    }
    return [...m.values()].map(r => ({ ...r, months: [...r.months.values()].sort((a, b) => a.m < b.m ? 1 : -1) })).sort((a, b) => b.acc - a.acc || b.paid - a.paid);
  }
  /** Отбор ленты, новые сверху. В k, i и p «-» — не указано. f: { type, w, k, i, il, p, ps — список контрагентов, from, to, by: 'm' — период по месяцу начисления, q }; il — список статьи, items или srcs: ID у них могут совпасть; w «-» — без кошелька; type «inc» — все доходы: выплаты «pay», начисления «acc», удержания «hold». */
  function filter(tx, f, text) {
    const T = { exp: 'e', inc: 'iah', pay: 'i', acc: 'a', hold: 'h', calc: 'ah', mov: 'm' }[f.type], words = String(f.q || '').toLowerCase().replace(/ё/g, 'е').split(/\s+/).filter(Boolean), out = [], ids = f.ids && new Set(f.ids);
    for (let n = tx.length - 1; n >= 0; n--) {
      const x = tx[n]; if (ids && !ids.has(x.id)) continue;
      if (T && !T.includes(x.t) || f.w && (f.w === '-' ? 'ah'.includes(x.t) || x.w && (x.t !== 'm' || x.w2) : x.w !== f.w && x.w2 !== f.w) || f.k && (x.t !== 'e' || (x.k || '-') !== f.k) || f.i && ((x.i || '-') !== f.i || f.il && (f.il === 'items') !== (x.t === 'e')) || f.p && (x.p || '-') !== f.p || f.ps && !f.ps.includes(x.p)) continue;
      const d = f.by === 'm' && x.m ? x.m + '-15' : x.d; if (f.from && d < f.from || f.to && d > f.to) continue;
      if (words.length) { const s = text(x); if (!words.every(w => s.includes(w))) continue; }
      out.push(x);
    }
    return out;
  }
  /* ── Отчёты. period везде: «ГГГГ-ММ», «ГГГГ» или пусто — за всё время ── */
  /** Столбцы сводной таблицы: месяцы подряд; если из-за ошибки в дате их сотни — только те, где есть записи. */
  function monthsOf(set) {
    const l = [...set].sort(), out = []; for (let m = l[0]; m <= l.at(-1); m = addMonths(m, 1)) { if (out.length === 240) return l; out.push(m); }
    return out;
  }
  /** Для сводной таблицы и ОДДС (PlanCore.pivot, cashflow). by «d» — выплаченное по дате оплаты; «m» — доход по месяцу начисления: начислено минус удержано, а где начислений не ведут — выплаченное. */
  /** Раздел движения денег: свой у статьи (cf) или по названию — кредиты и займы, вложения, а остальное — обычная жизнь. */
  function cashOf(ref, x) {
    const e = x.t === 'e', art = ref[e ? 'items' : 'srcs'].find(i => i.id === x.i); if (art?.cf) return art.cf;
    const s = norm((e && ref.kinds.find(k => k.id === x.k)?.n || '') + ' ' + (art?.n || '')); return /кредит|займ|заем|долг|рассроч|ипотек/.test(s) ? 'fin' : /инвест|вклад|депозит|акции|облигац/.test(s) ? 'inv' : 'op';
  }
  function crossData(data, by, now) {
    const calc = new Set(), items = [], seen = new Set([now.slice(0, 7)]), flows = new Map(); if (by === 'm') for (const x of data.tx) if (x.t === 'a' || x.t === 'h') calc.add(x.p || '');
    const cash = x => { const k = x.t + '/' + (x.k || '') + '/' + (x.i || ''); if (!flows.has(k)) flows.set(k, cashOf(data.ref, x)); return flows.get(k); };
    for (const x of data.tx) {
      const m = by === 'm' && x.m || x.d.slice(0, 7); if (by === 'd') seen.add(m);
      if (x.t === 'm' || (by === 'd' ? x.t === 'a' || x.t === 'h' : x.t === 'i' && calc.has(x.p || ''))) continue;
      const e = x.t === 'e'; seen.add(m); items.push({ t: e ? 'out' : 'in', x: x.id, d: x.d, m, a: x.t === 'h' ? -x.a : x.a, k: e ? x.k : x.p, i: x.i, p: x.p, w: x.w, s: cash(x) });
    }
    const months = monthsOf(seen);
    let rows = null; if (by === 'd') { let was = data.ref.wallets.reduce((s, w) => s + (w.open || 0), 0); const at = new Map(months.map(m => [m, 0])); for (const x of data.tx) flow(x, (w, v) => { const m = x.d.slice(0, 7); at.set(m, at.get(m) + v); }); rows = months.map(m => { const r = { m, was, now: was + at.get(m) }; was = r.now; return r; }); }
    return { items, months, rows };
  }
  const lastDay = ym => ym + '-' + daysIn(ym.slice(0, 4), ym.slice(5, 7));
  /** Дни месяца по порядку: [{ d, exp, inc, c }]. */
  function days(tx, ym) {
    const out = Array.from({ length: daysIn(ym.slice(0, 4), ym.slice(5, 7)) }, (_, i) => ({ d: ym + '-' + pad(i + 1), exp: 0, inc: 0, c: 0 }));
    for (const x of tx) if ((x.t === 'e' || x.t === 'i') && x.d.startsWith(ym)) { const r = out[+x.d.slice(8) - 1]; r[x.t === 'e' ? 'exp' : 'inc'] += x.a; r.c++; }
    return out;
  }
  /** Нарастающий итог: по дням месяца или по месяцам года. После дня now — null: будущего ещё нет. */
  function running(tx, period, now, f = 'exp') {
    const year = period.length === 4; let sum = 0;
    const list = year ? MONTHS.map((_, i) => { const m = period + '-' + pad(i + 1); return { d: m, a: 0 }; }) : days(tx, period).map(r => ({ d: r.d, a: r[f] }));
    if (year) for (const x of tx) if (x.t === (f === 'exp' ? 'e' : 'i') && x.d.startsWith(period)) list[+x.d.slice(5, 7) - 1].a += x.a;
    return list.map(r => { sum += r.a; return r.d > now.slice(0, r.d.length) ? null : sum; });
  }
  /** Итоги периода: { inc, exp, c, days — прошло дней, idle — из них без трат, big — крупнейшая трата }. */
  function summary(tx, period, now) {
    const r = { inc: 0, exp: 0, c: 0, days: 0, idle: 0, big: null }, spent = new Set(); let first = '';
    for (const x of tx) if (x.d.startsWith(period)) {
      if (!first) first = x.d; r.c++;
      if (x.t === 'i') r.inc += x.a; else if (x.t === 'e') { r.exp += x.a; spent.add(x.d); if (!r.big || x.a > r.big.a) r.big = x; }
    }
    const from = period.length === 7 ? period + '-01' : period && tx.length && tx[0].d < period ? period + '-01-01' : first, end = period.length === 7 ? lastDay(period) : period ? period + '-12-31' : now, to = end < now ? end : now;
    if (from && from <= to) { r.days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1; for (const d of spent) if (d <= to) r.idle++; r.idle = r.days - r.idle; }
    return r;
  }
  /** Оборот кошельков, как лист «Касса»: [{ id, open, inc, exp, out, into, close }] — было, пришло, ушло, переводы, стало. */
  function turnover(data, period) {
    const m = new Map(), get = id => { let r = m.get(id); if (!r) m.set(id, r = { id, open: 0, inc: 0, exp: 0, out: 0, into: 0, close: 0 }); return r; }, n = period.length;
    for (const w of data.ref.wallets) get(w.id).open = w.open || 0;
    for (const x of data.tx) {
      const p = x.d.slice(0, n); if (p > period) break;
      if (p < period) flow(x, (w, a) => { get(w).open += a; });
      else if (x.t === 'e') get(x.w).exp += x.a; else if (x.t === 'i') get(x.w).inc += x.a; else if (x.t === 'm') { get(x.w).out += x.a; get(x.w2).into += x.a; }
    }
    return [...m.values()].map(r => ({ ...r, close: r.open + r.inc - r.exp - r.out + r.into })).filter(r => r.open || r.close || r.inc || r.exp || r.out || r.into).sort((a, b) => b.close - a.close);
  }
  /** Скрытые кошельки в списках сумм — одной строкой OFF: их операции и остаток считаются как прежде, итог сходится. rows: [{ id, …суммы }]; пустая строка не нужна. */
  const OFF = '~off';
  function tuck(data, rows) {
    const off = new Set(data.ref.wallets.filter(w => w.off).map(w => w.id)); if (!off.size) return rows;
    const sum = { id: OFF }, out = []; for (const r of rows) if (off.has(r.id)) for (const k in r) { if (k !== 'id') sum[k] = (sum[k] || 0) + r[k]; } else out.push(r);
    return Object.keys(sum).some(k => k !== 'id' && Math.round(sum[k])) ? [...out, sum] : out;
  }
  /** Остаток на конец каждого месяца, от первой операции до месяца upto: [{ m, a }]. w — кошелёк, без него — все вместе. */
  function balanceLine(data, upto, w) {
    if (!data.tx.length) return [];
    let a = 0, i = 0; const out = [], tx = data.tx;
    for (const x of data.ref.wallets) if (w === undefined || x.id === w) a += x.open || 0;
    for (let m = tx[0].d.slice(0, 7); m <= upto; m = addMonths(m, 1)) {
      for (; i < tx.length && tx[i].d.slice(0, 7) <= m; i++) flow(tx[i], (id, v) => { if (w === undefined || id === w) a += v; });
      out.push({ m, a });
    }
    return out;
  }
  /** Суммы по контрагентам, крупные сверху: [{ id, a, c }]. */
  function byParty(tx, period, t) {
    const m = new Map();
    for (const x of tx) if (x.t === t && x.d.startsWith(period)) { const r = m.get(x.p) || { id: x.p, a: 0, c: 0 }; r.a += x.a; r.c++; m.set(x.p, r); }
    return [...m.values()].sort((a, b) => b.a - a.a);
  }
  const largest = (tx, period, t, n) => tx.filter(x => x.t === t && x.d.startsWith(period)).sort((a, b) => b.a - a.a || (a.d < b.d ? 1 : -1)).slice(0, n);
  /** Последние n месяцев до upto по операциям, прошедшим отбор: [{ m, a }]. */
  function series(tx, upto, n, test) {
    const out = Array.from({ length: n }, (_, i) => ({ m: addMonths(upto, i - n + 1), a: 0 })), at = new Map(out.map(r => [r.m, r]));
    for (const x of tx) { const r = at.get(x.d.slice(0, 7)); if (r && test(x)) r.a += x.a; }
    return out;
  }
  const totals = list => { const r = { inc: 0, exp: 0 }; for (const x of list) if (x.t === 'i') r.inc += x.a; else if (x.t === 'e') r.exp += x.a; return r; };

  /* ── Топливо: литры живут в примечании к расходу — «Бензин-45», «Газ-24», «45,5 л» ── */
  const FUEL_ITEM = /топлив|бензин|солярк|дизел|заправк(?!.*картридж)|гсм/, FUEL = '(?<![а-яa-z])(?:бензин[а-я]*|газ[аеуом]{0,2}|диз[а-я]*|дт|соляр[а-я]*|топлив[а-я]*|пропан[а-я]*|метан[а-я]*)(?![а-я])', NUM = '\\d+(?:[.,]\\d+)?', MAX_LITRES = 500;
  const RE_L = new RegExp(`(${NUM})\\s*(?:л|литр[а-я]*)(?![а-яa-z/])`), RE_WORD = new RegExp(`${FUEL}(?:\\s*[-–—:=]\\s*|\\s+)(?:(?:76|80|92|95|98|100)(?:\\s*[-–—:]\\s*|\\s+)(?=\\d))?(${NUM})(?!\\d|[.,]\\d|\\s*(?:сом|с(?![а-я])|км|%|руб|тенге|[$€₸]))`), RE_ONLY = new RegExp(`^[\\s:–—-]*(${NUM})\\s*$`), RE_HEAD = new RegExp(`^${FUEL}\\s*[-–—:=]?\\s*`, 'i');
  /** Примечание → { l — литры, n — чем заправлялись, at: [начало, конец] числа } или null. Цена за литр и марка бензина литрами не считаются. */
  function parseLitres(note) {
    const blank = m => ' '.repeat(m.length), s = String(note || '').toLowerCase().replace(/ё/g, 'е').replace(/\d[\d\s.,]*(?:[а-я$€₸]+\.?)?\s*(?:\/|за\s)\s*(?:1\s*)?(?:л|литр[а-я]*)(?![а-я])/g, blank).replace(/(?<![а-яa-z])(?:аи|ai)\s*[-–]?\s*\d{2,3}(?!\d)/g, blank);
    const m = RE_L.exec(s) || RE_WORD.exec(s) || RE_ONLY.exec(s); if (!m) return null;
    const l = parseQty(m[1]), from = m.index + m[0].lastIndexOf(m[1]); if (!l || l > MAX_LITRES) return null;
    const word = String(note).toLowerCase(), has = re => new RegExp('(?<![а-яa-z])(?:' + re + ')').test(word);
    return { l, n: has('газ[аеуом]{0,2}(?![а-я])|пропан|метан') ? 'Газ' : has('диз|дт(?![а-я])|соляр') ? 'Дизель' : has('бензин|аи') ? 'Бензин' : '', at: [from, from + m[1].length] };
  }
  /** Вписать литры в примечание: прежнее число заменяется на месте, нового нет — в начало «Бензин-45». l = null — убрать. */
  function setLitres(note, l, kind) {
    const s = String(note || ''), p = parseLitres(s), v = l ? String(Math.round(l * 1000) / 1000).replace('.', ',') : '';
    if (p && v) return s.slice(0, p.at[0]) + v + s.slice(p.at[1]);
    const rest = (p ? s.slice(0, p.at[0]).replace(RE_HEAD, '') + s.slice(p.at[1]).replace(/^\s*(?:л|литр[а-я]*)(?![а-я])\.?/i, '') : s.replace(new RegExp(RE_HEAD.source + '$', 'i'), '')).replace(/^[\s,;]+/, '').trim();
    return v ? `${kind || 'Бензин'}-${v}${rest ? ', ' + rest : ''}` : rest;
  }
  const isFuel = item => !!item && FUEL_ITEM.test(String(item.n).toLowerCase().replace(/ё/g, 'е'));
  /** Расходы на машину, кроме топлива: по названию статьи или её вида. Такси и автобус — не своя машина. */
  const CAR = /(^|[^а-я])(авто|машин|шин[аы]|шиномонтаж|мойк|запчаст|парковк|стоянк|осаго|каско|техосмотр|моторн)/, RIDE = /автобус|такси|маршрут|каршеринг/;
  const carIds = data => { const low = n => String(n || '').toLowerCase().replace(/ё/g, 'е'), kind = new Map(data.ref.kinds.map(k => [k.id, low(k.n)])); return new Set(data.ref.items.filter(x => !isFuel(x) && !RIDE.test(low(x.n)) && (CAR.test(low(x.n)) || CAR.test(kind.get(x.k) || '') && !RIDE.test(kind.get(x.k)))).map(x => x.id)); };
  const fuelIds = data => new Set(data.ref.items.filter(isFuel).map(x => x.id));
  /** Заправки за период: { list, l, a, c, price, kinds, miss — без литров, km, rate — литров на 100 км, run }. a — только там, где литры известны.
   *  run — между показаниями одометра: { km, l, a — топливо с известными литрами, all — всё топливо, car — остальные расходы на машину, items — какие статьи }, нет пробега — null.
   *  est — то же самое примерно, когда показаний на границах периода нет: пробег между соседними записями (не реже раза в 45 дней) делим поровну по дням. */
  function fuel(data, when = '', ids = fuelIds(data)) {
    const R = Array.isArray(when) ? when : when && [when.length === 7 ? when + '-01' : when + '-01-01', when.length === 7 ? lastDay(when) : when + '-12-31'], within = d => !R || d >= R[0] && d <= R[1];
    const r = { list: [], l: 0, a: 0, all: 0, c: 0, price: 0, kinds: [], miss: [], km: 0, rate: 0, run: null, est: null }, kinds = new Map(), every = [];
    for (const x of data.tx) if (x.t === 'e' && ids.has(x.i)) {
      const p = parseLitres(x.n); every.push([x, p]); if (!within(x.d)) continue;
      const q = { x, l: p?.l || 0, n: p?.n || '' }, back = x.a < 0 ? -1 : 1; r.list.push(q); r.all += x.a; if (!p) { r.miss.push(x); continue; }
      const k = kinds.get(q.n) || { n: q.n || 'Топливо', l: 0, a: 0, c: 0 }; kinds.set(q.n, k); for (const o of [r, k]) { o.l += p.l * back; o.a += x.a; o.c++; }
    }
    r.l = Math.round(r.l * 1000) / 1000; r.price = r.l > 0 ? Math.round(r.a / r.l) : 0; r.kinds = [...kinds.values()].sort((a, b) => b.l - a.l);
    // расход: заправки между первым и последним показанием одометра. Показание недельной давности годится как начало месяца
    const from = R ? addDays(R[0], -7) : '', to = R ? R[1] : '9999', cars = new Map();
    for (const x of data.auto.log) if (x.d >= from && x.d <= to) { const s = cars.get(x.c); if (s) s.b = x; else cars.set(x.c, { a: x, b: x }); }
    const span = [...cars.values()].filter(s => s.b.km > s.a.km).sort((x, y) => x.a.d < y.a.d ? -1 : 1), one = span.every((s, i) => !i || s.a.d >= span[i - 1].b.d);      // две машины сразу — не понять, какую заправляли
    if (span.length && one) { const inside = x => span.some(s => x.d > s.a.d && x.d <= s.b.d), near = every.filter(([x]) => inside(x)), l = near.reduce((s, [x, p]) => s + (p ? x.a < 0 ? -p.l : p.l : 0), 0), miss = near.filter(e => !e[1]).length, km = span.reduce((s, c) => s + c.b.km - c.a.km, 0);
      if (km >= 100 && l > 0 && miss <= near.length / 10) { r.km = km; r.rate = Math.round(l / km * 1000) / 10;
        const car = carIds(data), sum = q => q.reduce((s, x) => s + x.a, 0), rest = data.tx.filter(x => x.t === 'e' && car.has(x.i) && inside(x)); r.run = { km, l, a: sum(near.filter(e => e[1]).map(e => e[0])), all: sum(near.map(e => e[0])), car: sum(rest), items: [...new Set(rest.map(x => x.i))] }; } }
    if (!r.run && R && r.l > 0 && r.miss.length <= r.list.length / 10) {
      const day = d => Date.parse(d) / 864e5, a = R[0], z = addDays(to, 1), logs = new Map(); for (const x of data.auto.log) if (logs.has(x.c)) logs.get(x.c).push(x); else logs.set(x.c, [x]);
      const at = (l, d) => { let i = l.length - 1; while (i >= 0 && l[i].d > d) i--; const p = l[i], n = l[i + 1]; return !p ? null : p.d === d ? p.km : n && day(n.d) - day(p.d) <= 45 ? p.km + (n.km - p.km) * (day(d) - day(p.d)) / (day(n.d) - day(p.d)) : null; };
      const kms = [...logs.values()].map(l => l.at(-1).d < a || l[0].d > to ? 0 : at(l, a) === null || at(l, z) === null ? NaN : at(l, z) - at(l, a)).filter(v => v !== 0);
      if (kms.length === 1 && kms[0] >= 100) { const car = carIds(data), rest = data.tx.filter(x => x.t === 'e' && car.has(x.i) && within(x.d)); r.est = { km: Math.round(kms[0]), l: r.l, a: r.a, all: r.all, car: rest.reduce((s, x) => s + x.a, 0), items: [...new Set(rest.map(x => x.i))] }; }
    }
    return r;
  }

  /* ── Закупки и напоминания ── */
  /** Количество: до тысячных, запятая или точка. */
  function parseQty(v) { const n = typeof v === 'number' ? v : /^\d+([.,]\d+)?$/.test(String(v ?? '').replace(/\s/g, '')) ? Number(String(v).replace(/\s/g, '').replace(',', '.')) : NaN; return n >= 0 && n < 1e7 ? Math.round(n * 1000) / 1000 : null; }
  /** Сумма закупки: выполненной — по факту, остальных — по плану. */
  const buySum = x => x.s === 'd' ? Math.round((x.q2 ?? x.q) * (x.a2 ?? x.a)) : Math.round(x.q * x.a);
  const lastKm = (auto, c) => { let km = null; for (const x of auto.log) if (x.c === c) km = x.km; return km; };
  /** Состояние напоминания: ok сделано, late пора, soon скоро, wait ещё рано; left — сколько километров осталось. */
  function due(auto, x) {
    const km = lastKm(auto, x.c), left = km === null ? null : x.km - km;
    return { left, st: x.ok ? 'ok' : left === null ? 'wait' : left <= 0 ? 'late' : left <= (x.b || 0) ? 'soon' : 'wait' };
  }

  /* ── Выгрузка ── */
  const CSV_HEAD = ['Дата', 'Тип', 'Сумма', 'Кошелёк', 'Кошелёк на', 'Вид расхода', 'Статья', 'Контрагент', 'Месяц начисления', 'Примечание', 'ID'];
  function toCsv(tx, name) {
    const cell = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return /[";\r\n]/.test(v) || v !== v.trim() ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const sum = a => (a < 0 ? '-' : '') + Math.floor(Math.abs(a) / 100) + ',' + pad(Math.abs(a) % 100);
    return '\ufeff' + [CSV_HEAD.join(';'), ...tx.map(x => [cell(dateRu(x.d)), TYPES[x.t], sum(x.a), cell(name('wallets', x.w)), cell(name('wallets', x.w2)), cell(name('kinds', x.k)),
      cell(name(x.t === 'e' ? 'items' : 'srcs', x.i)), cell(name('parties', x.p)), x.m ? x.m.slice(5) + '.' + x.m.slice(0, 4) : '', cell(x.n), x.id].join(';'))].join('\r\n') + '\r\n';
  }
  const makeBackup = data => JSON.stringify({ app: 'kuapp-finance', v: VERSION, at: new Date().toISOString(), data: serialize(data) });
  function readBackup(text) {
    let o; try { o = JSON.parse(text); } catch { throw new Error('Это не резервная копия «Моего учёта»: файл не читается'); }
    if (!o || o.app !== 'kuapp-finance' || !o.data) throw new Error('Это не резервная копия «Моего учёта»');
    if (o.v > VERSION) throw new Error('Копия сделана более новой версией приложения — обновите KuApp');
    const r = deserialize(Object.fromEntries(Object.entries(o.data).filter(([k, v]) => k.startsWith('finance_') && typeof v === 'string')));
    if (Object.keys(r.bad).length) throw new Error('Резервная копия повреждена: ' + Object.keys(r.bad).join(', '));
    return { data: r.data, at: o.at };
  }

  return { TYPES, MONTHS, LISTS, ALL, NEST, VERSION, MAX_VALUE, MAX_SUM, PFX, VIEWS, parseStamp, nowStamp, stampRu, addViews, parseLitres, setLitres, isFuel, fuelIds, carIds, fuel, parseQty, buySum, lastKm, due, norm, parseMoney, fmt, fmtShort, fmtAxis, iso, isDate, isMonth, parseDate, parseMonth, dayIn, monthIn, addMonths, addDays, today, monthName, monthShort, dateRu, dayName,
    emptyRef, emptyData, starter, newId, sortTx, packYear, unpackYear, serialize, deserialize, flow, balances, months, byKind, settle, filter, totals, days, running, monthsOf, cashOf, crossData, summary, OFF, tuck, turnover, balanceLine, byParty, largest, series, CSV_HEAD, toCsv, makeBackup, readBackup };
})();
globalThis.FinCore = FinCore;                          // для сервера: там файл подключается как модуль
