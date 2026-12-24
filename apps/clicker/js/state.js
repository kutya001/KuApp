'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АТЛЕТ — интерфейс: экраны и окна, ввод (тач, мышь, клавиатура), магазин,
 * бонусы-события, турниры, сезоны, эффекты тапа, звук и вибрация, сохранение.
 * Вся экономика — в движке CE; здесь только показ и ввод.
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const $$ = s => document.querySelectorAll(s);
const KEY = { save: 'clicker_save', bak: 'clicker_save_bak', v1: 'clicker_save_v1', set: 'clicker_settings' };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const nowMs = () => performance.now();

/* ═══ Настройки ═══ */
const settings = (() => {
  const d = { sound: true, vib: true, fmt: 'short', fx: 'full', buy: 1, branch: 'tap' };
  let o = null;
  try { o = JSON.parse(store.get(KEY.set) || 'null'); } catch (e) { o = null; }
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    if (typeof o.sound === 'boolean') d.sound = o.sound;
    if (typeof o.vib === 'boolean') d.vib = o.vib;
    if (['short', 'full', 'sci'].includes(o.fmt)) d.fmt = o.fmt;
    if (['full', 'min'].includes(o.fx)) d.fx = o.fx;
    if ([1, 10, 'max'].includes(o.buy)) d.buy = o.buy;
    if (CE.BRANCHES.some(b => b.id === o.branch)) d.branch = o.branch;
  }
  return d;
})();
const saveSettings = () => store.set(KEY.set, JSON.stringify(settings));
const F = (n, dec) => CE.fmt(n, settings.fmt, dec);
const mqCalm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const calm = () => settings.fx === 'min' || mqCalm.matches;
const applyCalm = () => document.body.classList.toggle('calm', calm());

/* ═══ Состояние игры: загрузка с восстановлением и переносом v1 ═══ */
let S, D, loadInfo;
{
  const main = store.get(KEY.save), bak = store.get(KEY.bak);
  loadInfo = CE.load(main, bak);
  S = loadInfo.S;
  if (loadInfo.from === 'v1' && main) store.set(KEY.v1, main);    // копия старого сохранения — на всякий случай
}
D = CE.derive(S);
const refresh = () => { D = CE.derive(S); };

/* ═══ Сохранение: каждые 5 с, при скрытии вкладки и закрытии; резервная копия — раз в минуту ═══ */
let lastBak = 0;
function saveNow(forceBak) {
  CE.touch(S, Date.now());
  const str = CE.serialize(S);
  store.set(KEY.save, str);
  if (forceBak || Date.now() - lastBak > 60000) { store.set(KEY.bak, str); lastBak = Date.now(); }
}
