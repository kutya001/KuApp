'use strict';
/* ═══ Сезон и Зал славы ═══ */
const PERK_DESC = {
  talent: n => `Сила тапа ×2 за уровень (сейчас ×${Math.pow(2, n)})`,
  legacy: n => `Весь доход ×1,5 за уровень (сейчас ×${CE.fmt(Math.pow(1.5, n), 'short', true)})`,
  capital: n => `Сезон начинается с ${F(CE.PERK.capital.vals[Math.min(5, n + 1)])} очков` + (n ? ` (сейчас ${F(CE.PERK.capital.vals[n])})` : ''),
  robot: n => `+1 автотап в секунду (сила тапа, без бонуса энергии)` + (n ? `; сейчас ${n}/с` : ''),
  night: () => `Офлайн-доход +10 % (сейчас ${Math.round(D.offRate * 100)} %)`,
  dream: () => `Лимит офлайн-дохода +2 ч (сейчас ${CE.dur(D.offCap)})`,
  luck: n => `Бонусы-события +20 % и живут на 3 с дольше` + (n ? ` (сейчас +${20 * n} %)` : ''),
  science: n => `Все улучшения дешевле на 4 %` + (n ? ` (сейчас −${4 * n} %)` : '')
};
let seasonTab = 'season';
function openSeason() { renderSeason(); openOv('ov-season'); }
function renderSeason() {
  refresh();
  const info = CE.seasonInfo(S), R = CE.RANKS[S.season.rank];
  $$('#season-tabs button').forEach(b => b.classList.toggle('active', b.dataset.t === seasonTab));
  $('season-pane').hidden = seasonTab !== 'season';
  $('hall-pane').hidden = seasonTab !== 'hall';
  $('season-foot').hidden = seasonTab !== 'season';
  const prog = info.gain >= 1 ? '' : `<div class="medal-line"><span>До первой медали сезона</span><b>${F(info.need)}</b></div>`;
  const nextLine = info.gain >= 1 ? `<div class="medal-line"><span>Следующая медаль — ещё</span><b>${F(info.need)}</b></div>` : '';
  $('season-pane').innerHTML = `<div class="season-box">
    <div class="medal-line"><span>Сезон ${S.season.n} · ${R.name}</span><b>${F(S.season.earned)}</b></div>
    <div class="medal-line"><span>Очков за всё время</span><b>${F(S.stats.earned)}</b></div>
    <div class="gain">${info.gain >= 1 ? '+' + info.gain + ' 🏅' : '0 🏅'}</div>
    <div class="mult">Медалей: <b>${info.now}</b> → <b>${info.after}</b> · весь доход <b>×${CE.fmt(info.multNow, 'short', true)}</b> → <b>×${CE.fmt(info.multAfter, 'short', true)}</b></div>
    ${prog}${nextLine}
    <div class="cols"><div><h5 class="lose5">Сбросится</h5>очки, улучшения, энергия, звание, активные бонусы</div>
    <div><h5 class="keep5">Останется</h5>медали, Зал славы, достижения, рекорды турниров, статистика${CE.perk(S, 'capital') ? ', стартовый капитал ' + F(CE.PERK.capital.vals[CE.perk(S, 'capital')]) : ''}</div></div>
    <p class="ku-muted" style="font-size:12px;margin:0;line-height:1.45">Совет: выгоднее всего начинать сезон, когда медалей прибавится хотя бы наполовину — следующий сезон пройдёт заметно быстрее. Медали за сезоны считаются по очкам за всё время, поэтому раньше или позже — честно.</p>
  </div>`;
  const pb = $('btn-prestige');
  pb.disabled = info.gain < 1;
  pb.textContent = info.gain >= 1 ? `🏅 Начать сезон ${S.season.n + 1} (+${info.gain} 🏅)` : '🏅 Пока нет медалей за сезон';
  // Зал славы
  const free = CE.medalFree(S);
  let html = `<p class="ach-bonus">Свободно медалей: <b>${free}</b> из ${CE.medalTotal(S)}. Множитель дохода считается по всем медалям — тратить их не страшно.</p><div class="list">`;
  for (const p of CE.PERKS) {
    const n = CE.perk(S, p.id), maxed = n >= p.costs.length, cost = maxed ? 0 : p.costs[n];
    html += `<div class="item${n ? ' done' : ''}"><div class="ii">${p.icon}</div><div class="it"><h4>${p.name} · ${n}/${p.costs.length}</h4><p>${PERK_DESC[p.id](n)}</p></div>` +
      (maxed ? '<div class="side"><b>МАКС</b></div>' : `<button class="ku-btn sm ${free >= cost ? 'gold' : ''}" data-perk="${p.id}" ${free >= cost ? '' : 'disabled'}>${cost} 🏅</button>`) + '</div>';
  }
  $('hall-pane').innerHTML = html + '</div>';
  $$('#hall-pane [data-perk]').forEach(b => b.addEventListener('click', () => {
    if (CE.buyPerk(S, b.dataset.perk)) { refresh(); sfx.buy(); vib(15); const p = CE.PERK[b.dataset.perk]; queueToast(`${p.icon} ${p.name}: уровень ${CE.perk(S, p.id)}`, 'gold'); saveNow(); renderSeason(); }
  }));
}
$$('#season-tabs button').forEach(b => b.addEventListener('click', () => { sfx.click(); seasonTab = b.dataset.t; renderSeason(); }));
$('btn-prestige').addEventListener('click', async () => {
  const info = CE.seasonInfo(S);
  if (info.gain < 1) return;
  const ok = await KuArcade.confirm(`Очки, улучшения, энергия и звание обнулятся. Вы получите +${info.gain} 🏅 — весь доход ×${CE.fmt(info.multNow, 'short', true)} → ×${CE.fmt(info.multAfter, 'short', true)} навсегда.`,
    { title: `СЕЗОН ${S.season.n + 1}?`, ok: '🏅 Начать сезон', cancel: 'Пока нет' });
  if (!ok) return;
  const r = CE.newSeason(S);
  if (!r) return;
  refresh();
  removeBubble(false);
  rankQueue.length = 0;
  sfx.season(); vib([40, 50, 80]);
  checkAch();
  saveNow(true);
  OVERLAYS.forEach(id => $(id).classList.remove('open'));
  returnTo = null;
  showScreen('game');
  queueToast(`🏅 Сезон ${S.season.n}! +${r.gain} медалей — весь доход ×${CE.fmt(r.multAfter, 'short', true)}`, 'gold', 3200);
});
