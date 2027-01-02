/* «Намаз», содержание: форма данных, порядок ракаатов и неизменность арабского текста.
   Контрольные суммы и буквы второго источника собирает scripts/namaz-book.py — вручную их не меняют. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const { BOOK } = createRequire(import.meta.url)('../apps/namaz/js/book.js');
const FIX = JSON.parse(fs.readFileSync(new URL('fixtures/namazbook.json', import.meta.url), 'utf8'));
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
/* Только буквы, без различий в написании алифа и хамзы: одинаково у обоих изданий Корана */
const letters = s => s.normalize('NFD').replace(/[\u0640\u06e5\u06e6]/g, '').replace(/\u0649/g, '\u064a').replace(/\u0671/g, '\u0627').replace(/[^\u0621-\u064a]/g, '').replace(/[ءأإؤئ]/g, '');
const AYAT = { 1: 7, 2: 1, 78: 40, 79: 46, 80: 42, 81: 29, 82: 19, 83: 36, 84: 25, 85: 22, 86: 17, 87: 19, 88: 26, 89: 30, 90: 20, 91: 15, 92: 21, 93: 11, 94: 8, 95: 8, 96: 19, 97: 5, 98: 8, 99: 8, 100: 11, 101: 11, 102: 8, 103: 3, 104: 9, 105: 5, 106: 4, 107: 7, 108: 3, 109: 6, 110: 3, 111: 5, 112: 4, 113: 5, 114: 6 };
const KNOWN = new Set(BOOK.sources.map(s => s.id));
const src = (l, at, empty = false) => { assert.ok(Array.isArray(l) && (empty || l.length), 'нет источника: ' + at); for (const i of l) assert.ok(KNOWN.has(i), `неизвестный источник ${i}: ${at}`); };
const blocks = (l, at) => { assert.ok(l.length, at); for (const b of l) { assert.ok(['p', 'list', 'note'].includes(b.kind), at); assert.ok(b.kind === 'list' ? b.items.length && b.items.every(x => x.trim()) : b.text.trim(), at); src(b.src, at, true); if (b.textId) assert.ok(BOOK.texts[b.textId], b.textId); } };

test('источники: название, адрес и условия у каждого', () => {
  assert.equal(KNOWN.size, BOOK.sources.length);
  for (const s of BOOK.sources) { assert.ok(s.name && s.license, s.id); assert.match(s.url, /^https:\/\//); }
  const text = JSON.stringify(BOOK);
  for (const i of KNOWN) assert.ok(text.includes(`"${i}"`), i);
});

test('начало пути, омовение и указания к движениям', () => {
  assert.match(BOOK.madhhab, /ханафитск/); assert.match(BOOK.warn, /приблизительн/);
  assert.equal(new Set(BOOK.start.map(c => c.id)).size, BOOK.start.length);
  for (const c of BOOK.start) { assert.ok(c.title); blocks(c.blocks, c.id); }
  const w = BOOK.wudu; src(w.src, 'омовение'); src(w.breaksSrc, 'что нарушает');
  assert.equal(w.steps.filter(s => s.kind === 'fard').length, 4, 'в ханафитском мазхабе четыре фарза');
  for (const s of w.steps) { assert.ok(s.title && s.text && ['fard', 'sunna', ''].includes(s.kind), s.title); src(s.src, s.title); }
  assert.ok(w.breaks.length >= 5 && BOOK.texts[w.dua]);
  for (const m of w.more) { assert.ok(m.title); blocks(m.blocks, m.id); for (const b of m.blocks) src(b.src, m.id); }
  for (const [k, h] of Object.entries(BOOK.how)) { assert.ok(h.text, k); src(h.src, k); }
});

test('тексты: арабский не изменён, у каждого есть источник', () => {
  assert.deepEqual(Object.keys(FIX.texts).sort(), Object.keys(BOOK.texts).sort());
  for (const [id, t] of Object.entries(BOOK.texts)) {
    assert.ok(t.title && t.ar && t.tr && typeof t.ru === 'string', id); src(t.src, id);
    assert.equal(sha(t.ar), FIX.texts[id], 'арабский текст изменился: ' + id);
    const n = s => s.split('\n').length; assert.equal(n(t.ar), n(t.tr), 'строки: ' + id); if (t.ru) assert.equal(n(t.ar), n(t.ru), 'строки перевода: ' + id);
  }
  assert.deepEqual(Object.keys(BOOK.texts).filter(i => !BOOK.texts[i].ru), ['qunut'], 'без перевода только кунут');
  const fatiha = BOOK.suras[0].ayat; assert.equal(BOOK.texts.bismillah.ar, fatiha[0].ar); assert.equal(BOOK.texts.fatiha.ar, fatiha.slice(1).map(a => a.ar).join('\n'));
});

test('суры: число аятов, контрольные суммы и буквы второго издания', () => {
  assert.deepEqual(Object.fromEntries(BOOK.suras.map(s => [s.n, s.ayat.length])), AYAT);
  for (const s of BOOK.suras) {
    assert.ok(s.title && s.name_ar, s.n); src(s.src, s.title); assert.equal(s.total, s.ayat.length);
    assert.equal(sha(s.ayat.map(a => a.ar).join('\n')), FIX.suras[s.n], 'арабский текст изменился: ' + s.title);
    s.ayat.forEach((a, i) => {
      assert.equal(a.n, s.n === 2 ? 255 : i + 1); assert.ok(a.tr && a.ru, `${s.n}:${a.n}`);
      assert.equal(letters(a.ar), FIX.letters[s.n][i], `расходится со вторым изданием: ${s.n}:${a.n}`);
      assert.equal(/\[\d+\]/.test(a.ru), !!a.fn, `примечание: ${s.n}:${a.n}`);
    });
    if (s.n !== 1) assert.ok(!letters(s.ayat[0].ar).startsWith(letters(BOOK.texts.bismillah.ar)), 'басмала попала в первый аят: ' + s.title);
  }
});

test('намазы: ракааты, саджды, сидения и салям', () => {
  assert.deepEqual(BOOK.prayers.map(p => p.id), ['fajr', 'zuhr', 'asr', 'maghrib', 'isha', 'witr']);
  const used = BOOK.prayers.flatMap(p => { assert.ok(p.title && p.when && p.parts.length, p.id); return p.parts; });
  assert.deepEqual([...used].sort(), Object.keys(BOOK.parts).sort());
  const fard = id => BOOK.prayers.find(p => p.id === id).parts.map(i => BOOK.parts[i]).filter(p => p.kind === 'fard').map(p => p.raks);
  assert.deepEqual(['fajr', 'zuhr', 'asr', 'maghrib', 'isha'].map(fard), [[2], [4], [4], [3], [4]]);
  for (const [id, p] of Object.entries(BOOK.parts)) {
    assert.ok(p.name && ['fard', 'sunna', 'vajib'].includes(p.kind), id);
    for (let r = 1; r <= p.raks; r++) {
      const s = p.steps.filter(x => x.rak === r), last = r === p.raks, sit = last || r === 2;
      assert.deepEqual(s.map(x => x.pose), ['stand', 'bow', 'stand', 'sujud', 'sit', 'sujud', ...sit ? ['sit'] : [], ...last ? ['salamR', 'salamL'] : []], `${id}, ракаат ${r}`);
      const t = s[0].texts; assert.ok(t.includes('fatiha') && t.includes('bismillah')); assert.equal(t.includes('sana'), r === 1); assert.equal(t.includes('taawwuz'), r === 1);
      assert.equal(t.some(x => x.sura === 'choice'), p.kind !== 'fard' || r < 3, `сура: ${id}, ракаат ${r}`); assert.equal(t.includes('qunut'), p.kind === 'vajib' && r === 3);
      if (sit) { assert.ok(s[6].texts.includes('tashahhud')); assert.equal(s[6].texts.includes('salawat'), last); }
    }
    assert.ok(p.steps.every(s => s.rak >= 1 && s.rak <= p.raks && s.title && BOOK.how[s.how] && s.note), id);
    p.steps.forEach((s, i) => { assert.notEqual(s.pose, p.steps[i + 1]?.pose, 'две одинаковые позы подряд: ' + id); for (const t of s.texts) assert.ok(typeof t === 'string' ? BOOK.texts[t] : t.sura === 'choice', `${id}: ${t}`); });
  }
});

test('посторонних знаков нет', () => {
  const AR = /^[\u0621-\u063a\u0640-\u0655\u0670\u0671\u06d6-\u06ed \n]+$/, TR = /^[А-Яа-яʼ \n-]+$/, RU = /^[\p{Script=Cyrillic}\u0301\d\s«»“”‘’'"—–…ʼ.,:;!?()[\]/%-]*$/u;
  const one = (x, at) => { assert.match(x.ar, AR, at); assert.match(x.tr, TR, at); assert.ok(!/ьь|([а-я])\1\1/.test(x.tr), 'транскрипция: ' + at); assert.match(x.ru, RU, at); for (const s of [x.ar, x.tr, x.ru]) assert.ok(s === s.trim() && !/ {2}/.test(s), at); };
  for (const [i, t] of Object.entries(BOOK.texts)) one(t, i);
  for (const s of BOOK.suras) for (const a of s.ayat) one(a, `${s.n}:${a.n}`);
  const own = JSON.stringify([BOOK.start, BOOK.wudu, BOOK.how, BOOK.prayers, BOOK.madhhab, BOOK.warn]); assert.ok(!/[\u0600-\u06ff\ufffd<>]/.test(own), 'в наших пояснениях лишние знаки');
});
