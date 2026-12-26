'use strict';
/* ═══ ИТОГ ═══ */
function showResult() {
  if (!G || state !== 'play') return;
  state = 'over';
  cancelAim();
  const mode = G.mode, ms = stats.modes[mode];
  ms.runs++;
  ms.time += Math.round(G.time);
  const rs = $('rs-stats'), acc = `${G.hits}/${G.shots} (${pct(G.hits, G.shots)}%)`;
  let isBest = false, entry = { m: mode, d: Date.now(), sc: G.score, h: G.hits, n: G.shots, c: G.clean, hint: settings.hint };
  $('rs-stars').hidden = true; $('rs-levels').hidden = true; $('rs-note').hidden = true;
  if (mode === 'campaign') {
    const lv = G.lv, win = G.endWin;
    entry.lv = lv.id; entry.win = win; entry.hint = effHint();
    $('rs-title').className = win ? 'win' : 'lose';
    $('rs-levels').hidden = false;
    if (win) {
      ms.wins++;
      const stars = LV.starsFor(lv, G.misses, G.timeLeft);
      entry.st = stars;
      const prevStars = starsOf(lv.id);
      if (stars > prevStars) starMap[lv.id] = stars;
      completed[lv.id] = true;
      if (lv.id < LEVELS.length) completed[lv.id + 1] = true;
      legacyUnlocked = Math.max(legacyUnlocked, Math.min(LEVELS.length, lv.id + 1));
      store.set(K.stars, starMap); store.set(K.completed, completed); store.set(K.unlocked, String(legacyUnlocked));
      const last = G.lvIdx >= LEVELS.length - 1;
      $('rs-title').textContent = last ? 'КАМПАНИЯ ПРОЙДЕНА!' : 'УРОВЕНЬ ПРОЙДЕН!';
      $('rs-stars').hidden = false;
      $('rs-stars').querySelectorAll('i').forEach((s, i) => s.classList.toggle('on', i < stars));
      $('rs-best').hidden = !(stars > prevStars && prevStars > 0);
      $('rs-best').textContent = '⭐ ЛУЧШЕ, ЧЕМ БЫЛО!';
      $('rs-score').textContent = `${lv.id} · ${lv.name}`;
      $('rs-main').textContent = last ? '🏆 К уровням' : 'Следующий уровень →';
      $('rs-main').onclick = () => last ? openLevels() : startCampaign(G.lvIdx + 1);
      if (stars < 3) { $('rs-note').hidden = false; $('rs-note').textContent = 'Чтобы получить больше звёзд: ' + LV.starsText(lv); }
      snd('win');
    } else {
      $('rs-title').textContent = G.timed ? 'ВРЕМЯ ВЫШЛО' : 'НЕ ПОЛУЧИЛОСЬ';
      $('rs-best').hidden = true;
      $('rs-score').textContent = `${G.counted} / ${lv.need}`;
      $('rs-main').textContent = '🔄 Ещё раз';
      $('rs-main').onclick = () => startCampaign(G.lvIdx);
      $('rs-note').hidden = false; $('rs-note').textContent = 'Цель: ' + LV.goalText(lv) + (lv.tip ? '. ' + lv.tip : '');
      snd('lose');
    }
    rs.innerHTML = row('Попаданий', acc) + row(G.timed ? 'Осталось' : 'Промахов', G.timed ? fmtTime(G.timeLeft) : G.misses) +
      row('Чистых', G.clean) + row('От щита', G.bank);
    $('rs-again').hidden = !win;
  } else {
    const prev = G.runBest || 0;
    if (G.score > ms.best) ms.best = G.score;
    isBest = G.score > prev && G.score > 0;
    if (mode === 'survival') store.set(K.survival, String(stats.modes.survival.best));
    entry.win = isBest;
    $('rs-title').className = 'lose';
    $('rs-title').textContent = mode === 'survival' ? 'ИГРА ОКОНЧЕНА' : 'ВРЕМЯ ВЫШЛО';
    if (mode === 'three' && G.shots >= 25 && G.timeLeft > 0) $('rs-title').textContent = 'ВСЕ МЯЧИ БРОШЕНЫ';
    if (isBest) $('rs-title').className = 'win';
    $('rs-best').hidden = !isBest; $('rs-best').textContent = '🏆 НОВЫЙ РЕКОРД!';
    $('rs-score').textContent = G.score + ' ' + plural(G.score, ['очко', 'очка', 'очков']);
    let extra = '';
    if (mode === 'three') {
      // попадания по стойкам; денежная — с 💰
      extra = row('Стойки', G.rackRes.map((r, i) => r.filter(x => x === 'ok').length + (i === G.moneyRack ? '💰' : '')).join(' · '));
      entry.money = G.moneyRack;
    }
    rs.innerHTML = row('Рекорд', ms.best) + row('Попаданий', acc) + row('Чистых', G.clean) + row('От щита', G.bank) +
      row('Лучшая серия', G.bestStreak) + extra;
    $('rs-main').textContent = 'Играть снова';
    $('rs-main').onclick = restartRun;
    $('rs-again').hidden = true;
    snd(isBest ? 'win' : 'lose');
  }
  if (mode !== 'campaign') KuArcade.finish('done', { score: G.score, mode });
  else if (G.shots) KuArcade.finish(G.endWin ? 'win' : 'loss');
  entry.bs = G.bestStreak;
  history.unshift(entry);
  if (history.length > 60) history.length = 60;
  store.set(K.hist, history);
  saveStats();
  checkAch();
  renderNewAch();
  layoutBtns($('rs-btns'));
  openOv('ov-result');
}
const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const row = (label, value) => `<div><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
// кнопки окна сеткой 2 колонки: одиночную «среднюю» кнопку и последнюю нечётную растягиваем на всю ширину
function layoutBtns(box) {
  const btns = Array.from(box.children).filter(b => !b.hidden);
  const mid = btns.filter(b => !b.classList.contains('primary') && !b.classList.contains('ghost'));
  btns.forEach(b => b.classList.remove('solo', 'odd-last'));
  if (mid.length === 1) mid[0].classList.add('solo');
  if (btns.length % 2 === 1) btns[btns.length - 1].classList.add('odd-last');
}

/* ═══ ПАУЗА ═══ */
function pause() {
  if (state !== 'play') return;
  state = 'pause';
  cancelAim();
  const sub = G.mode === 'campaign' ? `Уровень ${G.lv.id}: ${LV.goalText(G.lv)} · сейчас ${G.counted}` : `Счёт: ${G.score}`;
  $('pause-sub').textContent = sub;
  syncHintSegs();
  openOv('ov-pause');
}
function resume() {
  if (state !== 'pause') return;
  closeAll();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  state = 'play';
  updateAimBar();
  startLoop();
}
function toMenu() {
  state = 'menu';
  cancelAim();
  closeAll();
  hideIntro();
  $('fx').textContent = '';
  G = null;
  showScreen('menu');
}
