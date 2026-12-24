'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * КуКрафт — творческий режим в духе Minecraft: только стройка, без выживания.
 * Чистый WebGL 1 без библиотек: мир из блоков 16×16×16-секциями, текстуры рисуются кодом.
 * Миры — в IndexedDB «kucraft» (сжатие RLE), настройки — localStorage «kucraft_settings».
 * ═════════════════════════════════════════════════════════════════════════ */

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const isCoarse = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();
const ico = n => '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"></use></svg>';   // значок из SVG-набора в начале <body>

/* ═════ Настройки ═════ */
const LS_SET = 'kucraft_settings';
const DEF = { dist: isCoarse ? 4 : 7, sens: 1, fov: 75, res: 1, time: 1, coords: false, sound: true, invY: false, touch: 0 };
function num(v, d, a, b, int) { v = Number(v); if (!Number.isFinite(v)) return d; v = clamp(v, a, b); return int ? Math.round(v) : v; }
function loadSet() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(LS_SET)); } catch (e) { s = null; }
  if (!s || typeof s !== 'object') s = {};
  return {
    dist: num(s.dist, DEF.dist, 2, 12, true), sens: num(s.sens, 1, .2, 3), fov: num(s.fov, 75, 50, 110, true),
    res: num(s.res, 1, 0, 2, true), time: num(s.time, 1, 0, 3, true), touch: num(s.touch, 0, 0, 2, true),
    coords: s.coords === true, sound: s.sound !== false, invY: s.invY === true
  };
}
const S = loadSet();
function saveSet() { try { localStorage.setItem(LS_SET, JSON.stringify(S)); } catch (e) {} }
