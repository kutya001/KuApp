'use strict';
/* ═══ Окно «Пока вас не было» ═══ */
function showOffline(r) {
  $('off-gain').textContent = '+' + F(r.gain);
  $('off-stats').innerHTML = `<div>Вас не было<b>${CE.dur(r.sec)}</b></div><div>Засчитано<b>${CE.dur(r.used)}</b></div>` +
    `<div>Доход офлайн<b>${Math.round(r.rate * 100)} %</b></div><div>Лимит<b>${CE.dur(r.cap)}</b></div>`;
  $('off-note').textContent = r.capped ? `Засчитано не больше ${CE.dur(r.cap)} — лимит растёт в Зале славы.` : 'Бонусы-события офлайн не действуют.';
  OVERLAYS.filter(id => id !== 'ov-offline').forEach(id => { if (id === 'ov-pause' || id === 'ov-cpause') return; $(id).classList.remove('open'); });
  openOv('ov-offline');
  sfx.catch();
}
$('off-ok').addEventListener('click', () => { if (fresh('ov-offline')) return; closeOv('ov-offline'); checkAch(); });

/* ═══ Новое звание ═══ */
function showRank() {
  if (!rankQueue.length) return;
  const list = rankQueue.splice(0);
  const last = list[list.length - 1], R = CE.RANKS[last.rank];
  $('rank-emoji').textContent = R.icon;
  $('rank-name').textContent = list.length > 1 ? list.map(p => CE.RANKS[p.rank].name).join(' → ') : R.name;
  const chest = list.reduce((a, p) => a + p.chest, 0);
  let html = `<div>📈 <b>+${10 * list.length} %</b> ко всему доходу до конца сезона (всего +${10 * S.season.rank} %)</div>` +
    `<div>🎁 Сундук: <b>+${F(chest)}</b> очков</div>`;
  const tiers = CE.TIERS.map((t, i) => [t, i]).filter(([t]) => list.some(p => p.rank === t.rank));
  tiers.forEach(([t]) => { html += `<div>🏆 Открыт турнир: <b>${t.icon} ${t.name}</b></div>`; });
  if (last.rank === CE.RANKS.length - 1) html += '<div>👑 Это высшее звание! Пора подумать о новом сезоне.</div>';
  $('rank-rewards').innerHTML = html;
  $('rank-comp').hidden = !tiers.length || S.comp.cd > 0;
  $('rank-comp').dataset.tier = tiers.length ? tiers[tiers.length - 1][1] : '';
  openOv('ov-rank');
  sfx.rank(); vib([30, 40, 60]);
  if (!calm()) { const r = $('tap').getBoundingClientRect(); fxBurst(r.left + r.width / 2, r.top + r.height / 2, 30, null, zoneOf($('tap'))); }
  checkAch();
}
$('rank-ok').addEventListener('click', () => { if (fresh('ov-rank')) return; closeOv('ov-rank'); });
$('rank-comp').addEventListener('click', () => { if (fresh('ov-rank')) return; closeOv('ov-rank'); openComps(); });

/* ═══ Пауза ═══ */
function pause() { if (screen !== 'game' || anyOverlay()) return; sfx.click(); openOv('ov-pause'); }
$('btn-pause').addEventListener('click', pause);
$('p-resume').addEventListener('click', () => { sfx.click(); closeOv('ov-pause'); });
const fromPause = id => () => { sfx.click(); closeOv('ov-pause'); returnTo = 'ov-pause'; open(id); };
$('p-season').addEventListener('click', fromPause('season'));
$('p-stats').addEventListener('click', fromPause('stats'));
$('p-ach').addEventListener('click', fromPause('ach'));
$('p-rules').addEventListener('click', fromPause('rules'));
$('p-settings').addEventListener('click', fromPause('settings'));
$('p-menu').addEventListener('click', () => { sfx.click(); saveNow(); showScreen('menu'); });
function open(what) {
  if (what === 'season') openSeason();
  else if (what === 'stats') { renderStats(); openOv('ov-stats'); }
  else if (what === 'ach') { renderAch(); openOv('ov-ach'); }
  else if (what === 'rules') openOv('ov-rules');
  else if (what === 'settings') openSettings();
}

/* ═══ Меню ═══ */
function renderMenu() {
  refresh();
  const R = CE.RANKS[S.season.rank];
  $('menu-athlete').textContent = R.icon;
  $('play-sub').textContent = S.stats.taps || S.season.n > 1
    ? `Сезон ${S.season.n} · ${R.name} · ${F(S.pts)} · +${F(D.perSec, true)}/с`
    : 'Тапайте и прокачивайте атлета';
  const open = CE.TIERS.filter((t, i) => CE.tierOpen(S, i)).length;
  $('comps-sub').textContent = open ? `открыто ${open} из ${CE.TIERS.length}` : 'со звания «Любитель»';
  const info = CE.seasonInfo(S);
  $('season-sub').textContent = info.gain >= 1 ? `+${info.gain} 🏅 за новый` : `медалей: ${CE.medalTotal(S)}`;
  $('menu-stats').innerHTML = `Звание: ${R.name} • Медалей: ${CE.medalTotal(S)} (×${CE.fmt(info.multNow, 'short', true)})<br>` +
    `Всего тапов: ${F(S.stats.taps)} • Достижений: ${CE.achCount(S)}/${CE.ACH.length} • В игре: ${CE.dur(S.stats.playSec)}`;
}
$('btn-play').addEventListener('click', () => { sfx.click(); showScreen('game'); });
$('btn-comps').addEventListener('click', () => { sfx.click(); openComps(); });
$('btn-season').addEventListener('click', () => { sfx.click(); openSeason(); });
$('btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });
$('btn-stats').addEventListener('click', () => { sfx.click(); renderStats(); openOv('ov-stats'); });
$('btn-ach').addEventListener('click', () => { sfx.click(); renderAch(); openOv('ov-ach'); });
$('btn-settings').addEventListener('click', () => { sfx.click(); openSettings(); });
$('btn-g-comps').addEventListener('click', () => { sfx.click(); if (!anyOverlay()) openComps(); });
