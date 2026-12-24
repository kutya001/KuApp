'use strict';
/* ═══ Эффекты: всплывающие числа и частицы на одном холсте; рисуем, только пока есть что рисовать.
 * Каждый эффект живёт в своей «зоне» (прямоугольник кнопки тапа, карточки и т. п.), холст обрезается по ней:
 * числа и искры не залезают на счёт, доход в секунду, бонусы и строки энергии/званий. Числа появляются у точки
 * тапа, поднимаются недалеко и гаснут внутри круга; у одной кнопки — не больше FLOAT_MAX чисел сразу, следующие
 * тапы прибавляются к самому свежему («+сумма»). ═══ */
const FLOAT_MAX = 6;
const FX_FONT = "18px 'Russo One', 'Rubik', sans-serif";
const fx = { cv: $('fx'), ctx: null, dpr: 1, w: 0, h: 0, floats: [], parts: [], dirty: false, zones: new Map() };
fx.ctx = fx.cv.getContext('2d');
function fxResize() {
  fx.dpr = Math.min(2, window.devicePixelRatio || 1);
  fx.w = window.innerWidth; fx.h = window.innerHeight;
  fx.cv.width = Math.round(fx.w * fx.dpr); fx.cv.height = Math.round(fx.h * fx.dpr);
  fx.dirty = true;
  fx.zones.clear();
}
fxResize();
window.addEventListener('resize', () => { fxResize(); placeBubble(); placeToast(); });
// зона элемента; кэш на полсекунды — кнопка не двигается, а тапов бывает до 18 в секунду
function zoneOf(el) {
  const t = nowMs();
  let z = fx.zones.get(el);
  if (!z || t - z.at > 500) {
    const r = el.getBoundingClientRect();
    z = { x: r.left, y: r.top, w: r.width, h: r.height, at: t };
    fx.zones.set(el, z);
  }
  return z;
}
const ease = k => 1 - (1 - k) * (1 - k);
function fxFloat(x, y, gain, color, z) {
  let mine = 0, last = null;
  for (const f of fx.floats) if (f.z === z) { mine++; last = f; }
  if (mine >= FLOAT_MAX && last) {                       // слияние: «+сумма» вместо нового числа
    last.sum += gain; last.n++; last.text = '+' + F(last.sum);
    last.t = Math.min(last.t, last.life * 0.25);
    return last;
  }
  const top = z.y + 14, bottom = z.y + z.h - 14;          // полувысота текста ≈ 11 px + запас
  const y0 = Math.max(top, Math.min(bottom, y - 6));
  const rise = calm() ? 0 : Math.min(32, y0 - top);      // недалеко и не выше зоны
  const f = { x, y0, rise, t: 0, life: calm() ? 0.55 : 0.7, sum: gain, n: 1, text: '+' + F(gain), color: color || '#ffd60a', z };
  fx.floats.push(f);
  return f;
}
function fxBurst(x, y, n, color, z) {
  if (calm()) return;
  for (let i = 0; i < n && fx.parts.length < 160; i++) {
    const a = Math.random() * Math.PI * 2, v = 50 + Math.random() * 100;
    fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: 0, life: 0.35 + Math.random() * 0.25, r: 1.5 + Math.random() * 2, c: color || (Math.random() < 0.5 ? '#ffd60a' : '#00e5ff'), z });
  }
}
// положение числа: по горизонтали — внутри зоны с учётом ширины текста
function floatBox(f, w) {
  const k = Math.min(1, f.t / f.life), z = f.z;
  const x = Math.max(z.x + w / 2 + 2, Math.min(z.x + z.w - w / 2 - 2, f.x));
  return { x, y: f.y0 - f.rise * ease(k), k };
}
// прямоугольники видимых чисел (для тестов: не пересекают счёт и строки над/под кругом)
function fxFloatRects() {
  const c = fx.ctx;
  c.font = FX_FONT;
  return fx.floats.map(f => { const w = c.measureText(f.text).width, b = floatBox(f, w); return { x: b.x - w / 2 - 2, y: b.y - 12, w: w + 4, h: 24, n: f.n, z: f.z }; });
}
function fxDraw(dt) {
  const c = fx.ctx;
  if (!fx.floats.length && !fx.parts.length) {
    if (fx.dirty) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, fx.cv.width, fx.cv.height); fx.dirty = false; }
    return;
  }
  fx.dirty = true;
  c.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
  c.clearRect(0, 0, fx.w, fx.h);
  for (let i = fx.parts.length - 1; i >= 0; i--) {
    const p = fx.parts[i];
    p.t += dt;
    if (p.t >= p.life) { fx.parts.splice(i, 1); continue; }
    p.vy += 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  }
  for (let i = fx.floats.length - 1; i >= 0; i--) { const f = fx.floats[i]; f.t += dt; if (f.t >= f.life) fx.floats.splice(i, 1); }
  const zones = new Set();
  fx.parts.forEach(p => zones.add(p.z)); fx.floats.forEach(f => zones.add(f.z));
  c.font = FX_FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = 'rgba(4,6,22,.65)';
  for (const z of zones) {
    c.save();
    c.beginPath(); c.rect(z.x, z.y, z.w, z.h); c.clip();
    for (const p of fx.parts) {
      if (p.z !== z) continue;
      c.globalAlpha = 1 - p.t / p.life;
      c.fillStyle = p.c;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill();
    }
    for (const f of fx.floats) {
      if (f.z !== z) continue;
      const w = c.measureText(f.text).width, b = floatBox(f, w);
      c.globalAlpha = b.k < 0.1 ? b.k / 0.1 : 1 - Math.max(0, (b.k - 0.4) / 0.6);
      c.strokeText(f.text, b.x, b.y);
      c.fillStyle = f.color;
      c.fillText(f.text, b.x, b.y);
    }
    c.restore();
  }
  c.globalAlpha = 1;
}
