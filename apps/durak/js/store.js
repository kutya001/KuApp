'use strict';
/* Настройки, сохранение незаконченной партии против компьютера, звук и вибрация. */
const $ = id => document.getElementById(id);
const SET_KEY = 'durak_settings', SAVE_KEY = 'durak_save';
const LEVELS = { easy: 'лёгкий', mid: 'обычный', hard: 'сложный' }, BOTS = ['Тилек', 'Айпери', 'Данияр'];
const readJson = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const writeJson = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const settings = (() => {
  const s = readJson(SET_KEY) || {}, on = (v, d) => typeof v === 'boolean' ? v : d;
  return { lvl: LEVELS[s.lvl] ? s.lvl : 'mid', n: [2, 3, 4].includes(s.n) ? s.n : 2, tr: on(s.tr, false), bots: on(s.bots, true), snd: on(s.snd, true), vib: on(s.vib, true), calm: on(s.calm, false) };
})();
const saveSettings = () => writeJson(SET_KEY, settings);
const media = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => settings.calm || media.matches;

const Save = {
  put(g) { writeJson(SAVE_KEY, { v: 1, lvl: g.lvl, sec: Math.round(g.sec), F: g.F }); },
  drop() { writeJson(SAVE_KEY, null); },
  /** Незаконченная партия или null. Испорченное сохранение не открывается: все 36 карт должны быть на месте. */
  get() {
    try {
      const s = readJson(SAVE_KEY), F = s && s.F, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b; if (!s || s.v !== 1 || !LEVELS[s.lvl]) return null;
      const n = F.n, seat = v => int(v, 0, n - 1); if (!int(n, 2, 4) || F.ph !== 'play' || ![F.att, F.def, F.turn].every(seat) || F.att === F.def || ![F.hands, F.kn, F.pass].every(a => Array.isArray(a) && a.length === n)) return null;
      const all = [...F.hands.flat(), ...F.stock, ...F.bin, ...F.tbl.flat().filter(c => c !== null)]; if (all.length !== 36 || new Set(all).size !== 36 || !all.every(c => int(c, 0, 35)) || !int(F.trump, 0, 35) || F.stock.length && F.stock[F.stock.length - 1] !== F.trump) return null;
      if (!F.tbl.every(p => Array.isArray(p) && p.length === 2 && p[0] !== null) || !F.out.every(seat) || F.out.includes(F.turn) || ![5, 6].includes(F.max) || !int(F.lim, 1, 6) || F.kn.some((k, i) => !k.every(c => F.hands[i].includes(c)))) return null;
      const G = { ...Durak.copy(F), tr: F.tr === true, take: F.take === true, pass: F.pass.map(Boolean), disc: F.bin.length, bout: F.bout | 0, fool: null };
      return Durak.legal(G, G.turn).length ? { lvl: s.lvl, sec: Math.max(0, +s.sec || 0), F: G } : null;
    } catch (e) { return null; }
  }
};

let actx = null;
/** card — карта на стол, take — забрали, bin — в отбой, turn — ваш ход, win, lose. */
function beep(k) {
  if (!settings.snd) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); const t = actx.currentTime;
    const notes = { turn: [660], win: [523, 659, 784, 1047], lose: [392, 330, 262] }[k];
    if (notes) return notes.forEach((f, i) => { const o = actx.createOscillator(), g = actx.createGain(), a = t + i * .11; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(k === 'turn' ? .05 : .11, a + .01); g.gain.exponentialRampToValueAtTime(.001, a + .24); o.connect(g).connect(actx.destination); o.start(a); o.stop(a + .26); });
    const d = { card: .07, take: .22, bin: .26 }[k], n = Math.round(actx.sampleRate * d), b = actx.createBuffer(1, n, actx.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.2;
    const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = { card: 1900, take: 900, bin: 1300 }[k]; f.Q.value = .7; g.gain.value = .32; s.connect(f).connect(g).connect(actx.destination); s.start();
  } catch (e) {}
}
function buzz(v) { if (settings.vib && navigator.vibrate) try { navigator.vibrate(v); } catch (e) {} }
