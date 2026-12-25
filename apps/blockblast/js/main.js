'use strict';
/* ═══ Экраны и окна ═══ */
let screen = 'menu';
function show(n) { screen = n; document.querySelectorAll('.ku-screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + n)); if (n === 'menu') menu(); }
const overlay = () => [...document.querySelectorAll('.ku-overlay.open')].pop();
function openOverlay(id) { $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary,[data-close]'); if (b) setTimeout(() => b.focus({ preventScroll: true }), 30); }
function closeOverlay(id) { $(id).classList.remove('open'); if (screen === 'game') cv.focus({ preventScroll: true }); }
function closeAll() { document.querySelectorAll('.ku-overlay.open').forEach(o => o.classList.remove('open')); }
function pause() { if (phase !== 'play') return; if (drag) endDrag(null, true); $('pause-info').textContent = $('g-title').textContent + ' · очки: ' + S.score.toLocaleString('ru-RU'); openOverlay('ov-pause'); }
function resume() { closeOverlay('ov-pause'); }
function toMenu() { closeAll(); phase = 'menu'; drag = kb = null; show('menu'); }
async function restart() {
  if (S.moves > 2 && phase === 'play' && !await KuArcade.confirm('Начать партию заново? Текущая не сохранится.', { ok: 'Заново' })) return;
  if (S.mode === 'classic' && S.score > data.best) { data.best = S.score; store(KEY, data); }
  start(S.mode, S.key, true);
}
function menu() {
  const c = getSave('classic'), a = getSave('adv'), d = getSave('daily'), lvl = Math.min(data.open, LEVELS_N - 1);
  $('classic-sub').textContent = c ? 'Продолжить: ' + c.score.toLocaleString('ru-RU') : 'Рекорд: ' + data.best.toLocaleString('ru-RU');
  $('adv-sub').textContent = data.open >= LEVELS_N && !a ? 'Всё пройдено ✓' : 'Уровень ' + ((a ? a.key : lvl) + 1);
  const n = data.daily === today() || data.daily === yesterday() ? data.streak : 0;
  $('daily-sub').textContent = data.daily === today() ? '✓ Дней: ' + n : d && d.key === today() ? 'Продолжить' : n ? 'Серия: ' + n : 'Новая';
}
function levels() {
  const g = $('lv-grid'); g.textContent = '';
  for (let i = 0; i < LEVELS_N; i++) {
    const L = levelSpec(i), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'), ok = i <= data.open;
    n.textContent = i + 1; s.textContent = !ok ? '🔒' : data.done[i] ? '✓ ' + data.done[i] : L.need ? '💎' : '🎯'; b.className = 'lv-btn' + (data.done[i] ? ' done' : '') + (i === data.open ? ' cur' : '');
    b.disabled = !ok; b.title = L.need ? 'Самоцветы: ' + L.need.reduce((x, y) => x + y) : 'Очки: ' + L.score; b.append(n, s); b.onclick = () => start('adv', i); g.appendChild(b);
  }
  openOverlay('ov-levels');
}
const on = (id, f) => { $(id).onclick = f; };
on('btn-classic', () => start('classic', 0)); on('btn-adv', () => { const a = getSave('adv'); start('adv', a ? a.key : Math.min(data.open, LEVELS_N - 1)); }); on('btn-daily', () => start('daily', today()));
on('btn-levels', levels); on('btn-rules', () => openOverlay('ov-rules')); on('p-rules', () => openOverlay('ov-rules')); on('btn-settings', () => openOverlay('ov-settings')); on('p-settings', () => openOverlay('ov-settings'));
on('btn-pause', pause); on('btn-restart', () => { if (phase === 'play') restart(); }); on('p-resume', resume); on('p-restart', restart); on('p-menu', toMenu);
on('w-next', () => start('adv', S.key + 1)); on('w-replay', () => start(S.mode, S.key, true)); on('w-menu', toMenu); on('o-again', () => start(S.mode, S.key, true)); on('o-menu', toMenu);
document.querySelectorAll('.ku-overlay').forEach(o => { const x = o.querySelector('[data-close]'); if (x) { x.onclick = () => closeOverlay(o.id); o.addEventListener('pointerdown', e => { if (e.target === o) closeOverlay(o.id); }); } });
['sound', 'vibro'].forEach(k => { const i = $('set-' + k); i.checked = settings[k]; i.onchange = () => { settings[k] = i.checked; store(KEY_SET, settings); if (k === 'sound') SFX.pick(); else buzz(20); }; });
on('set-reset', async () => {
  if (!await KuArcade.confirm('Стереть рекорд, пройденные уровни и незаконченные партии?', { title: 'СБРОС', ok: 'Стереть', danger: true })) return;
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_SAVE); } catch (e) {}
  data = loadData(); toMenu(); KuArcade.toast('Прогресс сброшен', 'good');
});
new ResizeObserver(() => { if (screen === 'game') { if (drag) endDrag(null, true); layout(); } }).observe($('stage'));
document.addEventListener('visibilitychange', () => { if (document.hidden && drag) endDrag(null, true); });

/* Картинка в меню */
function hero() {
  const h = $('hero'), g = h.getContext('2d'), z = 60, art = ['6.....22', '666...22', '4.....55', '44..3355', '44.33.11', '777.4411', '77.444.1', '22255566'];
  const bg = { neon: ['#0a0f2c', 'rgba(255,255,255,.05)', 2, 8], blue: ['#232f63', '#2c3a75', 1, 1], wood: ['#4c2f1b', '#6a462d', 1.5, 5] }[look];
  h.width = h.height = z * 8; g.fillStyle = bg[0]; g.fillRect(0, 0, 480, 480); const d = dpr; dpr = 1;
  art.forEach((r, y) => [...r].forEach((c, x) => { rr(g, x * z + bg[2], y * z + bg[2], z - 2 * bg[2], z - 2 * bg[2], bg[3]); g.fillStyle = bg[1]; g.fill(); if (c !== '.') block(g, +c, (x * 5 + y * 3) % 11 === 0 ? 1 + (x + y) % 3 : 0, x * z, y * z, z); }));
  dpr = d;
}
/* Графика и вид поля меняются и посреди партии */
function relook() { applyLook(); hero(); document.querySelectorAll('#set-skin button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.skin)); if (S && screen === 'game') { layout(); kick(); } }
document.querySelectorAll('#set-skin button').forEach(b => { b.onclick = () => { settings.skin = b.dataset.v; store(KEY_SET, settings); relook(); }; });
window.addEventListener('ku-art', relook);
relook();
menu();

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const ov = overlay();
  if (ov && ov.querySelector('[data-close]')) closeOverlay(ov.id);
  else if (ov) toMenu();                                    // пауза или итог
  else if (screen !== 'game') return false;
  else { pause(); if (!overlay()) toMenu(); }
  return true;
};
