'use strict';
/* ═══════════════════════════════════════════════════════════════
 * РЕЖИМЫ И МЕНЮ: новая игра, судоку дня, кампания, дуэль, статистика, настройки
 * ═════════════════════════════════════════════════════════════ */
const OVERLAYS = ['ov-new', 'ov-camp', 'ov-stats', 'ov-settings', 'ov-rules', 'ov-pause', 'ov-win', 'ov-lose', 'ov-dend', 'ov-gen'];
const isOpen = id => $(id).classList.contains('open');
/* Окна — диалоги: role="dialog" и aria-modal, при открытии фокус переходит в окно, при закрытии возвращается,
 * Tab не уходит под окно (см. клавиатуру) */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const focusables = root => Array.from(root.querySelectorAll(FOCUSABLE)).filter(x => !x.hidden && x.offsetParent !== null);
const focusBack = {};
OVERLAYS.forEach(id => {
  const box = $(id).querySelector('.ku-modal, .ku-card'), h = box && box.querySelector('h2');
  if (!box) return;
  box.setAttribute('role', id === 'ov-gen' ? 'alertdialog' : 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.tabIndex = -1;
  if (h) { if (!h.id) h.id = id + '-h'; box.setAttribute('aria-labelledby', h.id); }
});
function focusInto(id) {
  requestAnimationFrame(() => {
    const ov = $(id);
    if (!ov.classList.contains('open') || ov.contains(document.activeElement)) return;
    const f = focusables(ov);
    (f[0] || ov.querySelector('[role=dialog],[role=alertdialog]')).focus({ preventScroll: true });
  });
}
// (const, а не function: объявление функции open/close на верхнем уровне подменило бы window.open / window.close)
const open = id => {
  const ov = $(id);
  if (!ov.classList.contains('open')) {
    const a = document.activeElement;
    focusBack[id] = a && a !== document.body && !ov.contains(a) ? a : null;
    ov.classList.add('open');
    focusInto(id);
  }
  syncClock();
};
const close = id => {
  const ov = $(id), was = ov.classList.contains('open');
  ov.classList.remove('open');
  syncClock();
  if (!was) return;
  const back = focusBack[id]; focusBack[id] = null;
  // фокус возвращается, только если он был в этом окне (а не ушёл в следующее)
  if ((ov.contains(document.activeElement) || document.activeElement === document.body) && back && back.isConnected && back.offsetParent !== null) back.focus({ preventScroll: true });
};
const closeAll = () => OVERLAYS.forEach(id => { if (isOpen(id)) close(id); });

function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  if (name === 'menu') refreshMenu();
  else { layout(); afterChange(true); }
  syncClock();
}

/* ── Мини-картинки версий ── */
const SAMPLE_REG = '000011111000111222300142225333442525334442555334447558366667758666777888667778888';
const SAMPLE_CAGES = [[1, 10], [55, 64, 65, 73], [6, 7, 8, 15, 16, 17], [44, 53, 62], [23, 32], [68, 69, 70, 71, 78], [11, 12, 20, 21],
  [0, 9, 18, 19], [4, 13, 22], [51, 60, 61], [29, 30, 31], [48, 57, 58], [36, 45, 54], [37, 38, 39, 40, 46], [66, 67, 74, 75, 76, 77],
  [27, 28], [5, 14], [2, 3], [25, 26, 34, 35], [24, 33, 42], [41, 49, 50, 59], [47, 56], [79, 80], [63, 72], [43, 52]];
const previewCache = {};
function previewSVG(vid) {
  if (previewCache[vid]) return previewCache[vid];
  const n = vid === 'mini' ? 6 : 9, S = 72, p = 2, cs = (S - 2 * p) / n, f = x => Math.round(x * 10) / 10;
  const bw = 3, bh = n === 6 ? 2 : 3, per = n / bw;
  const C = previewPalette();
  let h = `<svg viewBox="0 0 ${S} ${S}" aria-hidden="true">`;
  for (let i = 0; i < n * n; i++) {
    const r = (i / n) | 0, c = i % n;
    let fill = C.cell;
    if (vid === 'jigsaw') fill = C.jig(+SAMPLE_REG[i]);
    else { const b = ((r / bh) | 0) * per + ((c / bw) | 0); if ((((b / per) | 0) + (b % per)) % 2 === 0) fill = C.alt; }
    if (vid === 'diag' && (r === c || r + c === n - 1)) fill = C.diag;
    if (vid === 'hyper' && [[1, 1], [1, 5], [5, 1], [5, 5]].some(([r0, c0]) => r >= r0 && r < r0 + 3 && c >= c0 && c < c0 + 3)) fill = C.win;
    h += `<rect x="${f(p + c * cs + .4)}" y="${f(p + r * cs + .4)}" width="${f(cs - .8)}" height="${f(cs - .8)}" rx="1" fill="${fill}"/>`;
  }
  const P = (x, y) => `${f(p + x * cs)} ${f(p + y * cs)}`;
  if (vid === 'jigsaw') {
    for (let g = 0; g < 9; g++) {
      const cells = []; for (let i = 0; i < 81; i++) if (+SAMPLE_REG[i] === g) cells.push(i);
      for (const lp of loopsOf(cells, 9)) h += `<path d="M${lp.map(q => P(q[0], q[1])).join('L')}Z" fill="none" stroke="${C.line}" stroke-width="1.1" stroke-linejoin="round"/>`;
    }
  } else {
    for (let k = 1; k < n / bw; k++) h += `<line x1="${f(p + k * bw * cs)}" y1="${p}" x2="${f(p + k * bw * cs)}" y2="${S - p}" stroke="${C.line}" stroke-width="1.1"/>`;
    for (let k = 1; k < n / bh; k++) h += `<line x1="${p}" y1="${f(p + k * bh * cs)}" x2="${S - p}" y2="${f(p + k * bh * cs)}" stroke="${C.line}" stroke-width="1.1"/>`;
  }
  if (vid === 'killer') {
    for (const cg of SAMPLE_CAGES) for (const lp of loopsOf(cg, 9)) {
      const m = lp.length, pts = lp.map((q, k) => {
        let x = p + q[0] * cs, y = p + q[1] * cs;
        for (const [A, B] of [[lp[(k - 1 + m) % m], q], [q, lp[(k + 1) % m]]]) { const dx = Math.sign(B[0] - A[0]), dy = Math.sign(B[1] - A[1]); x += -dy * 1.4; y += dx * 1.4; }
        return f(x) + ' ' + f(y);
      });
      h += `<path d="M${pts.join('L')}Z" fill="none" stroke="${C.cage}" stroke-width=".8" stroke-dasharray="1.6 1.2"/>`;
    }
  }
  h += `<rect x="${p}" y="${p}" width="${S - 2 * p}" height="${S - 2 * p}" rx="3" fill="none" stroke="${C.line}" stroke-width="1.3"/></svg>`;
  return (previewCache[vid] = h);
}

/* ── Меню ── */
function describeSave(sv) {
  const what = sv.mode === 'daily' ? 'Судоку дня' : sv.mode === 'camp' ? `Кампания ${sv.ch + 1}.${sv.lv + 1}` : labelOf(sv.P.vid, sv.P.diff);
  let tot = 0, ok = 0;
  for (let i = 0; i < sv.P.N2; i++) if (!sv.P.puz[i]) { tot++; if (sv.board[i] === sv.P.sol[i]) ok++; }
  return `${what} · ${fmt(sv.t / 1000)} · ${tot ? Math.round(ok / tot * 100) : 0}%`;
}
function totalStars() { let s = 0; for (const k in camp) s += camp[k].s; return s; }
function refreshMenu() {
  paperDate();
  const sv = loadSave();
  $('btn-continue').hidden = !sv;
  if (sv) $('best-continue').textContent = describeSave(sv);
  const today = dateKey(), dd = dailyOf(today), done = stats.daily.days[today], streak = dailyStreak();
  $('best-daily').textContent = `${WEEKDAYS[new Date().getDay()]} · ${labelOf(dd.vid, dd.diff)}` + (done ? ` · ✓ ${fmt(done.t)}` : '') + (streak ? ` · 🔥 ${streak}` : '');
  const st = stats.by[settings.vid + '-' + settings.diff];
  $('best-new').textContent = labelOf(settings.vid, settings.diff) + (st && st.b ? ' · рекорд ' + fmt(st.b) : '');
  $('best-camp').textContent = `★ ${totalStars()}/${CHAPTERS.length * 24}`;
  // неделя судоку дня
  let html = '';
  const d0 = new Date(); d0.setDate(d0.getDate() - 6);
  for (let k = 0; k < 7; k++) {
    const d = new Date(d0); d.setDate(d0.getDate() + k);
    const key = dateKey(d), ok = !!stats.daily.days[key];
    html += `<i class="${ok ? 'done' : ''}${k === 6 ? ' today' : ''}" title="${key}"><b>${ok ? '✓' : d.getDate()}</b>${WEEKDAYS[d.getDay()]}</i>`;
  }
  $('week').innerHTML = html;
  let won = 0; for (const k in stats.by) won += stats.by[k].w;
  $('menu-stats').textContent = `Решено головоломок: ${won} • Очки: ${stats.score}` + (stats.daily.best ? ` • Лучшая серия: ${stats.daily.best} дн.` : '');
}

/* ── Запуск партии: головоломка из запаса / кэша или генерация (с индикатором) ── */
let startToken = 0, launchFrom = null;
// «Отмена» генерации или ошибка: вернуться туда, откуда начали (пауза, итог партии), иначе — в меню, если партии нет
function backFromLaunch() {
  const from = launchFrom; launchFrom = null;
  if (screen !== 'game' || !G) return;
  if (from) { open(from); if (from === 'ov-pause') boardEl.classList.add('paused'); return; }
  if (G.over) toMenu();
}
async function launch(cfg, getPuzzle) {
  const token = ++startToken;
  launchFrom = ['ov-pause', 'ov-win', 'ov-lose'].find(isOpen) || null;
  if (genBusy) Gen.cancel('fg');                             // прежняя генерация больше не нужна
  closeAll(); closeHint(true);
  genBusy = true; syncClock();
  const slow = cfg.diff >= 3 || cfg.vid === 'killer' || cfg.vid === 'jigsaw';
  $('gen-sub').textContent = slow ? 'Подбираем головоломку с единственным решением — сложные ищутся чуть дольше' : 'Подбираем головоломку с единственным решением';
  const showT = setTimeout(() => { if (token === startToken) open('ov-gen'); }, 160);
  try {
    const p = await getPuzzle();
    if (token !== startToken) return false;
    clearTimeout(showT); close('ov-gen');
    genBusy = false;
    launchFrom = null;
    setupGame(cfg, p, null);
    if (cfg.mode !== 'duel' && !cfg.replay) { statOf(p.vid, p.diff).p++; saveStats(); }
    showScreen('game');
    saveNow();
    return true;
  } catch (e) {
    if (token === startToken) { clearTimeout(showT); close('ov-gen'); genBusy = false; toast('Не удалось подобрать головоломку: ' + (e && e.message || e), 'bad', 3500); backFromLaunch(); }
    return false;
  } finally {
    if (token === startToken) { clearTimeout(showT); close('ov-gen'); genBusy = false; syncClock(); }
  }
}
$('gen-cancel').onclick = () => { startToken++; Gen.cancel('fg'); genBusy = false; close('ov-gen'); backFromLaunch(); syncClock(); };

// новая партия поверх сохранённой с прогрессом — спросить
async function confirmDropSave() {
  const sv = loadSave();
  const progress = sv && (sv.t >= 30000 || sv.board.some((v, i) => v !== sv.P.puz[i]) || sv.notes.some(x => x));
  if (!progress || !window.KuArcade || !KuArcade.confirm) return true;
  const yes = await KuArcade.confirm(`Сохранённая партия будет потеряна: ${describeSave(sv)}.`, { title: 'НАЧАТЬ НОВУЮ?', ok: 'Начать новую', cancel: 'Отмена' });
  syncClock();
  return yes;
}
async function startNormal(vid, diff, ask) {
  if (ask && !(await confirmDropSave())) return;
  leaveDuel();
  settings.vid = vid; settings.diff = diff; saveSettings();
  const ok = await launch({ mode: 'normal', vid, diff }, () => Promise.resolve(takePool(vid, diff) || Gen.make(vid, diff, randSeed(), 'fg')));
  if (ok) setTimeout(() => refillPool(vid, diff), 1500);
}
async function startDaily(ask) {
  const key = dateKey(), dd = dailyOf(key), sv = loadSave();
  if (sv && sv.mode === 'daily' && sv.date === key) { continueGame(); return; }
  const done = stats.daily.days[key];
  if (done && window.KuArcade && KuArcade.confirm) {
    const yes = await KuArcade.confirm(`Сегодняшнее судоку уже решено за ${fmt(done.t)}. Сыграть его ещё раз — без очков? Новое будет завтра.`, { title: 'УЖЕ РЕШЕНО', ok: 'Сыграть', cancel: 'Отмена' });
    syncClock();
    if (!yes) return;
  }
  if (ask && !(await confirmDropSave())) return;
  leaveDuel();
  await launch({ mode: 'daily', date: key, vid: dd.vid, diff: dd.diff, replay: !!done }, async () => {
    const c = cacheGet('daily-' + key);
    if (c) return c;
    const p = await Gen.make(dd.vid, dd.diff, dd.seed, 'fg');
    cachePut('daily-' + key, p);
    return p;
  });
}
async function startCamp(ch, lv, ask) {
  const sv = loadSave();
  if (sv && sv.mode === 'camp' && sv.ch === ch && sv.lv === lv) { continueGame(); return; }
  if (ask && !(await confirmDropSave())) return;
  leaveDuel();
  const vid = CHAPTERS[ch].vid, diff = CHAPTERS[ch].diffs[lv];
  // пройденный уровень — повтор: очки только за улучшение результата
  await launch({ mode: 'camp', ch, lv, vid, diff, replay: !!camp[ch + '-' + lv] }, async () => {
    const key = `camp-${ch}-${lv}`, c = cacheGet(key);
    if (c) return c;
    const p = await Gen.make(vid, diff, E.hash(`camp-v1-${ch}-${lv}`), 'fg');
    cachePut(key, p);
    return p;
  });
}
function nextLevel(ch, lv) {
  if (lv < 7) return levelOpen(ch, lv + 1) ? [ch, lv + 1] : null;
  if (ch < CHAPTERS.length - 1 && chapterOpen(ch + 1)) return [ch + 1, 0];
  return null;
}
function continueGame() {
  const sv = loadSave();
  if (!sv) { store.del(KEYS.save); refreshMenu(); toast('Сохранённая партия не найдена'); return; }
  AudioSys.init();
  startToken++; genBusy = false;
  leaveDuel();
  closeAll();
  setupGame({ mode: sv.mode, date: sv.date, ch: sv.ch, lv: sv.lv, vid: sv.P.vid, diff: sv.P.diff, replay: sv.replay, told: sv.told }, sv.p, sv);
  showScreen('game');
}
function newSame() {
  if (!G) return;
  if (G.duel) { duelAgain(); return; }
  if (G.mode === 'normal') startNormal(G.P.vid, G.P.diff, false);
}

function toMenu() {
  clearTimeout(endTimer);
  startToken++; genBusy = false;
  if (G && !G.over && !G.duel) saveNow();
  leaveDuel();
  if (G) G.paused = false;
  closeAll(); closeHint(true);
  showScreen('menu');
}

/* ── Выбор версии и сложности (новая игра и дуэль) ── */
let pick = { vid: 'classic', diff: 1, mode: 'new' };
function openPicker(mode) {
  pick = mode === 'duel' ? { vid: settings.dvid, diff: settings.ddiff, mode } : { vid: settings.vid, diff: settings.diff, mode };
  renderPicker();
  open('ov-new');
}
function renderPicker() {
  const duel = pick.mode === 'duel';
  $('new-title').textContent = duel ? '⚔️ Дуэль' : '🧩 Новая игра';
  $('new-vars').innerHTML = VARS.map(v => `<button class="sd-var${v.id === pick.vid ? ' active' : ''}" data-v="${v.id}" aria-pressed="${v.id === pick.vid}">${previewSVG(v.id)}<b>${v.name}</b><small>${v.desc}</small></button>`).join('');
  pick.diff = clampDiff(pick.vid, pick.diff);
  $('new-diff').querySelectorAll('button').forEach(b => {
    const d = +b.dataset.d;
    b.disabled = d > maxDiff(pick.vid);
    b.classList.toggle('active', d === pick.diff);
  });
  const st = stats.by[pick.vid + '-' + pick.diff];
  const tech = pick.vid === 'killer' ? KILLER_TECH[pick.diff] : pick.vid === 'mini' ? MINI_TECH[pick.diff] : DIFF_TECH[pick.diff];
  $('new-desc').innerHTML = `<b>${esc(labelOf(pick.vid, pick.diff))}.</b> ${esc(tech)}` +
    (duel ? '' : ` Норматив ★★★ — ${fmt(parOf(pick.vid, pick.diff))}.` + (st && st.w ? ` Решено: ${st.w}, рекорд — ${fmt(st.b)}.` : ''));
  $('duel-desc').hidden = !duel;
  $('new-foot').hidden = duel;
  $('duel-foot').hidden = !duel;
}
$('new-vars').addEventListener('click', e => {
  const b = e.target.closest('.sd-var'); if (!b) return;
  pick.vid = b.dataset.v; renderPicker();
});
$('new-diff').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  pick.diff = +b.dataset.d; renderPicker();
});
$('new-x').onclick = () => close('ov-new');
$('new-go').onclick = () => { close('ov-new'); startNormal(pick.vid, pick.diff, true); };
$('duel-local').onclick = () => { settings.dvid = pick.vid; settings.ddiff = pick.diff; saveSettings(); close('ov-new'); startDuelLocal(pick.vid, pick.diff); };
$('duel-net').onclick = () => { settings.dvid = pick.vid; settings.ddiff = pick.diff; saveSettings(); close('ov-new'); startDuelNet(pick.vid, pick.diff); };

/* ── Кампания ── */
let campCh = 0;
function openCamp() {
  campCh = 0;
  for (let ch = 0; ch < CHAPTERS.length; ch++) if (chapterOpen(ch) && campDone(ch) < 8) { campCh = ch; break; }
  renderCamp();
  open('ov-camp');
}
function renderCamp() {
  $('camp-chaps').innerHTML = CHAPTERS.map((c, k) => {
    const op = chapterOpen(k);
    return `<button class="sd-chap${k === campCh ? ' active' : ''}" data-ch="${k}" ${op ? '' : 'disabled'} aria-label="Глава ${k + 1}: ${VMAP[c.vid].name}${op ? '' : ' — закрыта'}">${previewSVG(c.vid)}<span>${op ? VMAP[c.vid].name.split(' ')[0] : '🔒'}</span><small>${campDone(k)}/8</small></button>`;
  }).join('');
  const C = CHAPTERS[campCh];
  let cur = -1;
  C.diffs.forEach((d, l) => { if (cur < 0 && levelOpen(campCh, l) && !camp[campCh + '-' + l]) cur = l; });
  $('camp-grid').innerHTML = C.diffs.map((d, l) => {
    const r = camp[campCh + '-' + l], op = levelOpen(campCh, l);
    const inner = !op ? `<b>🔒</b><small>Уровень ${l + 1}</small>` :
      `<b>${l + 1}</b><span class="st">${starsText(r ? r.s : 0)}</span><small>${r ? fmt(r.t) : DIFFS[d]}</small>`;
    return `<button class="lv d${d}${r ? ' done' : ''}${l === cur ? ' cur' : ''}" data-lv="${l}" ${op ? '' : 'disabled'} aria-label="Уровень ${l + 1}, ${DIFFS[d]}${op ? '' : ' — закрыт'}">${inner}</button>`;
  }).join('');
  let stars = 0; C.diffs.forEach((_, l) => { const r = camp[campCh + '-' + l]; if (r) stars += r.s; });
  $('camp-name').innerHTML = `Глава ${campCh + 1}: <b>${VMAP[C.vid].name}</b>`;
  $('camp-progress').innerHTML = `Пройдено <b>${campDone(campCh)}/8</b> · ★ <b>${stars}/24</b>`;
  const nx = campCh + 1;
  $('camp-note').textContent = nx < CHAPTERS.length && !chapterOpen(nx)
    ? `Ещё ${CHAPTER_OPEN - campDone(campCh)} ур. — и откроется глава «${VMAP[CHAPTERS[nx].vid].name}».`
    : `★ — решено, ★★ — не больше 1 ошибки и 1 подсказки, ★★★ — без ошибок и подсказок и не дольше норматива.`;
}
$('camp-chaps').addEventListener('click', e => { const b = e.target.closest('.sd-chap'); if (!b || b.disabled) return; campCh = +b.dataset.ch; renderCamp(); });
$('camp-grid').addEventListener('click', e => { const b = e.target.closest('.lv'); if (!b || b.disabled) return; close('ov-camp'); startCamp(campCh, +b.dataset.lv, true); });
$('camp-x').onclick = () => close('ov-camp');

/* ── Статистика ── */
let statsTab = 'classic';
function renderStats() {
  let won = 0, played = 0;
  for (const k in stats.by) { won += stats.by[k].w; played += stats.by[k].p; }
  $('stats-cards').innerHTML = `<div><b>${won}</b><span>решено из ${played}</span></div><div><b>${stats.score}</b><span>очков</span></div>` +
    `<div><b>🔥 ${dailyStreak()}</b><span>серия дней (лучшая ${stats.daily.best})</span></div>`;
  $('stats-tabs').innerHTML = VARS.map(v => `<button class="${v.id === statsTab ? 'active' : ''}" data-v="${v.id}">${v.name}</button>`).join('');
  let rows = '<tr><th>Сложность</th><th>Решено</th><th>Лучшее</th><th>Среднее</th><th>Серия</th></tr>';
  for (let d = 0; d <= maxDiff(statsTab); d++) {
    const r = stats.by[statsTab + '-' + d] || { p: 0, w: 0, b: 0, t: 0, s: 0, bs: 0 };
    rows += `<tr><td>${DIFFS[d]}</td><td>${r.w}${r.p ? ' / ' + r.p : ''}</td><td><b>${r.b ? fmt(r.b) : '—'}</b></td><td>${r.w ? fmt(r.t / r.w) : '—'}</td><td>${r.s}${r.bs ? ' (' + r.bs + ')' : ''}</td></tr>`;
  }
  $('stats-table').innerHTML = rows;
}
$('stats-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; statsTab = b.dataset.v; renderStats(); });
$('stats-x').onclick = $('stats-ok').onclick = () => close('ov-stats');
$('stats-reset').onclick = async () => {
  const yes = await KuArcade.confirm('Вся статистика, рекорды, серия судоку дня и звёзды кампании будут удалены.', { title: 'СБРОСИТЬ?', ok: 'Сбросить', cancel: 'Отмена', danger: true });
  if (!yes) return;
  stats.by = {}; stats.daily = { days: {}, best: 0 }; stats.score = 0; saveStats();
  for (const k in camp) delete camp[k]; saveCamp();
  renderStats(); refreshMenu();
  toast('Статистика сброшена');
};

/* ── Настройки ── */
function renderSettings() {
  document.querySelectorAll('#ov-settings [data-set]').forEach(seg => {
    const key = seg.dataset.set;
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('active', String(settings[key]) === b.dataset.v));
  });
  document.querySelectorAll('#ov-settings input[data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  document.querySelector('[data-limit-row]').style.opacity = settings.check === 'instant' ? '' : '.4';
}
document.querySelectorAll('#ov-settings [data-set]').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const key = seg.dataset.set;
  settings[key] = key === 'limit' ? +b.dataset.v : b.dataset.v;
  if (key === 'input' && G) G.lock = 0;
  if (key === 'pen') applyPen();
  saveSettings(); renderSettings();
  if (G && screen === 'game') afterChange(true);
}));
document.querySelectorAll('#ov-settings input[data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked;
  saveSettings();
  if (G && screen === 'game') afterChange(true);
}));
let settingsReturn = null;
function openSettings(from) {
  settingsReturn = from || null;
  if (from) $(from).classList.remove('open');
  renderSettings(); open('ov-settings');
}
$('settings-x').onclick = $('settings-ok').onclick = () => {
  const ret = settingsReturn; settingsReturn = null;
  if (ret) { $('ov-settings').classList.remove('open'); focusBack['ov-settings'] = null; $(ret).classList.add('open'); focusInto(ret); }
  else close('ov-settings');
  syncClock();
  // лимит ошибок мог стать меньше уже сделанных
  if (G && !G.over && !G.duel && screen === 'game' && !isOpen('ov-pause') && limitOf() && G.mistakes >= limitOf()) lose();
};

/* ── Правила ── */
let rulesReturn = null;
function openRules(from) { rulesReturn = from || null; if (from) $(from).classList.remove('open'); open('ov-rules'); }
function closeRules() {
  const ret = rulesReturn; rulesReturn = null;
  if (ret) { $('ov-rules').classList.remove('open'); focusBack['ov-rules'] = null; $(ret).classList.add('open'); focusInto(ret); }
  else close('ov-rules');
  syncClock();
}
$('rules-x').onclick = $('rules-ok').onclick = () => closeRules();

/* ── Пауза ── */
function openPause() {
  if (screen !== 'game' || !G || G.over || genBusy || anyOverlay()) return;
  closeHint();
  G.paused = !G.duel;
  boardEl.classList.toggle('paused', G.paused);
  saveNow();
  const duel = !!G.duel;
  $('pause-sub').textContent = `${labelOf(G.P.vid, G.P.diff)}${modeLabel() ? ' · ' + modeLabel().toLowerCase() : ''} · ${fmt(secs())}`;
  $('btn-restart').hidden = duel;
  $('btn-newsame').hidden = duel || G.mode !== 'normal';
  $('btn-pause-settings').hidden = duel;
  $('pause-note').textContent = duel ? (G.duel.net ? 'Выход из дуэли закроет комнату для соперника' : 'Дуэль не сохраняется') : 'Партия сохраняется — её можно продолжить из меню';
  $('btn-quit').textContent = duel ? 'Выйти из дуэли' : 'В меню';
  open('ov-pause');
}
function resume() {
  if (G) G.paused = false;
  boardEl.classList.remove('paused'); close('ov-pause');
  // лимит ошибок могли уменьшить в настройках
  if (G && !G.over && !G.duel && screen === 'game' && limitOf() && G.mistakes >= limitOf()) lose();
}
$('btn-pause').onclick = () => { AudioSys.init(); openPause(); };
$('btn-resume').onclick = () => resume();
$('btn-restart').onclick = async () => {
  const yes = await KuArcade.confirm('Ваши цифры и заметки будут стёрты, подсказанные цифры останутся. Время, ошибки и подсказки сохраняются; очистку можно отменить кнопкой «Отмена» на панели.',
                                     { title: 'ОЧИСТИТЬ ПОЛЕ?', ok: 'Очистить', cancel: 'Не очищать' });
  if (yes) { resume(); if (G && !G.over) clearBoard(); } else syncClock();
};
$('btn-newsame').onclick = () => { boardEl.classList.remove('paused'); newSame(); };
$('btn-pause-settings').onclick = () => openSettings('ov-pause');
$('btn-pause-rules').onclick = () => openRules('ov-pause');
$('btn-quit').onclick = () => { boardEl.classList.remove('paused'); toMenu(); };

/* ── Конец партии: кнопки ── */
$('win-next').onclick = () => { const nx = G && G.mode === 'camp' ? nextLevel(G.cfg.ch, G.cfg.lv) : null; if (nx) startCamp(nx[0], nx[1], false); };
$('win-again').onclick = () => { if (!G) return; if (G.mode === 'camp') startCamp(G.cfg.ch, G.cfg.lv, false); else startNormal(G.P.vid, G.P.diff, false); };
$('win-menu').onclick = () => toMenu();
$('lose-retry').onclick = () => continueAfterLose();
$('lose-new').onclick = () => { if (G) startNormal(G.P.vid, G.P.diff, false); };
$('lose-menu').onclick = () => toMenu();
