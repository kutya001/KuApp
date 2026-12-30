/* Проверка содержания курса: node scripts/course-check.mjs [ko|en] [начало номера урока]   — например a1-09, ko travel. Без языка — оба.
 * Файлы читаются по порядку, слово из фразы должно быть введено раньше: строкой * (учим), ~ (просто перевод) или = (пример правила). */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../apps/dictionary/js/course.js'), args = process.argv.slice(2), langs = ['en', 'ko'].filter((l) => args.includes(l)), only = args.filter((a) => !['en', 'ko'].includes(a)); let bad = 0;
for (const lang of langs.length ? langs : ['en', 'ko']) {
C.use(lang); const DIR = new URL(`../apps/dictionary/courses/${lang}/`, import.meta.url).pathname;
const read = (re) => fs.readdirSync(DIR).filter((f) => re.test(f)).sort().flatMap((f) => C.parse(fs.readFileSync(path.join(DIR, f), 'utf8'), f));
const core = read(/^[abk]\d.*\.txt$/), goals = fs.readdirSync(DIR).filter((f) => /^goal-/.test(f));
const show = (r, name) => { const l = r.out.filter((s) => !only.length || only.some((o) => s.startsWith(o))); l.forEach((s) => console.log(s)); bad += l.length; console.log(`— ${name}: уроков, тем и слов:`, JSON.stringify(r.stat)); };
show(C.check(core), lang + ', основа');
for (const g of goals) { const x = C.parse(fs.readFileSync(path.join(DIR, g), 'utf8'), g), ids = new Set(x.map((u) => u.id)), r = C.check(C.order(core, x)); r.out = r.out.filter((s) => ids.has(s.split(' ')[0])); for (const u of x) if (!core.some((c) => c.id === u.after)) r.out.push(`${u.id} нет урока ${u.after}, после которого он стоит`); show(r, g); }
}
console.log(bad ? `Замечаний: ${bad}` : 'Замечаний нет'); process.exitCode = bad ? 1 : 0;
