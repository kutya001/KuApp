'use strict';
/* Правила правки Markdown без экрана: списки, выделение, таблицы, оглавление. Пользуются редактор (editor.js) и показ страницы (view.js), проверяются в Node.
 * Правка — одна замена куска текста: { from, to, insert, a, b }, где a и b — выделение после неё. null — правило не подошло, пусть решает редактор. */
globalThis.DiaryEdit = (() => {
  const LI = /^(\s*)([-*]|\d+\.)(\s+)(\[[ xXхХ]\]\s+)?/, BLOCK = /^(\s*)(?:#{1,6}\s+|>\s?|(?:[-*]|\d+\.)\s+(?:\[[ xXхХ]\]\s+)?)?/, STEP = '  ', DEEP = 5;
  const depth = s => Math.min(DEEP, Math.floor(s.replace(/\t/g, STEP).length / 2));
  const lineAt = (doc, pos) => { const from = doc.lastIndexOf('\n', pos - 1) + 1, i = doc.indexOf('\n', pos), to = i < 0 ? doc.length : i; return { from, to, text: doc.slice(from, to) }; };

  /* ── Таблицы ── */
  /** Строка таблицы → ячейки. Черта внутри [[Мама|мамой]], `кода` и после «\» ячейку не делит. */
  function cells(line) {
    const out = ['']; let s = line.trim(); if (s[0] === '|') s = s.slice(1); if (/(^|[^\\])\|$/.test(s)) s = s.slice(0, -1);
    for (const m of s.matchAll(/\[\[[^\]\n]*\]\]|`[^`]*`|\\\||[^]/g)) if (m[0] === '|') out.push(''); else out[out.length - 1] += m[0] === '\\|' ? '|' : m[0];
    return out.map(x => x.trim());
  }
  const rule = l => /\|/.test(l || '') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l);
  /** Начинается ли с этой строки таблица: { rows, align, n } — n строк текста вместе с чертой. */
  function table(lines, i) {
    if (!/\|/.test(lines[i] || '') || !rule(lines[i + 1])) return null; const head = cells(lines[i]), r = cells(lines[i + 1]); if (head.length !== r.length) return null;
    let n = 2; const rows = [head]; while (lines[i + n]?.trim() && /\|/.test(lines[i + n])) { const c = cells(lines[i + n++]); rows.push(head.map((x, k) => c[k] || '')); }
    return { rows, n, align: r.map(x => /^:.*:$/.test(x) ? 'center' : /:$/.test(x) ? 'right' : '') };
  }

  /* ── Клавиши ── */
  /** Enter: продолжить список, цитату или таблицу; на пустом пункте — закончить. Следующие номера сдвигаются. */
  function enter(doc, pos) {
    const l = lineAt(doc, pos), m = LI.exec(l.text), col = pos - l.from;
    if (m && col >= m[0].length) {
      if (!l.text.slice(m[0].length).trim()) { const t = m[1].length > 1 ? l.text.slice(0, m[0].length).replace(/^(\t| {1,2})/, '') : ''; return { from: l.from, to: l.to, insert: t, a: l.from + t.length, b: l.from + t.length }; }
      const num = parseInt(m[2], 10), mark = m[1] + (num >= 0 ? num + 1 + '.' : m[2]) + m[3] + (m[4] ? '[ ] ' : ''); let to = pos, tail = '';
      if (num >= 0) { to = l.to; tail = doc.slice(pos, l.to).replace(/^\s+/, ''); for (let k = num + 2, at = l.to; at < doc.length; k++) { const x = lineAt(doc, at + 1), n = LI.exec(x.text); if (!n || n[1] !== m[1] || !/\d/.test(n[2])) break; tail += '\n' + n[1] + k + '.' + x.text.slice(n[1].length + n[2].length); at = to = x.to; } }
      const a = pos + 1 + mark.length; return { from: pos, to, insert: '\n' + mark + tail, a, b: a };
    }
    if (/^>\s?/.test(l.text) && col > 0) { if (!l.text.replace(/^>\s?/, '').trim()) return { from: l.from, to: l.to, insert: '', a: l.from, b: l.from }; return { from: pos, to: pos, insert: '\n> ', a: pos + 3, b: pos + 3 }; }
    if (pos === l.to && /^\s*\|.*\|\s*$/.test(l.text) && !rule(l.text)) {
      const above = doc.slice(0, l.from).split('\n').reverse().slice(1), k = above.findIndex(x => !/\|/.test(x)), inside = above.slice(0, k < 0 ? above.length : k).some(rule); if (!inside) return null; const c = cells(l.text);
      if (!c.some(Boolean)) return { from: l.from, to: l.to, insert: '', a: l.from, b: l.from };
      return { from: pos, to: pos, insert: '\n|' + '  |'.repeat(c.length), a: pos + 3, b: pos + 3 };
    }
    return null;
  }
  /** Backspace сразу после значка строки убирает его целиком, у вложенного пункта — один сдвиг. */
  function back(doc, pos) {
    const l = lineAt(doc, pos), m = /^(\s*)(?:(?:[-*]|\d+\.)\s+(?:\[[ xXхХ]\]\s+)?|#{1,6}\s+|>\s)/.exec(l.text); if (!m || pos - l.from !== m[0].length) return null;
    const t = m[1].length > 1 ? m[0].replace(/^(\t| {1,2})/, '') : ''; return { from: l.from, to: pos, insert: t, a: l.from + t.length, b: l.from + t.length };
  }

  /* ── Кнопки ── */
  const RUN = (s, i, d, c) => { let n = 0; while (s[i + (d < 0 ? -1 - n : n)] === c) n++; return n; };
  /** Знаки вокруг выделения: «**», «*», «~~», «`». Уже стоят — снимаются. Каждая строка отдельно: через перенос оформление не работает. */
  function wrap(doc, from, to, mark) {
    const c = mark[0], n = mark.length, has = k => c === '*' ? n === 2 ? k >= 2 : k % 2 === 1 : k >= n;
    if (from === to) { const l = lineAt(doc, from), w = /[\p{L}\p{N}_-]/u; while (from > l.from && w.test(doc[from - 1])) from--; while (to < l.to && w.test(doc[to])) to++; if (from === to) return has(RUN(doc, from, -1, c)) && has(RUN(doc, to, 1, c)) ? { from: from - n, to: to + n, insert: '', a: from - n, b: from - n } : { from, to, insert: mark + mark, a: from + n, b: from + n }; }
    const list = []; for (let at = from; at <= to;) { const l = lineAt(doc, at); let a = Math.max(from, l.from + BLOCK.exec(l.text)[0].length), b = Math.min(to, l.to); while (a < b && /\s/.test(doc[a])) a++; while (b > a && /\s/.test(doc[b - 1])) b--; if (a < b) list.push([a, b]); at = l.to + 1; }
    if (!list.length) return null;
    const inner = ([a, b]) => b - a > 2 * n && has(RUN(doc, a, 1, c)) && has(RUN(doc, b, -1, c)), outer = ([a, b]) => has(RUN(doc, a, -1, c)) && has(RUN(doc, b, 1, c)), on = list.every(r => inner(r) || outer(r));
    const F = list[0][0] - (on && !inner(list[0]) ? n : 0), L = list.at(-1), T = L[1] + (on && !inner(L) ? n : 0); let s = '', at = F;
    for (const r of list) { let [a, b] = r; const i = inner(r); if (on && !i) { s += doc.slice(at, a - n) + doc.slice(a, b); at = b + n; } else if (on) { s += doc.slice(at, a) + doc.slice(a + n, b - n); at = b; } else { const x = i || outer(r); s += doc.slice(at, a) + (x ? doc.slice(a, b) : mark + doc.slice(a, b) + mark); at = b; } }
    s += doc.slice(at, T); const one = list.length === 1 && !on; return { from: F, to: T, insert: s, a: F + (one ? n : 0), b: F + s.length - (one ? n : 0) };
  }
  /** Вид строк: h — заголовок по кругу, ul, ol, todo, quote; in, out — сдвиг пунктов. */
  function lines(doc, a0, b0, kind) {
    const lo = Math.min(a0, b0), hi = Math.max(a0, b0), from = lineAt(doc, lo).from; let to = lineAt(doc, hi).to; if (hi > lo && doc[hi - 1] === '\n') to = Math.max(from, hi - 1);
    const src = doc.slice(from, to).split('\n'), full = src.filter(x => x.trim()), test = { ul: x => /^\s*[-*]\s+(?!\[[ xXхХ]\]\s)/.test(x), ol: x => /^\s*\d+\.\s/.test(x), todo: x => /^\s*[-*]\s+\[[ xXхХ]\]\s/.test(x), quote: x => /^>/.test(x) }[kind], on = !!test && full.length > 0 && full.every(test);
    const lv = /^(#{1,6})\s/.exec(src[0])?.[1].length || 0, head = { 0: '## ', 2: '### ', 3: '' }[lv] ?? '## '; let n = 0, moved = false; const map = [];
    const out = src.map(x => {
      const m = BLOCK.exec(x), k = m[0].length; let t;
      if (kind === 'in' || kind === 'out') { t = !LI.test(x) ? m[0] : kind === 'in' ? depth(m[1]) < DEEP ? STEP + m[0] : m[0] : m[0].replace(/^(\t| {1,2})/, ''); if (t !== m[0]) moved = true; }
      else if (!x.trim() && src.length > 1) t = x.slice(0, k);
      else if (kind === 'h') t = head; else { const pad = /^\s*(?:[-*]|\d+\.)\s/.test(x) && kind !== 'quote' ? m[1] : ''; t = on ? '' : pad + { ul: '- ', ol: ++n + '. ', todo: '- [ ] ', quote: '> ' }[kind]; }
      map.push([k, t.length]); return t + x.slice(k);
    });
    if (/^(in|out)$/.test(kind) && !moved) return null;
    const put = p => { let o = from, w = from; for (let i = 0; i < src.length; i++) { const e = o + src[i].length; if (p <= e || i === src.length - 1) { const c = Math.min(p, e) - o, [k, t] = map[i]; return w + (c < k ? Math.min(c, t) : c - k + t); } o = e + 1; w += out[i].length + 1; } return w; };
    return { from, to, insert: out.join('\n'), a: a0 === b0 && src.length === 1 && a0 - from < map[0][0] ? from + map[0][1] : put(a0), b: a0 === b0 && src.length === 1 && a0 - from < map[0][0] ? from + map[0][1] : put(b0) };
  }
  /** Вставить отдельным куском (черту, таблицу): вокруг — пустые строки. sel — что выделить внутри. */
  function block(doc, pos, text, sel) {
    const l = lineAt(doc, pos), empty = !l.text.trim(), from = empty ? l.from : l.to, before = doc.slice(0, from).replace(/ +$/, ''), pre = empty ? !before || /\n\n$/.test(before) ? '' : '\n' : '\n\n', after = doc.slice(l.to), post = /^\n\s*\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n';
    const s = pre + text, i = sel ? pre.length + text.indexOf(sel) : -1; return { from, to: l.to, insert: s + post, a: from + (sel ? i : s.length + post.length), b: from + (sel ? i + sel.length : s.length + post.length) };
  }
  const HR = '---', TABLE = '| Столбец 1 | Столбец 2 |\n| --- | --- |\n|  |  |';
  /** Галочка дела в строке: другое состояние. */
  const flip = l => l.replace(/^(\s*[-*]\s+\[)([ xXхХ])(\]\s)/, (m, a, c, b) => a + (c === ' ' ? 'x' : ' ') + b);

  /* ── Разбор строки для смешанного режима ── */
  /** Оформленные куски строки: { a, b, k, hide } — hide: значки, которые прячутся, когда курсор не в строке. */
  function spans(s) {
    const out = []; let t = s; const fill = (a, b) => { t = t.slice(0, a) + '\u0001'.repeat(b - a) + t.slice(b); }, each = (re, f) => { for (const m of [...t.matchAll(re)]) f(m, m.index, m.index + m[0].length); };
    each(/`([^`]+)`/g, (m, a, b) => { out.push({ a, b, k: 'code', hide: [[a, a + 1], [b - 1, b]] }); fill(a, b); });
    each(/\[\[([^\]|\n]{1,120})(?:\|([^\]\n]{0,120}))?\]\]/g, (m, a, b) => { out.push({ a, b, k: 'page', to: m[1].trim(), hide: [[a, m[2] ? a + 3 + m[1].length : a + 2], [m[2] ? b - 2 : a + 2 + m[1].length, b]] }); fill(a, b); });
    each(/\[([^\]\u0001]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, a, b) => { const z = a + 1 + m[1].length; out.push({ a, b, k: 'url', to: m[2], hide: [[a, a + 1], [z, b]] }); fill(z, b); fill(a, a + 1); });
    const pair = (re, kinds, n) => each(re, (m, a, b) => { kinds.forEach((k, i) => out.push({ a, b, k, hide: i ? [] : [[a, a + n], [b - n, b]] })); fill(a, a + n); fill(b - n, b); });
    pair(/\*\*\*(?=\S)([^*]+?)\*\*\*/g, ['strong', 'em'], 3); pair(/\*\*(.+?)\*\*/g, ['strong'], 2); pair(/(?<!\*)\*[^*\s][^*]*\*/g, ['em'], 1); pair(/~~(.+?)~~/g, ['del'], 2);
    return out.sort((x, y) => x.a - y.a || y.b - x.b);
  }
  /** Заголовки: { n — номер строки, l — уровень, t — текст }. */
  const outline = doc => doc.split('\n').flatMap((x, n) => { const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(x); return m ? [{ n, l: m[1].length, t: globalThis.DiaryText.plain(m[2]) }] : []; });
  const count = doc => ({ words: (globalThis.DiaryText.plain(doc).match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu) || []).length, signs: [...doc.replace(/\s+/g, ' ').trim()].length });
  return { LI, HR, TABLE, depth, cells, table, enter, back, wrap, lines, block, flip, spans, outline, count };
})();
