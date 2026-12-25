'use strict';
/* ═════ Главный цикл: логика с фиксированным шагом, отрисовка с интерполяцией ═════ */
let last = performance.now(), acc = 0, frameN = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (mode !== 'game' || !gl || ctxLost || !secs.length) { last = t; return; }
  let d = (t - last) / 1000; last = t;
  if (!(d > 0)) d = 0; if (d > .25) d = .25;
  if (running) {
    acc += d;
    let n = 0;
    while (acc >= DT && n < 8) { step(DT); acc -= DT; n++; }
    if (n === 8) acc = 0;
    if (holdBtn >= 0 && locked && t >= nextRep) { mouseAct(holdBtn); nextRep = t + 220; }
    for (const tt of touches.values()) if (!tt.moved && t - tt.t > 420) {
      if (!tt.long) { tt.long = true; tt.next = t; }
      if (t >= tt.next) { tapAct(true); tt.next = t + 300; }
    }
  }
  if (!running && !needDraw) return;
  needDraw = false;
  const a = running ? acc / DT : 1; rA = a;
  const ex = P.ox + (P.x - P.ox) * a, ey = P.oy + (P.y - P.oy) * a + EYE, ez = P.oz + (P.z - P.oz) * a;
  updateTarget(ex, ey, ez);
  buildSome(ex, ez, running ? 5 : 12, Infinity);
  render(ex, ey, ez);
  frameN++;
  if (frameN % 120 === 0) unloadFar(ex, ez);
  if (P.fly !== flyShown) updFly();
  if (S.coords && frameN % 6 === 0) updCoords();
  if (running && storeOK && !saving) {                              // автосохранение
    const now = performance.now();
    const big = blk.length > 3e7;                                     // большой мир: сжатие при записи заметно — пишем реже
    const idle = now - lastChange, since = now - lastSave;
    // в паузе между действиями — почти сразу; при непрерывной стройке — не реже раза в 8 с (большой мир — 20 с)
    if (dirtyWorld ? (idle > (big ? 4000 : 1000) && since > (big ? 12000 : 3000)) || since > (big ? 20000 : 8000) : since > 30000) saveWorld();
  }
}

/* ═════ Запуск ═════ */
actx.putImageData(aimg, 0, 0);
document.querySelectorAll('img[data-ico]').forEach(im => { im.src = icon(+im.dataset.ico); });   // витрина, местности, загрузка
$('invTabs').innerHTML = ['Все'].concat(CATS).map((c, k) => '<button role="tab" data-c="' + (k - 1) + '">' + c + '</button>').join('');
if (!initGL()) {
  $('menuHint').textContent = 'Браузер не поддерживает WebGL — КуКрафт не запустится.';
  $('btnNew').disabled = true;
}
setTouchUI(isCoarse);
$('coords').hidden = !S.coords;
renderHot();
refreshWorlds().then(syncMenu);
requestAnimationFrame(loop);

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
let loadBackAt = 0;
window.kuBack = () => {
  if (ovOpen('ovLoad')) {                                   // мир открывается или записывается — дождаться, но не запирать, если зависло
    loadBackAt = loadBackAt || performance.now(); return performance.now() - loadBackAt < 3000;
  }
  loadBackAt = 0;
  const top = STACK.find(ovOpen);
  // после «Назад» браузер не даст захватить мышь без щелчка: пусть появится подсказка, а не «захват недоступен»
  if (top === 'ovInv') { lastUnlock = performance.now(); resume(); }
  else if (top === 'ovPause') exitWorld();                  // с записью мира
  else if (top) closeOv(top);
  else if (mode !== 'game') return false;
  else if (tool === 1) setTool(0);
  else openPause();
  return true;
};
