'use strict';
/* ═══ Интерфейс ═══ */
function msg(text, kind) { const m = $('msg'); m.textContent = text || ''; m.className = 'sp-msg' + (kind ? ' ' + kind : ''); }
function hud() {
  if (!lv) return;
  $('h-apples').textContent = state.e.filter(Boolean).length + '/' + lv.apples.length;
  $('h-len').textContent = state.s.length;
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
  anim = null; queue = []; buffered = null; bgCanvas = null;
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
function tryMove(d) {
  if (phase !== 'play' || screen !== 'game' || anyOverlay()) return;
  if (anim || queue.length) { buffered = d; return; }
  const frames = [], r = step(lv, state, d, frames);
  if (!r) { sfx('bump'); shake('ku-shake-x'); msg(BLOCK_MSG[blockWhy] || 'Туда нельзя'); return; }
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
  const h = hist.pop(); state = h.st; path = h.p ? h.p.split('') : []; phase = 'play';
  shown = snap(state, 'idle'); cancelHint(); writeSave(); hud(); msg(''); sfx('undo');
}
function restart() {
  if (!lv || screen !== 'game' || phase === 'winning' || phase === 'won') return;
  finishAnim(); close('ov-dead'); cancelHint();
  // после смерти в истории уже лежит позиция до рокового хода — её и вернёт отмена
  if (path.length && !state.dead) hist.push({ st: state, p: path.join('') });
  state = cloneSt(lv.start); path = []; phase = 'play'; shown = snap(state, 'idle');
  writeSave(); hud(); msg('Уровень заново · ↶ вернёт как было'); sfx('undo');
}
function pause() {
  if (screen !== 'game' || phase === 'winning' || phase === 'won' || anyOverlay()) return;
  $('pause-info').textContent = 'Уровень ' + (li + 1) + ' «' + LEVELS[li].n + '» · ходов: ' + path.length;
  open('ov-pause');
}
function animDone() {
  if (shown.kind === 'fall' && phase === 'play') sfx('land');
  if (phase === 'dying') {
    phase = 'dead'; deathAt = performance.now(); sfx('die'); buzz([60, 40, 60]); shake('shake');
    setTimeout(() => { if (phase === 'dead' && screen === 'game') showDead(); }, 650);
  } else if (phase === 'winning') {
    phase = 'won'; setTimeout(showWin, 250);
  } else if (buffered) { const d = buffered; buffered = null; tryMove(d); }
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
