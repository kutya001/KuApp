'use strict';
/* ═══ Партия ═══ */
let P = null, S = null, sel = -1, undo = [], marks = new Set(), els = {}, phase = 'menu', flip = false, cs = 30, typed = '', typedT = 0;
const HINTS = { classic: 3, daily: 3, arcade: 1 };
const isBlank = i => P.blank[i], value = i => P.blank[i] ? (S.fill[i] === undefined ? null : S.fill[i]) : P.sol[i];
const blanks = () => P.cells.filter(isBlank);
function poolCount() { const m = new Map(); blanks().forEach(i => m.set(P.sol[i], (m.get(P.sol[i]) || 0) + 1)); blanks().forEach(i => { const v = value(i); if (v !== null) m.set(v, m.get(v) - 1); }); return m; }
/** 1 — сошёлся, −1 — нет, 0 — не заполнен */
function eqState(e) { const a = value(e.c[0]), b = value(e.c[2]), c = value(e.c[4]); return a === null || b === null || c === null ? 0 : holds(a, e.o, b, c) ? 1 : -1; }

function start(mode, diff, key, fresh) {
  closeAll(); P = generate(diff, hash('mc' + GEN + '-' + mode + '-' + diff + '-' + key));
  const sv = !fresh && getSave(mode); S = null;
  if (sv && sv.key === key && sv.diff === diff) {
    const fill = {}, have = new Map(); blanks().forEach(i => have.set(P.sol[i], (have.get(P.sol[i]) || 0) + 1));
    for (const i of blanks()) { const v = sv.fill[i]; if (have.get(v) > 0) { fill[i] = v; have.set(v, have.get(v) - 1); } }
    const lock = (Array.isArray(sv.lock) ? sv.lock : []).filter(i => P.blank[i] && fill[i] === P.sol[i]);
    S = { gen: GEN, mode, diff, key, fill, lock, t: int(sv.t, 0, 1e7, 0), errs: int(sv.errs, 0, 1e6, 0), hints: int(sv.hints, 0, HINTS[mode], 0), lives: int(sv.lives, 1, 3, 3) };
  }
  if (!S) S = { gen: GEN, mode, diff, key, fill: {}, lock: [], t: 0, errs: 0, hints: HINTS[mode], lives: 3 };
  undo = []; marks.clear(); phase = 'play'; sel = blanks().find(i => value(i) === null); if (sel === undefined) sel = -1; typed = '';
  $('g-title').textContent = mode === 'daily' ? 'ИГРА ДНЯ' : (mode === 'arcade' ? 'АРКАДА' : DIFFS[diff].name.toUpperCase()) + ' · ' + (key + 1);
  show('game'); build(); layout(); refresh(); setSave(mode, S);
}
function build() {
  const g = $('grid'); g.textContent = ''; els = {};
  const mk = (i, cls, txt) => { const d = document.createElement('div'); d.className = 'mc-c ' + cls; d.textContent = txt; g.appendChild(d); els[i] = d; };
  P.cells.forEach(i => mk(i, P.blank[i] ? 'b' : 'n', P.blank[i] ? '' : P.sol[i])); for (const i in P.ops) mk(i, 'o', P.ops[i]);
}
/** Поле можно «положить на бок»: примеры читаются так же, а места на экране больше. */
function layout() {
  if (!P) return; const el = $('stage'), aw = el.clientWidth - 16, ah = el.clientHeight - 16; if (aw < 60 || ah < 60) return;
  const fit = f => Math.min(aw / (f ? P.H : P.W), ah / (f ? P.W : P.H)); flip = fit(true) > fit(false) * 1.04;
  cs = Math.max(16, Math.min(56, Math.floor(fit(flip) * 2) / 2)); const g = $('grid');
  g.style.width = cs * (flip ? P.H : P.W) + 'px'; g.style.height = cs * (flip ? P.W : P.H) + 'px';
  for (const i in els) { const x = i % P.W, y = Math.floor(i / P.W), s = els[i].style; s.width = s.height = cs - 2 + 'px'; s.left = (flip ? y : x) * cs + 1 + 'px'; s.top = (flip ? x : y) * cs + 1 + 'px'; }
  fonts();
}
function fonts() { for (const i in els) { const n = els[i].textContent.length; els[i].style.fontSize = cs * (n > 2 ? .4 : n > 1 ? .5 : .56) + 'px'; } }
function refresh(pop) {
  const st = new Map();
  P.eqs.forEach((e, k) => { const s = S.mode === 'arcade' ? (marks.has(k) ? -1 : phase === 'won' ? 1 : 0) : eqState(e); if (s) e.c.forEach(i => { if (st.get(i) !== -1) st.set(i, s); }); });
  for (const i of P.cells) {
    const d = els[i], v = value(i); if (P.blank[i]) d.textContent = v === null ? '' : v;
    d.className = 'mc-c ' + (P.blank[i] ? v === null ? 'b' : S.lock.includes(i) ? 'hint' : 'f' : 'n') + (st.get(i) === 1 ? ' ok' : st.get(i) === -1 ? ' bad' : '') + (i === sel && phase === 'play' ? ' sel' : '') + (i === pop ? ' pop' : '');
  }
  for (const i in P.ops) els[i].className = 'mc-c o' + (st.get(+i) === 1 ? ' ok' : st.get(+i) === -1 ? ' bad' : '');
  fonts();
  const pool = $('pool'), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.v : null; pool.textContent = '';
  [...poolCount()].filter(([, n]) => n > 0).sort((a, b) => a[0] - b[0]).forEach(([v, n]) => {
    const b = document.createElement('button'); b.className = 'mc-t'; b.dataset.v = v; b.textContent = v; b.setAttribute('aria-label', 'Число ' + v + (n > 1 ? ', осталось ' + n : ''));
    if (n > 1) { const s = document.createElement('small'); s.textContent = n; b.appendChild(s); } pool.appendChild(b); if (String(v) === focus) b.focus({ preventScroll: true });
  });
  $('h-left').textContent = blanks().filter(i => value(i) === null).length;
  $('h-err-l').textContent = S.mode === 'arcade' ? 'Попытки' : 'Ошибки'; $('h-err').textContent = S.mode === 'arcade' ? '❤'.repeat(S.lives) : S.errs;
  $('hint-n').textContent = S.hints; $('btn-hint').disabled = !S.hints; $('btn-undo').disabled = !undo.length; $('btn-clear').disabled = !blanks().some(i => value(i) !== null && !S.lock.includes(i));
  $('btn-hint').setAttribute('aria-label', 'Подсказка, осталось ' + S.hints); time();
}
const mmss = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
function time() { $('h-time').textContent = mmss(S.t); }
setInterval(() => { if (phase === 'play' && screen === 'game' && !document.hidden && !overlay()) { S.t++; time(); if (S.t % 5 === 0) setSave(S.mode, S); } }, 1000);

function unmark(i) { P.eqs.forEach((e, k) => { if (e.c.includes(i)) marks.delete(k); }); }
/** Поставить число v в клетку i (v === null — убрать). from — клетка, откуда перетащили. */
function put(i, v, from) {
  if (phase !== 'play' || i < 0 || !P.blank[i] || S.lock.includes(i)) return;
  const old = value(i); if (old === v && from === undefined) return;
  const ch = [[i, old]];
  if (from !== undefined) { if (from === i) return; ch.push([from, value(from)]); if (old === null) delete S.fill[from]; else S.fill[from] = old; unmark(from); }
  if (v === null) delete S.fill[i]; else S.fill[i] = v;
  undo.push(ch); if (undo.length > 300) undo.shift(); unmark(i); after(i, v !== null);
}
function after(i, placed) {
  let good = 0, bad = 0;
  if (S.mode !== 'arcade' && placed) P.eqs.forEach(e => { if (e.c.includes(i)) { const s = eqState(e); if (s === 1) good++; else if (s === -1) bad++; } });
  if (bad) S.errs++;
  const free = blanks().filter(k => value(k) === null);
  if (placed && free.length) sel = next(i, free); else sel = i;
  if (placed) { if (bad) { SFX.bad(); buzz([30, 40, 30]); } else if (good) { SFX.ok(); buzz(18); } else { SFX.put(); buzz(8); } } else SFX.off();
  if (!free.length) {
    if (P.eqs.every(e => eqState(e) === 1)) return win();
    if (S.mode === 'arcade' && placed) {
      P.eqs.forEach((e, k) => { if (eqState(e) === -1) marks.add(k); }); S.lives--; S.errs++; SFX.bad(); buzz([60, 50, 60]);
      if (!S.lives) { phase = 'lost'; KuArcade.finish('loss'); refresh(); setSave('arcade', null); setTimeout(() => { if (phase === 'lost') openOverlay('ov-lose'); }, 1100); return; }
      KuArcade.toast('Есть ошибки — красные примеры. Осталось попыток: ' + S.lives, 'bad top', 2600);
    } else if (S.mode !== 'arcade' && placed) KuArcade.toast('Все клетки заняты, но красные примеры не сходятся', 'bad top', 2400);
  }
  refresh(i); if (bad || marks.size) P.eqs.forEach((e, k) => { if (e.c.includes(i) && (marks.has(k) || (S.mode !== 'arcade' && eqState(e) === -1))) e.c.forEach(c => els[c].classList.add('shake')); });
  setSave(S.mode, S);
}
/** Следующая клетка: в том же примере, иначе — где меньше всего неизвестных, потом ближайшая. */
function next(i, free) {
  const same = P.eqs.filter(e => e.c.includes(i)).flatMap(e => e.c).filter(k => free.includes(k)); if (same.length) return same[0];
  const need = k => Math.min(...P.eqs.filter(e => e.c.includes(k)).map(e => e.c.filter(q => free.includes(q)).length)), dist = k => Math.hypot(k % P.W - i % P.W, Math.floor(k / P.W) - Math.floor(i / P.W));
  return free.slice().sort((a, b) => need(a) - need(b) || dist(a) - dist(b))[0];
}
function doUndo() {
  if (phase !== 'play' || !undo.length) return;
  const ch = undo.pop(); ch.forEach(([i, v]) => { if (v === null) delete S.fill[i]; else S.fill[i] = v; unmark(i); }); sel = ch[0][0]; SFX.off(); refresh(sel); setSave(S.mode, S);
}
function hint() {
  if (phase !== 'play' || !S.hints) return;
  const wrong = i => P.blank[i] && !S.lock.includes(i) && value(i) !== P.sol[i], i = sel >= 0 && wrong(sel) ? sel : blanks().find(wrong); if (i === undefined) return;
  const v = P.sol[i]; if (!(poolCount().get(v) > 0)) { const j = blanks().find(k => k !== i && value(k) === v && P.sol[k] !== v); if (j !== undefined) { delete S.fill[j]; unmark(j); } }
  S.fill[i] = v; S.lock.push(i); S.hints--; undo = []; unmark(i); after(i, true);
}
function win() {
  phase = 'won'; sel = -1; const m = S.mode; setSave(m, null); let best = false;
  KuArcade.finish(m === 'daily' && data.daily === S.key ? 'done' : 'win', S.hints === HINTS[m] ? { score: Math.max(1, S.t), lower: true, mode: m + ' ' + S.diff } : {});
  if (m === 'daily') { if (data.daily !== S.key) { data.streak = data.daily === yesterday() ? data.streak + 1 : 1; data.daily = S.key; data.days++; } }
  else { data.n[m][S.diff] = Math.max(data.n[m][S.diff], S.key + 1); if (S.hints === HINTS[m] && (!data.best[S.diff] || S.t < data.best[S.diff])) { best = !!data.best[S.diff]; data.best[S.diff] = Math.max(1, S.t); } }
  store(KEY, data); refresh(); SFX.win(); buzz([20, 40, 20, 40, 60]);
  const st = S; P.eqs.forEach((e, k) => setTimeout(() => { if (S === st) e.c.forEach(c => els[c].classList.add('pop')); }, k * 45));
  setTimeout(() => {
    if (S !== st || screen !== 'game') return;
    $('win-best').hidden = !best; $('w-next').hidden = m === 'daily';
    const rows = [['Время', mmss(st.t)], [m === 'arcade' ? 'Неудачных проверок' : 'Ошибок', st.errs], ['Подсказок', HINTS[m] - st.hints]];
    if (m === 'daily') rows.push(['Дней подряд', data.streak]); else if (data.best[st.diff]) rows.push(['Лучшее без подсказок', mmss(data.best[st.diff])]);
    fill('win-stats', rows); openOverlay('ov-win');
  }, 1000);
}
function fill(id, rows) { const b = $(id); b.textContent = ''; rows.forEach(([a, v]) => { const d = document.createElement('div'), s = document.createElement('span'), q = document.createElement('b'); s.textContent = a; q.textContent = v; d.append(s, q); b.appendChild(d); }); }
