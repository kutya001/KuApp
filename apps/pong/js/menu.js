'use strict';
/* ═══ Экраны и окна ═══ */
let curScreen = 'menu';
const OVERLAYS = ['ov-pause', 'ov-over', 'ov-setup', 'ov-tour', 'ov-levels', 'ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-settings', 'ov-more'];
const isOpen = id => $(id).classList.contains('open');
// открытое окно с крестиком: его закрывают Esc и «Назад»
const topModal = () => ['ov-rules', 'ov-settings', 'ov-stats', 'ov-ach', 'ov-history', 'ov-setup', 'ov-tour', 'ov-levels', 'ov-more'].find(isOpen);
const anyOverlay = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog');
let returnTo = null;                          // окно, в которое вернуться после правил/настроек (пауза)
function openOv(id) {
  const el = $(id);
  el.classList.add('open');
  keys.clear();
  setTimeout(() => {
    if (!el.classList.contains('open')) return;
    const b = el.querySelector('.ku-card .ku-btn.primary, .ku-modal footer .ku-btn.primary, .ku-modal footer .ku-btn, .ku-btn');
    if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }, 30);
}
function closeOv(id) { $(id).classList.remove('open'); }
function closeAll() { OVERLAYS.forEach(closeOv); returnTo = null; }
function closeModal(id) {
  closeOv(id);
  if (returnTo && returnTo !== id) { const r = returnTo; returnTo = null; openOv(r); }
}
function toast(m, kind, ms) { if (window.KuArcade) KuArcade.toast(m, ((kind || '') + (curScreen === 'game' ? ' top' : '')).trim(), ms); }
function showScreen(name) {
  curScreen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') refreshMenu();
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeModal(b.closest('.ku-overlay').id); }));
// тап по подложке модального окна закрывает его (карточки паузы/итогов — нет)
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeModal(o.id); }));

/* «Назад» от платформы — один шаг: окно → игра → пауза → меню; false — закрывать нечего, приложение можно закрыть. */
window.kuBack = () => {
  const modal = topModal();
  if (modal) { closeModal(modal); return true; }
  if (curScreen !== 'game' || !S) return false;
  if (paused || S.ended) toMenu(); else pause();
  return true;
};

/* ═══ Меню ═══ */
function charName(id) { return (PC.CHARS[id] || PC.CHARS.even).name; }
function fmtFormat(points, games) { return `до ${points}` + (games > 1 ? ` · до ${games} побед` : ''); }
function refreshMenu() {
  const ai = settings.vs !== 'duo', sum = a => a.reduce((x, y) => x + y, 0), wins = (w, l) => sum(w) + sum(l) ? `Побед: ${sum(w)}` : '';
  segSet('q-vs', settings.vs); segSet('q-level', settings.aiLevel); $('q-level').hidden = !ai; $('q-duo-note').hidden = ai;
  const who = ai ? LEVEL_NAMES[settings.aiLevel] : 'Вдвоём';
  $('best-classic').textContent = `${who} · ${fmtFormat(settings.points, settings.games)}`;
  $('best-table').textContent = [who, ai ? wins(stats.d3W, stats.d3L) : ''].filter(Boolean).join(' · ');
  $('best-match').textContent = 'вращение и подача';
  const o = PC.TOUR[tour.stage];
  $('best-tour').textContent = tour.stage > 0 ? `Соперник ${tour.stage + 1} из ${PC.TOUR.length}: ${o.name} «${o.nick}»`
    : stats.titles ? `🏆 Титулов: ${stats.titles} · новый турнир` : `${PC.TOUR.length} соперников · лестница`;
  const done = stats.campaign;
  $('best-campaign').textContent = done >= PC.CAMPAIGN.length ? '🏆 Пройдена' : `Уровень ${done + 1} из ${PC.CAMPAIGN.length}`;
  $('best-tennis').textContent = `${LEVEL_NAMES[settings.aiLevel]} · ${fmtFormat(settings.points, settings.games)}`;
  $('best-wall').textContent = 'Рекорд: ' + stats.wallBest;
  $('best-targets').textContent = 'Рекорд: ' + stats.targBest;
  $('best-arcade').textContent = stats.arcadeW + stats.arcadeL ? `Побед: ${stats.arcadeW}` : 'с усилениями';
  $('best-retro').textContent = stats.retroW + stats.retroL ? `Побед: ${stats.retroW}` : 'чёрно-белый';
  $('best-endless').textContent = 'Рекорд: ' + stats.endless;
  $('best-duo').textContent = 'с закруткой, аркада, ретро';
  const got = ACH.filter(a => unlocked[a.id]).length;
  $('menu-stats').textContent = stats.played ? `Сыграно матчей: ${stats.played} • Побед над ИИ: ${stats.wins} • Достижений: ${got}/${ACH.length}` : 'Сыграй первый матч!';
}

/* ── Настройка матча (с ИИ / вдвоём) ── */
let setupMode = 'match';
function segSet(id, v) { $$(`#${id} button`).forEach(b => b.classList.toggle('active', b.dataset.v === String(v))); }
const SETUP_TITLE = { match: '🌀 Матч с закруткой', duo: '👥 Вдвоём', tennis: '🏓 Настольный теннис', arcade: '🎁 Аркада с усилениями', retro: '📺 Ретро-понг' };
function renderSetup() {
  $('su-title').textContent = SETUP_TITLE[setupMode];
  $('su-kind').hidden = setupMode !== 'duo'; segSet('su-duo', settings.duoKind);
  $('su-assist-row').hidden = setupMode !== 'tennis'; $('su-assist').checked = settings.assist;
  $('su-ai').hidden = setupMode === 'duo';
  segSet('su-level', settings.aiLevel); segSet('su-char', settings.aiChar);
  segSet('su-points', settings.points); segSet('su-games', settings.games);
  $('su-win2').checked = settings.winBy2;
  $('su-char-note').textContent = CHAR_NOTES[settings.aiChar];
  const p = settings.points, every = p >= 21 ? 5 : 2;
  $('su-note').innerHTML = `Подача — по ${every} ${plural(every, 'очку', 'очка', 'очков')}` +
    (settings.winBy2 ? `, при ${p - 1}:${p - 1} — по одной, до разницы в 2.` : `; партия до ${p} без «больше-меньше».`) +
    (settings.games > 1 ? ` Матч — до <b>${settings.games}</b> ${plural(settings.games, 'победы', 'побед', 'побед')} в партиях.` : '') +
    (setupMode === 'duo' ? '<br>Игрок 1 — W S (A D) или нижняя/левая половина экрана, игрок 2 — ↑ ↓ (← →) или верхняя/правая.' : '');
}
function bindSeg(id, key, conv) {
  $$(`#${id} button`).forEach(b => b.addEventListener('click', () => { sfx.click(); settings[key] = conv(b.dataset.v); saveSettings(); renderSetup(); renderSettings(); }));
}
bindSeg('su-level', 'aiLevel', v => +v);
bindSeg('su-char', 'aiChar', v => v);
bindSeg('su-points', 'points', v => +v);
bindSeg('su-games', 'games', v => +v);
$('su-win2').addEventListener('change', () => { settings.winBy2 = $('su-win2').checked; saveSettings(); renderSetup(); renderSettings(); });
bindSeg('su-duo', 'duoKind', v => v);
$('su-assist').addEventListener('change', () => { settings.assist = $('su-assist').checked; saveSettings(); renderSettings(); });
$('su-play').addEventListener('click', () => { if (setupMode === 'duo') startDuo(); else if (setupMode === 'tennis') startTennis(); else if (setupMode === 'match') startMatch(); else startVariant(setupMode); });
for (const m of ['tennis', 'arcade', 'retro']) $('btn-' + m).addEventListener('click', () => { AudioSys.init(); sfx.click(); setupMode = m; renderSetup(); openFromMore('ov-setup'); });
$('btn-wall').addEventListener('click', () => { AudioSys.init(); startDrill('wall'); });
$('btn-targets').addEventListener('click', () => { AudioSys.init(); startDrill('targets'); });
$$('#tour-kind button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.tourKind = b.dataset.v; saveSettings(); renderTour(); }));
for (const m of ['match', 'duo']) $('btn-' + m).addEventListener('click', () => { AudioSys.init(); sfx.click(); setupMode = m; renderSetup(); openFromMore('ov-setup'); });

/* ── Главный экран: два режима, соперник, остальное — в «Ещё режимы» ── */
$('btn-classic').addEventListener('click', () => { AudioSys.init(); sfx.click(); startQuick(false); });
$('btn-table').addEventListener('click', () => { AudioSys.init(); sfx.click(); startQuick(true); });
$$('#q-vs button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.vs = b.dataset.v; saveSettings(); refreshMenu(); }));
$$('#q-level button').forEach(b => b.addEventListener('click', () => { sfx.click(); settings.aiLevel = +b.dataset.v; saveSettings(); refreshMenu(); }));
$('btn-more').addEventListener('click', () => { sfx.click(); openOv('ov-more'); });
// окно режима поверх списка: закрыли — снова список
function openFromMore(id) { if (isOpen('ov-more')) { closeOv('ov-more'); returnTo = 'ov-more'; } openOv(id); }

/* ── Турнир ── */
function renderTour() {
  const T = PC.TOUR;
  $('tour-count').textContent = stats.titles ? `· титулов: ${stats.titles}` : '';
  $('ladder').innerHTML = T.map((o, i) => {
    const st = i < tour.stage ? 'done' : i === tour.stage ? 'cur' : 'lock';
    const icon = st === 'done' ? '✅' : st === 'cur' ? '▶' : '🔒';
    const fmt = o.games > 1 ? `до ${o.games} побед по ${o.points}` : `партия до ${o.points}`;
    return `<div class="rung ${st}"><div class="av" style="--c:${o.color}">${esc(o.name[0])}</div>` +
      `<div class="nm"><h4>${i + 1}. ${esc(o.name)} «${esc(o.nick)}»</h4><p>${levelLabel(o.skill)} · ${fmt}</p></div>` +
      `<div class="st">${icon}</div></div>`;
  }).join('');
  const o = T[tour.stage];
  $('tour-cur').innerHTML = `Следующий соперник: <b>${esc(o.name)} «${esc(o.nick)}»</b><br>${esc(o.about)}`;
  $('tour-play').textContent = `▶ Играть: ${o.name}`;
  $('tour-reset').hidden = tour.stage === 0;
  segSet('tour-kind', settings.tourKind);
}
// название уровня по мастерству (для промежуточных — ближайший снизу с плюсом)
function levelLabel(skill) {
  const s = skill * 3, i = Math.floor(s + 1e-6), f = s - i;
  if (i >= 3 || (i === 2 && f >= 0.67)) return LEVEL_NAMES[3];
  return f >= 0.67 ? LEVEL_NAMES[i + 1] : LEVEL_NAMES[i] + (f >= 0.34 ? '+' : '');
}
$('btn-tour').addEventListener('click', () => { AudioSys.init(); sfx.click(); renderTour(); openFromMore('ov-tour'); });
$('tour-play').addEventListener('click', () => startTour());
$('tour-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Начать турнир с первого соперника? Пройденные этапы обнулятся (титулы и статистика сохранятся).', { title: 'ТУРНИР ЗАНОВО', ok: 'Начать заново', danger: true });
  if (!ok) return;
  tour.stage = 0; saveTour(); renderTour(); refreshMenu();
});

/* ── Кампания ── */
let lvSel = 0;
function renderLevels() {
  const done = stats.campaign, n = PC.CAMPAIGN.length;
  $('lv-count').textContent = `· ${Math.min(done, n)}/${n}`;
  $('lv-grid').innerHTML = PC.CAMPAIGN.map((L, i) => {
    const op = i <= done, d = i < done;
    return `<button class="lv${d ? ' done' : ''}${i === lvSel ? ' cur' : ''}" data-i="${i}" ${op ? '' : 'disabled'} aria-label="Уровень ${i + 1}: ${esc(L.name)}${op ? '' : ' — закрыт'}">` +
      `<span class="n">${op ? i + 1 : '🔒'}</span><small>${op ? esc(L.name) : 'закрыт'}</small></button>`;
  }).join('');
  const L = PC.CAMPAIGN[lvSel];
  const bricks = L.obstacles.filter(o => o.type === 'brick').length, solid = L.obstacles.length - bricks;
  $('lv-info').innerHTML = `<b>Уровень ${lvSel + 1} · ${esc(L.name)}</b><br>До ${L.target} ${plural(L.target, 'очка', 'очков', 'очков')} · ИИ: ${levelLabel(L.aiSkill)}, ${charName(L.aiChar).toLowerCase()}` +
    (solid ? ` · преград: ${solid}` : '') + (bricks ? ` · кирпичей: ${bricks}` : '') + (lvSel < done ? ' · ✅ пройден' : '');
  $('lv-play').textContent = `▶ Уровень ${lvSel + 1}`;
}
$('lv-grid').addEventListener('click', e => {
  const b = e.target.closest('.lv'); if (!b || b.disabled) return;
  sfx.click();
  const i = +b.dataset.i;
  if (i === lvSel) { startLevel(i); return; }      // повторный тап — играть
  lvSel = i; renderLevels();
});
$('lv-play').addEventListener('click', () => startLevel(lvSel));
$('btn-campaign').addEventListener('click', () => {
  AudioSys.init(); sfx.click();
  lvSel = Math.min(stats.campaign, PC.CAMPAIGN.length - 1);
  renderLevels(); openFromMore('ov-levels');
});
$('btn-endless').addEventListener('click', () => { AudioSys.init(); startSurvival(); });
