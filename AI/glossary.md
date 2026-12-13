# Глоссарий

Термины предметной области и как они называются в коде и базе.

| Термин | В коде / в базе | Пояснение |
|---|---|---|
| Платформа, оболочка, хаб | `index.html` | Каталог, вход, вкладки, запуск приложений в `<iframe id="app-iframe">` (каждый запуск — новый iframe) |
| Приложение / игра | `apps/<id>.html`, запись в `apps/index.json` | Один самодостаточный HTML-файл; `id` — ключ статистики, избранного и очков |
| Каталог | `apps/index.json` → `categories[].games[]` | Категории: `arcade`, `sport`, `puzzle`, `logic`, `tools` |
| Метки каталога | `tags`: `online`, `duo`, `daily` | «По сети», «вдвоём», «игра дня»; по ним работают фильтры |
| Утилиты | `trainer`, `dictionary`, `tpb`, `marketplace` (категория `tools`) | Не игры; пока в своём стиле, не на `ku-arcade` |
| PlatformAPI | `window.parent.PlatformAPI` | API платформы для приложений: `user`, `db`, `gameplay`, `system`, `ui` |
| Бэкенд, GAS | `gas/Code.gs`, POST `{ action, params, token }` | Прокси к Google Sheets, проверка прав, сетевые комнаты |
| Адрес GAS | `HARDCODED_GAS_URL` (`index.html`), `FALLBACK_URL` (`apps/kunet.js`) | URL веб-приложения Apps Script, вшит в клиент |
| Таблица бэкенда | Script Property `SPREADSHEET_ID` | ID Google Таблицы, без него GAS не работает |
| Действие | `action`: `loginCode`, `logout`, `me`, `addXP`, `read`, `append`, `update`, `batchValues`, `meta`, `addSheets`, `deleteSheet`, `deleteRows`, `room*` | Операция, которую клиент просит у GAS |
| Код доступа | Script Properties `ADMIN_CODE`, `PLAYER_CODE` (по умолчанию `DEFAULT_CODES`) | Вход без логина и пароля: код определяет роль |
| Роль | `admin`, `player`; на клиенте ещё `guest` | Гость — без токена, играет только локально |
| Персональный ID | `P-XXXXXX`; `localStorage.kuapp_pid`; столбцы `ID` и `Email` в `sys_Users` | Выдаётся при первом входе, закрепляет XP и имя за устройством |
| Гость | `localStorage.kuapp_guest`, «Гость XXXXXX» | Анонимный идентификатор вместо IP |
| Токен сессии | `token`; CacheService `sess:<token>`; `localStorage.mcg_user` | Живёт 6 ч, продлевается запросами; просрочен → `AUTH_EXPIRED` |
| Ключи платформы | `mcg_config`, `mcg_user`, `mcg_launches`, `kuapp_pid`, `kuapp_favs`, `kuapp_guest` | Сохраняются при «Очистить кэш приложений» |
| Очки и XP | `submitScore(appId, rawScore, xp)` → `addXP`; `sys_Scores`, `sys_Users.TotalXP` | Отправляют 7 приложений: bounce, breakout, minesweeper, snake, sudoku, trainer, wallrush |
| Только прирост | например `snake_awarded`, `bounce2_sent`, `sudoku2_sent` | Учёт уже начисленного — повтор и сброс прогресса очков не дают |
| Системные листы | `sys_Users`, `sys_Logs`, `sys_Scores` (префикс `sys_`) | Приложениям недоступны (`isSysSheet`, `validateSheetRange`); запись — только admin (кроме журнала) |
| Журнал | `sys_Logs`: `EventType` = `login`, `login_failed`, `login_blocked`, `session`, `guest_score` … | Входы, сессии и события приложений |
| Сессия приложения | `system.logSession(appId, sec)`, `EventType` = `session` | Пишется платформой при закрытии, если больше 5 с |
| Листы приложений | `appname_tablename`, например `dict_words` | Создаются через `Platform.db.ensureTables()` |
| Справочники | вкладка `data` в `index.html` | CRUD листов таблицы (только после входа) |
| KuNet, игра по сети | `apps/kunet.js`, действия `roomCreate/Join/Get/Move/Reset/Leave/List` | Пошаговые игры вдвоём через GAS, комнаты в CacheService до 6 ч |
| Комната | код из 4 символов; `seat` 0 — создатель, 1 — гость | Состояние отправляется целиком с ожидаемой версией |
| Идентификатор сетевой игры | `game`: `tictac`, `tictac_4`, `reversi`, `reversi_6`, `billiard2` … | Новый формат состояния → новый идентификатор |
| Неоновая аркада, набор стиля | `apps/ku-arcade.css`, `apps/ku-arcade.js`, классы `ku-*`, `KuArcade.*` | Единый стиль игр, эталон — Тетрис |
| Внутри платформы | `html.ku-embedded` (в утилитах — `html.in-platform`) | Игра в iframe: угол ~64×64 под кнопкой «←» платформы |
| Игра дня / испытание дня | метка `daily`; зерно от местной даты | Одинаковая у всех головоломка или трасса на день |
| Тренировка (в играх) | режим или пометка партии | Партия без рекордов, статистики и очков |
| Движок | например `TE` в Тетрисе | Чистая логика игры без DOM, проверяется тестами в Node |
| Тренировочная программа | `workouts/<file>.json` → `programs[].protocol[]` | Шаги `type`: `prep`, `work`, `rest`, `finish`; каталог — `workouts/index.json` |
| СтройМаркет | `apps/marketplace.html`; `localStorage.stroymarket_data`, `stroymarket_uid` | Маркетплейс стройматериалов; данные и вход — только локально, без GAS |
| Кэш приложения | `CACHE_NAME` в `sw.js` (`app-v19`), список `SHELL` | Смена версии удаляет старый кэш целиком |
