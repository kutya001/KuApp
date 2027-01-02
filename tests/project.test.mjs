/* Целостность проекта: каталог, архитектура приложений, синтаксис, внешние зависимости, темы, работа без сети. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const has = f => fs.existsSync(path.join(ROOT, f));
const catalog = JSON.parse(read('apps/index.json')).categories.flatMap(c => c.games);
const apps = fs.readdirSync(path.join(ROOT, 'apps'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
const pages = ['index.html', ...apps.map(id => `apps/${id}/index.html`), 'apps/dictionary/words.html'];      // «Мои слова» — второй экран «Студии языка»
/** Локальные файлы, которые подключает страница. */
const linked = p => [...read(p).matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^":#]+)"/g)].map(m => path.join(path.dirname(p), m[1]));

test('каталог: у каждого приложения своя папка, id не повторяются, лишних папок нет', () => {
  assert.equal(new Set(catalog.map(g => g.id)).size, catalog.length);
  for (const g of catalog) { assert.equal(g.file, g.id + '/index.html'); assert.ok(has('apps/' + g.file), g.file); }
  assert.deepEqual(apps.filter(id => !catalog.some(g => g.id === id)), []);
});

test('программы Тренера: каталог и файлы читаются', () => {
  for (const w of JSON.parse(read('workouts/index.json'))) assert.ok(JSON.parse(read('workouts/' + w.file)).programs.length, w.file);
});

for (const p of pages) {
  test('страница ' + p, () => {
    const html = read(p), dir = path.dirname(p), files = linked(p);
    for (const f of files) assert.ok(has(f), 'нет файла ' + f);
    const ext = [...html.matchAll(/(?:<script[^>]*\bsrc=|<link[^>]*\bhref=|@import\s+url\()\s*["']?(https?:\/\/[^"')\s>]+)/g)].map(m => m[1]);
    assert.deepEqual(ext, [], 'внешние скрипты, стили и шрифты не работают без сети');
    // обычные скрипты живут в общей области видимости: вместе они тоже должны разбираться, без повторных объявлений
    const own = files.filter(f => f.endsWith('.js') && (p === 'index.html' ? f.startsWith('platform/') : f.startsWith(dir + '/')));
    assert.ok(own.length, 'код вынесен в отдельные файлы');
    for (const f of own) assert.doesNotThrow(() => new vm.Script(read(f), { filename: f }));
    assert.doesNotThrow(() => new vm.Script(own.map(read).join('\n;\n')), 'скрипты страницы вместе');
    assert.ok(files.includes('shared/js/theme.js') && files.includes('shared/css/themes.css'), 'подключены темы');
    if (p === 'index.html') return;
    assert.deepEqual(fs.readdirSync(path.join(ROOT, dir, 'js')).filter(f => !pages.some(q => path.dirname(q) === dir && linked(q).includes(path.join(dir, 'js', f)))), [], 'неподключённые скрипты');
    const code = (html + own.map(read).join('\n')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /localStorage\.clear\(/, 'стирает вход и сохранения других игр');
    assert.doesNotMatch(code, /(^|[^.\w$])(alert|confirm|prompt)\(/m, 'системные окна: нужен KuArcade.confirm / alert');
    assert.doesNotMatch(code, /script\.google\.com|api\.github\.com/, 'данные идут только через KuCloud');
  });
}

test('облачные сохранения: у каждого приложения с сохранениями есть префиксы, ключи входа не попадают', () => {
  const src = read('platform/js/saves.js').match(/const SAVE_KEYS = (\{[\s\S]*?\n\});/)[1];
  const keys = new Function('LS', 'return ' + src)({ favs: 'kuapp_favs' });
  assert.deepEqual(Object.keys(keys).filter(id => id && !apps.includes(id)), []);
  const all = Object.values(keys).flat();
  for (const secret of ['kuapp_auth', 'kuapp_secret', 'kuapp_user', 'kuapp_pid', 'cms_cfg', 'mcg_guest_scores', 'kuapp_device_ai']) assert.ok(!all.some(p => secret.startsWith(p)), secret);
});

test('облачные сохранения: ключи, которые пишут игры, есть в списке', () => {
  const src = read('platform/js/saves.js').match(/const SAVE_KEYS = (\{[\s\S]*?\n\});/)[1], keys = new Function('LS', 'return ' + src)({ favs: 'kuapp_favs' });
  // копии данных с сервера, готовые поля судоку, список удалённых миров (сами миры — в kucraft_worlds), служебное управление и рынок со своими таблицами
  const local = ['wl_cache', 'sudoku2_pool', 'sudoku2_cache', 'kucraft_deleted', 'trainer_docs', 'stroymarket_data', 'cms_programs', 'cms_cfg', 'kuapp_device_ai', 'kuapp_device_tables', 'kuapp_device_side', 'kuapp_device_plan_days', 'kuapp_device_share', 'kuapp_device_namaz'];
  const files = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(d, e.name)) : /\.(js|html)$/.test(e.name) ? [path.join(d, e.name)] : []);
  let n = 0;
  for (const app of apps) {
    const code = files('apps/' + app).map(read).join('\n'), found = new Set(), add = (re, t = code) => { for (const m of t.matchAll(re)) found.add(m[1]); };
    for (const m of code.matchAll(/\b(?:KEYS?|K|LS)\s*=\s*\{([^;]*?)\}\s*[;,]/g)) add(/['"`]([a-zA-Z0-9_]{2,40})[_$'"`{]/g, m[1]);
    add(/\b[A-Z_]*(?:KEY|LS|SAVE)[A-Z_]*\s*=\s*['"`]([\w\-:.]{2,40})['"`]/g); add(/(?:localStorage\.(?:set|get|remove)Item|store\.(?:get|set|del|json))\(\s*['"`]([\w\-:.]{2,40})/g);
    for (const k of found) { n++; assert.ok(local.includes(k) || (keys[app] || []).some(p => k.startsWith(p)), `${app}: «${k}» останется только на устройстве`); }
  }
  assert.ok(n > 120, 'найдено ключей: ' + n);
});

test('ярлыки: у каждого приложения есть описание и картинки', () => {
  for (const g of catalog) {
    const m = JSON.parse(read(`links/${g.id}.json`));
    assert.equal(m.name, g.name); assert.equal(m.start_url, '../?app=' + g.id);
    for (const i of m.icons) assert.ok(has('links/' + i.src), i.src);
    const own = JSON.parse(read(`links/a/${g.id}.json`));                 // своя установка: у каждого приложения отдельная область адресов
    assert.equal(own.name, g.name); assert.deepEqual([own.id, own.start_url, own.scope], Array(3).fill(`/a/${g.id}/`));
    for (const i of own.icons) assert.ok(has('links/a/' + i.src), i.src);
    assert.ok([undefined, 'landscape', 'portrait'].includes(g.orient), g.id);
  }
  const all = JSON.parse(read('manifest.json')), old = JSON.parse(read('links/pages.json'));
  for (const s of all.shortcuts) { assert.ok(has(s.icons[0].src), s.name); assert.ok(s.url.startsWith(all.scope), s.name + ': ярлык вне области'); }
  assert.deepEqual([all.id, all.start_url, all.scope], ['./', './app/', './app/'], 'область KuApp не должна накрывать /a/<id>/: иначе отдельные приложения не ставятся');
  assert.ok(JSON.parse(read('vercel.json')).rewrites.some(r => r.source === '/app/')); assert.equal(old.id, './');
  for (const s of old.shortcuts) assert.ok(has('links/' + s.icons[0].src), s.name);
});

test('Service Worker: файлы оболочки существуют', () => {
  const list = read('sw.js').match(/const SHELL_FILES = \[([\s\S]*?)\];/)[1];
  for (const m of list.matchAll(/'\.\/([^']+)'/g)) assert.ok(has(m[1]), m[1]);
});

test('инструкции: файлы разбираются, шаги заполнены, лишних нет', () => {
  const good = (g, name) => {
    assert.ok(g.about && g.about.length <= 120, name + ': about'); assert.ok(g.steps.length >= 3 && g.steps.length <= 6, name + ': шагов от 3 до 6');
    for (const s of g.steps) { assert.ok(s.icon && s.title && s.text, name + ': пустой шаг'); assert.ok(s.title.length <= 40 && Math.max(s.text.length, (s.pc || '').length) <= 230, `${name}: длинный шаг «${s.title}»`); }
    assert.ok((g.tips || []).length <= 4, name + ': советов не больше четырёх');
  };
  for (const id of apps) assert.ok(fs.existsSync(path.join(ROOT, `shared/guides/${id}.json`)), 'нет инструкции: ' + id);
  for (const f of fs.readdirSync(path.join(ROOT, 'shared/guides'))) {
    const id = f.replace(/\.json$/, ''), g = JSON.parse(read('shared/guides/' + f));
    assert.ok(id === 'platform' || apps.includes(id), 'нет приложения ' + id); good(g, id);
    if (id === 'platform') { assert.equal(new Set(g.topics.map(t => t.id)).size, g.topics.length); for (const t of g.topics) { assert.ok(t.id && t.icon && t.title); good(t, t.id); } }
  }
});

test('версии: номера и даты по порядку, записи заполнены, ссылки ведут на приложения', () => {
  const list = new Function(read('platform/js/changelog.js').match(/const CHANGELOG = \[[\s\S]*?\n\];/)[0] + 'return CHANGELOG')();
  const num = v => v.split('.').reduce((s, p, i) => s + p * 1e6 / 1e3 ** i, 0);
  list.forEach((r, i) => {
    assert.match(r.v, /^\d+\.\d+(\.\d+)?$/); assert.match(r.date, /^\d{4}-\d\d-\d\d$/); assert.ok(r.title && r.items.length, r.v);
    if (i) { assert.ok(num(list[i - 1].v) > num(r.v), 'порядок номеров: ' + r.v); assert.ok(list[i - 1].date >= r.date, 'порядок дат: ' + r.v); }
    for (const [kind, text, app] of r.items) { assert.ok(['new', 'better', 'fix'].includes(kind) && text, r.v); if (app) assert.ok(apps.includes(app), app); }
  });
});

test('сборка для Vercel: адрес сервера подставляется, секретный ключ не принимается', () => {
  const build = env => execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: ROOT, env: { PATH: process.env.PATH, ...env }, stdio: 'pipe' }).toString();
  assert.throws(() => build({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_secret_123' }));
  assert.throws(() => build({ SUPABASE_URL: 'https://x.supabase.co' }));
  build({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_123' });
  assert.match(read('dist/shared/js/config.js'), /https:\/\/x\.supabase\.co.*sb_publishable_123/);
  assert.match(read('dist/sw.js'), /const VERSION = '[0-9a-f]{12}'/);
  assert.ok(read('dist/index.html').indexOf('<base href="/">') < read('dist/index.html').search(/<(script|link)\b/), 'пути от корня — до первой ссылки');
  for (const g of catalog) assert.ok(has('dist/apps/' + g.file));
  fs.rmSync(path.join(ROOT, 'dist'), { recursive: true });
});

test('в репозитории нет секретных ключей', () => {
  assert.doesNotMatch(read('shared/js/config.js'), /sb_secret_|service_role/);
});

test('выбор проверок: каждая группа и каждый тест записаны в tests/check.py', () => {
  const t = JSON.parse(execFileSync('python3', ['tests/check.py', '--table'], { cwd: ROOT }).toString()), src = read('tests/browser_test.py');
  const names = [...src.slice(src.indexOf('\nGROUPS = {')).split('\n}')[0].matchAll(/'(\w+)': /g)].map(m => m[1]).concat('offline').sort();
  assert.deepEqual(Object.keys(t.groups).sort(), names);
  assert.deepEqual(Object.keys(t.node).sort(), fs.readdirSync(path.join(ROOT, 'tests')).filter(f => f.endsWith('.test.mjs')).map(f => f.slice(0, -9)).sort());
  const ids = new Set(catalog.map(g => g.id));
  for (const [g, apps] of Object.entries({ ...t.groups, ...t.node })) for (const a of apps) if (a !== 'net') assert.ok(ids.has(a), `${g}: нет приложения ${a}`);
  for (const a of ids) assert.ok(Object.entries(t.groups).some(([g, v]) => v.includes(a)), 'никто не проверяет ' + a);
  for (const f of t.files) assert.ok(has(f) || fs.readdirSync(path.join(ROOT, path.dirname(f))).some(n => n.startsWith(path.basename(f))), 'нет файла ' + f);
});
