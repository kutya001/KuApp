'use strict';
/* ═══ Хранилище ═══ */
const KEY = 'blockblast', KEY_SET = 'blockblast_settings', KEY_SAVE = 'blockblast_save';
function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
const int = (v, a, b, d) => Number.isInteger(v) && v >= a && v <= b ? v : d;
function loadData() {
  const d = load(KEY) || {}, o = { v: 1, best: int(d.best, 0, 1e9, 0), open: int(d.open, 0, LEVELS_N, 0), done: {}, daily: '', streak: 0, games: int(d.games, 0, 1e9, 0) };
  if (d.done && typeof d.done === 'object') for (let i = 0; i < LEVELS_N; i++) { const m = int(d.done[i], 1, 1e6, 0); if (m) o.done[i] = m; }
  if (/^\d{4}-\d\d-\d\d$/.test(d.daily)) { o.daily = d.daily; o.streak = int(d.streak, 0, 1e5, 0); }
  return o;
}
let data = loadData();
const settings = (() => { const s = load(KEY_SET) || {}; return { sound: s.sound !== false, vibro: s.vibro !== false, skin: s.skin === 'wood' ? 'wood' : 'blue' }; })();   // skin — поле в оригинальной графике
/* По одной незаконченной партии на режим */
function validSave(s, mode) {
  const arr = (a, n, max) => Array.isArray(a) && a.length === n && a.every(v => Number.isInteger(v) && v >= 0 && v <= max);
  if (!s || s.mode !== mode || !arr(s.b, 64, 7) || !arr(s.g, 64, 3) || !arr(s.got, 3, 1e4) || !Array.isArray(s.p) || s.p.length !== 3) return false;
  if (!s.p.some(Boolean) || !s.p.every(p => p === null || (p && SHAPES[p.s] && int(p.c, 1, 7, 0) && arr(p.g, SHAPES[p.s].m.length, 3)))) return false;
  if (!['score', 'combo', 'miss', 'maxCombo', 'lines', 'moves', 'target'].every(k => Number.isInteger(s[k]) && s[k] >= 0) || !Number.isInteger(s.r)) return false;
  if (mode === 'adv' && !(Number.isInteger(s.key) && s.key >= 0 && s.key < LEVELS_N)) return false;
  if (mode !== 'classic') { const L = levelSpec(s.key); s.need = L.need; s.target = L.score; }
  return !isStuck(s) && !goalDone(s);
}
function getSave(mode) { const all = load(KEY_SAVE) || {}; return validSave(all[mode], mode) ? all[mode] : null; }
function setSave(mode, st) { const all = load(KEY_SAVE) || {}; if (st) all[mode] = st; else delete all[mode]; store(KEY_SAVE, all); }
const today = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return today(d); };

/* ═══ Звук ═══ */
let ac = null;
function tone(f, dur, type, vol, f2, at) {
  if (!settings.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .02);
  } catch (e) {}
}
const SFX = {
  pick() { tone(420, .06, 'sine', .08, 560); }, put() { tone(190, .1, 'triangle', .22, 110); }, back() { tone(240, .12, 'sine', .08, 150); },
  clear(n, c) { const k = Math.min(8, n + c - 2); for (let i = 0; i < 3 + n; i++) tone(440 * Math.pow(2, (k + i * 4) / 12), .16, 'triangle', .13, 0, i * .05); },
  gem() { tone(1200, .18, 'sine', .1, 1800, .1); }, over() { [330, 277, 220, 165].forEach((f, i) => tone(f, .25, 'triangle', .14, 0, i * .14)); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .28, 'triangle', .15, 0, i * .1)); }
};
function buzz(p) { if (settings.vibro && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }
