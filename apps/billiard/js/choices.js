'use strict';
// === ВЫБОР ПОСЛЕ ФОЛА: бить самому / передать удар; после неправильного разбоя — ещё перестановка ===
function openChoice() {
  const g = gameState; if (g.phase !== 'choose' || !g.choice) return;
  const me = g.currentPlayer, off = g.offender || 3 - me;
  $('choice-title').textContent = g.choice.brk ? 'НЕПРАВИЛЬНЫЙ РАЗБОЙ' : 'ПОСЛЕ ФОЛА';
  $('choice-desc').textContent = (isVs() ? 'Ваш выбор' : netName(me) + ', ваш выбор') + ': как продолжим?' +
    (g.choice.brk && !g.choice.opts.includes('rerack') ? '\nПерестановка невозможна: жёлтый шар снят штрафным.' : '') +
    (g.cueOff ? '\nБиток в лузе — кто бьёт, тот ставит его с руки ' + ZONES[handZoneAuto()].in + '.' : '');
  const offWho = isVs() ? 'соперник' : netName(off);
  const LBL = { shoot: ['🎯 Бить самому', g.choice.brk ? 'принять позицию' : 'с этой позиции', 'primary'],
                pass: ['↪ Передать удар', 'бьёт ' + offWho, ''],
                rerack: ['🔺 Перестановка', 'новый разбой — сам', 'accent2'],
                rerack_pass: ['🔺 Перестановка', 'новый разбой — ' + offWho, 'ghost'] };
  const box = $('choice-btns'); box.innerHTML = '';
  for (const o of g.choice.opts) {
    const b = document.createElement('button'), sub = document.createElement('span');
    b.className = 'ku-btn ' + LBL[o][2]; b.textContent = LBL[o][0]; b.dataset.opt = o;
    sub.className = 'best'; sub.textContent = LBL[o][1]; b.appendChild(sub);
    b.onclick = () => { if (!myAction()) return; closeChoice(); if (applyChoice(o)) afterDecision(); };
    box.appendChild(b);
  }
  $('modal-choice').classList.add('open');
}
function closeChoice() { $('modal-choice').classList.remove('open'); }

// === СООБЩЕНИЯ: итог удара, решения соперника ===
let shownShot = 0, hintUntil = 0, hintMsg = '';
function flashHint(msg) { if (!msg) return; hintMsg = msg; hintUntil = performance.now() + 1800; }
// строка состояния: что сейчас происходит и кто действует
function phaseStatus() {
  if (isTrain()) return gameState.phase === 'place' ? 'Поставьте биток' : solo.shots ? 'Ударов ' + solo.shots + ' · забито ' + solo.pots : 'Тренировка';
  const g = gameState, p = g.currentPlayer, me = !isVs() || p === mySide(), name = netName(p);
  switch (g.phase) {
    case 'place':
      if (g.hand && g.hand.brk) return isVs() ? (me ? 'Ваш разбой: биток с руки' : 'Разбой соперника…') : 'Разбой: ' + name;
      return isVs() ? (me ? 'Ваш удар с руки' : 'Соперник бьёт с руки…') : 'С руки: ' + name;
    case 'aim': return isVs() ? (me ? 'Ваш ход' : 'Ход соперника…') : 'Ход: ' + name;
    case 'pick': {
      const what = g.pick && g.pick.why === 'svk' ? 'шар за свояк' : 'штрафной шар';
      return isVs() ? (me ? 'Ваш ' + what : 'Соперник: ' + what + '…') : name + ': ' + what;
    }
    case 'choose': return isVs() ? (me ? 'Ваш выбор после фола' : 'Соперник выбирает…') : name + ': выбор';
    case 'over': { const w = winnerNow() || (g.score1 >= g.score2 ? 1 : 2); return isVs() ? (w === mySide() ? 'Победа!' : 'Поражение') : 'Победа: ' + netName(w); }
  }
  return '';
}
function showWin() {
  if (isNet()) { if (!netFinished) netShowWinner(); return; }
  dropSave();
  if (isAi()) { showAiResult(); return; }
  const g = gameState, w = winnerNow() || (g.score1 >= g.score2 ? 1 : 2);
  const last = g.hist.length && g.hist[g.hist.length - 1].n === g.seq && / штрафной /.test(g.hist[g.hist.length - 1].t) ? '\nПоследнее очко — штрафной шар за фол соперника.' : '';
  setStatus('Победа: ' + netName(w));
  showModal('ПОБЕДА!', `${netName(w)} первым набрал 8 очков!` + last, () => initGame(g.kind, 3 - g.breaker),
            { cls: 'win', ok: 'Играть снова', menu: true, stats: true });
}
// итог удара: фол — окно с причиной (дальше выбор штрафного шара), свояк и правильный разбой — подсказка
function announceShot() {
  const g = gameState, v = g.verdict;
  if (g.phase === 'over') { showWin(); return; }
  setStatus(phaseStatus());
  if (!v || v.n <= shownShot) return;
  shownShot = v.n;
  const mine = !isVs() || g.currentPlayer === mySide();
  if (v.foul) {
    const C = g.currentPlayer, back = (v.potted || []).filter(n => !(g.kind === 'moscow' && n === 0));
    let desc = foulText(v);
    if (back.length) desc += '\nЗабитые при фоле шары выставлены на заднюю отметку.';
    if (g.cueOff) desc += '\nБиток в лузе — следующий удар с руки из дома.';
    desc += '\n\n' + (isVs() ? (mine ? 'Вы снимаете' : 'Соперник снимает') : netName(C) + ' снимает') +
            ' со стола любой ' + (g.kind === 'moscow' ? 'прицельный ' : '') + 'шар — штрафной (+1 очко), затем ' +
            (v.brk ? 'выбор: бить самому, передать удар или перестановка и новый разбой.' : 'выбор: бить самому или передать удар.');
    const title = v.brk ? 'НЕПРАВИЛЬНЫЙ РАЗБОЙ' : (isVs() && !mine ? 'ФОЛ' : (isVs() ? 'ФОЛ СОПЕРНИКА' : 'ФОЛ'));
    showModal(title, desc, null, { cls: 'lose', ok: mine ? 'Выбрать штрафной шар' : 'Понятно' });
  } else if (v.svk) toast('Свояк! ' + (isVs() ? (mine ? 'Снимите шар себе на полку' : 'Соперник снимает шар') : netName(g.currentPlayer) + ' снимает шар себе на полку'), 'gold');
  else if (v.brk) toast('Правильный разбой', 'good');
}
// после снимка соперника: его решения (снял шар, выбрал…) и итог его удара
function announceRemote(s, replayed) {
  const g = gameState;
  for (const e of g.hist) if (e && (e.n | 0) > histSeen) { histSeen = e.n | 0; if (e.by !== mySeat + 1 && typeof e.t === 'string') toast(e.t.slice(0, 80)); }
  announceShot();
  if (g.phase === 'choose' && myAction()) openChoice();
}

// === ПОДСКАЗКА НАД СТОЛОМ: «биток с руки · Готово», «выберите шар · Снять» ===
const chip = $('act-chip'), chipTxt = $('act-chip-txt'), chipOk = $('act-chip-ok'), chipX = $('act-chip-x');
let chipKey = '';
function updateChip() {
  const g = gameState, my = myAction() && !g.ballsMoving && !anyOverlay() && gameScreen.classList.contains('active');
  let txt = '', ok = '', x = false, bad = false;
  if (my && performance.now() < hintUntil) { txt = hintMsg; bad = true; }
  const who = isVs() || isTrain() ? '' : netName(g.currentPlayer) + ': ';
  if (my && g.phase === 'place' && g.hand) {
    const z = ZONES[g.hand.zone];
    if (handMode === 'place') {
      if (!txt) txt = who + (g.hand.brk ? 'разбой — поставьте биток ' : 'биток с руки — поставьте ') + z.in +
                      (g.hand.rule ? '; бить — по зелёным шарам' : '');
      ok = 'Готово';
    } else ok = '✋ Переставить';
  } else if (my && g.phase === 'pick' && g.pick) {
    if (pickSel) { txt = (g.pick.why === 'pen' ? 'Штрафной: ' : 'За свояк: ') + ballName(pickSel); ok = 'Снять'; x = true; bad = false; }
    else if (!txt) txt = who + (g.pick.why === 'pen' ? 'выберите штрафной шар — он уйдёт на вашу полку' : 'свояк! Выберите шар себе на полку');
  }
  // подсказка не должна закрывать то, с чем сейчас работают: шары на выбор или временный дом у верхнего края —
  // тогда она уходит вниз стола
  let low = false;
  if (txt || ok) {
    const top = (px, py) => { if (view3d) { const q = V3.project(px, py); return q ? q[1] : 1e9; }
                              return vertical ? (FULL_W - px - RAIL_W) * scale : (py + RAIL_W) * scale; };
    if (g.phase === 'pick') low = balls.some(b => canPickBall(b) && top(b.x, b.y) < 72);
    else if (g.phase === 'place' && g.hand) low = top(balls[0].x, balls[0].y) < 90 || (!view3d && vertical && g.hand.zone === 'temp');
  }
  const key = txt + '|' + ok + '|' + x + '|' + bad + '|' + low;
  if (key === chipKey) return;
  chipKey = key;
  chip.classList.toggle('low', low);
  chip.hidden = !txt && !ok;
  chipTxt.textContent = txt; chipTxt.hidden = !txt;
  chipOk.textContent = ok; chipOk.hidden = !ok;
  chipX.hidden = !x;
  chip.classList.toggle('bad', bad);
}
chipOk.onclick = e => {
  e.currentTarget.blur();
  const g = gameState; if (!myAction()) return;
  if (g.phase === 'place') { if (handMode === 'place') handDone(); else handMode = 'place'; }
  else if (g.phase === 'pick') pickConfirm();
};
chipX.onclick = e => { e.currentTarget.blur(); pickSel = null; };
