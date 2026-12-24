'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ЗМЕЙКА — интерфейс: экраны и окна, отрисовка поля, ввод,
 * звук, сохранение, статистика, достижения, отправка очков.
 * Логика игры — в SE (движок), данные игрока — в SD.
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const LEVELS = SE.LEVELS;
const MODE_NAMES = { campaign: 'Кампания', classic: 'Классика', endless: 'Бесконечный', timed: 'На время', vs: 'Против ИИ' };
const MODE_ICONS = { campaign: '🎮', classic: '📟', endless: '♾️', timed: '⏱️', vs: '🤖' };
const DIFF_NAMES = { easy: 'Легко', normal: 'Средне', hard: 'Сложно' };
const CAUSES = { wall: 'Змейка врезалась в стену', self: 'Змейка врезалась в себя', enemy: 'Врезалась в змейку соперника', head: 'Лобовое столкновение' };
const HIT = { wall: 'врезалась в стену', self: 'врезалась в себя', enemy: 'врезалась в соперника', head: 'столкнулась лбом' };
const fmtTime = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtClock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const mazeName = id => (SE.CLASSIC_MAZES.find(m => m.id === id) || SE.CLASSIC_MAZES[0]).name;

/* ── Хранилище: localStorage может быть недоступен (песочница, приватный режим) или испорчен ── */
const store = {
  get(k) { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const P = {
  completed: SD.normCompleted(store.get('snake_completed'), LEVELS.length),
  best: SD.normBest(store.get('snake_best')),
  settings: SD.normSettings(store.get('snake_settings'), SE.CLASSIC_MAZES.map(m => m.id), SE.VS_TARGETS),
  stats: SD.normStats(store.get('snake_stats')),
  ach: SD.normAch(store.get('snake_ach')),
  hist: SD.normHistory(store.get('snake_history')),
  paid: SD.normAwarded(store.get('snake_awarded')),     // уже начислено в рейтинг (сброс прогресса его не трогает)
  saveProgress() { store.set('snake_completed', this.completed); store.set('snake_best', this.best); },
  saveSettings() { store.set('snake_settings', this.settings); },
  saveStats() { store.set('snake_stats', this.stats); store.set('snake_history', this.hist); store.set('snake_ach', this.ach); }
};
const doneCount = () => LEVELS.filter(l => P.completed[l.id]).length;
const starsTotal = () => LEVELS.reduce((a, l) => a + (P.completed[l.id] || 0), 0);
const isUnlocked = i => i === 0 || !!P.completed[LEVELS[i - 1].id];
const vsWins = () => SD.DIFFS.reduce((a, d) => a + P.stats.m.vs.w[d], 0);

/* ── Звук (Web Audio; ноты планируются по часам аудио — без setTimeout) ── */
const Sound = {
  ctx: null,
  init() {
    if (!P.settings.sound) return;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  },
  tone(f, type, dur, vol, slide, delay) {
    const c = this.ctx;
    if (!c || !P.settings.sound) return;
    try {
      const t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  },
  noise(dur, vol) {
    const c = this.ctx;
    if (!c || !P.settings.sound) return;
    try {
      const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 800;
      g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      src.connect(f); f.connect(g); g.connect(c.destination); src.start();
    } catch (e) {}
  },
  eat() { this.tone(520, 'sine', .08, .3, 1040); },
  gold() { this.tone(700, 'sine', .1, .35, 1400); this.tone(1050, 'sine', .15, .25, 0, .08); },
  slow() { this.tone(620, 'triangle', .35, .25, 200); },
  shrink() { this.tone(520, 'square', .1, .12, 260); this.tone(380, 'square', .12, .1, 190, .1); },
  ghost() { this.tone(280, 'sine', .45, .25, 900); },
  bug(m) { this.tone(820 + m * 60, 'square', .06, .14); this.tone(1240 + m * 60, 'square', .08, .12, 0, .06); },
  bonus() { this.tone(1200, 'sine', .06, .1); this.tone(1600, 'sine', .06, .08, 0, .07); },
  turn() { this.tone(280, 'triangle', .04, .06); },
  tick() { this.tone(440, 'square', .07, .1); },
  go() { this.tone(880, 'square', .14, .13); },
  die() { this.noise(.6, .45); this.tone(120, 'sawtooth', .6, .4, 40); },
  crash() { this.noise(.35, .35); this.tone(160, 'sawtooth', .35, .3, 60); },
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 'square', .2, .2, 0, i * .12)); },
  lose() { [392, 330, 262].forEach((f, i) => this.tone(f, 'triangle', .25, .22, 0, i * .16)); },
  combo(m) { this.tone(440 + m * 110, 'sine', .09, .2); }
};
const buzz = p => { if (!P.settings.vib) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };

/* ── Очки на платформу: только прирост (см. SD.award*), одно место — конец партии/уровня ── */
function submitScore(award) {
  if (!(award > 0)) return;
  try {
    const api = window.parent && window.parent !== window && window.parent.PlatformAPI;
    if (api && api.gameplay) Promise.resolve(api.gameplay.submitScore('snake', award, SD.xpFor(award))).catch(() => {});
  } catch (e) {}
}
