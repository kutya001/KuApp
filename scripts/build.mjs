/* Сборка для Vercel: копия сайта в dist/ + адрес Supabase из переменных окружения + версия кэша.
 *   SUPABASE_URL                 https://<проект>.supabase.co
 *   SUPABASE_PUBLISHABLE_KEY     публичный ключ sb_publishable_… (или прежний SUPABASE_ANON_KEY)
 * Без переменных остаётся то, что записано в shared/js/config.js. Запуск у себя: node scripts/build.mjs */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = path.join(ROOT, 'dist');
const SITE = ['index.html', 'manifest.json', 'sw.js', 'icon-256.png', 'icon-512.png', 'link.html', 'connect.html', 'links', 'platform', 'shared', 'apps', 'workouts'];
const fail = (m) => { console.error('Сборка остановлена: ' + m); process.exit(1); };

const env = process.env;
const url = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
if (!url !== !key) fail('задайте обе переменные — SUPABASE_URL и SUPABASE_PUBLISHABLE_KEY');
if (url && !/^https:\/\/[\w.-]+$/.test(url)) fail('SUPABASE_URL должен выглядеть как https://<проект>.supabase.co');
let role = '';
try { role = JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString()).role; } catch {}
if (key.startsWith('sb_secret_') || role === 'service_role') fail('это секретный ключ, он открывает всю базу. Нужен публичный: sb_publishable_…');

fs.rmSync(OUT, { recursive: true, force: true });
for (const f of SITE) fs.cpSync(path.join(ROOT, f), path.join(OUT, f), { recursive: true });
if (url) fs.writeFileSync(path.join(OUT, 'shared/js/config.js'), `/* записано сборкой */\nwindow.KUAPP_CONFIG = ${JSON.stringify({ supabaseUrl: url, supabaseKey: key })};\n`);

// На рабочем сайте корень всегда «/». Прямая запись избавляет браузер от лишних запросов по адресу /a/<id>/
const page = path.join(OUT, 'index.html'), html = fs.readFileSync(page, 'utf8').replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n<base href="/">');
if (!html.includes('<base href="/">')) fail('в index.html не найдено место для <base>');
fs.writeFileSync(page, html);

// Версия кэша — отпечаток всех файлов: новая выкладка предложит игрокам обновление, пустая — нет
const hash = crypto.createHash('sha256');
const files = fs.readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath || e.path, e.name)).sort();
for (const f of files) hash.update(path.relative(OUT, f)).update(fs.readFileSync(f));
const version = hash.digest('hex').slice(0, 12), sw = path.join(OUT, 'sw.js');
const src = fs.readFileSync(sw, 'utf8'), out = src.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
if (src === out) fail('в sw.js не найдена строка const VERSION');
fs.writeFileSync(sw, out);
console.log(`dist/: ${files.length} файлов, версия ${version}, Supabase ${url ? new URL(url).host : 'из shared/js/config.js'}`);
