# Автотесты

Настоящий проект Supabase не затрагивается: база для проверок временная, создаётся из `supabase/migrations`.

```bash
node --test                              # логика игр, целостность проекта, база и права
python tests/browser_test.py             # всё в браузере
python tests/browser_test.py farm        # одна группа: platform dictionary market online worlds builder themes news
                                         #   kucraft cache utils diary blockblast mathcross billiard farm farmplay farmqueue farmtale farmtaleph farmlife farmlifeph farm3d launch offline saves progress finance finui finai finchat
                                         #   arcade full puzzles shell classic touch pong art runners
PORT=8801 python tests/browser_test.py farm   # другой порт — чтобы запускать группы одновременно
node tests/supabase-stack.mjs            # сайт с временной базой: http://127.0.0.1:8787
```

**Что поставить один раз**

- Node 20+ — хватает для логики игр и целостности проекта.
- PostgreSQL 16+ и [PostgREST](https://github.com/PostgREST/postgrest/releases) — для базы и браузерных проверок. Путь к
  PostgREST — в переменной `POSTGREST`. Без них проверки базы пропускаются.
- `pip install playwright` и `playwright install chromium` (или путь к готовому браузеру в `CHROMIUM`).

| Файл | Что проверяет |
|---|---|
| `project.test.mjs` | Папки приложений, каталог, синтаксис, нет внешних скриптов и системных окон, темы, сборка для Vercel |
| `games.test.mjs` | Логика Змейки-головоломки, Block Blast, Кроссворда, 2048, Бильярда и Фермы |
| `supabase.test.mjs` | Вход, лимит попыток, права ролей, сохранения, комнаты, словарь, маркет, миры |
| `visits.test.mjs` | Визиты и заявки: приём, лимиты, права, место по IP, сообщения в Telegram, повторная загрузка таблицы |
| `browser_visits.py` | Группа `visits`: «Просмотры» и «Заявки» в «Моём учёте» |
| `company.test.mjs`, `company-db.test.mjs` | «Учёт компаний»: выписки, переводы, отчёты, таблица; роли, чужая компания, пачки, история, напоминания |
| `browser_company.py` | Группа `company`: весь путь от первой компании до удаления на четырёх экранах |
| `studio.test.mjs` | «Студия языка»: содержание курса, сравнение ответов, повторение, уроки на 3–30 минут, тест уровня |
| `korean.test.mjs` | Корейский: чтение и сборка слогов, сравнение ответов, содержание курса, уроки под время |
| `browser_studio.py` | Группа `studio`: урок до конца, все виды заданий, «Мои слова», настройки. Группа `korean`: хангыль, плитки, чтение, переключение языка, нет голоса |
| `spider.test.mjs`, `browser_spider.py` | «Паук»: правила; группа `spider` — стол, перенос, сохранение, рекорды |
| `browser_test.py` | Все приложения на 4 экранах, вход и облако, игра по сети, темы, сохранение, работа без сети |
| `supabase-stack.mjs` | Временный Supabase: Postgres, Data API, анонимный вход |

**Чего стенд не проверяет:** Supabase Realtime (игра по сети идёт на запасном опросе), касания и iOS — для этого
[`PHONE_CHECKLIST.md`](PHONE_CHECKLIST.md).

Логика игр берётся из скриптов приложения по меткам в коде. «Не найден фрагмент» значит, что код переименован, —
поправьте метку в тесте. Проверки прежнего сервера: `node --test legacy/gas/gas.test.mjs`.
