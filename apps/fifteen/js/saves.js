'use strict';
/* ═══ Сохранение партии: свой слот на каждое поле и режим, пятнашки дня — отдельно ═══ */
let saveT = 0;
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); };
function saveNow() {
  clearTimeout(saveT);
  if (!G.active || G.finalized || G.won) return;
  store.set(KEY.save(G.slot), {
    v: 1, n: G.n, m: G.mode, c: G.cells, s: G.start, mv: G.moves, ms: Math.round(playMs()), h: G.hints, sh: G.shown ? 1 : 0,
    d: G.daily, p: G.practice ? 1 : 0, art: G.art, nu: G.numsUsed ? 1 : 0, o: G.opt, st: G.started, at: Date.now()
  });
}
// Прочитать и проверить сохранение слота; испорченное — null
function readSave(slot) {
  const o = asObj(store.get(KEY.save(slot), null));
  const daily = slot === 'daily', n = daily ? DAILY_N : +slot[0], mode = daily ? 'daily' : (slot[1] === 'p' ? 'pic' : 'num');
  if (o.v !== 1 || o.n !== n || o.m !== mode || !F15.validCells(o.c, n) || !F15.isSolvable(o.c, n) || F15.isSolved(o.c)) return null;
  const s = {
    n, mode, slot, cells: o.c.slice(), start: F15.validCells(o.s, n) ? o.s.slice() : o.c.slice(),
    moves: nn(o.mv), ms: Math.min(nn(o.ms), 360000000), hints: nn(o.h), shown: !!o.sh, practice: !!o.p,
    daily: daily && typeof o.d === 'string' && DATE_RE.test(o.d) ? o.d : '', art: null, numsUsed: !!o.nu,
    opt: n === 3 ? nn(o.o) : 0, started: nn(o.st) || Date.now()
  };
  if (daily && !s.daily) return null;
  if (mode === 'pic') {
    const a = asObj(o.art);
    s.art = { id: ART_IDS.includes(a.id) ? a.id : ART_IDS[0], seed: Number.isInteger(a.seed) ? a.seed >>> 0 : 1 };
  }
  return s;
}
const savedGame = slot => { const s = readSave(slot); return s && s.moves > 0 ? s : null; };
// При запуске: испорченные сохранения — удалить; пятнашки прошлых дней — в историю как брошенные
function cleanSaves() {
  for (const slot of ALL_SLOTS) {
    if (store.raw(KEY.save(slot)) === null) continue;
    const s = readSave(slot);
    if (!s) { store.del(KEY.save(slot)); continue; }
    if (slot === 'daily' && s.daily !== todayKey()) { recordQuit(s); store.del(KEY.save(slot)); }
  }
}
