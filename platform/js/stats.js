'use strict';
/* Рейтинг: опыт, победы по сети, время в играх, приложения. Вошедшие видят имена, гости — «Игрок XXXXX», администратор — и ID. */
const STATS_TABS = { xp: 'Опыт', wins: 'Победы', players: 'Время', apps: 'Приложения' };
let statsMode = 'xp', statsRows = [], leaders = null;

async function renderStats() {
  const c = $('tab-stats'), mode = statsMode, top = mode === 'xp' || mode === 'wins';
  c.innerHTML = `<div class="seg">${Object.entries(STATS_TABS).map(([id, l]) => `<button data-stats="${id}" class="${mode === id ? 'on' : ''}">${l}</button>`).join('')}</div><div id="stats-body"><div class="spin"></div></div>`;
  if (!KuCloud.configured) { $('stats-body').innerHTML = '<div class="empty"><b>Рейтинг пока недоступен</b>Он появится, когда администратор подключит сервер.</div>'; return; }
  try {
    if (top) leaders = await KuCloud.rpc('ratings'); else statsRows = (await KuCloud.rpc('session_stats')).filter(r => r.is_me || !appMeta[r.app_id] || canPlay(r.app_id) || Access.later(r.app_id));      // закрытое не называем
    if (page === 'stats' && statsMode === mode) (top ? drawLeaders : drawStats)();
  } catch (e) { if ($('stats-body') && statsMode === mode) $('stats-body').innerHTML = errorState(e, 'renderStats'); }
}
$('tab-stats').addEventListener('click', e => {
  const b = e.target.closest('[data-stats]'), was = statsMode;
  if (b) { statsMode = b.dataset.stats; if (/players|apps/.test(was) && /players|apps/.test(statsMode)) { $('tab-stats').querySelectorAll('[data-stats]').forEach(x => x.classList.toggle('on', x === b)); drawStats(); } else renderStats(); }
  const l = e.target.closest('[data-login]');
  if (l) openLogin(l.dataset.login);
});
const joinHint = text => KuCloud.user ? '' : `<div class="hint" style="margin-bottom:12px"><p>${text}</p><button class="btn sm primary" data-login="register">Создать аккаунт</button></div>`;

function drawLeaders() {
  const xp = statsMode === 'xp', list = leaders[statsMode], u = KuCloud.user;
  $('stats-body').innerHTML = joinHint('Создайте аккаунт, чтобы попасть в таблицу и видеть имена игроков.')
    + (xp && u && leaders.my_place && !list.some(r => r.is_me) ? `<p class="muted" style="margin-bottom:12px">Ваше место: ${fmt(leaders.my_place)} · ${fmt(u.total_xp)} XP</p>` : '')
    + (list.length ? `<div class="board">${list.map((r, i) => `<div class="rank${r.is_me ? ' self' : ''}"><span class="pos">${i + 1}</span><span class="who"><b>${esc(r.name)}${r.is_me ? ' — вы' : ''}</b>${xp ? '' : `<small>поражений ${fmt(r.losses)} · ничьих ${fmt(r.draws)}</small>`}</span><span class="num">${xp ? fmt(r.xp) + ' XP' : fmt(r.wins) + ' ' + plural(r.wins, 'победа', 'победы', 'побед')}</span></div>`).join('')}</div>`
      : `<div class="empty"><b>Здесь пока пусто</b>${xp ? 'Опыт начисляется за результаты в играх.' : 'Сыграйте с кем-нибудь по сети — победа попадёт сюда.'}</div>`);
}

function drawStats() {
  const c = $('stats-body');
  if (!statsRows.length) { c.innerHTML = '<div class="empty"><b>Здесь пока пусто</b>Поиграйте хотя бы несколько секунд — и появится первая запись.</div>'; return; }
  const byPlayer = statsMode === 'players', groups = new Map();
  for (const r of statsRows) {
    const key = byPlayer ? r.who : r.app_id;
    const g = groups.get(key) || groups.set(key, { label: byPlayer ? (r.name && isAdmin() ? `${r.name} · ${r.who}` : r.name || r.who) : appName(r.app_id), me: false, sec: 0, n: 0, parts: [] }).get(key);
    g.sec += r.seconds; g.n += r.sessions; g.me ||= byPlayer && r.is_me;
    g.parts.push({ label: byPlayer ? appName(r.app_id) : r.who, sec: r.seconds });
  }
  const list = [...groups.values()].sort((a, b) => b.sec - a.sec);
  const total = list.reduce((s, g) => s + g.sec, 0), sessions = list.reduce((s, g) => s + g.n, 0);
  c.innerHTML = `<div class="totals"><div><b>${formatDuration(total)}</b><span>всего в играх</span></div><div><b>${fmt(sessions)}</b><span>${plural(sessions, 'запуск', 'запуска', 'запусков')}</span></div>
    <div><b>${new Set(statsRows.map(r => r.who)).size}</b><span>игроков и гостей</span></div></div>
    ${byPlayer ? joinHint('Вы играете как гость. После входа ваше время попадёт в рейтинг под вашим именем.') : ''}
    <div class="board">${list.map((g, i) => `<details class="${g.me ? 'self' : ''}"><summary><span class="pos">${i + 1}</span><span class="who"><b>${esc(g.label)}${g.me ? ' — вы' : ''}</b><small>${fmt(g.n)} ${plural(g.n, 'запуск', 'запуска', 'запусков')} · ${byPlayer ? `${g.parts.length} ${plural(g.parts.length, 'приложение', 'приложения', 'приложений')}` : `${g.parts.length} ${plural(g.parts.length, 'игрок', 'игрока', 'игроков')}`}</small></span><span class="num">${formatDuration(g.sec)}</span></summary>
      <div class="inner">${g.parts.sort((a, b) => b.sec - a.sec).slice(0, 40).map(p => `<div><span>${esc(p.label)}</span><span class="num">${formatDuration(p.sec)}</span></div>`).join('')}</div></details>`).join('')}</div>`;
}
