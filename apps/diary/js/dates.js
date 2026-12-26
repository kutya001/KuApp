'use strict';
/* Хронология: даты из текста («14 мая 1996», «в мае 2020», «2018 – сейчас», «с 2008 по 2015») и события со всех страниц.
 * Общий код приложения и сервера для Claude (supabase/functions/finance/diary.js), поэтому без DOM.
 * Дата хранится с той точностью, какая известна: '1996', '1996-05' или '1996-05-14'; конец периода — так же или 'now'.
 * Поправка владельца лежит на странице в dates: { ключ события: { d, e } }, null — «не показывать»; сам текст не меняется. */
globalThis.DiaryDates = (() => {
  const T = globalThis.DiaryText, K = globalThis.DiaryKin, two = n => String(n).padStart(2, '0');
  const M = ['январ', 'феврал', 'март', 'апрел', 'ма[йяе](?!\\p{L})', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
  const mon = `(?:${M.join('|')})\\p{L}*`, year = '(?:1[6-9]|20)\\d\\d', NOT = '(?!\\d|[.,]\\d|\\s*(?:сом|руб|долл|тенге|км|кг|шт|чел|м²|₽|\\$|%))';
  const ONE = `(?:\\d{4}-\\d\\d-\\d\\d|\\d{1,2}\\.\\d{1,2}\\.${year}|\\d{1,2}\\.${year}|\\d{1,2}\\s+${mon}\\s+${year}|${mon}\\s+${year}|${year})${NOT}(?:\\s*(?:года|году|год|г\\.?)(?!\\p{L}))?`;
  const NOW = '(?:сейчас|сегодня|по\\s+сей\\s+день|наст\\p{L}*(?:\\s+врем\\p{L}*)?|н\\.\\s?в\\.?)', RX = new RegExp(`(^|[^\\d.,№#+\\p{L}-])(${ONE})(?:\\s*(?:[–—-]|по|до)\\s*(${ONE}|${NOW}))?`, 'iu');
  /** Одна дата → '1996', '1996-05' или '1996-05-14'. Несуществующий день или месяц — не дата. */
  function one(s) {
    s = String(s || '').trim().toLowerCase(); let m;
    const ok = (y, mo, d) => { if (mo > 12 || mo < 1) return ''; if (d === undefined) return `${y}-${two(mo)}`; const t = new Date(Date.UTC(y, mo - 1, d)); return d > 0 && t.getUTCMonth() === mo - 1 ? `${y}-${two(mo)}-${two(d)}` : ''; };
    if (m = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(s)) return ok(+m[1], +m[2], m[3] && +m[3]);
    if (m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s)) return ok(+m[3], +m[2], +m[1]);
    if (m = /^(\d{1,2})\.(\d{4})/.exec(s)) return ok(+m[2], +m[1]);
    if (m = new RegExp(`^(?:(\\d{1,2})\\s+)?(${mon})\\s+(\\d{4})`, 'u').exec(s)) return ok(+m[3], M.findIndex(x => new RegExp('^' + x, 'u').test(m[2])) + 1, m[1] && +m[1]);
    return (m = /^(\d{4})/.exec(s)) ? m[1] : '';
  }
  /** Конец не раньше начала; сравниваем с общей точностью. */
  const inOrder = (d, e) => { const n = Math.min(d.length, e.length); return e.slice(0, n) >= d.slice(0, n); };
  /** Первая дата или период в строке: { d, e } либо null. e: '' — не период, 'now' — по сей день. */
  function find(s) {
    const m = RX.exec(String(s || '').replace(/№\s*\d+/g, '')), d = m && one(m[2]); if (!d) return null;
    let e = m[3] ? new RegExp(`^${ONE}`, 'iu').test(m[3]) ? one(m[3]) : 'now' : ''; if (e && e !== 'now' && !inOrder(d, e)) e = ''; return { d, e };
  }
  /** Дата для поля «Годы» (до 20 знаков): '05.2019', '2008–2015', '2018 – сейчас'. */
  const short = ({ d, e }) => { const f = x => x.split('-').reverse().join('.'); return !e ? f(d) : e === 'now' ? `${f(d.slice(0, 7))} – сейчас` : `${f(d.slice(0, 7))}–${f(e.slice(0, 7))}`; };
  /** Поля страницы после поправки: x — { d, e } или null («не показывать»). Дата самой главы или заметки видна и на странице, поэтому пишется в «Годы». */
  function set(p, key, x) { const dates = { ...p.dates }; if (key === 'page' && x) { delete dates.page; return { years: short(x), dates }; } dates[key] = x && { d: x.d, e: x.e || '' }; return { dates }; }
  /** «Годы» поправили на странице: прежние поправки к ним больше не нужны. */
  const reset = p => { const { page, born, gone, ...dates } = p.dates || {}; return dates; };
  /* Предложения строки: «В марте ушли. В октябре вернулись.» — два события. Точка после «г» предложение не кончает. */
  const phrases = s => { const out = ['']; for (const w of s.split(' ')) { const last = out.at(-1); if (/(?:[!?…]|[^г.\s]\.|\p{L}г\.)$/u.test(last) && /^[«"(]?\p{Lu}/u.test(w)) out.push(w); else out[out.length - 1] = last ? last + ' ' + w : w; } return out; };
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '', cut = (s, n = 90) => s.length > n ? s.slice(0, n - 2).replace(/\s\S*$/, '') + '…' : s, nameOf = p => p.self ? 'Я' : p.title;
  /** Всё, что можно поставить на ленту. pages — страницы с текстом, links — DiaryKin.links(pages), today — 'ГГГГ-ММ-ДД'.
   *  on — с датой, по порядку; none — без даты, для уточнения. p, q — id страниц; key — под каким ключом лежит поправка. */
  function events(pages, links, today) {
    const on = [], none = [], by = new Map(pages.map(p => [p.id, p])), late = d => d > today.slice(0, d.length);
    const put = (p, key, found, o) => { const fix = p.dates?.[key]; if (fix === null) return; const f = fix || found, x = { p: p.id, key, e: '', ...o }; delete x.need; if (f) { if (!late(f.d)) on.push({ ...x, d: f.d, e: f.e || '' }); } else if (o.need) none.push(x); };
    for (const p of pages) {
      if (p.day) { on.push({ p: p.id, key: 'day', kind: 'day', d: p.day, e: '', t: p.title || 'Без названия', s: T.lead(p.body), who: '' }); continue; }
      // запись по работе: её день известен, искать даты в тексте не нужно; сама работа на ленту не попадает
      if (p.section === 'work') { const o = by.get(p.own); if (p.own && p.work?.on && !late(p.work.on)) on.push({ p: p.id, key: 'work', kind: 'work', d: p.work.on, e: '', t: p.title, s: T.lead(p.body), who: o ? o.title : 'Работа' }); continue; }
      const who = K.who(p), own = p.own ? by.get(p.own) : null, from = own ? `${nameOf(own)}, ${p.title}` : nameOf(p), lines = p.body.split('\n'); let had = false, h = '';
      if (who && p.years) {
        const f = find(p.years), w = p.sex === 'f' ? 'Родилась' : 'Родился'; if (f && !lines.some(l => /родил(?:ся|ась)/i.test(l) && find(T.plain(l)))) put(p, 'born', { d: f.d }, { kind: 'fact', t: p.self ? w : `${w} ${p.title}`, s: p.note, who: p.self ? 'Я' : '' });
        if (f?.e && f.e !== 'now') put(p, 'gone', { d: f.e }, { kind: 'fact', t: `Не стало: ${nameOf(p)}`, s: '', who: '' });
      }
      for (let i = 0; i < lines.length; i++) {
        const m = /^#{1,6}\s+(.*)/.exec(lines[i]); if (m) { h = m[1]; continue; }
        const b = /^\s*(?:[-*]\s+)?\*\*(.+?)[.:]?\*\*[.:]?\s*(.*)/.exec(lines[i]), name = b && T.plain(b[1]);
        if (who && b && /истори/i.test(h)) {                                    // история: от своего названия до следующего
          let text = b[2]; while (i + 1 < lines.length && !/^#{1,6}\s|^\s*(?:[-*]\s+)?\*\*.+?\*\*/.test(lines[i + 1])) text += '\n' + lines[++i];
          const s = T.plain(text), f = find(name) || find(s); had ||= !!f; put(p, 's:' + name.slice(0, 60), f, { kind: 'story', need: true, t: name, s: cut(s), who: from }); continue;
        }
        const s = T.plain(lines[i]); if (!s) continue;
        for (const x of b ? [s] : phrases(s)) { const f = find(x); if (!f) continue; had = true; put(p, 'l:' + x.slice(0, 60), f, { kind: 'fact', t: b ? name : cut(x), s: b ? cut(T.plain(b[2])) : '', who: from }); }
      }
      if (p.own || p.section === 'notes' || p.section === 'me' && !p.self) { const f = find(p.years); if (f || !had || p.dates?.page) put(p, 'page', f, { kind: p.own ? 'chapter' : 'note', need: true, t: p.title, s: T.lead(p.body), who: own ? nameOf(own) : p.section === 'notes' ? 'Заметка' : 'Я' }); }
    }
    for (const l of links) {
      const f = find(l.since), a = by.get(l.a), b = by.get(l.b); if (!f || !a || !b || late(f.d)) continue; const x = a.self ? b : a, me = a.self ? a : b, own = a.self || b.self;
      on.push({ p: me.id, q: x.id, key: '', kind: 'link', d: f.d, e: f.e, t: own ? nameOf(x) : `${nameOf(a)} и ${nameOf(b)}`, s: cap([l.kind === 'place' ? l.word || 'место' : K.role(l, x), l.note].filter(Boolean).join(', ')), who: '' });
    }
    return { on: on.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0), none };
  }
  /** Относится ли событие к странице id: его собственное, глава, связь, день с упоминанием или прикреплённая заметка. */
  function about(x, id, pages, links) {
    const p = pages.find(y => y.id === x.p), of = pages.find(y => y.id === id); if (!p || !of) return false; if (p.id === id || p.own === id || x.q === id) return true;
    const names = [of.title, ...(of.names || [])].map(T.norm);
    if (x.kind === 'day') return T.links(p.body).some(n => names.includes(T.norm(n)) && T.named(pages, n)?.id === id); return links.some(l => l.kind === 'about' && l.a === p.id && l.b === id);
  }
  return { one, find, inOrder, set, reset, events, about };
})();
