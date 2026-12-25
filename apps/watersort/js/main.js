'use strict';
/* ═══ Ввод ═══ */
const tubesEl = $('tubes');
// Долгое нажатие — авто-перелив
let lp = null;
const cancelLP = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
tubesEl.addEventListener('pointerdown', e => {
  suppressClickUntil = 0;                             // новое касание — клики снова принимаются
  AudioSys.init();
  const o = e.target.closest('.tube-outer');
  if (!o || !settings.autopour) return;
  const i = +o.dataset.i;
  cancelLP();
  lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
    lp = null;
    if (!canAct()) return;
    // отпускание пальца не должно сработать как тап (сколько бы ни держали) — до следующего касания
    suppressClickUntil = Infinity;
    lastTap = { i: -1, t: 0 };
    if (G.sel !== null && G.sel !== i) setSel(null);
    autoPour(i);
  }, 480) };
});
tubesEl.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 12) cancelLP(); });
tubesEl.addEventListener('pointerup', cancelLP);
tubesEl.addEventListener('pointercancel', cancelLP);
tubesEl.addEventListener('contextmenu', e => e.preventDefault());
tubesEl.addEventListener('click', e => {
  if (performance.now() < suppressClickUntil) return;
  const o = e.target.closest('.tube-outer');
  if (o) tapTube(+o.dataset.i);
});

$('btn-campaign').onclick = () => {
  AudioSys.init();
  if (saves.level && isUnlocked(saves.level.id)) return startLevel(saves.level.id);
  const n = nextLevel();
  if (!n) openLevels(); else startLevel(n);
};
$('btn-levels').onclick = () => openLevels();
$('btn-daily').onclick = () => { AudioSys.init(); startDaily(); };
$('btn-free').onclick = () => { fr = WSE.parseSpec(settings.free); buildFree(); openOv('ov-free'); };
$('btn-rules').onclick = () => { returnTo = null; openOv('ov-rules'); };
$('btn-stats').onclick = () => { buildStats(); openOv('ov-stats'); };
$('btn-ach').onclick = () => { buildAch(); openOv('ov-ach'); };
$('btn-settings').onclick = () => { returnTo = null; buildSettings(); openOv('ov-settings'); };

$('btn-undo').onclick = () => undo(1);
$('btn-hint').onclick = () => doHint();
$('btn-tube').onclick = () => addExtraTube();
$('btn-restart').onclick = () => askRestart();
$('btn-pause').onclick = () => pauseGame();
$('p-resume').onclick = () => resumeGame();
$('p-restart').onclick = () => restart();
$('p-new').onclick = () => { delete saves.free; writeSaves(); startFree(G.freeSpec || settings.free); };
$('p-rules').onclick = () => { $('ov-pause').classList.remove('open'); returnTo = 'ov-pause'; openOv('ov-rules'); };
$('p-settings').onclick = () => { $('ov-pause').classList.remove('open'); returnTo = 'ov-pause'; buildSettings(); openOv('ov-settings'); };
$('p-menu').onclick = () => toMenu();
$('w-next').onclick = () => {
  closeOv('ov-win');
  if (G.mode === 'level') { if (G.id < NLV) startLevel(G.id + 1, true); }
  else if (G.mode === 'daily') { fr = WSE.parseSpec(settings.free); buildFree(); toMenu(); openOv('ov-free'); }
  else startFree(G.freeSpec || settings.free);
};
$('w-replay').onclick = () => { closeOv('ov-win'); restart(); };
$('w-menu').onclick = () => toMenu();

// Клавиатура (e.code — работает и в русской раскладке)
document.addEventListener('keydown', e => {
  const c = e.code;
  if ((e.ctrlKey || e.metaKey) && c === 'KeyZ' && screen === 'game') { e.preventDefault(); undo(1); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (c === 'Escape') {
    const open = OVERLAYS.filter(isOpen);
    if (open.length) {
      const top = open[open.length - 1];
      if (top === 'ov-pause') resumeGame();
      else if (top !== 'ov-win') closeOv(top);
      return;
    }
    if (screen === 'game') { if (G.sel !== null) { setSel(null); render(); } else pauseGame(); }
    return;
  }
  if (screen !== 'game') return;
  if (c === 'Tab' && G.cursor >= 0) { G.cursor = -1; render(); return; }     // к кнопкам — курсор пробирок прячем
  if (c === 'KeyP') { if (isOpen('ov-pause')) resumeGame(); else pauseGame(); return; }
  if (!canAct()) return;
  const n = G.P ? G.P.tubes.length : 0;
  const ae = document.activeElement, onBtn = ae && ae.tagName === 'BUTTON';
  const digit = /^(Digit|Numpad)(\d)$/.exec(c);
  if (onBtn && (digit || c.startsWith('Arrow'))) ae.blur();
  if (onBtn && (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') && G.cursor < 0) return;
  if (digit) { const d = +digit[2], i = d === 0 ? 9 : d - 1; if (i < n) { G.cursor = i; tapTube(i, true); } e.preventDefault(); return; }
  if (c === 'ArrowLeft' || c === 'ArrowRight' || c === 'ArrowUp' || c === 'ArrowDown') {
    e.preventDefault();
    if (G.cursor < 0) G.cursor = G.sel !== null ? G.sel : 0;
    else if (c === 'ArrowLeft') G.cursor = (G.cursor + n - 1) % n;
    else if (c === 'ArrowRight') G.cursor = (G.cursor + 1) % n;
    else if (c === 'ArrowUp') G.cursor = G.cursor - G.per >= 0 ? G.cursor - G.per : G.cursor;
    else G.cursor = G.cursor + G.per < n ? G.cursor + G.per : G.cursor;
    render();
    return;
  }
  if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') { e.preventDefault(); if (G.cursor < 0) { G.cursor = 0; render(); } else tapTube(G.cursor, true); return; }
  if (c === 'KeyU' || c === 'Backspace') { e.preventDefault(); undo(1); }
  else if (c === 'KeyH') doHint();
  else if (c === 'KeyT') addExtraTube();
  else if (c === 'KeyR') askRestart();
  else if (c === 'KeyN' && G.mode === 'free') { delete saves.free; writeSaves(); startFree(G.freeSpec || settings.free); }
});

/* ═══ Запуск ═══ */
buildHero();
checkProgressAch(true);
showScreen('menu');
if (progress.migrated) {
  KuArcade.toast(`Прогресс прежней версии перенесён: ${progress.migrated} ${plural(progress.migrated, 'уровень', 'уровня', 'уровней')}`, 'good', 3200);
  delete progress.migrated; saveProgress();
}

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const top = OVERLAYS.filter(isOpen).pop();
  if (top && top !== 'ov-pause' && top !== 'ov-win') closeOv(top);
  else if (screen !== 'game') return false;
  else if (top) toMenu();                                   // пауза или итог
  else { pauseGame(); if (!anyOverlay()) toMenu(); }
  return true;
};
