'use strict';
/* Настройки, рекорды, сохранение партии, звук и вибрация. */
const $ = id => document.getElementById(id);
const SET_KEY = 'spider_settings', SAVE_KEY = 'spider_save', STAT_KEY = 'spider_stats';
const LEVELS = { 1: '1 масть', 2: '2 масти', 4: '4 масти' };
const readJson = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const writeJson = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const settings = (() => {
  const s = readJson(SET_KEY) || {}, on = (v, d) => typeof v === 'boolean' ? v : d;
  return { n: LEVELS[s.n] ? +s.n : 1, snd: on(s.snd, true), vib: on(s.vib, true), calm: on(s.calm, false), four: on(s.four, false) };
})();
const saveSettings = () => writeJson(SET_KEY, settings);
const media = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => settings.calm || media.matches;
const clock = s => { s = Math.floor(s); const h = s / 3600 | 0, m = (s / 60 | 0) % 60, z = v => String(v).padStart(2, '0'); return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`; };

/** Рекорды по сложностям: { games, wins, score, steps, sec } — лучшие очки, наименьшие ходы и время из побед. */
const Stats = {
  get(n) {
    const a = readJson(STAT_KEY), s = a && a[n] || {}, num = v => Number.isFinite(v) && v > 0 ? Math.floor(v) : 0, games = num(s.games), wins = Math.min(num(s.wins), games);
    return wins ? { games, wins, score: num(s.score), steps: num(s.steps), sec: num(s.sec) } : { games, wins: 0, score: 0, steps: 0, sec: 0 };
  },
  /** Записать партию; ответ — какие рекорды побиты: { score, steps, sec }. В первой победе бить ещё нечего. */
  add(n, win, r) {
    const all = {}, s = Stats.get(n), hit = {}; for (const k in LEVELS) all[k] = Stats.get(k);
    s.games++;
    if (win) {
      const sec = Math.max(1, Math.floor(r.sec)), had = s.wins > 0; s.wins++;
      if (!had || r.score > s.score) { hit.score = had; s.score = r.score; }
      if (!had || r.steps < s.steps) { hit.steps = had; s.steps = r.steps; }
      if (!had || sec < s.sec) { hit.sec = had; s.sec = sec; }
    }
    all[n] = s; writeJson(STAT_KEY, all); return hit;
  }
};
const Save = {
  put(g) { writeJson(SAVE_KEY, { ...Spider.save(g.S), sec: Math.floor(g.sec) }); },
  drop() { writeJson(SAVE_KEY, null); },
  /** Незаконченная партия { S, sec } или null; испорченная запись не открывается. */
  get() { const o = readJson(SAVE_KEY), S = Spider.restore(o); return S ? { S, sec: Number.isFinite(o.sec) && o.sec > 0 ? Math.min(o.sec, 359999) : 0 } : null; }
};

let actx = null;
/** card — перенос, deal — раздача, back — отмена, no — нельзя, row — собран ряд, win — победа. */
function beep(k) {
  if (!settings.snd) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); const t = actx.currentTime;
    const notes = { row: [523, 659, 784], win: [523, 659, 784, 1047, 1319], no: [170] }[k];
    if (notes) return notes.forEach((f, i) => { const o = actx.createOscillator(), g = actx.createGain(), a = t + i * .1; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(k === 'no' ? .07 : .11, a + .01); g.gain.exponentialRampToValueAtTime(.001, a + .22); o.connect(g).connect(actx.destination); o.start(a); o.stop(a + .24); });
    const [d, hz, times] = { card: [.07, 1900, 1], back: [.09, 1200, 1], deal: [.06, 1700, 10] }[k], n = Math.round(actx.sampleRate * d), b = actx.createBuffer(1, n, actx.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.2;
    for (let i = 0; i < times; i++) { const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = .7; g.gain.value = times > 1 ? .18 : .32; s.connect(f).connect(g).connect(actx.destination); s.start(t + i * .045); }
  } catch (e) {}
}
function buzz(v) { if (settings.vib && navigator.vibrate) try { navigator.vibrate(v); } catch (e) {} }
