'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Дино — темы, эпохи, день и ночь: цвета поля (без DOM — проверяются тестом на контраст).
 * Тема — палитра поля (земля, кактусы, птицы, фон); эпоха — яркость неона и оттенка неба;
 * ночь — небо темнеет, выходят луна и звёзды. Препятствия всегда ярче неба (контраст ≥ 3:1).
 * ═════════════════════════════════════════════════════════════════════════ */
const DinoTheme = (() => {
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const css = (c, a) => a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(+a).toFixed(3)})`;

  // цвета — из палитры набора ku-arcade; dino — цвет скина «Неон» в этой теме
  const THEMES = [
    { name: 'Неон',    ground: '#5b8cff', dino: '#51f58b', cactus: '#ff5d7d', bird: '#ffd60a', back: 'mountains' },
    { name: 'Рассвет', ground: '#ff4dd2', dino: '#ff9f43', cactus: '#51f58b', bird: '#00e5ff', back: 'sun' },
    { name: 'Кибер',   ground: '#c77dff', dino: '#00e5ff', cactus: '#ff4dd2', bird: '#ffd60a', back: 'city' },
    { name: 'Пламя',   ground: '#ff9f43', dino: '#ffd60a', cactus: '#51f58b', bird: '#c77dff', back: 'dunes' }
  ];
  const ERA = ['I', 'II', 'III', 'IV'];
  const RGB = THEMES.map(t => ({ ground: hex(t.ground), dino: hex(t.dino), cactus: hex(t.cactus), bird: hex(t.bird) }));

  // Небо: [верх, середина, горизонт]; днём — «неоновые сумерки» с оттенком темы, ночью — почти чёрное
  const DAY = [hex('#0a0e2a'), hex('#0e1334'), hex('#13183c')];
  const NIGHT = [hex('#020309'), hex('#04061a'), hex('#070a20')];
  function sky(ti, era, nightK) {
    const t = RGB[ti].ground;
    const day = [mix(DAY[0], t, 0.06 + 0.01 * era), mix(DAY[1], t, 0.09 + 0.015 * era), mix(DAY[2], t, 0.12 + 0.015 * era)];
    const night = [NIGHT[0], mix(NIGHT[1], t, 0.04), mix(NIGHT[2], t, 0.08 + 0.015 * era)];
    return day.map((c, i) => mix(c, night[i], nightK));
  }
  // Фоновые силуэты (горы, город…): тёмная заливка (небо, затемнённое на BACK_DARK) и тонкий контур
  // цвета земли с прозрачностью BACK_LINE — за препятствием фон не становится светлее
  const BACK_DARK = 0.35, BACK_LINE = 0.2;

  /* Палитра кадра: плавный переход от прошлой темы к текущей (k = 0…1), эпоха, ночь */
  function palette(ti, prevTi, k, era, nightK) {
    const a = RGB[prevTi], b = RGB[ti], m = key => k >= 1 ? b[key] : mix(a[key], b[key], k);
    const s0 = sky(prevTi, era, nightK), s1 = sky(ti, era, nightK);
    return {
      ground: m('ground'), dino: m('dino'), cactus: m('cactus'), bird: m('bird'),
      sky: k >= 1 ? s1 : s0.map((c, i) => mix(c, s1[i], k)),
      glow: 1 + era * 0.3 + nightK * 0.35,             // сила свечения: эпоха и ночь
      stars: 0.25 + 0.75 * nightK,
      back: k >= 1 ? THEMES[ti].back : null, backFrom: THEMES[prevTi].back, backK: k
    };
  }

  // относительная яркость и контраст (WCAG)
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  return { THEMES, ERA, RGB, sky, palette, mix, css, hex, lum, contrast, BACK_DARK, BACK_LINE };
})();
