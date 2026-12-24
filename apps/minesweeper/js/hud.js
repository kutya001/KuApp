'use strict';
/* ═══ Подсказка ═══ */
function showHintInfo() {
  if (!(G.state === 'play' || G.state === 'idle')) return;
  if (G.hint) { doHint(); return; }               // второе нажатие — выполнить
  if (G.state === 'idle') {
    G.hint = { kind: 'start', cells: G.startCell >= 0 ? [G.startCell] : [], src: [] };
    showHintBar(G.startCell >= 0 ? 'Начните с отмеченной клетки ✦ — она откроет область.' : 'Начните с любой клетки: первый ход всегда безопасен.', false);
    dirty = true; return;
  }
  const h = MSE.hint(G.B, G.open, G.mark);
  if (!h) {
    // логикой не пройти — предложить безопасную клетку рядом с открытым
    const N = G.w * G.h, cand = [];
    for (let i = 0; i < N; i++) if (!G.open[i] && !G.B.mine[i] && G.mark[i] !== 1) { let edge = false; for (const j of G.B.nb[i]) if (G.open[j]) { edge = true; break; } if (edge) cand.push(i); }
    if (!cand.length) for (let i = 0; i < N; i++) if (!G.open[i] && !G.B.mine[i]) cand.push(i);
    const c = cand[Math.floor(Math.random() * cand.length)];
    G.hint = { kind: 'guess', cells: [c], src: [] };
    showHintBar('Логикой дальше не пройти — здесь нужно угадывать. <b>Подсвеченная клетка безопасна</b>: «Открыть» откроет её.', true);
  } else {
    G.hint = h;
    showHintBar(explain(h), true);
  }
  G.hints++;                                // с подсказками — без рекорда (см. win)
  sfx.hint();
  ensureVisible(G.hint.cells.concat(G.hint.src));
  updateHud(); saveSoon(); dirty = true;
}
function explain(h) {
  const n = i => G.B.num[i];
  const many = h.cells.length > 1;
  if (h.kind === 'wrongflag') return `<b>Флаг стоит неверно.</b> ${ruleText(h, true)}`;
  const what = h.kind === 'safe' ? (many ? '<b>Подсвеченные клетки безопасны</b>' : '<b>Подсвеченная клетка безопасна</b>') : (many ? '<b>Подсвеченные клетки — мины</b>' : '<b>Подсвеченная клетка — мина</b>');
  return `${what}. ${ruleText(h, false)}`;
}
function ruleText(h) {
  const src = h.src || [], a = src[0];
  switch (h.rule) {
    case 'zero': return `У числа ${G.B.num[a]} все ${G.B.num[a]} ${plural(G.B.num[a], 'мина', 'мины', 'мин')} уже известны — остальные его соседи пустые.`;
    case 'full': return `У числа ${G.B.num[a]} закрытых соседей осталось ровно столько, сколько мин не хватает, — все они мины.`;
    case 'pair': return 'Сравните два числа: у голубого мин осталось больше, чем у фиолетового, ровно на столько, сколько у голубого закрытых соседей, которых нет у фиолетового. Значит, эти соседи голубого — мины, а соседи фиолетового, которых нет у голубого, — пустые.';
    case 'enum': return 'Переберите все расстановки мин вокруг подсвеченных чисел — в каждой эта клетка получается такой.';
    case 'count': return 'Учтите счётчик мин: при всех расстановках вокруг чисел мин осталось ровно столько, что иначе не сходится.';
  }
  return '';
}
function showHintBar(html, canDo) {
  $('#hint-text').innerHTML = html;
  $('#hint-do').hidden = !canDo;
  $('#hint-do').textContent = G.hint && (G.hint.kind === 'mine') ? '🚩 Поставить' : G.hint && G.hint.kind === 'wrongflag' ? 'Снять флаг' : 'Открыть';
  $('#hint-bar').hidden = false;
  queueLayout();
}
function hideHint() {
  if (!G.hint) return;
  G.hint = null; $('#hint-bar').hidden = true; dirty = true; queueLayout();
}
function doHint() {
  const h = G.hint; if (!h) return;
  if (h.kind === 'start') { hideHint(); if (G.startCell >= 0) act('open', G.startCell); return; }
  hideHint();
  if (h.kind === 'mine') { for (const c of h.cells) if (G.mark[c] !== 1) { G.mark[c] = 1; G.flags++; } sfx.flag(); updateHud(); saveSoon(); dirty = true; return; }
  if (h.kind === 'wrongflag') { for (const c of h.cells) if (G.mark[c] === 1) { G.mark[c] = 0; G.flags--; } sfx.unflag(); updateHud(); saveSoon(); dirty = true; return; }
  for (const c of h.cells) { if (G.state !== 'play') break; if (!G.open[c]) { if (G.mark[c] === 1) { G.mark[c] = 0; G.flags--; } openCell(c); } }
}
$('#btn-hint').addEventListener('click', () => { showHintInfo(); });
$('#hint-do').addEventListener('click', () => doHint());
$('#hint-x').addEventListener('click', () => hideHint());

/* ═══ HUD ═══ */
function setSmiley(s) { smiley = s; paintFace(); }
let hudKey = '';
function updateHud(force) {
  const left = G.n - G.flags, t = elapsedNow() + G.sprintAcc;
  const tm = fmtT(t), title = G.sprint ? `ЗАБЕГ · ${Math.min(G.sprintCount + 1, 3)}/3` : G.lv === 'custom' ? `СВОЁ · ${G.w}×${G.h}` : levelName(G.lv).toUpperCase();
  const key = [left, tm, title, G.key, G.hints].join('|');
  if (!force && key === hudKey) return;
  hudKey = key;
  const m = $('#hud-mines');
  m.textContent = left < 0 ? '−' + String(-left).padStart(2, '0') : String(left).padStart(3, '0');
  m.classList.toggle('neg', left < 0);
  $('#hud-time').textContent = tm;
  if (isOrig()) { setLed('#led-mines', left); setLed('#led-time', t > 0 || G.state === 'play' ? Math.min(999, Math.floor(t / 1000) + 1) : 0); }
  $('#g-title').textContent = title;
  const b = bestOf(G.key);
  $('#g-sub').textContent = (G.ng ? '🧠 ' : '') + (G.practice ? 'ТРЕНИРОВКА' : 'РЕКОРД: ' + (b ? fmtT1(b) : '—')) + (G.hints ? ` · 💡${G.hints}` : '');
}
let inputMode = 'dig';
function setInputMode(m) {
  inputMode = m;
  const f = m === 'flag', b = $('#btn-mode');
  b.classList.toggle('flag', f); b.setAttribute('aria-pressed', String(f));
  $('#mode-icon').textContent = f ? '🚩' : '⛏';
  $('#mode-text').textContent = f ? 'ФЛАГ' : 'ОТКРЫТЬ';
}
$('#btn-mode').addEventListener('click', () => { setInputMode(inputMode === 'dig' ? 'flag' : 'dig'); sfx.click(); $('#game-hint').textContent = hintLine(); });
const coarse = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
const hintLine = () => coarse()
  ? (inputMode === 'flag' ? 'Тап — флаг · удержание — открыть · тап по числу — открыть соседей' : 'Тап — открыть · удержание — флаг · тап по числу — открыть соседей') + ' · щипок — масштаб'
  : 'Клик — открыть · ПКМ — флаг · клик по числу — соседи · H — подсказка · P — пауза';
