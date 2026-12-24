'use strict';
/* ═══ HUD ═══ */
function stat(id, label, cls) { return `<div class="ku-stat ${cls || ''}" id="st-${id}"><span>${label}</span><b id="hud-${id}">0</b></div>`; }
function buildHud() {
  const h = $('hud');
  // время в режимах «на время» — крупными часами на поле, в HUD его не дублируем
  if (G.mode === 'campaign') h.innerHTML = stat('goal', 'Цель', 'good') + stat('balls', G.lv.time ? 'Броски' : 'Мячи', 'c2') + stat('stars', 'Звёзды', 'gold');
  else if (G.mode === 'survival') h.innerHTML = stat('score', 'Очки') + stat('balls', 'Мячи', 'c2') + stat('best', 'Рекорд', 'gold');
  else if (G.mode === 'timed') h.innerHTML = stat('score', 'Очки') + stat('mult', 'Серия', 'c2') + stat('best', 'Рекорд', 'gold');
  else h.innerHTML = stat('score', 'Очки') + stat('balls', 'Мячи', 'c2') + stat('best', 'Рекорд', 'gold');
  $('racks').hidden = G.mode !== 'three';
  $('clock').hidden = !G.timed;
}
const set = (id, v) => { const el = $(id); if (el && el.textContent !== String(v)) { el.textContent = v; return true; } return false; };
const pop = id => { const b = $(id); if (!b) return; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); };
function updateHud() {
  if (!G) return;
  if (G.mode === 'campaign') {
    const lv = G.lv, progress = lv.goal === 'streak' ? G.streakGoal : G.counted;
    if (set('hud-goal', `${progress}/${lv.need}`)) pop('hud-goal');
    set('hud-balls', lv.time ? G.shots : G.ballsLeft);
    const st = G.finished && !G.endWin ? 0 : LV.starsFor(lv, G.misses, G.timeLeft);
    $('hud-stars').innerHTML = '★'.repeat(st) + '<i>' + '★'.repeat(3 - st) + '</i>';
  } else if (G.mode === 'survival') {
    if (set('hud-score', G.score)) pop('hud-score');
    set('hud-balls', G.ballsLeft);
    set('hud-best', Math.max(stats.modes.survival.best, G.score));
  } else {
    if (set('hud-score', G.score)) pop('hud-score');
    if (G.mode === 'timed') set('hud-mult', G.streak ? `${G.streak} · ×${LV.TIMED.mult(G.streak)}` : '—');
    else set('hud-balls', LV.RACKS.length * LV.THREE_CFG.perRack - G.shots);
    set('hud-best', Math.max(stats.modes[G.mode].best, G.score));
  }
  updateLive();
}
// часто меняющееся: часы, серия, полоса серии
function updateLive() {
  if (!G) return;
  if (G.timed) {
    const c = $('clock');
    set('clock', G.timeLeft >= 10 ? fmtTime(G.timeLeft) : fmt1(Math.max(0, G.timeLeft)).replace(/^(\d)$/, '$1,0'));
    c.classList.toggle('hot', G.timeLeft <= 10 && G.timeLeft > 0);
  }
  const cb = $('combo');
  let show = false;
  if (G.mode === 'survival' && G.combo >= 3) {
    show = true;
    // разметку пересобираем, только когда изменилась серия; полоска времени — одним transform
    const key = G.combo + (G.comboT > 0 ? '|' : '');
    if (cb.dataset.k !== key) { cb.dataset.k = key; cb.innerHTML = `🔥 СЕРИЯ ${G.combo} · ×${Math.min(5, 1 + Math.floor(G.combo / 3))}` + (G.comboT > 0 ? '<i></i>' : ''); }
    const bar = cb.querySelector('i');
    if (bar) bar.style.transform = `scaleX(${(G.comboT / 4).toFixed(3)})`;
  } else if (G.mode !== 'survival' && G.mode !== 'campaign' && G.streak >= 3) {
    show = true;
    cb.dataset.k = '';
    set('combo', G.mode === 'timed' ? `🔥 СЕРИЯ ${G.streak} · ×${LV.TIMED.mult(G.streak)}` : `🔥 СЕРИЯ ${G.streak}`);
  }
  cb.hidden = !show || G.timed;
  if (show && G.timed) { cb.hidden = false; cb.style.top = '52px'; } else cb.style.top = '';
}
function updateWindChip() {
  const el = $('chip-wind'), w = G.world.sc.wind;
  if (!w) { el.hidden = true; }
  else {
    el.hidden = false;
    const arrows = Math.abs(w) >= 4.5 ? 3 : Math.abs(w) >= 2.5 ? 2 : 1;
    el.textContent = w > 0 ? `💨 ${fmt1(Math.abs(w))} м/с ${'→'.repeat(arrows)}` : `${'←'.repeat(arrows)} ${fmt1(Math.abs(w))} м/с 💨`;
    el.classList.toggle('tail', w > 0);
    el.title = w > 0 ? 'Попутный ветер — мяч летит дальше' : 'Встречный ветер — мяч летит ближе';
  }
  const hc = $('chip-hint'), lh = G.mode === 'campaign' && G.lv.hint;
  hc.hidden = !lh;
  if (lh) hc.textContent = G.lv.hint === 'off' ? '🙈 без подсказки' : '〰 короткая подсказка';
}
function renderRacks() {
  const el = $('racks');
  if (!G || G.mode !== 'three') { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = LV.RACKS.map((r, i) => {
    const cls = 'rack' + (i === G.rack && !G.finished ? ' cur' : '') + (i < G.rack ? ' done' : '');
    const balls = G.rackRes[i].map((s, j) => `<span class="${LV.isMoney(i, j, G.moneyRack) ? 'm' : ''} ${s}"></span>`).join('');
    return `<div class="${cls}"><small>${i === G.moneyRack ? '💰 ' : ''}${r.short}</small><div class="bl">${balls}</div></div>`;
  }).join('');
}

/* ── всплывающие надписи ── */
function floatText(x, y, text, color, size) {
  const p = R.toScreen(x, y);
  floatAt(p.x, p.y, text, color, size);
}
function floatAt(px, py, text, color, size) {
  const fx = $('fx');
  if (fx.childElementCount > 10) fx.firstElementChild.remove();
  const p = { x: px, y: py }, el = document.createElement('div');
  el.className = 'fl' + (size ? ' ' + size : '');
  el.textContent = text;
  el.style.top = Math.max(26, Math.min(R.H - 30, p.y)) + 'px';
  el.style.color = color;
  fx.appendChild(el);
  // надпись целиком внутри поля: отступ от краёв — половина её настоящей ширины (с запасом на увеличение)
  const half = Math.min(R.W / 2, el.offsetWidth * 0.57 + 6);
  el.style.left = Math.max(half, Math.min(R.W - half, p.x)) + 'px';
  setTimeout(() => el.remove(), 1300);
}

/* ── баннер уровня ── */
function showIntro(title, goal, starsLine, feats, tip) {
  const el = $('intro');
  el.innerHTML = `<h3></h3><div class="g"></div><div class="s"></div><div class="f"></div><div class="t"></div>`;
  el.querySelector('h3').textContent = title;
  el.querySelector('.g').textContent = goal;
  el.querySelector('.s').textContent = starsLine || '';
  el.querySelector('.f').innerHTML = (feats || []).map(f => `<span>${f}</span>`).join('');
  el.querySelector('.t').textContent = tip || '';
  el.classList.toggle('with-clock', !!G.timed);
  el.classList.remove('hide');
  G.introT = 3.6;
}
function hideIntro() { $('intro').classList.add('hide'); if (G) G.introT = 0; }
