'use strict';
/* ═══ Звук и вибрация ═══ */
const AudioSys = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  },
  tone(f, type, d, v, slide, delay) {
    if (!settings.sound || !this.ctx) return;
    try {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), n = this.ctx.currentTime + (delay || 0);
      o.type = type; o.connect(g); g.connect(this.ctx.destination);
      o.frequency.setValueAtTime(f, n);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, n + d);
      g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.01, n + d);
      o.start(n); o.stop(n + d + 0.02);
    } catch (e) {}
  },
  noise(d, v) {
    if (!settings.sound || !this.ctx) return;
    try {
      const sz = Math.floor(this.ctx.sampleRate * d), buf = this.ctx.createBuffer(1, sz, this.ctx.sampleRate), dt = buf.getChannelData(0);
      for (let i = 0; i < sz; i++) dt[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 800;
      g.gain.setValueAtTime(v, this.ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + d);
      src.connect(f); f.connect(g); g.connect(this.ctx.destination); src.start();
    } catch (e) {}
  }
};
const sfx = {
  select: () => AudioSys.tone(400, 'sine', 0.06, 0.15),
  pour: k => { AudioSys.tone(300, 'sine', 0.1 + 0.03 * k, 0.2, 520); AudioSys.noise(0.08, 0.12); },
  complete: () => { AudioSys.tone(523, 'sine', 0.1, 0.25); AudioSys.tone(659, 'sine', 0.1, 0.25, 0, 0.1); AudioSys.tone(784, 'sine', 0.15, 0.25, 0, 0.2); },
  error: () => AudioSys.tone(180, 'square', 0.15, 0.12),
  undo: () => AudioSys.tone(330, 'sine', 0.07, 0.12, 260),
  hint: () => { AudioSys.tone(660, 'sine', 0.08, 0.15); AudioSys.tone(880, 'sine', 0.1, 0.15, 0, 0.08); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => AudioSys.tone(f, 'square', 0.15, 0.18, 0, i * 0.1)),
  ach: () => [784, 988, 1175].forEach((f, i) => AudioSys.tone(f, 'triangle', 0.12, 0.16, 0, i * 0.08))
};
const vib = p => { if (settings.vibration && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

/* ═══ Экраны и окна ═══ */
let screen = 'menu', paused = false;
const OVERLAYS = ['ov-pause', 'ov-win', 'ov-levels', 'ov-free', 'ov-stats', 'ov-ach', 'ov-settings', 'ov-rules'];
const isOpen = id => $(id).classList.contains('open');
const anyOverlay = () => document.querySelector('.ku-overlay.open') !== null;
let returnTo = null;           // окно, в которое вернуться после правил/настроек из паузы
function openOv(id) {
  $(id).classList.add('open');
  const f = $(id).querySelector('.ku-btn.primary, [data-close], .ku-btn');
  if (f) setTimeout(() => { try { f.focus({ preventScroll: true }); } catch (e) {} }, 30);
}
function closeOv(id) {
  $(id).classList.remove('open');
  if ((id === 'ov-rules' || id === 'ov-settings') && returnTo) { const r = returnTo; returnTo = null; openOv(r); }
  if (id === 'ov-pause') { paused = false; }
}
function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') refreshMenu();
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => closeOv(b.closest('.ku-overlay').id)));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));

/* ═══ Сообщения под пробирками ═══ */
let msgTimer = 0, sticky = null;
function setMsg(text, kind, btn) {
  const el = $('msg');
  el.textContent = '';
  el.className = 'ws-msg' + (kind ? ' ' + kind : '');
  if (text) { const s = document.createElement('span'); s.textContent = text; el.appendChild(s); }
  if (btn) {
    const b = document.createElement('button');
    b.className = 'ku-btn sm ' + (btn.cls || 'gold'); b.textContent = btn.text; b.onclick = btn.fn;
    el.appendChild(b);
  }
  void el.offsetWidth; el.classList.add('pop');
}
// короткое сообщение (через ms вернётся «липкое», если оно есть)
function msg(text, kind, ms) {
  clearTimeout(msgTimer);
  setMsg(text, kind);
  msgTimer = setTimeout(() => sticky ? setMsg(sticky.text, sticky.kind, sticky.btn) : setMsg(''), ms || 2200);
}
function stickyMsg(text, kind, btn) { clearTimeout(msgTimer); sticky = text ? { text, kind, btn } : null; setMsg(text || '', kind, btn); }
