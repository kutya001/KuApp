'use strict';
/* Текст страницы: разбор Markdown, дополнение по заголовкам, ссылки [[Мама]] и поиск.
 * Общий код приложения и сервера для Claude (supabase/functions/finance/diary.js), поэтому без DOM. */
globalThis.DiaryText = (() => {
  const DAY = ['События', 'Мысли', 'Планы'], ITEM = /^\s*([-*]|\d+\.)\s+/;
  const norm = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  /** Текст → части по заголовкам «## …». У первой части заголовка может не быть. */
  function parts(md) {
    const out = [{ h: '', lines: [] }];
    for (const line of String(md ?? '').replace(/\r\n?/g, '\n').split('\n')) { const m = /^##\s+(.+?)\s*#*\s*$/.exec(line); if (m) out.push({ h: m[1], lines: [] }); else out.at(-1).lines.push(line); }
    return out.map(p => ({ h: p.h, text: p.lines.join('\n').replace(/^\s*\n/, '').trimEnd() }));
  }
  const build = list => list.filter(p => p.h || p.text).map(p => p.h ? '## ' + p.h + (p.text ? '\n' + p.text : '') : p.text).join('\n\n');
  /** Дописать text в конец part. Строка списка, которая там уже есть слово в слово, второй раз не попадает. */
  function append(old, text) {
    const seen = new Set(old.split('\n').filter(l => ITEM.test(l)).map(l => l.trim())), add = text.split('\n').filter(l => !(ITEM.test(l) && seen.has(l.trim()))).join('\n').trimEnd();
    if (!add.trim()) return old; if (!old) return add;
    return old + (ITEM.test(old.split('\n').at(-1)) && ITEM.test(add) ? '\n' : '\n\n') + add;
  }
  /** Дополнить страницу, ничего не переписывая: каждая часть add уходит под свой заголовок, новых заголовков не было — добавятся. */
  function merge(body, add, day) {
    const list = parts(body);
    for (const p of parts(add)) {
      if (!p.h && !p.text) continue; const h = p.h || (day ? DAY[0] : ''), to = list.find(x => norm(x.h) === norm(h));
      if (to) to.text = append(to.text, p.text); else list.push({ h, text: p.text });
    }
    if (day) { const at = x => { const i = DAY.findIndex(d => norm(d) === norm(x.h)); return x.h ? i < 0 ? DAY.length : i : -1; }; list.sort((a, b) => at(a) - at(b)); }
    return build(list);
  }
  const LINK = /\[\[([^\]|\n]{1,120})(?:\|([^\]\n]{0,120}))?\]\]/g;
  const links = md => [...new Set([...String(md ?? '').matchAll(LINK)].map(m => m[1].trim()))];
  const plain = md => String(md ?? '').replace(/^#{1,6}\s.*$/gm, '').replace(LINK, (m, a, b) => b || a).replace(/^\s*(?:[-*]|\d+\.)\s+(?:\[[ xх]\]\s+)?/gim, '').replace(/^>\s?/gm, '').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*|__|`|^-{3,}$/gm, '').replace(/\s+/g, ' ').trim();
  /** Начало текста одной строкой, для списков. */
  const lead = md => String(md ?? '').slice(0, 4000).split('\n').map(l => /^\s*\|/.test(l) ? /^[\s|:-]+$/.test(l) ? '' : l.replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*(?![^[]*\]\])/g, ', ') : l).map(l => plain(l).replace(/~~/g, '')).filter(Boolean).map(l => /[.!?…:;,]$/.test(l) ? l : l + '.').join(' ').slice(0, 220);
  /** Страница по названию или другому имени. Дни по названию не ищем. Главы — после обычных страниц, свои раньше чужих; записи по работе — последними. */
  const named = (pages, name) => { const n = norm(name), me = pages.find(p => p.self)?.id, rank = p => p.section === 'work' ? p.own ? 4 : 3 : !p.own ? 0 : p.own === me ? 1 : 2, l = pages.filter(p => p.section !== 'day' && (norm(p.title) === n || (p.names || []).some(x => norm(x) === n))).sort((a, b) => rank(a) - rank(b)); return l.find(p => norm(p.title) === n) || l.find(p => (p.names || []).some(x => norm(x) === n)) || null; };
  /** Основы слов: «маму» и «мама» — одно и то же. */
  const stems = q => norm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => /^\d+$/.test(w) || w.length < 4 ? w : w.slice(0, w.length > 5 ? -2 : -1));
  const found = (p, q) => { const s = stems(q), hay = norm([p.title, p.note, (p.names || []).join(' '), p.body, (p.words || []).map(w => w.text).join(' ')].join(' ')); return s.length > 0 && s.every(w => hay.includes(w)); };
  return { DAY, LINK, norm, parts, build, merge, links, plain, lead, named, stems, found };
})();
