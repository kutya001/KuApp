'use strict';
/* ═══ Окна ═══ */
function openOverlay(sel) {
  const el = $(sel); el.classList.add('open');
  const f = el.querySelector('.ku-btn.primary:not(.locked), [data-close]');
  setTimeout(() => { try { if (f && !touchUI()) f.focus({ preventScroll: true }); } catch (e) {} }, 30);
}
function closeOverlay(el) { el.classList.remove('open'); }
function closeOverlays() { $$('.ku-overlay.open').forEach(el => { if (!el.classList.contains('ku-dialog')) el.classList.remove('open'); }); }
// модальные окна поверх паузы: закрыли — пауза снова видна
let modalReturn = null;
function openModal(sel, fromPause) {
  modalReturn = fromPause ? '#ov-pause' : null;
  if (fromPause) closeOverlay($('#ov-pause'));
  openOverlay(sel);
}
function closeModal(el) {
  closeOverlay(el);
  if (modalReturn && phase === 'pause') openOverlay(modalReturn);
  modalReturn = null;
  if (screen === 'menu') refreshMenu();
}
$$('.ku-overlay [data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.closest('.ku-overlay'))));
$$('.ku-overlay').forEach(ov => ov.addEventListener('pointerdown', e => {
  if (e.target === ov && ov.querySelector('.ku-modal')) closeModal(ov);
}));
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('.ku-dialog')) return;
  const m = [...$$('.ku-overlay.open')].find(o => o.querySelector('.ku-modal'));
  if (m) { e.preventDefault(); closeModal(m); }
});

/* ── Меню ── */
function refreshMenu() {
  const by = stats.by;
  $('#best-classic').textContent = 'Рекорд: ' + fmt(by.classic.best);
  $('#best-hardcore').textContent = 'Рекорд: ' + fmt(by.hardcore.best);
  const td = todayKey(), dd = daily.done[td];
  $('#best-daily').textContent = dd != null ? `Сегодня: ${fmt(dd)} · серия ${fmt(dailyStreak())}` : daily.att === td ? 'Попытка начата' : 'Одна попытка в зачёт';
  $('#menu-skin-name').textContent = skinName(settings.skin);
  const T = stats.total;
  const m = T.maxMedal ? MEDALS[T.maxMedal - 1] : null;
  $('#menu-stats').innerHTML = T.runs
    ? `Забегов: ${fmt(T.runs)} • Всего пробежано: ${fmt(T.score)}` + (m ? `<br>Лучшая медаль: ${m.icon} ${m.name} • Достижений: ${Object.keys(unlocked).length}/${ACH.length}` : '')
    : 'Медали за забег: 🥉 100 • 🥈 300 • 🥇 700 • 💎 1 500 очков';
  const h = ctlHint().map(x => x.replace(/<\/?b>/g, ''));
  $('#menu-hint').innerHTML = h.join('<br>') + (touchUI() ? '<br>Свайп вниз в прыжке — быстро приземлиться' : '<br>Мышь: левая кнопка — прыжок, правая — присед · P / Esc — пауза');
  $('#g-hint').textContent = touchUI() ? (settings.ctl === 'swipe' ? 'Касание — прыжок (держи — выше) · свайп вниз — присед' : '') : 'Пробел / ↑ — прыжок (держи — выше) · ↓ — присед · P — пауза';
  prevT = 0;
}

/* ── Скины ── */
function openSkins(fromPause) {
  const list = $('#skins-list');
  list.innerHTML = '';
  let open = 0;
  for (const s of R.SKINS) {
    const ok = skinOpen(s.id); if (ok) open++;
    const b = document.createElement('button');
    b.className = 'skin' + (ok ? '' : ' lock') + (settings.skin === s.id ? ' sel' : '');
    b.type = 'button'; b.dataset.id = s.id;
    b.setAttribute('aria-label', skinName(s.id) + (ok ? '' : ' (закрыт)'));
    b.innerHTML = `<canvas width="100" height="56"></canvas><div class="sn">${skinName(s.id)}</div><div class="sd">${ok ? (settings.skin === s.id ? '✓ Выбран' : (s.id === 'neon' && !ORIG() ? s.desc : 'Открыт')) : skinNeedText(s.id)}</div>`;
    b.addEventListener('click', () => {
      if (!skinOpen(s.id)) { toast('🔒 ' + skinNeedText(s.id)); return; }
      settings.skin = s.id; saveSettings();
      openSkins(fromPause && false);
      if (G) needDraw = true;
    });
    list.appendChild(b);
    R.preview(b.querySelector('canvas'), s.id, 400, { locked: !ok, theme: settings.theme });
  }
  $('#skins-count').textContent = `${open}/${R.SKINS.length}`;
  if (!$('#ov-skins').classList.contains('open')) openModal('#ov-skins', fromPause);
}

/* ── Тренировка ── */
function segInit(sel, val, onPick) {
  const seg = $(sel);
  seg.querySelectorAll('button').forEach(b => {
    b.classList.toggle('active', b.dataset.v === String(val));
    b.onclick = () => { seg.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b)); onPick(b.dataset.v); };
  });
}
function openPractice() {
  segInit('#pr-speed', settings.pr.speed, v => { settings.pr.speed = +v; saveSettings(); });
  segInit('#pr-types', settings.pr.types, v => { settings.pr.types = v; saveSettings(); });
  $('#pr-boxes').checked = settings.pr.boxes;
  $('#pr-boxes').onchange = () => { settings.pr.boxes = $('#pr-boxes').checked; saveSettings(); };
  openModal('#ov-practice');
}
$('#pr-start').addEventListener('click', () => { closeOverlay($('#ov-practice')); startGame('practice'); });

/* ── Статистика ── */
let statsTab = 'classic';
function openStats(fromPause) {
  segInit('#st-tabs', statsTab, v => { statsTab = v; renderStats(); });
  renderStats();
  openModal('#ov-stats', fromPause);
}
function renderStats() {
  const card = (v, l, cls) => `<div class="st-card ${cls || ''}"><div class="sv">${v}</div><div class="sl">${l}</div></div>`;
  let html = '', note = '';
  if (statsTab === 'total') {
    const T = stats.total;
    html = card(fmt(T.runs), 'Забегов') + card(fmt(T.best), 'Лучший счёт', 'gold') + card(fmt(T.score), 'Всего пробежано') +
      card(fmt(T.jumps), 'Прыжков') + card(fmt(T.drops), 'Быстрых падений') + card(fmt(T.cacti), 'Кактусов позади') +
      card(fmt(T.birds), 'Птеродактилей') + card(fmt(T.ducked), 'Под птицей пригнувшись') + card(fmtDur(T.time), 'Время в забегах') +
      card(fmt(T.dCactus), 'Аварий: кактус') + card(fmt(T.dBird), 'Аварий: птица') + card(fmt(stats.practice.runs) + ' · ' + fmtDur(stats.practice.time), 'Тренировки');
    if (stats.legacy && stats.legacy.conv) note = `Рекорд прежней версии — ${fmt(stats.legacy.old)} (старые очки шли быстрее). По времени забега он равен ${fmt(stats.legacy.conv)} очкам «Классики» и учтён в её рекорде.`;
  } else {
    const r = stats.by[statsTab];
    html = card(fmt(r.runs), 'Забегов') + card(fmt(r.best), statsTab === 'daily' ? 'Лучший зачёт' : 'Рекорд', 'gold') +
      card(r.runs ? fmt(r.sum / r.runs) : '0', 'Средний счёт') + card(fmtDur(r.time), 'Время') + card(fmt(r.jumps), 'Прыжков') +
      MEDALS.map((m, i) => card(fmt(r.medals[i]), m.icon + ' ' + m.name)).join('');
    if (statsTab === 'daily') {
      const td = todayKey(), dd = daily.done[td];
      html += card(fmt(Object.keys(daily.done).length), 'Дней в зачёт') + card(fmt(dailyStreak()), 'Серия, дней') + card(fmt(daily.bestStreak), 'Лучшая серия') +
        card(dd != null ? fmt(dd) : '—', 'Сегодня', 'gold');
      note = 'В зачёт идёт только первая попытка дня; остальные — тренировка на той же трассе (в забеги и медали входят, в рекорд дня — нет).';
    }
  }
  $('#st-grid').innerHTML = html;
  $('#st-note').textContent = note;
}

/* ── Достижения ── */
function openAch(fromPause) {
  $('#ach-count').textContent = `${Object.keys(unlocked).length}/${ACH.length}`;
  $('#ach-list').innerHTML = ACH.map(a => {
    const u = !!unlocked[a.id];
    let prog = '';
    if (!u && a.prog) { const [v, max] = a.prog(); prog = `<div class="ach-prog"><i style="width:${Math.min(100, 100 * v / max).toFixed(1)}%"></i></div>`; }
    const skin = Object.keys(SKIN_NEED).find(k => SKIN_NEED[k].ach === a.id);
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${skin ? ` · скин «${skinName(skin)}»` : ''}${u ? ' · ✓ ' + new Date(unlocked[a.id]).toLocaleDateString('ru-RU') : ''}</p>${prog}</div></div>`;
  }).join('');
  openModal('#ov-ach', fromPause);
}

/* ── История ── */
function openHistory() {
  const causes = { cactus: '🌵 кактус', ptero: '🦅 птеродактиль', quit: '⏹ выход' };
  $('#history-list').innerHTML = history.length ? history.map(h => {
    const d = new Date(h.t);
    const when = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const tags = (h.nb ? '<span class="tag g">рекорд</span>' : '') + (h.dz === 1 ? '<span class="tag g">в зачёт</span>' : h.dz === 2 ? '<span class="tag">тренировка</span>' : '');
    return `<div class="h-item"><div class="hm">${MODES[h.m].icon}</div><div class="hi"><b>${MODES[h.m].name}</b>${tags}<br>${when} · ${causes[h.c]} · ${fmtDur(h.ms)}</div><div class="hs">${h.med ? MEDALS[h.med - 1].icon + ' ' : ''}${fmt(h.s)}</div></div>`;
  }).join('') : '<div class="empty">Пока пусто — сыграйте первый забег</div>';
  openModal('#ov-history');
}

/* ── Настройки ── */
function openSettings(fromPause) {
  $$('#ov-settings [data-opt]').forEach(inp => {
    inp.checked = !!settings[inp.dataset.opt];
    inp.onchange = () => {
      settings[inp.dataset.opt] = inp.checked; saveSettings();
      if (inp.dataset.opt === 'reduce') applyReduce();
      if (inp.dataset.opt === 'sound' && inp.checked) AudioSys.init();
      if (inp.dataset.opt === 'swap') layout();
    };
  });
  const note = () => { $('#ctl-note').textContent = { two: 'Кнопка «Присед» под одним большим пальцем, прыжок — кнопкой под другим или касанием в любом другом месте экрана.',
    swipe: 'Касание в любом месте — прыжок. Проведите пальцем вниз и держите — присед, в прыжке — быстрое падение; вверх, не отрывая пальца, — снова прыжок.',
    low: 'Неширокая полоса у нижнего края — присед, весь экран выше — прыжок.' }[settings.ctl]; $('#swap-row').hidden = settings.ctl !== 'two'; };
  segInit('#set-ctl', settings.ctl, v => { settings.ctl = v; settings.zones = v !== 'swipe'; settings.seen = Math.min(settings.seen, 2); saveSettings(); note(); refreshMenu(); layout(); });
  note();
  segInit('#set-theme', settings.theme, v => { settings.theme = +v; saveSettings(); prevT = 0; });
  openModal('#ov-settings', fromPause);
}
const applyReduce = () => { document.body.classList.toggle('rm', settings.reduce); prevT = 0; needDraw = true; };
$('#btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Рекорды, статистика, достижения, история и открытые скины будут удалены. Настройки и зачётные попытки дня останутся.', { title: 'СБРОС', ok: 'Сбросить', danger: true });
  if (!ok) return;
  stats = { by: { classic: blankMode(), daily: blankMode(), hardcore: blankMode() }, total: Object.fromEntries(TOTAL_KEYS.map(k => [k, 0])), practice: { runs: 0, time: 0, hits: 0 }, legacy: stats.legacy ? { old: stats.legacy.old, conv: 0 } : null };
  unlocked = {}; history.length = 0;
  daily.streak = 0; daily.bestStreak = 0;
  settings.skin = 'neon';
  saveStats(); saveAch(); saveHistory(); saveDaily(); saveSettings();
  refreshMenu();
  toast('Прогресс сброшен', 'bad');
});

/* ── Кнопки ── */
const on = (sel, fn) => $(sel).addEventListener('click', fn);
on('#btn-classic', () => { AudioSys.init(); startGame('classic'); });
on('#btn-daily', () => { AudioSys.init(); startGame('daily'); });
on('#btn-hardcore', () => { AudioSys.init(); startGame('hardcore'); });
on('#btn-practice', () => { AudioSys.init(); openPractice(); });
on('#btn-skins', () => openSkins());
on('#menu-dino-wrap', () => openSkins());
on('#btn-rules', () => openModal('#ov-rules'));
on('#btn-stats', () => openStats());
on('#btn-ach', () => openAch());
on('#btn-history', () => openHistory());
on('#btn-settings', () => openSettings());
on('#btn-pause', e => { e.currentTarget.blur(); if (phase === 'pause') resumeGame(); else pauseGame(); });
on('#p-resume', () => resumeGame());
on('#p-restart', () => restartFromPause());
on('#p-rules', () => openModal('#ov-rules', true));
on('#p-settings', () => openSettings(true));
on('#p-menu', () => toMenu());
function againFromOver() { if (!restartReady()) return; AudioSys.init(); blurActive(); startGame(G.mode, { go: true }); }
on('#o-again', () => againFromOver());
on('#o-menu', () => { if (restartReady()) toMenu(); });
