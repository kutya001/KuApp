'use strict';
// === UI ===
function showScreen(name) {
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  if (name === 'game') layout(); else paintHero();
}
function updateTitle() {
  const k = (KINDS[gameState.kind] || KINDS.free).toUpperCase();
  $('game-title').textContent = k + ' · ' + (isNet() ? 'СЕТЬ ' + net.room.id : isAi() ? AI[solo.level].name.toUpperCase() : isTrain() ? 'ТРЕНИРОВКА' : 'ВДВОЁМ');
}
function updateHUD() {
  gameScreen.classList.toggle('solo-train', isTrain()); $('menu-pause').classList.toggle('solo-train', isTrain());
  const p1 = $('player1-panel'); const p2 = $('player2-panel');
  $('name1').textContent = isTrain() ? 'Забито' : netName(1) + (isNet() && mySeat === 0 ? ' (вы)' : '');
  $('name2').textContent = netName(2) + (isNet() && mySeat === 1 ? ' (вы)' : '');
  p1.classList.toggle('on', gameState.currentPlayer === 1);
  p2.classList.toggle('on', gameState.currentPlayer === 2);
  $('score1').textContent = gameState.score1;
  $('score2').textContent = gameState.score2;
  // полка: '7' — забит, 'Б' — жёлтый, 'Ш7' — штрафной шар (за фол соперника), 'С7' — снят за свояк
  const renderBalls = pocketed => {
    let html = '';
    for (let i = 0; i < 8; i++) {
      if (i < pocketed.length) {
        const t = String(pocketed[i]);
        let cls = '', lab = t, tip = 'забит';
        if (t[0] === 'Ш') { cls = 'pen'; lab = t.slice(1) || 'Ш'; tip = 'штрафной шар'; }
        else if (t[0] === 'С') { cls = 'svk'; lab = t.slice(1); tip = 'за свояк'; }
        if (lab === 'Б') cls += ' cue';
        const esc = lab.replace(/[<>&"]/g, '');
        html += `<div class="bl-ball ${cls}" title="${esc === 'Б' ? 'жёлтый' : esc}: ${tip}">${esc}</div>`;
      } else html += `<div class="bl-ball empty"></div>`;
    }
    if (pocketed.length > 8) html += `<span class="bl-more">+${pocketed.length - 8}</span>`;
    return html;
  };
  $('pocketed1').innerHTML = renderBalls(gameState.pocketed1);
  $('pocketed2').innerHTML = renderBalls(gameState.pocketed2);
  // компактный режим: счёт одной строкой; чей ход — ещё и цветом свечения рамки стола
  $('mini-name1').textContent = $('name1').textContent; $('mini-name2').textContent = $('name2').textContent;
  $('mini-score1').textContent = gameState.score1; $('mini-score2').textContent = gameState.score2;
  $('mini-p1').classList.toggle('on', gameState.currentPlayer === 1);
  $('mini-p2').classList.toggle('on', gameState.currentPlayer === 2);
  $('board-box').classList.toggle('c2', gameState.currentPlayer === 2);
  for (const p of [1, 2]) {
    const n = Math.max(0, Math.min(8, gameState['score' + p] | 0)), el = $('mini-pips' + p);
    if (el.dataset.n !== String(n)) {
      el.dataset.n = n;
      el.innerHTML = Array.from({ length: 8 }, (_, i) => `<span${i < n ? ' class="on"' : ''}></span>`).join('');
    }
  }
}
function popScore(p) {
  for (const el of [$('score' + p + '-box'), $('mini-score' + p)]) {
    if (!el) continue;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
}
let statusText = '';
function setStatus(text) {
  if (!text || text === statusText) return;
  statusText = text; $('game-status').textContent = text; $('mini-status').textContent = text;
}

let modalCallback = null;
function showModal(title, desc, callback = null, opts = {}) {
  $('modal-title').textContent = title;
  $('modal-title').className = opts.cls || '';
  $('modal-desc').textContent = desc;
  $('modal-ok').textContent = opts.ok || 'Продолжить';
  $('modal-menu').style.display = opts.menu ? '' : 'none';
  if (opts.stats) {
    $('ms-name1').textContent = netName(1); $('ms-name2').textContent = netName(2);
    $('ms-score1').textContent = gameState.score1; $('ms-score2').textContent = gameState.score2;
    $('modal-stats').style.display = '';
  } else $('modal-stats').style.display = 'none';
  $('modal-message').classList.add('open');
  modalCallback = callback;
}
function closeModal() {
  resumeAudio();
  $('modal-message').classList.remove('open');
  const cb = modalCallback; modalCallback = null;
  if (cb) cb();
}
function closeModalSilent() {
  modalCallback = null;
  $('modal-message').classList.remove('open');
}
$('modal-ok').onclick = closeModal;
$('modal-menu').onclick = () => { closeModalSilent(); toMenu(); };

function closeOverlays() { ['menu-pause', 'menu-rules', 'menu-settings', 'menu-spin'].forEach(id => $(id).classList.remove('open')); }
function anyOverlay() { return document.querySelector('.ku-overlay.open') !== null || !!document.querySelector('.kn-ov'); }
function toMenu() {
  closeModalSilent(); closeOverlays(); closeChoice();
  if (isNet()) leaveNet(); else saveGame(true);
  solo = null;
  showScreen('menu');
  initGame(menuKind, 1); renderMenu();
}

// Пауза / правила / настройки
let returnTo = null;
function openPause() {
  if (anyOverlay()) return;
  const online = isNet();
  $('btn-restart').style.display = online ? 'none' : '';   // по сети новая партия — через «Играть снова»
  $('pause-actions').classList.toggle('net', online);
  $('pause-sub').textContent = $('game-title').textContent + (statusText ? ' · ' + statusText : '');
  renderSettings();
  $('menu-pause').classList.add('open');
}
$('btn-pause').onclick = e => { e.currentTarget.blur(); openPause(); };
$('btn-menu').onclick = e => { e.currentTarget.blur(); openPause(); };
$('btn-resume').onclick = $('btn-pause-x').onclick = () => $('menu-pause').classList.remove('open');
$('btn-restart').onclick = () => { $('menu-pause').classList.remove('open'); if (!isNet()) { if (isTrain()) solo.shots = solo.pots = 0; initGame(gameState.kind, gameState.breaker); saveGame(); } };
$('btn-quit').onclick = toMenu;
function openSub(id, from) {
  returnTo = from || null;
  if (from) $(from).classList.remove('open');
  $(id).classList.add('open');
}
function closeSub(id) {
  $(id).classList.remove('open');
  if (returnTo) $(returnTo).classList.add('open');
  returnTo = null;
}
$('btn-rules').onclick = () => openSub('menu-rules');
$('btn-rules2').onclick = () => openSub('menu-rules', 'menu-pause');
$('btn-rules-close').onclick = $('btn-rules-x').onclick = () => closeSub('menu-rules');
$('btn-settings').onclick = () => { renderSettings(); openSub('menu-settings'); };
$('btn-settings2').onclick = e => { e.currentTarget.blur(); if (anyOverlay()) return; renderSettings(); openSub('menu-settings'); };
$('btn-settings-close').onclick = $('btn-settings-x').onclick = () => closeSub('menu-settings');

// Настройки стола есть в двух местах — в окне «Настройки» (из главного меню) и в меню партии
function renderSettings() {
  document.querySelectorAll('.bl-swatches').forEach(box => {
    box.innerHTML = '';
    themes.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = 'bl-swatch' + (i === currentThemeIndex ? ' active' : '');
      b.style.setProperty('--cl', t.cloth); b.style.setProperty('--hi', rgba(mixRgb(hexRgb(t.cloth), [255, 255, 255], 0.18)));
      b.title = t.name; b.setAttribute('aria-label', 'Сукно: ' + t.name);
      b.onclick = () => { currentThemeIndex = i; savePrefs(); renderSettings(); };
      box.appendChild(b);
    });
  });
  document.querySelectorAll('.bl-theme-label').forEach(el => { el.textContent = 'Сукно: ' + themes[currentThemeIndex].name; });
  paintHero();
  document.querySelectorAll('input[data-opt="numbers"]').forEach(el => { el.checked = showNumbers; });
  document.querySelectorAll('input[data-opt="shootbtn"]').forEach(el => { el.checked = shootByButton; });
  document.querySelectorAll('input[data-opt="loupe"]').forEach(el => { el.checked = aimLoupe; });
  const segVal = { traj: trajMode, depth: String(trajDepth), view: view3d ? '3d' : '2d' };
  document.querySelectorAll('[data-seg]').forEach(seg => {
    seg.querySelectorAll('button[data-v]').forEach(b => b.classList.toggle('active', b.dataset.v === segVal[seg.dataset.seg]));
  });
  document.querySelectorAll('[data-depth-row]').forEach(el => el.classList.toggle('off', trajMode !== 'full'));
  document.querySelectorAll('.bl-view-btn').forEach(b => { b.textContent = view3d ? '2D' : '3D'; b.classList.toggle('on', view3d); });
}
document.querySelectorAll('input[data-opt]').forEach(el => {
  el.onchange = () => {
    if (el.dataset.opt === 'numbers') showNumbers = el.checked;
    else if (el.dataset.opt === 'shootbtn') setShootMode(el.checked);
    else if (el.dataset.opt === 'loupe') aimLoupe = el.checked;
    savePrefs(); renderSettings();
  };
});
document.querySelectorAll('[data-seg]').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b) return;
  const v = b.dataset.v;
  if (seg.dataset.seg === 'traj') trajMode = v === 'full' ? 'full' : 'short';
  else if (seg.dataset.seg === 'depth') trajDepth = +v;
  else if (seg.dataset.seg === 'view') setView3d(v === '3d');
  savePrefs(); renderSettings();
}));
// режим удара: кнопкой «Ударить» (сила остаётся, пока её не поменяют) или сразу при отпускании шкалы
function setShootMode(on) {
  shootByButton = !!on;
  if (!shootByButton) { gameState.aimPower = 0; }
  layout(); setPowerUI(gameState.aimPower);
}
// вид стола: 2D сверху или 3D
function setView3d(on) {
  if (on && !V3.available()) { toast('3D-вид недоступен: браузер не поддерживает WebGL', 'bad'); on = false; }
  view3d = !!on;
  $('board-box').classList.toggle('v3', view3d);
  V3.show(view3d);
  savePrefs(); renderSettings(); layout();
}
document.querySelectorAll('.bl-view-btn').forEach(b => { b.onclick = e => { e.currentTarget.blur(); setView3d(!view3d); }; });

async function startLocal(mode) {
  if (loadSave() && !await KuArcade.confirm('Начать новую партию? Незаконченная пропадёт.', { ok: 'Новая партия' })) return;
  resumeAudio(); if (isNet()) leaveNet();
  solo = mode === 'ai' ? { mode, level: aiLevel } : mode === 'train' ? { mode, shots: 0, pots: 0 } : null;
  showScreen('game'); initGame(menuKind, 1); saveGame();
}
$('btn-local').onclick = () => startLocal(null);
$('btn-ai').onclick = () => startLocal('ai');
$('btn-train').onclick = () => startLocal('train');
$('btn-continue').onclick = () => { resumeAudio(); continueGame(); };
$('level-seg').addEventListener('click', e => { const b = e.target.closest('button[data-l]'); if (b) { aiLevel = +b.dataset.l; savePrefs(); renderMenu(); } });
document.querySelectorAll('[data-tr]').forEach(b => { b.onclick = e => { e.currentTarget.blur(); $('menu-pause').classList.remove('open'); if (b.dataset.tr === 'undo') trainUndo(); else trainHand(); }; });
$('btn-net').onclick = openNetLobby;
// Вид пирамиды в меню
const KIND_NOTE = {
  free: 'Битком может быть любой шар. Фол — сопернику штрафной шар и выбор: бить или передать удар.',
  moscow: 'Биток — только жёлтый. Свояк — снимаешь шар себе и бьёшь с руки из дома (первым — по шару вне дома).'
};
function renderKind() {
  document.querySelectorAll('#kind-seg button[data-k]').forEach(b => b.classList.toggle('active', b.dataset.k === menuKind));
  $('kind-note').textContent = KIND_NOTE[menuKind];
}
$('kind-seg').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  menuKind = b.dataset.k === 'moscow' ? 'moscow' : 'free'; savePrefs(); renderKind();
});
