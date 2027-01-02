'use strict';
/* Планы из дней → задачи: какие строки — планы, на какой день, о ком, и что изменилось после правки текста.
 * Общий код приложения и сервера для Claude (supabase/functions/finance/diary.js), поэтому без DOM.
 * План — строка «- [ ] дело» на странице дня. Задача помнит день (src) и саму строку (line): по ним её находят отметка и правка. */
globalThis.DiaryPlans = (() => {
  const T = globalThis.DiaryText, BOX = /^\s*[-*]\s+\[([ xXхХ])\]\s+(.*\S)\s*$/, two = n => String(n).padStart(2, '0');
  const utc = d => new Date(d + 'T00:00:00Z'), iso = d => d.toISOString().slice(0, 10), plus = (d, n) => iso(new Date(+utc(d) + n * 864e5));
  /** Название задачи. Режем по знакам, а не по половинкам: разрезанный пополам смайлик база не примет. */
  const name = line => [...T.plain('- ' + line).replace(/\.$/, '').trim()].slice(0, 200).join('');
  /** Номера строк внутри блоков кода (``` и ~~~): галочка там — пример, а не план. Незакрытый блок не считаем: иначе забытые ``` убрали бы планы ниже. */
  function code(L) {
    const out = new Set(); let open = null;
    L.forEach((r, n) => {
      const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(r); if (!m) return;
      if (!open) { if (m[1][0] !== '`' || !m[2].includes('`')) open = { n, c: m[1][0], w: m[1].length }; } else if (m[1][0] === open.c && m[1].length >= open.w && !m[2].trim()) { for (let k = open.n; k <= n; k++) out.add(k); open = null; }
    });
    return out;
  }
  /** Планы страницы по порядку; строка без текста («- [ ] **») — ещё не план: { n — номер строки, line — текст как в дневнике, done }. Повторы одной строки — один план. */
  function lines(body) {
    const seen = new Set(), out = [], L = String(body ?? '').split('\n'), skip = code(L);
    L.forEach((r, n) => { const m = !skip.has(n) && BOX.exec(r); if (m && m[2].length <= 1000 && !seen.has(m[2]) && name(m[2])) { seen.add(m[2]); out.push({ n, line: m[2], done: m[1] !== ' ' }); } });
    return out;
  }
  /** Новые пункты под «Планы», записанные без квадратика, получают его. Прежние строки не трогаем. */
  function tidy(was, now) {
    const old = new Set(String(was ?? '').split('\n')); const L = String(now ?? '').split('\n'), skip = code(L); let on = false;
    return L.map((r, n) => { if (skip.has(n)) return r; const h = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(r); if (h) on = T.norm(h[1]) === 'планы'; const m = on && !old.has(r) && !BOX.test(r) && /^(\s*)[-*]\s+(\S.*)$/.exec(r); return m ? `${m[1]}- [ ] ${m[2]}` : r; }).join('\n');
  }

  /* ── Срок ── */
  const M = ['январ', 'феврал', 'март', 'апрел', 'ма[йяе](?!\\p{L})', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'], W = ['воскресень[еяю]', 'понедельник[а-я]*', 'вторник[а-я]*', 'сред[ауые]', 'четверг[а-я]*', 'пятниц[ауые]', 'суббот[ауые]'];
  const rx = s => new RegExp(`(?<![\\p{L}\\d.,:№])(?:${s})(?![\\p{L}\\d])`, 'u'), UNIT = '(?!\\s*(?:сом|руб|долл|тенге|км|кг|шт|чел|литр|мин|\\$|%))';
  const DM = rx(`(\\d{1,2})(?:-?(?:го|ое|е))?(?:\\s*(?:[-–—,]|по|и|или)\\s*\\d{1,2}(?:-?(?:го|ое|е))?)?\\s+(${M.join('|')})\\p{L}*(?:\\s+((?:1[6-9]|20)\\d\\d))?`), DOT = rx(`(\\d{1,2})\\.(\\d\\d)(?:\\.(20\\d\\d|\\d\\d))?${UNIT}`);
  const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? iso(t) : ''; };
  /** Дата без года — ближайшая не раньше from. С прошедшим годом — это не срок, а рассказ. */
  const soon = (from, m, d, y) => { if (y) { const x = real(y < 100 ? 2000 + y : y, m, d); return x >= from ? x : ''; } for (let k = 0, Y = +from.slice(0, 4); k < 5; k++) { const x = real(Y + k, m, d); if (x && x >= from) return x; } return ''; };
  const COUNT = { один: 1, одну: 1, два: 2, две: 2, пару: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, десять: 10 };
  function date(s, from) {
    let m; if (/(?<!\p{L})кажд|(?<!\p{L})по\s+(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресень)\p{L}*ам/u.test(s)) return '';      // «каждый понедельник» — не один срок
    if (m = rx('(20\\d\\d)-(\\d\\d)-(\\d\\d)').exec(s)) return soon(from, +m[2], +m[3], +m[1]);
    if (m = DM.exec(s)) return soon(from, M.findIndex(x => new RegExp('^' + x, 'u').test(m[2])) + 1, +m[1], +m[3] || 0);
    if ((m = DOT.exec(s)) && +m[2] >= 1 && +m[2] <= 12 && !(!m[3] && /(?:^|\s)[вк]\s+$/u.test(s.slice(0, m.index)))) return soon(from, +m[2], +m[1], +m[3] || 0);
    if (rx('послезавтра').test(s)) return plus(from, 2); if (rx('завтра').test(s)) return plus(from, 1); if (rx('сегодня').test(s)) return from;
    if (m = rx('через\\s+(?:(\\d{1,2}|\\p{L}+)\\s+)?(дн\\p{L}*|день|недел\\p{L}*|месяц\\p{L}*)').exec(s)) {
      const n = !m[1] ? 1 : +m[1] || COUNT[m[1]]; if (!n) return ''; if (/^[дн]/.test(m[2]) && !/^недел/.test(m[2])) return plus(from, n); if (/^недел/.test(m[2])) return plus(from, n * 7);
      const d = utc(from), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)); return iso(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(d.getUTCDate(), last.getUTCDate()))));
    }
    if (m = rx('(\\d{1,2})(?:-?го|\\s+числа)').exec(s)) { const d = utc(from); for (let k = 0; k < 12; k++) { const x = real(d.getUTCFullYear() + Math.floor((d.getUTCMonth() + k) / 12), (d.getUTCMonth() + k) % 12 + 1, +m[1]); if (x && x >= from) return x; } return ''; }
    if (m = rx(`(следующ\\p{L}+\\s+)?(${W.join('|')})`).exec(s)) { const w = W.findIndex(x => new RegExp(`^${x}$`, 'u').test(m[2])), at = utc(from).getUTCDay(); if (m[1]) return plus(from, 7 - (at + 6) % 7 + (w + 6) % 7); return plus(from, (w - at + 7) % 7 || 7); }
    return '';
  }
  function time(s) {
    let m = /(?<![\d.,:])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/.exec(s) || /(?<!\p{L})[вк]\s+([01]?\d|2[0-3])\.([0-5]\d)(?![\d.])/u.exec(s); if (m) return `${two(+m[1])}:${m[2]}`;
    m = /(?<!\p{L})[вк]\s+(\d{1,2})\s*(?:(?:час\p{L}*|ч\.?)(?!\p{L})\s*)?(утра|вечера|дня|ночи)?/u.exec(s); if (!m || !m[2] && !/час|ч/.test(m[0].replace(/^[вк]\s+\d+/, ''))) return '';
    let h = +m[1]; if (/вечера|дня/.test(m[2]) && h < 12) h += 12; if (m[2] === 'ночи' && h === 12) h = 0; if (!m[2] && h > 0 && h < 6) h += 12;      // «в 3 часа» — это днём
    return h < 24 ? two(h) + ':00' : '';
  }
  /** Срок из слов: { day, time }, пустые строки — не назван. from — день, когда это записали. */
  const due = (text, from) => { const s = T.norm(T.plain('- ' + text)), day = from < '2000' ? '' : date(s, from); return { day, time: day ? time(s) : '' }; };

  /* ── О ком ── */
  const END = '(?:а|я|у|ю|е|ы|и|ой|ей|ою|ею|ом|ем|ям|ам)?';
  /** Страницы, о которых план: ссылки [[…]], имена с большой буквы и родство («сестре», если сестра одна). kin — Map id → кем приходится. */
  function who(text, pages, kin = new Map()) {
    const out = new Set(), fit = p => p && !p.own && !p.self && (/^(?:family|people|places|notes)$/.test(p.section) || p.section === 'work' && p.hidden), human = pages.filter(p => fit(p) && !p.hidden && /family|people/.test(p.section));      // личного человека по имени не узнаём, а прямая ссылка делает личной и задачу
    for (const n of T.links(text)) { const l = T.named(pages, n), p = l?.own ? pages.find(x => x.id === l.own) : l; if (fit(p)) out.add(p.id); }      // ссылка на главу — это о её хозяине; личная работа нужна только затем, чтобы и задача стала личной
    const bare = String(text).replace(T.LINK, ' ').replace(/ё/g, 'е').replace(/Ё/g, 'Е'), hits = (list, flags) => { for (const [w, ids] of list) { const x = w.replace(/[аяеиоуюыйь]$/u, ''); if (x.length > 1 && ids.size === 1 && new RegExp(`(?<!\\p{L})${x.replace(/[^\p{L}\d -]/gu, '.')}${/[аяйь]$/u.test(w) ? END.replace('?', '') + '?' : END}(?!\\p{L})`, flags).test(bare)) out.add([...ids][0]); } };
    const names = new Map(), roles = new Map(), add = (m, w, id) => { if (w) (m.get(w) || m.set(w, new Set()).get(w)).add(id); }, big = s => /^\p{Lu}/u.test(s);
    for (const p of human) { for (const n of [p.title, ...(p.names || [])]) { const x = n.replace(/ё/g, 'е').replace(/Ё/g, 'Е').trim(); if (big(x) && !/^(?:Папа|Мама|Брат|Сестра|Жена|Муж|Сын|Дочь)$/.test(x)) { add(names, x, p.id); if (x.includes(' ')) add(names, x.split(/\s+/)[0], p.id); } else add(roles, x.toLowerCase(), p.id); } const k = String(kin.get(p.id) || '').replace(/ё/g, 'е').toLowerCase(); if (k && !k.includes(' ')) add(roles, k, p.id); }
    hits(names, 'u'); hits(roles, 'iu'); return [...out].slice(0, 10);
  }
  /** Задача из плана. */
  function make(line, from, pages, kin) {
    const d = due(line, from), title = name(line);
    return { line, title, ...d, remind: !d.day ? 'none' : d.time && d.time < '09:30' ? 'hour' : 'morn', refs: who(line, pages, kin) };
  }

  /* ── Быстрое добавление ── */
  const near = s => new RegExp(`(?<![\\p{L}\\d.,:№–—-])(?:${s})(?![\\p{L}\\d])`, 'giu'), PRE = '(?:(?:на|в|во|до|к|ко)\\s+)?';
  const DATES = ['(?:сегодня|послезавтра|завтра)', '20\\d\\d-\\d\\d-\\d\\d', `\\d{1,2}(?:-?(?:го|ое|е))?\\s+(?:${M.join('|')})\\p{L}*(?:\\s+20\\d\\d(?:\\s+г(?:ода|\\.)?)?)?`, '\\d{1,2}\\.\\d\\d(?:\\.(?:20\\d\\d|\\d\\d))?', `(?:следующ\\p{L}+\\s+)?(?:${W.join('|')})`, '\\d{1,2}(?:-?го|\\s+числа)'].map(x => near(PRE + x)).concat(near('через\\s+(?:(?:\\d{1,2}|\\p{L}+)\\s+)?(?:дн\\p{L}*|день|недел\\p{L}*|месяц\\p{L}*)'));
  const TIMES = ['(?:[вк]\\s+)?(?:[01]?\\d|2[0-3]):[0-5]\\d', '[вк]\\s+(?:[01]?\\d|2[0-3])\\.[0-5]\\d', '[вк]\\s+\\d{1,2}\\s*(?:(?:часов|часа|час|ч)\\.?)?\\s*(?:утра|вечера|дня|ночи)?'].map(near);
  /** Убрать из текста слова, найденные одним из образцов, если без них срока больше не видно. «Отчёт за сегодня» и «после пятницы» — не срок-наречие, их оставляем. */
  function cut(text, list, still) {
    for (const re of list) for (const m of text.matchAll(re)) { const a = text.slice(0, m.index); if (!m[0].trim() || /(?<!\p{L})(?:за|с|со|о|об|после|от|из|для|по|и|или)\s+$/iu.test(a)) continue; const t = a + ' ' + text.slice(m.index + m[0].length); if (!still(t)) return t; }
    return text;
  }
  /** Одна строка → задача: срок, время и люди — из слов, а слова о сроке из названия уходят. day — срок по умолчанию; fixed — выбран кнопкой, слова о дне его не меняют. */
  function quick(text, from, day = '', fixed = false) {
    const line = name(text), flat = s => T.norm(s); let title = line, d = fixed ? '' : due(line, from).day, at = '';
    if (d && !/\d\s*(?:[-–—,]|по|и|или)\s*\d{1,2}(?:-?(?:го|ое|е))?\s+\p{L}/iu.test(line)) title = cut(line, DATES, s => due(s, from).day);
    const on = d || day; if (on) {
      const tail = /(?<!\p{L})[вк]\s+(\d{1,2})(?=\s*$|\s+\p{L}+(?:ть|ти|чь|ться)(?!\p{L}))/iu.exec(title); at = time(flat(line)); if (at) title = cut(title, TIMES, s => time(flat(s)));
      else if (tail && +tail[1] < 24) { const h = +tail[1]; at = two(h > 0 && h < 6 ? h + 12 : h) + ':00'; title = title.slice(0, tail.index) + title.slice(tail.index + tail[0].length); }      // «завтра в 15» — без слова «час», но в самом конце или перед «позвонить»
    }
    title = title.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/^[\s,.;:–—-]+|[\s,;:–—-]+$/g, ''); if (!/[\p{L}\d]/u.test(title)) title = line; title = title.replace(/^\p{Ll}/u, c => c.toUpperCase());
    return { title, day: on, time: at, own: !!d, remind: !on || on === from && !at ? 'none' : at && (at < '09:30' || on === from) ? 'hour' : 'morn' };
  }

  /* ── Что изменилось ── */
  const alike = (a, b) => { const x = new Set(T.stems(T.plain('- ' + a))), y = new Set(T.stems(T.plain('- ' + b))); let n = 0; for (const w of x) if (y.has(w)) n++; return x.size + y.size ? 2 * n / (x.size + y.size) : 0; };
  /** Правка текста дня → правка его задач. tasks — живые задачи этого дня. Меняем в задаче только то, что изменилось в самих словах:
   *  срок, перенесённый в задаче вручную, правка опечатки в тексте не вернёт. План без задачи (её удалили) сам её заново не заводит. */
  function ops(was, now, day, tasks, pages, kin) {
    const A = lines(was), B = lines(now), by = new Map(tasks.filter(t => t.line).map(t => [t.line, t])), out = [], has = (l, x) => l.some(y => y.line === x.line);
    const state = (t, a, b) => a.done !== b.done && (t.status === 'done') !== b.done ? { status: b.done ? 'done' : 'new' } : {};
    for (const b of B) { const a = A.find(x => x.line === b.line), t = by.get(b.line); if (a && t) { const s = state(t, a, b); if (s.status) out.push({ id: t.id, ...s }); } }
    const gone = A.filter(a => !has(B, a)), fresh = B.filter(b => !has(A, b)), pairs = gone.flatMap(a => fresh.map(b => [alike(a.line, b.line), a, b])).filter(x => x[0] >= .5).sort((x, y) => y[0] - x[0]), used = new Set();
    for (const [, a, b] of pairs) {
      if (used.has(a) || used.has(b)) continue; used.add(a).add(b); const t = by.get(a.line); if (!t) continue; const x = make(a.line, day, pages, kin), y = make(b.line, day, pages, kin), o = { id: t.id, line: b.line, ...state(t, a, b) };
      if (x.title !== y.title) o.title = y.title; if (x.day !== y.day || x.time !== y.time) { o.day = y.day; o.time = y.time; if (y.day && t.remind === 'none' && !x.day) o.remind = y.remind; }
      if (x.refs.join() !== y.refs.join()) o.refs = [...new Set([...(t.refs || []).filter(r => !x.refs.includes(r)), ...y.refs])]; out.push(o);
    }
    for (const a of gone) if (!used.has(a) && by.has(a.line)) out.push({ id: by.get(a.line).id, gone: true });
    for (const b of fresh) if (!used.has(b) && !b.done && !by.has(b.line)) out.push(make(b.line, day, pages, kin));
    return out;
  }
  /** Невыполненные планы, у которых задачи ещё нет: для разового списка. */
  const left = (pages, tasks, kin, before = '9') => { const have = new Set(tasks.map(t => t.src + ' ' + t.line)); return pages.filter(p => p.day && p.day < before).flatMap(p => lines(p.body).filter(x => !x.done && !have.has(p.id + ' ' + x.line)).map(x => ({ src: p.id, from: p.day, ...make(x.line, p.day, pages, kin) }))); };

  /* ── Списки задач ── */
  const HOMES = [['me', 'Личные'], ['work', 'Работа'], ['all', 'Общее']], homeName = k => HOMES.find(h => h[0] === k)[1];
  /** Основной список задачи: подсписок → ручной выбор → само: есть работа — «Работа», о вас, семье или людях — «Личные», остальное — «Общее». get(id) — страница. */
  function home(t, lists, get) {
    const l = t.list && lists.find(x => x.id === t.list); if (l) return l.home || 'all'; if (t.home) return t.home; if (t.page) return 'work';
    const s = (t.refs || []).map(id => get(id)?.section); return s.includes('work') ? 'work' : s.some(x => /^(me|family|people)$/.test(x)) ? 'me' : 'all';
  }
  /** Задача без подсписка, которая лежит в «подсписке» своей работы. */
  const inJob = (t, lists, get) => !!t.page && !lists.some(l => l.id === t.list) && home(t, lists, get) === 'work';
  return { lines, tidy, due, who, make, quick, ops, left, HOMES, homeName, home, inJob };
})();
