'use strict';
/* ═══ Достижения ═══ */
function checkAch(extra) {
  refresh();
  const got = CE.checkAch(S, D, extra);
  if (!got.length) return;
  refresh();
  got.forEach(a => { sfx.ach(); vib([40, 40, 80]); queueToast(`🏅 Достижение: ${a.name} (+2 % к доходу)`, 'gold', 2800); });
  saveNow();
}

/* ═══ Верхняя часть тренировки ═══ */
const shown = {};
function setText(id, txt) { if (shown[id] !== txt) { shown[id] = txt; $(id).textContent = txt; } }
function setHTML(id, html) { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } }
function setW(id, w) { if (shown['w' + id] !== w) { shown['w' + id] = w; $(id).style.width = w; } }
const pct = (a, b) => Math.max(0, Math.min(100, b > 0 ? a / b * 100 : 0));
function renderTop() {
  const R = CE.RANKS[S.season.rank];
  setText('score', F(S.pts));
  const mult = isActive() ? CE.incomeMult(S) : 1;
  setText('ps', '+' + F(D.perSec * mult, true) + '/с' + (mult > 1 ? ' ×' + mult : ''));
  $('ps').classList.toggle('boost', mult > 1);
  setText('athlete', R.icon);
  setText('g-rank', R.short.toUpperCase());
  setText('g-season', `СЕЗОН ${S.season.n}` + (CE.medalTotal(S) ? ` · 🏅 ×${CE.fmt(1 + CE.MEDAL_VAL * CE.medalTotal(S), 'short', true)}` : ''));
  const bonus = Math.round(CE.energyBonus(S, D) * 100);
  setW('energy-fill', pct(S.energy, D.emax).toFixed(1) + '%');
  const lbl = `⚡ ${Math.floor(S.energy)}/${D.emax}` + (D.eregen ? ` · +${D.eregen}/с` : '') + (bonus > 0 ? ` · бонус <b>+${bonus}%</b>` : ' · тапайте чаще');
  setHTML('energy-lbl', lbl);
  const next = CE.RANKS[S.season.rank + 1];
  if (next) {
    setW('rank-fill', pct(S.season.earned - R.at, next.at - R.at).toFixed(1) + '%');
    setText('rank-lbl', `до «${next.name}»: ${F(Math.max(0, next.at - S.season.earned))}`);
  } else { setW('rank-fill', '100%'); setText('rank-lbl', 'Высшее звание!'); }
  setText('h-tap', F(CE.tapValue(S, D)));
  setText('h-ps', F(D.perSec, true));
  setText('h-bonus', '+' + bonus + '%');
  $('tap').classList.toggle('boosted', S.ev.shake > 0 || S.ev.drink > 0);
  // активные бонусы: постоянные чипы — меняется только текст (иначе каждую секунду мигала бы анимация появления)
  chip('b-shake', S.ev.shake > 0, `🥤 ДОХОД ×2 · ${Math.ceil(S.ev.shake)} С`);
  chip('b-drink', S.ev.drink > 0, `⚡ ТАП ×3 · ${Math.ceil(S.ev.drink)} С`);
  chip('b-tip', nowMs() - capShownAt < 700, 'МАКС. ТЕМП');
}
function chip(id, on, txt) {
  const el = $(id);
  if (el.hidden === on) el.hidden = !on;
  if (on) setText(id, txt);
}

/* ═══ Бонус-событие ═══ */
let bubbleEl = null;
function removeBubble(missed) {
  if (!bubbleEl) return;
  const el = bubbleEl;
  bubbleEl = null;
  if (missed && !calm()) { el.classList.add('out'); setTimeout(() => el.remove(), 320); } else el.remove();
}
function placeBubble() {
  if (!bubbleEl || !S.ev.live) return;
  const hr = $('hero').getBoundingClientRect(), tr = $('tap').getBoundingClientRect(), live = S.ev.live;
  const R = 29, gap = 8, need = 2 * R + gap;
  const cl = v => Math.max(0, Math.min(1, v));
  // по вертикали — в полосе круга атлета: не на счёте, доходе, бонусах и строках энергии/званий
  const y = (tr.top - hr.top) + R + Math.max(0, tr.height - 2 * R) * cl((live.y - 0.15) / 0.6);
  // по горизонтали — сбоку от круга (где хватает места), не накрывая кнопку тапа
  const left = tr.left - hr.left, right = hr.right - tr.right;
  let side = live.x < 0.5 ? 'L' : 'R';
  if (side === 'L' && left < need && right >= need) side = 'R';
  if (side === 'R' && right < need && left >= need) side = 'L';
  const xN = cl(live.x < 0.5 ? (live.x - 0.12) / 0.38 : (live.x - 0.5) / 0.38);
  let x;
  if (side === 'L') { const lo = R + 2, hi = Math.max(lo, left - R - gap); x = lo + (hi - lo) * xN; }
  else { const lo = tr.right - hr.left + R + gap, hi = Math.max(lo, hr.width - R - 2); x = lo + (hi - lo) * xN; }
  bubbleEl.style.left = x + 'px'; bubbleEl.style.top = y + 'px';
}
function renderBubble() {
  const live = S.ev.live;
  if (!live || screen !== 'game') { if (bubbleEl && !live) removeBubble(true); return; }
  if (!bubbleEl) {
    const ev = CE.EVENTS.find(e => e.id === live.type);
    const b = document.createElement('button');
    b.className = 'bubble'; b.type = 'button';
    b.textContent = ev.icon;
    b.setAttribute('aria-label', 'Поймать бонус: ' + ev.name);
    b.addEventListener('pointerdown', e => { e.preventDefault(); catchBubble(e.clientX, e.clientY); });
    b.addEventListener('click', () => catchBubble());
    $('hero').appendChild(b);
    bubbleEl = b;
    placeBubble();
  }
  bubbleEl.style.setProperty('--p', Math.max(0, live.left / live.life).toFixed(3));
}
function catchBubble(x, y) {
  if (!S.ev.live || !bubbleEl) return;
  const r = bubbleEl.getBoundingClientRect();
  if (x === undefined) { x = r.left + r.width / 2; y = r.top + r.height / 2; }
  refresh();
  const res = CE.catchEvent(S, D, Math.random);
  removeBubble(false);
  if (!res) return;
  sfx.catch(); vib([20, 30, 20]);
  // искры — в полосе круга атлета рядом с пузырём (не на счёте)
  const tr = $('tap').getBoundingClientRect();
  fxBurst(x, y, 18, '#51f58b', { x: r.left - 24, y: tr.top, w: r.width + 48, h: tr.height });
  if (res.type === 'shake') queueToast(`🥤 Протеиновый коктейль: весь доход ×2 на ${res.sec} с!`, 'good');
  else if (res.type === 'drink') queueToast(`⚡ Энергетик: энергия на максимум, тап ×3 на ${res.sec} с!`, 'gold');
  else queueToast(`💰 Спонсорский чек: +${F(res.amount)} очков`, 'good');
  afterGain();
  checkAch();
  saveNow();
}
