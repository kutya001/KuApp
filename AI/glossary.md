# Глоссарий

Термины предметной области и как они называются в коде и базе.

| Термин | В коде / в базе | Пояснение |
|---|---|---|
| Платформа, оболочка | `index.html`, `platform/` | Каталог, вход, разделы, запуск приложений в `<iframe>` |
| Приложение / игра | `apps/<id>/`, запись в `apps/index.json` | `id` — ключ статистики, избранного и очков |
| Утилиты | `trainer`, `dictionary`, `tpb`, `marketplace` (категория `tools`) | Не игры |
| PlatformAPI | `window.parent.PlatformAPI` | API платформы для приложений: `user`, `gameplay`, `system`, `ui` |
| KuCloud | `shared/js/cloud.js` | Связь с Supabase: `user`, `query`, `rpc`, `login`, `channel` |
| Аккаунт | `players.login`, `players.auth_uid`, функция `account` | Логин и пароль; в Supabase Auth — `<логин>@players.kuapp.invalid` |
| Персональный ID | `P-XXXXXX`; `players.id`; `localStorage.kuapp_pid` | Постоянный, не зависит от логина |
| Билет регистрации | `private.signups`, `signup_begin` | Действует 2 минуты; без него триггер не пустит нового пользователя |
| Управление | `platform/js/admin.js`, функции `admin_*` | Раздел администратора |
| На сайте, приглашение | `private.online`, `online_ping`; `private.invites`, канал `player:<ID>` | Раздел «Онлайн», `platform/js/online.js` |
| Итог партии | `sess.result`, `room_result`; `matches`, `game_stats` | Засчитан, если подтвердили оба или признал проигравший |
| Облачные сохранения | `platform/js/saves.js`, `SAVE_KEYS`, `player_saves` | Ключи игр из `localStorage`; расхождение решает игрок |
| Документы | `content_docs`, пути `workouts/…`, `apps/index.json` | Правки администратора поверх файлов сайта |
| Очки и XP | `submitScore` → `submit_score`; `scores`, `players.total_xp` | Отправляют 7 приложений: bounce, breakout, minesweeper, snake, sudoku, trainer, wallrush |
| Журнал | `app_events`: `login`, `register`, `admin_player`, `session`, `guest_score` … | Полный — администратору, остальным сводка `session_stats()` |
| Тема | `KuTheme`, `kuapp_theme`: `neon`, `light`, `dark`, `warm` | `data-theme` на `<html>`, событие `ku-theme` |
| KuNet, игра по сети | `shared/js/kunet.js`, функции `room_*` | Пошаговые игры вдвоём, комнаты до 6 ч |
| Неоновая аркада, набор стиля | `shared/css/ku-arcade.css`, `shared/js/ku-arcade.js`, классы `ku-*` | Единый набор элементов игр |
| СтройМаркет | `apps/marketplace/`, `market_*` | Вошедшим — общий рынок, гостю — демо на устройстве |
| Кэш приложения | `VERSION` в `sw.js` | Сборка подставляет отпечаток содержимого |
| Каталог | `apps/index.json` → `categories[].games[]` | Категории: `arcade`, `sport`, `puzzle`, `logic`, `tools` |
| Метки каталога | `tags`: `online`, `duo`, `daily` | «По сети», «вдвоём», «игра дня»; по ним работают фильтры |
| Роль | `admin`, `player`; на клиенте ещё `guest` | Гость — без токена, играет только локально |
| Гость | `localStorage.kuapp_guest`, «Гость XXXXXX» | Анонимный идентификатор вместо IP |
| Только прирост | например `snake_awarded`, `bounce2_sent`, `sudoku2_sent` | Учёт уже начисленного — повтор и сброс прогресса очков не дают |
| Сессия приложения | `system.logSession(appId, sec)`, `EventType` = `session` | Пишется платформой при закрытии, если больше 5 с |
| Комната | код из 4 символов; `seat` 0 — создатель, 1 — гость | Состояние отправляется целиком с ожидаемой версией |
| Идентификатор сетевой игры | `game`: `tictac`, `tictac_4`, `reversi`, `reversi_6`, `billiard2` … | Новый формат состояния → новый идентификатор |
| Внутри платформы | `html.ku-embedded` (в утилитах — `html.in-platform`) | Игра в iframe: угол ~64×64 под кнопкой «←» платформы |
| Игра дня / испытание дня | метка `daily`; зерно от местной даты | Одинаковая у всех головоломка или трасса на день |
| Тренировка (в играх) | режим или пометка партии | Партия без рекордов, статистики и очков |
| Движок | например `TE` в Тетрисе | Чистая логика игры без DOM, проверяется тестами в Node |
| Тренировочная программа | `workouts/<file>.json` → `programs[].protocol[]` | Шаги `type`: `prep`, `work`, `rest`, `finish`; каталог — `workouts/index.json` |
