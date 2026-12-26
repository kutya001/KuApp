'use strict';
/* ═══ Партия ═══ */
function start(mode, key, fresh) {
  closeAll(); const sv = !fresh && getSave(mode);
  if (sv && (mode === 'classic' || sv.key === key)) S = sv;
  else { S = newGame(mode, key, mode === 'daily' ? hash('bb-pieces-' + key) : (Math.random() * 4294967296) | 0); data.games++; store(KEY, data); setSave(mode, S); }
  phase = 'play'; drag = kb = back = null; fx = []; parts = []; placed.clear(); shown = S.score; dealAt = now(); recordShown = mode !== 'classic' || !data.best || S.score > data.best;
  $('g-title').textContent = mode === 'classic' ? 'КЛАССИКА' : mode === 'daily' ? 'ИГРА ДНЯ' : 'УРОВЕНЬ ' + (key + 1);
  $('h-score').textContent = shown.toLocaleString('ru-RU'); hud(); show('game'); layout(); kick();
  if (mode !== 'classic' && !S.moves) KuArcade.toast(S.need ? 'Соберите самоцветы: взрывайте линии с ними' : 'Цель: ' + S.target + ' очков', 'top', 2600);
}
let recordShown = false;
function drop(i, x, y, from) {                   // from — где фигура была видна в момент отпускания
  const s = SHAPES[S.p[i].s], old = S.p[i], r = play(S, i, x, y); if (!r) return false;
  const t = now(), cx = G.x + (x + s.w / 2) * G.c, cy = G.y + (y + s.h / 2) * G.c;
  s.m.forEach(([dx, dy]) => placed.set((y + dy) * N + x + dx, { t, dx: from ? from.vx - G.x - x * G.c : 0, dy: from ? from.vy - G.y - y * G.c : 0 }));
  if (r.n) {
    const full = Array(16).fill(0); r.cells.forEach(q => { full[q.c >> 3]++; full[8 + q.c % N]++; });
    if (!calm) full.forEach((n, k) => { if (n === N) fx.push({ beam: k < 8 ? 'row' : 'col', n: k % 8, x: cx, y: cy, t, d: 420 }); });
    for (const q of r.cells) {
      const gx = q.c % N, gy = q.c >> 3, dl = Math.hypot(gx - x - s.w / 2 + .5, gy - y - s.h / 2 + .5) * 26; placed.delete(q.c);
      fx.push({ cell: q.c, col: old.c, g: q.g, t: t + dl, d: 340, spin: (Math.random() - .5) * 1.6 });
      if (!calm) for (let k = 0; k < 4; k++) { const a = Math.random() * 6.3, v = 40 + Math.random() * 170; parts.push({ x: G.x + (gx + .5) * G.c, y: G.y + (gy + .5) * G.c, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, s: G.c * (.12 + Math.random() * .14), c: COL[q.col], r: (Math.random() - .5) * 14, t: t + dl, d: 480 + Math.random() * 320 }); }
    }
    fx.push({ text: '+' + r.gain, x: cx, y: cy, size: Math.min(44, 22 + r.n * 5), color: '#fff', t, d: 950 });
    const word = r.clean ? 'ЧИСТОЕ ПОЛЕ! +300' : r.n >= 4 ? 'НЕВЕРОЯТНО!' : r.n === 3 ? 'ОТЛИЧНО!' : r.n === 2 ? 'ХОРОШО!' : '';
    const mid = G.x + G.B / 2;
    if (word) fx.push({ text: word, x: mid, y: G.y + G.B * .3, size: G.c * .75, color: '#ffd60a', t, d: 1200 });
    if (r.combo > 1) fx.push({ text: 'КОМБО ×' + r.combo, x: mid, y: G.y + G.B * .3 + G.c * (word ? .95 : 0), size: G.c * .7, color: '#ff4dd2', t, d: 1200 });
    if (r.n > 1 || r.combo > 2) shakeT = t + 320;
    SFX.clear(r.n, r.combo); if (r.gems.length) SFX.gem(); buzz(r.n > 1 ? [20, 30, 40] : 25);
  } else { SFX.put(); buzz(8); }
  if (r.dealt) dealAt = t + 90;
  if (S.mode === 'classic' && S.score > data.best) {
    if (!recordShown) { recordShown = true; KuArcade.toast('🏆 Новый рекорд!', 'gold top', 1800); }
  }
  hud();
  if (r.win) finish(true); else if (r.over) finish(false); else setSave(S.mode, S);
  kick(); return true;
}
function finish(win) {
  const st = S, isBest = st.mode === 'classic' && st.score > data.best; setSave(st.mode, null); kb = null;
  const again = st.mode === 'adv' ? data.done[st.key] : data.daily === st.key;                       // эту расстановку уже проходили
  if (st.mode === 'classic') KuArcade.finish('done', { score: st.score, mode: 'классика' });
  else if (win) KuArcade.finish(again ? 'done' : 'win', st.mode === 'adv' ? { score: st.moves, lower: true, mode: 'уровень ' + (st.key + 1) } : {});
  else if (st.moves > 4) KuArcade.finish('loss');
  if (isBest) data.best = st.score;
  if (win && st.mode === 'adv') { data.done[st.key] = data.done[st.key] ? Math.min(data.done[st.key], st.moves) : st.moves; data.open = Math.max(data.open, Math.min(LEVELS_N, st.key + 1)); }
  if (win && st.mode === 'daily' && data.daily !== st.key) { data.streak = data.daily === yesterday() ? data.streak + 1 : 1; data.daily = st.key; }
  store(KEY, data); phase = win ? 'won' : 'over'; overAt = now() + 250; kick();
  if (win) SFX.win(); else SFX.over();
  if (win && !calm) for (let k = 0, t = now(); k < 90; k++) parts.push({ x: G.x + Math.random() * G.B, y: G.y + G.B * .75, vx: (Math.random() - .5) * 260, vy: -260 - Math.random() * 420, s: G.c * (.12 + Math.random() * .14), c: COL[1 + k % 7], r: (Math.random() - .5) * 16, t: t + Math.random() * 180, d: 1100 + Math.random() * 500 });
  setTimeout(() => {
    if (S !== st || screen !== 'game') return;
    const rows = [['Очки', st.score.toLocaleString('ru-RU')], ['Линий', st.lines], ['Ходов', st.moves], ['Лучшее комбо', st.maxCombo ? '×' + st.maxCombo : '—']];
    if (win) {
      const last = st.mode === 'daily' || st.key === LEVELS_N - 1;
      $('win-h').textContent = st.mode === 'daily' ? 'ИСПЫТАНИЕ ПРОЙДЕНО!' : 'УРОВЕНЬ ' + (st.key + 1) + ' ПРОЙДЕН!';
      if (st.mode === 'daily') rows.push(['Дней подряд', data.streak]);
      $('w-next').hidden = last; fill('win-stats', rows); openOverlay('ov-win');
    } else {
      $('over-best').hidden = !isBest; $('over-score').textContent = st.score.toLocaleString('ru-RU'); rows.shift();
      if (st.mode === 'classic') rows.push(['Рекорд', data.best.toLocaleString('ru-RU')]);
      fill('over-stats', rows); openOverlay('ov-over');
    }
  }, win ? 900 : 1500);
}
function fill(id, rows) { const b = $(id); b.textContent = ''; rows.forEach(([a, v]) => { const d = document.createElement('div'), s = document.createElement('span'), q = document.createElement('b'); s.textContent = a; q.textContent = v; d.append(s, q); b.appendChild(d); }); }
