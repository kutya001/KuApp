'use strict';
/* ═══ Магазин ═══ */
const KIND_DESC = {
  add: u => `+${u.val} к силе тапа за уровень`,
  gen: u => `+${CE.fmt(u.val, 'short', true)}/с за уровень (без множителей)`,
  tapx: () => 'Сила тапа ×1,5 за уровень',
  tech: () => 'Тап приносит +1 % дохода в секунду',
  emax: () => 'Запас энергии +20 за уровень',
  egain: () => '+1 энергии за каждый тап',
  ebonus: () => 'Бонус +0,05 % за единицу энергии',
  eregen: () => 'Энергия копится сама и не тает; доход/с +5 %',
  allx: () => 'Весь доход ×2 за уровень',
  passp: () => 'Доход в секунду +25 % за уровень',
  evp: () => 'Бонусы-события сильнее и дольше на 15 %',
  prize: () => 'Призы турниров +10 % за уровень'
};
const cards = {};
function buildShop() {
  const seg = $('branch');
  CE.BRANCHES.forEach((b, i) => {
    const bt = document.createElement('button');
    bt.dataset.b = b.id; bt.setAttribute('role', 'tab');
    bt.title = `${b.name} (${i + 1})`;
    bt.innerHTML = `<span class="bi">${b.icon}</span> ${b.name}`;
    bt.addEventListener('click', () => { sfx.click(); setBranch(b.id); });
    seg.appendChild(bt);
  });
  const shop = $('shop');
  CE.UPG.forEach(u => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ku-btn upg'; b.dataset.id = u.id;
    b.innerHTML = `<span class="ic">${u.icon}</span><span class="info"><span class="nm"><span class="n">${u.name}</span><span class="lv"></span></span>` +
      `<span class="ds">${KIND_DESC[u.kind](u)}</span><span class="gn"></span>` +
      `<span class="row"><span class="cost"></span><span class="ku-pbar"><i></i></span><span class="mile"></span></span></span>`;
    b.addEventListener('click', e => { buyCard(u.id, b); if (e.detail > 0) b.blur(); });
    shop.appendChild(b);
    cards[u.id] = { el: b, lv: b.querySelector('.lv'), gn: b.querySelector('.gn'), cost: b.querySelector('.cost'), bar: b.querySelector('.ku-pbar i'), mile: b.querySelector('.mile'), ds: b.querySelector('.ds'), c: {} };
  });
  const note = document.createElement('div');
  note.className = 'shop-note'; note.id = 'shop-note';
  shop.appendChild(note);
  $('buymode').addEventListener('click', e => { sfx.click(); cycleBuyMode(); if (e.detail > 0) $('buymode').blur(); });
  setBranch(settings.branch, true);
  setBuyMode(settings.buy, true);
}
const NOTES = {
  tap: 'Тап = сила тапа × (1 + бонус энергии). «Техника» делает тап частью дохода в секунду.',
  team: 'Цена ×1,15 за уровень. На уровнях 10, 25, 50, 100, 200 и 300 отдача удваивается.',
  energy: 'Энергия: +2 за тап, тает без тапов. Каждая единица — +1 % к тапу.',
  boost: 'Множители дорогие, но действуют на всё. «Чемпион» удваивает и тап, и доход.'
};
function setBranch(id, quiet) {
  settings.branch = id;
  $$('#branch button').forEach(b => { const on = b.dataset.b === id; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  if (!quiet) saveSettings();
  $('shop').scrollTop = 0;
  $('shop-note').textContent = NOTES[id];
  renderShop(true);
}
const BUY_MODES = [1, 10, 'max'];
function setBuyMode(m, quiet) {
  settings.buy = m;
  $('buymode').textContent = m === 'max' ? 'MAX' : '×' + m;
  if (!quiet) { saveSettings(); toast(m === 'max' ? 'Покупать сколько хватит очков' : `Покупать по ${m}`, '', 1100); }
  renderShop(true);
}
const cycleBuyMode = () => setBuyMode(BUY_MODES[(BUY_MODES.indexOf(settings.buy) + 1) % 3]);
function gainText(u, k) {
  const pv = CE.preview(S, u.id, k);
  const parts = [];
  if (pv.ps > 0) parts.push('+' + F(pv.ps, true) + '/с');
  if (pv.tap > 0) parts.push('+' + F(pv.tap, true) + ' к тапу');
  if (u.kind === 'emax') parts.unshift('+' + 20 * k + ' к запасу энергии');
  else if (u.kind === 'egain') parts.unshift('+' + k + ' энергии за тап');
  else if (u.kind === 'ebonus') parts.unshift('+' + CE.fmt(0.05 * k, 'short', true).replace('.', ',') + ' % за ед. энергии');
  else if (u.kind === 'eregen') parts.unshift('+' + 5 * k + ' энергии/с');
  else if (u.kind === 'evp') parts.unshift('бонусы +' + 15 * k + ' %');
  else if (u.kind === 'prize') parts.unshift('призы +' + 10 * k + ' %');
  return parts.length ? '→ ' + parts.join(' · ') : '';
}
function renderShop(force) {
  if (screen !== 'game' && !force) return;
  const br = settings.branch, mode = settings.buy;
  let lockShown = false;
  for (const u of CE.UPG) {
    const c = cards[u.id], vis = u.br === br;
    const unl = CE.unlocked(S, u.id);
    // из закрытых источников дохода показываем только ближайший
    const show = vis && (unl || !lockShown);
    if (vis && !unl) lockShown = true;
    if (c.c.show !== show) { c.c.show = show; c.el.hidden = !show; }
    if (!show) continue;
    const n = CE.lvl(S, u.id), p = CE.plan(S, D, u.id, mode);
    const st = p.max ? 'max' : p.locked ? 'locked' : p.can ? 'can' : 'lack';
    if (c.c.st !== st) {
      c.c.st = st;
      c.el.classList.toggle('can', st === 'can'); c.el.classList.toggle('max', st === 'max'); c.el.classList.toggle('locked', st === 'locked');
      c.el.setAttribute('aria-disabled', st === 'max' || st === 'locked');
    }
    const lv = p.max ? 'МАКС' : `УР. ${n}/${u.max}`;
    if (c.c.lv !== lv) { c.c.lv = lv; c.lv.textContent = lv; }
    let gn = '';
    if (p.locked) {
      const i = CE.TEAM.indexOf(u);
      gn = `🔒 Откроется после «${CE.TEAM[i - 1].name}»`;
    } else if (!p.max) gn = gainText(u, p.k);
    else gn = 'Улучшено до предела';
    if (c.c.gn !== gn) { c.c.gn = gn; c.gn.textContent = gn; }
    const cost = p.max ? '—' : `<span class="k">${p.k > 1 ? '×' + p.k : ''}</span>🪙 ${F(p.cost)}`;
    if (c.c.cost !== cost) { c.c.cost = cost; c.cost.innerHTML = cost; }
    const w = p.max ? '100%' : pct(S.pts, p.cost).toFixed(0) + '%';
    if (c.c.w !== w) { c.c.w = w; c.bar.style.width = w; }
    let mile = '';
    if (u.kind === 'gen' && !p.max) { const m = CE.nextMile(n); if (m) mile = `×2 на ${m}`; }
    if (c.c.mile !== mile) { c.c.mile = mile; c.mile.textContent = mile; }
  }
}
function buyCard(id, el) {
  if (screen !== 'game') return;
  refresh();
  const r = CE.buy(S, D, id, settings.buy);
  if (!r.ok) {
    if (r.max || r.locked) return;
    sfx.nope(); vib(30);
    el.classList.remove('ku-shake-x'); void el.offsetWidth; el.classList.add('ku-shake-x');
    const need = Math.ceil(r.cost - S.pts);
    toast(`Не хватает ${F(need)} ${CE.plural(need, 'очка', 'очков', 'очков')}`, 'bad', 1400);
    return;
  }
  refresh();
  sfx.buy(); vib(12);
  const rc = el.getBoundingClientRect();
  fxBurst(rc.left + 30, rc.top + rc.height / 2, 10, '#00e5ff', { x: rc.left, y: rc.top, w: rc.width, h: rc.height });
  const u = CE.BYID[id];
  if (CE.lvl(S, id) >= u.max) queueToast(`${u.icon} ${u.name}: максимум!`, 'gold', 1800);
  renderShop(true); renderTop();
  checkAch();
  saveNow();
}
