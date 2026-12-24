'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * РУССКИЙ БИЛЬЯРД — свободная и московская (комбинированная) пирамида
 *
 * Физика: шар — твёрдое тело (скорость v и вектор угловой скорости ω, мм/с и рад/с).
 *  • Сукно: пока точка касания проскальзывает — трение скольжения μ=0.2 (оно и делает
 *    накат/оттяжку: вращение «догоняет» шар), затем качение с сопротивлением μ=0.011;
 *    вращение вокруг вертикали (боковой винт) гаснет отдельно.
 *  • Шар–шар: удар с восстановлением 0.95 и трением в точке контакта μ=0.06 — отброс
 *    прицельного при резке и при винте, передача вращения. Момент касания уточняется
 *    внутри шага (откат по скоростям), поэтому угол разлёта точный.
 *  • Борт: нос резины на высоте 64 % диаметра, выше центра шара; упругость падает
 *    с силой удара, трение о резину меняет угол отскока при винте.
 *  • Лузы по стандарту: створ угловых 73 мм, средних 83 мм (шар 68 мм), губки скруглены,
 *    стенки расходятся вглубь; шар падает, когда центр ушёл за кромку плиты сразу за створом.
 *    Вошедший неточно бьётся о губки и может выскочить.
 * Детерминизм: фиксированный шаг 1/1200 с и только + − × ÷ √ в шаге — у соперника по сети
 * удар проигрывается так же, как у ударившего.
 * ═════════════════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
};
function toast(msg, kind) { if (window.KuArcade) KuArcade.toast(msg, kind); }

// === ЦВЕТ ===
const hexRgb = h => { const n = parseInt(h.replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// === НАСТРОЙКИ: сукно, номера, траектория (обычная / полная до остановки + глубина), удар кнопкой, 2D/3D ===
const themes = [
  { name: 'Классика (зелёное)', cloth: '#0f6a38' },
  { name: 'Турнир (синее)',     cloth: '#1c4f8d' },
  { name: 'Бирюза',             cloth: '#0d6763' },
  { name: 'Бордо',              cloth: '#73202b' },
  { name: 'Графит',             cloth: '#3a424d' },
  { name: 'Шоколад',            cloth: '#5c3b25' }
];
const DEPTHS = [1, 2, 3, 4, 5, 99];        // глубина полной траектории: «поколений» шаров (99 — все)
// Виды пирамиды: «Свободная» — битком может быть любой шар; «Московская» (официально «Комбинированная») —
// биток только жёлтый, после свояка — шар себе на полку и удар с руки из дома
const KINDS = { free: 'Свободная', moscow: 'Московская' };
const prefs = { theme: 0, numbers: true, traj: 'short', depth: 2, shootBtn: true, view3d: false, kind: 'free', loupe: true, tip: 0, level: 1 };
try {
  const s = JSON.parse(store.get('billiard_prefs') || '{}') || {};
  if (s.numbers === false) prefs.numbers = false;
  // v2 — реалистичные цвета сукна; выбор из старой неоновой палитры сбрасываем на зелёное
  if (s.v === 2 && s.theme >= 0 && s.theme < themes.length) prefs.theme = s.theme | 0;
  if (s.traj === true || s.traj === 'full') prefs.traj = 'full';      // старое «Полная траектория: да»
  if (DEPTHS.includes(s.depth)) prefs.depth = s.depth;
  if (s.shootBtn === false) prefs.shootBtn = false;
  if (s.view3d === true) prefs.view3d = true;
  if (s.kind === 'moscow') prefs.kind = 'moscow';
  if ([1, 2, 3].includes(s.level)) prefs.level = s.level;
  if (s.loupe === false) prefs.loupe = false;
  if (s.tip > 0 && s.tip < 100) prefs.tip = s.tip | 0;
} catch (e) {}
let currentThemeIndex = prefs.theme;
let showNumbers = prefs.numbers;
let trajMode = prefs.traj;                 // 'short' — линии прицела, 'full' — весь удар до остановки шаров
let trajDepth = prefs.depth;
let shootByButton = prefs.shootBtn;        // сила задаётся заранее, удар — кнопкой «Ударить»
let view3d = prefs.view3d;
let menuKind = prefs.kind;                 // вид пирамиды, выбранный в меню (для новой партии)
let aiLevel = prefs.level;                 // сила компьютера в новой партии: 1…3
let aimLoupe = prefs.loupe;                // лупа: увеличенная точка соударения, пока прицел доводят
let tipShown = prefs.tip;                  // номер разовой подсказки по управлению, которую уже показали
function savePrefs() {
  store.set('billiard_prefs', JSON.stringify({ v: 2, theme: currentThemeIndex, numbers: showNumbers, traj: trajMode, depth: trajDepth,
                                               shootBtn: shootByButton, view3d, kind: menuKind,
                                               loupe: aimLoupe, tip: tipShown, level: aiLevel }));
}

// === ВЕКТОР (для интерфейса) ===
class Vec2 {
  constructor(x, y) { this.x = x; this.y = y; }
  add(v) { return new Vec2(this.x + v.x, this.y + v.y); }
  sub(v) { return new Vec2(this.x - v.x, this.y - v.y); }
  mult(n) { return new Vec2(this.x * n, this.y * n); }
  mag() { return Math.sqrt(this.x * this.x + this.y * this.y); }
}
