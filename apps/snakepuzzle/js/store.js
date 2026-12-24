'use strict';
/* ═══ Хранилище ═══ */
function loadJSON(k) { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function clearSave() { try { localStorage.removeItem(KEY_SAVE); } catch (e) {} }
const levelIdx = id => LEVELS.findIndex(L => L.id === id);
const rev = L => L.r || 1;
function loadData() {
  const d = loadJSON(KEY_DATA), out = { v: 1, done: {}, rev: {}, cur: LEVELS[0].id, skin: 'green' };
  if (d && typeof d === 'object') {
    if (d.done && typeof d.done === 'object') for (const k in d.done) {
      const m = Number(d.done[k]);
      const L = LEVELS[levelIdx(k)];
      if (!L || !Number.isFinite(m) || m < 0 || m >= 1e5) continue;
      const same = ((d.rev && Number(d.rev[k])) || 1) === rev(L);
      out.done[k] = same ? Math.floor(m) : 0;                  // 0 — пройден, но на прежней карте: рекорда ещё нет
      out.rev[k] = rev(L);
    }
    if (levelIdx(d.cur) >= 0) out.cur = d.cur;
    if (SKINS.some(s => s.id === d.skin)) out.skin = d.skin;
  }
  return out;
}
let data = loadData();
const settings = (() => {
  const s = loadJSON(KEY_SET) || {};
  let coarse = false; try { coarse = matchMedia('(pointer: coarse)').matches; } catch (e) {}
  return { sound: s.sound !== false, vibro: s.vibro !== false, pad: typeof s.pad === 'boolean' ? s.pad : coarse };
})();
