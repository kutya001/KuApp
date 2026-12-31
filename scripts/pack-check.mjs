/* Проверка наборов «Студии языка»: node scripts/pack-check.mjs [en|ko] [имя набора…]   — например en words-1, ko job-it. Без имён — все файлы.
 * --write — пересобрать перечень apps/dictionary/packs/index.json: названия, описания и настоящее число слов берутся из файлов.
 * Набора ещё нет — в перечне остаётся n: 0, и приложение его не показывает. Правила содержания — Packs.check в apps/dictionary/js/packs.js. */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const req = createRequire(import.meta.url), C = req('../apps/dictionary/js/course.js'), P = req('../apps/dictionary/js/packs.js');
export const DIR = fileURLToPath(new URL('../apps/dictionary/packs/', import.meta.url));
/** Прочитать наборы языка → { packs, out } — разобранные файлы и замечания. */
export function readAll(lang, only = [], dir = DIR) {
  const out = [], packs = [], here = path.join(dir, lang), files = fs.existsSync(here) ? fs.readdirSync(here).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)) : [], known = P.names(lang);
  for (const f of files) if (!known.includes(f)) out.push(`${lang}/${f}: такого набора нет в списке — приложение его не увидит`);
  for (const f of known.filter((f) => files.includes(f))) { try { const p = P.parse(fs.readFileSync(path.join(here, f + '.txt'), 'utf8'), f); packs.push(p); if (!only.length || only.includes(f)) { C.use(lang); out.push(...P.check(p, lang, f).map((s) => `${lang}/${s}`)); } } catch (e) { out.push(`${lang}/${e.message}`); } }
  out.push(...P.clash(packs.filter((p) => p.kind === 'words')).filter((s) => !only.length || only.includes(s.split(':')[0])).map((s) => `${lang}/${s}`));
  return { packs, out, missing: known.filter((f) => !files.includes(f)) };
}
/** Перечень: все возможные наборы, у отсутствующих n = 0. */
export const listOf = (lang, packs) => P.names(lang).map((id) => { const p = packs.find((x) => x.id === id); return p ? P.card(p) : { id, kind: P.kindOf(id), title: '', about: '', icon: '', n: 0, parts: 0 }; });
export const text = (o) => `{\n${Object.entries(o).map(([l, a]) => `  "${l}": [\n${a.map((x) => '    ' + JSON.stringify(x)).join(',\n')}\n  ]`).join(',\n')}\n}\n`;

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2), write = args.includes('--write'), langs = ['en', 'ko'].filter((l) => args.includes(l)), only = args.filter((a) => !['en', 'ko', '--write'].includes(a)), index = {}; let bad = 0;
  for (const lang of ['en', 'ko']) {
    const r = readAll(lang, only); index[lang] = listOf(lang, r.packs); if (langs.length && !langs.includes(lang)) continue;
    r.out.slice(0, 200).forEach((s) => console.log(s)); if (r.out.length > 200) console.log(`… и ещё ${r.out.length - 200}`); bad += r.out.length;
    console.log(`— ${lang}: наборов ${r.packs.length}, слов и выражений ${r.packs.reduce((n, p) => n + (p.kind === 'grammar' ? 0 : p.items.length), 0)}${r.missing.length ? `, ещё нет: ${r.missing.join(' ')}` : ''}`);
  }
  const file = path.join(DIR, 'index.json'), now = text(index), was = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (write) { fs.writeFileSync(file, now); console.log('Перечень записан: packs/index.json'); } else if (now !== was) { console.log('Перечень packs/index.json устарел: node scripts/pack-check.mjs --write'); bad++; }
  console.log(bad ? `Замечаний: ${bad}` : 'Замечаний нет'); process.exitCode = bad ? 1 : 0;
}
