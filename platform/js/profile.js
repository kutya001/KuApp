'use strict';
/* «Профиль»: опыт (два итога, график, игры, история) и аккаунт. На телефоне — две вкладки, на широком экране всё рядом.
 * Данные вошедшего даёт xp_stats, гостя — записи этого устройства (Xp.guestStats): вид у них один. */
let profTab = 'xp';
const rowB = (ic, title, sub, attrs, cls = '', end = 'go') => `<button class="row-b ${cls}" ${attrs}>${icon(ic)}<span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${end ? icon(end).replace('<svg', '<svg class="go"') : ''}</button>`;

function renderProfile() {
  const u = KuCloud.user, admin = isAdmin(), tg = window.KuTelegram?.profileBlock;
  const me = u ? `<span class="avatar">${esc(initials(userLabel(u)))}</span><div><b>${esc(userLabel(u))}</b><span class="muted">${esc(u.login)} · ${admin ? 'администратор' : 'игрок'}</span></div>`
    : '<span class="avatar guest">Г</span><div><b>Гость</b><span class="muted">Опыт хранится на этом устройстве</span></div>';
  const enter = KuCloud.configured ? '<p class="muted">С аккаунтом откроются игры по сети, рейтинг и сохранения в облаке.</p><div class="btns"><button class="btn primary" data-act="register">Создать аккаунт</button><button class="btn" data-act="login">Войти</button></div>' : '';
  $('tab-profile').innerHTML = `<div class="prof" data-tab="${profTab}"><div class="panel"><div class="me">${me}</div>${u ? '' : enter}</div>
    <div class="seg prof-seg">${[['xp', 'Опыт'], ['acc', 'Аккаунт']].map(([id, l]) => `<button data-ptab="${id}" class="${id === profTab ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="prof-body"><div class="prof-col xp" id="xp-col"></div><div class="prof-col acct">
      ${u ? `<div class="panel rows">${rowB('pen', 'Имя', esc(u.name || ''), 'data-act="name"')}${rowB('key', 'Сменить пароль', '', 'data-act="password"')}</div>` : ''}
      ${u && tg ? '<div id="tg-profile"></div>' : ''}
      <div class="panel rows">${rowB('gear', 'Настройки', 'Тема, экран, ярлыки, память', 'data-go="settings"')}${rowB('help', 'Инструкции', 'Как играть и как всё устроено', 'data-go="guides"')}${admin ? rowB('shield', 'Управление', 'Пользователи, доступ, журнал', 'data-go="admin"') : ''}</div>
      ${u ? `<div class="panel rows">${rowB('exit', 'Выйти', '', 'data-act="logout"')}${admin ? `<button class="row-b" disabled>${icon('trash')}<span><b>Удалить аккаунт</b><small>Администратора удалить нельзя</small></span></button>` : rowB('trash', 'Удалить аккаунт', '', 'data-act="remove"', 'danger')}</div>` : ''}
    </div></div></div>`;
  if ($('tg-profile')) try { tg($('tg-profile')); } catch (e) { console.error(e); }
  XpPage.show();
}
$('tab-profile').addEventListener('click', e => {
  const b = e.target.closest('button'), d = b?.dataset;
  if (!b || XpPage.click(d)) return;
  if (d.ptab) { profTab = d.ptab; $('tab-profile').querySelector('.prof').dataset.tab = profTab; $('tab-profile').querySelectorAll('[data-ptab]').forEach(x => x.classList.toggle('on', x === b)); XpPage.chart(); }
  else ({ login: () => openLogin('login'), register: () => openLogin('register'), logout: doLogout, name: editName, password: openPassword, remove: removeAccount })[d.act]?.();
});
// имя, вход и выход — перерисовать страницу; новый опыт — только цифры
{
  let was = '';
  KuCloud.onUser(u => { const now = u ? [u.playerId, u.name, u.role].join() : ''; if (now !== was && page === 'profile') renderProfile(); was = now; });
}

/* ── Опыт ── */
const XpPage = (() => {
  const PER = { 7: ['7 дней', 'за 7 дней'], 30: ['30 дней', 'за 30 дней'], 0: ['Всё время', 'за всё время'] };
  const RULES = [['Партия до конца', XP_RULE.play], ['Победа над компьютером или пройденный уровень', XP_RULE.win], ['Новый личный рекорд', XP_RULE.record], ['Победа над живым игроком по сети', XP_RULE.net_win]];
  let per = 7, met = 'xp', game = '', table = false, allGames = false, data = null, whose = null, err = null, req = 0, feedReq = 0, shown = 20;
  const val = r => met === 'xp' ? r.xp : r.rated, sum = a => a.reduce((s, r) => s + val(r), 0);
  const app = id => appMeta[id] || { id, name: appName(id) }, artOf = id => { const g = app(id); return art(g).replace('class="art', `style="${cardVars(g)}" class="art`); };
  const at = t => new Date(+new Date(t) + 6 * 36e5), dl = (d, o = { day: 'numeric', month: 'long' }) => new Date(typeof d === 'string' ? d + 'T00:00Z' : d).toLocaleDateString('ru-RU', { ...o, timeZone: 'UTC' });
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const who = () => KuCloud.user?.playerId || '';

  /** Страница открылась. Пока идут свежие данные, видны прежние. */
  async function show() {
    if (whose !== who()) { data = null; game = ''; met = 'xp'; whose = who(); }
    err = null; shown = 20;
    if (!KuCloud.user) { data = Xp.guestStats(per); draw(); return; }
    const mine = ++req; draw();
    try {
      await Promise.race([Xp.flush(), new Promise(r => setTimeout(r, 1500))]);
      const d = await KuCloud.rpc('xp_stats', { p_days: per });
      if (mine !== req || whose !== who()) return;
      data = d; data.more = d.feed.length === 20; KuCloud.patchUser({ total_xp: d.total, rated_xp: d.rated });
    } catch (e) { if (mine !== req) return; err = e; }
    if (page === 'profile') draw();
    if (!err && (game || met === 'rated')) feed(true);
  }
  /** История с отбором: fresh — с начала, иначе следующие 20. */
  async function feed(fresh) {
    if (!KuCloud.user) { if (fresh) shown = 20; else shown += 20; draw(); return; }
    const mine = ++feedReq, d = data; if (!d) return;
    try {
      const l = await KuCloud.rpc('xp_feed', { p_days: per, p_app: game || null, p_rated: met === 'rated', p_before: fresh ? null : d.feed.at(-1)?.id ?? null });
      if (mine !== feedReq || d !== data) return;
      d.feed = fresh ? l : d.feed.concat(l); d.more = l.length === 20;
      if (page === 'profile') draw();
    } catch (e) { toast(e.message, 'err'); }
  }

  function draw() {
    const c = $('xp-col'); if (!c) return;
    if (!data) { c.innerHTML = err ? errorState(err, 'XpPage.show') : '<div class="spin"></div>'; return; }
    const rows = data.rows.filter(r => val(r) || r.n && met === 'xp'), by = {};
    for (const r of rows) { const g = by[r.app] ||= { v: 0, n: 0, d: '', k: {} }; g.v += val(r); g.n += r.n; if (r.d > g.d) g.d = r.d; g.k[r.reason] = (g.k[r.reason] || 0) + r.n; }
    if (game && !by[game]) by[game] = { v: 0, n: 0, d: '', k: {} };
    const games = Object.entries(by).sort((a, b) => b[1].v - a[1].v), max = games[0]?.[1].v || 1, list = allGames ? games : games.slice(0, 5);
    if (game && !list.some(g => g[0] === game)) list.push([game, by[game]]);
    const cur = rows.filter(r => !game || r.app === game), names = { play: ['партия', 'партии', 'партий'], net: ['партия по сети', 'партии по сети', 'партий по сети'], win: ['победа', 'победы', 'побед'], net_win: ['победа по сети', 'победы по сети', 'побед по сети'], record: ['рекорд', 'рекорда', 'рекордов'] };
    const what = k => Object.keys(names).filter(x => k[x]).map(x => k[x] + ' ' + plural(k[x], ...names[x])).join(', ');
    const events = (KuCloud.user ? data.feed : data.feed.filter(e => !game || e.app === game)).slice(0, KuCloud.user ? 1e4 : shown), more = KuCloud.user ? data.more : data.feed.filter(e => !game || e.app === game).length > shown;
    let day = '';
    c.innerHTML = `${err ? '<p class="muted small">Нет связи: показано то, что загрузилось раньше.</p>' : ''}
    <div class="xp-two"><button class="xp-t" data-met="xp" aria-pressed="${met === 'xp'}"><span>Общий опыт</span><b>${fmt(data.total)}</b><small>за все игры</small></button>
      <button class="xp-t" data-met="rated" aria-pressed="${met === 'rated'}"><span>Рейтинговый опыт</span><b>${fmt(data.rated)}</b><small>${KuCloud.user ? `${fmt(data.wins)} ${plural(data.wins, 'победа', 'победы', 'побед')} по сети` : 'нужен аккаунт'}</small></button></div>
    <div class="flt"><div class="seg">${[7, 30, 0].map(v => `<button data-per="${v}" class="${per === v ? 'on' : ''}">${PER[v][0]}</button>`).join('')}</div>${game ? `<button class="chip" data-game="" aria-label="Показать все игры">${esc(appName(game))}${icon('close')}</button>` : ''}</div>
    <div class="panel"><div class="ch-h"><div><h3>${met === 'xp' ? 'Общий опыт' : 'Рейтинговый опыт'} ${per ? 'по дням' : 'по неделям'}</h3><p>${game ? esc(appName(game)) + ': ' : ''}${fmt(sum(cur))} ${PER[per][1]}</p></div><button class="btn sm" data-xp="table">${table ? 'График' : 'Таблица'}</button></div><div id="xp-chart"></div></div>
    <div class="panel"><div class="ch-h"><div><h3>По играм</h3>${games.length ? '<p>Нажмите на игру, чтобы увидеть только её</p>' : ''}</div></div>
      ${games.length ? `<div class="by">${list.map(([id, g]) => `<button data-game="${game === id ? '' : esc(id)}" aria-pressed="${game === id}">${artOf(id)}<b>${esc(appName(id))}</b><span class="num">${fmt(g.v)}</span><i style="--w:${g.v / max * 100}%"></i>${g.n ? `<small>${what(g.k)}${per ? ' · ' + dayName(g.d).toLowerCase() : ''}</small>` : ''}</button>`).join('')}</div>${games.length > 5 ? `<button class="btn sm ghost" data-xp="games">${allGames ? 'Свернуть' : 'Показать все игры: ' + games.length}</button>` : ''}` : '<p class="none">За это время опыта не было</p>'}
      ${!per && !game && met === 'xp' && data.old ? `<div class="line old"><span>Раньше, до новых правил</span><span class="num">${fmt(data.old)}</span></div>` : ''}</div>
    <div class="panel"><h3>История</h3>${events.length ? `<div class="hist">${events.map(e => { const d = at(e.at).toISOString().slice(0, 10), h = d !== day ? `<h4>${dayName(d)}</h4>` : ''; day = d; const cut = met === 'xp' && e.xp < (e.reason === 'play' ? 1 : XP_RULE[e.reason]);
      return h + `<div class="ev">${artOf(e.app)}<div><b>${esc(appName(e.app))}</b><small>${XP_KIND[e.reason] || 'Партия'}${e.who ? ', соперник ' + esc(e.who) : ''} · ${at(e.at).toISOString().slice(11, 16)}${cut ? ' · дневной предел' : ''}</small></div><span class="num">+${met === 'xp' ? e.xp : e.rated}${met === 'xp' && e.rated ? `<small>+${e.rated} рейтингового</small>` : ''}</span></div>`; }).join('')}</div>${more ? '<button class="btn sm ghost" data-xp="more">Показать ещё</button>' : ''}` : '<p class="none">Записей нет</p>'}</div>
    <div class="panel"><h3>За что даётся опыт</h3><div class="rules">${RULES.map(([t, n]) => `<div><span>${t}</span><span>+${n}</span></div>`).join('')}</div>
      <p class="muted small">За партию даётся одна, самая большая награда. В одной игре за день можно набрать не больше ${XP_CAP} общего опыта. День считается по времени Бишкека.</p><p class="muted small">Рейтинговый опыт: +20 сверху и только за победу над живым игроком по сети. С одним соперником засчитываются три победы в день.</p></div>`;
    chart();
  }
  const dayName = d => !data || !d ? '' : d === data.today ? 'Сегодня' : d === plus(data.today, -1) ? 'Вчера' : dl(d);

  /** Столбцы: дни срока или недели с первой записи (не меньше восьми, иначе график из одного столбца). */
  function buckets() {
    const by = {}; for (const r of data.rows) if (!game || r.app === game) by[r.d] = (by[r.d] || 0) + val(r);
    const out = [], end = per ? data.today : monday(data.today), step = per ? 1 : 7;
    let d = per ? plus(end, 1 - per) : [plus(end, -49), ...data.rows.map(r => r.d)].sort()[0];
    for (; d <= end; d = plus(d, step)) out.push({ v: by[d] || 0, d, t: per ? dl(d, { day: 'numeric', month: 'long', weekday: 'short' }) : `${dl(d, { day: 'numeric', month: 'short' })} – ${dl(plus(d, 6), { day: 'numeric', month: 'short' })}` });
    return out;
  }
  const clean = m => { for (const s of [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]) if (m <= s * 4) return s; return 10 ** Math.ceil(Math.log10(m / 4)); };
  function chart() {
    const el = $('xp-chart'); if (!el || !data) return;
    const b = buckets(), W = el.clientWidth, mx = Math.max(...b.map(x => x.v));
    if (!mx) { el.innerHTML = '<p class="none">За это время опыта не было</p>'; return; }
    if (table) { el.innerHTML = `<div class="day-tbl" tabindex="0"><table><thead><tr><th>${per ? 'День' : 'Неделя'}</th><th>Опыт</th></tr></thead><tbody>${[...b].reverse().map(x => `<tr><td>${x.t}</td><td>${fmt(x.v)}</td></tr>`).join('')}</tbody></table></div>`; return; }
    if (!W) return;                                                        // вкладка «Аккаунт»: нарисуем, когда откроют
    const st = clean(mx), top = Math.ceil(mx / st) * st, H = 200, L = top > 999 ? 44 : 34, T = 20, B = 26, ph = H - T - B, sl = (W - L) / b.length, bw = Math.min(24, Math.max(1.5, Math.min(sl - 2, sl * .66))), y = v => T + ph - v / top * ph;
    const mi = b.findIndex(x => x.v === mx), ev = per === 7 ? 1 : Math.max(1, Math.ceil(58 / sl));
    let s = '';
    for (let v = 0; v <= top; v += st) s += `<line class="${v ? 'gl' : 'ax'}" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
    b.forEach((x, i) => {
      const cx = L + sl * (i + .5), h = x.v / top * ph, r = Math.min(4, h, bw / 2);
      if (h) s += `<path class="bar" data-i="${i}" d="M${cx - bw / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
      if ((b.length - 1 - i) % ev === 0) { const e = i === b.length - 1 && per !== 7; s += `<text x="${e ? W : cx}" y="${H - 6}" text-anchor="${e ? 'end' : 'middle'}">${per === 7 ? dl(x.d, { weekday: 'short' }) + ' ' + +x.d.slice(8) : dl(x.d, { day: 'numeric', month: 'short' }).replace('.', '')}</text>`; }
    });
    s += `<text class="cap" x="${Math.min(W - 14, L + sl * (mi + .5))}" y="${y(mx) - 6}" text-anchor="middle">${fmt(mx)}</text>`;
    el.innerHTML = `<div class="chart" tabindex="0" role="img" aria-label="Опыт ${PER[per][1]}: ${fmt(b.reduce((a, x) => a + x.v, 0))}. Больше всего ${b[mi].t}: ${mx}. Стрелками можно пройти по столбцам, цифры есть в таблице."><svg viewBox="0 0 ${W} ${H}" height="${H}">${s}</svg><div class="tip" hidden></div></div>`;
    const c = el.firstChild, tip = c.lastChild; let k = -1;
    const pick = i => {
      k = i; c.classList.toggle('act', i >= 0); c.querySelectorAll('.bar').forEach(p => p.classList.toggle('on', +p.dataset.i === i)); tip.hidden = i < 0;
      if (i < 0) return;
      tip.innerHTML = `<b>${fmt(b[i].v)} опыта</b>${b[i].t}`;
      const tw = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(W - tw, L + sl * (i + .5) - tw / 2)) + 'px'; tip.style.top = Math.max(-46, y(b[i].v) - tip.offsetHeight - 8) + 'px';
    };
    const over = e => { const x = e.clientX - c.getBoundingClientRect().left - L; pick(x < 0 ? -1 : Math.min(b.length - 1, Math.floor(x / sl))); };
    c.onpointermove = over; c.onpointerdown = over; c.onpointerleave = e => { if (e.pointerType === 'mouse') pick(-1); }; c.onblur = () => pick(-1);
    c.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); pick(k < 0 ? b.length - 1 : Math.max(0, Math.min(b.length - 1, k + d))); } else if (e.key === 'Escape') pick(-1); };
  }
  let sized = 0;
  addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => { if (page === 'profile') chart(); }, 120); });

  /** Нажатие на странице; true — это наше. */
  function click(d) {
    if (d.per) { per = +d.per; allGames = false; show(); }
    else if (d.met) { met = d.met; game = ''; draw(); feed(true); }
    else if (d.game !== undefined) { game = d.game; draw(); feed(true); }
    else if (d.xp === 'table') { table = !table; draw(); }
    else if (d.xp === 'games') { allGames = !allGames; draw(); }
    else if (d.xp === 'more') feed(false);
    else return false;
    return true;
  }
  return { show, chart, click };
})();
