'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ОРИГИНАЛЬНАЯ ГРАФИКА: судоку на газетной странице. Данные цифры — печатные, свои — от руки
 * (ручкой или карандашом), пометки — мелко карандашом по своим местам. Оформление — css/original.css.
 * ═════════════════════════════════════════════════════════════ */
const isPaper = () => !window.KuTheme || KuTheme.art() === 'original';

/* Рукописные цифры: линии пера в рамке 100×140 (своя рука — без шрифтов и картинок) */
const PEN = ['',
  'M34 44C44 36 52 27 58 15C57 50 53 90 50 127',
  'M25 42C28 16 73 8 75 40C76 68 44 92 22 121C42 112 62 123 84 114',
  'M27 25C45 7 79 17 71 42C67 56 54 62 41 63C67 61 85 78 77 102C69 127 36 131 20 112',
  'M56 14C47 44 34 68 17 90C40 85 62 87 87 82M66 54C63 82 61 104 58 129',
  'M77 17C62 20 49 20 35 19C34 36 31 50 27 66C47 52 81 58 79 90C77 123 39 133 19 113',
  'M70 13C42 31 23 64 25 95C27 128 74 131 77 98C79 69 39 65 27 93',
  'M20 25C41 21 62 23 83 17C69 50 53 88 44 128M35 74C48 71 60 71 73 67',
  'M71 33C62 9 28 15 32 41C36 62 80 70 78 100C75 132 23 129 25 100C27 74 69 61 71 33Z',
  'M74 45C67 72 29 74 27 44C26 13 74 8 76 40C78 72 69 104 52 128'];
// одна цифра в клетке; лёгкий наклон зависит от клетки — как у живой руки
function penDigit(v, i) {
  const a = (i * 37 + v * 11) % 9 - 4, dx = (i * 13) % 5 - 2;
  return `<svg class="hw" viewBox="0 0 100 140" aria-hidden="true"><path d="${PEN[v]}" transform="translate(${dx} 0) rotate(${a} 50 70)"/></svg><span class="vh">${v}</span>`;
}
// пометки: каждая на своём месте (1 — слева сверху … 9 — справа снизу)
function penNotes(mask, hl, n) {
  const rows = n === 6 ? 2 : 3;
  let s = `<div class="nt pn"><svg viewBox="0 0 300 ${rows * 100}" aria-hidden="true">`;
  for (let d = 1; d <= n; d++) if (mask & (1 << d))
    s += `<path${d === hl ? ' class="on"' : ''} d="${PEN[d]}" transform="translate(${(d - 1) % 3 * 100 + 19} ${((d - 1) / 3 | 0) * 100 + 7}) scale(.62)"/>`;
  return s + '</svg></div>';
}

/* Цвета картинок версий и фигур «Пазла» */
const PAPER_TINTS = ['#f7ddd3', '#d8e7d0', '#f6ebbf', '#d3e2ee', '#e6daec', '#f3dfbd', '#cfe6e0', '#ead8c8', '#dfe0d4'];
const jigTint = k => isPaper() ? PAPER_TINTS[k] : JIG_TINTS[k];
const previewPalette = () => isPaper()
  ? { cell: '#fffdf5', alt: '#efe9d9', jig: k => PAPER_TINTS[k], diag: '#c9c2ae', win: '#cfc8b5', line: '#1b1812', cage: '#1b1812' }
  : { cell: 'rgba(255,255,255,.07)', alt: 'rgba(255,255,255,.14)', jig: k => JIG_TINTS[k].replace(/[\d.]+\)$/, '.32)'), diag: 'rgba(199,125,255,.45)', win: 'rgba(255,214,10,.32)', line: '#00e5ff', cage: '#ffd60a' };

/* Выпускные данные в шапке меню: сегодняшнее число */
function paperDate() {
  const el = $('np-date'); if (!el) return;
  const d = new Date(), day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
  el.innerHTML = `<span>№ ${day}</span><span>${d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '')}</span>`;
}
const applyPen = () => { document.documentElement.dataset.sdPen = settings.pen; };
applyPen(); paperDate();

/* Смена графики — сразу, в том числе посреди партии */
window.addEventListener('ku-art', () => {
  for (const k in previewCache) delete previewCache[k];
  if (isOpen('ov-new')) renderPicker();
  if (isOpen('ov-camp')) renderCamp();
  if (!G) return;
  htmlCache.fill(null);
  if (G.P.geo.v.jigsaw) cellEls.forEach((d, i) => d.style.setProperty('--rg', jigTint(G.P.geo.regions[i])));
  if (screen === 'game') { layout(); render(); }
});
