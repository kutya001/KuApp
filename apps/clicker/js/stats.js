'use strict';
/* ═══ Статистика ═══ */
const card = (v, l) => `<div class="st-card"><div class="sv">${v}</div><div class="sl">${l}</div></div>`;
function renderStats() {
  refresh();
  const st = S.stats, R = CE.RANKS[S.season.rank];
  $('st-season').innerHTML = card(S.season.n, 'Сезон') + card(R.name, 'Звание') + card(F(S.season.earned), 'Очков за сезон') +
    card(F(S.season.taps), 'Тапов за сезон') + card(CE.dur(S.season.sec), 'Время сезона') + card(F(D.perSec, true) + '/с', 'Доход') + card(F(CE.tapValue(S, D)), 'Тап сейчас');
  $('st-all').innerHTML = card(F(st.taps), 'Всего тапов') + card(F(st.earned), 'Очков за всё время') + card(F(st.tapEarned), 'Очков тапами') +
    card(F(st.offEarned), 'Офлайн-доход') + card(CE.dur(st.playSec), 'Время в игре') + card(Math.max(0, S.season.n - 1), 'Сезонов завершено') +
    card(CE.medalTotal(S) + ' 🏅', 'Медалей') + card(F(st.buys), 'Куплено уровней') + card(st.evCaught + ' / ' + (st.evCaught + st.evMissed), 'Бонусов поймано') +
    card(st.bestTps + ' тап/с', 'Рекорд темпа') + card(F(st.bestTap), 'Лучший тап') + card(F(st.bestPs, true) + '/с', 'Лучший доход') +
    card(CE.RANKS[st.bestRank].name, 'Высшее звание') + card(CE.dur(st.offMax), 'Самый долгий офлайн') + card(F(st.cut), 'Сверх темпа (не засчитано)');
  $('st-comp').innerHTML = card(F(st.comps), 'Сыграно') + card(st.gold, '🥇 Золото') + card(st.silver, '🥈 Серебро') + card(st.bronze, '🥉 Бронза') +
    card(CE.compMedals(S) + ' 🏅', 'Медалей за турниры');
}

/* ═══ Достижения ═══ */
function achProgress(id) {
  const st = S.stats;
  const P = { tap1: [st.taps, 1], tap1k: [st.taps, 1e3], tap10k: [st.taps, 1e4], tap100k: [st.taps, 1e5], speed: [st.bestTps, 12],
    earn1m: [st.earned, 1e6], earn1b: [st.earned, 1e9], earn1t: [st.earned, 1e12], ps1k: [D.perSec, 1e3], ps1m: [D.perSec, 1e6],
    buy100: [st.buys, 100], fullteam: [CE.TEAM.filter(u => CE.lvl(S, u.id) > 0).length, CE.TEAM.length], energy: [S.energy, 200],
    ev10: [st.evCaught, 10], win1: [st.gold, 1], season2: [S.season.n - 1, 1], season5: [S.season.n - 1, 4], legend: [st.bestRank, CE.RANKS.length - 1], night4: [st.offMax / 3600, 4] };
  return P[id];
}
function renderAch() {
  refresh();
  const n = CE.achCount(S);
  $('ach-count').textContent = `${n}/${CE.ACH.length}`;
  $('ach-bonus').innerHTML = `Каждое достижение — +2 % ко всему доходу навсегда. Сейчас: <b>+${n * 2} %</b>.`;
  $('ach-list').innerHTML = CE.ACH.map(a => {
    const done = !!S.ach[a.id], p = achProgress(a.id);
    const bar = !done && p ? `<div class="ku-pbar"><i style="width:${pct(p[0], p[1]).toFixed(0)}%"></i></div>` : '';
    return `<div class="item${done ? ' done' : ''}"><div class="ii">${a.icon}</div><div class="it"><h4>${a.name}</h4><p>${a.desc}</p>${bar}</div>` +
      (done ? '<div class="side">✓</div>' : '') + '</div>';
  }).join('');
}
