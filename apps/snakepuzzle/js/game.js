'use strict';
/* ═══ Интерфейс ═══ */
function msg(text, kind) { const m = $('msg'); m.textContent = text || ''; m.className = 'sp-msg' + (kind ? ' ' + kind : ''); }
function hud() {
  if (!lv) return;
  const set = (id, v) => {                                     // изменившееся число подпрыгивает
    const el = $(id); if (el.textContent === String(v)) return;
    el.textContent = v; el.classList.remove('sp-pop'); void el.offsetWidth; el.classList.add('sp-pop');
  };
  set('h-apples', state.e.filter(Boolean).length + '/' + lv.apples.length);
  set('h-len', state.s.length);
  $('h-moves').textContent = path.length;
}
function shake(cls) { const b = $('board'); b.classList.remove(cls); void b.offsetWidth; b.classList.add(cls); setTimeout(() => b.classList.remove(cls), 400); }
const open = id => $(id).classList.add('open');
const close = id => $(id).classList.remove('open');
const closeAll = () => document.querySelectorAll('.ku-overlay.open').forEach(o => o.classList.remove('open'));
const anyOverlay = () => !!document.querySelector('.ku-overlay.open');

function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') { refreshMenu(); requestAnimationFrame(sizeHero); }
  else requestAnimationFrame(layout);
}
function refreshMenu() {
  const done = LEVELS.filter(L => data.done[L.id] != null).length, i = curIndex();
  $('play-sub').textContent = done === LEVELS.length ? 'Все уровни пройдены · ур. ' + (i + 1) : 'Уровень ' + (i + 1) + ' · ' + LEVELS[i].n;
  $('levels-sub').textContent = '✓ ' + done + ' / ' + LEVELS.length;
  $('skins-sub').textContent = SKINS.filter(skinOpen).length + ' / ' + SKINS.length;
}
function toMenu() { cancelHint(); finishAnim(); phase = 'menu'; closeAll(); showScreen('menu'); }

function layout() {
  if (!lv || screen !== 'game') return;
  const r = $('stage').getBoundingClientRect();
  if (r.width < 20 || r.height < 20) return;
  const cs = Math.max(10, Math.min(64, Math.floor(Math.min((r.width - 16) / lv.W, (r.height - 16) / lv.H))));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cs === CS && dpr === DPR && bgCanvas && bgCanvas.__lv === lv) return;
  CS = cs; DPR = dpr;
  cv.width = Math.round(lv.W * cs * dpr); cv.height = Math.round(lv.H * cs * dpr);
  cv.style.width = lv.W * cs + 'px'; cv.style.height = lv.H * cs + 'px';
  bgCanvas = document.createElement('canvas'); bgCanvas.width = cv.width; bgCanvas.height = cv.height; bgCanvas.__lv = lv;
  const g = bgCanvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); drawStatic(g, lv, cs);
}

/* ═══ Ход, отмена, заново ═══ */
function startLevel(i, resume) {
  closeAll(); cancelHint();
  li = i; lv = parseLevel(i); state = cloneSt(lv.start); path = []; hist = []; phase = 'play';
  anim = null; queue = []; buffered = null; bgCanvas = null; resetFx(); snapHead = true; openK = 0;
  if (resume) {
    const sv = loadJSON(KEY_SAVE);
    if (sv && sv.lvl === LEVELS[i].id && (sv.rev || 1) === rev(LEVELS[i]) && typeof sv.path === 'string') replay(sv.path.slice(0, 3000));
  }
  shown = snap(state, 'idle');
  data.cur = LEVELS[i].id; saveJSON(KEY_DATA, data);
  $('g-title').textContent = 'УРОВЕНЬ ' + (i + 1);
  $('g-sub').textContent = LEVELS[i].n;
  showScreen('game'); hud();
  msg(path.length ? 'Продолжаем с того же места · ↻ — начать заново'
    : (LEVELS[i].t || 'Яблок: ' + lv.apples.length + '. Съешьте все и заползите в портал.'));
}
function replay(p) {
  for (const d of p) {
    if (!DIRS[d]) break;
    const r = step(lv, state, d, null);
    if (!r || r.dead || r.win) break;
    hist.push({ st: state, p: path.join('') }); state = r; path.push(d);
  }
}
function writeSave() { saveJSON(KEY_SAVE, { v: 1, lvl: LEVELS[li].id, rev: rev(LEVELS[li]), path: path.join('') }); }
const BLOCK_MSG = { wall: 'Там стена', body: 'Сквозь себя не проползти', stone: 'Камень упёрся — не сдвинуть', high: 'Не дотянуться: нужна опора или тело длиннее' };
let bumpAt = 0;
// hold — ход от удержания кнопки или клавиши: такие ходы идут ровной цепочкой
function tryMove(d, hold) {
  if (phase !== 'play' || screen !== 'game' || anyOverlay()) return;
  if (anim || queue.length) { buffered = { d, hold }; return; }
  const frames = [], r = step(lv, state, d, frames);
  if (!r) {
    const now = performance.now();
    if (hold && now - bumpAt < 400) return;                      // при удержании у стены не трещать каждый повтор
    bumpAt = now; if (!CALM) bump = { d, t0: now };
    sfx('bump'); msg(BLOCK_MSG[blockWhy] || 'Туда нельзя'); return;
  }
  cancelHint();
  hist.push({ st: state, p: path.join('') }); if (hist.length > 1500) hist.shift();
  state = r; path.push(d);
  if (r.dead === 'fall') {                                      // досмотреть падение за край
    let f = frames[frames.length - 1];
    for (let n = 0; n < 14 && f.s.some(g => g.y < lv.H + 1); n++) { f = Object.assign({}, f, { s: f.s.map(g => ({ x: g.x, y: g.y + 1 })) }); frames.push(f); }
  }
  if (r.win) for (let j = 1; j <= r.s.length; j++) {         // змея заползает в портал
    const f = snap(r, 'enter'); f.s = r.s.map((g, i) => Object.assign({}, r.s[Math.max(0, i - j)])); f.hide = j; frames.push(f);
  }
  if (hold && frames[0]) { frames[0].dur = HOLD_STEP; frames[0].flow = true; }
  queue.push(...frames);
  phase = r.dead ? 'dying' : r.win ? 'winning' : 'play';
  sfx(r.ate ? 'eat' : r.pushed ? 'push' : 'move');
  if (r.ate) buzz(15);
  if (!r.dead && !r.win) writeSave();
  hud();
  if (r.ate && allEaten(r.e) && !r.win) msg('Все яблоки съедены — портал открыт!', 'good');
  else if (!r.dead && !r.win) msg('');
}
function finishAnim() { anim = null; queue = []; buffered = null; if (state) shown = snap(state, 'idle'); }
function undo() {
  if (!lv || screen !== 'game' || phase === 'winning' || phase === 'won') return;
  finishAnim(); close('ov-dead');
  if (!hist.length) { msg('Отменять нечего'); return; }
  const h = hist.pop(), last = path[path.length - 1], one = path.length === h.p.length + 1;
  const wasDead = state.dead;
  state = h.st; path = h.p ? h.p.split('') : []; phase = 'play';
  // отменённый ход проигрывается назад; возврат после «заново» и смерти — растворением
  const fr = []; bulges = []; land = null;
  if (one && !wasDead && step(lv, state, last, fr) && fr.length < 12) {
    shown = snap(fr[fr.length - 1], 'idle');
    for (let i = fr.length - 2; i >= -1; i--) { const f = i < 0 ? snap(state, 'back') : snap(fr[i], 'back'); f.dur = Math.max(16, 120 / fr.length); queue.push(f); }
  } else { crossfade(); shown = snap(state, 'idle'); }
  cancelHint(); writeSave(); hud(); msg(''); sfx('undo');
}
function restart() {
  if (!lv || screen !== 'game' || phase === 'winning' || phase === 'won') return;
  finishAnim(); close('ov-dead'); cancelHint();
  // после смерти в истории уже лежит позиция до рокового хода — её и вернёт отмена
  if (path.length && !state.dead) hist.push({ st: state, p: path.join('') });
  crossfade();
  state = cloneSt(lv.start); path = []; phase = 'play'; shown = snap(state, 'idle');
  writeSave(); hud(); msg('Уровень заново · ↶ вернёт как было'); sfx('undo');
}
function pause() {
  if (screen !== 'game' || phase === 'winning' || phase === 'won' || anyOverlay()) return;
  $('pause-info').textContent = 'Уровень ' + (li + 1) + ' «' + LEVELS[li].n + '» · ходов: ' + path.length;
  open('ov-pause');
}
function animDone(now) {
  if (shown.kind === 'fall' && phase === 'play') { sfx('land'); landed(shown, now); }
  if (phase === 'dying') {
    phase = 'dead'; deathAt = performance.now(); sfx('die'); buzz([60, 40, 60]); shake('shake');
    const p = state.deadAt; if (p) { emit(16, p.x, p.y, ['#ff5d7d', '#ffd0da', '#8b93ad'], { v: 4 }); ring(p.x, p.y, '#ff5d7d', 0.9); }
    setTimeout(() => { if (phase === 'dead' && screen === 'game') showDead(); }, 650);
  } else if (phase === 'winning') {
    phase = 'won'; emit(26, lv.portal.x, lv.portal.y, ['#e3b8ff', '#ffd60a', '#51f58b', '#00e5ff'], { v: 4.4, life: 800 }); ring(lv.portal.x, lv.portal.y, '#ffd60a', 1.3);
    setTimeout(showWin, 450);
  } else if (buffered) { const z = buffered; buffered = null; tryMove(z.d, z.hold); }
}
const DEATH = { spike: 'Змея наткнулась на шипы.', saw: 'Змея задела пилу.', fall: 'Змея сорвалась в пропасть.' };
function showDead() { $('dead-why').textContent = (DEATH[state.dead] || '') + ' Отмените ход или начните уровень заново.'; open('ov-dead'); }
function showWin() {
  if (screen !== 'game') return;
  const L = LEVELS[li], moves = path.length, prev = data.done[L.id];
  const first = prev == null, noBest = prev === 0, better = !first && !noBest && moves < prev, last = li === LEVELS.length - 1;
  if (first || noBest || better) { data.done[L.id] = moves; data.rev[L.id] = rev(L); }
  data.cur = LEVELS[last ? li : li + 1].id;
  saveJSON(KEY_DATA, data); clearSave();
  KuArcade.finish(first ? 'win' : 'done', { score: moves, lower: true, mode: 'уровень ' + (li + 1) });      // уже пройденный уровень — просто партия
  const sk = first ? SKINS.find(s => s.need === li) : null;
  $('win-best').hidden = !better;
  $('win-note').textContent = sk ? '🎨 Открыт скин «' + sk.name + '» — выберите его в меню «Скины».'
    : last ? '🏁 Это последний уровень — вся игра пройдена!' : '';
  const box = $('win-stats'); box.textContent = '';
  [['Ходов', moves], ['Лучший результат', data.done[L.id]], ['Длина змеи', state.s.length]].forEach(([a, b]) => {
    const row = document.createElement('div'), s = document.createElement('span'), v = document.createElement('b');
    s.textContent = a; v.textContent = b; row.append(s, v); box.appendChild(row);
  });
  $('w-next').hidden = last;
  sfx('win'); buzz(40);
  open('ov-win');
}

/* ═══ Подсказка ═══ */
function cancelHint() {
  if (solver) { solver.cancel(); solver = null; }
  hintDir = null;
  document.querySelectorAll('#pad .hint').forEach(el => el.classList.remove('hint'));
}
function hint() {
  if (phase !== 'play' || screen !== 'game' || solver) return;
  msg('Ищу решение…', 'gold');
  const at = state;
  solver = solve(lv, state, (moves, why) => {
    solver = null;
    if (state !== at || phase !== 'play') return;
    if (moves) {
      hintDir = moves[0]; hintUntil = performance.now() + 3200;
      const btn = document.querySelector('#pad [data-d="' + hintDir + '"]');
      if (btn && settings.pad) btn.classList.add('hint');
      msg('Подсказка: ' + DIR_NAME[hintDir] + ' · до портала ходов: ' + moves.length, 'gold');
    } else msg(why === 'limit' ? 'Слишком сложно для подсказки — отмените пару ходов' : 'Отсюда не пройти — отмените ходы (↶) или начните заново', 'bad');
  });
}
