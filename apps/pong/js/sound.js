'use strict';
/* ═══ Звук: короткие синтезированные звуки ═══ */
const AudioSys = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { this.ctx = null; }
  },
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
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = freq || 1200;
      s.buffer = b; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(c.destination); s.start();
    } catch (e) {}
  }
};
const sfx = {
  hit: (side, sp) => AudioSys.tone((side === 0 ? 560 : 420) + Math.min(400, sp * 0.35), 'square', 0.07, 0.06),
  // целлулоид: сухой щелчок о ракетку и о стол, глухая сетка
  paddle: sp => { AudioSys.tone(1150 + Math.min(500, sp * 40), 'triangle', 0.035, 0.12, 700); AudioSys.noise(0.03, 0.1, 3200); },
  table: () => { AudioSys.tone(1750, 'sine', 0.03, 0.08, 1300); AudioSys.noise(0.02, 0.05, 5000); },
  floor: () => AudioSys.tone(620, 'sine', 0.05, 0.05, 420),
  net: () => AudioSys.noise(0.12, 0.1, 700),
  retro: k => AudioSys.tone([459, 459, 226, 490][k], 'square', k === 3 ? 0.26 : k === 2 ? 0.03 : 0.09, 0.05),
  serve: () => AudioSys.tone(700, 'triangle', 0.08, 0.07, 980),
  wall: () => AudioSys.tone(240, 'triangle', 0.05, 0.05),
  win: () => { AudioSys.tone(800, 'sine', 0.1, 0.09, 1200); AudioSys.tone(1200, 'sine', 0.18, 0.08, 1600, 0.09); },
  lose: () => { AudioSys.tone(320, 'sawtooth', 0.22, 0.06, 140); },
  game: () => [523, 659, 784].forEach((f, i) => AudioSys.tone(f, 'square', 0.12, 0.05, 0, i * 0.09)),
  victory: () => [523, 659, 784, 1047, 1319].forEach((f, i) => AudioSys.tone(f, 'square', 0.16, 0.05, 0, i * 0.11)),
  defeat: () => { AudioSys.tone(300, 'sawtooth', 0.3, 0.06, 100); AudioSys.tone(200, 'sawtooth', 0.4, 0.06, 60, 0.22); },
  brick: () => { AudioSys.tone(800, 'square', 0.05, 0.05, 400); AudioSys.noise(0.1, 0.08, 1000); },
  power: () => { AudioSys.tone(400, 'sine', 0.1, 0.08, 800); AudioSys.tone(600, 'sine', 0.2, 0.08, 1200, 0.1); },
  ach: () => [659, 784, 1046].forEach((f, i) => AudioSys.tone(f, 'sine', 0.12, 0.06, 0, i * 0.09)),
  click: () => AudioSys.tone(900, 'sine', 0.04, 0.03)
};
const buzz = p => { if (!settings.vibro) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };

const ACH = [
  { id: 'first_win', icon: '🥇', title: 'Первая победа', desc: 'Выиграйте матч у ИИ (матч или турнир)' },
  { id: 'ace', icon: '🎯', title: 'Эйс', desc: 'Выиграйте очко прямо с подачи — соперник не коснулся мяча' },
  { id: 'rally30', icon: '🔁', title: 'Марафон', desc: 'Розыгрыш из 30 ударов и больше' },
  { id: 'speed', icon: '⚡', title: 'Скорость света', desc: 'Отбейте мяч на предельной скорости — 80 км/ч' },
  { id: 'curve', icon: '🌀', title: 'Крученый', desc: 'Выиграйте очко сильно закрученным мячом' },
  { id: 'deuce', icon: '⚖️', title: 'Больше-меньше', desc: 'Выиграйте у ИИ партию после 10:10' },
  { id: 'comeback', icon: '🔥', title: 'Камбэк', desc: 'Выиграйте у ИИ партию, уступая 5 очков и больше' },
  { id: 'shutout', icon: '🧹', title: 'Всухую', desc: 'Выиграйте у ИИ партию до 11 или 21, не отдав ни очка' },
  { id: 'pro', icon: '💪', title: 'Профи повержен', desc: 'Победите в матче ИИ «Профи» или сильнее' },
  { id: 'master', icon: '👑', title: 'Мастер повержен', desc: 'Победите ИИ «Мастер»' },
  { id: 'champ', icon: '🏆', title: 'Чемпион', desc: 'Выиграйте турнир — все 7 соперников' },
  { id: 'campaign', icon: '🎮', title: 'Кампания пройдена', desc: 'Пройдите все 10 уровней кампании' },
  { id: 'bricks', icon: '🧱', title: 'Разрушитель', desc: 'Разбейте 50 кирпичей' },
  { id: 'survivor', icon: '♾', title: 'Выживший', desc: 'Забейте 10 голов в выживании' },
  { id: 'tennis', icon: '🏓', title: 'За настоящим столом', desc: 'Выиграйте матч в настольный теннис' },
  { id: 'wall100', icon: '🧤', title: 'Стенка устала', desc: 'Наберите 100 очков у стенки' },
  { id: 'sniper', icon: '🎪', title: 'Три в ряд', desc: 'Попадите в мишень три раза подряд' },
  { id: 'marksman', icon: '🏹', title: 'Меткая рука', desc: 'Наберите 300 очков в «Мишенях»' },
  { id: 'items', icon: '🎁', title: 'Коллекционер', desc: 'Соберите 50 усилений в «Аркаде»' },
  { id: 'retro', icon: '📺', title: 'Как в первый раз', desc: 'Обыграйте ИИ в ретро-понг' },
  { id: 'friends', icon: '👥', title: 'Дружеский матч', desc: 'Сыграйте матч вдвоём' }
];
let unlocked = (() => { const o = asObj(store.get(KEYS.ach, {})), u = {}; for (const a of ACH) if (num(o[a.id]) > 0) u[a.id] = o[a.id]; return u; })();
const achQueue = [];
let achTimer = 0;
function unlock(id) {
  if (unlocked[id]) return;
  const a = ACH.find(x => x.id === id);
  if (!a) return;
  unlocked[id] = Date.now();
  store.set(KEYS.ach, unlocked);
  if (S) S.newAch.push(a);
  sfx.ach(); buzz([30, 40, 60]);
  if (S && (S.ended || S.world.score.over)) return;      // в конце матча — видно в окне итогов
  achQueue.push(`🏅 Достижение: ${a.title}`);
  if (!achTimer) nextAchToast();
}
function nextAchToast() {
  const m = achQueue.shift();
  if (!m) { achTimer = 0; return; }
  toast(m, 'gold', 2400);
  achTimer = setTimeout(nextAchToast, 2600);
}
