/* Проверка содержания курса: node scripts/course-check.mjs [ko|en] [начало номера урока]   — например a1-09, b1, ko travel. Без языка — оба.
 * Файлы читаются по порядку (a0, a1-1 … b2-2; k0 … k3-2), слово из фразы должно быть введено раньше: строкой * (учим), ~ (просто перевод) или = (пример правила).
 * --write — записать перечень файлов courses/index.json (по нему приложение узнаёт, какие уровни уже есть) и строки prefetch в index.html (по ним платформа
 * сохраняет уроки для работы без сети). */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const C = createRequire(import.meta.url)('../apps/dictionary/js/course.js'), ROOT = fileURLToPath(new URL('../apps/dictionary/courses/', import.meta.url));
export const files = (lang) => fs.readdirSync(path.join(ROOT, lang)).filter((f) => /^[abk]\d.*\.txt$/.test(f)).map((f) => f.slice(0, -4)).sort();
export const list = () => Object.fromEntries(['en', 'ko'].map((l) => [l, files(l)]));
export const INDEX = path.join(ROOT, 'index.json'), text = () => JSON.stringify(list(), null, 1) + '\n';
const PAGE = fileURLToPath(new URL('../apps/dictionary/index.html', import.meta.url)), LINKS = /(?:<link rel="prefetch" href="courses\/(?:en|ko)\/[^"]+">\n)+/;
/** Строки prefetch: только основа (первые два уровня) и цели. Старшие уровни приложение докачивает само, лишь для выбранного языка. */
export const links = () => ['en', 'ko'].flatMap((l) => [...files(l).filter((f) => /^[ak][01]/.test(f)), ...['talk', 'travel', 'work', 'it', 'study'].map((g) => 'goal-' + g)].map((f) => `<link rel="prefetch" href="courses/${l}/${f}.txt">\n`)).join('');
export const linked = () => LINKS.exec(fs.readFileSync(PAGE, 'utf8'))?.[0] === links();
/** Номера уроков уровня идут подряд, и уровень совпадает с именем файла. */
export function numbers(name, units) { const lv = name.slice(0, 2); return units.filter((u) => !u.id.startsWith(lv + '-')).map((u) => `${u.id} урок лежит в файле ${name}, а уровень у него другой`); }

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2), langs = ['en', 'ko'].filter((l) => args.includes(l)), only = args.filter((a) => !['en', 'ko', '--write'].includes(a)); let bad = 0;
  for (const lang of langs.length ? langs : ['en', 'ko']) {
    C.use(lang); const DIR = path.join(ROOT, lang), one = (f) => C.parse(fs.readFileSync(path.join(DIR, f + '.txt'), 'utf8'), f), parts = files(lang).map((f) => [f, one(f)]), core = parts.flatMap((p) => p[1]), goals = fs.readdirSync(DIR).filter((f) => /^goal-.*\.txt$/.test(f)).map((f) => f.slice(0, -4));
    const show = (r, name) => { const l = r.out.filter((s) => !only.length || only.some((o) => s.startsWith(o))); l.forEach((s) => console.log(s)); bad += l.length; console.log(`— ${name}: уроков, тем и слов:`, JSON.stringify(r.stat)); };
    const r = C.check(core); r.out.push(...parts.flatMap(([f, u]) => numbers(f, u))); const n = {}; for (const u of core) { const lv = u.id.slice(0, 2); n[lv] = (n[lv] || 0) + 1; if (+u.id.slice(3) !== n[lv]) r.out.push(`${u.id} номера идут не подряд: ожидался ${lv}-${String(n[lv]).padStart(2, '0')}`); }
    r.stat.levels = n; show(r, lang + ', основа');
    for (const g of goals) { const x = one(g), ids = new Set(x.map((u) => u.id)), q = C.check(C.order(core, x)); q.out = q.out.filter((s) => ids.has(s.split(' ')[0])); for (const u of x) if (!core.some((c) => c.id === u.after)) q.out.push(`${u.id} нет урока ${u.after}, после которого он стоит`); show(q, g); }
  }
  if (args.includes('--write')) { fs.writeFileSync(INDEX, text()); fs.writeFileSync(PAGE, fs.readFileSync(PAGE, 'utf8').replace(LINKS, links())); console.log('Перечень записан: courses/index.json и prefetch в index.html'); } else if (!fs.existsSync(INDEX) || fs.readFileSync(INDEX, 'utf8') !== text() || !linked()) { console.log('Перечень courses/index.json устарел: node scripts/course-check.mjs --write'); bad++; }
  console.log(bad ? `Замечаний: ${bad}` : 'Замечаний нет'); process.exitCode = bad ? 1 : 0;
}
