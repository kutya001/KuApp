'use strict';
/* ═══ Таймер (только в игре, без пауз и окон, вкладка видна) ═══ */
setInterval(() => {
  if (screen !== 'game' || paused || G.over || G.busy || !G.lv || document.hidden || anyOverlay()) return;
  G.sec++; stats.time++;
  $('time').textContent = fmtTime(G.sec);
  if (G.sec % 5 === 0) { saveGame(); saveStats(); }
}, 1000);

/* ═══ Пауза, меню ═══ */
function pauseGame() {
  finishAnim();
  // пока головоломка готовится (или не удалась) — тоже можно открыть паузу и выйти в меню
  if (screen !== 'game' || (G.over && G.lv) || anyOverlay()) return;
  paused = true;
  G.sel = null; render();
  const lv = G.lv;
  let info = '';
  if (lv) {
    if (G.mode === 'level') { const ch = WSE.CHAPTERS[chapterOf(G.id)]; info = `Глава ${chapterOf(G.id) + 1} · ${ch.icon} ${ch.name}. `; }
    info += specText(lv) + `. Минимум — ${movesWord(lv.opt)}.`;
  } else info = 'Головоломка ещё готовится…';
  $('pause-info').textContent = info;
  $('p-new').hidden = G.mode !== 'free';
  openOv('ov-pause');
  saveGame(); saveStats();
}
function resumeGame() { closeOv('ov-pause'); paused = false; }
function toMenu() {
  finishAnim();
  cancelJob('gen'); cancelJob('check'); cancelJob('back');
  saveGame(); saveStats();
  OVERLAYS.forEach(o => $(o).classList.remove('open'));
  paused = false; G.busy = false; $('gen').hidden = true;
  G.hintWait = false; markHintWait(false);
  showScreen('menu');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saveGame(); saveStats(); if (screen === 'game' && !G.over && !G.busy && !anyOverlay()) pauseGame(); }
});
window.addEventListener('pagehide', () => { saveGame(); saveStats(); });

/* ═══ Меню ═══ */
function refreshMenu() {
  const nx = nextLevel(), dc = doneCount(), st = starsTotal();
  if (saves.level && isUnlocked(saves.level.id)) $('camp-sub').textContent = `▶ Продолжить: уровень ${saves.level.id} · ${movesWord(saves.level.mv.length)}`;
  else if (!nx) $('camp-sub').textContent = 'Все уровни пройдены! ★ ' + st + ' / ' + NLV * 3;
  else { const ch = WSE.CHAPTERS[chapterOf(nx)]; $('camp-sub').textContent = `Уровень ${nx} · ${ch.name}`; }
  $('levels-sub').textContent = `★ ${st} / ${NLV * 3}`;
  const td = today(), dd = daily.done[td], strk = dailyStreak();
  if (saves.daily && saves.daily.id !== td) { delete saves.daily; writeSaves(); }
  $('daily-sub').textContent = dd ? `✓ Решена · ${movesWord(dd.m)}` + (strk > 1 ? ` · 🔥${strk}` : '')
    : saves.daily ? `▶ Продолжить · ${movesWord(saves.daily.mv.length)}` : strk ? `Серия 🔥${strk} — не прервите` : 'Одна на всех';
  $('free-sub').textContent = saves.free ? '▶ Есть начатая' : 'Свои параметры';
  const parts = [`Пройдено уровней: ${dc} из ${NLV}`, `Звёзд: ${st} / ${NLV * 3}`];
  if (strk) parts.push(`Серия дней: 🔥${strk}`);
  $('menu-stats').textContent = parts.join(' • ');
}
const HERO_W = 34, HERO_H = 104;        // как --tw и --th у .ws-hero
function buildHero() {
  const h = $('hero');
  h.innerHTML = '';
  [[0, 6, 0, 4], [6, 4, 6], [4], [1, 1, 1, 1]].forEach(t => { const el = tubeEl(); dressTube(el, t, 4, undefined, {}); h.appendChild(el); paintLiq(liqOf(el), visOf(t, 0), HERO_W, HERO_H, 4); });
}

/* ── Выбор уровня: главы по 25 ── */
let lvChapter = 0;
const CH_DESC = [
  'Основы: от 2 до 8 цветов, две пустые пробирки. Первые задачи с одной пустой.',
  'Тесно: одна пустая пробирка встречается всё чаще, цветов — до 10.',
  'Скрытые слои «?»: сначала часть, потом всё, кроме верхних порций.',
  'Пробирки на 5 слоёв: длиннее цепочки, больше планирования.',
  'Большие наборы: 9–12 цветов, скрытые слои и одна пустая на 6–7 цветов.',
  'Пять слоёв и «?» вместе, до 11 цветов.',
  'Всё вперемешку: самые разные испытания подряд.',
  'Финал: самые трудные головоломки кампании.'
];
function openLevels(ch) {
  const nx = nextLevel();
  lvChapter = ch !== undefined ? ch : chapterOf(nx || NLV);
  buildLevels();
  openOv('ov-levels');
}
function buildLevels() {
  const tabs = $('ch-tabs'); tabs.innerHTML = '';
  WSE.CHAPTERS.forEach((c, i) => {
    let s = 0; for (let n = i * PER + 1; n <= (i + 1) * PER; n++) s += progress.lv[n] ? progress.lv[n].s : 0;
    const b = document.createElement('button');
    b.className = 'ch-tab' + (i === lvChapter ? ' active' : '');
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === lvChapter);
    b.setAttribute('aria-label', `Глава ${i + 1}: ${c.name}, звёзд ${s} из ${PER * 3}`);
    b.innerHTML = `<span>${c.icon}</span><small>${s ? '★' + s : i + 1}</small>`;
    b.onclick = () => { lvChapter = i; buildLevels(); };
    tabs.appendChild(b);
  });
  const c = WSE.CHAPTERS[lvChapter];
  let s = 0;
  const grid = $('lv-grid'); grid.innerHTML = '';
  const nx = nextLevel();
  for (let n = lvChapter * PER + 1; n <= (lvChapter + 1) * PER; n++) {
    const r = progress.lv[n], p = WSE.levelSpec(n), open = isUnlocked(n);
    if (r) s += r.s;
    const b = document.createElement('button');
    b.className = 'lv' + (n === nx ? ' cur' : '') + (saves.level && saves.level.id === n ? ' saved' : '');
    b.disabled = !open;
    const tag = (p.empty === 1 ? '1' : '') + (p.cap === 5 ? '5' : '') + (p.hidden ? '?' : '');
    b.innerHTML = open ? `${n}<small>${r ? starsHTML(r.s) : ''}</small>${tag ? `<span class="tag">${tag}</span>` : ''}` : '🔒<small></small>';
    b.setAttribute('aria-label', `Уровень ${n}` + (open ? (r ? `, звёзд ${r.s}` : '') : ', закрыт'));
    b.onclick = () => { closeOv('ov-levels'); startLevel(n); };
    grid.appendChild(b);
  }
  $('ch-name').textContent = `Глава ${lvChapter + 1} · ${c.icon} ${c.name}`;
  $('ch-stars').textContent = `★ ${s} / ${PER * 3}`;
  $('ch-desc').textContent = CH_DESC[lvChapter] || '';
}

/* ── Свободная игра ── */
let fr = WSE.parseSpec(settings.free);
function frFix() {
  fr.colors = Math.max(2, Math.min(WSE.maxColors(fr.cap, fr.empty), fr.colors));
}
function buildFree() {
  frFix();
  $('fr-c').textContent = fr.colors;
  $$('#fr-cap button').forEach(b => b.classList.toggle('active', +b.dataset.v === fr.cap));
  $$('#fr-empty button').forEach(b => b.classList.toggle('active', +b.dataset.v === fr.empty));
  $$('#fr-hid button').forEach(b => b.classList.toggle('active', +b.dataset.v === fr.hidden));
  const spec = WSE.specStr(fr);
  $$('#presets button').forEach(b => b.classList.toggle('on', b.dataset.spec === spec));
  const tubes = fr.colors + fr.empty;
  $('free-info').textContent = `${tubes} ${plural(tubes, 'пробирка', 'пробирки', 'пробирок')}: ${specText(fr)}. ` +
    `Цветов — до ${WSE.maxColors(fr.cap, fr.empty)} при этих параметрах` + (fr.empty === 1 ? ' (с одной пустой пробиркой решаемых раскладок мало).' : '.') +
    ` Решено свободных: ${fmt(stats.solvedFree)}.`;
  $('fr-cm').disabled = fr.colors <= 2;
  $('fr-cp').disabled = fr.colors >= WSE.maxColors(fr.cap, fr.empty);
  $('free-cont').hidden = !saves.free;
}
$('fr-cm').onclick = () => { fr.colors--; buildFree(); };
$('fr-cp').onclick = () => { fr.colors++; buildFree(); };
$$('#fr-cap button').forEach(b => b.onclick = () => { fr.cap = +b.dataset.v; buildFree(); });
$$('#fr-empty button').forEach(b => b.onclick = () => { fr.empty = +b.dataset.v; buildFree(); });
$$('#fr-hid button').forEach(b => b.onclick = () => { fr.hidden = +b.dataset.v; buildFree(); });
$$('#presets button').forEach(b => b.onclick = () => { fr = WSE.parseSpec(b.dataset.spec); buildFree(); });
$('free-play').onclick = () => { frFix(); settings.free = WSE.specStr(fr); saveSettings(); delete saves.free; writeSaves(); startFree(settings.free); };
$('free-cont').onclick = () => { const s = saves.free; if (s) startFree(s.spec, s.id, s); };

/* ── Статистика ── */
function card(label, value) { return `<div class="st-card"><div class="sv">${value}</div><div class="sl">${label}</div></div>`; }
function buildStats() {
  const lvs = Object.values(progress.lv), nx = nextLevel();
  $('st-camp').innerHTML = card('Пройдено', `${doneCount()} / ${NLV}`) + card('Звёзд', `${starsTotal()} / ${NLV * 3}`) +
    card('На ★★★', lvs.filter(r => r.s === 3).length) + card('Текущий', nx ? 'ур. ' + nx : '✓');
  $('st-ch').innerHTML = WSE.CHAPTERS.map((c, i) => {
    let s = 0, d = 0;
    for (let n = i * PER + 1; n <= (i + 1) * PER; n++) if (progress.lv[n]) { s += progress.lv[n].s; d++; }
    return `<div class="ch-row"><span>${c.icon}</span><span>${i + 1}. ${c.name} <span class="ku-muted">· ${d}/${PER}</span></span><b>★ ${s}/${PER * 3}</b>` +
      `<div class="ku-pbar"><i style="width:${(s / (PER * 3) * 100).toFixed(1)}%"></i></div></div>`;
  }).join('');
  const td = daily.done[today()];
  $('st-daily').innerHTML = card('Решено дней', Object.keys(daily.done).length) + card('Серия', dailyStreak()) + card('Лучшая серия', daily.best) +
    card('Сегодня', td ? movesWord(td.m) : '—');
  $('st-total').innerHTML = card('Решено всего', fmt(stats.solved)) + card('Свободных', fmt(stats.solvedFree)) + card('За минимум ходов', fmt(stats.optimal)) +
    card('Без помощи', fmt(stats.noHelp)) + card('Переливаний', fmt(stats.pours)) + card('Время в игре', fmtTime(stats.time)) +
    card('Подсказок', fmt(stats.hints)) + card('Отмен', fmt(stats.undos)) + card('Доп. пробирок', fmt(stats.tubes)) + card('Начато заново', fmt(stats.restarts));
}
function buildAch() {
  const n = ACHIEVEMENTS.filter(a => unlocked[a.id]).length;
  $('ach-count').textContent = `${n}/${ACHIEVEMENTS.length}`;
  $('ach-list').innerHTML = ACHIEVEMENTS.map(a => {
    const u = unlocked[a.id];
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${u ? a.icon : '🔒'}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${u && Number.isFinite(u) ? ' • ' + new Date(u).toLocaleDateString('ru-RU') : ''}</p></div></div>`;
  }).join('');
}

/* ── Настройки ── */
function buildSettings() {
  $$('#ov-settings [data-opt]').forEach(i => { i.checked = !!settings[i.dataset.opt]; });
  $$('#set-anim button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.anim));
}
$$('#ov-settings [data-opt]').forEach(i => i.addEventListener('change', () => {
  settings[i.dataset.opt] = i.checked; saveSettings();
  if (screen === 'game' && G.P) render();
}));
$$('#set-anim button').forEach(b => b.onclick = () => { settings.anim = b.dataset.v; saveSettings(); buildSettings(); });
$('btn-reset').onclick = async () => {
  const ok = await KuArcade.confirm('Сбросить прогресс кампании, звёзды, статистику, достижения и головоломки дня? Настройки сохранятся.', { title: 'СБРОС', ok: 'Сбросить', danger: true });
  if (!ok) return;
  progress.lv = {}; saveProgress();
  STAT_KEYS.forEach(k => stats[k] = 0); saveStats();
  unlocked = {}; store.set(KEYS.ach, unlocked);
  daily.done = {}; daily.last = ''; daily.streak = 0; daily.best = 0; saveDaily();
  for (const k of Object.keys(saves)) delete saves[k];
  writeSaves();
  KuArcade.toast('Прогресс сброшен', 'good');
  refreshMenu();
};
