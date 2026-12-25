'use strict';
/* ═══ Кнопки ═══ */
$('btn-play').onclick = () => startLevel(curIndex(), true);
$('btn-levels').onclick = () => { buildLevels(); open('ov-levels'); };
$('btn-skins').onclick = () => { buildSkins(); open('ov-skins'); };
$('btn-rules').onclick = () => open('ov-rules');
$('btn-settings').onclick = () => { syncSettings(); open('ov-settings'); };
$('btn-pause').onclick = pause;
$('btn-restart').onclick = restart;
$('btn-undo').onclick = undo;
$('btn-hint').onclick = hint;
$('p-resume').onclick = () => close('ov-pause');
$('p-restart').onclick = () => { close('ov-pause'); restart(); };
$('p-levels').onclick = () => { buildLevels(); open('ov-levels'); };
$('p-rules').onclick = () => open('ov-rules');
$('p-settings').onclick = () => { syncSettings(); open('ov-settings'); };
$('p-menu').onclick = toMenu;
$('w-next').onclick = () => startLevel(Math.min(li + 1, LEVELS.length - 1), false);
$('w-replay').onclick = () => startLevel(li, false);
$('w-menu').onclick = toMenu;
$('d-undo').onclick = undo;
$('d-restart').onclick = restart;
$('d-menu').onclick = toMenu;
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('.ku-overlay').classList.remove('open')));
['ov-levels', 'ov-skins', 'ov-rules', 'ov-settings'].forEach(id => $(id).addEventListener('pointerdown', e => { if (e.target.id === id) close(id); }));

// стрелки на экране: нажатие — ход, удержание — повтор
let holdT = 0;
// отпустили — ход, поставленный удержанием в очередь, уже не нужен
const stopHold = () => { clearTimeout(holdT); holdT = 0; if (buffered && buffered.hold) buffered = null; };
document.querySelectorAll('#pad [data-d]').forEach(btn => {
  btn.addEventListener('pointerdown', e => {
    e.preventDefault(); const d = btn.dataset.d;
    btn.classList.add('pressed'); stopHold(); tryMove(d);
    const rep = () => { tryMove(d, true); holdT = setTimeout(rep, HOLD_STEP - 25); };
    holdT = setTimeout(rep, 320);
    try { btn.setPointerCapture(e.pointerId); } catch (_) {}
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => btn.addEventListener(ev, () => { btn.classList.remove('pressed'); stopHold(); }));
});

// поле: свайп (можно вести палец дальше — змея ползёт следом) или тап в сторону от головы
let sw = null;
cv.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  sw = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
cv.addEventListener('pointermove', e => {
  if (!sw || e.pointerId !== sw.id) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y, th = Math.max(22, CS * 0.75);
  if (Math.abs(dx) < th && Math.abs(dy) < th) return;
  tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
  sw.x = e.clientX; sw.y = e.clientY; sw.moved = true;
});
cv.addEventListener('pointerup', e => {
  if (!sw || e.pointerId !== sw.id) return;
  const was = sw; sw = null;
  if (was.moved || !state) return;
  const r = cv.getBoundingClientRect(), h = state.s[0];
  const dx = (e.clientX - r.left) / CS - 0.5 - h.x, dy = (e.clientY - r.top) / CS - 0.5 - h.y;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
  tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
});
cv.addEventListener('pointercancel', () => { sw = null; });

// клавиатура (по коду клавиши — работает в любой раскладке)
const KEYMAP = { ArrowUp: 'U', KeyW: 'U', ArrowDown: 'D', KeyS: 'D', ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R' };
document.addEventListener('keydown', e => {
  if (e.altKey || e.metaKey) return;
  const c = e.code, tops = document.querySelectorAll('.ku-overlay.open'), top = tops[tops.length - 1];
  if (top) {
    if (top.id === 'ov-dead') {
      if (c === 'KeyZ' || c === 'KeyU' || c === 'Backspace') { e.preventDefault(); undo(); }
      else if (c === 'KeyR') { e.preventDefault(); restart(); }
    } else if (top.id === 'ov-win') {
      if (c === 'KeyN' || ((c === 'Enter' || c === 'Space') && !top.contains(document.activeElement))) { e.preventDefault(); ($('w-next').hidden ? $('w-menu') : $('w-next')).click(); }
    } else if (top.id === 'ov-pause') {
      if (c === 'Escape' || c === 'KeyP') { e.preventDefault(); close('ov-pause'); }
    } else if (c === 'Escape') { e.preventDefault(); close(top.id); }
    return;
  }
  if (screen !== 'game') return;
  if (KEYMAP[c] && !e.ctrlKey) { e.preventDefault(); tryMove(KEYMAP[c], e.repeat); }
  else if (c === 'KeyZ' || c === 'KeyU' || c === 'Backspace') { e.preventDefault(); undo(); }
  else if (c === 'KeyR' && !e.ctrlKey) { e.preventDefault(); restart(); }
  else if (c === 'KeyH') { e.preventDefault(); hint(); }
  else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); pause(); }
});
document.addEventListener('keyup', e => { if (KEYMAP[e.code]) stopHold(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopHold(); sw = null; } });

/* Проверка всех уровней решателем: snakepuzzle/index.html?check */
function runCheck() {
  let i = 0; const res = [];
  const next = () => {
    if (i >= LEVELS.length) {
      const bad = res.filter(r => r.includes('НЕТ')).length;
      console.log('[snakepuzzle] проверка уровней:\n' + res.join('\n'));
      KuArcade.toast(bad ? 'Без решения: ' + bad + ' (см. консоль)' : 'Все ' + LEVELS.length + ' уровней решаемы', bad ? 'bad' : 'good', 5000);
      return;
    }
    const L = parseLevel(i);
    solve(L, cloneSt(L.start), (m, why) => {
      res.push((i + 1) + '. ' + LEVELS[i].n + ': ' + (m ? m.length + ' ходов — ' + m.join('') : 'НЕТ решения (' + why + ')'));
      i++; next();
    });
  };
  next();
}

/* ═══ Запуск ═══ */
applySettings(); refreshMenu();
if (window.ResizeObserver) new ResizeObserver(() => { if (screen === 'game') layout(); }).observe($('stage'));
// сменили графику: спрайты разделены ключом, поле и картинка меню рисуются заново
window.addEventListener('ku-art', () => { pickWorld(); bgCanvas = null; fade = null; sizeHero(); layout(); });
window.addEventListener('resize', () => { sizeHero(); if (screen === 'game') layout(); });
requestAnimationFrame(loop);
if (/[?&]check\b/.test(location.search)) runCheck();

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const tops = document.querySelectorAll('.ku-overlay.open'), top = tops[tops.length - 1];
  if (top && top.querySelector('.ku-modal')) close(top.id);
  else if (screen !== 'game') return false;
  else if (top) toMenu();                                   // пауза или итог
  else if (phase !== 'winning' && phase !== 'won') { stopHold(); pause(); }      // победа: итог вот-вот появится и запишется
  return true;
};
