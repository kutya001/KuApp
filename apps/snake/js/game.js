'use strict';
/* ═══ Управление партией и экранами ═══ */
const KEYS = {
  ArrowUp: 0, KeyW: 0, Numpad8: 0, Digit8: 0, ArrowRight: 1, KeyD: 1, Numpad6: 1, Digit6: 1,
  ArrowDown: 2, KeyS: 2, Numpad2: 2, Digit2: 2, ArrowLeft: 3, KeyA: 3, Numpad4: 3, Digit4: 3
};
const KEY_CHARS = { w: 0, ц: 0, d: 1, в: 1, s: 2, ы: 2, a: 3, ф: 3 };   // запасной вариант, если нет e.code
const MODALS = ['ov-rules', 'ov-settings', 'ov-stats', 'ov-ach', 'ov-history'];
const SETUPS = ['ov-levels', 'ov-classic', 'ov-vs'];

const UI = {
  state: 'MENU', G: null, cfg: null, ready: 0, readyStep: 500, lastBeep: 0, tip: '',
  timers: [], lastTs: 0, modalBack: null, saved: false, recPrev: 0, recToast: false, hudCache: {},
  toastQ: [], toastTimer: 0, statTab: 'campaign',

  /* ── Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ── */
  back() {
    const modal = MODALS.find(m => this.isOpen(m)), setup = SETUPS.find(m => this.isOpen(m));
    if (modal) this.closeModal();
    else if (setup) this.close(setup);
    else if (this.state === 'MENU') return false;
    else if (this.state === 'PLAYING' || this.state === 'READY') this.pause();
    else if (this.state !== 'DYING') { this.quitGame(); this.toMenu(); }      // пауза или итог; после аварии итог вот-вот появится
    return true;
  },

  /* ── Таймеры партии (взрыв, окно итогов, звёзды) — снимаются при рестарте и выходе в меню ── */
  later(fn, ms) { const id = setTimeout(() => { this.timers = this.timers.filter(t => t !== id); fn(); }, ms); this.timers.push(id); },
  clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; },

  /* ── Тосты по очереди, чтобы достижения не затирали друг друга ── */
  toast(msg, kind, ms) {
    this.toastQ.push([msg, kind, ms || 1900]);
    if (!this.toastTimer) this.nextToast();
  },
  nextToast() {
    const t = this.toastQ.shift();
    if (!t) { this.toastTimer = 0; return; }
    const inGame = $('screen-game').classList.contains('active');
    const roomBelow = innerHeight > innerWidth && $('pad-wrap').hidden;
    KuArcade.toast(t[0], (t[1] || '') + (inGame && !roomBelow ? ' top' : ''), t[2]);
    this.toastTimer = setTimeout(() => this.nextToast(), t[2] + 150);
  },

  /* ── Экраны и окна ── */
  showScreen(name) {
    $('screen-menu').classList.toggle('active', name === 'menu');
    $('screen-game').classList.toggle('active', name === 'game');
  },
  isOpen(id) { return $(id).classList.contains('open'); },
  open(id) {
    $(id).classList.add('open');
    const b = $(id).querySelector('.ku-btn.primary');
    if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
  },
  close(id) { $(id).classList.remove('open'); },
  closeAll() { document.querySelectorAll('.ku-overlay.open:not(.ku-dialog)').forEach(o => o.classList.remove('open')); },
  // модальное окно поверх другого (правила/настройки из паузы) — по закрытию вернуть прежнее
  openModal(id) {
    const cur = [...document.querySelectorAll('.ku-overlay.open:not(.ku-dialog)')].map(o => o.id).find(x => !MODALS.includes(x));
    this.modalBack = cur || null;
    if (cur) this.close(cur);
    if (id === 'ov-settings') this.fillSettings();
    if (id === 'ov-stats') this.renderStats();
    if (id === 'ov-ach') this.renderAch();
    if (id === 'ov-history') this.renderHistory();
    this.open(id);
  },
  closeModal() {
    MODALS.forEach(m => this.close(m));
    if (this.modalBack) { const b = this.modalBack; this.modalBack = null; this.open(b); }
    if (this.state === 'MENU') this.refreshMenu();
  },

  /* ── Меню ── */
  refreshMenu() {
    const done = doneCount(), stars = starsTotal(), g = SD.totalGames(P.stats);
    $('best-campaign').textContent = done ? `Пройдено ${done} из ${LEVELS.length} · ⭐ ${stars}` : `${LEVELS.length} уровней-лабиринтов`;
    $('best-classic').textContent = 'Рекорд: ' + (P.best.classic || 0);
    $('best-endless').textContent = 'Рекорд: ' + (P.best.endless || 0);
    $('best-timed').textContent = 'Рекорд: ' + (P.best.timed || 0);
    $('best-vs').textContent = vsWins() ? 'Побед: ' + vsWins() : '3 уровня сложности';
    const achN = Object.keys(P.ach).length;
    $('menu-stats').textContent = g
      ? `Сыграно игр: ${g} • Длиннейшая змейка: ${SD.longest(P.stats)} • 🏅 ${achN} из ${SD.ACH.length}`
      : (done ? `⭐ Звёзд: ${stars} из ${LEVELS.length * 3}` : 'Начните кампанию с первого уровня');
  },
  buildLevels() {
    const grid = $('level-grid');
    grid.innerHTML = '';
    let nextMarked = false;
    LEVELS.forEach((lvl, i) => {
      const unlocked = isUnlocked(i), st = P.completed[lvl.id] || 0;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lv' + (st ? ' done' : '');
      if (unlocked && !st && !nextMarked) { b.classList.add('next'); nextMarked = true; }
      b.disabled = !unlocked;
      const stars = !unlocked ? '🔒' : '<i>★</i>'.repeat(st) + '★'.repeat(3 - st);
      b.innerHTML = `<span class="n">${lvl.id}</span><small>${lvl.name}</small><span class="st">${stars}</span>`;
      b.setAttribute('aria-label', `Уровень ${lvl.id}: ${lvl.name}` + (unlocked ? (st ? `, звёзд ${st}` : '') : ' (закрыт)'));
      if (unlocked) b.onclick = () => this.start({ mode: 'campaign', level: i });
      grid.appendChild(b);
    });
    const done = doneCount();
    $('lv-sum').innerHTML = done ? `Пройдено <b>${done}</b> из ${LEVELS.length} · звёзд <b>${starsTotal()}</b> из ${LEVELS.length * 3}` : 'Пройди уровень — откроется следующий';
  },
  openLevels() {
    this.toMenu(); this.buildLevels(); this.open('ov-levels');
    const next = $('level-grid').querySelector('.lv.next');
    if (next) try { next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  },
  openClassic() {
    this.toMenu();
    const sp = $('cl-speed');
    if (!sp.children.length) {
      for (let v = 1; v <= 9; v++) { const b = document.createElement('button'); b.textContent = v; b.dataset.v = v; b.setAttribute('aria-label', 'Скорость ' + v); sp.appendChild(b); }
      sp.onclick = e => { const b = e.target.closest('button'); if (!b) return; P.settings.cSpeed = +b.dataset.v; P.saveSettings(); this.syncClassic(); };
      const mz = $('cl-mazes');
      for (const m of SE.CLASSIC_MAZES) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'mz'; b.dataset.v = m.id;
        const cv = document.createElement('canvas'); this.mazePreview(cv, m.id);
        b.appendChild(cv); b.appendChild(document.createTextNode(m.name));
        b.onclick = () => { P.settings.cMaze = m.id; P.saveSettings(); this.syncClassic(); };
        mz.appendChild(b);
      }
    }
    this.syncClassic();
    this.open('ov-classic');
  },
  syncClassic() {
    const s = P.settings;
    [...$('cl-speed').children].forEach(b => b.classList.toggle('active', +b.dataset.v === s.cSpeed));
    [...$('cl-mazes').children].forEach(b => b.classList.toggle('active', b.dataset.v === s.cMaze));
    $('cl-best').innerHTML = `Рекорд: <b>${P.best.classic || 0}</b> · еда = <b>${s.cSpeed}</b> ${s.cSpeed === 1 ? 'очко' : s.cSpeed < 5 ? 'очка' : 'очков'}, жучок — до <b>${s.cSpeed * 10}</b>`;
  },
  mazePreview(cv, id) {
    const [W, H] = SE.SIZES.M, k = 4, g = SE.buildMaze(id === 'none' ? 'empty' : id, W, H, true);
    cv.width = W * k; cv.height = H * k;
    const c = cv.getContext('2d');
    const orig = KuTheme.art() === 'original';
    c.fillStyle = orig ? LCD : '#0a0f2c'; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = orig ? INK : '#5b8cff';
    for (let i = 0; i < W * H; i++) if (g[i]) c.fillRect((i % W) * k, ((i / W) | 0) * k, k, k);
  },
  // сменили графику или вид поля — партия идёт дальше, меняется только картинка
  relook() {
    [...$('cl-mazes').children].forEach(b => this.mazePreview(b.firstChild, b.dataset.v));
    [...$('set-look').children].forEach(b => b.classList.toggle('active', b.dataset.v === P.settings.look));
    if (!this.G) return;
    R.pick(this.G); R.parts = []; R.rings = [];
    if (this.state !== 'MENU') { R.resize(); R.draw(); }
  },
  openVs() {
    this.toMenu();
    this.syncVs();
    this.open('ov-vs');
  },
  syncVs() {
    const s = P.settings, m = P.stats.m.vs;
    [...$('vs-diff').children].forEach(b => b.classList.toggle('active', b.dataset.v === s.vsDiff));
    [...$('vs-target').children].forEach(b => b.classList.toggle('active', +b.dataset.v === s.vsTarget));
    const d = s.vsDiff;
    $('vs-rec').innerHTML = `${DIFF_NAMES[d]}: побед <b>${m.w[d]}</b> · поражений <b>${m.l[d]}</b>` + (m.d[d] ? ` · ничьих <b>${m.d[d]}</b>` : '');
  },

  /* ── Партия ── */
  start(cfg) {
    this.clearTimers();
    this.cfg = Object.assign({}, cfg);
    Sound.init();
    this.closeAll();
    this.showScreen('game');
    this.setupHud(cfg.mode);
    $('pad-wrap').hidden = !P.settings.pad;
    // ориентация поля — по форме свободного места (на широком экране поле «лёжа»)
    const st = $('stage'), land = st.clientWidth > st.clientHeight * 1.12;
    this.G = SE.newGame({ mode: cfg.mode, level: cfg.level, speed: cfg.speed, maze: cfg.maze, diff: cfg.diff, target: cfg.target, size: P.settings.size, land });
    const G = this.G;
    R.pick(G); R.reset(); R.Wpx = 0; R.resize();
    this.saved = false; this.hudCache = {};
    this.recPrev = this.recordOf(G); this.recToast = false;
    this.setTitles();
    this.updateHud(false);
    this.state = 'READY'; this.ready = 1500; this.readyStep = 500; this.lastBeep = 0;
    $('board').className = 'ku-board';
    const tip = G.mode === 'campaign' ? `Ур. ${G.lvl.id}: ${G.lvl.tip}`
      : G.mode === 'classic' ? `Скорость ${G.speed} · еда = ${G.speed} оч. · жучок после каждой 5-й`
      : G.mode === 'endless' ? '♾️ Скорость растёт с каждой едой'
      : G.mode === 'timed' ? '⏱️ 2 минуты! Ешь без пауз — растёт множитель'
      : `🤖 Кто первым наберёт ${G.target} — победил`;
    this.toastQ = []; clearTimeout(this.toastTimer); this.toastTimer = 0;
    this.tip = tip;
  },
  recordOf(G) { return G.mode === 'classic' || G.mode === 'endless' || G.mode === 'timed' ? (P.best[G.mode] || 0) : 0; },
  setTitles() {
    const G = this.G;
    const t = { campaign: `КАМПАНИЯ · УР. ${G.lvl && G.lvl.id}`, classic: `КЛАССИКА · СКОРОСТЬ ${G.speed}`, endless: 'БЕСКОНЕЧНЫЙ', timed: 'НА ВРЕМЯ', vs: `ПРОТИВ ИИ · ${(DIFF_NAMES[G.diff] || '').toUpperCase()}` }[G.mode];
    const s = { campaign: G.lvl && G.lvl.name.toUpperCase(), classic: mazeName(G.maze).toUpperCase(), endless: 'ВЫЖИВАНИЕ', timed: '2 МИНУТЫ', vs: `ДО ${G.target} ОЧКОВ` }[G.mode];
    $('g-title').textContent = t; $('g-sub').textContent = s;
    $('g-hint').textContent = (P.settings.pad ? 'Крестовина / свайп' : 'Свайп') + ' / стрелки / WASD — поворот · P — пауза';
  },
  setupHud(mode) {
    const H = (id, label, cls, hide) => { const el = $(id); el.className = 'ku-stat' + (cls ? ' ' + cls : ''); el.hidden = !!hide; el.firstElementChild.textContent = label; };
    if (mode === 'campaign') { H('h1', 'Счёт', ''); H('h2', 'Цель', 'c2'); H('h3', 'Длина', 'good'); H('h4', '', '', true); }
    else if (mode === 'classic') { H('h1', 'Счёт', ''); H('h2', 'Рекорд', 'gold'); H('h3', 'Длина', 'good'); H('h4', 'Жучок', 'c2'); }
    else if (mode === 'endless') { H('h1', 'Счёт', ''); H('h2', 'Рекорд', 'gold'); H('h3', 'Длина', 'good'); H('h4', '', '', true); }
    else if (mode === 'timed') { H('h1', 'Время', 'c2'); H('h2', 'Счёт', ''); H('h3', 'Комбо', 'good'); H('h4', 'Рекорд', 'gold'); }
    else { H('h1', 'Ты', 'good'); H('h2', 'ИИ', 'c2'); H('h3', 'Цель', 'gold'); H('h4', '', '', true); }
    $('pbar').hidden = mode !== 'campaign';
  },
  setStat(id, v, pop) {
    if (this.hudCache[id] === v) return;
    this.hudCache[id] = v;
    const b = $(id).lastElementChild;
    b.textContent = v;
    if (pop) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  },
  updateHud(anim) {
    const G = this.G, s = G.snakes[0], pop = anim !== false;
    const best = Math.max(this.recPrev, s.score);
    if (G.mode === 'campaign') {
      this.setStat('h1', s.score, pop); this.setStat('h2', G.target); this.setStat('h3', s.body.length);
      $('pfill').style.width = Math.min(100, s.score / G.target * 100) + '%';
    } else if (G.mode === 'classic') {
      this.setStat('h1', s.score, pop); this.setStat('h2', best); this.setStat('h3', s.body.length);
      const bug = G.foods.find(f => f.type === 'bug');
      this.setStat('h4', bug ? G.speed * SE.bugMult(bug) : '—');
    } else if (G.mode === 'endless') {
      this.setStat('h1', s.score, pop); this.setStat('h2', best); this.setStat('h3', s.body.length);
    } else if (G.mode === 'timed') {
      this.setStat('h1', fmtClock(G.timeLeft)); this.setStat('h2', s.score, pop); this.setStat('h3', '×' + G.combo, pop); this.setStat('h4', best);
      $('h1').classList.toggle('warn', G.timeLeft < 10000 && this.state !== 'OVER');
    } else {
      this.setStat('h1', s.score, pop); this.setStat('h2', G.snakes[1].score, pop); this.setStat('h3', G.target);
    }
    const bd = $('board');
    bd.classList.toggle('fx-slow', G.slowMs > 0);
    bd.classList.toggle('fx-ghost', s.ghostMs > 0 && s.alive);
  },
  turn(d) {
    if (!this.G || (this.state !== 'PLAYING' && this.state !== 'READY')) return;
    if (SE.turn(this.G, d)) Sound.turn();
  },

  loop(ts) {
    requestAnimationFrame(this.loopFn);
    const dt = this.lastTs ? Math.min(100, Math.max(0, ts - this.lastTs)) : 16.7;
    this.lastTs = ts;
    const G = this.G;
    if (this.state === 'MENU' || !G) return;
    if (this.state === 'PAUSED' || this.state === 'OVER') {
      if (!R.busy()) return;               // поле под окном застыло — не перерисовываем зря
    }
    R.update(dt);
    if (this.state === 'READY') {
      this.ready -= dt;
      const n = Math.ceil(this.ready / this.readyStep);
      if (n > 0 && n !== this.lastBeep) { this.lastBeep = n; Sound.tick(); }
      if (this.ready <= 0) { this.state = 'PLAYING'; Sound.go(); }
    } else if (this.state === 'PLAYING') {
      SE.advance(G, dt);
      this.handleEvents();
      if (G.crash) this.onCrash();
      else if (G.over) this.onOver();
      this.updateHud();
    }
    R.draw();
  },

  handleEvents() {
    const G = this.G, ev = G.ev;
    if (!ev.length) return;
    G.ev = [];
    let ach = false;
    for (const e of ev) {
      if (e.t === 'eat') { this.onEat(e); if (e.s === 0) ach = true; }
      else if (e.t === 'die') this.onDie(e);
      else if (e.t === 'bonus' || e.t === 'bug') Sound.bonus();
      else if (e.t === 'gone') R.burst(e.c, BONUS[e.type] || '#fff', 8, 2);
      else if (e.t === 'ghostPass') ach = true;
      else if (e.t === 'ghostEnd') Sound.tone(500, 'sine', .2, .15, 250);
      else if (e.t === 'combo' && e.v === 1 && G.snakes[0].alive) R.float(G.snakes[0].body[0], 'КОМБО СБРОШЕНО', '#8f9ac2');
    }
    if (ach) this.checkAch();
  },
  onEat(e) {
    const G = this.G, me = e.s === 0, s = G.snakes[e.s];
    const col = e.type === 'apple' ? (s.ai ? R.theme.ai : R.theme.food) : BONUS[e.type];
    R.burst(e.c, col, e.type === 'apple' ? 16 : 28, e.type === 'apple' ? 3.5 : 5); R.ring(e.c, col); R.gulp(s);
    // на канвасе — только текст шрифтом игры (эмодзи на канвасе рисуются не везде)
    const txt = { apple: '+' + e.pts, gold: '+' + e.pts, slow: 'МЕДЛЕННО', shrink: '−3 ДЛИНЫ', ghost: 'ПРИЗРАК 5 С', bug: '+' + e.pts }[e.type];
    R.float(e.c, G.mode === 'timed' && e.mult > 1 && (e.type === 'apple' || e.type === 'gold') ? `+${e.pts} ×${e.mult}` : txt, s.ai ? R.theme.ai : col);
    if (e.type === 'gold') Sound.gold(); else if (e.type === 'slow') Sound.slow(); else if (e.type === 'shrink') Sound.shrink();
    else if (e.type === 'ghost') Sound.ghost(); else if (e.type === 'bug') Sound.bug(e.mult); else if (G.mode === 'timed' && e.mult > 1) Sound.combo(e.mult); else Sound.eat();
    if (!me) return;
    buzz(e.type === 'apple' ? 15 : 25);
    if (e.type !== 'apple') R.shake = Math.max(R.shake, 4);
    // новый рекорд прямо в игре
    if (this.recPrev > 0 && !this.recToast && s.score > this.recPrev) { this.recToast = true; this.toast('🏆 Новый рекорд!', 'gold', 1800); }
  },
  onDie(e) {
    const G = this.G, s = G.snakes[e.s], col = s.ai ? R.theme.ai : R.theme.snake;
    if (G.mode === 'timed') Sound.crash(); else if (e.s === 0) Sound.die(); else Sound.crash();
    buzz([50, 50, 50]);
    R.shake = 18;
    // каждый сегмент взрывается по очереди (таймеры снимаются при рестарте — частицы не прилетят в новую партию)
    s.body.slice(0, 45).forEach((c, i) => this.later(() => R.burst(c, col, 5, 3), i * 20));
  },
  // «На время»: авария — −10 с и новая змейка после короткой анимации
  onCrash() {
    this.state = 'DYING';
    this.later(() => {
      if (!this.G) return;
      SE.respawn(this.G);
      if (this.G.over) { this.onOver(); return; }
      this.hudCache = {}; this.updateHud(false);
      this.tip = '−10 секунд! Змейка начинает заново';
      this.state = 'READY'; this.ready = 900; this.readyStep = 300; this.lastBeep = 0;
    }, 850);
  },
  onOver() {
    const G = this.G, r = G.over.r;
    const res = this.saveResult('end');
    const died = r === 'lose' || (G.mode === 'vs' && G.over.why !== 'target');
    this.state = 'DYING';
    if (r === 'win') Sound.win(); else if (r === 'lose' && G.mode === 'vs') Sound.lose(); else if (r === 'time' || r === 'draw') Sound.win();
    this.later(() => {
      this.state = 'OVER';
      if (G.mode === 'campaign' && r === 'win') this.showLevelUp(res); else this.showOver(res);
    }, died ? 950 : 450);
  },

  /* ── Итоги партии: рекорды, звёзды, статистика, история, очки в рейтинг ── */
  saveResult(kind) {
    const G = this.G, s = G.snakes[0], mode = G.mode;
    if (this.saved) return null;
    this.saved = true;
    const quit = kind === 'quit';
    const result = quit ? 'quit' : G.over.r;
    const out = { mode, result, score: s.score, award: 0, newBest: false, stars: 0, prevStars: 0 };
    if (mode === 'campaign') {
      const id = G.lvl.id, prevStars = P.completed[id] || 0, prevBest = P.best[id] || 0;
      out.prevStars = prevStars;
      if (result === 'win') {
        const st = SE.stars(G), paid = P.paid.lv[id] || 0;
        out.stars = st;
        out.award = SD.awardCampaign(prevBest, prevStars, s.score, st, paid);
        P.paid.lv[id] = Math.max(paid, SD.lvlPts(Math.max(prevBest, s.score), Math.max(prevStars, st)));
        P.completed[id] = Math.max(prevStars, st);
        if (s.score > prevBest) P.best[id] = s.score;
        P.saveProgress();
      }
    } else if (mode === 'vs') {
      const key = 'vs_' + G.diff, prev = P.best[key] || 0;
      out.award = quit ? 0 : SD.awardVs(prev, s.score, G.diff, result, P.paid[key]);
      if (!quit && result === 'win') {
        const v = SD.vsValue(s.score, G.diff);
        P.paid[key] = Math.max(P.paid[key] || 0, v);
        if (v > prev) { P.best[key] = v; P.saveProgress(); }
      }
    } else {
      const prev = P.best[mode] || 0;
      out.award = SD.awardRecord(prev, s.score, P.paid[mode]);
      P.paid[mode] = Math.max(P.paid[mode] || 0, s.score);
      if (s.score > prev) { P.best[mode] = s.score; out.newBest = prev > 0 || s.score > 0; P.saveProgress(); }
    }
    if (G.stepN > 0) {
      SD.addGame(P.stats, { mode, score: s.score, len: s.maxLen, eaten: s.eaten, time: G.time, bugs: G.bugs, combo: G.maxCombo, crashes: G.crashes, diff: G.diff, result, passes: s.passes });
      const d = mode === 'campaign' ? `Ур. ${G.lvl.id} · ${G.lvl.name}` : mode === 'classic' ? `Скорость ${G.speed} · ${mazeName(G.maze)}`
        : mode === 'vs' ? `${DIFF_NAMES[G.diff]} · до ${G.target} · ${s.score}:${G.snakes[1].score}` : mode === 'timed' ? `Комбо до ×${G.maxCombo}` : '';
      SD.addHistory(P.hist, { t: Date.now(), m: mode, d, s: s.score, l: s.maxLen, dur: Math.round(G.time), r: result });
    }
    this.checkAch(true);
    P.saveStats();
    store.set('snake_awarded', P.paid);
    submitScore(out.award);
    return out;
  },
  achCtx() {
    const G = this.G, s = G && G.snakes[0], live = G && !this.saved;
    return {
      mode: G ? G.mode : null, eaten: s ? s.eaten : 0, len: s ? s.maxLen : 0, score: s ? s.score : 0, speed: G ? G.speed : 0,
      combo: G && G.mode === 'timed' ? G.maxCombo : 0, done: doneCount(), stars: starsTotal(),
      bugs: P.stats.m.classic.bugs + (live ? G.bugs : 0),
      vsWins: vsWins(), vsHard: P.stats.m.vs.w.hard, passes: P.stats.passes + (live && s ? s.passes : 0)
    };
  },
  checkAch(noSave) {
    const list = SD.newAch(P.ach, this.achCtx());
    if (!list.length) return;
    for (const a of list) { P.ach[a.id] = Date.now(); this.toast(`🏅 Достижение: ${a.name}`, 'gold', 2200); }
    if (!noSave) store.set('snake_ach', P.ach);
  },
  // выход из идущей партии (пауза → «Заново» / «В меню»): результат засчитывается как прерванный
  quitGame() {
    if (this.G && !this.saved && ['READY', 'PLAYING', 'PAUSED'].includes(this.state) && this.G.stepN > 0) this.saveResult('quit');
  },

  showLevelUp(res) {
    const G = this.G, s = G.snakes[0], last = G.lvl.id === LEVELS[LEVELS.length - 1].id;
    $('lu-title').textContent = last ? 'КАМПАНИЯ ПРОЙДЕНА!' : 'УРОВЕНЬ ПРОЙДЕН!';
    const spans = $('lu-stars').children;
    for (let i = 0; i < 3; i++) {
      spans[i].classList.remove('lit');
      if (i < res.stars) this.later(() => spans[i].classList.add('lit'), 250 + i * 220);
    }
    const word = res.stars === 3 ? 'Идеально!' : res.stars === 2 ? 'Отлично!' : 'Хорошо!';
    $('lu-text').textContent = `Счёт: ${s.score}. ${word}` + (res.stars < 3 ? ' Короче путь к еде — больше звёзд.' : '');
    const rows = [['Уровень', `${G.lvl.id} · ${G.lvl.name}`], ['Время', fmtTime(G.time)],
      ['Шагов на еду', (G.stepN / Math.max(1, s.eaten)).toFixed(1)], ['Лучшие звёзды', '★'.repeat(Math.max(res.stars, res.prevStars))]];
    rows.push(res.award > 0 ? ['В рейтинг', '+' + res.award] : ['В рейтинг', res.prevStars ? 'повтор — без прироста' : '—']);
    $('lu-stats').innerHTML = rows.map(([k, v], i) => `<div${i === rows.length - 1 ? ' class="aw"' : ''}>${k}<b>${v}</b></div>`).join('');
    $('lu-next').hidden = last;
    this.open('ov-levelup');
  },
  showOver(res) {
    const G = this.G, s = G.snakes[0], mode = G.mode, r = res.result;
    const title = $('go-title'), big = $('go-score');
    big.className = 'ku-big-score';
    let t = 'ИГРА ОКОНЧЕНА', cls = 'lose', desc = CAUSES[G.over.why] || '';
    const rows = [];
    if (mode === 'campaign') {
      t = 'ВЫ ПОГИБЛИ';
      big.textContent = `${s.score} / ${G.target}`;
      rows.push(['Уровень', `${G.lvl.id} · ${G.lvl.name}`], ['Длина', s.body.length], ['Время', fmtTime(G.time)]);
    } else if (mode === 'vs') {
      const A = G.snakes[1];
      t = r === 'win' ? 'ПОБЕДА!' : r === 'lose' ? 'ПОРАЖЕНИЕ' : 'НИЧЬЯ';
      cls = r === 'win' ? 'win' : r === 'lose' ? 'lose' : '';
      big.className = 'vs-score';
      big.innerHTML = `<span class="me">${s.score}</span><span class="sep">:</span><span class="ai">${A.score}</span>`;
      const why = G.over.why;
      desc = why === 'target' ? (r === 'win' ? `Твоя змейка первой набрала ${G.target} очков!` : r === 'lose' ? `Змейка ИИ первой набрала ${G.target} очков` : 'Цель набрана одновременно')
        : why === 'ai' ? 'Змейка ИИ ' + (HIT[A.cause] || 'врезалась')
        : why === 'both' ? 'Обе змейки выбыли — победа по очкам'
        : 'Твоя змейка ' + (HIT[why] || 'врезалась');
      rows.push(['Сложность', DIFF_NAMES[G.diff]], ['Цель', G.target + ' очков'], ['Твоя длина', s.maxLen], ['Время', fmtTime(G.time)]);
    } else {
      big.textContent = s.score;
      if (mode === 'timed') { t = 'ВРЕМЯ ВЫШЛО!'; cls = res.newBest ? 'win' : ''; desc = `Аварий: ${G.crashes}` + (G.crashes ? ` (−${G.crashes * 10} с)` : ' — чистая игра!'); }
      if (G.over.why === 'full') { t = 'ПОЛЕ ЗАПОЛНЕНО!'; cls = 'win'; desc = 'Места для еды не осталось — идеальная игра!'; }
      const best = P.best[mode] || 0;
      if (mode === 'classic') rows.push(['Скорость', G.speed], ['Лабиринт', mazeName(G.maze)], ['Жучков', G.bugs]);
      if (mode === 'timed') rows.push(['Съедено', s.eaten], ['Макс. комбо', '×' + G.maxCombo]);
      rows.push(['Рекорд', best], ['Длина', s.maxLen], ['Время', fmtTime(G.time)]);
    }
    if (mode !== 'campaign') rows.push(['В рейтинг', res.award > 0 ? '+' + res.award : (mode === 'vs' && r !== 'win' ? 'только за победу' : 'без прироста')]);
    title.textContent = t; title.className = cls;
    $('go-best').hidden = !res.newBest;
    $('go-desc').textContent = desc;
    $('go-stats').innerHTML = rows.map(([k, v], i) => `<div${k === 'В рейтинг' ? ' class="aw"' : ''}>${k}<b>${v}</b></div>`).join('');
    $('go-again').textContent = mode === 'vs' ? '🔄 Реванш' : mode === 'campaign' ? '🔄 Повторить' : '🔄 Ещё раз';
    const setup = $('go-setup');
    setup.hidden = mode === 'endless' || mode === 'timed';
    setup.textContent = mode === 'campaign' ? '🗺️ Уровни' : '⚙️ Настроить';
    this.open('ov-over');
  },

  pause() {
    if (this.state !== 'PLAYING' && this.state !== 'READY') return;
    this.state = 'PAUSED';
    const G = this.G, s = G.snakes[0];
    s.queue = [];
    const info = G.mode === 'campaign' ? `Уровень ${G.lvl.id} · счёт ${s.score} из ${G.target}` : G.mode === 'vs' ? `Счёт ${s.score} : ${G.snakes[1].score} · до ${G.target}`
      : G.mode === 'timed' ? `Счёт ${s.score} · осталось ${fmtClock(G.timeLeft)}` : `Счёт ${s.score} · длина ${s.body.length}`;
    $('pause-info').textContent = info;
    this.open('ov-pause');
    R.draw();
  },
  // после паузы — короткий отсчёт, чтобы не врезаться сразу
  resume() {
    if (this.state !== 'PAUSED') return;
    this.closeAll();
    for (const s of this.G.snakes) { s.prevHead = -1; s.tailGone = -1; }   // без «отката» головы на клетку назад
    this.tip = '';
    this.state = 'READY'; this.ready = 900; this.readyStep = 300; this.lastBeep = 0;
  },
  toMenu() {
    this.clearTimers();
    this.state = 'MENU';
    this.closeAll();
    this.showScreen('menu');
    this.refreshMenu();
    $('board').classList.remove('fx-slow', 'fx-ghost');
  },
  goSetup(mode) {
    if (mode === 'campaign') this.openLevels(); else if (mode === 'classic') this.openClassic(); else if (mode === 'vs') this.openVs(); else this.toMenu();
  },
  startMode(mode) {
    Sound.init();
    const s = P.settings;
    if (mode === 'classic') this.start({ mode, speed: s.cSpeed, maze: s.cMaze });
    else if (mode === 'vs') this.start({ mode, diff: s.vsDiff, target: s.vsTarget });
    else this.start({ mode });
  },

  /* ── Esc / P: закрыть окно, пауза, продолжить ── */
  onEsc(isP) {
    const modal = MODALS.find(m => this.isOpen(m));
    if (modal) { if (!isP) this.closeModal(); return; }
    const setup = SETUPS.find(m => this.isOpen(m));
    if (setup) { if (!isP) this.close(setup); return; }
    if (this.state === 'PLAYING' || this.state === 'READY') this.pause();
    else if (this.state === 'PAUSED') this.resume();
  },

  /* ── Окна: настройки, статистика, достижения, история ── */
  fillSettings() {
    const s = P.settings;
    document.querySelectorAll('#ov-settings [data-opt]').forEach(i => { i.checked = !!s[i.dataset.opt]; });
    [...$('set-size').children].forEach(b => b.classList.toggle('active', b.dataset.v === s.size));
    $('size-note').textContent = this.G && this.state !== 'MENU' && this.G.size !== s.size ? 'Новый размер — со следующей партии.' : 'Размер поля меняется со следующей партии.';
  },
  renderStats() {
    const m = P.stats.m, k = this.statTab, c = m[k];
    [...$('st-tabs').children].forEach(b => b.classList.toggle('active', b.dataset.k === k));
    const card = (v, l) => `<div class="st-card"><div class="sv">${v}</div><div class="sl">${l}</div></div>`;
    const time = sec => sec >= 3600 ? Math.floor(sec / 3600) + ' ч ' + Math.floor(sec % 3600 / 60) + ' мин' : fmtTime(sec * 1000);
    let cards = [], extra = '';
    if (k === 'campaign') cards = [card(`${doneCount()}/${LEVELS.length}`, 'Пройдено'), card(`${starsTotal()}/${LEVELS.length * 3}`, 'Звёзд'), card(c.g, 'Попыток'), card(c.len, 'Длиннейшая'), card(c.eat, 'Съедено'), card(time(c.t), 'В игре')];
    else if (k === 'classic') cards = [card(c.g, 'Игр'), card(P.best.classic || 0, 'Рекорд'), card(c.len, 'Длиннейшая'), card(c.eat, 'Съедено'), card(c.bugs, 'Жучков'), card(time(c.t), 'В игре')];
    else if (k === 'endless') cards = [card(c.g, 'Игр'), card(P.best.endless || 0, 'Рекорд'), card(c.len, 'Длиннейшая'), card(c.eat, 'Съедено'), card(time(c.t), 'В игре')];
    else if (k === 'timed') cards = [card(c.g, 'Игр'), card(P.best.timed || 0, 'Рекорд'), card('×' + (c.combo || 1), 'Лучшее комбо'), card(c.crash, 'Аварий'), card(c.eat, 'Съедено'), card(time(c.t), 'В игре')];
    else {
      const sum = o => SD.DIFFS.reduce((a, d) => a + o[d], 0);
      cards = [card(c.g, 'Матчей'), card(sum(c.w), 'Побед'), card(sum(c.l), 'Поражений'), card(sum(c.d), 'Ничьих'), card(c.best, 'Лучший счёт'), card(time(c.t), 'В игре')];
      extra = SD.DIFFS.map(d => `<div><span>${DIFF_NAMES[d]}</span><b><span class="ku-good">${c.w[d]}</span> – <span class="ku-bad">${c.l[d]}</span> – <span class="ku-muted">${c.d[d]}</span></b></div>`).join('');
    }
    $('st-grid').innerHTML = cards.join('');
    $('st-extra').innerHTML = extra;
    const tot = SD.MODES.reduce((a, x) => ({ g: a.g + m[x].g, eat: a.eat + m[x].eat, t: a.t + m[x].t }), { g: 0, eat: 0, t: 0 });
    $('st-total').innerHTML = [card(tot.g, 'Партий'), card(tot.eat, 'Съедено'), card(SD.longest(P.stats), 'Длиннейшая'), card(time(tot.t), 'В игре'), card(`${Object.keys(P.ach).length}/${SD.ACH.length}`, 'Достижений')].join('');
  },
  renderAch() {
    const n = Object.keys(P.ach).length;
    $('ach-count').textContent = `${n}/${SD.ACH.length}`;
    $('ach-list').innerHTML = SD.ACH.map(a => {
      const t = P.ach[a.id];
      return `<div class="ach-item${t ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.name}</h4><p>${a.desc}${t ? ' · ' + new Date(t).toLocaleDateString('ru-RU') : ''}</p></div></div>`;
    }).join('');
  },
  renderHistory() {
    const L = P.hist;
    if (!L.length) { $('history-list').innerHTML = '<div class="empty">Пока пусто — сыграйте партию 🐍</div>'; return; }
    const R_ = { win: 'победа', lose: 'проигрыш', draw: 'ничья', time: 'время', quit: 'прервана', done: 'готово' };
    const now = new Date(), day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const when = t => {
      const d = new Date(t), diff = (day(now) - day(d)) / 864e5, hm = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      return diff === 0 ? 'сегодня ' + hm : diff === 1 ? 'вчера ' + hm : d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + hm;
    };
    const tag = h => (h.r === 'lose' && (h.m === 'classic' || h.m === 'endless')) ? ['done', 'конец'] : [h.r, R_[h.r]];
    $('history-list').innerHTML = L.map(h => `<div class="h-item"><div class="h-icon">${MODE_ICONS[h.m]}</div>
      <div class="h-info"><h4>${MODE_NAMES[h.m]}</h4><p>${h.d ? h.d + ' · ' : ''}длина ${h.l} · ${fmtTime(h.dur)} · ${when(h.t)}</p></div>
      <div class="h-score"><b>${h.s}</b><span class="r-${tag(h)[0]}">${tag(h)[1]}</span></div></div>`).join('');
  },
  async resetAll() {
    const ok = await KuArcade.confirm('Сбросить прогресс кампании, рекорды, статистику, историю и достижения? Настройки останутся. Очки, уже начисленные в рейтинг, повторно не начисляются.', { title: 'СБРОС', ok: 'Сбросить', danger: true });
    if (!ok) return;
    P.completed = {}; P.best = {}; P.stats = SD.emptyStats(); P.ach = {}; P.hist = [];
    P.saveProgress(); P.saveStats();
    this.toast('Прогресс сброшен', 'bad');
    this.refreshMenu();
  },

  /* ── Подключение кнопок и ввода ── */
  init() {
    const on = (id, fn) => { $(id).onclick = fn; };
    on('btn-campaign', () => { Sound.init(); this.openLevels(); });
    on('btn-classic', () => { Sound.init(); this.openClassic(); });
    on('btn-endless', () => this.startMode('endless'));
    on('btn-timed', () => this.startMode('timed'));
    on('btn-vs', () => { Sound.init(); this.openVs(); });
    on('btn-rules', () => this.openModal('ov-rules'));
    on('btn-stats', () => this.openModal('ov-stats'));
    on('btn-ach', () => this.openModal('ov-ach'));
    on('btn-history', () => this.openModal('ov-history'));
    on('btn-settings', () => this.openModal('ov-settings'));
    on('cl-play', () => this.startMode('classic'));
    on('vs-play', () => this.startMode('vs'));
    $('vs-diff').onclick = e => { const b = e.target.closest('button'); if (!b) return; P.settings.vsDiff = b.dataset.v; P.saveSettings(); this.syncVs(); };
    $('vs-target').onclick = e => { const b = e.target.closest('button'); if (!b) return; P.settings.vsTarget = +b.dataset.v; P.saveSettings(); this.syncVs(); };
    document.querySelectorAll('[data-back]').forEach(b => { b.onclick = () => this.close(b.closest('.ku-overlay').id); });
    document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => this.closeModal(); });
    // тап по подложке окна-модалки закрывает его
    MODALS.forEach(id => $(id).addEventListener('pointerdown', e => { if (e.target.id === id) this.closeModal(); }));
    on('btn-pause', () => this.pause());
    on('p-resume', () => this.resume());
    on('p-restart', () => { this.quitGame(); this.start(this.cfg); });
    on('p-rules', () => this.openModal('ov-rules'));
    on('p-settings', () => this.openModal('ov-settings'));
    on('p-menu', () => { this.quitGame(); this.toMenu(); });
    on('lu-next', () => { const i = LEVELS.findIndex(l => l.id === this.G.lvl.id); if (i < LEVELS.length - 1) this.start({ mode: 'campaign', level: i + 1 }); else this.toMenu(); });
    on('lu-replay', () => this.start(this.cfg));
    on('lu-levels', () => this.openLevels());
    on('lu-menu', () => this.toMenu());
    on('go-again', () => this.start(this.cfg));
    on('go-setup', () => this.goSetup(this.cfg.mode));
    on('go-menu', () => this.toMenu());
    on('btn-reset', () => this.resetAll());
    $('st-tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; this.statTab = b.dataset.k; this.renderStats(); };
    $('set-size').onclick = e => { const b = e.target.closest('button'); if (!b) return; P.settings.size = b.dataset.v; P.saveSettings(); this.fillSettings(); };
    $('set-look').onclick = e => { const b = e.target.closest('button'); if (!b) return; P.settings.look = b.dataset.v; P.saveSettings(); this.relook(); };
    window.addEventListener('ku-art', () => this.relook());
    document.querySelectorAll('#ov-settings [data-opt]').forEach(i => i.addEventListener('change', () => {
      const k = i.dataset.opt;
      P.settings[k] = i.checked; P.saveSettings();
      if (k === 'sound' && i.checked) Sound.init();
      if (k === 'grid') { R.bgDirty = true; if (this.G) R.draw(); }
      if (k === 'pad' && this.G && this.state !== 'MENU') { $('pad-wrap').hidden = !i.checked; this.setTitles(); R.resize(); R.draw(); }
    }));

    // Клавиатура: e.code — физическая клавиша, WASD работает и в русской раскладке
    document.addEventListener('keydown', e => {
      if (document.querySelector('.ku-dialog')) return;        // открыт диалог KuArcade — он сам ловит клавиши
      if (e.code === 'Escape' || e.key === 'Escape' || e.code === 'KeyP' || e.key === 'p' || e.key === 'з') {
        if (e.code === 'KeyP' || e.key === 'p' || e.key === 'з') { if (this.state === 'MENU') return; }
        e.preventDefault(); this.onEsc(e.code === 'KeyP' || e.key === 'p' || e.key === 'з'); return;
      }
      let d = KEYS[e.code];
      if (d === undefined && e.key) d = KEYS[e.key] !== undefined ? KEYS[e.key] : KEY_CHARS[e.key.toLowerCase()];
      if (d === undefined || !this.G || (this.state !== 'PLAYING' && this.state !== 'READY')) return;
      if (MODALS.some(m => this.isOpen(m))) return;
      e.preventDefault();
      this.turn(d);
    });

    // Свайпы — по всему экрану игры (мышью тоже). Направление срабатывает уже во время движения
    // пальца, после чего точка отсчёта переносится — можно вести палец дальше и поворачивать снова.
    const scr = $('screen-game');
    let sw = null;
    scr.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      sw = { id: e.pointerId, x: e.clientX, y: e.clientY };
      Sound.init();
    });
    scr.addEventListener('pointermove', e => {
      if (!sw || e.pointerId !== sw.id) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      this.turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
      sw.x = e.clientX; sw.y = e.clientY;
    });
    const swEnd = () => { sw = null; };
    scr.addEventListener('pointerup', swEnd);
    scr.addEventListener('pointercancel', swEnd);

    // Экранная крестовина: поворот — сразу при нажатии
    $('pad').querySelectorAll('button').forEach(b => {
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        b.classList.add('pressed');
        this.turn(+b.dataset.d);
        buzz(6);
      });
      const up = () => b.classList.remove('pressed');
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
      b.addEventListener('click', e => e.preventDefault());
    });

    // вкладка/приложение ушло в фон — пауза
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
    window.addEventListener('pagehide', () => this.pause());
    window.addEventListener('resize', () => { if (this.G && this.state !== 'MENU') { R.resize(); R.draw(); } });

    this.relook(); this.refreshMenu();
    this.loopFn = t => this.loop(t);
    requestAnimationFrame(this.loopFn);
  }
};

UI.init();
window.kuBack = () => UI.back();
