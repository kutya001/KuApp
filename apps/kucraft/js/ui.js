'use strict';
/* ═════ Интерфейс ═════ */
let mode = 'menu', running = false, needDraw = false, busy = false, ctxLost = false;
let touchUI = false, touchSeen = isCoarse, lastTouch = 0, breakMode = false, flyShown = null;
let hot = [1, 3, 4, 9, 8, 12, 11, 13, 49], slot = 0, worlds = [];
const ovOpen = id => $(id).classList.contains('open');
const openOv = id => $(id).classList.add('open');
const closeOv = id => $(id).classList.remove('open');
const STACK = ['ovHelp', 'ovSet', 'ovNew', 'ovInv', 'ovPause'];

function slotHTML(k) {
  const b = hot[k];
  return '<button class="slot' + (k === slot ? ' on' : '') + '" data-k="' + k + '" aria-label="' + (b ? B[b].name : 'Пусто') + '">' +
    (b ? '<img alt="" src="' + icon(b) + '">' : '') + '<i>' + (k + 1) + '</i></button>';
}
function renderHot() { let h = ''; for (let k = 0; k < 9; k++) h += slotHTML(k); $('hotbar').innerHTML = h; $('invHot').innerHTML = h; }
let nameT = 0;
function showName(b) {
  const el = $('bname'); el.textContent = b ? B[b].name : 'Пусто'; el.classList.add('show');
  clearTimeout(nameT); nameT = setTimeout(() => el.classList.remove('show'), 1400);
}
function selectSlot(k) {
  slot = ((k % 9) + 9) % 9;
  document.querySelectorAll('.slot').forEach(el => el.classList.toggle('on', +el.dataset.k === slot));
  showName(hot[slot]);
  if (tool === 1) updSel();
  if (ovOpen('ovInv')) renderInv();
}
function updFly() { flyShown = P.fly; $('tFly').classList.toggle('on', P.fly); $('tDown').hidden = !P.fly; }
const DIRS = ['С', 'СЗ', 'З', 'ЮЗ', 'Ю', 'ЮВ', 'В', 'СВ'];
function updCoords() {
  const a = ((P.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  $('coords').textContent = 'X ' + Math.floor(P.x) + '  Y ' + Math.floor(P.y) + '  Z ' + Math.floor(P.z) + '  ' + DIRS[Math.round(a / (Math.PI / 4)) % 8] + (P.fly ? '  ✈' : '');
}
function setTouchUI(v) {
  touchSeen = v; touchUI = S.touch === 1 || (S.touch === 0 && v);
  $('touch').hidden = !touchUI; updHint();
  if (tool === 1) updSel();
}
function setTool(t) {
  tool = t; $('bTool').classList.toggle('on', t === 1); $('selPanel').hidden = t !== 1; $('scrGame').classList.toggle('area', t === 1);
  if (t === 1) { updSel(); KuArcade.toast(touchUI ? 'Область: касаниями отметьте два угла' : 'Область: левая кнопка — первый угол, правая — второй', 'top', 2200); }
  else { selA = selB = null; }
}

/* ── Пауза, окна ── */
function pauseGame() {
  running = false; holdBtn = -1; drag = null; touches.clear(); sprintLatch = false;
  for (const k in keys) keys[k] = false;
  TB.up = TB.down = false; JOY.x = JOY.y = 0; JOY.id = null; $('knob').style.transform = '';
  updHint();
}
function openPause() {
  if (mode !== 'game' || (!running && ovOpen('ovPause'))) return;
  pauseGame(); exitLock();
  $('pInfo').textContent = cur ? cur.name + ' · ' + (TYPES[cur.type] || 'мир') + ' · ' + sizeStr(cur) + (mobs.length ? ' · животных: ' + mobs.length : '') : '';
  openOv('ovPause'); needDraw = true;
  saveWorld();
}
function resume() {
  ['ovPause', 'ovInv', 'ovSet', 'ovHelp'].forEach(closeOv);
  if (mode !== 'game') return;
  running = true; last = performance.now(); acc = 0;
  if (!touchUI && !noLock) requestLock();
  updHint();
}
function openInv() {
  if (mode !== 'game') return;
  pauseGame(); exitLock();
  $('invSearch').value = ''; renderInv(); openOv('ovInv');
  if (!touchUI) setTimeout(() => { try { $('invSearch').focus({ preventScroll: true }); } catch (e) {} }, 60);
}
let invCat = -1;                                            // раздел окна блоков: −1 — все
function showInvCur() {
  const b = hot[slot];
  $('invCur').innerHTML = 'Ячейка ' + (slot + 1) + ': <b>' + (b ? B[b].name : 'пусто') + '</b>';
}
function renderInv() {
  const q = $('invSearch').value.trim().toLowerCase();
  $('invTabs').querySelectorAll('button').forEach(t => {
    const on = +t.dataset.c === invCat; t.classList.toggle('active', on); t.setAttribute('aria-selected', on);
  });
  let h = '';
  CATS.forEach((c, ci) => {
    if (invCat >= 0 && ci !== invCat) return;
    const list = B.filter(b => b && b.cat === ci && (!q || b.name.toLowerCase().includes(q)));
    if (!list.length) return;
    h += (invCat < 0 ? '<h3>' + c + '</h3>' : '') + '<div class="inv-grid">' + list.map(b => '<button class="inv-item' + (b.id === hot[slot] ? ' cur' : '') +
      '" data-b="' + b.id + '" title="' + b.name + '" aria-label="' + b.name + '"><img alt="" src="' + icon(b.id) + '"></button>').join('') + '</div>';
  });
  $('invBody').innerHTML = h || '<p class="ku-muted">Ничего не найдено</p>';
  showInvCur();
}
const swRow = (k, t) => '<label class="ku-switch-row"><span>' + t + '</span><input type="checkbox" data-sw="' + k + '"><span class="ku-switch"></span></label>';
function renderSet() {
  $('setBody').innerHTML = '<h3>Обзор</h3>' +
    '<div class="ku-set-row"><span>Дальность прорисовки</span><div class="ku-stepper"><button data-st="-1" aria-label="Меньше">−</button><b id="vDist"></b><button data-st="1" aria-label="Больше">+</button></div></div>' +
    '<div class="ku-set-row"><span>Поле зрения</span><input type="range" min="50" max="110" step="1" data-rg="fov"><span class="val" id="vFov"></span></div>' +
    '<div class="ku-set-row"><span>Чувствительность</span><input type="range" min="0.2" max="3" step="0.05" data-rg="sens"><span class="val" id="vSens"></span></div>' +
    '<h3>Чёткость</h3><div class="ku-seg" data-sg="res"><button data-v="0">Низкая</button><button data-v="1">Средняя</button><button data-v="2">Высокая</button></div>' +
    '<h3>Время суток</h3><div class="ku-seg" data-sg="time">' + TIMES.map((t, i) => '<button data-v="' + i + '">' + t.n + '</button>').join('') + '</div>' +
    '<h3>Экранные кнопки</h3><div class="ku-seg" data-sg="touch"><button data-v="0">Авто</button><button data-v="1">Всегда</button><button data-v="2">Скрыть</button></div>' +
    '<h3>Разное</h3>' + swRow('coords', 'Координаты и сторона света') + swRow('sound', 'Звуки') + swRow('invY', 'Инверсия мыши по вертикали') +
    '<p class="ku-muted" style="font-size:12px;margin:10px 0 0">Дальность — в секциях по 16 блоков. На слабом телефоне уменьшите дальность и чёткость.</p>';
  syncSet();
}
function syncSet() {
  const b = $('setBody');
  $('vDist').textContent = S.dist; $('vFov').textContent = S.fov + '°'; $('vSens').textContent = S.sens.toFixed(2);
  b.querySelectorAll('[data-rg]').forEach(i => { i.value = S[i.dataset.rg]; });
  b.querySelectorAll('[data-sg]').forEach(g => g.querySelectorAll('button').forEach(x => x.classList.toggle('active', +x.dataset.v === S[g.dataset.sg])));
  b.querySelectorAll('[data-sw]').forEach(i => { i.checked = !!S[i.dataset.sw]; });
}
function applySet() {
  saveSet(); syncSet();
  $('coords').hidden = !S.coords; if (S.coords) updCoords();
  setTouchUI(touchSeen); needDraw = true;
}
$('setBody').addEventListener('click', e => {
  const st = e.target.closest('[data-st]');
  if (st) { S.dist = clamp(S.dist + (+st.dataset.st), 2, 12); applySet(); return; }
  const sb = e.target.closest('[data-sg] button');
  if (sb) { S[sb.parentNode.dataset.sg] = +sb.dataset.v; applySet(); }
});
$('setBody').addEventListener('input', e => {
  const r = e.target.closest('[data-rg]');
  if (r) { S[r.dataset.rg] = r.dataset.rg === 'fov' ? Math.round(+r.value) : +r.value; applySet(); }
});
$('setBody').addEventListener('change', e => {
  const c = e.target.closest('[data-sw]');
  if (c) { S[c.dataset.sw] = c.checked; applySet(); }
});

/* ── Меню: список миров ── */
function btnEl(icoName, cls, label, fn) {
  const b = document.createElement('button'); b.className = cls; b.innerHTML = ico(icoName); b.title = label; b.setAttribute('aria-label', label); b.onclick = fn; return b;
}
const TYPE_ICO = [1, 50, 6];                                // значок мира по местности: трава, плита, песок
function when(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date(), hm = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return 'сегодня, ' + hm;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'вчера, ' + hm;
  return d.toLocaleDateString('ru-RU');
}
/** Сверка с облаком в меню: сначала список с устройства, потом — что пришло. */
async function syncMenu() { if (await syncWorlds() && mode === 'menu') refreshWorlds(); }
async function refreshWorlds() {
  const box = $('worldList');
  try { worlds = await dbList(); storeOK = true; } catch (e) { worlds = []; storeOK = false; }
  box.textContent = '';
  $('worldCount').textContent = worlds.length; $('worldCount').hidden = !worlds.length;
  if (!storeOK) $('menuHint').textContent = 'Хранилище браузера недоступно (приватный режим?) — построенное не сохранится.';
  if (!worlds.length) {
    const p = document.createElement('div'); p.className = 'worlds-empty';
    const im = new Image(); im.alt = ''; im.src = icon(1);
    const tx = document.createElement('span'); tx.textContent = storeOK ? 'Миров пока нет — создайте первый!' : 'Сохранённых миров нет.';
    p.append(im, tx); box.appendChild(p); return;
  }
  for (const w of worlds) {
    const el = document.createElement('div'); el.className = 'world ku-panel';
    const th = document.createElement('div'); th.className = 'th'; th.onclick = () => playWorld(w);
    const im = new Image(); im.alt = ''; im.src = icon(TYPE_ICO[w.type] || 1); th.appendChild(im);
    const inf = document.createElement('div'); inf.className = 'inf';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = w.name;
    const sub = document.createElement('div'); sub.className = 'sub';
    sub.textContent = (TYPES[w.type] || 'Мир') + ' · ' + sizeStr(w) + ' · ' + when(w.played);
    inf.append(nm, sub); inf.onclick = () => playWorld(w);
    const acts = document.createElement('div'); acts.className = 'acts';
    acts.append(btnEl('down', 'ku-btn icon ghost', 'Экспорт в файл', () => exportWorld(w)),
      btnEl('trash', 'ku-btn icon ghost del', 'Удалить', () => delWorld(w)),
      btnEl('play', 'ku-btn icon primary', 'Играть', () => playWorld(w)));
    el.append(th, inf, acts);
    box.appendChild(el);
  }
}
async function delWorld(w) {
  if (!await KuArcade.confirm('Удалить мир «' + w.name + '»? Вернуть его будет нельзя.', { title: 'УДАЛЕНИЕ', ok: 'Удалить', danger: true })) return;
  try { await dbDel(w.id); markDeleted(w.id); KuArcade.toast('Мир удалён'); } catch (e) { KuArcade.toast('Не удалось удалить мир', 'bad'); }
  await refreshWorlds();
  syncMenu();
}
function showLoad(t, p, f) { $('ldT').textContent = t; $('ldP').textContent = p; $('ldBar').style.width = Math.round(clamp(f, 0, 1) * 100) + '%'; openOv('ovLoad'); }
const hideLoad = () => closeOv('ovLoad');
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const segVal = id => +$(id).querySelector('.active').dataset.v;
async function playWorld(w) {
  if (busy) return;
  if (!gl) { KuArcade.alert('Браузер не поддерживает WebGL.'); return; }
  busy = true;
  try {
    showLoad('ОТКРЫВАЕМ МИР', 'Чтение…', 0);
    const d = await dbData(w.id);
    if (!d || !d.blocks || !d.meta) throw new Error('нет данных мира');
    await enterWorld(w, d);
  } catch (e) { hideLoad(); backToMenu(); KuArcade.alert('Не удалось открыть мир: ' + ((e && e.message) || e)); }
  busy = false;
}
async function createWorld() {
  if (busy) return;
  const size = segVal('nwSize'), h = segVal('nwH'), type = segVal('nwType');
  if (!volOK(size, h)) return;
  busy = true;
  if (isCoarse && size * size * h > 512 * 512 * 128 &&
    !await KuArcade.confirm('Мир ' + size + '×' + size + '×' + h + ' займёт около ' + memMB(size, h) + ' МБ памяти. На телефоне её может не хватить — браузер перезагрузит вкладку. Создать?',
      { title: 'БОЛЬШОЙ МИР', ok: 'Создать' })) { busy = false; return; }
  const name = $('nwName').value.trim().slice(0, 40) || 'Мир', sd = $('nwSeed').value.trim();
  const meta = { id: newId(), v: 1, name, type, size, seed: sd ? seedOf(sd) : (Math.random() * 4294967296) | 0,
    H: h, gen: normGen(nwG, type, h), created: Date.now(), played: Date.now() };
  closeOv('ovNew');
  try { await enterWorld(meta, null); }
  catch (e) { hideLoad(); backToMenu(); KuArcade.alert('Не удалось создать мир: ' + ((e && e.message) || e)); }
  busy = false;
}
async function enterWorld(meta, data) {
  const T = data ? 'ОТКРЫВАЕМ МИР' : 'СТРОИМ МИР';
  showLoad(T, data ? 'Распаковка…' : 'Рельеф…', .05);
  await nextFrame();
  freeAll(); mobs = []; tMob = null;
  const h = data ? (data.H || 128) : (meta.H || 128);
  if (!HEIGHTS.includes(h) || !volOK(meta.size, h)) throw new Error('неизвестный размер мира');
  alloc(meta.size, h); meta.H = h;
  if (data) {
    rleDec(data.blocks, blk); rleDec(data.meta, met);
    for (let i = 0, n = blk.length; i < n; i++) if (!VALID[blk[i]]) blk[i] = 0;     // неизвестные блоки — в воздух
    loadMobs(meta.mobs);
  } else {
    meta.gen = normGen(meta.gen, meta.type | 0, h);
    mobs = await genWorld(meta.type | 0, meta.seed | 0, meta.gen, (f, txt) => { showLoad(T, txt, .05 + .45 * f); return nextFrame(); });
  }
  cur = meta; mkSecs();
  undoS.length = redoS.length = 0; undoTotal = 0; setTool(0);
  dirtyWorld = !data; saveErrShown = false; target = null;
  const p = meta.player;
  if (p && [p.x, p.y, p.z, p.yaw, p.pitch].every(Number.isFinite)) {
    P.x = clamp(p.x, PW, W - PW); P.y = clamp(p.y, -5, H + 20); P.z = clamp(p.z, PW, W - PW);
    P.yaw = p.yaw % (Math.PI * 2); P.pitch = clamp(p.pitch, -1.55, 1.55); P.fly = !!p.fly;
  } else { const sp = spawnPoint(); P.x = sp[0]; P.y = sp[1]; P.z = sp[2]; P.yaw = Math.PI * .75; P.pitch = -.25; P.fly = false; }
  P.vx = P.vy = P.vz = 0; P.ox = P.x; P.oy = P.y; P.oz = P.z; P.ground = false;
  if (Array.isArray(meta.hot) && meta.hot.length === 9) hot = meta.hot.map(b => (Number.isInteger(b) && b > 0 && b < NB && B[b]) ? b : 0);
  slot = Number.isInteger(meta.slot) ? clamp(meta.slot, 0, 8) : 0;
  renderHot(); updFly();
  mode = 'game';
  $('scrMenu').classList.remove('active'); $('scrGame').classList.add('active'); document.body.classList.add('ku-nobg');
  // сначала собрать сетку рядом с игроком, остальное — по ходу игры
  if (ringR !== S.dist) mkRing(S.dist);
  const r0 = Math.min(S.dist, 4), lim = (r0 + .5) * (r0 + .5);
  let total = 0; for (const o of ring) if (o[2] <= lim) total += SY;
  const b0 = data ? .1 : .5;
  for (let left = total; left > 0;) {
    left = buildSome(P.x, P.z, 30, lim);
    showLoad(T, 'Собираем блоки…', b0 + (1 - b0) * (1 - left / total));
    await nextFrame();
  }
  hideLoad();
  running = true; last = performance.now(); acc = 0; needDraw = true; updHint();
  if (!data) saveWorld().then(() => { if (mode === 'menu') refreshWorlds(); });
  if (touchUI) KuArcade.toast(breakMode ? 'Касание — сломать, долгое — поставить' : 'Касание — поставить блок, долгое нажатие — сломать', 'top', 2600);
}
function backToMenu() {
  pauseGame(); exitLock();
  ['ovPause', 'ovInv', 'ovSet', 'ovHelp'].forEach(closeOv);
  freeAll(); cur = null; mode = 'menu'; target = null; tMob = null; mobs = []; setTool(0);
  if (blk && blk.length > 4e7) blk = met = null;            // большой мир — вернуть память браузеру
  $('scrGame').classList.remove('active'); $('scrMenu').classList.add('active'); document.body.classList.remove('ku-nobg');
  updHint();
}
async function exitWorld() {
  if (busy) return;
  busy = true;
  pauseGame(); exitLock();
  showLoad('СОХРАНЯЕМ', 'Запись мира…', 1);
  await saveWorld();
  hideLoad(); backToMenu();
  await refreshWorlds();
  busy = false;
  syncMenu();
}
function shot() {
  if (mode !== 'game' || !gl || ctxLost) return;
  render(P.x, P.y + EYE, P.z);                                     // кадр и чтение — в одной задаче
  cv.toBlob(b => {
    if (!b) { KuArcade.toast('Снимок не удался', 'bad top'); return; }
    download(b, 'kucraft-' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.png');
    KuArcade.toast('Снимок сохранён', 'good top', 1500);
  }, 'image/png');
}
