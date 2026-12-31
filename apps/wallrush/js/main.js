'use strict';
/* ═══════════════════════════════════════════════════════════════
 * MENUS
 * ═════════════════════════════════════════════════════════════ */
function showScreen(name) {
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  if (name === 'menu') refreshMenuStats();
}
// 'menu-main' — экран меню, остальные id — оверлеи .ku-overlay
const show = id => { if (id === 'menu-main') showScreen('menu'); else $(id).classList.add('open'); };
const hide = id => { if (id === 'menu-main') showScreen('game'); else $(id).classList.remove('open'); };
let rulesReturn = null;
// Окно итогов: финал (ход ИИ/соперника) мог случиться, пока открыта пауза или правила — закрываем их,
// иначе итоги ложились поверх паузы, а после «Играть снова» новая партия оставалась под паузой
function showEnd() { hide('menu-pause'); hide('menu-rules'); rulesReturn = null; show('menu-end'); }

$('btn-1p').onclick = () => { $('main-btns').style.display = 'none'; $('diff-btns').style.display = 'flex'; };
$('btn-back-main').onclick = () => { $('diff-btns').style.display = 'none'; $('main-btns').style.display = 'flex'; };
$('btn-start-ai').onclick = () => { AudioSys.init(); mode = '1p'; hide('menu-main'); newGame(); };
$('btn-2p').onclick = () => { AudioSys.init(); mode = '2p'; hide('menu-main'); newGame(); };
function openNetLobby() {
  AudioSys.init();
  KuNet.openLobby({
    game: 'wallrush', title: 'WALL RUSH · ПО СЕТИ',
    meta: { gm: GM, label: MODE_NAME[GM] },
    initialState: () => serialize(newState()),
    onStart: startNet
  });
}
$('btn-net').onclick = openNetLobby;
document.querySelectorAll('#diff-selectors button').forEach(b => b.addEventListener('click', () => {
  level = b.dataset.d;
  document.querySelectorAll('#diff-selectors button').forEach(x => x.classList.toggle('active', x === b));
}));

$('btn-rules').onclick = () => { rulesReturn = null; show('menu-rules'); };
$('btn-rules2').onclick = () => { rulesReturn = 'menu-pause'; hide('menu-pause'); show('menu-rules'); };
$('btn-rules-close').onclick = $('btn-rules-x').onclick = () => { hide('menu-rules'); if (rulesReturn) show(rulesReturn); };

function openPause() {
  if (anyMenu() || gameOver) return;   // после финала через 0.9 с откроется окно итогов
  clearInput(); updateHUD();
  $('btn-restart').style.display = isNet() ? 'none' : '';   // по сети «заново» = общий сброс, он в «Играть снова»
  show('menu-pause');
}
$('btn-pause').onclick = openPause;
// Вкладка скрыта: сбросить незаконченный ввод; партия против ИИ / вдвоём — на паузу (по сети соперник не ждёт)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  mouseXY = null;
  if (tp || dragging) { tp = null; press = null; dragging = false; dragStart = null; dragGhost = null; }
  if ($('screen-game').classList.contains('active') && !gameOver && !anyMenu() && mode !== 'net') openPause();
});
$('btn-resume').onclick = () => { hide('menu-pause'); updateHUD(); };
$('btn-restart').onclick = () => { hide('menu-pause'); if (isNet()) { netApply(net.room); return; } newGame(); };
$('btn-undo').onclick = () => undo();

const toMenu = () => {
  clearTimeout(aiTimer); clearTimeout(endTimer);
  leaveNet();
  gameOver = true; aiBusy = false; clearInput(); mouseXY = null;
  ['menu-pause', 'menu-end', 'menu-rules'].forEach(hide);
  $('diff-btns').style.display = 'none'; $('main-btns').style.display = 'flex';
  show('menu-main'); updateHUD();
};
$('btn-quit').onclick = toMenu;
$('btn-end-menu').onclick = toMenu;
$('btn-again').onclick = () => {
  hide('menu-end');
  if (isNet()) {
    if (net.room.status === 'closed') { toMenu(); return; }
    toast('Новая партия…');
    net.reset(serialize(newState()), 0).then(r => netApply(r)).catch(e => { if (!isNet()) return; toast('Ошибка: ' + e.message); if (gameOver) showEnd(); });      // не вышло — окно итога с кнопкой возвращается
    return;
  }
  newGame();
};

const MODE_SUB = {
  edge: 'Доведи фишку до своего ряда. Строй стены.',
  center: 'С краёв — к центру. Строй стены.',
  race: 'Общий старт и финиш. Кто быстрее?'
};
function chooseGoalMode(m) {
  setGoalMode(m);
  try { localStorage.setItem('wallrush_mode', GM); } catch (e) {}
  document.querySelectorAll('#mode-selectors button').forEach(x => x.classList.toggle('active', x.dataset.m === GM));
  $('menu-sub').textContent = MODE_SUB[GM];
  $('wrap').classList.toggle('race', GM === 'race');
  S = newState(); history = []; clearInput(); lastWall = null;
  for (const p of [0, 1]) { disp[p].x = S.pos[p][1]; disp[p].y = S.pos[p][0]; }
  layout(); updateHUD(); refreshMenuStats();
}
document.querySelectorAll('#mode-selectors button').forEach(b => b.addEventListener('click', () => chooseGoalMode(b.dataset.m)));

/* ── Boot ── */
try { chooseGoalMode(localStorage.getItem('wallrush_mode') || 'edge'); } catch (e) { chooseGoalMode('edge'); }
layout();
for (const p of [0, 1]) { disp[p].x = S.pos[p][1]; disp[p].y = S.pos[p][0]; }
updateHUD();
requestAnimationFrame(frame);

KuNet.entry({ open: openNetLobby, start: startNet });

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
async function askLeaveNet() {
  if (await KuArcade.confirm('Соперник увидит, что вы вышли, партия прервётся.', { title: 'ВЫЙТИ ИЗ ПАРТИИ?', ok: 'Выйти', cancel: 'Остаться', danger: true }) && $('screen-game').classList.contains('active')) toMenu();
}
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop();      // окно игры по сети: «Отменить» или «Назад»
  if (lobby) lobby.click();
  else if ($('menu-rules').classList.contains('open')) $('btn-rules-close').click();
  else if ($('screen-menu').classList.contains('active')) {
    if ($('diff-btns').style.display !== 'flex') return false;
    $('btn-back-main').click();                             // выбор сложности → главное меню
  } else if ($('menu-pause').classList.contains('open') && isNet() && !gameOver) askLeaveNet();
  else if (anyMenu() || gameOver) toMenu();                 // пауза или итог
  else openPause();
  return true;
};
