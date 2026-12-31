'use strict';
/* ===== НАБОРЫ: частотные слова, отрасли, глаголы, выражения, грамматика =====
 * Разбор файлов packs/<язык>/<набор>.txt, проверка содержания и подбор заданий. Без экрана: работает в браузере и в Node
 * (tests/packs.test.mjs, scripts/pack-check.mjs). Слово набора: { key, en, ru, pos, ex, exru, pron, forms, long, sec, i, sibs }.
 * Ключ частотного слова — само слово: память о нём общая с уроками. У остальных впереди имя набора: в отрасли у слова бывает иное значение. */
const Packs = ((C, HG, T) => {
  const cut = s => s.split('|').map(x => x.trim()), alts = s => (s || '').split(' / ').map(x => x.trim()).filter(Boolean);
  const kindOf = id => /^words-\d$/.test(id) ? 'words' : id.startsWith('job-') ? 'job' : id === 'grammar' ? 'grammar' : id === 'irregular' ? 'forms' : 'list';
  const JOBS = 'medicine finance it construction trade logistics tourism restaurant law education beauty agriculture manufacture media service government'.split(' ');
  /** Какие наборы бывают у языка. Порядок — как на экране. */
  const names = lang => [...[1, 2, 3, 4, 5].map(n => 'words-' + n), 'grammar', 'irregular', ...(lang === 'en' ? ['phrasal'] : ['numbers']), 'idioms', ...JOBS.map(j => 'job-' + j)];
  const POS = { n: 'сущ.', v: 'глагол', adj: 'прил.', adv: 'наречие', prep: 'предлог', conj: 'союз', pron: 'местоим.', num: 'числит.', int: 'междом.' };

  /** Текст файла → набор { id, title, about, icon, kind, secs: [{ title, items }] | topics }. Непонятная строка — ошибка с номером. */
  function parse(text, file = '') {
    let P = null, sec = null; const bad = (n, m) => { throw new Error(`${file}:${n}: ${m}`); };
    text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, at) => {
      const n = at + 1, s = raw.trim(); if (!s || s.startsWith('//')) return;
      if (!P) { const c = cut(s.replace(/^# /, '')); if (!s.startsWith('# ') || !c[1]) bad(n, 'первая строка: # id | Название | о чём | значок'); P = { id: c[0], title: c[1], about: c[2] || '', icon: c[3] || '📘', kind: kindOf(c[0]), secs: [], items: [] }; return; }
      if (s.startsWith('## ')) { const c = cut(s.slice(3)); sec = P.kind === 'grammar' ? { title: c[0], when: c[1] || '', id: P.secs.length, line: n, plus: [], minus: [], ask: [], form: [], mark: [], notes: [], traps: [], gaps: [] } : { title: c[0], id: P.secs.length, line: n, items: [] }; P.secs.push(sec); return; }
      if (!sec) bad(n, 'строка до первого раздела ##'); const k = s.slice(0, 2), c = cut(s.slice(2)); if (s[1] !== ' ') bad(n, `непонятная строка «${s.slice(0, 40)}»`);
      if (P.kind === 'grammar') {
        const pair = { '+ ': 'plus', '- ': 'minus', 'q ': 'ask', 'm ': 'mark' }[k];
        if (pair) { if (!c[0] || !c[1]) bad(n, 'нет перевода'); sec[pair].push([c[0], c[1]]); }
        else if (k === 'f ') sec.form.push(s.slice(2).trim()); else if (k === '! ') sec.notes.push(s.slice(2).trim()); else if (k === '? ') sec.traps.push(s.slice(2).trim());
        else if (k === '_ ') { const o = alts(c[2]); if (!c[0].includes('___') || !c[1] || !o.length) bad(n, 'пропуск: _ текст с ___ | верно | неверно / неверно | почему'); sec.gaps.push({ t: c[0], a: c[1], o, why: c[3] || '', line: n }); }
        else bad(n, `непонятная строка «${s.slice(0, 40)}»`); return;
      }
      let w; if (k === '> ') { if (!c[1]) bad(n, 'фраза без перевода'); w = { en: c[0], ru: c[1], long: true }; }
      else if (k !== '* ') bad(n, `непонятная строка «${s.slice(0, 40)}»`);
      else if (P.kind === 'forms') { if (!c[3]) bad(n, 'нужны три формы и перевод'); w = { en: c[0], forms: [c[1], c[2]], ru: c[3], ex: c[4] || '', exru: c[5] || '' }; }
      else if (P.kind === 'words') { if (!c[1]) bad(n, 'слово без перевода'); w = { en: c[0], ru: c[1], pos: c[2] || '', ex: c[3] || '', exru: c[4] || '', ...(c[5] ? { pron: c[5] } : {}) }; }
      else { if (!c[1]) bad(n, 'слово без перевода'); w = { en: c[0], ru: c[1], ex: c[2] || '', exru: c[3] || '' }; }
      if (/\|/.test(w.en)) bad(n, 'лишний знак |'); w.key = (P.kind === 'words' ? '' : P.id + ':') + w.en.toLowerCase(); w.pack = P.id; w.sec = sec.id; w.line = n; w.i = P.items.length; if (sec.items.some(x => x.key === w.key)) w.twin = true; sec.items.push(w); P.items.push(w);
    });
    if (!P) throw new Error(`${file}: пустой файл`); for (const s of P.secs) if (s.items) s.items.forEach(w => { w.sibs = P.kind === 'words' ? P.items : P.items.filter(x => !!x.long === !!w.long); });
    return P;
  }

  /* ── Продвижение ── */
  const mem = (S, k) => S.w[k] || S.x[k];
  /** Слова → { all, met — знакомых, kept — в памяти, pct }. Слово даёт треть за каждую из первых трёх сил. */
  function count(S, items) { let met = 0, kept = 0, sum = 0; for (const w of items) { const s = mem(S, w.key)?.[0] || 0; if (s) met++; if (s >= 3) kept++; sum += Math.min(3, s); } return { all: items.length, met, kept, pct: items.length ? Math.floor(100 * sum / items.length / 3) : 0 }; }
  const topicKey = (P, t) => P.id + ':' + t.title;
  /** Прогресс всего набора; для грамматики — темы, пройденные на 80 %. */
  function progress(S, P) { if (P.kind !== 'grammar') return count(S, P.items); const l = P.secs.map(t => S.tp[topicKey(P, t)]?.[0] || 0), ok = l.filter(x => x >= 80).length; return { all: l.length, met: l.filter(x => x).length, kept: ok, pct: l.length ? Math.floor(l.reduce((a, b) => a + Math.min(100, b), 0) / l.length) : 0 }; }
  /** Первый раздел, где ещё есть незнакомые слова. */
  const nextSec = (S, P) => P.secs.find(s => s.items ? s.items.some(w => !mem(S, w.key)?.[0]) : !(S.tp[topicKey(P, s)]?.[0] >= 80)) || null;

  /* ── Задания ── */
  const NEW = 7;
  /** Изучение: повторить знакомое, узнать до семи новых слов, закрепить. */
  function learn(B, S, items, day, r) { items = items.map(w => same(B, w));
    const seen = [], out = [], fresh = items.filter(w => !mem(S, w.key)?.[0]).slice(0, NEW), old = T.mix(items.filter(w => mem(S, w.key)?.[0] && mem(S, w.key)[1] <= day), r).slice(0, fresh.length ? 6 : 20), q = (w, d) => T.choose(B, w, seen, r, d);
    old.forEach(w => out.push({ ...(w.forms && mem(S, w.key)[0] > 1 ? form(w, r, out.length % 2) : mem(S, w.key)[0] < 2 ? q(w, 'en') : mem(S, w.key)[0] < 4 || w.long ? q(w, out.length % 2 && S.set.sound ? 'hear' : 'ru') : w.forms ? { t: 'forms', word: w.key } : T.typeWord(w, r)), rev: 1 }));
    for (let i = 0; i < fresh.length; i += 3) { const part = fresh.slice(i, i + 3); part.forEach(w => out.push({ t: 'card', word: w.key })); T.mix(part, r).forEach((w, j) => out.push(q(w, S.set.sound && (i + j) % 3 === 1 ? 'hear' : 'en'))); if (i && fresh[i - 3]) out.push(after(fresh[i - 3])); }
    const set = T.mix(fresh.filter((w, i, a) => !a.slice(0, i).some(x => T.alike(x, w))), r).slice(0, 5); if (set.length >= 3 && !fresh[0].long) out.push({ t: 'pairs', words: set.map(w => w.key) });
    T.mix(fresh, r).slice(0, 5).forEach(w => out.push(after(w, true))); return out;
    function after(w, end) { return w.forms ? form(w, r, end ? 1 : 0) : w.long ? { t: 'build', word: w.key, x: { en: w.en, ru: w.ru, alt: [] }, tiles: tiles(w, r) } : end && (C.lang === 'ko' || w.en.length < 12) ? T.typeWord(w, r) : q(w, 'ru'); }
  }
  const tiles = (w, r) => { const own = C.pieces(w.en), have = new Set(own.map(x => x.toLowerCase())), add = T.mix((w.sibs || []).slice(0, 60).flatMap(x => C.pieces(x.en)), r).filter(x => !have.has(x.toLowerCase()) && have.add(x.toLowerCase())).slice(0, 2); return T.mix([...own, ...add], r); };
  /** Слово есть и в уроках: перевод берём оттуда же, откуда его возьмёт проверка ответа (Study.wordOf). */
  const same = (B, w) => { const c = !w.own && B.words.get(w.key); return c && c !== w ? { ...w, en: c.en, ru: c.ru } : w; };
  /** Верные варианты формы: «was / were», «got, gotten». */
  const variants = f => f.split(/\s*[/,]\s*/).map(x => x.trim()).filter(Boolean);
  /** Неверные формы: ошибка «по правилу», вторая вместо третьей, формы соседей. */
  function form(w, r, k) {
    const a = w.forms[k], ok = new Set([a, ...variants(a)]), out = [], base = w.en.split(/[\s(]/)[0], add = x => { if (x && !ok.has(x) && !variants(a).includes(x) && !out.includes(x)) out.push(x); };
    if (C.lang === 'ko') { if (/다$/.test(base)) add(base.slice(0, -1) + (k ? '었어요' : '어요')); } else add(/e$/.test(base) ? base + 'd' : base + 'ed'); add(w.forms[1 - k]); if (C.lang !== 'ko') { add(w.en); if (out.length < 2) add(base.replace(/e$/, '') + 'ing'); }
    for (const x of T.mix((w.sibs || []).filter(x => x !== w && x.sec === w.sec), r)) { if (out.length >= 5) break; add(x.forms[k]); } return { t: 'form', word: w.key, k, o: T.mix([a, ...out.slice(0, 3)], r) };
  }
  /** Одно упражнение на весь раздел: flip — карточки, choose, type, hear, forms. Сначала те, кому пора, потом новые. */
  function drill(B, S, items, mode, r, max = 20) { items = items.map(w => same(B, w));
    const rank = w => mem(S, w.key)?.[0] ?? -1, l = T.mix(items, r).sort((a, b) => rank(a) - rank(b)).slice(0, max), list = T.mix(l, r);
    return list.map((w, i) => mode === 'flip' ? { t: 'flip', word: w.key } : mode === 'forms' ? rank(w) >= 3 ? { t: 'forms', word: w.key } : form(w, r, i % 2) : mode === 'type' ? w.long ? { t: 'build', word: w.key, x: { en: w.en, ru: w.ru, alt: [] }, tiles: tiles(w, r) } : T.typeWord(w, r) : T.choose(B, w, [], r, mode === 'hear' ? 'hear' : i % 2 ? 'ru' : 'en'));
  }
  /** Упражнения темы грамматики: все пропуски и несколько примеров, собранных из слов. */
  function grammar(P, t, r, max = 12) {
    const gaps = T.mix(t.gaps, r).map(g => ({ t: 'gap', topic: topicKey(P, t), g: { t: g.t, a: g.a, why: g.why }, o: T.mix([g.a, ...g.o], r) })), ex = T.mix([...t.plus, ...t.minus, ...t.ask].filter(e => { const n = C.pieces(e[0]).length; return !e[0].includes('→') && n > 1 && n < 10 && !/ \/ /.test(e[0]); }), r).slice(0, 4).map(e => ({ t: 'build', topic: topicKey(P, t), x: { en: e[0], ru: e[1], alt: [] }, tiles: T.mix(C.pieces(e[0]), r) })), out = [];
    while ((gaps.length || ex.length) && out.length < max) { for (let i = 0; i < 2 && gaps.length; i++) out.push(gaps.pop()); if (ex.length) out.push(ex.pop()); } return out;
  }

  /* ── Проверка содержания ── */
  /** Замечания к одному набору: [строка «файл:номер: что не так»]. Повторы между words-* ищет вызывающий через clash. */
  function check(P, lang, name = P.id) {
    const out = [], say = (n, m) => out.push(`${name}:${n}: ${m}`), ko = lang === 'ko', cyr = /[а-яё]/i, low = /[a-z]/, inKo = /[가-힣]/, foreign = s => ko ? cyr.test(s) || !inKo.test(s) : cyr.test(s) || inKo.test(s), seen = new Map();
    if (P.id !== name) say(1, `в файле указан id «${P.id}», а файл называется «${name}»`); if (!P.about) say(1, 'нет фразы «о чём»');
    for (const s of P.secs) if (s.items ? !s.items.length : false) say(s.line, `пустой раздел «${s.title}»`);
    if (P.kind === 'grammar') {
      const t0 = new Set(); for (const t of P.secs) {
        if (t0.has(t.title)) say(t.line, `тема «${t.title}» повторяется`); t0.add(t.title); if (!t.when) say(t.line, `«${t.title}»: нет фразы «когда говорим так»`); if (!t.plus.length) say(t.line, `«${t.title}»: нет примера +`); if (!t.form.length) say(t.line, `«${t.title}»: нет формулы f`);
        if (t.gaps.length < 6) say(t.line, `«${t.title}»: мало пропусков — ${t.gaps.length}, нужно 6`);
        for (const g of t.gaps) { const all = [g.a, ...g.o].map(x => x.toLowerCase()); if (new Set(all).size !== all.length) say(g.line, `повтор среди ответов: ${all.join(' / ')}`); if (!g.why) say(g.line, 'пропуск без объяснения'); if (cyr.test(g.t + g.a)) say(g.line, 'русские буквы в задании'); }
        for (const e of [...t.plus, ...t.minus, ...t.ask]) if (foreign(e[0])) say(t.line, `«${t.title}»: не тот язык в примере «${e[0]}»`);
      } return out;
    }
    for (const w of P.items) {
      const k = w.en.toLowerCase(); if (seen.has(k)) say(w.line, `«${w.en}» уже есть в строке ${seen.get(k)}`); else seen.set(k, w.line);
      if (foreign(w.en) && !(ko && /^[A-Z0-9 .]+$/.test(w.en))) say(w.line, `не тот язык: «${w.en}»`); else if (ko && low.test(w.en)) say(w.line, `латиница в корейском: «${w.en}»`); if (!cyr.test(w.ru) && !/\d/.test(w.ru)) say(w.line, `перевод не по-русски: «${w.ru}»`); if (/\*/.test(w.en)) say(w.line, 'звёздочка в слове');
      if (w.pos && !POS[w.pos]) say(w.line, `неизвестная часть речи «${w.pos}»`); if (P.kind === 'words' && !w.pos) say(w.line, `«${w.en}»: нет части речи`); if (!!w.ex !== !!w.exru) say(w.line, `«${w.en}»: пример без перевода`); if (w.ex && foreign(w.ex)) say(w.line, `не тот язык в примере «${w.ex}»`);
      if (/^words-[12]$/.test(P.id) && !w.ex) say(w.line, `«${w.en}»: нужен пример`); if (['forms', 'list'].includes(P.kind) && !w.long && !w.ex) say(w.line, `«${w.en}»: нужен пример`);
    }
    const n = P.items.filter(w => !w.long).length, need = P.kind === 'words' ? [1000, 1000] : P.kind === 'job' ? [80, 120] : P.id === 'irregular' ? lang === 'en' ? [150, 999] : [20, 999] : P.id === 'phrasal' ? [150, 999] : P.id === 'idioms' ? [lang === 'en' ? 150 : 100, 999] : [1, 9999];
    if (n < need[0] || n > need[1]) say(1, `слов ${n}, нужно ${need[0] === need[1] ? need[0] : `${need[0]}–${need[1]}`}`);
    if (P.kind === 'words') for (const s of P.secs) if (s.items.length !== 50) say(s.line, `в разделе «${s.title}» слов ${s.items.length}, нужно 50`); if (P.kind === 'job') { const f = P.items.length - n; if (f < 12 || f > 20) say(1, `рабочих фраз ${f}, нужно 12–20`); if (P.secs.length < 3 || P.secs.length > 7) say(1, `разделов ${P.secs.length}, нужно 3–6`); }
    return out;
  }
  /** Повторы между частотными наборами. */
  function clash(list) { const out = [], seen = new Map(); for (const P of list) for (const w of P.items) { const was = seen.get(w.key); if (was && was !== P.id) out.push(`${P.id}:${w.line}: «${w.en}» уже есть в ${was}`); else seen.set(w.key, P.id); } return out; }
  /** Строка перечня packs/index.json. */
  /** Чтение корейского слова русскими буквами. В words-3…5 исключения не отмечены, поэтому без готового чтения там не показываем ничего. */
  const pron = w => w.pron || (/^words-[345]$/.test(w.pack) || w.own ? '' : HG.pron(w.en));
  const card = P => ({ id: P.id, kind: P.kind, title: P.title, about: P.about, icon: P.icon, n: P.kind === 'grammar' ? P.secs.length : P.items.filter(w => !w.long).length, parts: P.secs.length });
  return { parse, names, kindOf, POS, NEW, count, progress, nextSec, topicKey, learn, drill, form, variants, grammar, tiles, check, clash, card, mem, pron };
})(...(typeof module !== 'undefined' ? [require('./course.js'), require('./hangul.js'), require('./study.js')] : [Course, Hangul, Study]));
if (typeof module !== 'undefined') module.exports = Packs;
