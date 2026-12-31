'use strict';
/* ═══════════════════════════════════════════════════════════════
 * BOUNCE CLASSIC — экраны, ввод, цикл игры, прогресс, звук.
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const LEVELS = BLevels;
const P = BCore.P;
// во время игры сообщения показываются плашкой над кнопками (не закрывают показатели), в меню — тостом набора
const toast = (m, kind, ms) => {
  if (screen === 'game' && document.getElementById('hint')) { showHint(m, kind, ms); return; }
  if (window.KuArcade) KuArcade.toast(m, kind || '', ms);
};

/* ── Хранилище ── */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
// Bounce Classic — новый набор уровней, поэтому прогресс и учёт отправленных очков — в новых ключах bounce2_*.
// Ключи прежнего «Мячика» (bounce_*) не трогаем; настройки при первом запуске переносятся из bounce_settings.
const KEYS = { prog: 'bounce2_progress', set: 'bounce2_settings', sent: 'bounce2_sent', oldSet: 'bounce_settings' };
const settings = (() => {
  let raw = store.get(KEYS.set, null);
  if (raw === null) raw = store.get(KEYS.oldSet, {});           // перенос настроек «Мячика»
  const o = asObj(raw), s = { sound: true, vibro: true, bigKeys: false, lefty: false, keysAlways: false, hints: true };
  for (const k in s) if (typeof o[k] === 'boolean' && typeof s[k] === 'boolean') s[k] = o[k];
  if (o.theme === 'classic' || o.theme === 'neon') s.theme = o.theme;   // прежний выбор оформления: хранится как был, вид теперь задаёт KuTheme.art()
  return s;
})();
const saveSettings = () => store.set(KEYS.set, settings);
// прогресс: levels[i] = { s: звёзды, t: лучшее время (с), sc: лучшие очки, d: меньше всего потерянных жизней }
const prog = (() => {
  const o = asObj(store.get(KEYS.prog, {})), lv = asObj(o.levels), out = { levels: {}, total: 0 };
  for (const k in lv) {
    const i = +k; if (!(Number.isInteger(i) && i >= 0 && i < LEVELS.length)) continue;
    const r = asObj(lv[k]);
    out.levels[i] = { s: Math.max(1, Math.min(3, r.s | 0)), t: Number.isFinite(r.t) && r.t > 0 ? r.t : 0, sc: Math.max(0, r.sc | 0), d: Math.max(0, r.d | 0) };
  }
  out.total = Number.isFinite(o.total) ? Math.max(0, o.total | 0) : 0;
  out.plays = Number.isFinite(o.plays) ? Math.max(0, o.plays | 0) : 0;      // статистика: сыграно попыток
  out.pops = Number.isFinite(o.pops) ? Math.max(0, o.pops | 0) : 0;        // лопнувших мячей всего
  return out;
})();
const saveProg = () => store.set(KEYS.prog, prog);
// сколько очков уровня уже отправлено на платформу (не сбрасывается вместе с прогрессом — иначе очки можно «нафармить»)
const sent = (() => { const o = asObj(store.get(KEYS.sent, {})), out = {}; for (const k in o) if (Number.isFinite(o[k]) && o[k] > 0) out[k] = Math.floor(o[k]); return out; })();
const levelDone = i => !!prog.levels[i];
const levelOpen = i => i === 0 || levelDone(i - 1) || levelDone(i);
const isSecret = i => !!LEVELS[i].secret;
const totalStars = () => Object.values(prog.levels).reduce((a, r) => a + r.s, 0);
const fmtT = s => { s = Math.max(0, s); const m = Math.floor(s / 60), x = Math.floor(s % 60); return m + ':' + String(x).padStart(2, '0'); };
const fmtT1 = s => fmtT(s) + '.' + Math.floor((s * 10) % 10);

/* ── Звук: короткие синтезированные звуки ── */
const AudioSys = {
  ctx: null,
  init() { try { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {} },
  tone(f, type, dur, vol, f2, delay) {
    if (!settings.sound || !this.ctx) return;
    try {
      const c = this.ctx, t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  },
  noise(dur, vol, hp) {
    if (!settings.sound || !this.ctx) return;
    try {
      const c = this.ctx, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / n);
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = hp || 600;
      s.buffer = b; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(c.destination); s.start();
    } catch (e) {}
  }
};
const sfx = {
  jump: () => AudioSys.tone(320, 'sine', 0.12, 0.08, 620),
  bounce: k => AudioSys.tone(140 + 80 * k, 'sine', 0.08, 0.05 + 0.08 * k, 90),
  boing: k => AudioSys.tone(260 + 200 * k, 'triangle', 0.22, 0.12, 900 + 300 * k),
  bump: () => AudioSys.tone(110, 'sine', 0.06, 0.06, 70),
  ring: () => { AudioSys.tone(880, 'triangle', 0.12, 0.1); AudioSys.tone(1320, 'triangle', 0.18, 0.08, 0, 0.07); },
  check: () => [660, 880, 1100].forEach((f, k) => AudioSys.tone(f, 'square', 0.1, 0.05, 0, k * 0.06)),
  life: () => [523, 659, 784, 1047].forEach((f, k) => AudioSys.tone(f, 'triangle', 0.12, 0.08, 0, k * 0.06)),
  die: () => { AudioSys.noise(0.25, 0.2, 900); AudioSys.tone(420, 'sawtooth', 0.4, 0.08, 60); },
  door: () => [392, 523, 659, 784].forEach((f, k) => AudioSys.tone(f, 'triangle', 0.3, 0.07, 0, k * 0.09)),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, k) => AudioSys.tone(f, 'square', 0.16, 0.06, 0, k * 0.1)),
  grow: () => AudioSys.tone(200, 'sine', 0.35, 0.1, 520),
  shrink: () => AudioSys.tone(520, 'sine', 0.3, 0.1, 180),
  splash: () => AudioSys.noise(0.3, 0.12, 400),
  power: () => AudioSys.tone(500, 'square', 0.25, 0.05, 1200),
  nope: () => AudioSys.tone(160, 'square', 0.15, 0.06),
  powerEnd: () => AudioSys.tone(900, 'square', 0.22, 0.035, 300),
  rjump: () => AudioSys.tone(240, 'triangle', 0.2, 0.1, 880),
  superOn: () => [440, 587, 784, 1175].forEach((f, k) => AudioSys.tone(f, 'triangle', 0.14, 0.08, f * 1.5, k * 0.05)),
  superTick: () => AudioSys.tone(1320, 'square', 0.05, 0.03)
};
const buzz = ms => { if (settings.vibro) try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };

/* ── Экраны и окна ── */
let screen = 'menu';
const OVERLAYS = ['ov-levels', 'ov-pause', 'ov-win', 'ov-over', 'ov-rules', 'ov-settings'];
const isOpen = id => $(id).classList.contains('open');
const anyOverlay = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog');
const open = id => {
  const el = $(id); el.classList.add('open'); releaseKeys();
  // фокус — на первую кнопку окна (клавиатура, экранные дикторы)
  setTimeout(() => { if (el.classList.contains('open')) { const b = el.querySelector('.ku-card .ku-btn.primary, .ku-modal footer .ku-btn, .ku-btn'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} } }, 30);
};
let levelsFrom = null;                  // окно, из которого открыт выбор уровня (туда и вернуться)
const endOverlay = () => W && W.won ? 'ov-win' : 'ov-over';
const close = id => { $(id).classList.remove('open'); };
const closeAll = () => OVERLAYS.forEach(close);
function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') refreshMenu(); else queueLayout();
}
function nextLevelIndex() {
  for (let i = 0; i < LEVELS.length; i++) if (!levelDone(i) && levelOpen(i)) return i;
  return 0;
}
function refreshMenu() {
  const n = nextLevelIndex();
  $('best-play').textContent = `Уровень ${n + 1} · ${LEVELS[n].name}`;
  $('best-levels').textContent = `★ ${totalStars()} / ${LEVELS.length * 3}`;
  const done = Object.keys(prog.levels).length;
  $('menu-stats').textContent = `Пройдено уровней: ${done} из ${LEVELS.length} • Очки: ${prog.total}` +
    (prog.plays ? ` • Попыток: ${prog.plays}` : '') + (prog.pops ? ` • Лопнуло мячей: ${prog.pops}` : '');
}
function renderLevels() {
  const nx = nextLevelIndex();
  $('levels-grid').innerHTML = LEVELS.map((L, i) => {
    const r = prog.levels[i], op = levelOpen(i), sec = isSecret(i);
    const st = r ? '★'.repeat(r.s) + '<s>' + '★'.repeat(3 - r.s) + '</s>' : '<s>★★★</s>';
    // секретный уровень до открытия — «?» без названия
    const num = op ? i + 1 : sec ? '?' : '🔒', nm = op ? L.name : sec ? 'секрет' : 'закрыт';
    return `<button class="bn-lv${r ? ' done' : ''}${sec ? ' secret' : ''}${i === nx && op ? ' cur' : ''}" data-i="${i}" ${op ? '' : 'disabled'} aria-label="Уровень ${i + 1}: ${op ? L.name : nm}${op ? '' : ' — закрыт'}">` +
      `<b>${num}</b><span class="st">${st}</span><small>${nm}</small><small>${r && r.t ? fmtT(r.t) : ''}</small></button>`;
  }).join('');
}
$('levels-grid').addEventListener('click', e => {
  const b = e.target.closest('.bn-lv'); if (!b || b.disabled) return;
  AudioSys.init(); close('ov-levels'); startLevel(+b.dataset.i);
});

/* ── Партия ── */
let W = null, cur = 0, paused = false, ended = false, levelT0 = 0;
const fx = Render.Fx();
const cam = { x: 0, y: 0 };
let view = { w: 12, h: 8 }, ts = 32, cssW = 300, cssH = 200, dpr = 1;
const cv = $('cv'), ctx = cv.getContext('2d');
const inp = { left: false, right: false, jump: false };
let shake = 0;
const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

let hintsShown = new Set(), superSec = 0;
function startLevel(i) {
  cur = Math.max(0, Math.min(LEVELS.length - 1, i));
  if (!levelOpen(cur)) cur = nextLevelIndex();
  W = new BCore.World(LEVELS[cur]);
  fx.clear(); Render.resetChunks();
  paused = false; ended = false; shake = 0; hintsShown = new Set(); superSec = 0; hideHint();
  prog.plays++; saveProg();
  closeAll();
  $('g-title').textContent = LEVELS[cur].name.toUpperCase();
  showScreen('game');
  layout();
  snapCam();
  updateHud(true);
}

/* ── Раскладка: поле на весь экран; сверху показатели, снизу кнопки. view и cam — свободная часть между ними:
 *    в ней камера ведёт мяч, а под кнопками и за шапкой видно продолжение уровня. ── */
let padTop = 0;                         // высота занятого сверху, в клетках
function layout() {
  if (screen !== 'game' || !W) return;
  const play = $('play'), ctl = $('ctl');
  const w = play.clientWidth, h = play.clientHeight, land = w > h * 1.15;
  if (!w || !h) return;
  play.classList.toggle('land', land);
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches, keysOn = coarse || settings.keysAlways;
  ctl.classList.toggle('hide', !keysOn);
  ctl.classList.toggle('big', settings.bigKeys);
  ctl.classList.toggle('lefty', settings.lefty);
  const bottom = el => el.getBoundingClientRect().bottom - play.getBoundingClientRect().top;
  const rt = Math.round(land ? bottom(document.querySelector('#screen-game .ku-top')) : bottom($('hud')) + 6);
  const rb = keysOn ? Math.round(h - $('k-left').offsetTop + (land ? 14 : 30)) : 10;
  play.style.setProperty('--rt', rt + 'px'); play.style.setProperty('--rb', rb + 'px');
  const ah = h - rt - rb, L = W.L;
  // клетка: по ширине видно не меньше 10,5 клетки и по высоте — 7,2 (лёжа — вместе с местом за шапкой); невысокий уровень
  // на высоком экране — чуть крупнее, но по ширине остаётся не меньше 9,5 клетки (видно, что впереди)
  ts = Math.max(18, Math.min(60, w / 10.5, (land ? ah + rt - 10 : ah) / 7.2));
  if (L.h * ts < ah) ts = Math.max(ts, Math.min(60, ah / L.h, w / 9.5));
  cssW = w; cssH = h; padTop = rt / ts;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
  view = { w: cssW / ts, h: ah / ts };
  Render.setScale(ts, dpr);
  if (!land) $('g-sub').textContent = `УРОВЕНЬ ${cur + 1} / ${LEVELS.length}`;
  hudCache = '';
}
let layoutRaf = 0;
const queueLayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); };
window.addEventListener('resize', queueLayout);
if (window.ResizeObserver) new ResizeObserver(queueLayout).observe($('stage'));

function camTarget() {
  const L = W.L;
  let tx = W.x + W.vx * 0.32 - view.w / 2, ty = W.y - view.h * 0.55;
  if (W.gravT > 0) ty = W.y - view.h * 0.45;
  tx = L.w <= view.w ? (L.w - view.w) / 2 : Math.max(0, Math.min(L.w - view.w, tx));
  ty = L.h <= view.h ? (L.h - view.h) / 2 : Math.max(0, Math.min(L.h - view.h, ty));
  return [tx, ty];
}
function snapCam() { const [x, y] = camTarget(); cam.x = x; cam.y = y; }
// мяч не уходит за край кадра (отступ — полторы клетки, если вид позволяет)
function keepInView() {
  const L = W.L, m = Math.min(1.5, view.h * 0.3), mx = Math.min(2, view.w * 0.3);
  if (L.h > view.h) { cam.y = Math.min(cam.y, W.y - W.r - m + 0.6); cam.y = Math.max(cam.y, W.y + W.r + m - 0.6 - view.h); cam.y = Math.max(0, Math.min(L.h - view.h, cam.y)); }
  if (L.w > view.w) { cam.x = Math.min(cam.x, W.x - mx); cam.x = Math.max(cam.x, W.x + mx - view.w); cam.x = Math.max(0, Math.min(L.w - view.w, cam.x)); }
}

/* ── Цикл ── */
let lastT = 0, acc = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (t - lastT) / 1000)); lastT = t;
  if (screen !== 'game' || !W) return;
  const live = !paused && !ended && !anyOverlay() && !document.hidden;
  if (live) {
    acc += dt;
    let n = 0;
    while (acc >= P.dt && n < 40) { W.step(inp); acc -= P.dt; n++; if (W.events.length) handleEvents(); if (ended) break; }
    if (n >= 40) acc = 0;
  } else acc = 0;
  if (W.dead <= 0) {
    const [tx, ty] = camTarget(), k = 1 - Math.exp(-7 * dt);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
    keepInView();
  }
  if (live) checkHints();
  fx.update(live ? dt : 0);
  shake *= Math.exp(-9 * dt);
  draw(t / 1000);
  updateHud();
}
requestAnimationFrame(loop);

function draw(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const sx = shake > 0.01 ? (Math.random() - 0.5) * shake : 0, sy = shake > 0.01 ? (Math.random() - 0.5) * shake : 0;
  Render.frame(ctx, W, { x: cam.x + sx, y: cam.y + sy - padTop }, view.w, cssH / ts, now, fx);
}

/* ── Подсказки на ещё не пройденных уровнях: мяч рядом с местом подсказки — короткий тост ── */
// подсказка — плашка над кнопками (не закрывает ни их, ни показатели)
let hintTimer = 0;
function showHint(txt, kind, ms) {
  const el = $('hint'); el.textContent = txt; el.className = 'bn-hint show' + (kind ? ' ' + kind : '');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), ms || 3800);
}
function hideHint() { clearTimeout(hintTimer); $('hint').classList.remove('show'); }
function checkHints() {
  const hs = LEVELS[cur].hints;
  if (!hs || !settings.hints || levelDone(cur) || W.dead > 0) return;
  for (let k = 0; k < hs.length; k++) {
    if (hintsShown.has(k)) continue;
    const [hx, hy, txt] = hs[k];
    if (Math.abs(W.x - hx - 0.5) < 2.5 && Math.abs(W.y - hy - 0.5) < 3) { hintsShown.add(k); showHint(txt); break; }
  }
}

/* ── События мира ── */
function handleEvents() {
  const ev = W.events; W.events = [];
  for (const e of ev) {
    switch (e[0]) {
      case 'jump': sfx.jump(); break;
      case 'rjump': sfx.rjump(); break;
      case 'bounce': sfx.bounce(e[1]); break;
      case 'boing': sfx.boing(e[1]); break;
      case 'bump': sfx.bump(); break;
      case 'ring':
        sfx.ring(); buzz(15);
        fx.burst(e[1], e[2], '#ffd60a', 18, 4, 0.6); fx.text(e[1], e[2] - 0.6, '+100', '#ffd60a');
        popStat('hud-rings');
        break;
      case 'door':
        sfx.door(); { const d = W.L.door; Render.resetAround(d.c, d.r, d.c + d.w - 1, d.r + d.h - 1); }
        toast('Все кольца! Выход открыт', 'good', 1800);
        break;
      case 'check': sfx.check(); fx.burst(e[1], e[2], '#00e5ff', 14, 3, 0.6); toast('Контрольная точка', '', 1000); break;
      case 'life': sfx.life(); fx.burst(e[1], e[2], '#5b8cff', 16, 3, 0.7); fx.text(e[1], e[2] - 0.6, '+1 ♥', '#7fb6ff'); popStat('hud-lives'); break;
      case 'speed': sfx.power(); fx.burst(e[1], e[2], '#ffd60a', 14, 3, 0.5); toast('Ускорение!', 'gold', 1000); break;
      case 'grav': sfx.power(); fx.burst(e[1], e[2], '#c77dff', 14, 3, 0.5); toast('Антигравитация!', '', 1000); break;
      case 'super':
        sfx.superOn(); buzz(20); fx.burst(e[1], e[2], '#c77dff', 18, 4, 0.6); fx.burst(e[1], e[2], '#ffd60a', 10, 3, 0.5);
        toast('Супер-прыжок! 15 секунд', 'gold', 1300);
        break;
      case 'superEnd': sfx.powerEnd(); toast('Супер-прыжок кончился', '', 1100); break;
      case 'speedEnd': case 'gravEnd': sfx.powerEnd(); break;
      case 'norm': sfx.powerEnd(); fx.burst(e[1], e[2], '#00e5ff', 12, 3, 0.5); break;
      case 'grow': sfx.grow(); fx.burst(e[1], e[2], '#51f58b', 14, 3, 0.5); break;
      case 'shrink': sfx.shrink(); fx.burst(e[1], e[2], '#ff4dd2', 14, 3, 0.5); break;
      case 'nofit': sfx.nope(); toast('Здесь не хватит места большому мячу', 'bad', 1400); break;
      case 'splash': sfx.splash(); fx.burst(e[1], e[2], '#78c8ff', 10, 3, 0.45); break;
      case 'die':
        sfx.die(); buzz([40, 30, 60]); shake = calm() ? 0 : 0.35;
        fx.burst(e[1], e[2], '#ff5d7d', 30, 6, 0.9); fx.burst(e[1], e[2], '#fff2a8', 10, 4, 0.5);
        prog.pops++; saveProg();
        popStat('hud-lives');
        break;
      case 'respawn': snapCam(); break;
      case 'over': gameOver(); break;
      case 'win': levelWon(); break;
    }
  }
}
function popStat(id) { const b = $(id); if (!b) return; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }

/* ── HUD ── */
let hudCache = '';
function updateHud(force) {
  if (!W) return;
  const total = W.L.rings.length, lives = Math.max(0, W.lives);
  const tm = fmtT(W.time);
  const sj = Math.ceil(W.superT);
  // тиканье в последние 3 секунды супер-прыжка
  if (sj !== superSec) { if (sj > 0 && sj <= 3 && sj < superSec) sfx.superTick(); superSec = sj; }
  const key = [W.ringsLeft, lives, W.score, tm, Math.ceil(W.speedT), Math.ceil(W.gravT), sj].join('|');
  if (!force && key === hudCache) return;
  hudCache = key;
  $('hud-rings').textContent = `${total - W.ringsLeft}/${total}`;
  $('hud-lives').innerHTML = lives ? (classicArt() ? '<i class="bl"></i>' : '♥').repeat(lives) : '—';   // в оригинальной графике жизни — красные мячики
  $('hud-score').textContent = W.score;
  $('hud-time').textContent = tm;
  // в альбомной ориентации HUD прячется — коротко в подзаголовке
  if ($('play').classList.contains('land')) $('g-sub').textContent = `УР. ${cur + 1} · КОЛЬЦА ${total - W.ringsLeft}/${total} · ♥ ${lives} · ${W.score} · ${tm}`;
  let tm2 = '';
  if (W.superT > 0) tm2 += `<span class="sj${sj <= 3 ? ' low' : ''}" aria-label="Супер-прыжок: ${sj} с">⇑ СУПЕР ${sj}</span>`;
  if (W.speedT > 0) tm2 += `<span class="sp">⚡ ${Math.ceil(W.speedT)}</span>`;
  if (W.gravT > 0) tm2 += `<span class="gv">⇅ ${Math.ceil(W.gravT)}</span>`;
  $('timers').innerHTML = tm2;
  $('timers').classList.toggle('low', W.gravT > 0);
  $('k-jump').classList.toggle('inv', W.gravT > 0);
}

/* ── Конец уровня ── */
let starTimers = [], winLater = null;       // winLater — показать итог сейчас, не дожидаясь паузы после победы
function levelWon() {
  ended = true; releaseKeys();
  sfx.win(); buzz([30, 40, 30]);
  fx.burst(W.x, W.y, '#00e5ff', 30, 5, 1); fx.burst(W.x, W.y, '#ff4dd2', 20, 4, 1);
  const t = W.time, par = W.L.par, lives = Math.max(0, W.lives);
  const stars = W.deaths === 0 && t <= par ? 3 : W.deaths <= 1 ? 2 : 1;
  const bonus = 500 + lives * 100 + Math.max(0, Math.round((par - t) * 10));
  const score = W.score + bonus;
  const r = prog.levels[cur], prevSc = r ? r.sc : 0;
  const award = Math.max(0, score - Math.max(prevSc, sent[cur] || 0));   // повтор уровня — только за улучшение
  const newBest = !!r && r.t > 0 && t < r.t;
  const secretNew = !levelDone(LEVELS.length - 1) && !levelOpen(LEVELS.length - 1) && cur === LEVELS.length - 2;
  prog.levels[cur] = { s: Math.max(r ? r.s : 0, stars), t: r && r.t ? Math.min(r.t, t) : t, sc: Math.max(prevSc, score), d: r ? Math.min(r.d, W.deaths) : W.deaths };
  prog.total += award;
  saveProg();
  if (award > 0) { sent[cur] = Math.max(sent[cur] || 0, score); store.set(KEYS.sent, sent); }
  KuArcade.finish('win', { score, mode: 'уровень ' + (cur + 1) });
  const world = W, show = winLater = () => {
    if (winLater !== show) return;
    winLater = null;
    if (screen === 'game' && ended && W === world) showWin({ t, par, stars, score, award, newBest, best: prog.levels[cur].t, replay: !!r, secretNew });
  };
  setTimeout(show, 900);
}
function showWin(o) {
  const last = cur === LEVELS.length - 1, allDone = LEVELS.every((_, i) => levelDone(i));
  $('win-title').textContent = last && allDone ? 'ВСЕ УРОВНИ ПРОЙДЕНЫ!' : 'УРОВЕНЬ ПРОЙДЕН!';
  const st = $('win-stars').children;
  starTimers.forEach(clearTimeout); starTimers = [];
  for (let k = 0; k < 3; k++) { st[k].classList.remove('lit'); if (k < o.stars) starTimers.push(setTimeout(() => st[k].classList.add('lit'), 250 + k * 250)); }
  $('win-best').hidden = !o.newBest;
  $('win-score').textContent = '+' + o.award;
  $('win-level').textContent = lvTitle(cur);
  $('win-stats').innerHTML = statTiles([['Время', fmtT1(o.t)], ['Норматив', fmtT(o.par)], ['Кольца', `${W.L.rings.length}/${W.L.rings.length}`],
    ['Потери', W.deaths ? '−' + W.deaths + ' ♥' : '0'], ['Очки', o.score], ['Лучшее', fmtT1(o.best)]]);
  const note = $('win-note');
  note.hidden = !o.replay && !o.secretNew;
  note.textContent = o.secretNew ? '🔓 Открыт секретный уровень 11!' : 'Повтор: очки — только за улучшение результата';
  if (o.secretNew) toast('Открыт секретный уровень!', 'gold', 2200);
  $('win-next').hidden = last;
  $('win-again').className = 'ku-btn' + (last ? ' primary bn-wide' : '');
  open('ov-win');
}
// окна итога: «3 · Водные преграды»; показатели плитками — подпись сверху, значение в одну строку
const lvTitle = i => `${i + 1} · ${LEVELS[i].name}`;
const statTiles = rows => rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
function gameOver() {
  ended = true; releaseKeys();
  KuArcade.finish('loss', { score: W.score, mode: 'уровень ' + (cur + 1) });
  const total = W.L.rings.length;
  $('over-level').textContent = lvTitle(cur);
  $('over-sub').textContent = 'жизни кончились';
  $('over-stats').innerHTML = statTiles([['Кольца', `${total - W.ringsLeft}/${total}`], ['Время', fmtT(W.time)], ['Очки', W.score]]);
  setTimeout(() => { if (screen === 'game' && ended) open('ov-over'); }, 300);   // могли уже уйти в меню
}

/* ── Пауза ── */
function pause() {
  if (screen !== 'game' || !W || anyOverlay()) return;
  if (ended) { if (winLater) winLater(); else open(endOverlay()); return; }          // уровень окончен — снова окно итога
  paused = true; releaseKeys();
  $('pause-level').textContent = lvTitle(cur);
  $('pause-sub').textContent = `${fmtT(W.time)} · кольца ${W.L.rings.length - W.ringsLeft}/${W.L.rings.length}`;
  $('btn-pop').textContent = W.checkOn >= 0 ? '💥 К кристаллу (−1 ♥)' : '💥 На старт (−1 ♥)';
  $('btn-pop').disabled = W.dead > 0;
  open('ov-pause');
}
function resume() { paused = false; close('ov-pause'); }
function toMenu() { closeAll(); paused = false; ended = true; releaseKeys(); hideHint(); showScreen('menu'); }

/* ── Ввод: кнопки на экране (мультитач, можно вести палец с ◀ на ▶) и клавиатура ── */
const ptrs = new Map();                 // pointerId → 'left' | 'right' | 'jump'
function syncInp() {
  const v = new Set(ptrs.values());
  inp.left = v.has('left') || keys.left; inp.right = v.has('right') || keys.right; inp.jump = v.has('jump') || keys.jump;
  $('k-left').classList.toggle('on', inp.left); $('k-right').classList.toggle('on', inp.right); $('k-jump').classList.toggle('on', inp.jump);
}
const keys = { left: false, right: false, jump: false };
function releaseKeys() { ptrs.clear(); keys.left = keys.right = keys.jump = false; syncInp(); }
function dirAt(x, y) {
  for (const id of ['k-left', 'k-right']) {
    const r = $(id).getBoundingClientRect();
    if (x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 24 && y <= r.bottom + 24) return id === 'k-left' ? 'left' : 'right';
  }
  return null;
}
for (const id of ['k-left', 'k-right', 'k-jump']) {
  const el = $(id);
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); AudioSys.init();
    try { el.setPointerCapture(e.pointerId); } catch (x) {}
    ptrs.set(e.pointerId, id === 'k-jump' ? 'jump' : id === 'k-left' ? 'left' : 'right');
    syncInp();
  });
  el.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId) || ptrs.get(e.pointerId) === 'jump') return;
    const d = dirAt(e.clientX, e.clientY);
    if (d && d !== ptrs.get(e.pointerId)) { ptrs.set(e.pointerId, d); syncInp(); }
  });
  const up = e => { if (ptrs.delete(e.pointerId)) syncInp(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
const KMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyK: 'jump', KeyZ: 'jump' };
document.addEventListener('keydown', e => {
  if (document.querySelector('.ku-dialog')) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (isOpen('ov-rules')) { closeRules(); return; }
    if (isOpen('ov-settings')) { closeSettings(); return; }
    if (isOpen('ov-levels')) { closeLevels(); return; }
    if (isOpen('ov-over')) { if (e.code === 'Escape') toMenu(); return; }
    if (isOpen('ov-pause')) { resume(); return; }
    if (screen === 'game') pause();
    return;
  }
  if (screen !== 'game') return;
  if ((e.code === 'Enter' || e.code === 'Space') && isOpen('ov-win') && !e.repeat) { e.preventDefault(); ($('win-next').hidden ? $('win-again') : $('win-next')).click(); return; }
  if ((e.code === 'Enter' || e.code === 'Space') && isOpen('ov-over') && !e.repeat) { e.preventDefault(); $('over-retry').click(); return; }
  const k = KMAP[e.code];
  if (!k || anyOverlay()) return;
  e.preventDefault(); AudioSys.init();
  if (!keys[k]) { keys[k] = true; syncInp(); }
});
document.addEventListener('keyup', e => { const k = KMAP[e.code]; if (k && keys[k]) { keys[k] = false; syncInp(); } });
window.addEventListener('blur', () => releaseKeys());
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseKeys(); pause(); } });

/* ── Кнопки ── */
$('btn-play').onclick = () => { AudioSys.init(); startLevel(nextLevelIndex()); };
$('btn-levels').onclick = () => { AudioSys.init(); levelsFrom = null; renderLevels(); open('ov-levels'); };
function closeLevels() {
  close('ov-levels');
  const from = levelsFrom; levelsFrom = null;
  if (screen === 'game' && W) { if (ended) open(endOverlay()); else if (from === 'ov-pause') open('ov-pause'); }
}
$('levels-x').onclick = () => closeLevels();
$('btn-pause').onclick = () => { AudioSys.init(); pause(); };
$('btn-resume').onclick = () => resume();
$('btn-restart').onclick = () => startLevel(cur);
// «лопнуть» мяч, если он застрял: минус жизнь и возврат к последнему кристаллу
$('btn-pop').onclick = async () => {
  if (!W || ended || W.dead > 0) return;
  if (W.lives <= 1) {
    close('ov-pause');
    const yes = window.KuArcade && KuArcade.confirm ? await KuArcade.confirm('Это последняя жизнь — уровень придётся начать заново.', { title: 'ЛОПНУТЬ МЯЧ?', ok: 'Лопнуть', cancel: 'Отмена', danger: true }) : true;
    if (!yes) { open('ov-pause'); return; }
  }
  resume(); W.pop(); handleEvents();
};
$('btn-pause-levels').onclick = () => { close('ov-pause'); levelsFrom = 'ov-pause'; renderLevels(); open('ov-levels'); };
$('btn-quit').onclick = () => toMenu();
$('win-next').onclick = () => startLevel(cur + 1);
$('win-again').onclick = () => startLevel(cur);
$('win-levels').onclick = () => { close('ov-win'); levelsFrom = 'ov-win'; renderLevels(); open('ov-levels'); };
$('win-menu').onclick = () => toMenu();
$('over-retry').onclick = () => startLevel(cur);
$('over-levels').onclick = () => { close('ov-over'); levelsFrom = 'ov-over'; renderLevels(); open('ov-levels'); };
$('over-menu').onclick = () => toMenu();
let rulesFrom = null, settingsFrom = null;
function openRules(from) { rulesFrom = from; if (from) close(from); open('ov-rules'); }
function closeRules() { close('ov-rules'); if (rulesFrom) open(rulesFrom); rulesFrom = null; }
$('btn-rules').onclick = () => openRules(null);
$('btn-pause-rules').onclick = () => openRules('ov-pause');
$('rules-x').onclick = $('rules-ok').onclick = () => closeRules();
function renderSettings() {
  document.querySelectorAll('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
}
// графика — общий выбор платформы: оригинальная (телефонная игра) или неон; меняется на ходу
const classicArt = () => !window.KuTheme || KuTheme.art() !== 'neon';
function applyArt() {
  Render.setTheme(classicArt() ? 'classic' : 'neon');
  hudCache = ''; queueLayout();
}
window.addEventListener('ku-art', applyArt);
applyArt();
function openSettings(from) { settingsFrom = from; if (from) close(from); renderSettings(); open('ov-settings'); }
function closeSettings() { close('ov-settings'); if (settingsFrom) open(settingsFrom); settingsFrom = null; queueLayout(); }
$('btn-settings').onclick = () => openSettings(null);
$('btn-pause-settings').onclick = () => openSettings('ov-pause');
$('settings-x').onclick = $('settings-ok').onclick = () => closeSettings();
document.querySelectorAll('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked; saveSettings();
  if (el.dataset.opt === 'sound' && el.checked) { AudioSys.init(); sfx.ring(); }
  queueLayout();
}));
$('btn-reset').onclick = async () => {
  const yes = window.KuArcade && KuArcade.confirm ? await KuArcade.confirm('Звёзды, лучшие времена и открытые уровни будут удалены.', { title: 'СБРОСИТЬ?', ok: 'Сбросить', cancel: 'Отмена', danger: true }) : false;
  if (!yes) return;
  prog.levels = {}; prog.total = 0; prog.plays = 0; prog.pops = 0; saveProg();
  refreshMenu(); toast('Прогресс сброшен');
};

/* ── Старт ── */
showScreen('menu');

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  if (isOpen('ov-rules')) closeRules();
  else if (isOpen('ov-settings')) closeSettings();
  else if (isOpen('ov-levels')) closeLevels();
  else if (screen !== 'game') return false;
  else if (anyOverlay()) toMenu();                          // пауза или итог
  else { pause(); if (!anyOverlay()) toMenu(); }
  return true;
};
