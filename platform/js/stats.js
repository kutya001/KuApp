'use strict';
/* Рейтинг (вкладка «Онлайн»): общий и рейтинговый опыт. Вошедшие видят имена, гости — «Игрок XXXXX».
 * Время и запуски — в «Управлении», их видит только администратор. */
const RATINGS = { xp: ['Общий', 'Весь опыт за все игры.'], rated: ['Рейтинговый', 'Только победы над живыми игроками по сети.'] };
let statsMode = 'xp', leaders = null;

async function renderStats() {
  $('tab-stats').innerHTML = `<div class="seg sub-seg">${Object.entries(RATINGS).map(([id, r]) => `<button data-stats="${id}">${r[0]}</button>`).join('')}</div><div id="stats-body"></div>`;
  if (!KuCloud.configured) { $('stats-body').innerHTML = '<div class="empty"><b>Рейтинг пока недоступен</b>Он появится, когда администратор подключит сервер.</div>'; return; }
  drawLeaders();
  try { leaders = await KuCloud.rpc('ratings'); if (page === 'stats') drawLeaders(); }
  catch (e) { if (page === 'stats') $('stats-body').innerHTML = errorState(e, 'renderStats'); }
}
$('tab-stats').addEventListener('click', e => {
  const b = e.target.closest('[data-stats]'), l = e.target.closest('[data-login]');
  if (b) { statsMode = b.dataset.stats; drawLeaders(); }
  if (l) openLogin(l.dataset.login);
});
const joinHint = text => KuCloud.user ? '' : `<div class="hint" style="margin-bottom:12px"><p>${text}</p><button class="btn sm primary" data-login="register">Создать аккаунт</button></div>`;

function drawLeaders() {
  $('tab-stats').querySelectorAll('[data-stats]').forEach(b => b.classList.toggle('on', b.dataset.stats === statsMode));
  if (!leaders) { $('stats-body').innerHTML = '<div class="spin"></div>'; return; }
  const xp = statsMode === 'xp', list = leaders[statsMode] || [], u = KuCloud.user, place = xp ? leaders.my_place : leaders.my_rated_place;
  const row = (r, i) => `<${r.is_me ? 'button data-go="profile"' : 'div'} class="rank${r.is_me ? ' self' : ''}"><span class="pos">${i + 1}</span><span class="who"><b>${esc(r.name)}${r.is_me ? ' (вы)' : ''}</b>${xp ? '' : `<small>${fmt(r.wins)} ${plural(r.wins, 'победа', 'победы', 'побед')} по сети</small>`}</span><span class="num">${fmt(xp ? r.xp : r.rated)}</span></${r.is_me ? 'button' : 'div'}>`;
  $('stats-body').innerHTML = `<p class="muted small" style="margin-bottom:12px">${RATINGS[statsMode][1]}</p>` + joinHint('Создайте аккаунт, чтобы попасть в таблицу и видеть имена игроков.')
    + (u && place && !list.some(r => r.is_me) ? `<p class="muted" style="margin-bottom:12px">Ваше место: ${fmt(place)} · ${fmt(xp ? u.total_xp : u.rated_xp)} опыта</p>` : '')
    + (list.length ? `<div class="board">${list.map(row).join('')}</div>`
      : `<div class="empty"><b>Здесь пока пусто</b>${xp ? 'Опыт начисляется за партии в играх.' : 'Победите кого-нибудь по сети, и вы попадёте сюда.'}</div>`);
}

/* ── «Управление» → «Время и запуски» ── */
let timeRows = [];
const adminTime = () => adminShow('time', async () => { timeRows = await KuCloud.rpc('session_stats'); }, () => timeHtml('players'));
function drawTime(by) { $('admin-body').innerHTML = timeHtml(by); }
function timeHtml(by) {
  const byPlayer = by === 'players', groups = new Map();
  if (!timeRows.length) return '<div class="empty"><b>Здесь пока пусто</b>Первая запись появится, когда кто-нибудь поиграет несколько секунд.</div>';
  for (const r of timeRows) {
    const key = byPlayer ? r.who : r.app_id;
    const g = groups.get(key) || groups.set(key, { label: byPlayer ? (r.name ? `${r.name} · ${r.who}` : r.who) : appName(r.app_id), sec: 0, n: 0, parts: [] }).get(key);
    g.sec += r.seconds; g.n += r.sessions;
    g.parts.push({ label: byPlayer ? appName(r.app_id) : r.name || r.who, sec: r.seconds });
  }
  const list = [...groups.values()].sort((a, b) => b.sec - a.sec), sessions = list.reduce((s, g) => s + g.n, 0);
  const parts = n => byPlayer ? plural(n, 'приложение', 'приложения', 'приложений') : plural(n, 'игрок', 'игрока', 'игроков');
  return `<div class="seg sub-seg">${[['players', 'По игрокам'], ['apps', 'По приложениям']].map(([id, l]) => `<button data-time="${id}" class="${id === by ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="totals"><div><b>${formatDuration(list.reduce((s, g) => s + g.sec, 0))}</b><span>всего в играх</span></div><div><b>${fmt(sessions)}</b><span>${plural(sessions, 'запуск', 'запуска', 'запусков')}</span></div><div><b>${new Set(timeRows.map(r => r.who)).size}</b><span>игроков и гостей</span></div></div>
    <div class="board">${list.map((g, i) => `<details><summary><span class="pos">${i + 1}</span><span class="who"><b>${esc(g.label)}</b><small>${fmt(g.n)} ${plural(g.n, 'запуск', 'запуска', 'запусков')} · ${g.parts.length} ${parts(g.parts.length)}</small></span><span class="num">${formatDuration(g.sec)}</span></summary>
      <div class="inner">${g.parts.sort((a, b) => b.sec - a.sec).slice(0, 40).map(p => `<div><span>${esc(p.label)}</span><span class="num">${formatDuration(p.sec)}</span></div>`).join('')}</div></details>`).join('')}</div>`;
}
