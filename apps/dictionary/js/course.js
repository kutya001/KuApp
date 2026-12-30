'use strict';
/* ===== КУРС: чтение текстовых файлов и проверка содержания =====
 * Работает в браузере и в Node (tests/studio.test.mjs, scripts/course-check.mjs). Формат строк — apps/dictionary/courses/README.md.
 * Поле en — текст на изучаемом языке, каким бы он ни был; язык включает use(). В корейском точка «·» отделяет частицы и окончания: 저·는 — ученик её не видит.
 * Курс — это уроки (unit), урок — темы (node): step — новое, dialog — разговор, read — чтение, write — письмо. */
const Course = ((HG) => {
  const cut = s => s.split('|').map(x => x.trim());
  const alts = s => (s || '').split(' / ').map(x => x.trim()).filter(Boolean);

  /** Текст файла → уроки. Непонятная строка — ошибка с её номером: молча терять содержание нельзя. */
  function parse(text, file = '') {
    const units = []; let unit = null, node = null;
    const bad = (n, m) => { throw new Error(`${file}:${n}: ${m}`); };
    text.split(/\r?\n/).forEach((raw, i) => {
      const n = i + 1, s = raw.trim(); if (!s || s.startsWith('//')) return;
      const add = (kind, o) => { if (!unit) bad(n, 'тема до начала урока'); node = { id: unit.id + '.' + (unit.nodes.length + 1), unit: unit.id, kind, line: n, ...o }; unit.nodes.push(node); };
      const need = (kind) => { if (!node || node.kind !== kind) bad(n, `строка «${s.slice(0, 30)}» не на своём месте`); };
      if (s.startsWith('## ')) return add('step', { title: s.slice(3).trim(), ex: [], rule: '', trap: '', words: [], gloss: [], phrases: [], gaps: [], reads: [] });
      if (s.startsWith('# ')) {
        const [id, title, can, icon, after] = cut(s.slice(2)); if (!id || !title || !can) bad(n, 'у урока нужны номер, название и «могу»');
        unit = { id, title, can, icon: icon || '📘', after: (after || '').replace(/^after\s+/, ''), nodes: [], line: n }; node = null; units.push(unit); return;
      }
      const at = /^@ (dialog|read|write): (.*)$/.exec(s);
      if (at) {
        const c = cut(at[2]);
        if (at[1] === 'dialog') return add('dialog', { title: c[0], scene: c[1] || '', lines: [], gloss: [] });
        if (at[1] === 'read') return add('read', { title: c[0], paras: [], qs: [], gloss: [] });
        return add('write', { title: c[0], task: c[1] || '', sample: c[2] || '', gloss: [] });
      }
      const c = cut(s.slice(2)), k = s.slice(0, 2);
      if (k === '~ ') { if (!node || !c[1]) bad(n, 'перевод слова: ~ слово | перевод'); node.gloss.push([c[0], c[1]]); return; }
      if (k === '= ') { need('step'); if (!c[1]) bad(n, 'пример без перевода'); node.ex.push([c[0], c[1]]); return; }
      if (k === '! ') { need('step'); node.rule += (node.rule ? ' ' : '') + s.slice(2).trim(); return; }
      if (k === '? ') { need('step'); node.trap += (node.trap ? ' ' : '') + s.slice(2).trim(); return; }
      if (k === '* ') { need('step'); if (!c[1]) bad(n, 'слово без перевода'); node.words.push({ en: c[0], ru: c[1], icon: c[2] || '', ...(c[3] ? { pron: c[3] } : {}), ...(HG.isLetter(c[0]) ? { letter: true } : {}) }); return; }
      if (k === '^ ') { need('step'); if (!c[1]) bad(n, 'слово для чтения без перевода'); node.reads.push({ en: c[0], ru: c[1] }); return; }
      if (k === '> ') { need('step'); if (!c[1]) bad(n, 'фраза без перевода'); node.phrases.push({ en: c[0], ru: c[1], alt: alts(c[2]) }); return; }
      if (k === '_ ') { need('step'); const o = alts(c[2]); if (!c[0].includes('___') || !c[1] || !o.length) bad(n, 'пропуск: _ текст с ___ | верно | неверно / неверно | почему'); node.gaps.push({ t: c[0], a: c[1], o, why: c[3] || '' }); return; }
      if (k === 'A:' || k === 'B:') { need('dialog'); const o = alts(c[2]); if (!c[1]) bad(n, 'реплика без перевода'); if (k === 'B:' && !o.length) bad(n, 'у реплики B нужны неверные ответы'); node.lines.push({ who: k[0], en: c[0], ru: c[1], o }); return; }
      if (k === '" ') { need('read'); if (!c[1]) bad(n, 'абзац без перевода'); node.paras.push([c[0], c[1]]); return; }
      if (k === 'Q:') { need('read'); const o = alts(c[2]); if (!c[1] || !o.length) bad(n, 'вопрос без ответов'); node.qs.push({ q: c[0], a: c[1], o, why: c[3] || '' }); return; }
      bad(n, `непонятная строка «${s.slice(0, 40)}»`);
    });
    return units;
  }

  /** Уроки по порядку: основа и вставки выбранной цели после указанных уроков. */
  function order(core, extra = []) {
    const out = []; for (const u of core) { out.push(u); for (const x of extra) if (x.after === u.id) out.push(x); }
    return out;
  }

  /* ── Сравнение ответов ── */
  const SHORT = { "i'm": 'i am', "can't": 'cannot', "won't": 'will not', "let's": 'let us', "shan't": 'shall not' };
  /** Слова фразы без знаков и регистра; краткие формы раскрыты, чтобы «I'm» и «I am» совпадали. */
  function english(s) {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`]/g, "'").replace(/[^a-z0-9':\s-]/g, ' ').replace(/(^|\s)[-:']+|[-:']+(?=\s|$)/g, ' ').split(/\s+/).filter(Boolean)
      .flatMap(w => {
        if (SHORT[w]) return SHORT[w].split(' ');
        if (/n't$/.test(w)) return [w.slice(0, -3), 'not'];
        const m = /^([a-z]+)'(re|ve|ll|m|d)$/.exec(w); if (m) return [m[1], { re: 'are', ve: 'have', ll: 'will', m: 'am', d: 'would' }[m[2]]];
        const q = /^(it|he|she|that|what|who|where|there|how|here|when)'s$/.exec(w); if (q) return [q[1], 'is'];
        return [w.replace(/^(\d+)(st|nd|rd|th)$/, '$1')];
      }).flatMap(w => w === 'cannot' ? ['can', 'not'] : [w]);
  }
  /** Корейский: знаки убраны, частицы и окончания — отдельные части. */
  const korean = s => s.normalize('NFC').toLowerCase().replace(/[^가-힣ㄱ-ㅣa-z0-9]/g, ' ').split(/\s+/).filter(Boolean);
  let lang = 'en';
  const use = code => { lang = code === 'ko' ? 'ko' : 'en'; }, ko = () => lang === 'ko', tokens = s => ko() ? korean(s) : english(s);
  /** Текст для показа и голоса. */
  const show = s => s.replace(/·/g, '');
  /** Фраза → плитки: в английском слова, в корейском ещё и частицы. */
  const strip = w => w.replace(/^[^\w'’]+|[^\w'’]+$/g, ''), pieces = s => ko() ? s.replace(/[^가-힣ㄱ-ㅣA-Za-z0-9]/g, ' ').split(/\s+/).filter(Boolean) : s.split(/\s+/).map(strip).filter(Boolean);
  /** Расстояние между словами с перестановкой соседних букв. */
  function dist(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  /** Корейский ответ: пробелы не важны. Описка — одна буква в слове от трёх слогов; частицы и окончания описками не бывают. */
  function sameKo(said, right, alt, lexicon) {
    const a = korean(said).join(''); let typo = false; if (!a) return 'no';
    for (const r of [right, ...alt]) {
      const parts = korean(r), b = parts.join(''); if (a === b) return 'ok'; if (a.length !== b.length) continue;
      let at = 0, off = []; for (const w of parts) { const x = a.slice(at, at + w.length); at += w.length; if (x !== w) off.push([x, w]); }
      if (off.length === 1 && off[0][1].length > 2 && !(lexicon && lexicon.has(off[0][0])) && dist(HG.letters(off[0][0]).join(''), HG.letters(off[0][1]).join('')) === 1) typo = true;
    }
    return typo ? 'typo' : 'no';
  }
  /** Ответ → 'ok' | 'typo' (одна описка в длинном слове; короткие слова и формы — am/is, he/she — описками не считаются) | 'no'. */
  function same(said, right, alt = [], lexicon) {
    if (ko()) return sameKo(said, right, alt, lexicon);
    const a = tokens(said); let typo = false; if (!a.length) return 'no';
    for (const r of [right, ...alt]) {
      const b = tokens(r); if (a.join(' ') === b.join(' ')) return 'ok';
      if (a.length !== b.length) continue;
      const off = a.map((w, i) => i).filter(i => a[i] !== b[i]);
      if (off.length === 1) { const x = a[off[0]], y = b[off[0]]; if (y.length > 4 && dist(x, y) === 1 && !(lexicon && lexicon.has(x)) && !(x === y + 's' || y === x + 's' || x + 'd' === y || x === y + 'd')) typo = true; }
    }
    return typo ? 'typo' : 'no';
  }

  /* ── Проверка содержания: каждое слово фразы ученику уже показано ── */
  const NAMES = new Set('tim anna kate tom emma ben lily jack maria sam alex nina david london england america american british russia russian bishkek kyrgyzstan kyrgyz english asia europe monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december mr mrs ms ok'.split(' '));
  const NAMES_KO = '민수 지은 유나 준호 안나 알렉스 마리아 한국 서울 부산 러시아 비슈케크 키르기스스탄 카페 씨'.split(' '), names = () => ko() ? NAMES_KO : [...NAMES];
  /** Обычные формы слова: ученик их узнаёт. Неправильные формы нужно вводить отдельно. */
  function forms(w) {
    if (ko()) return [w];                                                 // корейские формы вводятся явно: строкой * или ~
    const o = [w, w + 's', w + "'s", w + "s'", w + 'es', w + 'ed', w + 'ing', w + 'er', w + 'est'];
    if (/e$/.test(w)) o.push(w + 'd', w.slice(0, -1) + 'ing', w + 'r', w + 'st');
    if (/[^aeiou]y$/.test(w)) o.push(w.slice(0, -1) + 'ies', w.slice(0, -1) + 'ied', w.slice(0, -1) + 'ier', w.slice(0, -1) + 'iest');
    if (/[aeiou][bdgmnprtl]$/.test(w)) o.push(w + w.at(-1) + 'ing', w + w.at(-1) + 'ed', w + w.at(-1) + 'er', w + w.at(-1) + 'est');
    if (/ie$/.test(w)) o.push(w.slice(0, -2) + 'ying');
    if (/[a-z]{2}[^su]s$/.test(w)) o.push(w.slice(0, -1));
    return o;
  }
  function check(units) {
    const known = new Set(names().flatMap(forms)), letters = new Set(), first = new Map(), out = [], stat = { words: 0, phrases: 0, gaps: 0, nodes: 0 };
    const learn = s => tokens(s).forEach(t => forms(t).forEach(f => known.add(f)));
    const cyr = ko() ? /[а-яё]|(?<![A-Z])[a-z]/i : /[а-яё]/i, foreign = ko() ? 'не корейские буквы' : 'русские буквы в английском', ALL = 40;
    for (const u of units) {
      const say = (nd, m) => out.push(`${u.id} строка ${nd.line} «${nd.title}»: ${m}`);
      const test = (nd, s) => { if (ko() && letters.size < ALL) { const no = [...new Set(HG.basic(s).filter(c => !letters.has(c)))]; if (no.length) say(nd, `ещё не учили буквы ${no.join(' ')} — «${s}»`); } const miss = tokens(s).filter(t => !known.has(t) && !/^\d/.test(t)); if (miss.length) say(nd, `незнакомые слова ${[...new Set(miss)].join(', ')} — «${s}»`); if (cyr.test(s)) say(nd, `${foreign}: «${s}»`); };
      const opts = (nd, a, o) => { const all = [a, ...o].map(x => x.toLowerCase()); if (new Set(all).size !== all.length) say(nd, `повтор среди ответов: ${all.join(' / ')}`); };
      for (const nd of u.nodes) {
        stat.nodes++; nd.gloss.forEach(g => learn(g[0]));
        if (nd.kind === 'step') {
          nd.words.forEach(w => { if (w.letter) letters.add(w.en); }); nd.ex.forEach(e => learn(e[0])); nd.reads.forEach(r => learn(r.en));
          const abc = nd.reads.length > 0;
          for (const w of nd.words) { learn(w.en); const k = w.en.toLowerCase(); if (first.has(k)) say(nd, `слово «${w.en}» уже было в ${first.get(k)}`); else { first.set(k, u.id); stat.words++; } if (cyr.test(w.en)) say(nd, `русские буквы: «${w.en}»`); }
          if (!nd.ex.length || !nd.rule) say(nd, 'нет примера или правила');
          if (nd.words.length > 7) say(nd, `слишком много новых слов: ${nd.words.length}`);
          if (abc) { if (nd.reads.length < 6) say(nd, `мало слов для чтения: ${nd.reads.length}`); if (new Set(nd.reads.map(r => r.en)).size !== nd.reads.length) say(nd, 'повтор среди слов для чтения'); [...nd.reads.map(r => r.en), ...nd.ex.map(e => e[0]).filter(e => !HG.isLetter(e))].forEach(r => test(nd, r)); for (const w of nd.words) if (w.letter && !nd.reads.some(r => HG.basic(r.en).includes(w.en))) say(nd, `буква ${w.en} не встречается в словах для чтения`); nd.reads.forEach(r => { if (HG.near(r.en, letters).length < 2) say(nd, `к «${r.en}» не подобрать похожих`); }); }
          if (!abc && nd.phrases.length < 5) say(nd, `мало фраз: ${nd.phrases.length}`);
          if (!abc && nd.gaps.length < 2) say(nd, `мало пропусков: ${nd.gaps.length}`);
          if (nd.rule.length > 230) say(nd, `правило длиннее 230 знаков (${nd.rule.length})`);
          const text = nd.phrases.map(p => p.en).concat(nd.gaps.map(g => g.t.replace('___', g.a)), nd.ex.map(e => e[0])).join(' '), used = new Set(tokens(text));
          for (const w of nd.words) if (!abc && !tokens(w.en).every(t => forms(t).some(f => used.has(f)))) say(nd, `слово «${w.en}» не встречается во фразах`);
          nd.phrases.forEach(p => { test(nd, p.en); p.alt.forEach(a => { if (cyr.test(a)) say(nd, `${foreign}: «${a}»`); }); }); nd.gaps.forEach(g => { test(nd, g.t.replace('___', g.a)); opts(nd, g.a, g.o); if (!g.why) say(nd, `пропуск без объяснения: «${g.t}»`); });
          stat.phrases += nd.phrases.length; stat.gaps += nd.gaps.length;
        } else if (nd.kind === 'dialog') { if (nd.lines.filter(l => l.who === 'B').length < 2) say(nd, 'мало ответов ученика'); nd.lines.forEach(l => { test(nd, l.en); opts(nd, l.en, l.o); }); }
        else if (nd.kind === 'read') { if (nd.qs.length < 2) say(nd, 'мало вопросов'); nd.paras.forEach(p => test(nd, p[0])); nd.qs.forEach(q => opts(nd, q.a, q.o)); }
        else { if (!nd.task || !nd.sample) say(nd, 'нет задания или образца'); test(nd, nd.sample); }
      }
    }
    return { out, stat };
  }
  return { parse, order, use, get lang() { return lang; }, show, pieces, tokens, same, dist, forms, check, NAMES_KO };
})(typeof module !== 'undefined' ? require('./hangul.js') : Hangul);
if (typeof module !== 'undefined') module.exports = Course;
