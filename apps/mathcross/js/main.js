'use strict';
/* ═══ Экраны и окна ═══ */
let screen = 'menu';
function show(n) { screen = n; document.querySelectorAll('.ku-screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + n)); if (n === 'menu') menu(); }
const overlay = () => [...document.querySelectorAll('.ku-overlay.open')].pop();
function openOverlay(id) { $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary:not([hidden]),[data-close]'); if (b) setTimeout(() => b.focus({ preventScroll: true }), 30); }
function closeOverlay(id) { $(id).classList.remove('open'); }
function closeAll() { document.querySelectorAll('.ku-overlay.open').forEach(o => o.classList.remove('open')); }
function pause() { if (phase !== 'play') return; endDrag(null, true); setSave(S.mode, S); $('pause-info').textContent = $('g-title').textContent + ' · ' + mmss(S.t); openOverlay('ov-pause'); }
function toMenu() { closeAll(); if (phase === 'play') setSave(S.mode, S); phase = 'menu'; show('menu'); }
async function restart() { if (Object.keys(S.fill).length > 2 && !await KuArcade.confirm('Убрать все числа и начать этот кроссворд заново?', { ok: 'Заново' })) return; start(S.mode, S.diff, S.key, true); }
function go(m) { start(m, data.diff, data.n[m][data.diff]); }
function daily() { start('daily', dayDiff(today()), today()); }
function menu() {
  const seg = $('seg-diff'); if (!seg.children.length) DIFFS.forEach((d, i) => { const b = document.createElement('button'); b.textContent = d.name; b.onclick = () => { data.diff = i; store(KEY, data); SFX.tap(); menu(); }; seg.appendChild(b); });
  [...seg.children].forEach((b, i) => { b.classList.toggle('active', i === data.diff); b.setAttribute('aria-pressed', i === data.diff); });
  for (const m of ['classic', 'arcade']) { const s = getSave(m), n = data.n[m][data.diff], c = s && s.diff === data.diff && s.key === n && Object.keys(s.fill).length; $(m + '-sub').textContent = (c ? 'Продолжить: № ' : 'Уровень ') + (n + 1); }
  const d = getSave('daily'), k = data.daily === today() || data.daily === yesterday() ? data.streak : 0;
  $('daily-sub').textContent = data.daily === today() ? '✓ Дней: ' + k : d && d.key === today() ? 'Продолжить' : DIFFS[dayDiff(today())].name;
}
const on = (id, f) => { $(id).onclick = f; };
on('btn-classic', () => go('classic')); on('btn-arcade', () => go('arcade')); on('btn-daily', daily);
on('btn-rules', () => openOverlay('ov-rules')); on('p-rules', () => openOverlay('ov-rules')); on('btn-settings', () => openOverlay('ov-settings')); on('p-settings', () => openOverlay('ov-settings'));
on('btn-stats', () => {
  const r = []; DIFFS.forEach((d, i) => r.push([d.name + ': классика / аркада', data.n.classic[i] + ' / ' + data.n.arcade[i]], [d.name + ': лучшее без подсказок', data.best[i] ? mmss(data.best[i]) : '—']));
  r.push(['Игр дня решено', data.days], ['Дней подряд', data.daily === today() || data.daily === yesterday() ? data.streak : 0]); fill('st-list', r); openOverlay('ov-stats');
});
on('btn-pause', pause); on('p-resume', () => closeOverlay('ov-pause')); on('p-restart', restart); on('p-menu', toMenu); on('w-next', () => { data.diff = S.diff; go(S.mode); }); on('w-menu', toMenu);
on('l-again', () => start('arcade', S.diff, S.key, true)); on('l-menu', toMenu); on('btn-undo', doUndo); on('btn-hint', hint);
on('btn-clear', () => { const ch = blanks().filter(i => value(i) !== null && !S.lock.includes(i)).map(i => [i, value(i)]); if (phase !== 'play' || !ch.length) return; ch.forEach(([i]) => delete S.fill[i]); marks.clear(); undo.push(ch); SFX.off(); sel = blanks().find(i => value(i) === null); refresh(); setSave(S.mode, S); });
document.querySelectorAll('.ku-overlay').forEach(o => { const x = o.querySelector('[data-close]'); if (x) { x.onclick = () => closeOverlay(o.id); o.addEventListener('pointerdown', e => { if (e.target === o) closeOverlay(o.id); }); } });
['sound', 'vibro'].forEach(k => { const i = $('set-' + k); i.checked = settings[k]; i.onchange = () => { settings[k] = i.checked; store(KEY_SET, settings); if (k === 'sound') SFX.tap(); else buzz(20); }; });
on('set-reset', async () => {
  if (!await KuArcade.confirm('Стереть уровни, лучшее время и незаконченные кроссворды?', { title: 'СБРОС', ok: 'Стереть', danger: true })) return;
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_SAVE); } catch (e) {}
  data = loadData(); phase = 'menu'; toMenu(); KuArcade.toast('Прогресс сброшен', 'good');
});
new ResizeObserver(() => { if (screen === 'game') layout(); }).observe($('stage'));
document.addEventListener('visibilitychange', () => { if (document.hidden && phase === 'play') { endDrag(null, true); setSave(S.mode, S); } });

/* Картинка в меню */
[[2, 0, '7'], [2, 1, '×', 'o'], [2, 2, '', 'b'], [2, 3, '=', 'o'], [2, 4, '42'], [0, 2, '9'], [1, 2, '−', 'o'], [3, 2, '=', 'o'], [4, 2, '3']].forEach(([x, y, t, c]) => {
  const i = document.createElement('i'); i.textContent = t; i.className = c || ''; i.style.left = x * 20 + '%'; i.style.top = y * 20 + '%'; $('hero').appendChild(i);
});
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
