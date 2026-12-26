'use strict';
/* ═══ Темы ═══ */
const THEMES = {
  neon: { name: 'Как в KuApp', bg: ['#070b24', '#151038', '#0a2540'], panel: 'rgba(255,255,255,.06)', panelBorder: 'rgba(255,255,255,.13)', accent: '#00e5ff', accent2: '#ff4dd2', text: '#eef2ff', muted: '#8f9ac2' },
  sunset: { name: 'Закат', bg: ['#1c0d28', '#381028', '#200818'], panel: 'rgba(255,255,255,.07)', panelBorder: 'rgba(255,255,255,.14)', accent: '#ff9e00', accent2: '#ff0055', text: '#fff2f6', muted: '#b894a6' },
  ocean: { name: 'Океан', bg: ['#031b29', '#083248', '#041f38'], panel: 'rgba(255,255,255,.06)', panelBorder: 'rgba(255,255,255,.12)', accent: '#00f2fe', accent2: '#4facfe', text: '#e8f8ff', muted: '#84b4cc' },
  retro: { name: 'Ретро', bg: ['#0f380f', '#306230', '#154215'], panel: 'rgba(155,188,15,.12)', panelBorder: 'rgba(155,188,15,.25)', accent: '#9bbc0f', accent2: '#8bac0f', text: '#e0f8cf', muted: '#8bac0f' },
  candy: { name: 'Конфеты', bg: ['#241a2e', '#3d2a4e', '#5a3a63'], panel: 'rgba(255,255,255,.08)', panelBorder: 'rgba(255,255,255,.16)', accent: '#ff8fc7', accent2: '#8fd8ff', text: '#fdf2ff', muted: '#b8a3c7' }
};
let THEME = THEMES.neon;
function applyTheme(key) {
  if (!Object.prototype.hasOwnProperty.call(THEMES, key)) key = 'neon';
  settings.theme = key;
  if (KuTheme.art() === 'original') key = 'neon';                  // свои цвета — только для неоновой графики; выбор помнится
  THEME = THEMES[key];
  const r = document.documentElement.style;
  dirty = true;
  /* «Как в KuApp» берёт цвета темы платформы (themes.css); свои темы игры тёмные и живут на неоновом наборе */
  document.documentElement.dataset.theme = key === 'neon' ? KuTheme.get() : 'neon';
  if (key === 'neon') { ['bg1', 'bg2', 'bg3', 'panel', 'panel-border', 'accent', 'accent2', 'text', 'muted'].forEach(k => r.removeProperty('--' + k)); return; }
  r.setProperty('--bg1', THEME.bg[0]); r.setProperty('--bg2', THEME.bg[1]); r.setProperty('--bg3', THEME.bg[2]);
  r.setProperty('--panel', THEME.panel); r.setProperty('--panel-border', THEME.panelBorder);
  r.setProperty('--accent', THEME.accent); r.setProperty('--accent2', THEME.accent2);
  r.setProperty('--text', THEME.text); r.setProperty('--muted', THEME.muted);
}
/* тему выбрали прямо в игре — своя раскраска («Закат», «Океан»…) уступает ей, иначе выбор не был бы виден */
window.addEventListener('ku-theme', () => { applyTheme('neon'); saveSettings(); renderThemeGrid(); });

/* ═══ Звук и вибрация ═══ */
let audioCtx = null;
function tone(f, d, type, v, delay) {
  if (!settings.sound) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const c = audioCtx, o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + (delay || 0);
    o.type = type || 'square'; o.frequency.value = f;
    g.gain.setValueAtTime((v || 0.04) * settings.sfxVol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + d + 0.02);
  } catch (e) {}
}
const sfx = {
  click: () => tone(500, 0.04, 'sine', 0.03),
  reveal: k => tone(240 + Math.min(200, k * 6), 0.06, 'triangle', 0.035),
  flag: () => tone(440, 0.06, 'sine', 0.04),
  unflag: () => tone(330, 0.06, 'sine', 0.03),
  chord: () => [523, 659, 784].forEach((f, i) => tone(f, 0.08, 'square', 0.03, i * 0.04)),
  explode: () => { tone(120, 0.25, 'sawtooth', 0.08); tone(60, 0.35, 'square', 0.08, 0.03); },
  win: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.12, 'square', 0.05, i * 0.08)),
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, i * 0.09)),
  hint: () => [784, 988].forEach((f, i) => tone(f, 0.1, 'sine', 0.04, i * 0.07)),
  nope: () => tone(160, 0.12, 'square', 0.04)
};
const vib = p => { if (settings.vibration && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

/* ═══ Экраны и окна ═══ */
let screen = 'menu';
const OVERLAYS = ['ov-pause', 'ov-over', 'ov-custom', 'ov-stats', 'ov-ach', 'ov-history', 'ov-rules', 'ov-settings', 'ov-export'];
const isOpen = id => $('#' + id).classList.contains('open');
const anyOverlay = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog');
const openOv = id => { $('#' + id).classList.add('open'); cancelInput(); };
// окна поверх паузы возвращают в неё
let returnTo = null;
function closeOv(id) {
  $('#' + id).classList.remove('open');
  if (returnTo && id !== returnTo && !OVERLAYS.some(o => o !== id && isOpen(o))) { const r = returnTo; returnTo = null; if (screen === 'game' && G.state === 'paused') openOv(r); }
}
function showScreen(name) {
  screen = name;
  $('#screen-menu').classList.toggle('active', name === 'menu');
  $('#screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') { OVERLAYS.forEach(id => $('#' + id).classList.remove('open')); refreshMenu(); }
  else queueLayout();
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));
