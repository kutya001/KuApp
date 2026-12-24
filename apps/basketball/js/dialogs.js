'use strict';
/* ═══ ВЫБОР УРОВНЯ ═══ */
function buildLevelGrid() {
  const grid = $('level-grid');
  grid.textContent = '';
  const next = nextLevelIdx();
  LEVELS.forEach((lv, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lvl';
    const st = starsOf(lv.id), done = isBeaten(lv.id);
    if (!isUnlocked(lv.id)) {
      b.classList.add('locked'); b.disabled = true;
      b.innerHTML = `<b>🔒</b><small>${lv.id}</small>`;
    } else {
      if (done) b.classList.add('done'); else if (i === next) b.classList.add('next');
      const f = LV.features(lv)[0];
      b.innerHTML = `<b>${lv.id}</b><small>${LV.ICON[lv.goal] || ''} ${f ? f.split(' ')[0] : ''}</small><span class="st">${'★'.repeat(st)}<i>${'★'.repeat(3 - st)}</i></span>`;
      b.title = `Уровень ${lv.id}: ${lv.name} — ${LV.goalText(lv)}`;
      b.setAttribute('aria-label', b.title);
      b.onclick = () => startCampaign(i);
    }
    grid.appendChild(b);
  });
  $('lv-sum').textContent = `Пройдено ${beatenCount()} из ${LEVELS.length} · ★ ${starsTotal()}/${LEVELS.length * 3}`;
  const all = beatenCount() >= LEVELS.length;
  $('btn-continue').textContent = all ? '▶ Сыграть финал ещё раз' : `▶ Играть: уровень ${LEVELS[next].id} · ${LEVELS[next].name}`;
}
function openLevels() { Snd.init(); state = state === 'over' ? 'menu' : state; if (G && state === 'menu') { G = null; showScreen('menu'); } closeAll(); buildLevelGrid(); openModal('md-levels'); }

/* ═══ КОНКУРС: выбор денежной стойки ═══ */
const COURT_POS = [[6, 9], [20, 55], [50, 84], [80, 55], [94, 9]];
function buildCourt() {
  const box = $('court');
  box.querySelectorAll('button').forEach(b => b.remove());
  LV.RACKS.forEach((r, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = i === settings.money ? 'on' : '';
    b.style.left = COURT_POS[i][0] + '%'; b.style.top = COURT_POS[i][1] + '%';
    b.innerHTML = `${i === settings.money ? '💰' : i + 1}<small>${r.short}</small>`;
    b.setAttribute('aria-label', `${r.name}${i === settings.money ? ' — денежная' : ''}`);
    b.onclick = () => { settings.money = i; saveSettings(); buildCourt(); snd('click'); };
    box.appendChild(b);
  });
  $('three-sum').textContent = `Денежная стойка: ${LV.RACKS[settings.money].name} (${fmt1(LV.RACKS[settings.money].spot)} м). Максимум — ${LV.maxThree()} очка. Рекорд: ${stats.modes.three.best}.`;
}

/* ═══ НАСТРОЙКИ ═══ */
function syncHintSegs() {
  $$('#opt-hint button, #pause-hint button').forEach(b => b.classList.toggle('active', b.dataset.hint === settings.hint));
  $$('#opt-ctl button').forEach(b => b.classList.toggle('active', b.dataset.ctl === settings.ctl));
}
function buildSettings() {
  $('opt-sound').checked = !Snd.muted;
  $('opt-vibro').checked = settings.vibro;
  syncHintSegs();
  const g = $('skin-grid');
  g.textContent = '';
  R.SKINS.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'skin' + (i === skinId ? ' on' : '');
    b.setAttribute('aria-label', 'Мяч ' + (i + 1));
    b.style.background = `radial-gradient(circle at 35% 30%, ${s.c1}, ${s.c2})`;
    if (i !== skinId) b.style.boxShadow = `0 0 14px ${s.glow}66`;
    b.onclick = () => { skinId = i; R.skin = i; store.set(K.skin, String(i)); buildSettings(); snd('click'); if (G && state !== 'play') render(); };
    g.appendChild(b);
  });
}
$$('#opt-hint button, #pause-hint button').forEach(b => b.addEventListener('click', () => {
  settings.hint = b.dataset.hint; saveSettings(); syncHintSegs(); snd('click');
  if (G) { G.hintUsed = settings.hint; updateWindChip(); }
}));
$$('#opt-ctl button').forEach(b => b.addEventListener('click', () => { settings.ctl = b.dataset.ctl; saveSettings(); syncHintSegs(); snd('click'); updateAimBar(); }));
$('opt-sound').addEventListener('change', e => { Snd.init(); Snd.setMuted(!e.target.checked); snd('click'); });
$('opt-vibro').addEventListener('change', e => { settings.vibro = e.target.checked; saveSettings(); vib(30); });
$('btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Сбросить звёзды кампании, рекорды, статистику, достижения и историю? Настройки останутся.', { title: 'СБРОС', ok: 'Сбросить', danger: true });
  if (!ok) return;
  for (const k of [K.survival, K.completed, K.stars, K.unlocked, K.stats, K.ach, K.hist]) store.del(k);
  legacyUnlocked = 1; completed = {}; starMap = {}; unlocked = {}; history = [];
  for (const m of MODES) stats.modes[m] = blankMode();
  stats.noHintHits = 0; stats.longHits = 0; stats.racksFull = 0;
  refreshMenu();
  KuArcade.toast('Прогресс сброшен', 'good');
});

/* ═══ СТАТИСТИКА, ДОСТИЖЕНИЯ, ИСТОРИЯ ═══ */
let stTab = 'all';
function renderStats() {
  $$('#st-tabs button').forEach(b => b.classList.toggle('active', b.dataset.m === stTab));
  const card = (v, l, gold) => `<div class="st-card"><div class="sv${gold ? ' g' : ''}">${v}</div><div class="sl">${l}</div></div>`;
  let m;
  if (stTab === 'all') { m = blankMode(); for (const k of MODES) for (const f in m) m[f] = f === 'bestStreak' || f === 'best' ? Math.max(m[f], stats.modes[k][f]) : m[f] + stats.modes[k][f]; }
  else m = stats.modes[stTab];
  let html = card(m.runs, 'Игр') + card(m.shots, 'Бросков') + card(m.hits, 'Попаданий') + card(pct(m.hits, m.shots) + '%', 'Точность') +
    card(m.clean, 'Чистых') + card(m.bank, 'От щита') + card(m.bestStreak, 'Лучшая серия', true);
  if (stTab === 'all') html += card(stats.noHintHits, 'Без подсказки') + card(stats.longHits, 'Из-за дуги') + card(Math.round(m.time / 60) + ' мин', 'В игре');
  if (stTab === 'campaign') html += card(`${beatenCount()}/${LEVELS.length}`, 'Уровней', true) + card(`${starsTotal()}/${LEVELS.length * 3}`, 'Звёзд', true) + card(m.wins, 'Побед');
  if (stTab === 'survival' || stTab === 'timed' || stTab === 'three') html += card(m.best, 'Рекорд', true);
  if (stTab === 'three') html += card(stats.racksFull, 'Полных стоек') + card(LV.maxThree(), 'Максимум');
  $('st-grid').innerHTML = html;
}
$$('#st-tabs button').forEach(b => b.addEventListener('click', () => { stTab = b.dataset.m; renderStats(); }));
function renderAch() {
  const got = ACH.filter(a => unlocked[a.id]).length;
  $('ach-count').textContent = `${got}/${ACH.length}`;
  $('ach-list').innerHTML = ACH.map(a => {
    const u = unlocked[a.id], v = Math.min(a.need, a.val());
    const prog = !u && a.need > 1 ? `<div class="ach-prog"><i style="width:${(v / a.need * 100).toFixed(0)}%"></i></div>` : '';
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${u ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : a.need > 1 ? ` • ${v}/${a.need}` : ''}</p>${prog}</div></div>`;
  }).join('');
}
const HINT_NAME = { full: 'полная', short: 'короткая', off: 'без подсказки' };
function renderHistory() {
  const box = $('history-list');
  if (!history.length) { box.innerHTML = '<div class="empty">Пока пусто — сыграй партию!</div>'; return; }
  box.innerHTML = history.map(h => {
    const m = MODES.includes(h.m) ? h.m : 'campaign';
    let title = MODE_NAME[m];
    if (m === 'campaign') { const lv = LEVELS.find(l => l.id === h.lv); title += ` · ур. ${num(h.lv, '?')}${lv ? ' «' + lv.name + '»' : ''} — ${h.win ? '★'.repeat(Math.max(1, Math.min(3, num(h.st, 1)))) : 'не пройден'}`; }
    else title += ` — ${num(h.sc, 0)} ${plural(num(h.sc, 0), ['очко', 'очка', 'очков'])}${h.win ? ' 🏆' : ''}`;
    const when = num(h.d, 0) ? new Date(num(h.d, 0)).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const n = num(h.n, 0), hh = num(h.h, 0);
    const parts = [`${hh}/${n} (${pct(hh, n)}%)`, `чистых ${num(h.c, 0)}`];
    if (num(h.bs, 0) >= 3) parts.push(`серия ${num(h.bs, 0)}`);
    if (HINT_NAME[h.hint]) parts.push(HINT_NAME[h.hint]);
    if (when) parts.push(when);
    const div = document.createElement('div');
    div.className = 'ach-item' + (h.win ? ' unlocked' : '');
    div.innerHTML = `<div class="ach-icon">${MODE_ICON[m]}</div><div class="ach-info"><h4></h4><p></p></div>`;
    div.querySelector('h4').textContent = title;
    div.querySelector('p').textContent = parts.join(' • ');
    return div.outerHTML;
  }).join('');
}
