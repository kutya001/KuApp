'use strict';
/* Рейтинг игроков по времени и статистика по приложениям. Сервер отдаёт уже сложенные строки;
 * ID и имена видит только администратор, остальные — «Игрок XXXXX» и свою строку. */
let statsMode = 'players', statsRows = [];

async function renderStats() {
  const c = $('tab-stats');
  c.innerHTML = `<div class="seg"><button data-stats="players" class="${statsMode === 'players' ? 'on' : ''}">Игроки</button><button data-stats="apps" class="${statsMode === 'apps' ? 'on' : ''}">Приложения</button></div><div id="stats-body"><div class="spin"></div></div>`;
  if (!KuCloud.configured) { $('stats-body').innerHTML = '<div class="empty"><b>Рейтинг пока недоступен</b>Он появится, когда администратор подключит сервер.</div>'; return; }
  try {
    statsRows = await KuCloud.rpc('session_stats');
    if (page === 'stats') drawStats();
  } catch (e) { if ($('stats-body')) $('stats-body').innerHTML = errorState(e, 'renderStats'); }
}
$('tab-stats').addEventListener('click', e => {
  const b = e.target.closest('[data-stats]');
  if (b) { statsMode = b.dataset.stats; $('tab-stats').querySelectorAll('[data-stats]').forEach(x => x.classList.toggle('on', x === b)); drawStats(); }
  if (e.target.closest('[data-login]')) openLogin();
});

function drawStats() {
  const c = $('stats-body');
  if (!statsRows.length) { c.innerHTML = '<div class="empty"><b>Здесь пока пусто</b>Поиграйте хотя бы несколько секунд — и появится первая запись.</div>'; return; }
  const byPlayer = statsMode === 'players', groups = new Map();
  for (const r of statsRows) {
    const key = byPlayer ? r.who : r.app_id;
    const g = groups.get(key) || groups.set(key, { label: byPlayer ? (r.name ? `${r.name} · ${r.who}` : r.who) : appName(r.app_id), me: false, sec: 0, n: 0, parts: [] }).get(key);
    g.sec += r.seconds; g.n += r.sessions; g.me ||= byPlayer && r.is_me;
    g.parts.push({ label: byPlayer ? appName(r.app_id) : r.who, sec: r.seconds });
  }
  const list = [...groups.values()].sort((a, b) => b.sec - a.sec);
  const total = list.reduce((s, g) => s + g.sec, 0), sessions = list.reduce((s, g) => s + g.n, 0);
  c.innerHTML = `<div class="totals"><div><b>${formatDuration(total)}</b><span>всего в играх</span></div><div><b>${fmt(sessions)}</b><span>${plural(sessions, 'запуск', 'запуска', 'запусков')}</span></div>
    <div><b>${new Set(statsRows.map(r => r.who)).size}</b><span>игроков и гостей</span></div></div>
    ${byPlayer && !KuCloud.user ? '<div class="hint" style="margin-bottom:12px"><p>Вы играете как гость. После входа ваше время попадёт в рейтинг под вашим именем.</p><button class="btn sm primary" data-login>Войти</button></div>' : ''}
    <div class="board">${list.map((g, i) => `<details class="${g.me ? 'self' : ''}"><summary><span class="pos">${i + 1}</span><span class="who"><b>${esc(g.label)}${g.me ? ' — вы' : ''}</b><small>${fmt(g.n)} ${plural(g.n, 'запуск', 'запуска', 'запусков')} · ${byPlayer ? `${g.parts.length} ${plural(g.parts.length, 'приложение', 'приложения', 'приложений')}` : `${g.parts.length} ${plural(g.parts.length, 'игрок', 'игрока', 'игроков')}`}</small></span><span class="num">${formatDuration(g.sec)}</span></summary>
      <div class="inner">${g.parts.sort((a, b) => b.sec - a.sec).slice(0, 40).map(p => `<div><span>${esc(p.label)}</span><span class="num">${formatDuration(p.sec)}</span></div>`).join('')}</div></details>`).join('')}</div>`;
}
