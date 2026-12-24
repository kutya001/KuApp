'use strict';
/* ═══ Ввод ═══
 * Источники нажатий (клавиша, каждый палец) копятся: прыжок/присед «держится», пока держит хоть один.
 * Каждое новое нажатие прыжка — отдельный импульс (второй палец, автоповтор клавиши — тоже прыжок).
 * События уходят в Driver с отметкой времени и применяются к своему тику. */
const jumpSrc = new Set(), duckSrc = new Set(), ptrs = new Map();
let touchCache = null;
function touchUI() {
  if (touchCache === null) { try { touchCache = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(hover:hover)').matches); } catch (e) { touchCache = false; } }
  return touchCache;
}
function srcDown(kind, src) {
  const set = kind === 'j' ? jumpSrc : duckSrc;
  set.add(src);
  // последнее нажатие главнее: прыжок при удерживаемом приседе — встаём и прыгаем (раньше нажатие терялось)
  if (kind === 'j' && (duckSrc.size || drv.held.duck)) drv.push(now(), 'du');
  drv.push(now(), kind === 'j' ? 'jd' : 'dd');
  if (kind === 'd' && typeof src === 'number') $('#zones .zd').classList.add('press');
  if (kind === 'j' && typeof src === 'number') $('#zones .zu').classList.add('press');
}
function srcUp(kind, src) {
  const set = kind === 'j' ? jumpSrc : duckSrc;
  if (!set.delete(src)) return;
  if (!set.size) drv.push(now(), kind === 'j' ? 'ju' : 'du');
  if (kind === 'd' && ![...duckSrc].some(s => typeof s === 'number')) $('#zones .zd').classList.remove('press');
  if (kind === 'j') $('#zones .zu').classList.remove('press');
}
const unpress = () => $$('#zones .press').forEach(z => z.classList.remove('press'));
function releaseAll() {
  if (jumpSrc.size) drv.push(now(), 'ju');
  if (duckSrc.size) drv.push(now(), 'du');
  jumpSrc.clear(); duckSrc.clear(); ptrs.clear();
  unpress();
}
function resetInput() { jumpSrc.clear(); duckSrc.clear(); ptrs.clear(); drv.held.jump = drv.held.duck = false; drv.q.length = 0; unpress(); }
const blurActive = () => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); };
const anyModal = () => !!document.querySelector('.ku-overlay.open:not(#ov-pause):not(#ov-over)') || !!document.querySelector('.ku-dialog');

/* Отсчёт после паузы: нажатия не теряются. Присед, который держат, сработает на старте; прыжок — если нажат
 * в последние 0,2 с перед ним. */
let cdJump = 0;
function countdownPress(kind, src) { (kind === 'j' ? jumpSrc : duckSrc).add(src); if (kind === 'j') cdJump = now(); }
function countdownDone() {
  if (duckSrc.size) drv.push(now(), 'dd');
  if (now() - cdJump < 200) { drv.push(now(), 'jd'); if (!jumpSrc.size) drv.push(now(), 'ju'); }
  cdJump = 0;
}
function pressJump(src) {
  AudioSys.init();
  if (phase === 'countdown') { countdownPress('j', src); return; }
  if (phase === 'ready') { blurActive(); beginRun(now()); }
  if (phase !== 'run') return;
  srcDown('j', src);
}
function pressDuck(src) {
  AudioSys.init();
  if (phase === 'countdown') { countdownPress('d', src); return; }
  if (phase === 'ready') { blurActive(); beginRun(now()); }
  if (phase !== 'run') return;
  srcDown('d', src);
}

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const c = e.code;
  const isJump = c === 'Space' || c === 'ArrowUp' || c === 'KeyW', isDuck = c === 'ArrowDown' || c === 'KeyS';
  if (anyModal()) return;                          // окна сами обрабатывают Esc
  if (screen !== 'game') {
    if (c === 'Enter' && document.activeElement === $('#menu-dino-wrap')) openSkins();
    return;
  }
  if (isJump || isDuck) e.preventDefault();       // пробел не «нажимает» кнопку в фокусе и не листает
  if (phase === 'over' || phase === 'dead') {
    if ((isJump || c === 'Enter') && !e.repeat && restartReady()) { e.preventDefault(); againFromOver(); }
    return;
  }
  if (phase === 'pause') {
    if ((c === 'Escape' || c === 'KeyP' || (isJump && !e.repeat))) { e.preventDefault(); resumeGame(); }
    return;
  }
  if (c === 'Escape' || c === 'KeyP') { e.preventDefault(); pauseGame(); return; }
  if (isJump) { if (!e.repeat || phase === 'run') pressJump('key'); }   // автоповтор — прыжки подряд, как в оригинале
  else if (isDuck && !e.repeat) pressDuck('key');
});
document.addEventListener('keyup', e => {
  const c = e.code;
  if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') srcUp('j', 'key');
  else if (c === 'ArrowDown' || c === 'KeyS') srcUp('d', 'key');
});

const gameEl = $('#screen-game');
/* Где палец — там и роль: внутри кнопки «Присед» (с запасом 8 px) — присед, весь остальной экран — прыжок.
 * У мыши левая кнопка — прыжок, правая (держать) — присед. */
function roleAt(e) {
  if (e.pointerType === 'mouse') return e.button === 2 ? 'duck' : 'jump';
  if (phase === 'ready' || !document.body.classList.contains('pads')) return 'jump';
  const r = $('#zones .zd').getBoundingClientRect();
  return r.width && e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 8 ? 'duck' : 'jump';
}
gameEl.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
  e.preventDefault();
  if (!['ready', 'run', 'countdown'].includes(phase)) return;
  const role = roleAt(e);
  try { gameEl.setPointerCapture(e.pointerId); } catch (err) {}
  // y0 — самая высокая точка пальца (для свайпа вниз), y1 — самая низкая (для свайпа вверх из приседа)
  ptrs.set(e.pointerId, { role, zone: role === 'duck', y0: e.clientY, y1: e.clientY, x0: e.clientX, t: now() });
  if (role === 'jump') pressJump(e.pointerId); else pressDuck(e.pointerId);
});
gameEl.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId);
  if (!p || phase !== 'run' || e.pointerType === 'mouse') return;
  const y = e.clientY;
  if (p.role === 'jump') {                                   // свайп вниз: прыжок → присед / быстрое падение
    p.y0 = Math.min(p.y0, y);
    const dy = y - p.y0, quick = now() - p.t < 160;          // быстрый жест узнаём раньше, дрожание пальца — нет
    if (dy > (quick ? 14 : 24) && dy > Math.abs(e.clientX - p.x0)) { p.role = 'duck'; p.y1 = y; srcUp('j', e.pointerId); srcDown('d', e.pointerId); }
  } else if (!p.zone) {                                      // не отрывая пальца вверх — снова прыжок
    p.y1 = Math.max(p.y1, y);
    if (p.y1 - y > 28) { p.role = 'jump'; p.y0 = y; p.x0 = e.clientX; p.t = now(); srcUp('d', e.pointerId); srcDown('j', e.pointerId); }
  }
});
const ptrEnd = e => { const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId); srcUp(p.role === 'jump' ? 'j' : 'd', e.pointerId); };
gameEl.addEventListener('pointerup', ptrEnd);
gameEl.addEventListener('pointercancel', ptrEnd);
gameEl.addEventListener('contextmenu', e => e.preventDefault());
// iOS: двойное касание не масштабирует страницу, долгое — не выделяет текст
gameEl.addEventListener('touchstart', e => { if (!e.target.closest('button') && e.cancelable) e.preventDefault(); }, { passive: false });
// итоги: новый забег — касание в любом месте (вокруг окна — сразу, на самом окне — мимо кнопок)
$('#ov-over').addEventListener('pointerdown', e => {
  if (e.target !== $('#ov-over') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault(); againFromOver();
});
$('#ov-over .ku-card').addEventListener('click', e => { if (!e.target.closest('button')) againFromOver(); });

// пауза при уходе со вкладки, сворачивании и потере фокуса
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); saveProgress(); } });
window.addEventListener('blur', () => pauseGame());
window.addEventListener('pagehide', () => { pauseGame(); saveProgress(); });
