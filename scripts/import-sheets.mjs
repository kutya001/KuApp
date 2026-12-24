/* Перенос данных из прежней Google Таблицы в Supabase.
 *   1. В таблице на каждом нужном листе: Файл → Скачать → CSV. Имя файла = имя листа: sys_Users.csv, sys_Scores.csv,
 *      sys_Logs.csv, dict_languages.csv, dict_categories.csv, dict_words.csv, dict_ratings.csv. Каких-то нет — не страшно.
 *   2. node scripts/import-sheets.mjs папка > import.sql
 *   3. Выполнить import.sql в Supabase → SQL Editor (миграции уже применены). Файл с данными людей в репозиторий не класть.
 * Повторный запуск не задваивает игроков, языки, категории, слова и рейтинг; очки и журнал переносятся только в пустые таблицы. */
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) { console.error('Укажите папку с CSV: node scripts/import-sheets.mjs папка > import.sql'); process.exit(1); }

function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const sheet = (name) => {
  const f = path.join(dir, name + '.csv');
  if (!fs.existsSync(f)) { console.error(`${name}: файла нет, пропущен`); return []; }
  return parseCsv(fs.readFileSync(f, 'utf8')).slice(1).filter((r) => r.some((c) => c.trim())).map((r) => r.map((c) => c.trim().replace(/^'(?==)/, '')));
};
const q = (v, max = 1e6) => `'${[...String(v ?? '').replace(/\0/g, '')].slice(0, max).join('').replace(/'/g, "''")}'`;
const num = (v, max = 1e15) => Math.min(max, Math.max(0, Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0));
const int = (v, max) => Math.round(num(v, max));
const time = (v) => { const d = new Date(v); return v && !isNaN(d) ? `'${d.toISOString()}'` : 'now()'; };
const PID = /^P-[A-Z2-9]{6}$/;

const out = ['begin;'];
/** Вставка частями по 500 строк. */
function insert(name, table, cols, rows, tail = 'on conflict do nothing', guard = '') {
  console.error(`${name}: ${rows.length} строк`);
  for (let i = 0; i < rows.length; i += 500) {
    const values = rows.slice(i, i + 500).map((r) => `(${r.join(', ')})`).join(',\n  ');
    out.push(guard ? `insert into ${table} (${cols})\nselect * from (values\n  ${values}\n) v (${cols}) where ${guard} ${tail};` : `insert into ${table} (${cols}) values\n  ${values}\n${tail};`);
  }
}
const uniq = (rows, key) => [...new Map(rows.map((r) => [key(r), r])).values()];

// ID, Email, Password, Role, TotalXP, CreatedAt, Status, Name — пароли прежних версий не переносятся: логин и пароль выдаёт администратор («Управление» → «Игроки» → «Без логина»)
const users = uniq(sheet('sys_Users').filter((r) => PID.test(r[0])), (r) => r[0]);
const ids = new Set(users.map((r) => r[0]));
insert('sys_Users', 'public.players', 'id, name, role, status, total_xp, created_at', users.map((r) =>
  [q(r[0]), q(r[7], 40), q(r[3] === 'admin' ? 'admin' : 'player'), q(r[6] === 'blocked' ? 'blocked' : 'active'), int(r[4]), time(r[5])]));

// Timestamp, Email (= ID), AppID, RawScore, XP
out.push('create temporary table import_empty on commit drop as select not exists (select 1 from public.scores) as scores, not exists (select 1 from public.app_events) as events;');
insert('sys_Scores', 'public.scores', 'player_id, app_id, raw_score, xp, created_at', sheet('sys_Scores').filter((r) => ids.has(r[1])).map((r) =>
  [q(r[1]), q(r[2], 64), `${num(r[3])}::double precision`, int(r[4], 1e6), `${time(r[0])}::timestamptz`]), '', '(select scores from import_empty)');

// Timestamp, Email, AppID, EventType, Details. Адреса гостей из старых записей не переносятся
insert('sys_Logs', 'public.app_events', 'created_at, who, app_id, type, details', sheet('sys_Logs').filter((r) => r[3]).map((r) =>
  [`${time(r[0])}::timestamptz`, q(ids.has(r[1]) || /^Гость [0-9A-Z]{4,8}$/.test(r[1]) ? r[1] : 'Гость', 40), q(r[2], 64), q(r[3], 48), q(r[4], 300)]), '', '(select events from import_empty)');

insert('dict_languages', 'public.dict_languages', 'code, name', uniq(sheet('dict_languages').filter((r) => r[0]), (r) => r[0]).map((r) => [q(r[0], 16), q(r[1] || r[0], 80)]));
insert('dict_categories', 'public.dict_categories', 'id, name, icon', uniq(sheet('dict_categories').filter((r) => r[0]), (r) => r[0]).map((r) => [q(r[0], 64), q(r[1] || r[0], 80), q(r[2], 16)]));
insert('dict_words', 'public.dict_words', 'category, lang_from, word_from, lang_to, word_to, transcription',
  uniq(sheet('dict_words').filter((r) => r[2] && r[4]), (r) => r.slice(0, 5).join('\u0001')).map((r) => [q(r[0], 64), q(r[1], 16), q(r[2], 300), q(r[3], 16), q(r[4], 300), q(r[5], 300)]), '',
  'not exists (select 1 from public.dict_words w where (w.category, w.lang_from, w.word_from, w.lang_to, w.word_to) = (v.category, v.lang_from, v.word_from, v.lang_to, v.word_to))');
insert('dict_ratings', 'public.dict_ratings', 'player_id, words_learned, quizzes_done, quiz_score', uniq(sheet('dict_ratings').filter((r) => ids.has(r[0])), (r) => r[0]).map((r) =>
  [q(r[0]), int(r[1], 1e6), int(r[2], 1e6), int(r[3], 100)]));
out.push(`insert into public.play_time (who, app_id, sessions, seconds, last_at)
select who, app_id, count(*), sum(case when details ~ '^\\d{1,9}$' then details::integer else 0 end), max(created_at) from public.app_events where type = 'session' group by who, app_id
on conflict (who, app_id) do update set sessions = excluded.sessions, seconds = excluded.seconds, last_at = excluded.last_at;`);
out.push('commit;');
console.log(out.join('\n\n'));
