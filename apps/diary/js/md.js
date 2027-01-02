'use strict';
/* Markdown дневника: разбор текста на куски и показ. Один разбор на всех: страница, просмотр и смешанный режим редактора, оглавление, теги, сведения.
 * Безопасность: HTML из текста не выполняется — всё чужое проходит через esc(); ссылки только http(s), чужие картинки показываем ссылкой и сами не грузим.
 * Строки нумеруются по исходному тексту: по ним работают галочки (data-line) и место в редакторе (data-l). Разбор идёт за один проход, без возвратов: длинный текст не тормозит.
 * Решения: одиночный перенос остаётся переносом; отступ в четыре пробела — ещё не код; «---» сразу под одной строкой — заголовок, под несколькими — черта. */
globalThis.DiaryMd = (() => {
  const DEEP = 8, MORE = 2;                                   // сколько вложенных блоков разбираем; отступ, с которого строка принадлежит пункту списка

  /* ── Внутри строки ── */
  const HOT = /[\\`![<#%^*_~=]|[hH](?=ttps?:\/\/)/g, WORD = /[\p{L}\p{N}_]/u, PUNCT = /[!-/:-@[-`{-~]/;
  const PAGE = /\[\[([^\]|\n]{1,120})(?:\|([^\]\n]{0,120}))?\]\]/y, LINK = /\[((?:[^\[\]\\]|\\.|\[[^\[\]]*\])*)\]\(\s*<?((?:[^\s<>()]|\([^\s<>()]*\))*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/y;
  const FOOT = /\[\^([^\]\s\[]{1,40})\]/y, FOOT2 = /\^\[([^\[\]]+)\]/y, AUTO = /<(https?:\/\/[^\s<>]+)>/iy, BR = /<br\s*\/?>/iy, BARE = /https?:\/\/[^\s<>"«»`]+/iy, TAG = /#([\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/uy, HTTP = /^https?:\/\/[^\s]/i;
  const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
  /** Конец голой ссылки: точка, запятая и лишняя скобка в неё не входят. */
  function tail(u) {
    let n = u.length, more = 0; for (const c of u) more += c === ')' ? 1 : c === '(' ? -1 : 0;
    for (; n; n--) { const c = u[n - 1]; if (c === ')' && more > 0) more--; else if (!/[.,;:!?'*_~=\]|…]/.test(c)) break; } return u.slice(0, n);
  }
  /** Оформленные куски строки: { a, b, k, hide } — hide: значки, которые прячутся. k: strong, em, del, hl, code, page, url, dead, tag, fn, rem, br, esc. */
  function spans(s) {
    const out = [], runs = []; let ticks = null, rem = true, m;
    const close = (i, n) => {                                  // где кончается код: такие же апострофы в том же числе
      if (!ticks) { ticks = new Map(); for (const x of s.matchAll(/`+/g)) { const l = ticks.get(x[0].length); if (l) l.p.push(x.index); else ticks.set(x[0].length, { i: 0, p: [x.index] }); } }
      const l = ticks.get(n); if (!l) return -1; while (l.p[l.i] < i) l.i++; return l.p[l.i] ?? -1;
    };
    for (let i = 0; HOT.lastIndex = i, m = HOT.exec(s);) {
      i = m.index; const c = m[0], put = x => { out.push({ a: i, ...x }); i = x.b; }; let x;
      if (c === '\\') { if (PUNCT.test(s[i + 1] || '')) put({ b: i + 2, k: 'esc', hide: [[i, i + 1]] }); else i++; }
      else if (c === '`') { let n = 1; while (s[i + n] === '`') n++; const j = close(i + n, n); if (j < 0) i += n; else put({ b: j + n, k: 'code', n, hide: [[i, i + n], [j, j + n]] }); }
      else if (c === '[' || c === '!') {
        const q = c === '!' ? 1 : 0; if (q && s[i + 1] !== '[') { i++; continue; }
        if (x = at(PAGE, s, i + q)) { const b = i + q + x[0].length, z = i + q + 2 + x[1].length; put({ b, k: 'page', to: x[1].trim(), say: x[2] || '', hide: [[i, x[2] ? z + 1 : i + q + 2], [x[2] ? b - 2 : z, b]] }); }
        else if (!q && (x = at(FOOT, s, i))) put({ b: i + x[0].length, k: 'fn', id: x[1], hide: [] });
        else if ((x = at(LINK, s, i + q)) && (HTTP.test(x[2]) || /^[^:]+$/.test(x[2]))) { const b = i + q + x[0].length; put({ b, k: HTTP.test(x[2]) ? 'url' : 'dead', to: x[2], say: x[1], pic: !!q, hide: [[i, i + q + 1], [i + q + 1 + x[1].length, b]] }); }
        else i++;
      }
      else if (c === '<') { if (x = at(AUTO, s, i)) put({ b: i + x[0].length, k: 'url', to: x[1], hide: [[i, i + 1], [i + x[0].length - 1, i + x[0].length]] }); else if (x = at(BR, s, i)) put({ b: i + x[0].length, k: 'br', hide: [] }); else i++; }
      else if (c === '#') { x = /[\p{L}\p{N}_#&/]/u.test(s[i - 1] || ' ') ? null : at(TAG, s, i); if (x && /[\p{L}_]/u.test(x[1])) put({ b: i + x[0].length, k: 'tag', to: x[1], hide: [] }); else do i++; while (s[i] === '#'); }
      else if (c === '%') { const j = rem && s[i + 1] === '%' ? s.indexOf('%%', i + 2) : -1; if (j > 0) put({ b: j + 2, k: 'rem', hide: [] }); else { if (s[i + 1] === '%') rem = false; i++; } }
      else if (c === '^') { if (x = at(FOOT2, s, i)) put({ b: i + x[0].length, k: 'fn', say: x[1], hide: [] }); else i++; }
      else if (c === 'h' || c === 'H') { const u = WORD.test(s[i - 1] || ' ') ? '' : tail(at(BARE, s, i)?.[0] || ''); if (HTTP.test(u)) put({ b: i + u.length, k: 'url', to: u, hide: [] }); else i++; }
      else { let n = 1; while (s[i + n] === c) n++; const p = s[i - 1] || ' ', z = s[i + n] || ' ', o = !/\s/.test(z), e = !/\s/.test(p); if (c === '~' ? n > 1 : c !== '=' || n === 2) runs.push({ i, n, c, open: o && (c !== '_' || !WORD.test(p)), shut: e && (c !== '_' || !WORD.test(z)) }); i += n; }
    }
    /* Пары знаков: закрывающий ищет ближайший такой же открытый, всё незакрытое между ними остаётся буквами. */
    const open = [], has = { '*': 0, _: 0, '~': 0, '=': 0 }, pop = () => { has[open.pop().c]--; };
    for (const r of runs) {
      let { i, n } = r; const two = r.c === '~' || r.c === '=';
      if (r.shut) while (n > 0 && has[r.c]) {
        while (open.at(-1).c !== r.c) pop(); const t = open.at(-1), use = t.n > 1 && n > 1 ? 2 : 1; if (two && use < 2) break; const a = t.i + t.n - use;
        out.push({ a, b: i + use, k: two ? r.c === '~' ? 'del' : 'hl' : use > 1 ? 'strong' : 'em', hide: [[a, a + use], [i, i + use]] }); t.n -= use; i += use; n -= use; if (!t.n) pop();
      }
      if (r.open && n > 0) { open.push({ i, n, c: r.c }); has[r.c]++; }
    }
    return out.sort((x, y) => x.a - y.a || y.b - x.b);
  }
  const EL = { strong: 'strong', em: 'em', del: 'del', hl: 'mark' };
  let cx = null;                                              // сноски страницы, которую сейчас рисуем
  const away = (to, h, cls = '') => `<a ${cls}href="${esc(to)}" target="_blank" rel="noopener noreferrer">${h}</a>`, tagBtn = t => `<button type="button" class="htag" data-act="tagGo" data-tag="${esc(t)}">#${esc(t)}</button>`;
  function atom(s, x) {
    if (x.k === 'esc') return esc(s[x.a + 1]); if (x.k === 'rem') return ''; if (x.k === 'br') return '<br>'; if (x.k === 'tag') return tagBtn(x.to);
    if (x.k === 'code') { const t = s.slice(x.a + x.n, x.b - x.n); return `<code>${esc(/^ .*[^ ].* $/.test(t) ? t.slice(1, -1) : t)}</code>`; }
    if (x.k === 'page') { const p = Store.named(x.to) || Store.named(x.to.split('#')[0]), t = esc(x.say || x.to); return p ? `<a role="link" tabindex="0" data-go="${p.id}">${t}</a>` : t; }
    if (x.k === 'fn') { const n = cx && foot(x); return n ? `<sup class="fn"><button type="button" data-act="foot" data-n="${n}" aria-label="Сноска ${n}">${n}</button></sup>` : esc(s.slice(x.a, x.b)); }
    const t = x.say === undefined ? esc(x.to) : inline(x.say, true) || esc(x.pic ? 'Картинка' : x.to); if (x.k === 'dead') return t;
    return x.pic ? away(x.to, ic('pic') + t, 'class="pic" ') : away(x.to, t);
  }
  /** Строка → HTML. flat — текст внутри ссылки: вложенных ссылок там нет. */
  function inline(s, flat) {
    const cut = []; for (const x of spans(s)) if (EL[x.k]) { const [o, e] = x.hide; cut.push([o[0], o[1], `<${EL[x.k]}>`], [e[0], e[1], `</${EL[x.k]}>`]); } else cut.push([x.a, x.b, flat && /^(?:url|page|tag|fn|dead)$/.test(x.k) ? (x.pic ? ic('pic') : '') + esc(x.say || x.to || '') : atom(s, x)]);
    let h = '', i = 0; for (const [a, b, t] of cut.sort((x, y) => x[0] - y[0])) { h += esc(s.slice(i, a)) + t; i = b; } return h + esc(s.slice(i));
  }
  /** Строка без значков: для начала текста в списках. */
  const bare = s => { let t = '', i = 0; const cut = spans(s).flatMap(x => x.k === 'rem' || x.k === 'fn' ? [[x.a, x.b]] : x.k === 'page' ? [] : x.hide).sort((a, b) => a[0] - b[0]); for (const [a, b] of cut) { t += s.slice(i, a); i = b; } return t + s.slice(i); };

  /* ── Куски текста ── */
  const LI = /^([-*+]|\d{1,9}[.)])(\s+)(.*)$/, CALL = /^\s*\[!([\p{L}\p{N}_-]{1,40})(?:\|[^\]]*)?\]([-+]?)\s*(.*)$/u, KEY = /^([\p{L}_][\p{L}\p{N}_ .-]*):(?:\s+(.*))?$/u;
  const wide = s => { let n = 0; for (const c of s) { if (c === '\t') n += 4; else if (/\s/.test(c)) n++; else break; } return n; }, peel = (s, w) => { let i = 0; for (let n = 0; n < w && /\s/.test(s[i] || ''); i++) n += s[i] === '\t' ? 4 : 1; return i; };
  const fence = t => { const m = /^(`{3,}|~{3,})(.*)$/.exec(t); return m && !(m[1][0] === '`' && m[2].includes('`')) ? { c: m[1][0], n: m[1].length, lang: m[2].trim() } : null; }, ends = (t, f) => { t = t.trim(); return t.length >= f.n && t[0] === f.c && !t.split(f.c).join(''); };
  const rule = t => /^(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(t), unquote = s => { s = s.trim(); return /^(["']).*\1$/.test(s) && s.length > 1 ? s.slice(1, -1) : s; };
  let memo = null;
  /** Текст → { B — куски, Z — что за строка (для смешанного режима), heads, tables, notes, yaml }. */
  function parse(text) {
    text = String(text ?? ''); if (memo?.text === text) return memo; const src = text.split('\n').map(l => l.at(-1) === '\r' ? l.slice(0, -1) : l), R = { text, Z: [], heads: [], tables: [], notes: new Map(), yaml: null }, Z = (n, o) => Object.assign(R.Z[n] ||= {}, o);
    /** Свойства в начале файла: только если между «---» и правда «ключ: значение», иначе это обычные черты. */
    function yaml() {
      if (src[0]?.trimEnd() !== '---') return 0; let e = 1; while (e < src.length && e < 400 && !/^(?:---|\.\.\.)\s*$/.test(src[e])) e++; if (e >= src.length || e === 400 || !KEY.test(src[1].trimEnd())) return 0; const rows = [];
      for (let i = 1; i < e; i++) {
        const s = src[i].trimEnd(), m = KEY.exec(s); if (!s.trim() || s[0] === '#') continue; if (!m) { if (!/^\s|^-\s/.test(s)) return 0; const v = s.trim().replace(/^-\s*/, ''), r = rows.at(-1); if (v) r.v.push(unquote(v)); r.b = i; continue; }
        const v = (m[2] || '').trim(), list = /^\[.*\]$/.test(v); rows.push({ key: m[1].trim(), v: list ? v.slice(1, -1).split(',').map(unquote).filter(Boolean) : v && !/^[|>][-+]?$/.test(v) ? [unquote(v)] : [], a: i, b: i });
      }
      for (let i = 0; i <= e; i++) Z(i, { k: 'yaml', of: [0, e] }); R.yaml = { k: 'yaml', n: 0, e, rows }; return e + 1;
    }
    /** L — строки, N — их номера в тексте, O — сколько знаков слева уже снято, d — вложенность. */
    function walk(L, N, O, d) {
      const B = []; let para = null, near = false, rem = true;
      const sub = (a, b, w) => { const l = [], n = [], o = []; for (let i = a; i < b; i++) { const k = peel(L[i], w); l.push(L[i].slice(k)); n.push(N[i]); o.push(O[i] + k); } return walk(l, n, o, d + 1); };
      /** До какой строки тянется пункт: строки с отступом, пустые между ними и весь блок кода. */
      const inner = (i, w) => { let j = i, last = i; while (j < L.length) { const t = L[j].trim(); if (!t) { j++; continue; } if (wide(L[j]) < w || LI.test(t)) break; const f = fence(t); last = ++j; if (f) { while (j < L.length && (!L[j].trim() || wide(L[j]) >= w)) if (ends(L[j++], f)) break; last = j; } } return last; };
      for (let i = 0; i < L.length;) {
        const s = L[i], n = N[i], t = s.trim(), c = t[0]; let m; if (!t) { para = null; near = false; i++; continue; }
        const add = (b, next) => { B.push(b); para = null; near = b.k === 'li'; i = next; };
        if ((c === '`' || c === '~') && (m = fence(t))) {
          const w = peel(s, 99), l = []; let j = i + 1, e = false; for (; j < L.length && !e; j++) if (ends(L[j], m)) e = true; else l.push(L[j].slice(Math.min(w, peel(L[j], w))));
          const of = [n, N[j - 1]]; for (let k = i; k < j; k++) Z(N[k], { k: k === i || e && k === j - 1 ? 'fence' : 'code', of, in: O[k] }); Z(n, { lang: m.lang, n: m.n, w }); add({ k: 'code', n, lang: m.lang, l, N: N.slice(i + 1, i + 1 + l.length) }, j); continue;
        }
        if (c === '%' && rem && t.startsWith('%%') && !t.includes('%%', 2)) { let j = i + 1; while (j < L.length && !L[j].includes('%%')) j++; if (j < L.length) { for (let k = i; k <= j; k++) Z(N[k], { k: 'rem' }); para = null; near = false; i = j + 1; continue; } rem = false; }
        if (c === '#' && (m = /^(#{1,6})\s+(.*)$/.exec(t))) { const h = m[2].replace(/(?:^|\s)#+$/, '').trim(), b = { k: 'h', n, l: m[1].length, t: h }; if (!d) R.heads.push(b); add(b, i + 1); continue; }
        if (para && (c === '=' && /^={2,}$/.test(t) || c === '-' && /^-{3,}$/.test(t) && para.L.length === 1)) { const b = { k: 'h', n: para.n, l: c === '=' ? 1 : 2, t: para.L.join(' ') }; B.pop(); if (!d) R.heads.push(b); for (let k = para.i; k < i; k++) Z(N[k], { set: b.l }); Z(n, { k: 'under' }); add(b, i + 1); continue; }
        if (/[-*_]/.test(c) && rule(t)) { add({ k: 'hr', n }, i + 1); continue; }
        if (c === '>' && d < DEEP) {
          let j = i; const l = [], nn = [], o = []; for (; j < L.length && L[j].trimStart()[0] === '>'; j++) { let k = L[j].indexOf('>') + 1; if (/\s/.test(L[j][k] || '')) k++; l.push(L[j].slice(k)); nn.push(N[j]); o.push(O[j] + k); }
          m = CALL.exec(l[0]); const type = m && kindOf(m[1]); for (let k = 0; k < l.length; k++) { const z = Z(nn[k], { at: o[k] }); z.q = (z.q || 0) + 1; z.call = type || ''; }
          if (m) { Z(n, { head: l[0].length - m[3].length, title: m[3] }); add({ k: 'call', n, type, name: m[1], fold: m[2], t: m[3].trim(), B: walk(l.slice(1), nn.slice(1), o.slice(1), d + 1) }, j); } else add({ k: 'q', n, B: walk(l, nn, o, d + 1) }, j); continue;
        }
        if (m = LI.exec(t)) {
          const lead = s.slice(0, peel(s, 1e9)), num = /\d/.test(m[1]), x = num ? null : /^\[([ xXхХ])\]\s+(.*)$/.exec(m[3] + ' '), e = d < DEEP ? inner(i + 1, wide(s) + MORE) : i + 1, name = (x ? x[2] : m[3]).trim();
          add({ k: 'li', n, gap: !near, num: num ? parseInt(m[1], 10) : null, lead, mark: m[1], on: x ? x[1] !== ' ' : null, t: name, top: O[i] === 0, B: e > i + 1 ? sub(i + 1, e, wide(s) + MORE) : [] }, e); continue;
        }
        if (c === '[' && d < DEEP && (m = /^\[\^([^\]\s\[]{1,40})\]:\s*(.*)$/.exec(t))) { const e = inner(i + 1, MORE), l = [m[2]], nn = [n], o = [O[i] + s.length - m[2].length]; for (let k = i + 1; k < e; k++) { const w = peel(L[k], 4); l.push(L[k].slice(w)); nn.push(N[k]); o.push(O[k] + w); } const b = walk(l, nn, o, d + 1); if (!R.notes.has(m[1])) R.notes.set(m[1], b); para = null; near = false; i = e; continue; }
        if (s.includes('|') && (m = globalThis.DiaryEdit.table(L, i))) { if (!d) R.tables.push({ n, t: m }); add({ k: 'table', n, t: m }, i + m.n); continue; }
        if (!para) { B.push(para = { k: 'p', n, L: [], i }); near = false; } para.L.push(t.at(-1) === '\\' && t.at(-2) !== '\\' ? t.slice(0, -1) : t); i++;
      }
      return B;
    }
    const k = yaml(), rest = src.slice(k); R.B = walk(rest, rest.map((x, i) => i + k), rest.map(() => 0), 0); return memo = R;
  }

  /* ── Выносные блоки ── */
  const CALLS = { note: ['Заметка', 'edit', 'note заметка'], sum: ['Кратко', 'list', 'abstract summary tldr кратко итог'], info: ['Сведения', 'info', 'info инфо сведения'], todo: ['Сделать', 'tick', 'todo сделать'], tip: ['Совет', 'bulb', 'tip hint совет'], key: ['Важно', 'star', 'important важно'], done: ['Готово', 'check', 'success check done готово'], ask: ['Вопрос', 'ask', 'question help faq вопрос'], warn: ['Внимание', 'warn', 'warning caution attention внимание'], fail: ['Не вышло', 'close', 'failure fail missing'], bad: ['Опасно', 'bolt', 'danger error опасно ошибка'], bug: ['Ошибка в программе', 'bug', 'bug баг'], case: ['Пример', 'ul', 'example пример'], cite: ['Цитата', 'quote', 'quote cite цитата'] };
  const BY = new Map(Object.entries(CALLS).flatMap(([k, v]) => v[2].split(' ').map(w => [w, k]))), kindOf = w => BY.get(w.toLowerCase()) || 'note', callName = (type, name) => BY.has(name.toLowerCase()) ? CALLS[type][0] : name[0].toUpperCase() + name.slice(1);

  /* ── Код: слова языка, строки, числа и примечания — без разбора языка, построчно ── */
  const LANG = { c: ['//', 'const let var function return if else for while do switch case break continue new class extends implements import export from default async await try catch finally throw typeof instanceof in of this super null undefined true false void public private protected static final int float double bool boolean string char long struct enum interface package func fn mut pub use impl match where type using namespace'], py: ['#', 'def class return if elif else for while in not and or is None True False import from as with try except finally raise lambda yield pass break continue global async await self'], sh: ['#', 'if then else elif fi for do done while case esac function return export local in echo cd sudo true false'], sql: ['--', 'select from where join left right inner outer full on group by order having insert into values update set delete create table alter drop index view and or not null is in like between as distinct union all case when then else end limit top with exists primary key default count sum avg min max'] };
  const ALIAS = { c: 'js javascript ts typescript jsx tsx json java c cpp c++ h cs csharp go rust rs php swift kotlin kt dart css scss less', py: 'py python ruby rb', sh: 'sh bash zsh shell console yaml yml toml ini dockerfile powershell ps1', sql: 'sql tsql t-sql mysql postgres postgresql sqlite plsql' }, KIND = new Map(Object.entries(ALIAS).flatMap(([k, v]) => v.split(' ').map(x => [x, k]))), WORDS = {};
  function paintCode(l, lang) {
    const k = KIND.get(lang), rem = k && LANG[k][0]; if (!k || l.length > 1500 || l.some(x => x.length > 2000)) return l.map(x => esc(x)); const keys = WORDS[k] ||= new Set(LANG[k][1].split(' ')); let deep = false;
    return l.map(s => { let h = '', i = 0; const put = (c, a, b) => { h += esc(s.slice(i, a)) + `<i class="k-${c}">${esc(s.slice(a, b))}</i>`; i = b; };
      if (deep) { const e = s.indexOf('*/'); if (e < 0) return `<i class="k-c">${esc(s)}</i>`; put('c', 0, e + 2); deep = false; }
      const re = /\/\*|\/\/|#|--|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|[\p{L}_$][\p{L}\p{N}_$]*|\d[\w.]*/gu; re.lastIndex = i;
      for (let m; m = re.exec(s);) { const a = m.index, t = m[0], b = a + t.length; if (t === '/*') { if (k !== 'c' && k !== 'sql') continue; const e = s.indexOf('*/', b); deep = e < 0; put('c', a, deep ? s.length : e + 2); if (deep) break; re.lastIndex = i; } else if (/^(?:\/\/|#|--)$/.test(t)) { if (t !== rem || t === '#' && /\S/.test(s[a - 1] || ' ')) continue; put('c', a, s.length); break; } else if (/^["'`]/.test(t)) put('s', a, b); else if (/^\d/.test(t)) put('n', a, b); else if (keys.has(k === 'sql' ? t.toLowerCase() : t)) put('k', a, b); }
      return h + esc(s.slice(i)); });
  }

  /* ── Показ ── */
  /** Номер сноски по порядку появления; сноски без текста остаются буквами. */
  function foot(x) { if (x.say) return cx.list.push({ t: x.say }); if (!cx.notes.has(x.id)) return 0; const n = cx.by.get(x.id) || cx.list.push({ B: cx.notes.get(x.id) }); cx.by.set(x.id, n); return n; }
  const tableOf = (t, l = '') => { const row = (r, c) => `<tr>${r.map((x, i) => `<${c}${t.align[i] ? ` style="text-align:${t.align[i]}"` : ''}>${inline(x)}</${c}>`).join('')}</tr>`; return `<div class="tbl"${l}><table><thead>${row(t.rows[0], 'th')}</thead><tbody>${t.rows.slice(1).map(r => row(r, 'td')).join('')}</tbody></table></div>`; };
  const props = (y, l) => y.rows.some(r => r.v.length) ? `<dl class="yaml"${l}>${y.rows.filter(r => r.v.length).map(r => `<div><dt>${/^tags?$/i.test(r.key) ? 'Теги' : esc(r.key)}</dt><dd>${/^(?:tags?|теги?)$/i.test(r.key) ? globalThis.Tags.row(r).map(tagBtn).join(' ') : r.v.map(v => HTTP.test(v) ? away(v, esc(v)) : esc(v)).join(', ')}</dd></div>`).join('')}</dl>` : '';
  /** live — квадратики нажимаются; after(line, n) — что показать за делом (срок задачи); mark — у кусков номер строки (data-l), чтобы редактор не терял место. */
  function draw(B, live, after, mark, quoted) {
    let h = '', tag = ''; const l = n => mark ? ` data-l="${n}"` : '', end = () => { if (tag) h += `</${tag}>`; tag = ''; }, in1 = (b, q) => draw(b, live, after, mark, q);
    for (const b of B) {
      if (b.k === 'li') {
        const t = b.num === null ? 'ul' : 'ol'; if (tag !== t || b.gap) { end(); h += `<${t}>`; tag = t; } const d = globalThis.DiaryEdit.depth(b.lead), name = inline(b.t), more = b.B.length ? `<div class="sub">${in1(b.B, quoted)}</div>` : '', st = d ? ` style="--deep:${d}"` : '';
        h += b.num !== null ? `<li value="${b.num}"${l(b.n)}${st}>${name}${more}</li>` : b.on === null ? `<li${l(b.n)}${st}>${name}${more}</li>`
          : `<li class="t${b.on ? '' : ' off'}"${l(b.n)}${st}>${live ? `<button type="button" role="checkbox" aria-checked="${b.on}" aria-label="${esc(globalThis.DiaryText.plain(b.t))}" data-act="tick" data-line="${b.n}">${ic(b.on ? 'check' : 'box')}</button>` : ic(b.on ? 'check' : 'box')}<span>${name}${after && !b.on && b.mark !== '+' && !quoted && b.top ? after(b.t, b.n) : ''}${more}</span></li>`; continue;
      }
      end();
      if (b.k === 'p') { const t = b.L.map(x => inline(x)).join('<br>'); if (t.replaceAll('<br>', '')) h += `<p${l(b.n)}>${t}</p>`; } else if (b.k === 'h') { const k = Math.min(4, b.l); h += `<h${k}${l(b.n)}>${inline(b.t)}</h${k}>`; }
      else if (b.k === 'hr') h += `<hr${l(b.n)}>`; else if (b.k === 'table') h += tableOf(b.t, l(b.n)); else if (b.k === 'q') h += `<blockquote${l(b.n)}>${in1(b.B, true)}</blockquote>`;
      else if (b.k === 'code') { const lang = /^[^\s{,]*/.exec(b.lang)[0].replace(/^\./, ''), L = paintCode(b.l, lang.toLowerCase()); h += `<div class="code"${l(b.n)}><header><small>${esc(lang || 'Код')}</small><button type="button" class="btn q" data-act="copyCode">${ic('copy')}Копировать</button></header><pre tabindex="0"><code>${L.map((x, i) => mark ? `<b data-l="${b.N[i]}"></b>${x}` : x).join('\n')}</code></pre></div>`; }
      else if (b.k === 'call') { const t = `${ic(CALLS[b.type][1])}<span>${b.t ? inline(b.t) : esc(callName(b.type, b.name))}</span>`, x = b.B.length ? `<div class="call-b">${in1(b.B, true)}</div>` : ''; h += b.fold && x ? `<details class="call c-${b.type}"${l(b.n)}${b.fold === '+' ? ' open' : ''}><summary class="call-t">${t}${ic('down')}</summary>${x}</details>` : `<div class="call c-${b.type}"${l(b.n)}><p class="call-t">${t}</p>${x}</div>`; }
    }
    end(); return h;
  }
  function html(text, live, after, mark) {
    const R = parse(text); cx = { notes: R.notes, by: new Map(), list: [] };
    try {
      let h = (R.yaml ? props(R.yaml, mark ? ' data-l="0"' : '') : '') + draw(R.B, live, after, mark, false); for (const id of R.notes.keys()) if (!cx.by.has(id)) foot({ id });
      let f = ''; for (let i = 0; i < cx.list.length && i < 2000; i++) { const x = cx.list[i]; f += `<li value="${i + 1}" data-foot="${i + 1}" tabindex="-1">${x.t ? inline(x.t) : draw(x.B, live, null, false, true)}</li>`; }
      return h + (f ? `<section class="foots" aria-label="Сноски"><ol>${f}</ol></section>` : '');
    } finally { cx = null; }
  }

  /* ── Что есть в тексте ── */
  /** Все строки с обычным текстом: без кода, свойств и скрытых примечаний. f(строка, кусок). */
  function each(R, f) { const go = B => { for (const b of B) { if (b.k === 'p') for (const s of b.L) f(s, b); else if (b.k === 'table') for (const r of b.t.rows) for (const s of r) f(s, b); else if (b.t) f(b.t, b); if (b.B) go(b.B); } }; go(R.B); for (const B of R.notes.values()) go(B); }
  /** Сколько чего: дела, внешние ссылки, картинки, блоки кода. */
  function facts(text) { const R = parse(text), o = { all: 0, done: 0, urls: 0, pics: 0, code: 0, heads: R.heads.length }; each(R, s => { if (/[[<hH]/.test(s)) for (const x of spans(s)) if (x.k === 'url') o[x.pic ? 'pics' : 'urls']++; }); const go = B => { for (const b of B) { if (b.k === 'li' && b.on !== null) { o.all++; if (b.on) o.done++; } else if (b.k === 'code') o.code++; if (b.B) go(b.B); } }; go(R.B); return o; }
  /** Начало текста для списков: без свойств, кода, строки тегов и значков. */
  function face(text) {
    const s = String(text ?? '').slice(0, 4000), R = parse(s), L = s.split('\n'), out = [];
    L.forEach((l, n) => { const z = R.Z[n] || {}; if (/^(?:yaml|code|fence|rem|under)$/.test(z.k) || z.set) return; if (z.head !== undefined) l = z.title || ''; else if (z.at) l = l.slice(z.at); if (globalThis.Tags?.LINE.test(l) || /^\s*\[\^[^\]]+\]:/.test(l)) return; out.push(/^\s*#{1,6}\s/.test(l) ? l : bare(l)); });
    return globalThis.DiaryText.lead(out.join('\n'));
  }
  const body = text => { const y = parse(text).yaml; return y ? String(text).split('\n').slice(y.e + 1).join('\n') : String(text ?? ''); };
  return { parse, spans, inline, html, tableOf, each, facts, face, body, CALLS, kindOf, callName };
})();
const md = DiaryMd.html, tableOf = DiaryMd.tableOf;
