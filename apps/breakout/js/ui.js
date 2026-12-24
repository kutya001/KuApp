'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АРКАНОИД — экраны, ввод, игровой цикл, прогресс, статистика,
 * достижения, настройки, звук, очки на платформу.
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const { World, LW, STEP, CAPS, CAP_ORDER, CAP_CLASSIC, clamp } = ACore;
const LEVELS = ALevels.LEVELS, WORLDS = ALevels.WORLDS;
const NLV = LEVELS.length;
const COARSE = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
const classicArt = () => !window.KuTheme || KuTheme.art() !== 'neon';           // оригинальная графика (автомат 80-х) или неон
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const fmt = n => Math.round(n).toLocaleString('ru-RU');
const fmtT = s => { s = Math.max(0, s); const m = Math.floor(s / 60), x = Math.floor(s % 60); return m + ':' + String(x).padStart(2, '0'); };
const fmtH = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} ч ${m} мин` : `${m} мин`; };

/* ── Хранилище: любая порча данных не ломает игру ── */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const int = (v, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 ? n : (d || 0); };
const KEYS = {
  prog: 'breakout_progress', set: 'breakout_settings', stats: 'breakout_stats', ach: 'breakout_ach', rec: 'breakout_records',
  endless: 'breakout_endless_best',                          // прежний ключ рекорда бесконечного режима — тот же
  oldDone: 'breakout_completed', oldStars: 'breakout_best'  // прогресс старой версии (16 секторов) — переносится
};

const settings = (() => {
  const o = asObj(store.get(KEYS.set, {})), s = { sound: true, vibro: true, shake: true, sens: 1, touch: 'rel' };
  for (const k of ['sound', 'vibro', 'shake']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (Number.isFinite(o.sens)) s.sens = clamp(Math.round(o.sens * 4) / 4, 0.5, 2.5);
  if (o.touch === 'rel' || o.touch === 'abs') s.touch = o.touch;
  return s;
})();
const saveSettings = () => store.set(KEYS.set, settings);

// прогресс кампании: lv[i] = { s: звёзды, sc: лучшие очки уровня, t: лучшее время }, open — до какого уровня открыто
function loadProgress() {
  const raw = store.get(KEYS.prog, null), out = { lv: {}, open: 0 };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const lv = asObj(raw.lv);
    for (const k in lv) {
      const i = Number(k);
      if (!Number.isInteger(i) || i < 0 || i >= NLV) continue;
      const r = asObj(lv[k]), s = int(r.s);
      if (s < 1) continue;
      out.lv[i] = { s: Math.min(3, s), sc: int(r.sc), t: Number.isFinite(r.t) && r.t > 0 ? r.t : 0 };
    }
    out.open = Math.min(NLV - 1, int(raw.open));
    return out;
  }
  // перенос старой версии: сектор N → уровень N с теми же звёздами; «открытые» секторы остаются открытыми
  const done = asObj(store.get(KEYS.oldDone, {})), stars = asObj(store.get(KEYS.oldStars, {}));
  for (let id = 1; id <= 16; id++) {
    if (done[id] !== true) continue;
    const s = int(stars[id]);
    if (s > 0) out.lv[id - 1] = { s: Math.min(3, s), sc: 0, t: 0 };
    out.open = Math.max(out.open, id - 1);
  }
  store.set(KEYS.prog, out);
  return out;
}
let prog = loadProgress();
const saveProgress = () => store.set(KEYS.prog, prog);
const levelDone = i => !!prog.lv[i];
const levelOpen = i => i === 0 || levelDone(i) || levelDone(i - 1) || i <= prog.open;
const totalStars = () => Object.values(prog.lv).reduce((a, r) => a + r.s, 0);
const campaignScore = () => Object.values(prog.lv).reduce((a, r) => a + r.sc, 0);
function nextLevelIndex() {
  for (let i = 0; i < NLV; i++) if (levelOpen(i) && !levelDone(i)) return i;
  return -1;
}

const rec = (() => {
  const o = asObj(store.get(KEYS.rec, {})), a = asObj(o.arcade), e = asObj(o.endless);
  return { arcade: { best: int(a.best), level: Math.min(NLV, int(a.level)) }, endless: { stage: int(e.stage) } };
})();
let endlessBest = int(store.get(KEYS.endless, 0));
const saveRecords = () => store.set(KEYS.rec, rec);

const STAT_KEYS = ['played', 'cleared', 'bricks', 'caps', 'enemies', 'bosses', 'lost', 'time', 'combo', 'mult', 'laser', 'chain', 'warps', 'runs'];
const stats = (() => {
  const o = asObj(store.get(KEYS.stats, {})), s = {};
  for (const k of STAT_KEYS) s[k] = Number.isFinite(o[k]) && o[k] >= 0 ? o[k] : 0;
  s.capsBy = {}; const cb = asObj(o.capsBy);
  for (const k of CAP_ORDER) s.capsBy[k] = int(cb[k]);
  return s;
})();
const saveStats = () => store.set(KEYS.stats, stats);

/* ── Достижения ── */
const ACH = [
  { id: 'first', icon: '🧱', title: 'Первый контакт', desc: 'Пройти первый уровень кампании' },
  { id: 'boss', icon: '👾', title: 'Охотник', desc: 'Победить босса' },
  { id: 'nodmg', icon: '🛡️', title: 'Без царапины', desc: 'Победить босса, не потеряв ни одной жизни' },
  { id: 'half', icon: '🏁', title: 'Полпути', desc: 'Пройти 16 уровней кампании' },
  { id: 'all', icon: '👑', title: 'Арканоид покорён', desc: 'Пройти все 32 уровня кампании' },
  { id: 'bosses', icon: '💀', title: 'Гроза боссов', desc: 'Победить в кампании всех четырёх боссов' },
  { id: 'stars48', icon: '⭐', title: 'Звездочёт', desc: 'Собрать 48 звёзд' },
  { id: 'stars96', icon: '🌟', title: 'Безупречно', desc: 'Собрать все 96 звёзд' },
  { id: 'chain', icon: '💥', title: 'Цепная реакция', desc: 'Одной цепочкой взрывов разбить 10 кирпичей' },
  { id: 'combo', icon: '🔥', title: 'Комбо ×5', desc: 'Разбить 12 кирпичей подряд и набрать множитель ×5' },
  { id: 'collector', icon: '🧲', title: 'Коллекционер', desc: 'Поймать все семь классических капсул: S C E D L B P' },
  { id: 'warp', icon: '🚪', title: 'Короткий путь', desc: 'Уйти с уровня через проход B' },
  { id: 'laser', icon: '🎯', title: 'Лазерное шоу', desc: 'Разбить лазером 250 кирпичей' },
  { id: 'bricks', icon: '🔨', title: 'Разрушитель', desc: 'Разбить 3000 кирпичей' },
  { id: 'arcade', icon: '🕹️', title: 'Аркадный ас', desc: 'Набрать 100 000 очков в «Аркаде»' },
  { id: 'endless', icon: '♾️', title: 'Марафонец', desc: 'Дойти до 10-го этапа в бесконечном режиме' }
];
let unlocked = (() => { const o = asObj(store.get(KEYS.ach, {})), u = {}; for (const a of ACH) if (Number.isFinite(o[a.id])) u[a.id] = o[a.id]; return u; })();
const achQueue = []; let achTimer = 0;
function nextAchToast() { const m = achQueue.shift(); if (!m) { achTimer = 0; return; } toast(m, 'gold', 2600); achTimer = setTimeout(nextAchToast, 2800); }
function unlock(id) {
  if (unlocked[id]) return;
  const a = ACH.find(x => x.id === id); if (!a) return;
  unlocked[id] = Date.now(); store.set(KEYS.ach, unlocked);
  sfx.ach(); buzz([40, 40, 80]);
  achQueue.push(`🏅 Достижение: ${a.title}`);
  if (!achTimer) nextAchToast();
}
function checkAch() {
  const done = Object.keys(prog.lv).length, st = totalStars();
  if (levelDone(0)) unlock('first');
  if (done >= 16) unlock('half');
  if (done >= NLV) unlock('all');
  if ([7, 15, 23, 31].every(levelDone)) unlock('bosses');
  if (st >= 48) unlock('stars48');
  if (st >= NLV * 3) unlock('stars96');
  if (stats.chain >= 10) unlock('chain');
  if (stats.mult >= 5) unlock('combo');
  if (CAP_CLASSIC.every(k => stats.capsBy[k] > 0)) unlock('collector');
  if (stats.warps > 0) unlock('warp');
  if (stats.laser >= 250) unlock('laser');
  if (stats.bricks >= 3000) unlock('bricks');
  if (rec.arcade.best >= 100000) unlock('arcade');
  if (rec.endless.stage >= 10) unlock('endless');
}

/* ── Звук: синтез Web Audio ── */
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
  noise(dur, vol, freq) {
    if (!settings.sound || !this.ctx) return;
    try {
      const c = this.ctx, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / n);
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = freq || 1200;
      s.buffer = b; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(c.destination); s.start();
    } catch (e) {}
  }
};
let lastWallSnd = 0;
const sfx = {
  paddle: () => AudioSys.tone(440, 'sine', 0.09, 0.16, 660),
  wall: () => { const n = performance.now(); if (n - lastWallSnd < 40) return; lastWallSnd = n; AudioSys.tone(240, 'triangle', 0.05, 0.08); },
  brick: k => { AudioSys.tone(330 + 40 * (k || 0), 'triangle', 0.08, 0.14); AudioSys.noise(0.06, 0.07, 3200); },
  crack: () => { AudioSys.tone(880, 'square', 0.05, 0.045, 560); AudioSys.noise(0.07, 0.08, 5000); },
  mega: () => AudioSys.tone(160, 'sawtooth', 0.09, 0.07, 70),
  net: () => { AudioSys.tone(200, 'triangle', 0.22, 0.14, 760); AudioSys.tone(400, 'sine', 0.2, 0.06, 1100, 0.04); },
  help: () => [784, 988, 784, 988].forEach((f, k) => AudioSys.tone(f, 'square', 0.07, 0.04, 0, k * 0.08)),
  powEnd: () => AudioSys.tone(620, 'square', 0.16, 0.04, 260),
  gold: () => { AudioSys.tone(1180, 'sine', 0.12, 0.07, 990); AudioSys.tone(1770, 'sine', 0.08, 0.03); },
  boom: () => { AudioSys.noise(0.35, 0.28, 900); AudioSys.tone(120, 'sawtooth', 0.3, 0.1, 40); },
  cap: () => [523, 659, 784].forEach((f, k) => AudioSys.tone(f, 'square', 0.08, 0.05, 0, k * 0.05)),
  laser: () => AudioSys.tone(980, 'square', 0.07, 0.035, 240),
  launch: () => AudioSys.tone(330, 'sine', 0.1, 0.1, 520),
  catch: () => AudioSys.tone(260, 'sine', 0.08, 0.1, 200),
  gate: () => AudioSys.tone(180, 'triangle', 0.25, 0.05, 300),
  enemy: () => { AudioSys.noise(0.12, 0.12, 2200); AudioSys.tone(700, 'square', 0.1, 0.04, 200); },
  charge: () => AudioSys.tone(150, 'sawtooth', 0.5, 0.05, 420),
  bossFire: () => AudioSys.tone(300, 'square', 0.14, 0.06, 120),
  bossHit: () => { AudioSys.tone(180, 'square', 0.12, 0.12, 90); AudioSys.noise(0.08, 0.12, 1500); },
  bossDie: () => { AudioSys.noise(0.9, 0.35, 700); [392, 330, 262, 196].forEach((f, k) => AudioSys.tone(f, 'sawtooth', 0.25, 0.07, 0, k * 0.12)); },
  lose: () => { AudioSys.noise(0.4, 0.2, 800); AudioSys.tone(220, 'sawtooth', 0.5, 0.09, 55); },
  extra: () => [523, 659, 784, 1047, 1319].forEach((f, k) => AudioSys.tone(f, 'triangle', 0.12, 0.08, 0, k * 0.06)),
  warp: () => AudioSys.tone(200, 'sine', 0.6, 0.12, 1600),
  win: () => [523, 659, 784, 1047].forEach((f, k) => AudioSys.tone(f, 'square', 0.18, 0.06, 0, k * 0.12)),
  over: () => [392, 330, 262, 196].forEach((f, k) => AudioSys.tone(f, 'triangle', 0.25, 0.08, 0, k * 0.15)),
  ach: () => [659, 784, 1046].forEach((f, k) => AudioSys.tone(f, 'sine', 0.12, 0.06, 0, k * 0.09)),
  click: () => AudioSys.tone(600, 'sine', 0.04, 0.04)
};
const buzz = ms => { if (!settings.vibro) return; try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch (e) {} };

/* ── Экраны и окна ── */
let screen = 'menu';
const OVERLAYS = ['ov-pause', 'ov-win', 'ov-over', 'ov-levels', 'ov-rules', 'ov-settings', 'ov-stats', 'ov-ach'];
const MODALS = ['ov-levels', 'ov-rules', 'ov-settings', 'ov-stats', 'ov-ach'];
const isOpen = id => $(id).classList.contains('open');
let returnTo = null;
// во время игры тост — сверху (внизу ракетка), в меню и над окнами итогов — снизу
function toast(m, kind, ms) { if (window.KuArcade) KuArcade.toast(m, ((kind || '') + (playing() ? ' top' : '')).trim(), ms); }
function openOv(id) { $(id).classList.add('open'); releaseKeys(); }
function closeOv(id) {
  $(id).classList.remove('open');
  if (MODALS.includes(id) && returnTo) { const r = returnTo; returnTo = null; openOv(r); }
}
function closeAll() { OVERLAYS.forEach(id => $(id).classList.remove('open')); returnTo = null; }
// модальное окно поверх паузы/итогов: после закрытия — обратно
function openModal(id) {
  const from = ['ov-pause', 'ov-win', 'ov-over'].find(isOpen) || null;
  if (from) $(from).classList.remove('open');
  returnTo = from;
  openOv(id);
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));

function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') refreshMenu();
}

/* ── Меню ── */
function refreshMenu() {
  const n = nextLevelIndex(), done = Object.keys(prog.lv).length, st = totalStars();
  $('best-campaign').textContent = n < 0 ? `Все уровни пройдены · ★ ${st}/${NLV * 3}` : (done || n > 0 ? 'Продолжить: ' : '') + `уровень ${n + 1} · ${LEVELS[n].name}`;
  $('best-levels').textContent = `★ ${st} / ${NLV * 3} · пройдено ${done} из ${NLV}`;
  $('best-arcade').textContent = 'Рекорд: ' + fmt(rec.arcade.best);
  $('best-endless').textContent = 'Рекорд: ' + fmt(endlessBest);
  const got = Object.keys(unlocked).length;
  $('menu-stats').textContent = `Пройдено уровней: ${done} из ${NLV} • Звёзд: ${st} • Достижений: ${got}/${ACH.length}`;
}
function renderLevels() {
  const nx = nextLevelIndex();
  let html = '';
  for (let w = 0; w < 4; w++) {
    const W0 = WORLDS[w], k = LEVELS.slice(w * 8, w * 8 + 8).filter((_, j) => levelDone(w * 8 + j)).length;
    html += `<div class="lv-world" style="--wc:${W0.accent}"><b>Мир ${w + 1} · ${classicArt() && W0.name2 || W0.name}</b><span>${k} / 8</span></div><div class="lv-grid">`;
    for (let i = w * 8; i < w * 8 + 8; i++) {
      const L = LEVELS[i], r = prog.lv[i], op = levelOpen(i);
      const st = r ? '★'.repeat(r.s) + '<s>' + '★'.repeat(3 - r.s) + '</s>' : '<s>★★★</s>';
      html += `<button class="lv${r ? ' done' : ''}${i === nx ? ' cur' : ''}${L.boss ? ' boss' : ''}" data-i="${i}" ${op ? '' : 'disabled'} aria-label="Уровень ${i + 1}: ${L.name}${op ? '' : ' — закрыт'}">` +
        `<canvas width="130" height="80" data-p="${i}"></canvas><span class="nm">${op ? i + 1 : '🔒'}</span><span class="st">${st}</span><small>${L.boss ? 'Босс: ' : ''}${L.name}</small></button>`;
    }
    html += '</div>';
  }
  $('levels-list').innerHTML = html;
  $$('#levels-list canvas[data-p]').forEach(c => { const i = +c.dataset.p; if (levelOpen(i)) (classicArt() ? Classic : Render).preview(c, LEVELS[i], levelDone(i)); });
  $('levels-count').textContent = `★ ${totalStars()} / ${NLV * 3}`;
}
$('levels-list').addEventListener('click', e => {
  const b = e.target.closest('.lv'); if (!b || b.disabled) return;
  AudioSys.init(); returnTo = null; closeAll();
  if (W && mode !== 'campaign' && !ended) endRun(false, true);
  startCampaign(+b.dataset.i);
});
