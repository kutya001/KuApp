'use strict';
/* ═══ Хранилище ═══ */
const KEY = 'mathcross', KEY_SET = 'mathcross_settings', KEY_SAVE = 'mathcross_save', MODES = ['classic', 'arcade', 'daily'];
function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
const int = (v, a, b, d) => Number.isInteger(v) && v >= a && v <= b ? v : d;
function loadData() {
  const d = load(KEY) || {}, o = { v: 1, diff: int(d.diff, 0, 3, 0), n: { classic: [0, 0, 0, 0], arcade: [0, 0, 0, 0] }, best: [0, 0, 0, 0], days: int(d.days, 0, 1e5, 0), daily: '', streak: 0 };
  for (const m of ['classic', 'arcade']) for (let i = 0; i < 4; i++) o.n[m][i] = int(d.n && d.n[m] && d.n[m][i], 0, 1e6, 0);
  for (let i = 0; i < 4; i++) o.best[i] = int(d.best && d.best[i], 0, 1e6, 0);
  if (/^\d{4}-\d\d-\d\d$/.test(d.daily)) { o.daily = d.daily; o.streak = int(d.streak, 0, 1e5, 0); }
  return o;
}
let data = loadData();
const settings = (() => { const s = load(KEY_SET) || {}; return { sound: s.sound !== false, vibro: s.vibro !== false }; })();
const today = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return today(d); };
const dayDiff = k => [2, 0, 1, 1, 2, 2, 3][new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8)).getDay()];      // вс, пн … сб
function getSave(m) {
  const s = (load(KEY_SAVE) || {})[m];
  if (!s || s.gen !== GEN || !DIFFS[s.diff] || !s.fill || typeof s.fill !== 'object') return null;
  if (m === 'daily' ? !/^\d{4}-\d\d-\d\d$/.test(s.key) : !(Number.isInteger(s.key) && s.key >= 0)) return null;
  return s;
}
function setSave(m, s) { const all = load(KEY_SAVE) || {}; if (s) all[m] = s; else delete all[m]; store(KEY_SAVE, all); }

/* ═══ Звук ═══ */
let ac = null;
function tone(f, dur, type, vol, at) {
  if (!settings.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .02);
  } catch (e) {}
}
const SFX = { tap() { tone(520, .05, 'sine', .08); }, put() { tone(300, .08, 'triangle', .18); }, off() { tone(220, .08, 'sine', .1); },
  ok() { [660, 880].forEach((f, i) => tone(f, .14, 'triangle', .13, i * .07)); }, bad() { [220, 175].forEach((f, i) => tone(f, .16, 'square', .05, i * .1)); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .28, 'triangle', .15, i * .1)); } };
function buzz(p) { if (settings.vibro && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }
