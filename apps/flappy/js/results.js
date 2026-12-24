'use strict';
/* ═══ Конец партии ═══ */
function recordRun() {
  const r = G.run;
  if (!r || !G.started || G.recorded) return null;
  G.recorded = true;
  const m = G.mode, ms = stats.modes[m], secs = Math.round(r.t / FE.HZ);
  const scored = m === 'classic' || m === 'hard' || (m === 'daily' && G.counted);   // тренировка дня — вне зачёта
  const res = { medal: '', newBest: false };
  ms.games++; ms.passes += r.passes; ms.flaps += r.flaps; ms.time += secs;
  if (m === 'train') {
    ms.clean += r.clean; ms.hits += r.hits; ms.best = Math.max(ms.best, r.score);
    res.newBest = r.bestStreak > G.bestAtStart;
    ms.bestStreak = Math.max(ms.bestStreak, r.bestStreak);
  } else if (scored) {
    ms.sum += r.score;
    res.medal = FE.medalFor(r.score);
    if (res.medal) stats.medals[res.medal]++;
    res.newBest = r.score > G.bestAtStart;
    ms.best = Math.max(ms.best, r.score);
    if (m === 'daily') liveBest();
  }
  const e = { t: Date.now(), m, s: r.score, dur: secs };
  if (res.medal) e.md = res.medal;
  if (m === 'train') Object.assign(e, { p: G.preset, c: r.clean, h: r.hits, k: r.bestStreak, n: r.passes });
  if (m === 'daily') Object.assign(e, { d: G.dayKey, a: G.counted ? G.attempt : 0 });
  history.unshift(e);
  if (history.length > 30) history.length = 30;
  saveStats(); store.set(KEYS.hist, history);
  checkAch(r, scored);
  return res;
}
function checkAch(r, scored) {
  const m = G.mode, sc = r.score;
  if (r.passes >= 1) award('first');
  if (scored) {
    for (const md of FE.MEDALS) if (sc >= md.at) award(md.id);
    if (m === 'hard' && sc >= 10) award('hard10');
    if (m === 'hard' && sc >= 25) award('hard25');
    if (sc === 0) award('oops');
  }
  if (m === 'daily') { award('daily1'); if (daysPlayed() >= 5) award('daily5'); }
  if (m === 'train') { if (r.bestStreak >= 25) award('clean25'); if (r.bestStreak >= 50) award('clean50'); }
  if (totalOf('passes') >= 500) award('pipes500');
  if (totalOf('games') >= 50) award('games50');
  if (SKINS.filter(skinOpen).length >= 5) award('flock');
}
// при показе итога партии новые достижения пишутся в карточку (achSink), иначе — тостами
let achSink = null;
function award(id) {
  if (unlocked[id]) return;
  unlocked[id] = Date.now(); saveAch();
  const a = ACH.find(x => x.id === id), sk = SKINS.find(s => s.ach === id);
  if (achSink) { achSink.push(a.icon + ' ' + a.name + (sk ? ' → 🐤 ' + sk.name : '')); return; }
  queueToast(`🏅 Достижение: ${a.name}`, 'gold');
  if (sk) queueToast(`🐤 Новая птица: ${sk.name} — выберите её в меню`, 'good');
  sfx.ach();
}
// итог партии: после падения (dying) или по «Завершить тренировку» (force)
function showOver(force) {
  if (G.state !== 'dying' && !force) return;
  G.state = 'over';
  achSink = [];
  const res = recordRun() || { medal: '', newBest: false };
  const got = achSink; achSink = null;
  fillOver(res);
  $('over-ach').textContent = got.length ? '🏅 Новое: ' + got.join(' · ') : '';
  $('over-ach').hidden = !got.length;
  if (got.length) sfx.ach();
  $('ov-over').classList.add('open');
  if (res.medal) { sfx.medal(); vib([20, 40, 20]); }
  // защита от случайного тапа: кнопки включаются через 0,4 с (полоска на кнопках показывает ожидание)
  G.locked = true;
  for (const id of ['btn-again', 'btn-o-menu']) { const b = $(id); b.disabled = true; b.classList.remove('fp-wait'); void b.offsetWidth; b.classList.add('fp-wait'); }
  clearTimeout(G.lockTimer);
  G.lockTimer = setTimeout(() => { G.locked = false; $('btn-again').disabled = false; $('btn-o-menu').disabled = false; }, LOCK_MS);
}
function fillOver(res) {
  const r = G.run, m = G.mode, train = m === 'train';
  let title = 'ИГРА ОКОНЧЕНА', cls = 'lose', sub = '', note = '', againTxt = '🔄 Ещё раз';
  const rows = [];
  const time = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const secs = Math.round(r.t / FE.HZ);
  if (train) {
    title = 'ТРЕНИРОВКА'; cls = 'win'; sub = 'Трубы: ' + PRESET_NAME[G.preset].toLowerCase();
    const pct = r.passes ? Math.round(r.clean / r.passes * 100) : 0;
    rows.push(['Пролётов', fmt(r.passes)], ['Чистых', `${fmt(r.clean)} (${pct}%)`], ['Касаний', fmt(r.hits)], ['Лучшая серия', fmt(r.bestStreak)], ['Время', time(secs)]);
  } else if (m === 'daily') {
    const rec = dayPeek(G.dayKey), left = DAILY_TRIES - rec.a;
    if (G.counted) { title = `ПОПЫТКА ${G.attempt} ИЗ 3`; sub = 'Испытание дня · ' + dayLabel(G.dayKey); }
    else { title = 'ВНЕ ЗАЧЁТА'; sub = 'Испытание дня · тренировка на тех же трубах'; }
    rows.push(['Рекорд дня', fmt(rec.b)], ['Зачётных попыток осталось', String(left)], ['Серия дней', fmt(dailyStreak())]);
    againTxt = left > 0 ? `🔄 Попытка ${rec.a + 1} из 3` : '🔄 Потренироваться на этих трубах';
    if (left === 0) note = 'Зачётные попытки на сегодня закончились. Новое испытание — завтра.';
  } else {
    rows.push(['Рекорд', fmt(stats.modes[m].best)], ['Взмахов', fmt(r.flaps)], ['Время', time(secs)]);
  }
  if (!train && (m !== 'daily' || G.counted)) {
    const next = FE.MEDALS.find(x => r.score < x.at);
    if (next && !note) note = `До медали «${next.name}» — ещё ${next.at - r.score} ${plural(next.at - r.score, 'очко', 'очка', 'очков')}.`;
  }
  const h = $('over-h'); h.textContent = title; h.className = cls;
  $('over-sub').textContent = sub; $('over-sub').hidden = !sub;
  $('over-best').textContent = train ? '🏆 ЛУЧШАЯ СЕРИЯ!' : m === 'daily' ? '🏆 РЕКОРД ДНЯ!' : '🏆 НОВЫЙ РЕКОРД!';
  $('over-best').hidden = !res.newBest;
  $('over-score').textContent = fmt(r.score);
  const md = $('over-medal');
  md.hidden = train;
  md.className = 'medal ' + (res.medal || 'none') + (res.medal ? ' earned' : '');
  md.textContent = res.medal ? MEDAL_ICON[res.medal] : '—';
  md.title = res.medal ? 'Медаль: ' + FE.MEDALS.find(x => x.id === res.medal).name : 'Без медали';
  $('over-stats').innerHTML = rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
  $('over-note').textContent = note; $('over-note').hidden = !note;
  $('btn-again').textContent = againTxt;
}
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };

/* ═══ Показатели ═══ */
function stat(i) { const el = $('hs' + i); return { el, label: el.querySelector('span'), val: el.querySelector('b') }; }
function setupHud() {
  const train = G.mode === 'train';
  const s2 = stat(2), s3 = stat(3);
  s2.label.textContent = train ? 'Чистые' : G.mode === 'daily' ? 'Рекорд дня' : 'Рекорд';
  s2.el.className = 'ku-stat ' + (train ? 'good' : 'gold');
  s3.label.textContent = train ? 'Серия' : 'Тема';
  s3.el.className = 'ku-stat ' + (train ? 'gold' : 'c2');
  s3.el.querySelector('.ku-pbar').hidden = train;
  s3.val.classList.toggle('fp-theme', !train);
  $('hs4').hidden = !train;
  $('best-top-l').textContent = train ? 'СЕРИЯ' : G.mode === 'daily' ? 'РЕКОРД ДНЯ' : 'РЕКОРД';
  $('screen-game').classList.toggle('fp-train', train);
  setTitle();
}
function setTitle() {
  let t = { classic: 'КЛАССИКА', hard: 'ХАРДКОР', daily: 'ИСПЫТАНИЕ', train: 'ТРЕНИРОВКА' }[G.mode];
  if (G.mode === 'daily' && G.started) t = G.counted ? `ИСПЫТАНИЕ · ${G.attempt}/3` : 'ВНЕ ЗАЧЁТА';
  $('g-title').textContent = t;
}
function setVal(i, v, pop) {
  const b = stat(i).val, s = String(v);
  if (b.textContent !== s) { b.textContent = s; if (pop) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } }
}
function curBest() {
  const r = G.run;
  if (G.mode === 'daily') return G.counted ? Math.max(dayPeek(G.dayKey).b, r.score) : dayPeek(G.dayKey).b;
  return Math.max(stats.modes[G.mode].best, r.score);
}
function hud(pop) {
  const r = G.run;
  if (!r) return;
  $('score-top').textContent = r.score; $('best-top').textContent = G.mode === 'train' ? r.streak : curBest();
  setVal(1, r.score, pop);
  if (G.mode === 'train') { setVal(2, r.clean, pop); setVal(3, r.streak, pop); setVal(4, r.hits, pop); return; }
  setVal(2, curBest());
  const s3 = stat(3);
  s3.val.textContent = themeName(G.theme); s3.val.style.setProperty('--fp', themeTint(G.theme));
  s3.el.querySelector('.ku-pbar i').style.width = (r.score % 10) * 10 + '%';
}
