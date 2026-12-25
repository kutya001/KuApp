'use strict';
/* ═══ Кнопки ═══ */
$('#btn-classic').addEventListener('click', () => launch('classic'));
$('#btn-timed').addEventListener('click', () => launch('timed'));
$('#btn-limited').addEventListener('click', () => launch('limited'));
$('#btn-duo').addEventListener('click', () => launch('duo'));
$('#btn-daily').addEventListener('click', () => launch('daily'));
$('#btn-continue').addEventListener('click', () => { const sv = loadSave(); sfx.click(); if (sv) beginGame(sv, true); else refreshMenu(); });
$('#btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });
$('#btn-stats').addEventListener('click', () => { sfx.click(); openStats(); });
$('#btn-ach').addEventListener('click', () => { sfx.click(); openAch(); });
$('#btn-history').addEventListener('click', () => { sfx.click(); openHistory(); });
$('#btn-settings').addEventListener('click', () => { sfx.click(); openSettings(false); });
$('#btn-pause').addEventListener('click', () => { sfx.click(); pause(); });
$('#btn-restart').addEventListener('click', () => { sfx.click(); restartAsk(); });
$('#p-resume').addEventListener('click', () => { sfx.click(); resume(); });
$('#p-restart').addEventListener('click', () => { sfx.click(); restartAsk(); });
$('#p-rules').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openOv('ov-rules'); });
$('#p-settings').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openSettings(true); });
$('#p-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('#o-again').addEventListener('click', () => { sfx.click(); again(); });
$('#o-copy').addEventListener('click', () => copyResult());
$('#o-menu').addEventListener('click', () => { sfx.click(); toMenu(); });

/* ═══ Клавиатура ═══ */
function setRoving(i) {
  if (!cardEls[i]) return;
  if (cardEls[focusIdx]) cardEls[focusIdx].tabIndex = -1;
  focusIdx = i; cardEls[i].tabIndex = 0;
}
function focusCard(i) { setRoving(i); try { cardEls[i].focus({ preventScroll: true }); } catch (e) {} }
const DIRS = { ArrowUp: [-1, 0], KeyW: [-1, 0], ArrowDown: [1, 0], KeyS: [1, 0], ArrowLeft: [0, -1], KeyA: [0, -1], ArrowRight: [0, 1], KeyD: [0, 1] };
// Tab не уходит из открытого окна под него
function trapTab(e) {
  const ovs = [...$$('.ku-overlay.open')], ov = ovs[ovs.length - 1];
  if (!ov) return false;
  const f = [...ov.querySelectorAll('button, input')].filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return false;
  e.preventDefault();
  const i = f.indexOf(document.activeElement);
  f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  return true;
}
document.addEventListener('keydown', e => {
  if (dialogOpen()) return;                              // диалог набора обрабатывает клавиши сам
  if (e.key === 'Tab') { trapTab(e); return; }
  const modal = MODALS.find(isOpen);
  if (modal) { if (e.code === 'Escape') { e.preventDefault(); closeOv(modal); } return; }
  if (screen !== 'game' || !G) return;
  if (isOpen('ov-over')) return;                         // Enter — кнопка окна в фокусе
  if (e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); if (!e.repeat) paused ? resume() : pause(); return; }
  if (paused) return;
  if (e.code === 'KeyR') { e.preventDefault(); if (!e.repeat) restartAsk(); return; }
  const d = DIRS[e.code];
  if (d) {
    e.preventDefault();
    const a = document.activeElement, cur = a && a.classList && a.classList.contains('card') ? +a.dataset.i : -1;
    if (cur < 0) { focusCard(focusIdx); return; }
    const [r, c] = visPos(cur);
    focusCard(idxAt(clamp(r + d[0], 0, visRows() - 1), clamp(c + d[1], 0, visCols() - 1)));
    return;
  }
  if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
    const a = document.activeElement;
    if (a && a.classList && a.classList.contains('card')) { e.preventDefault(); if (!e.repeat) tap(+a.dataset.i); }  // без двойного «клика» кнопки
  }
});
document.addEventListener('keyup', e => {
  const a = document.activeElement;
  if (e.code === 'Space' && a && a.classList && a.classList.contains('card')) e.preventDefault();
});

// голос экранного диктора (aria-live)
function say(msg) {
  const el = $('#live');
  el.textContent = '';
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { el.textContent = msg; }, 40);
}

// свернули вкладку / ушли из приложения — пауза и сохранение
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (screen === 'game' && G && !G.over && !paused && !asking) pause(); else saveNow();
});
window.addEventListener('pagehide', () => { if (G && !G.over) { clockRun(false); saveNow(); } });

/* ═══ Старт ═══ */
buildMenu();
checkAch(Object.assign({ streak: dailyStreak() }, profileCtx()));     // накопленное прежней версией (молча)
refreshMenu();

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const modal = MODALS.find(isOpen);
  if (modal) closeOv(modal);
  else if (screen !== 'game') return false;
  else if (paused || isOpen('ov-over')) toMenu();
  else { pause(); if (!paused) toMenu(); }
  return true;
};
