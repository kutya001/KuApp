'use strict';
/* ═══ Итог партии ═══ */
// записать результат: статистика, «Слово дня», история, достижения → { newBest, ach }
function recordResult(win, gaveUp, silent) {
  clockStop();
  G.over = true; G.win = win; G.gaveUp = !!gaveUp;
  const n = G.guesses.length, rec = recOf(G.mode, G.L), prevBest = rec.best;
  if (G.mode === 'daily') {
    if (!(rec.day && rec.day >= G.date)) WE.addResult(rec, win, n, G.date);     // каждый день учитывается один раз
  } else {
    WE.addResult(rec, win, n);
  }
  saveStats();
  persist();
  if (!gaveUp) KuArcade.finish(win ? 'win' : 'loss', win ? { score: n, lower: true, mode: G.mode + ' ' + G.L } : {});
  hist.unshift({ t: Date.now(), m: G.mode, L: G.L, w: G.target, n: win ? n : 0, h: G.hard, d: G.num, r: G.results.map(WE.packRes).join('.'),
    s: Math.round(G.t / 1000), gu: !!gaveUp });
  saveHist();
  const ach = checkAch(!!silent);
  return { newBest: win && rec.best > prevBest && rec.best >= 2, ach };
}
function finishAnim(win, info) {
  busy = false;
  updateHeader();
  const r = G.guesses.length - 1, g = G;
  if (win) {
    if (animOn()) for (let c = 0; c < G.L; c++) later(() => { const t = tileAt(r, c); t.classList.remove('flip', 'jump'); void t.offsetWidth; t.classList.add('jump'); }, c * 90);
    sfx.win(); vib([30, 50, 30, 50, 80]);
    toast(['Гениально!', 'Великолепно!', 'Отлично!', 'Хорошо!', 'Неплохо!', 'Фух!'][Math.min(r, 5)], 'good', 1600);
  } else { sfx.lose(); vib(150); }
  say(win ? 'Победа! Слово ' + G.target + ' угадано с попытки ' + (r + 1) + '.' : 'Попытки закончились. Загаданное слово: ' + G.target + '.');
  later(() => { if (G === g && screen === 'game') showOver(info); }, win ? 1200 + (animOn() ? G.L * 90 : 0) : 700);
}
async function giveUp() {
  if (!G || G.over || busy || !G.guesses.length) return;
  const ok = await KuArcade.confirm('Слово будет показано, партия засчитается как поражение' + (recOf(G.mode, G.L).cur > 0 ? ', серия прервётся.' : '.'),
    { title: 'СДАТЬСЯ?', ok: '🏳 Сдаться', cancel: 'Отмена', danger: true });
  if (!ok || !G || G.over || busy) return;
  closeAll();
  const info = recordResult(false, true);
  renderBoard(); updateHeader(); sfx.lose();
  showOver(info);
}
// до первой попытки слово свободной игры можно сменить без последствий
function newWordFree() {
  if (!G || G.mode !== 'free' || G.over || G.guesses.length) return;
  closeAll();
  startFree(G.L, true);
}

function renderDist(el, rec, highlight) {
  const max = Math.max(1, ...rec.dist);
  el.innerHTML = rec.dist.map((n, i) =>
    '<div class="dr' + (highlight === i + 1 ? ' cur' : '') + '"><b>' + (i + 1) + '</b>' +
    '<div class="bar" style="width:' + Math.max(8, Math.round(n / max * 100)) + '%">' + n + '</div></div>').join('');
}
// время до следующего «Слова дня» (полночь по часам устройства)
function untilMidnight() {
  const d = new Date(), m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  const s = Math.max(0, Math.floor((m - d) / 1000));
  return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function untilMidnightWords() {
  const d = new Date(), m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  const min = Math.max(1, Math.ceil((m - d) / 60000)), h = Math.floor(min / 60);
  return ((h ? h + '\u00a0ч ' : '') + (min % 60) + '\u00a0мин').replace(' ', '\u00a0');   // без переноса внутри
}
function updateNext() {
  const el = $('#over-next');
  if (!G || G.mode !== 'daily') { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = G.date === today() ? 'Следующее слово дня через <b>' + untilMidnight() + '</b>' : 'Уже доступно новое слово дня';
}
function showOver(info) {
  if (!G || !G.over) return;
  const te = document.querySelector('.ku-toast');
  if (te) te.classList.remove('show');                  // похвала «Отлично!» не наезжает на заголовок окна
  const g = G, rec = recOf(g.mode, g.L), n = g.guesses.length, h = $('#over-title');
  h.textContent = g.win ? (g.mode === 'daily' ? 'СЛОВО ДНЯ ОТГАДАНО!' : 'ПОБЕДА!') : 'НЕ УГАДАНО';
  h.className = g.win ? 'win' : 'lose';
  $('#over-best').hidden = !(info && info.newBest);
  $('#over-sub').textContent = g.win ? (n === 1 ? 'С первой попытки!' : 'Угадано за ' + n + ' ' + plural(n, 'попытку', 'попытки', 'попыток'))
    : g.gaveUp ? 'Вы сдались. Загаданное слово' : 'Загаданное слово';
  $('#over-word').textContent = g.target;
  const st = WE.streakOf(rec, g.mode === 'daily' ? today() : '');
  $('#over-stats').innerHTML = [['Попытки', g.win ? n + ' из ' + TRIES : '—'], ['Время', WE.fmtTime(g.t)],
    [g.mode === 'daily' ? 'Серия дней' : 'Серия', st], ['Побед', WE.winRate(rec) + '%']]
    .map(([a, b]) => '<div>' + a + '<b>' + b + '</b></div>').join('');
  renderDist($('#over-dist'), rec, g.win ? n : 0);
  const oa = $('#over-ach');
  oa.hidden = !(info && info.ach.length);
  if (info && info.ach.length) {
    oa.textContent = info.ach.length > 1 ? '🏅 Новые достижения: ' : '🏅 Новое достижение: ';
    const b = document.createElement('b'); b.textContent = info.ach.map(a => a.title).join(', '); oa.appendChild(b);
    setTimeout(sfx.ach, 400);
  }
  updateNext();
  $('#o-main').textContent = g.mode === 'daily' ? '🎲 Свободная игра' : '🎲 Новое слово';
  updateHeader();
  openOv('ov-over');
}

/* ═══ Шапка ═══ */
function updateHeader() {
  if (!G) return;
  $('#g-title').textContent = G.mode === 'daily' ? 'СЛОВО ДНЯ №' + G.num : 'СВОБОДНАЯ ИГРА';
  const n = G.guesses.length;
  $('#g-sub').textContent = WE.lettersWord(G.L).toUpperCase() + ' · ' +
    (G.over ? (G.win ? '✓ ' + n + '/' + TRIES : '✗ ' + 'X/' + TRIES) : Math.min(n + 1, TRIES) + '/' + TRIES) + (G.hard ? ' · ★' : '');
  const rec = recOf(G.mode, G.L);
  $('#hud-streak').textContent = WE.streakOf(rec, G.mode === 'daily' ? today() : '');
  $('#hud-best').textContent = rec.best;
  $('#hud-rate').textContent = WE.winRate(rec) + '%';
  $('#hud').firstElementChild.firstElementChild.textContent = G.mode === 'daily' ? 'Серия дней' : 'Серия';
  $('#btn-pause').hidden = G.over;
  $('#btn-result').hidden = !G.over;
  $('#kbd').classList.toggle('off', G.over);
}
