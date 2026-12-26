'use strict';
/* Настройки, сохранение незаконченной партии против компьютера, звук и вибрация. */
const $ = id => document.getElementById(id);
const SET_KEY = 'battleship_settings', SAVE_KEY = 'battleship_save';
const LEVELS = { easy: 'лёгкий', mid: 'обычный', hard: 'сложный' };
const readJson = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const writeJson = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const settings = (() => {
  const s = readJson(SET_KEY) || {}, on = (v, d) => typeof v === 'boolean' ? v : d;
  return { lvl: LEVELS[s.lvl] ? s.lvl : 'mid', snd: on(s.snd, true), vib: on(s.vib, true), calm: on(s.calm, false) };
})();
const saveSettings = () => writeJson(SET_KEY, settings);

/** Сторона из расстановки и отметок: попадания считаются заново. Годится и для сети: ships — только известные корабли. */
function restoreSide(ships, m, name) {
  const b = Sea.side(ships, name); b.m = Array.from(m, Number);
  for (const s of b.ships) s.hits = Sea.cells(s).filter(([x, y]) => b.m[y * Sea.N + x] === 2).length;
  return b;
}
const Save = {
  put(g) { writeJson(SAVE_KEY, { v: 1, lvl: g.lvl, turn: g.turn, sec: Math.round(g.sec), p: g.p.map(b => ({ f: b.ships.map(s => ({ x: s.x, y: s.y, l: s.l, v: s.v })), m: b.m.join(''), last: b.last, shots: b.shots, good: b.good })) }); },
  drop() { writeJson(SAVE_KEY, null); },
  /** Незаконченная партия или null. Испорченное сохранение не открывается. */
  get() {
    const s = readJson(SAVE_KEY);
    try {
      if (!s || s.v !== 1 || !LEVELS[s.lvl] || ![0, 1].includes(s.turn) || s.p.length !== 2) return null;
      const p = s.p.map((q, i) => {
        if (!Sea.valid(q.f) || !/^[0-3]{100}$/.test(q.m)) throw 0;
        const b = restoreSide(q.f, q.m, i ? 'Компьютер' : 'Вы'), cell = c => Array.isArray(c) && c.length === 2 && c.every(n => Number.isInteger(n) && n >= 0 && n < Sea.N);
        b.last = cell(q.last) ? q.last : null; b.shots = Math.max(0, q.shots | 0); b.good = Math.max(0, q.good | 0);
        if (b.ships.every(Sea.sunk)) throw 0;
        return b;
      });
      return { lvl: s.lvl, turn: s.turn, sec: Math.max(0, +s.sec || 0), p };
    } catch (e) { return null; }
  }
};

let actx = null;
/** shot — залп, miss — всплеск, hit — попадание, sunk — взрыв. */
function beep(k) {
  if (!settings.snd) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    const d = { shot: .12, sunk: .7, hit: .4, miss: .35 }[k], n = Math.round(actx.sampleRate * d), b = actx.createBuffer(1, n, actx.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = b; f.type = k === 'miss' ? 'bandpass' : 'lowpass'; f.frequency.value = { shot: 900, miss: 1400, hit: 420, sunk: 260 }[k]; g.gain.value = k === 'shot' ? .12 : .35;
    s.connect(f).connect(g).connect(actx.destination); s.start();
  } catch (e) {}
}
function buzz(v) { if (settings.vib && navigator.vibrate) try { navigator.vibrate(v); } catch (e) {} }
