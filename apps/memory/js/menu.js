'use strict';
/* ═══ Меню ═══ */
function buildMenu() {
  const ss = $('#size-seg');
  E.SIZE_LIST.forEach(p => {
    const b = document.createElement('button');
    b.dataset.p = p; b.setAttribute('role', 'radio');
    b.innerHTML = '<b>' + sizeName(p) + '</b><small>' + pairsW(p) + '</small>';
    b.setAttribute('aria-label', 'Поле ' + sizeName(p) + ', ' + pairsW(p));
    b.addEventListener('click', () => { sfx.click(); pairsSel = p; store.set(KEYS.size, p); refreshMenu(); });
    ss.appendChild(b);
  });
  const sets = $('#set-seg');
  $('#pill-sets').textContent = '🃏 ' + SETS_SHOWN.length + ' ' + plural(SETS_SHOWN.length, 'набор', 'набора', 'наборов');
  SETS_SHOWN.forEach(id => {
    const b = document.createElement('button');
    b.dataset.s = id; b.setAttribute('role', 'radio'); b.textContent = E.SETS[id].icon;
    b.title = E.SETS[id].name + (E.SETS[id].hard ? ' (сложный)' : '');
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => { sfx.click(); settings.set = id; saveSettings(); refreshMenu(); });
    sets.appendChild(b);
  });
}
function refreshMenu() {
  $$('#size-seg button').forEach(b => { const on = +b.dataset.p === pairsSel; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
  $$('#set-seg button').forEach(b => { const on = b.dataset.s === settings.set; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
  const set = E.SETS[settings.set], info = $('#set-info');
  info.innerHTML = '<b></b> <span class="sample"></span>' + (set.hard ? ' · <span class="hard">сложный: похожие карты</span>' : '');
  info.querySelector('b').textContent = set.name;
  info.querySelector('.sample').textContent = set.cards.slice(0, 6).map(c => c[0]).join(' ');
  const sz = sizeName(pairsSel), r = best[pairsSel];
  $('#best-classic').textContent = 'Рекорд ' + sz + ': ' + (r && r.tries ? movesW(r.tries) + ' · ' + fmtT(r.time) : '—');
  $('#best-timed').textContent = sz + ' за ' + E.TIME_LIMIT[pairsSel] + ' с' + (r && r.time ? ' · ' + fmtT(r.time) : '');
  $('#best-limited').textContent = sz + ' за ' + movesW(E.MOVE_LIMIT[pairsSel]);
  const dd = stats.modes.duo;
  $('#best-duo').textContent = dd.g ? sz + ' · партий: ' + dd.g : sz + ' · по очереди';
  const tk = today(), cfg = E.dailyConfig(tk), res = daily.res[tk], st = dailyStreak();
  $('#best-daily').textContent = res ? '✓ ' + movesW(res.mv) + ' · ' + fmtT(res.ms) + (st > 1 ? ' · 🔥' + st : '')
    : sizeName(cfg.pairs) + ' · ' + setName(cfg.set) + (daily.att[tk] ? ' · начато' : st ? ' · 🔥' + st : '');
  const sv = loadSave();
  $('#btn-continue').hidden = !sv;
  if (sv) $('#continue-sub').textContent = describe(sv);
  const n = Object.keys(unlocked).length;
  $('#menu-stats').innerHTML = stats.games
    ? 'Партий: <b>' + stats.games + '</b> • Побед: <b>' + stats.wins + '</b> • Достижений: <b>' + n + '/' + E.ACH.length + '</b>'
    : 'Сыграйте первую партию' + (n ? ' • Достижений: <b>' + n + '/' + E.ACH.length + '</b>' : '');
}
