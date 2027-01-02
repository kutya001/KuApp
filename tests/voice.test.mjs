// Озвучка: что именно голос произнесёт и как текст делится на предложения
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import '../shared/js/ku-say.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), S = globalThis.KuSay, ru = t => S.speech(t, 'ru').normalize('NFC');

test('числа словами: порядок, род, падеж', () => {
  assert.equal(S.count(1250), 'тысяча двести пятьдесят'); assert.equal(S.count(2001), 'две тысячи один'); assert.equal(S.count(21000), 'двадцать одна тысяча'); assert.equal(S.count(0), 'ноль'); assert.equal(S.count(3000000), 'три миллиона');
  assert.equal(S.count(1_000_000), 'один миллион'); assert.equal(S.count(18, true), 'восемнадцати'); assert.equal(S.count(1000, true), 'тысячи'); assert.equal(S.count(5000, true), 'пяти тысяч');
  for (const [n, e, w] of [[14, 'ого', 'четырнадцатого'], [3, 'ого', 'третьего'], [23, 'ом', 'двадцать третьем'], [3, 'ый', 'третий'], [3, 'ая', 'третья'], [2, 'ый', 'второй'], [40, 'ый', 'сороковой'], [1996, 'ого', 'тысяча девятьсот девяносто шестого'], [2000, 'ый', 'двухтысячный'], [2000, 'ом', 'двухтысячном'], [1900, 'ый', 'тысяча девятисотый'], [100, 'ый', 'сотый'], [2026, 'ом', 'две тысячи двадцать шестом']]) assert.equal(S.nth(n, e), w);
});
test('даты, время, деньги, единицы', () => {
  for (const [a, b] of [
    ['Поездка обошлась в 1 250 сомов.', 'Поездка обошлась в тысяча двести пятьдесят сомов.'],
    ['Родился 14 мая 1996 года.', 'Родился четырнадцатого мая тысяча девятьсот девяносто шестого года.'], ['14 мая мы поехали', 'четырнадцатого мая мы поехали.'], ['05.03.2024', 'пятого марта две тысячи двадцать четвёртого года.'],
    ['В 2019 году переехали.', 'В две тысячи девятнадцатом году переехали.'], ['В 2019 г. переехали.', 'В две тысячи девятнадцатом году переехали.'], ['в мае 2019 переехали', 'в мае две тысячи девятнадцатого года переехали.'], ['в 2019 мы переехали', 'в две тысячи девятнадцатом году мы переехали.'], ['с 2015 до 2019', 'с две тысячи пятнадцатого года до две тысячи девятнадцатого года.'], ['2015–2019', 'две тысячи пятнадцатый, две тысячи девятнадцатый год.'],
    ['Легли в 23:30.', 'Легли в двадцать три тридцать.'], ['в 9:00', 'в девять часов.'], ['в 7:05', 'в семь ноль пять.'],
    ['24,5 л', 'двадцать четыре целых пять десятых литра.'], ['21 км', 'двадцать один километр.'], ['2 мин', 'две минуты.'], ['до 5 км', 'до пяти километров.'], ['скидка 15%', 'скидка пятнадцать процентов.'], ['$100', 'сто долларов.'], ['№ 5', 'номер пять.'], ['купил 3 кг. Потом ушёл', 'купил три килограмма. Потом ушёл.'],
    ['2 книги и 2 стола', 'две книги и два стола.'], ['1 книга, 1 дело, 1 день', 'одна книга, одно дело, один день.'], ['12 книг', 'двенадцать книг.'], ['2-й этаж', 'второй этаж.'], ['8-го числа', 'восьмого числа.'], ['в 2019 сомов', 'в две тысячи девятнадцать сомов.'],
    ['+996 555 12 34 56', 'девятьсот девяносто шесть, пятьсот пятьдесят пять, двенадцать, тридцать четыре, пятьдесят шесть.'], ['и т. д.', 'и так далее.'],
  ]) assert.equal(ru(a), b, a);
});
test('лишнее не произносится, цифр не остаётся', () => {
  assert.equal(ru('Были у **мамы** 😊 — хорошо'), 'Были у мамы - хорошо.'); assert.equal(ru('Смотри https://a.b/c?d=1'), 'Смотри ссылка.'); assert.equal(ru('😊 …'), ''); assert.equal(ru('Өмүр'), 'Омур.'); assert.equal(ru('[[Мама]]'), 'Мама.');
  for (const t of ['18.5 и 1000000', '3/4', '1-2 раза', '0555123456', '12 345 678,90', '1996', 'т1', '100500 сом, 7%', '99999999999999', '10:5', '1.2.3']) assert.doesNotMatch(ru(t), /\d/, t);
  assert.equal(S.speech('It is 9:05, 21 cats in 1996.', 'en'), 'It is nine oh five, twenty-one cats in nineteen ninety-six.');
  assert.equal(S.speech('1,250 apples', 'en'), 'one thousand two hundred and fifty apples.'); assert.equal(S.speech('사과', 'ko'), '사과.'.normalize('NFKD'));
});
test('предложения: границы, сокращения, место в тексте', () => {
  const t = 'Мы приехали в г. Ош. Там живёт А. С. Иванов! Купили 3 кг. Потом ушли… и вернулись.\nНовая строка'; const l = S.split(t);
  assert.deepEqual(l.map(x => x.text), ['Мы приехали в г. Ош.', 'Там живёт А. С. Иванов!', 'Купили 3 кг.', 'Потом ушли…', 'и вернулись.', 'Новая строка']);
  for (const x of l) assert.equal(t.slice(x.at, x.end), x.text);
  const long = 'слово '.repeat(200), parts = S.split(long); assert.ok(parts.length > 4 && parts.every(x => x.text.length <= 220)); assert.equal(parts.map(x => x.text).join(' '), long.trim());
  assert.deepEqual(S.split(' … — '), []); assert.deepEqual(S.split(''), []); assert.equal(S.langOf('Hello there'), 'en'); assert.equal(S.langOf('안녕'), 'ko'); assert.equal(S.langOf('Купил iPhone'), 'ru');
});
test('файлы голоса целы и подписаны', () => {
  const dir = path.join(ROOT, 'shared/voice'), m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')), seen = new Set(['manifest.json', 'LICENSE.txt']); let sum = 0;
  for (const [k, f] of Object.entries(m.files)) { let raw = 0; for (const [n, size] of f.parts) { const b = fs.readFileSync(path.join(dir, n)); seen.add(n); assert.equal(b.length, size, n); assert.ok(size < 25e6); assert.ok(n.includes(createHash('sha256').update(b).digest('hex').slice(0, 8)), n); raw += zlib.gunzipSync(b).length; sum += size; } assert.equal(raw, f.size, k); }
  assert.equal(sum, m.bytes); assert.deepEqual(fs.readdirSync(dir).filter(n => !seen.has(n)), []); assert.match(fs.readFileSync(path.join(dir, 'LICENSE.txt'), 'utf8'), /Open RAIL-M[\s\S]*Use Restrictions/);
});
