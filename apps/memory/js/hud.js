'use strict';
/* ═══ Шапка и показатели ═══ */
function updateHeader() {
  if (!G) return;
  const g = G, s = $('#g-sub');
  $('#g-title').textContent = MODE_NAME[g.mode].toUpperCase();
  s.className = 's';
  if (g.mode === 'duo') {
    if (g.over) s.textContent = sizeName(g.pairs) + ' · ПАРТИЯ ОКОНЧЕНА';
    else { s.textContent = 'ХОД: ' + PLAYER[g.player].toUpperCase(); s.classList.add(g.player ? 'p2' : 'p1'); }
  } else if (g.mode === 'timed') s.textContent = sizeName(g.pairs) + ' · ' + E.TIME_LIMIT[g.pairs] + ' С · ' + setName(g.set).toUpperCase();
  else if (g.mode === 'limited') s.textContent = sizeName(g.pairs) + ' · ' + movesW(E.MOVE_LIMIT[g.pairs]).toUpperCase();
  else if (g.mode === 'daily') s.textContent = (g.practice ? 'ТРЕНИРОВКА' : fmtDay(g.daily)) + ' · ' + sizeName(g.pairs) + ' · ' + setName(g.set).toUpperCase();
  else s.textContent = sizeName(g.pairs) + ' · ' + setName(g.set).toUpperCase();
  $('#game-hint').textContent = HINTS[g.mode];
  const bd = $('#board');
  bd.classList.toggle('turn1', g.mode === 'duo' && !g.over && g.player === 0);
  bd.classList.toggle('c2', g.mode === 'duo' && !g.over && g.player === 1);
}
const shown = {};
function stat(n, label, value, cls, bar) {
  const el = $('#st' + n), b = el.querySelector('b'), sp = el.querySelector('span'), v = String(value);
  if (sp.textContent !== label) sp.textContent = label;
  const c = 'ku-stat ' + (cls || '') + (bar != null ? ' bar' : '');
  if (el.className !== c) el.className = c;
  if (shown[n] !== undefined && shown[n] !== v && /^(\d+|\d+\/\d+)$/.test(v)) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  if (b.textContent !== v) b.textContent = v;
  shown[n] = v;
  if (bar != null) el.querySelector('.mbar').style.setProperty('--v', clamp(bar, 0, 1).toFixed(3));
}
function updateHud() {
  const g = G;
  if (!g) return;
  const rec = best[g.pairs];
  if (g.mode === 'duo') {
    stat(1, PLAYER[0], g.pairsBy[0], 'gold' + (g.player === 0 && !g.over ? ' on' : ''));
    stat(2, 'Ходы', g.moves, '');
    stat(4, PLAYER[1], g.pairsBy[1], 'c2' + (g.player === 1 && !g.over ? ' on' : ''));
  } else {
    if (g.mode === 'limited') { const left = E.movesLeft(g); stat(1, 'Осталось', left, left <= 3 && !g.over ? 'low' : '', left / g.moveLimit); }
    else stat(1, 'Ходы', g.moves, '');
    stat(2, 'Пары', g.found + '/' + g.pairs, 'c2');
    if (g.mode === 'daily') stat(4, 'Серия дней', dailyStreak() ? dailyStreak() + '🔥' : '—', 'gold');
    else if (g.mode === 'timed') stat(4, 'Рекорд', rec && rec.time ? fmtT(rec.time) : '—', 'gold');
    else stat(4, 'Рекорд', rec && rec.tries ? rec.tries : '—', 'gold');
  }
  updateTime();
}
function updateTime() {
  const g = G;
  if (!g) return;
  const t = g.over ? g.elapsed : clockNow();
  if (g.mode === 'timed') {
    const left = g.timeLimit - t;
    stat(3, 'Осталось', fmtLeft(left), left <= 10000 && !g.over ? 'low' : '', left / g.timeLimit);
  } else stat(3, 'Время', fmtT(t), '');
}

// тик часов: 10 раз в секунду (отсчёт «На время» не зависит от частоты кадров)
setInterval(() => {
  if (!G || !clock.on) return;
  G.elapsed = clockNow();
  updateTime();
  if (G.mode === 'timed' && !G.over) {
    const left = G.timeLimit - G.elapsed, sec = Math.ceil(left / 1000);
    if (left <= 0) { timeOut(); return; }
    if (sec <= 5 && sec !== lastTickSec) { lastTickSec = sec; sfx.tick(); }
  }
}, 100);

/* ═══ Пауза ═══ */
// заморозка: время стоит, несовпавшая пара закрыта, карты скрыты (пауза и вопрос «Заново?»)
function freeze(on) {
  if (on) {
    held = true; frozenClock = clock.on; clockRun(false);
    hideShownNow();
    $('#grid').classList.add('veil');
  } else {
    held = false;
    $('#grid').classList.remove('veil');
    guardTaps();
    if (frozenClock && G && !G.over && !paused) clockRun(true);
  }
}
function pause() {
  if (!G || screen !== 'game' || G.over || paused || asking) return;
  freeze(true); held = false; paused = true;
  $('#pause-info').textContent = describe(G);
  openOv('ov-pause');
  saveNow();
}
function resume() {
  if (!paused) return;
  paused = false; returnTo = null;
  OVERLAYS.forEach(id => $('#' + id).classList.remove('open'));
  freeze(false);
}
function toMenu() {
  if (G && !G.over) { clockRun(false); saveNow(); }
  clearTimers();
  paused = false; held = false; G = null; cardEls = [];
  clock.on = false;
  $('#grid').classList.remove('veil');
  $('#grid').textContent = '';
  showScreen('menu');
}

/* ═══ Сохранение партии ═══ */
function saveNow() {
  if (!G || G.over) return;
  if (G.flips === 0) { clearSave(); return; }
  G.elapsed = clockNow();
  store.set(KEYS.save, E.serialize(G));
}
function clearSave() { store.del(KEYS.save); }
function loadSave() {
  const o = store.get(KEYS.save, null);
  if (o === null) return null;
  const g = E.restore(o);
  if (!g) store.del(KEYS.save);
  return g;
}
