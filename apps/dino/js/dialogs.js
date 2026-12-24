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
  $('#menu-skin-name').textContent = R.skinById(settings.skin).name;
  const T = stats.total;
  const m = T.maxMedal ? MEDALS[T.maxMedal - 1] : null;
  $('#menu-stats').innerHTML = T.runs
    ? `Забегов: ${fmt(T.runs)} • Всего пробежано: ${fmt(T.score)}` + (m ? `<br>Лучшая медаль: ${m.icon} ${m.name} • Достижений: ${Object.keys(unlocked).length}/${ACH.length}` : '')
    : 'Медали за забег: 🥉 100 • 🥈 300 • 🥇 700 • 💎 1 500 очков';
  $('#menu-hint').innerHTML = touchUI() && !matchMedia('(hover:hover)').matches
    ? (settings.zones ? 'Тап выше середины экрана — прыжок (держи — выше)<br>Ниже середины или свайп вниз — присед, в прыжке — быстрое падение' : 'Тап — прыжок (держи — выше) · свайп вниз — присед, в прыжке — быстрое падение')
    : 'Клавиши: пробел / ↑ — прыжок (держи — выше) · ↓ — присед, в прыжке — быстрое падение · P / Esc — пауза<br>Мышь: клик — прыжок' + (settings.zones ? ', клик ниже середины экрана — присед' : '');
  $('#g-hint').textContent = touchUI() && !matchMedia('(hover:hover)').matches
    ? (settings.zones ? 'Тап выше середины экрана — прыжок · ниже — присед' : 'Тап — прыжок (держи — выше) · свайп вниз — присед')
    : 'Пробел / ↑ — прыжок (держи — выше) · ↓ — присед · P — пауза';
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
    b.setAttribute('aria-label', s.name + (ok ? '' : ' (закрыт)'));
    b.innerHTML = `<canvas width="100" height="56"></canvas><div class="sn">${s.name}</div><div class="sd">${ok ? (settings.skin === s.id ? '✓ Выбран' : (s.id === 'neon' ? s.desc : 'Открыт')) : skinNeedText(s.id)}</div>`;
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
    return `<div class="ach-item${u ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.title}</h4><p>${a.desc}${skin ? ` · скин «${R.skinById(skin).name}»` : ''}${u ? ' · ✓ ' + new Date(unlocked[a.id]).toLocaleDateString('ru-RU') : ''}</p>${prog}</div></div>`;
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
      if (inp.dataset.opt === 'zones') { refreshMenu(); layout(); }
    };
  });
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
