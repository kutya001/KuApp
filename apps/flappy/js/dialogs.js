'use strict';
/* ═══ Окна: тренировка, птицы, статистика, достижения, история, настройки ═══ */
const TRAIN_DESC = {
  easy: 'Широкие щели, спокойная скорость, ничего не ускоряется — чтобы набить руку.',
  classic: 'Как в Классике: с каждым пролётом щель чуть уже, а полёт быстрее.',
  hard: 'Как в Хардкоре: узкие щели, трубы ходят вверх-вниз, дует ветер.'
};
function syncTrain() {
  document.querySelectorAll('#train-seg button').forEach(b => b.classList.toggle('active', b.dataset.p === settings.preset));
  $('train-desc').textContent = TRAIN_DESC[settings.preset];
}
document.querySelectorAll('#train-seg button').forEach(b => b.addEventListener('click', () => { settings.preset = b.dataset.p; saveSettings(); syncTrain(); }));
$('btn-train-go').addEventListener('click', () => { $('ov-train').classList.remove('open'); startRun('train'); });

function openSkins() {
  if (!isOpen('ov-skins')) openModal('ov-skins');
  const grid = $('skin-grid');
  grid.innerHTML = '';
  for (const s of SKINS) {
    const open = skinOpen(s), sel = open && currentSkin().id === s.id;
    const b = document.createElement('button');
    b.className = 'skin' + (open ? '' : ' locked') + (sel ? ' sel' : '');
    b.dataset.skin = s.id;
    b.innerHTML = `<canvas></canvas><b>${skinName(s)}</b><small>${open ? (sel ? '✓ Выбрана' : 'Выбрать') : s.hint}</small>` + (open ? '' : '<span class="lock" aria-hidden="true">🔒</span>');
    b.setAttribute('aria-label', skinName(s) + (open ? (sel ? ', выбрана' : '') : ', закрыта: ' + s.hint));
    b.addEventListener('click', () => {
      if (!open) { KuArcade.toast('🔒 ' + s.name + ': ' + s.hint, '', 2200); return; }
      settings.skin = s.id; saveSettings(); refreshMenu(); openSkins();
    });
    grid.appendChild(b);
    drawBirdCard(b.querySelector('canvas'), s, 0.4, 0.3, 0, 0);
  }
  $('skins-count').textContent = `${SKINS.filter(skinOpen).length}/${SKINS.length}`;
}

let stTab = 'classic';
function card(label, value) { return `<div class="st-card"><div class="sv">${value}</div><div class="sl">${label}</div></div>`; }
const dur = s => s >= 3600 ? Math.floor(s / 3600) + ' ч ' + Math.floor(s % 3600 / 60) + ' мин' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
function renderStats() {
  document.querySelectorAll('#st-tabs button').forEach(b => b.classList.toggle('active', b.dataset.m === stTab));
  const m = stats.modes[stTab];
  let h = '';
  if (stTab === 'train') {
    const pct = m.passes ? Math.round(m.clean / m.passes * 100) + '%' : '—';
    h = card('Тренировок', fmt(m.games)) + card('Лучшая серия', fmt(m.bestStreak)) + card('Лучший счёт', fmt(m.best)) +
      card('Чистых', fmt(m.clean)) + card('Касаний', fmt(m.hits)) + card('Точность', pct) + card('Время', dur(m.time));
  } else {
    h = card('Игр', fmt(m.games)) + card('Рекорд', fmt(m.best)) + card('Средний счёт', m.games ? (m.sum / m.games).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '—') +
      card('Пролётов', fmt(m.passes)) + card('Взмахов', fmt(m.flaps)) + card('Время', dur(m.time));
    if (stTab === 'daily') {
      const rec = dayPeek(today());
      h += card('Сегодня', rec.a ? `${rec.b} · ${rec.a}/3` : '—') + card('Дней сыграно', fmt(daysPlayed())) + card('Серия дней', fmt(dailyStreak())) + card('Лучшая серия', fmt(daily.bestStreak));
    }
  }
  $('st-mode').innerHTML = h;
  const md = stats.medals;
  $('st-total').innerHTML = card('Игр', fmt(totalOf('games'))) + card('Пролётов', fmt(totalOf('passes'))) + card('Время', dur(totalOf('time'))) +
    card('Медали', `🥉${md.bronze} 🥈${md.silver}`) + card('Медали', `🥇${md.gold} 💎${md.platinum}`) + card('Достижения', `${Object.keys(unlocked).length}/${ACH.length}`);
}
document.querySelectorAll('#st-tabs button').forEach(b => b.addEventListener('click', () => { stTab = b.dataset.m; renderStats(); }));
$('btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Сбросить статистику, рекорды и историю? Достижения, птицы и попытки сегодняшнего Испытания останутся.', { title: 'СБРОС', ok: 'Сбросить', danger: true });
  if (!ok) return;
  const fresh = loadStatsBlank();
  stats.modes = fresh.modes; stats.medals = fresh.medals;
  history.length = 0; store.set(KEYS.hist, history);
  const t = today(), keep = daily.days[t];
  daily.days = {}; if (keep) daily.days[t] = keep;   // сегодняшние попытки не возвращаем — иначе их можно «нафармить»
  daily.last = keep && keep.a ? t : ''; daily.streak = keep && keep.a ? 1 : 0; daily.bestStreak = daily.streak;
  saveDaily(); saveStats();
  renderStats(); refreshMenu();
  KuArcade.toast('Статистика сброшена', 'good');
});
function loadStatsBlank() { const s = { modes: {}, medals: { bronze: 0, silver: 0, gold: 0, platinum: 0 } }; for (const m of MODE_IDS) s.modes[m] = blankMode(); return s; }

function renderAch() {
  const dfmt = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  $('ach-count').textContent = `${Object.keys(unlocked).length}/${ACH.length}`;
  $('ach-list').innerHTML = ACH.map(a => {
    const got = unlocked[a.id], sk = SKINS.find(s => s.ach === a.id);
    return `<div class="ach-item${got ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.name}</h4><p>${a.desc}${sk ? ' · открывает птицу «' + sk.name + '»' : ''}</p></div>` +
      `<span class="tag">${got ? dfmt(got) : '🔒'}</span></div>`;
  }).join('');
}
function renderHist() {
  if (!history.length) { $('hist-list').innerHTML = '<div class="empty">Пока пусто — сыграйте первую игру</div>'; return; }
  const dfmt = t => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('hist-list').innerHTML = history.map(e => {
    let title = MODE_NAME[e.m], det = dur(num(e.dur));
    if (e.m === 'train') { title += ' · ' + (PRESET_NAME[e.p] || '').toLowerCase(); det = `чистых ${num(e.c)} · касаний ${num(e.h)} · серия ${num(e.k)} · ` + det; }
    if (e.m === 'daily') det = (num(e.a) ? `попытка ${Math.min(num(e.a), 3)} из 3` : 'вне зачёта') + ' · ' + det;
    const md = MEDAL_ICON[e.md] || '';
    return `<div class="hist-item"><div class="ach-icon">${MODE_ICON[e.m]}</div><div class="ach-info"><h4>${title}</h4><p>${dfmt(num(e.t, 1e15))} · ${det}</p></div><div class="hs">${md} ${fmt(Math.max(0, Math.floor(e.s)))}</div></div>`;
  }).join('');
}
function openSettings(from) {
  document.querySelectorAll('[data-opt]').forEach(i => { i.checked = !!settings[i.dataset.opt]; });
  openModal('ov-settings', from);
}
const applyCalm = () => document.body.classList.toggle('fp-calm', settings.calm);
document.querySelectorAll('[data-opt]').forEach(i => i.addEventListener('change', () => {
  settings[i.dataset.opt] = i.checked; saveSettings();
  if (i.dataset.opt === 'sound' && i.checked) Sound.unlock();
  if (i.dataset.opt === 'calm') applyCalm();
}));
