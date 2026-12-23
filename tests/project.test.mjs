/* Целостность проекта: каталог, синтаксис, отсутствие внешних зависимостей, офлайн-набор. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const has = f => fs.existsSync(path.join(ROOT, f));
const catalog = JSON.parse(read('apps/index.json')).categories.flatMap(c => c.games);
const pages = ['index.html', ...fs.readdirSync(path.join(ROOT, 'apps')).filter(f => f.endsWith('.html')).map(f => 'apps/' + f)];

test('каталог: файлы на месте, id не повторяются, лишних страниц нет', () => {
  assert.equal(new Set(catalog.map(g => g.id)).size, catalog.length);
  for (const g of catalog) assert.ok(has('apps/' + g.file), g.file);
  const listed = new Set(catalog.map(g => 'apps/' + g.file));
  assert.deepEqual(pages.filter(p => p !== 'index.html' && !listed.has(p)), []);
});

test('программы Тренера: каталог и файлы читаются', () => {
  for (const w of JSON.parse(read('workouts/index.json'))) assert.ok(JSON.parse(read('workouts/' + w.file)).programs.length, w.file);
});

for (const p of pages) {
  test('страница ' + p, () => {
    const html = read(p);
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/type="(?!text\/javascript|module)/.test(m[1])) continue;
      assert.doesNotThrow(() => new Function(m[2]), 'синтаксис скрипта');
    }
    const ext = [...html.matchAll(/(?:<script[^>]*\bsrc=|<link[^>]*\bhref=|@import\s+url\()\s*["']?(https?:\/\/[^"')\s>]+)/g)].map(m => m[1]);
    assert.deepEqual(ext, [], 'внешние скрипты, стили и шрифты не работают без сети');
    for (const m of html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*\brel="stylesheet"[^>]*\bhref)="([^":]+)"/g)) {
      assert.ok(has(path.join(path.dirname(p), m[1])), 'нет файла ' + m[1]);
    }
    if (p !== 'index.html') {
      const code = html.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      assert.doesNotMatch(code, /localStorage\.clear\(/, 'стирает вход и сохранения других игр');
      assert.doesNotMatch(code, /(^|[^.\w$])(alert|confirm|prompt)\(/m, 'системные окна: нужен KuArcade.confirm / alert');
    }
  });
}

test('Service Worker: файлы оболочки существуют; предзагрузка Конструктора — тоже', () => {
  const shell = read('sw.js').match(/const SHELL = \[([\s\S]*?)\];/)[1];
  for (const m of shell.matchAll(/'\.\/([^']+)'/g)) assert.ok(has(m[1]), m[1]);
  const vendor = read('index.html').match(/urls\.push\(\.\.\.\[([^\]]+)\]\.map\(f => '\.\/apps\/vendor\/'/)[1];
  for (const m of vendor.matchAll(/'([^']+)'/g)) assert.ok(has('apps/vendor/' + m[1]), m[1]);
});

test('адрес сервера одинаков в index.html и kunet.js', () => {
  const url = /https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/;
  assert.equal(read('index.html').match(url)[0], read('apps/kunet.js').match(url)[0]);
});
