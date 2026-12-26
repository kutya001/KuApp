'use strict';
/* ═══ Партия ═══ */
let G = null;                  // состояние движка текущей партии
let paused = false;            // пауза (оверлей)
let held = false;              // открыт вопрос «Заново?» — время стоит, карты скрыты
let frozenClock = false;       // шли ли часы до паузы / вопроса
let cardEls = [];              // кнопки карт по логическому индексу
let transposed = null;         // поле повёрнуто (узкий экран)
let focusIdx = 0;              // карта с tabindex=0
let revealAll = false;         // конец партии: показать все карты
let duoStarter = 0;            // кто начинает следующую партию вдвоём
let hideTimer = 0, endTimer = 0, overTimer = 0, sayTimer = 0;
let lastInfo = null;           // итоги последней партии для окна конца
let lastTickSec = -1;
// второй тап двойного нажатия «Играть» / «Продолжить» / «Отмена» не должен открыть карту под пальцем
let tapGuard = 0;
const guardTaps = () => { tapGuard = performance.now() + 250; };

// часы партии: накопленное время + текущий отрезок (performance.now, не зависит от частоты кадров)
const clock = { acc: 0, t0: 0, on: false };
const clockNow = () => clock.acc + (clock.on ? performance.now() - clock.t0 : 0);
function clockRun(on) {
  if (on && !clock.on) { clock.t0 = performance.now(); clock.on = true; }
  else if (!on && clock.on) { clock.acc += performance.now() - clock.t0; clock.on = false; }
  if (G) G.elapsed = clockNow();
}
function clearTimers() {
  clearTimeout(hideTimer); clearTimeout(endTimer); clearTimeout(overTimer);
  hideTimer = endTimer = overTimer = 0;
}

const cardOf = (g, i) => E.SETS[g.set].cards[g.deck[i]];
const setName = id => E.SETS[id].name;
function describe(g) {
  const sc = g.mode === 'duo' ? ' · ' + g.pairsBy[0] + ' : ' + g.pairsBy[1] : ' · ' + g.found + '/' + g.pairs + ' пар';
  return MODE_NAME[g.mode] + (g.practice ? ' (тренировка)' : '') + ' · ' + sizeName(g.pairs) + sc + ' · ' + fmtT(g.elapsed);
}
// есть что терять: сделан ход (или в испытании дня открыта хоть одна карта)
const hasProgress = g => !!g && !g.over && (g.moves > 0 || (g.mode === 'daily' && !g.practice && g.flips > 0));

// новая партия режима mode (opts: pairs, set — повтор с теми же; dailyKey)
function makeGame(mode, opts) {
  opts = opts || {};
  if (mode === 'daily') {
    const key = opts.dailyKey || today(), cfg = E.dailyConfig(key);
    return E.newGame({ mode, pairs: cfg.pairs, set: cfg.set, deck: cfg.deck, daily: key, practice: !!(daily.att[key] || daily.res[key]) });
  }
  const o = { mode, pairs: opts.pairs || pairsSel, set: opts.set || settings.set };
  if (mode === 'duo') { o.starter = duoStarter; duoStarter = 1 - duoStarter; }
  return E.newGame(o);
}

function beginGame(g, resumed) {
  clearTimers();
  G = g; paused = false; held = false; revealAll = false; lastInfo = null; lastTickSec = -1;
  clock.acc = g.elapsed || 0; clock.on = false; clock.t0 = 0;
  OVERLAYS.forEach(id => $('#' + id).classList.remove('open'));
  returnTo = null;
  showScreen('game');
  $('#grid').classList.remove('veil');
  buildBoard();
  updateHeader(); updateHud();
  layout();                                         // показатели режима могли изменить место под поле
  dealCards();
  guardTaps();
  if (resumed) toast('Партия продолжается — время пойдёт со следующей карты');
  else if (g.practice) toast('Испытание дня уже сыграно — это тренировка без зачёта', '', 2600);
  else if (g.mode === 'duo') toast('Начинает ' + PLAYER[g.player].toLowerCase(), g.player ? '' : 'gold');
  say(MODE_NAME[g.mode] + ', поле ' + sizeName(g.pairs) + ', ' + pairsW(g.pairs) + '.' + (g.mode === 'duo' ? ' Ходит ' + PLAYER[g.player] + '.' : ''));
}

// из меню: новая партия режима (поверх незаконченной — с вопросом)
let asking = false;
async function launch(mode) {
  if (asking) return;
  const sv = loadSave();
  // испытание дня уже начато — продолжаем ту же попытку
  if (sv && mode === 'daily' && sv.mode === 'daily' && sv.daily === today()) { beginGame(sv, true); return; }
  if (hasProgress(sv)) {
    asking = true;
    const lostDaily = sv.mode === 'daily' && !sv.practice;
    // тренировка и «Вдвоём» в статистику прерванных не идут
    const ok = await KuArcade.confirm('Незаконченная партия «' + describe(sv) + '» будет прервана' +
      (lostDaily ? ' — попытка испытания дня сгорит, дальше только тренировка.' : sv.practice || sv.mode === 'duo' ? '.' : ' и засчитается как прерванная.'),
      { title: 'НОВАЯ ПАРТИЯ?', ok: 'Начать новую', cancel: 'Отмена' });
    asking = false;
    if (!ok) return;
    countQuit(sv);
  }
  clearSave();
  sfx.click();
  beginGame(makeGame(mode), false);
}

// «Заново» в игре: та же партия (режим, поле, набор) с новой раскладкой
async function restartAsk() {
  if (!G || asking || screen !== 'game') return;
  if (hasProgress(G)) {
    asking = true;
    const wasPaused = paused;
    if (!wasPaused) freeze(true);
    const lostDaily = G.mode === 'daily' && !G.practice;
    const ok = await KuArcade.confirm(lostDaily ? 'Попытка испытания дня сгорит: дальше — только тренировка без зачёта.'
      : G.practice || G.mode === 'duo' ? 'Текущая партия будет прервана.' : 'Текущая партия засчитается как прерванная.',
      { title: 'НАЧАТЬ ЗАНОВО?', ok: 'Заново', cancel: 'Отмена' });
    asking = false;
    if (!G) return;
    if (!ok) { if (!wasPaused) freeze(false); return; }
    countQuit(G);
  }
  again();
}
function again() {
  if (!G) return;
  const g = G;
  clearSave();
  beginGame(g.mode === 'daily' ? makeGame('daily', { dailyKey: g.daily }) : makeGame(g.mode, { pairs: g.pairs, set: g.set }), false);
}

/* ── Движение: только показ, поверх готового состояния партии (играть можно, не дожидаясь конца) ── */
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const canMove = () => !!Element.prototype.animate && !calm();
// раздача: карты слетают из колоды под полем на свои места
function dealCards() {
  if (!canMove() || !cardEls.length) return;
  const b = $('#grid').getBoundingClientRect(), x0 = b.left + b.width / 2, y0 = b.bottom + 30, step = Math.min(24, 420 / cardEls.length);
  const pos = cardEls.map(el => el.getBoundingClientRect());                // сначала все замеры, потом анимации
  cardEls.forEach((el, i) => {
    const r = pos[i], delay = (+el.style.getPropertyValue('--k') || 0) * step;
    const o = { duration: 340, delay, easing: 'cubic-bezier(.2,.75,.3,1)', fill: 'backwards' };
    const dx = Math.round(x0 - r.left - r.width / 2), dy = Math.round(y0 - r.top - r.height / 2);
    el._deal = [
      el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1 }], o),
      el.firstChild.animate([{ translate: dx + 'px ' + dy + 'px', rotate: (dx > 0 ? -18 : 18) + 'deg', scale: 0.7 }, { translate: '0px 0px', rotate: '0deg', scale: 1 }], o)
    ];
  });
}
// карта приподнимается, пока переворачивается (сама карта вертится переходом CSS — его можно прервать на полпути)
function liftCard(i) {
  const el = cardEls[i];
  if (el._deal) { el._deal.forEach(a => a.finish()); el._deal = null; }     // открыли карту, не дождавшись раздачи
  if (canMove()) el.firstChild.animate([{ scale: 1 }, { scale: 1.1, offset: 0.4 }, { scale: 1 }], { duration: 340, easing: 'ease-in-out' });
}
// искры из найденной карты: разлетаются от краёв, цвет — как у пары
function sparks(i) {
  if (!canMove()) return;
  const r = cardEls[i].getBoundingClientRect(), box = document.createElement('div'), n = 12;
  box.className = 'mem-sparks' + (G.mode === 'duo' ? G.matched[i] === 2 ? ' p2' : ' p1' : '');
  box.setAttribute('aria-hidden', 'true');
  box.style.left = Math.round(r.left + r.width / 2) + 'px'; box.style.top = Math.round(r.top + r.height / 2) + 'px';
  for (let k = 0; k < n; k++) {
    const s = document.createElement('i'), a = (k + Math.random() * 0.7) / n * Math.PI * 2, c = Math.cos(a), v = Math.sin(a), far = 1.35 + Math.random() * 0.75;
    const at = (q, y) => (c * r.width / 2 * q).toFixed(1) + 'px ' + (v * r.height / 2 * q + y).toFixed(1) + 'px';
    box.appendChild(s);
    s.animate([{ translate: at(0.7, 0), scale: 1, opacity: 1 }, { translate: at(far, 6), scale: 0.9, opacity: 1, offset: 0.55 }, { translate: at(far * 1.12, 22), scale: 0, opacity: 0 }],
      { duration: 520 + Math.random() * 220, delay: 200, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' });
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1000);
}
// волна по полю (победа, показ карт при проигрыше): --d — задержка по расстоянию от последней открытой карты
function setWave(from) {
  const [r0, c0] = from >= 0 ? visPos(from) : [(visRows() - 1) / 2, (visCols() - 1) / 2];
  cardEls.forEach((el, i) => { const [r, c] = visPos(i); el.style.setProperty('--d', Math.round(Math.hypot(r - r0, c - c0) * 62) + 'ms'); });
}

/* ── Поле: карты-кнопки ── */
function buildBoard() {
  const grid = $('#grid');
  grid.textContent = '';
  grid.classList.toggle('duo', G.mode === 'duo');
  grid.setAttribute('aria-label', 'Поле ' + sizeName(G.pairs) + ', ' + setName(G.set));
  cardEls = G.deck.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'card'; b.tabIndex = -1; b.dataset.i = i;
    b.innerHTML = '<span class="in" aria-hidden="true"><span class="side back"></span><span class="side face"></span></span>';
    b.querySelector('.face').textContent = cardOf(G, i)[0];
    return b;
  });
  transposed = null; focusIdx = 0;
  layout();
  if (transposed === null) { transposed = false; orderCards(); }    // экран ещё не измерен — порядок по умолчанию
  syncAll();
}
$('#grid').addEventListener('click', e => {
  const b = e.target.closest('.card');
  if (b && performance.now() >= tapGuard) tap(+b.dataset.i);
});

// логический индекс → [ряд, столбец] на экране (поле хранится «альбомным»; на узком экране — повёрнуто)
const canonCols = () => E.SIZES[G.pairs][0];
const visCols = () => transposed ? E.SIZES[G.pairs][1] : E.SIZES[G.pairs][0];
const visRows = () => transposed ? E.SIZES[G.pairs][0] : E.SIZES[G.pairs][1];
function visPos(i) { const C = canonCols(), r = Math.floor(i / C), c = i % C; return transposed ? [c, r] : [r, c]; }
function idxAt(vr, vc) { return transposed ? vc * canonCols() + vr : vr * canonCols() + vc; }
function orderCards() {
  const grid = $('#grid'), act = document.activeElement, rows = visRows(), cols = visCols();
  for (let vr = 0; vr < rows; vr++) for (let vc = 0; vc < cols; vc++) {
    const el = cardEls[idxAt(vr, vc)];
    el.style.setProperty('--k', vr * cols + vc);
    grid.appendChild(el);                                 // порядок в DOM = порядок на экране (диктор, Tab)
  }
  cardEls.forEach((el, i) => el.setAttribute('aria-label', label(i)));
  setRoving(focusIdx);
  if (act && act.classList && act.classList.contains('card') && document.activeElement !== act) try { act.focus({ preventScroll: true }); } catch (e) {}
}

// размер карт под экран: обе ориентации поля, берём ту, где символ крупнее; карты 0,8–1,3 по высоте к ширине
function layout() {
  if (screen !== 'game' || !G || !cardEls.length) return;
  const st = $('#stage'), W = st.clientWidth - 16, H = st.clientHeight - 16;     // рамка .ku-board: padding 7 + border 1
  if (W < 60 || H < 60) return;
  const [C, R] = E.SIZES[G.pairs];
  const fit = (cols, rows) => {
    const gap = Math.min(W, H) > 520 ? 10 : Math.max(cols, rows) >= 6 ? 5 : 7;
    let w = Math.min((W - gap * (cols - 1)) / cols, 150), h = Math.min((H - gap * (rows - 1)) / rows, 170);
    if (h > w * 1.3) h = w * 1.3;
    if (w > h * 1.25) w = h * 1.25;
    return { cols, gap, w: Math.floor(w), h: Math.floor(h) };
  };
  const a = fit(C, R), b = fit(R, C), score = o => Math.min(o.w, o.h) + o.w * o.h / 1e5;
  const t = C !== R && score(b) > score(a) + 0.5;
  const o = t ? b : a, s = $('#grid').style, m = Math.min(o.w, o.h);
  s.setProperty('--cols', o.cols); s.setProperty('--cw', o.w + 'px'); s.setProperty('--ch', o.h + 'px');
  s.setProperty('--gap', o.gap + 'px'); s.setProperty('--fs', Math.round(m * 0.6) + 'px');
  s.setProperty('--r', clamp(Math.round(m * 0.15), 7, 14) + 'px');
  if (t !== transposed) { transposed = t; orderCards(); }
}
let layoutRaf = 0;
const queueLayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); };
window.addEventListener('resize', queueLayout);
if (window.ResizeObserver) new ResizeObserver(queueLayout).observe($('#stage'));     // показатели сменили ширину, поворот экрана

const faceUp = i => G.first === i || !!(G.show && (G.show[0] === i || G.show[1] === i));
function label(i) {
  const [vr, vc] = visPos(i), pos = 'Ряд ' + (vr + 1) + ', карта ' + (vc + 1) + ': ', m = G.matched[i], name = cardOf(G, i)[1];
  if (m) return pos + name + (G.mode === 'duo' ? ', пара игрока ' + m : ', пара найдена');
  if (faceUp(i) || revealAll) return pos + name;
  return pos + 'закрыта';
}
function syncCard(i) {
  const el = cardEls[i], m = G.matched[i], shown = !!(G.show && (G.show[0] === i || G.show[1] === i));
  const up = !!m || shown || G.first === i || revealAll;
  el.classList.toggle('open', up);
  if (up) el.classList.remove('fading');
  el.classList.toggle('matched', !!m);
  el.classList.toggle('p2', m === 2);
  el.classList.toggle('miss', shown && !revealAll);
  el.classList.toggle('reveal', revealAll && !m);
  el.setAttribute('aria-disabled', m || G.over ? 'true' : 'false');
  el.setAttribute('aria-label', label(i));
}
function syncAll() { for (let i = 0; i < cardEls.length; i++) syncCard(i); }

/* ── Ход ── */
function tap(i) {
  if (!G || screen !== 'game' || paused || held || G.over || anyOverlay()) return;
  const ev = E.flip(G, i);
  if (ev.type === 'ignore') return;
  if (ev.closed) { clearTimeout(hideTimer); hideTimer = 0; closeCards(ev.closed); }
  if (!clock.on) clockRun(true);                      // время — с первой карты (после «Продолжить» — со следующей)
  if (G.mode === 'daily' && !G.practice && !daily.att[G.daily]) { daily.att[G.daily] = 1; saveDaily(); }
  setRoving(i); liftCard(i);
  const nm = k => cardOf(G, k)[1];
  if (ev.type === 'first') {
    syncCard(i); sfx.flip();
    say(nm(i));
  } else if (ev.type === 'match') {
    syncCard(ev.a); syncCard(ev.b);
    for (const k of [ev.a, ev.b]) {
      const el = cardEls[k]; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
      clearTimeout(el._hit); el._hit = setTimeout(() => el.classList.remove('hit'), 1000);
    }
    sparks(ev.a); sparks(ev.b);
    sfx.match(); vib(18);
    if (ev.combo >= 2) floatText(ev.b, '🔥 ×' + ev.combo);
    say('Пара: ' + nm(ev.a) + '! Найдено ' + G.found + ' из ' + G.pairs + '.' + (G.mode === 'duo' && !ev.over ? ' ' + PLAYER[G.player] + ' ходит ещё раз.' : ''));
  } else {
    syncCard(ev.a); syncCard(ev.b);
    sfx.miss(); vib(40);
    if (!ev.over) hideTimer = setTimeout(hideShown, DELAYS[settings.delay]);
    if (G.mode === 'duo') { sfx.turn(); updateHeader(); }
    say(nm(ev.a) + ' и ' + nm(ev.b) + ' — не пара.' + (G.mode === 'duo' ? ' Ход: ' + PLAYER[G.player] + '.' : ''));
  }
  updateHud();
  if (ev.over) onOver(ev); else saveNow();
}
function hideShown() {
  hideTimer = 0;
  if (!G) return;
  const s = E.hide(G);
  if (s) closeCards(s);
}
// несовпавшая пара закрывается: красный цвет держится, пока карта переворачивается обратно
function closeCards(list) {
  list.forEach(i => {
    syncCard(i);
    const el = cardEls[i];
    if (el.classList.contains('open')) return;
    el.classList.add('fading');
    clearTimeout(el._fade); el._fade = setTimeout(() => el.classList.remove('fading'), 420);
  });
}
function hideShownNow() { if (G && G.show) { clearTimeout(hideTimer); hideShown(); } }
// «🔥 ×3» над картой: серия пар подряд (вместо тоста — не закрывает показатели)
function floatText(i, text) {
  const r = cardEls[i].getBoundingClientRect(), f = document.createElement('div');
  f.className = 'mem-float'; f.textContent = text; f.setAttribute('aria-hidden', 'true');
  f.style.left = Math.round(r.left + r.width / 2) + 'px'; f.style.top = Math.round(r.top + r.height * 0.3) + 'px';
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 1000);
}

/* ── Конец партии ── */
function onOver(ev) {
  clockRun(false);
  if (G.mode === 'timed' && G.result === 'lose' && !ev) clock.acc = G.timeLimit;     // время вышло — ровно лимит
  G.elapsed = Math.round(clockNow());
  clearTimeout(hideTimer); hideTimer = 0;
  clearSave();
  lastInfo = record(G);
  if (G.mode !== 'duo' && G.moves > 2) KuArcade.finish(G.practice ? 'done' : G.result === 'win' ? 'win' : 'loss', !G.practice && G.result === 'win' ? { score: G.moves, lower: true, mode: G.mode + ' ' + G.pairs } : {});
  updateHud(); updateHeader();
  cardEls.forEach((el, i) => el.setAttribute('aria-disabled', 'true'));
  setWave(ev ? ev.b : -1);
  if (G.result === 'lose') {
    sfx.lose(); vib([60, 40, 60]);
    const wait = ev && ev.type === 'miss' ? DELAYS[settings.delay] : 250;     // дать увидеть последний промах
    endTimer = setTimeout(() => {
      hideShownNow();
      revealAll = true; syncAll();
      overTimer = setTimeout(showOver, 1300);
    }, wait);
  } else {
    sfx.win(); vib([30, 30, 70]);
    endTimer = setTimeout(() => {
      cardEls.forEach(el => { el.classList.remove('hit'); el.classList.add('win'); });
      overTimer = setTimeout(showOver, 950);
    }, 420);
  }
}

// время вышло («На время»)
function timeOut() {
  if (!G || G.over || !E.timeUp(G)) return;
  hideShownNow();
  say('Время вышло!');
  onOver(null);
}

function record(g) {
  const ms = Math.round(g.elapsed), info = { ms, newMoves: false, newTime: false, ach: [] };
  addHistory(g, g.result, ms);
  if (g.practice) return info;                         // тренировка — только в истории
  stats.games++;
  stats.pairs += g.found; stats.moves += g.moves; stats.time += ms;
  stats.bestCombo = Math.max(stats.bestCombo, g.bestCombo);
  if (g.mode === 'duo') {
    const d = stats.modes.duo; d.g++;
    if (g.result === 'p1') d.p1++; else if (g.result === 'p2') d.p2++; else d.d++;
  } else {
    const m = stats.modes[g.mode]; m.g++;
    stats.slips += g.slips;
    if (g.result === 'win') {
      m.w++; stats.wins++;
      stats.sets[g.set] = (stats.sets[g.set] || 0) + 1;
      const r = E.addRecord(best, g.pairs, g.moves, ms);
      info.newMoves = r.newMoves; info.newTime = r.newTime;
      saveBest();
      if (g.mode === 'daily') {
        daily.res[g.daily] = { mv: g.moves, ms };
        if (!daily.last || dayNum(g.daily) > dayNum(daily.last)) {
          daily.streak = daily.last && dayNum(g.daily) - dayNum(daily.last) === 1 ? daily.streak + 1 : 1;
          daily.last = g.daily; daily.best = Math.max(daily.best, daily.streak);
        }
        saveDaily();
      }
    } else stats.losses++;
  }
  saveStats();
  info.ach = checkAch(achContext(g, ms));
  return info;
}

// прерванная партия (новая поверх незаконченной): засчитывается без победы
function countQuit(g) {
  if (!g || g.over || g.practice || g.moves === 0 || g.mode === 'duo') return;
  stats.games++; stats.quits++; stats.modes[g.mode].g++;
  stats.pairs += g.found; stats.moves += g.moves; stats.time += Math.round(g.elapsed);
  saveStats();
  addHistory(g, 'quit', Math.round(g.elapsed));
}

function addHistory(g, r, ms) {
  hist.unshift({ t: Date.now(), m: g.mode, p: g.pairs, s: g.set, r, mv: g.moves, ms, f: g.found, pr: g.practice ? 1 : 0,
    sc: g.mode === 'duo' ? g.pairsBy.slice() : null });
  if (hist.length > HIST_MAX) hist.length = HIST_MAX;
  store.set(KEYS.hist, hist);
}

/* ── Достижения ── */
function achContext(g, ms) {
  return { mode: g.mode, win: g.mode !== 'duo' && g.result === 'win', pairs: g.pairs, moves: g.moves, ms, slips: g.slips,
    bestCombo: g.bestCombo, timeLeft: g.timeLimit ? g.timeLimit - ms : 0, duo: g.mode === 'duo' ? g.result : '',
    streak: dailyStreak(), ...profileCtx() };
}
// накопительные условия (размеры, наборы, победы) — проверяются и без партии
const profileCtx = () => ({ sizesWon: E.SIZE_LIST.filter(p => best[p] && best[p].wins > 0).length,
  setsWon: E.SET_IDS.filter(s => stats.sets[s] > 0).length, wins: stats.wins });
// новые достижения показываются в окне конца партии (тост закрывал бы его заголовок)
function checkAch(ctx) {
  const got = E.achievements(ctx).filter(id => !unlocked[id]);
  if (!got.length) return got;
  got.forEach(id => { unlocked[id] = Date.now(); });
  store.set(KEYS.ach, unlocked);
  return got;
}

/* ── Окно конца партии ── */
function showOver() {
  overTimer = 0;
  const g = G, info = lastInfo;
  if (!g || !info || screen !== 'game') return;
  const h = $('#over-title'), rows = [], row = (k, v) => rows.push([k, v]);
  const acc = g.moves ? Math.round(g.found / g.moves * 100) + ' %' : '—';
  let title, cls = 'win', big, sub = 'Поле ' + sizeName(g.pairs) + ' · ' + setName(g.set);
  if (g.mode === 'duo') {
    title = g.result === 'draw' ? 'НИЧЬЯ!' : 'ПОБЕДИЛ ' + PLAYER[g.result === 'p1' ? 0 : 1].toUpperCase() + '!';
    big = g.pairsBy[0] + ' : ' + g.pairsBy[1];
    row('🟡 ' + PLAYER[0], pairsW(g.pairsBy[0]) + ' · ' + movesW(g.movesBy[0]));
    row('🩷 ' + PLAYER[1], pairsW(g.pairsBy[1]) + ' · ' + movesW(g.movesBy[1]));
    row('Время', fmtT(info.ms));
    row('Лучшая серия', g.bestCombo);
  } else if (g.result === 'win') {
    title = g.mode === 'daily' && !g.practice ? 'ИСПЫТАНИЕ ПРОЙДЕНО!' : 'ПОБЕДА!';
    big = movesW(g.moves);
    row('Время', fmtT(info.ms));
    if (g.mode === 'timed') row('Осталось времени', fmtLeft(g.timeLimit - info.ms));
    if (g.mode === 'limited') row('Осталось ходов', E.movesLeft(g));
    row('Точность', acc);
    row('Промахи по памяти', g.slips);
    row('Лучшая серия', g.bestCombo);
    if (g.mode === 'daily' && !g.practice) row('Серия дней', dailyStreak() + ' 🔥');
    if (!g.practice) { const b = best[g.pairs]; row('Рекорды ' + sizeName(g.pairs), movesW(b.tries) + ' · ' + fmtT(b.time)); }
    if (g.practice) sub = 'Тренировка · ' + sub;
  } else {
    cls = 'lose';
    title = g.mode === 'timed' ? 'ВРЕМЯ ВЫШЛО' : 'ХОДЫ КОНЧИЛИСЬ';
    big = g.found + ' / ' + g.pairs;
    sub = 'Найдено ' + pairsW(g.found) + ' из ' + g.pairs + ' · ' + sizeName(g.pairs);
    row('Ходов', g.moves);
    row('Время', fmtT(info.ms));
    row('Промахи по памяти', g.slips);
    row('Точность', acc);
  }
  h.textContent = title; h.className = cls;
  const rec = !g.practice && (info.newMoves || info.newTime);
  $('#over-best').hidden = !rec;
  if (rec) $('#over-best').textContent = info.newMoves && info.newTime ? '🏆 НОВЫЙ РЕКОРД!' : info.newMoves ? '🏆 РЕКОРД ХОДОВ!' : '🏆 РЕКОРД ВРЕМЕНИ!';
  $('#big').textContent = big;
  $('#big-sub').textContent = sub;
  const box = $('#over-stats'); box.textContent = '';
  rows.forEach(([k, v]) => { const d = document.createElement('div'), b = document.createElement('b'); d.textContent = k; b.textContent = v; d.appendChild(b); box.appendChild(d); });
  const oa = $('#over-ach');
  oa.hidden = !info.ach.length;
  if (info.ach.length) {
    oa.textContent = info.ach.length > 1 ? '🏅 Новые достижения: ' : '🏅 Новое достижение: ';
    const b = document.createElement('b'); b.textContent = info.ach.map(id => E.ACH.find(a => a.id === id).title).join(', ');
    oa.appendChild(b);
    setTimeout(sfx.ach, 350);
  }
  $('#o-again').textContent = g.mode === 'duo' ? '🔄 Реванш' : g.mode === 'daily' ? '🔁 Ещё раз (тренировка)' : '🔄 Играть снова';
  $('#o-copy').hidden = !(g.mode === 'daily' && !g.practice && g.result === 'win');
  openOv('ov-over');
  say(title + ' ' + big + '.' + (info.ach.length ? ' ' + oa.textContent : ''));
}

function copyResult() {
  const g = G;
  if (!g) return;
  const txt = 'Найди пару · Испытание дня ' + fmtDay(g.daily) + ' · ' + sizeName(g.pairs) + ' · ' + movesW(g.moves) + ' · ' +
    fmtT(g.elapsed) + (dailyStreak() > 1 ? ' · серия ' + dailyStreak() + ' 🔥' : '');
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); document.body.removeChild(ta);
      toast(ok ? 'Результат скопирован' : 'Не удалось скопировать', ok ? 'good' : 'bad');
    } catch (e) { toast('Не удалось скопировать', 'bad'); }
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => toast('Результат скопирован', 'good'), fallback);
    else fallback();
  } catch (e) { fallback(); }
}
