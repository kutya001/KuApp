'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Отрисовка: темы и фон, трубы, птицы (8 скинов рисуются кодом), эффекты.
 * Рисуем в единицах мира: масштаб = высота канваса / 640. Тело каждой птицы —
 * ровно эллипс хитбокса (36×27); клюв, хвост, хохолок — украшения, о трубы не бьются.
 * ═════════════════════════════════════════════════════════════════════════ */
const K = { cyan: '#00e5ff', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b', red: '#ff5d7d', blue: '#5b8cff',
  orange: '#ff9f43', pink: '#ff4dd2', text: '#eef2ff', muted: '#8f9ac2', ink: '#041018' };
// 6 тем по 10 очков; цвета — палитра набора ku-arcade (как фигуры Тетриса)
const THEMES = [
  { name: 'Ночь', far: 'hills', moon: '#dfe8ff', bg1: '#070b24', bg2: '#151038', pipe: K.green, cap: K.cyan, star: '#eef2ff' },
  { name: 'Рассвет', far: 'peaks', moon: '#ffb38a', bg1: '#140a2e', bg2: '#2b0e3d', pipe: K.pink, cap: K.purple },
  { name: 'Океан', far: 'hills', moon: '#9ff4ff', bg1: '#041430', bg2: '#0a2540', pipe: K.cyan, cap: K.blue },
  { name: 'Пламя', far: 'peaks', moon: '#ff9f43', bg1: '#1b0a1d', bg2: '#2d0d17', pipe: K.orange, cap: K.yellow },
  { name: 'Кибер', far: 'city', moon: '#c77dff', bg1: '#0c0a2c', bg2: '#1b1040', pipe: K.purple, cap: K.blue },
  { name: 'Неон', far: 'city', moon: '#ff4dd2', bg1: '#050a28', bg2: '#0f1238', pipe: K.blue, cap: K.pink }
];
THEMES.forEach(t => { t.star = t.star || t.pipe; });
const MAX_AHEAD = 320, GROW = 80;    // трубы видны не дальше этого перед птицей (одинаково на любом экране); GROW — выезд из-за края
const MIN_VIEW = 281;                // меньше этой ширины мира не показываем

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgba(h, a) { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; }
// roundRect с запасным путём (ctx.roundRect нет в Safari < 16)
function rrect(ctx, x, y, w, h, r) {
  if (!(w > 0 && h > 0)) return false;
  const m = Math.min(w, h) / 2;
  const [a, b, c, d] = (Array.isArray(r) ? r : [r, r, r, r]).map(v => Math.max(0, Math.min(v, m)));
  ctx.beginPath();
  ctx.moveTo(x + a, y);
  ctx.arcTo(x + w, y, x + w, y + h, b);
  ctx.arcTo(x + w, y + h, x, y + h, c);
  ctx.arcTo(x, y + h, x, y, d);
  ctx.arcTo(x, y, x + w, y, a);
  ctx.closePath();
  return true;
}

/* ─── Птицы ─── */
const BA = FE.BIRD_A, BB = FE.BIRD_B, TAU = Math.PI * 2;
function ell(ctx, x, y, rx, ry, rot, fill) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
// ореол и объём тела — готовые картинки: shadowBlur в каждом кадре дорог
const birdPics = new Map();
function haloPic(color) {
  let c = birdPics.get(color);
  if (!c) {
    c = document.createElement('canvas'); c.width = 136; c.height = 112;
    const g = c.getContext('2d'); g.translate(68, 56); g.scale(1, BB / BA + 0.09);
    const gr = g.createRadialGradient(0, 0, 26, 0, 0, 66);
    gr.addColorStop(0, rgba(color, 0.48)); gr.addColorStop(0.5, rgba(color, 0.2)); gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr; g.fillRect(-68, -72, 136, 144);
    birdPics.set(color, c);
  }
  return c;
}
function volumePic() {
  let c = birdPics.get('volume');
  if (!c) {
    const k = 5;
    c = document.createElement('canvas'); c.width = BA * 2 * k; c.height = BB * 2 * k;
    const g = c.getContext('2d'); g.translate(BA * k, BB * k); g.scale(k, k);
    g.beginPath(); g.ellipse(0, 0, BA, BB, 0, 0, TAU); g.clip();
    let gr = g.createRadialGradient(-3, -8, 4, 0, 0, 20);
    gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-BA, -BB, BA * 2, BB * 2);
    gr = g.createLinearGradient(0, -2, 0, BB);
    gr.addColorStop(0, 'rgba(10,8,40,0)'); gr.addColorStop(1, 'rgba(10,8,40,.42)'); g.fillStyle = gr; g.fillRect(-BA, -BB, BA * 2, BB * 2);
    birdPics.set('volume', c);
  }
  return c;
}
function body(ctx, fill, glow) {
  ctx.drawImage(haloPic(glow), -34, -28, 68, 56);
  ell(ctx, 0, 0, BA, BB, 0, fill);
  ctx.drawImage(volumePic(), -BA, -BB, BA * 2, BB * 2);
}
function clipBody(ctx) { ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, BA, BB, 0, 0, TAU); ctx.clip(); }
function eye(ctx, x, y, r, pupil, iris) {
  ell(ctx, x, y, r, r, 0, iris || '#fff');
  ell(ctx, x + r * 0.28, y, r * 0.47, r * 0.47, 0, pupil || K.ink);
  ell(ctx, x + r * 0.05, y - r * 0.35, r * 0.18, r * 0.18, 0, 'rgba(255,255,255,.9)');
}
function beak(ctx, color, len, top, bot) {
  ctx.beginPath(); ctx.moveTo(BA - 1.5, top == null ? -2.5 : top); ctx.lineTo(BA - 1.5 + len, 1); ctx.lineTo(BA - 1.5, bot == null ? 4.5 : bot); ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
}
function wingEll(ctx, w, color, x, y) { ell(ctx, x == null ? -4 : x, (y == null ? 2 : y) + w * 6, 10, 6, -0.3 + w * 0.15, color); }

const SKINS = [
  { id: 'neon', name: 'Неон', ach: '', hint: 'Есть с самого начала', draw(ctx, t, w) {
      body(ctx, K.yellow, K.yellow);
      wingEll(ctx, w, K.orange);
      ell(ctx, 2, 5, 9, 4.6, 0.2, 'rgba(255,255,255,.18)');
      eye(ctx, 8, -4, 5.6); beak(ctx, K.orange, 9);
    } },
  { id: 'snegir', feather: '#ff5d7d', name: 'Снегирь', ach: 'bronze', hint: '🥉 Бронза: 10 очков', draw(ctx, t, w) {
      body(ctx, '#56649a', K.red);
      clipBody(ctx); ell(ctx, 4, 7.5, 17, 10, 0, '#ff5d7d'); ell(ctx, 7, -11.5, 13, 7, 0.1, '#1a1f36'); ctx.restore();
      wingEll(ctx, w, '#2b3358');
      ell(ctx, -5, 1.5 + w * 6, 7, 1.5, -0.3 + w * 0.15, 'rgba(255,255,255,.75)');
      ell(ctx, 9, -3.5, 3.6, 3.6, 0, '#0b0d18'); ell(ctx, 9.6, -4.6, 1.1, 1.1, 0, '#fff');
      beak(ctx, '#1b2033', 6.5, -3, 4.5);
    } },
  { id: 'kolibri', feather: '#51f58b', name: 'Колибри', ach: 'silver', hint: '🥈 Серебро: 20 очков', draw(ctx, t, w) {
      ctx.beginPath(); ctx.moveTo(-15, -2); ctx.lineTo(-29, -8); ctx.lineTo(-23, 0); ctx.lineTo(-29, 7); ctx.lineTo(-15, 3); ctx.closePath();
      ctx.fillStyle = '#1f9e6b'; ctx.fill();
      const g = ctx.createLinearGradient(0, -BB, 0, BB); g.addColorStop(0, K.green); g.addColorStop(1, '#00a7c4');
      body(ctx, g, K.green);
      clipBody(ctx); ell(ctx, 11, 6, 8, 5.5, 0, K.pink); ctx.restore();
      const f = Math.sin(t * 40);           // крылья колибри мелькают
      for (const s of [f, -f * 0.6]) ell(ctx, -3, -7 + s * 7, 12, 4, -0.7 + s * 0.35, 'rgba(210,255,245,.5)');
      eye(ctx, 9, -4, 4.6);
      ctx.strokeStyle = '#1d2540'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(16.5, -0.5); ctx.lineTo(35, 1.2); ctx.stroke();
    } },
  { id: 'phoenix', feather: '#ff9f43', name: 'Феникс', ach: 'gold', hint: '🥇 Золото: 30 очков', draw(ctx, t, w) {
      const cols = [K.yellow, K.orange, K.red];
      for (let j = 2; j >= 0; j--) {
        const len = 15 + 7 * j + Math.sin(t * 17 + j * 1.7) * 3, sp = (j - 1) * 5, tip = Math.sin(t * 13 + j) * 2.5;
        ctx.beginPath(); ctx.moveTo(-12, sp * 0.4 - 4);
        ctx.quadraticCurveTo(-12 - len * 0.6, sp - 8, -12 - len, sp + tip);
        ctx.quadraticCurveTo(-12 - len * 0.6, sp + 8, -12, sp * 0.4 + 4);
        ctx.globalAlpha *= 0.85; ctx.fillStyle = cols[j]; ctx.fill(); ctx.globalAlpha /= 0.85;
      }
      for (let j = 0; j < 3; j++) {
        const x = -3 + j * 5, h = 18 + Math.sin(t * 15 + j * 2) * 2 - j;
        ctx.beginPath(); ctx.moveTo(x - 2.5, -11); ctx.quadraticCurveTo(x - 1, -h + 3, x + 1, -h); ctx.quadraticCurveTo(x + 2, -h + 5, x + 3, -11); ctx.closePath();
        ctx.fillStyle = j === 1 ? K.yellow : K.orange; ctx.fill();
      }
      const g = ctx.createRadialGradient(5, -5, 2, 0, 0, BA); g.addColorStop(0, K.yellow); g.addColorStop(0.5, K.orange); g.addColorStop(1, '#ff3d5a');
      body(ctx, g, K.orange);
      wingEll(ctx, w, '#ff4f3a');
      ell(ctx, -4, 0.5 + w * 6, 6.5, 2.2, -0.3 + w * 0.15, 'rgba(255,214,10,.8)');
      eye(ctx, 8, -4, 5, '#3a0a00'); beak(ctx, K.yellow, 9);
    } },
  { id: 'crystal', feather: '#7df3ff', name: 'Кристалл', ach: 'platinum', hint: '💎 Платина: 40 очков', draw(ctx, t, w) {
      const g = ctx.createLinearGradient(-BA, -BB, BA, BB); g.addColorStop(0, '#effdff'); g.addColorStop(0.45, '#7df3ff'); g.addColorStop(1, K.blue);
      body(ctx, g, K.cyan);
      clipBody(ctx);
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1;
      const pts = [0, 55, 115, 175, 235, 300].map(d => [BA * Math.cos(d * Math.PI / 180), BB * Math.sin(d * Math.PI / 180)]);
      ctx.beginPath();
      for (const [x, y] of pts) { ctx.moveTo(2, -1); ctx.lineTo(x, y); }
      ctx.moveTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[3][0], pts[3][1]); ctx.lineTo(pts[5][0], pts[5][1]);
      ctx.stroke(); ctx.restore();
      ctx.beginPath(); ctx.moveTo(-13, 1 + w * 5); ctx.lineTo(-3, -6 + w * 6); ctx.lineTo(4, 2 + w * 5); ctx.lineTo(-5, 8 + w * 4); ctx.closePath();
      ctx.fillStyle = 'rgba(205,250,255,.85)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, -9); ctx.lineTo(12.6, -4); ctx.lineTo(9, 0.5); ctx.lineTo(5.4, -4); ctx.closePath(); ctx.fillStyle = '#0b1a40'; ctx.fill();
      ell(ctx, 8.4, -6, 1, 1, 0, '#fff');
      beak(ctx, '#e3fcff', 8);
      const s = 2.6 + Math.sin(t * 5) * 1.2;   // искра
      ctx.fillStyle = '#fff'; ctx.beginPath();
      ctx.moveTo(-7, -8 - s); ctx.lineTo(-6.2, -8.8); ctx.lineTo(-7 + s, -8); ctx.lineTo(-6.2, -7.2); ctx.lineTo(-7, -8 + s); ctx.lineTo(-7.8, -7.2); ctx.lineTo(-7 - s, -8); ctx.lineTo(-7.8, -8.8);
      ctx.closePath(); ctx.fill();
    } },
  { id: 'ghost', feather: '#c77dff', name: 'Призрак', ach: 'hard10', hint: '🔥 10 очков в Хардкоре', draw(ctx, t, w) {
      for (let j = 0; j < 3; j++) ell(ctx, -16 - j * 6, 5 + Math.sin(t * 6 + j) * 2.5, 6 - j * 1.4, 4.5 - j, 0, `rgba(225,215,255,${0.55 - j * 0.15})`);
      body(ctx, 'rgba(236,230,255,.92)', K.purple);
      wingEll(ctx, w * 0.6, 'rgba(199,125,255,.42)');
      ell(ctx, 8.5, -4, 3, 4.6, 0, '#2a1840'); ell(ctx, 14, -3.5, 2.2, 3.8, 0, '#2a1840');
      ell(ctx, 12.5, 5, 1.9, 1.9, 0, '#2a1840');
    } },
  { id: 'owl', feather: '#b9844f', name: 'Сова', ach: 'daily5', hint: '🗓️ Испытание дня в 5 разных дней', draw(ctx, t, w) {
      ctx.fillStyle = '#7d5230';
      ctx.beginPath(); ctx.moveTo(1, -10); ctx.lineTo(3, -21); ctx.lineTo(8, -11.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8, -11.5); ctx.lineTo(13, -19); ctx.lineTo(14, -8.5); ctx.closePath(); ctx.fill();
      body(ctx, '#b9844f', K.orange);
      clipBody(ctx); ell(ctx, 2, 8, 14, 8.5, 0, '#ecd2a4');
      ctx.strokeStyle = '#9b6b3c'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (const [x, y] of [[-4, 6], [2, 9], [8, 6]]) { ctx.moveTo(x - 2, y - 1.5); ctx.lineTo(x, y); ctx.lineTo(x + 2, y - 1.5); }
      ctx.stroke(); ctx.restore();
      wingEll(ctx, w, '#8f6236', -6, 2);
      ell(ctx, 10.5, -2.5, 9, 8, 0, '#f3dfb8');
      eye(ctx, 7, -3, 4.2, '#1a1206', K.yellow); eye(ctx, 13.8, -3, 4.2, '#1a1206', K.yellow);
      ctx.beginPath(); ctx.moveTo(9.4, 1.5); ctx.lineTo(11.2, 6.5); ctx.lineTo(13, 1.5); ctx.closePath(); ctx.fillStyle = '#e0a030'; ctx.fill();
    } },
  { id: 'robot', feather: '#8fa4c8', name: 'Робот', ach: 'clean50', hint: '🤖 50 чистых подряд в Тренировке', draw(ctx, t, w) {
      ctx.strokeStyle = '#8fa4c8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(-1, -21); ctx.stroke();
      const on = Math.sin(t * 6) > 0;
      ctx.shadowColor = K.red; ctx.shadowBlur = on ? 10 : 0; ell(ctx, -1, -22.5, 2.7, 2.7, 0, on ? K.red : '#6a1828'); ctx.shadowBlur = 0;
      const g = ctx.createLinearGradient(0, -BB, 0, BB); g.addColorStop(0, '#d3ddf3'); g.addColorStop(1, '#58698f');
      body(ctx, g, K.blue);
      clipBody(ctx); ctx.strokeStyle = 'rgba(4,16,24,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-3, -BB); ctx.lineTo(-3, BB); ctx.moveTo(-BA, 5); ctx.lineTo(BA, 5); ctx.stroke(); ctx.restore();
      for (const [x, y] of [[-9, -6], [-9, 9], [3, 9.5], [-12, 1]]) ell(ctx, x, y, 1.1, 1.1, 0, '#eef3ff');
      ctx.fillStyle = '#5a6c96';
      if (rrect(ctx, -14, -2 + w * 5, 13, 7, 2)) ctx.fill();
      ctx.shadowColor = K.cyan; ctx.shadowBlur = 8; ctx.fillStyle = K.cyan;
      if (rrect(ctx, 4, -9, 14, 8, 3)) ctx.fill();
      ctx.shadowBlur = 0; ell(ctx, 6.5 + (Math.sin(t * 4) + 1) * 4.5, -5, 1.5, 1.5, 0, '#fff');
      ctx.beginPath(); ctx.moveTo(16.5, -1.5); ctx.lineTo(23, -0.5); ctx.lineTo(23, 3); ctx.lineTo(16.5, 4); ctx.closePath(); ctx.fillStyle = '#8392b6'; ctx.fill();
    } }
];
const skinById = id => SKINS.find(s => s.id === id) || SKINS[0];
// stretch — лёгкое вытягивание при взмахе (−1…1, до 6 %)
function drawBird(ctx, skin, x, y, rot, t, wing, alpha, stretch) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  if (stretch) ctx.scale(1 + 0.06 * stretch, 1 - 0.06 * stretch);
  if (alpha < 1) ctx.globalAlpha = alpha;
  if (ORIG) drawBirdOrig(ctx, skin, wing); else skin.draw(ctx, t, wing);
  ctx.restore();
}
// отдельная картинка птицы (меню, окно «Птицы»); bob — смещение по вертикали в единицах
function drawBirdCard(cv, skin, t, wing, zoom, bob) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth || 96, h = cv.clientHeight || 62;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  // хвост Феникса до −41, клюв Колибри до +35, хохолок/антенна до −25 — всё помещается
  const z = zoom || Math.min(w / 72, h / 52), s = dpr * z;
  ctx.setTransform(s, 0, 0, s, cv.width / 2 + 3 * s, cv.height / 2 + (1 + (bob || 0)) * s);
  if (ORIG) ctx.translate(skin.id === 'kolibri' ? -3 : 0, 1);
  drawBird(ctx, skin, 0, 0, 0, t, wing, 1);
}
