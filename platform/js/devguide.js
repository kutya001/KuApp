'use strict';
/* Памятка для создания нового приложения: показывается администратору и копируется как промт */
const DEV_GUIDE = `# Новое приложение для KuApp

Платформа — статический сайт без сборки фреймворком. Каждое приложение — своя папка, работает на телефоне, компьютере и без сети.

## Файлы
\`\`\`
apps/<id>/
  index.html        разметка и подключение файлов
  css/style.css     стили приложения
  js/state.js       состояние и настройки
  js/…              остальные части по смыслу: логика, отрисовка, звук, ввод
  js/main.js        запуск, подключается последним
\`\`\`
Скрипты — обычные (не модули), с 'use strict' и общей областью видимости, порядок задаёт index.html. Библиотеки только локальные, из shared/vendor.

## Начало index.html
\`\`\`
<script src="../../shared/js/theme.js"></script>
<link rel="stylesheet" href="../../shared/css/themes.css">
<link rel="stylesheet" href="../../shared/css/ku-arcade.css">
<script src="../../shared/js/ku-arcade.js"></script>
<link rel="stylesheet" href="css/style.css">
\`\`\`
У <body> — класс ku.

## Правила
- Четыре темы: цвета только из токенов (--text, --accent, --surface, rgba(var(--hi-rgb),.08)). Для холста — KuArcade.color('--accent'), перерисовка по событию ku-theme.
- Левый верхний угол 64×64 занят кнопкой «←» платформы.
- Сохранения — localStorage с префиксом id. Добавьте префикс в SAVE_KEYS (platform/js/saves.js), и они попадут в облако.
- Не вызывать alert, confirm, prompt и localStorage.clear(). Диалоги — KuArcade.confirm / KuArcade.alert.
- Значок сохранения на кнопке «←» работает сам; если прогресс хранится не в localStorage — window.parent.PlatformAPI.system.progress(id, 'saved').
- Долгое сохранение при закрытии — window.kuBeforeClose = () => Promise.
- Кнопка «Назад» — window.kuBack = () => boolean: сделать один шаг (закрыть окно, пауза, меню) и вернуть true; на первом экране — false.

## Платформа
\`\`\`
const api = window.parent !== window && window.parent.PlatformAPI;
KuArcade.finish('win', { score, mode: 'уровень' });   // один раз за партию: win | loss | draw | done
api.user.isGuest(); api.user.getProfile();
\`\`\`

## Данные на сервере
Подключите shared/js/config.js и shared/js/cloud.js. Таблицы и функции — новой миграцией в supabase/migrations: включите RLS, выдайте права явно, проверяйте игрока через private.current_player().
\`\`\`
const rows = await KuCloud.query(db => db.from('моя_таблица').select());
const res  = await KuCloud.rpc('моя_функция', { p_id: 1 });
\`\`\`
Игра вдвоём по сети — shared/js/kunet.js: KuNet.openLobby, в конце партии sess.result(место победителя или −1), в конце запуска KuNet.entry({ open, start }) — приглашения и быстрая игра.

## Каталог
Добавьте запись в apps/index.json: id, name, icon, desc, file: "<id>/index.html", color, tags (online, duo, daily).
`;
function guideHtml(md) {
  const blocks = [];
  let s = esc(md).replace(/```\n([\s\S]*?)```/g, (_, c) => `\u0000${blocks.push(`<pre>${c.trim()}</pre>`) - 1}\u0000`);
  s = s.replace(/^##? (.+)$/gm, '\u0001$1\u0001').replace(/`([^`]+)`/g, '<code>$1</code>');
  return s.split(/\n{2,}|\u0001/).map(p => p.trim()).filter(Boolean).map((p, i, a) => s.includes('\u0001' + p + '\u0001') ? `<h4>${p}</h4>` : `<div>${p.replace(/\n/g, '<br>')}</div>`).join('')
    .replace(/(<br>)?\u0000(\d+)\u0000(<br>)?/g, (_, a, n) => blocks[n]);
}
