'use strict';
/* ===== СОХРАНЕНИЕ: сжатая запись слов из наборов и слияние двух устройств =====
 * Без экрана и без других файлов: этот же файл может подключить платформа (platform/js/saves.js), в Node — tests/packs.test.mjs.
 * Слов в наборах до 5000, поэтому они лежат строкой: слова с одной силой и одним днём повторения — одна запись «силаДень|слово|слово*ошибки». */
const LangSave = (() => {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, num = Number.isFinite;
  /** {слово: [сила 0…7, день, ошибки]} → строка. */
  function pack(x) {
    const by = new Map();
    for (const [k, v] of Object.entries(x)) { const g = v[0] + Math.max(0, v[1]).toString(36); if (!by.has(g)) by.set(g, []); by.get(g).push(v[2] ? k + '*' + v[2] : k); }
    return [...by].map(([g, l]) => g + '|' + l.join('|')).join('\n');
  }
  function unpack(s) {
    const out = {}; if (typeof s !== 'string') { for (const [k, v] of Object.entries(obj(s))) if (Array.isArray(v) && num(v[0]) && num(v[1])) out[k] = [Math.min(7, Math.max(0, v[0])), v[1], v[2] | 0]; return out; }
    for (const row of s.split('\n')) {
      const [g, ...l] = row.split('|'), day = parseInt(g.slice(1), 36); if (!/^[0-7]/.test(g) || !num(day)) continue;
      for (const w of l) { const i = w.lastIndexOf('*'), n = i > 0 ? +w.slice(i + 1) : 0, k = i > 0 ? w.slice(0, i) : w; if (k) out[k] = [+g[0], day, n | 0]; }
    }
    return out;
  }

  /* ── Слияние ── */
  const union = (a, b, f) => { const o = { ...obj(a) }; for (const [k, v] of Object.entries(obj(b))) o[k] = k in o ? f(o[k], v) : v; return o; };
  const max = (a, b) => Math.max(+a || 0, +b || 0), min = (a, b) => Math.min(a, b);
  /** Из двух записей слова верим той, где ответ был позже. День ответа = день повторения минус срок. */
  const GAP = [0, 1, 3, 7, 16, 35, 80, 160], when = w => w[1] - (GAP[w[0]] ?? 0), later = (a, b) => { const d = when(b) - when(a) || b[0] - a[0], w = d > 0 ? b : a; return w.length > 2 ? [w[0], w[1], max(a[2], b[2])] : w; };
  /** Два сохранения lang_en или lang_ko (строки) → одно. Ничего пройденного не теряется; настройки — из mine. Не разобрать — null. */
  function merge(mine, cloud) {
    let a, b; try { a = JSON.parse(mine); b = JSON.parse(cloud); } catch { return null; } if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) return null;
    if (!b.on) return mine; if (!a.on) return cloud;
    const o = { ...b, ...a }, x = union(unpack(a.x), unpack(b.x), later), w = union(a.w, b.w, later);
    for (const k of Object.keys(x)) if (w[k]) { w[k] = later(w[k], x[k]); delete x[k]; }
    Object.assign(o, { done: union(a.done, b.done, min), w, g: union(a.g, b.g, later), days: union(a.days, b.days, max), lvl: union(a.lvl, b.lvl, max), wr: union(b.wr, a.wr, (p, q) => q), x: pack(x) });
    if (a.start && b.start) o.start = min(a.start, b.start); if (a.pk || b.pk) o.pk = union(a.pk, b.pk, max); if (a.tp || b.tp) o.tp = union(a.tp, b.tp, (p, q) => [max(p?.[0], q?.[0]), max(p?.[1], q?.[1])]);
    const p = obj(a.gm), q = obj(b.gm), per = (m, n, id) => !obj(m)[id] || obj(n)[id] > m[id] ? n : !obj(n)[id] || m[id] > n[id] ? m : { ...union(m, n, max), c: union(m.c, n.c, max), got: union(m.got, n.got, max) };
    if (a.gm || b.gm) o.gm = { xp: union(p.xp, q.xp, max), n: union(p.n, q.n, max), ach: union(p.ach, q.ach, min), best: union(p.best, q.best, (m, n) => m[0] < 0 || n[0] < 0 ? m[0] > n[0] ? m : n : n[0] > m[0] ? n : m), day: per(obj(p.day), obj(q.day), 'id'), week: per(obj(p.week), obj(q.week), 'id') };
    return JSON.stringify(o);
  }
  return { pack, unpack, merge };
})();
if (typeof module !== 'undefined') module.exports = LangSave; else window.LangSave = LangSave;
