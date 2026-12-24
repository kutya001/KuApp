'use strict';
/* ═══ Ввод ═══
 * Источники нажатий (клавиша, каждый палец) копятся: прыжок/присед «держится», пока держит хоть один.
 * Каждое новое нажатие прыжка — отдельный импульс (второй палец, автоповтор клавиши — тоже прыжок).
 * События уходят в Driver с отметкой времени и применяются к своему тику. */
const jumpSrc = new Set(), duckSrc = new Set(), ptrs = new Map();
let touchCache = null;
function touchUI() {
  if (touchCache === null) { try { touchCache = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch (e) { touchCache = false; } }
  return touchCache;
}
function srcDown(kind, src) {
  const set = kind === 'j' ? jumpSrc : duckSrc;
  set.add(src);
  drv.push(now(), kind === 'j' ? 'jd' : 'dd');
  if (kind === 'd' && typeof src === 'number') $('#zones .zd').classList.add('press');
}
function srcUp(kind, src) {
  const set = kind === 'j' ? jumpSrc : duckSrc;
  if (!set.delete(src)) return;
  if (!set.size) drv.push(now(), kind === 'j' ? 'ju' : 'du');
  if (kind === 'd' && ![...duckSrc].some(s => typeof s === 'number')) $('#zones .zd').classList.remove('press');
}
function releaseAll() {
  if (jumpSrc.size) drv.push(now(), 'ju');
  if (duckSrc.size) drv.push(now(), 'du');
  jumpSrc.clear(); duckSrc.clear(); ptrs.clear();
  $('#zones .zd').classList.remove('press');
}
function resetInput() { jumpSrc.clear(); duckSrc.clear(); ptrs.clear(); drv.held.jump = drv.held.duck = false; drv.q.length = 0; $('#zones .zd').classList.remove('press'); }
const blurActive = () => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); };
const anyModal = () => !!document.querySelector('.ku-overlay.open:not(#ov-pause):not(#ov-over)') || !!document.querySelector('.ku-dialog');

function pressJump(src) {
  AudioSys.init();
  if (phase === 'ready') { blurActive(); beginRun(now()); }
  if (phase !== 'run') return;
  srcDown('j', src);
}
function pressDuck(src) {
  AudioSys.init();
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
gameEl.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  if (!['ready', 'run'].includes(phase)) return;
  const role = settings.zones && e.clientY > window.innerHeight / 2 ? 'duck' : 'jump';
  try { gameEl.setPointerCapture(e.pointerId); } catch (err) {}
  ptrs.set(e.pointerId, { role, y0: e.clientY });
  if (role === 'jump') pressJump(e.pointerId); else pressDuck(e.pointerId);
});
gameEl.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId);
  if (!p || phase !== 'run') return;
  if (p.role === 'jump' && e.clientY - p.y0 > 26) {          // свайп вниз: прыжок → присед / быстрое падение
    p.role = 'duck'; srcUp('j', e.pointerId); srcDown('d', e.pointerId);
  }
});
const ptrEnd = e => { const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId); srcUp(p.role === 'jump' ? 'j' : 'd', e.pointerId); };
gameEl.addEventListener('pointerup', ptrEnd);
gameEl.addEventListener('pointercancel', ptrEnd);
gameEl.addEventListener('contextmenu', e => e.preventDefault());

// пауза при уходе со вкладки, сворачивании и потере фокуса
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); saveProgress(); } });
window.addEventListener('blur', () => pauseGame());
window.addEventListener('pagehide', () => { pauseGame(); saveProgress(); });
