'use strict';
/* «Просмотры» и «Заявки»: кто открывал резюме и визитку и что написал.
 * Просмотры — это прежний журнал из таблицы (Store.data.views) и новые визиты из базы, одним списком. Новые видит только администратор, они грузятся порциями
 * и живут в памяти: в сохранения, облако учёта и копию не попадают. Тексты с сайтов — чужие: на экран только через esc(). */
const SITES = { resume: 'Резюме', services: 'Визитка' }, LEAD_ST = { new: 'Новая', work: 'В работе', done: 'Закрыта' }, VDEV = { Mobile: 'Телефон', Tablet: 'Планшет', Desktop: 'Компьютер' };
const VACTS = { pdf: 'скачал PDF', contact: 'сохранил контакт', whatsapp: 'WhatsApp', telegram: 'Telegram', phone: 'телефон', email: 'почта', other: 'второй сайт' };
const VSECS = { hero: 'Начало', about: 'Обо мне', experience: 'Опыт', projects: 'Проекты', skills: 'Навыки', education: 'Образование', contact: 'Контакты', 'pain-points': 'Проблемы', services: 'Услуги', deliverables: 'Результат', cases: 'Примеры', 'why-trust': 'Почему я', testimonials: 'Отзывы', roadmap: 'Этапы', pricing: 'Цены', quiz: 'Опрос', faq: 'Вопросы', 'bottom-cta': 'Призыв внизу' };
const Views = { shown: 0, STEP: 60 };
const viewCol = name => Store.data.views.cols.findIndex(c => FinCore.norm(c) === FinCore.norm(name));
/** Адрес источника коротко: «l.instagram.com» вместо полной ссылки. */
const viewSrc = s => /^[a-z-]+:\/\//.test(s) ? s.replace(/^[a-z-]+:\/\/(www\.|m\.|l\.|lm\.)?/, '').replace(/\/.*$/, '') : s || 'Не указан';
const viewPlace = v => [v.ci, v.co].filter(Boolean).join(', ') || 'Место не определено';
const viewWhen = v => FinCore.isDate(v.at.slice(0, 10)) ? dateRu(v.at.slice(0, 10)) + ', ' + v.at.slice(11, 16) : v.at || 'Без даты';
const viewTime = s => s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`;

/* ── Новые визиты и заявки: загрузка ── */
const Visits = (() => {
  let rows = new Map(), leads = [], who = '', since = '', at = 0, busy = null, rev = 0, edits = 0;
  const V = { f: { site: '', period: '', from: '', to: '', src: '', again: false, bots: false }, st: '', err: '', done: false,
    get rev() { return rev; }, get rows() { return rows; }, get leads() { return leads; }, get fresh() { return !V.mine ? 0 : leads.filter(l => l.status === 'new').length; },
    cloud() { try { return window.parent !== window && window.parent.KuCloud || null; } catch { return null; } },
    get mine() { return V.cloud()?.user?.role === 'admin'; },
    touch() { rev++; }, edited() { edits++; }, load };
  const show = () => { rev++; if (page === 'views' && !document.activeElement?.closest?.('.v-filter')) refresh(); else if (page === 'views') V.late = true; };
  async function pull(fn, args, take) { let next = null; do { const d = await V.cloud().rpc(fn, { ...args, ...next }); if (V.cloud()?.user?.playerId !== who) throw new Error('Аккаунт сменился'); take(d); next = d.next && (d.next.since ? { p_since: d.next.since } : { p_before: d.next.before, p_before_id: d.next.id }); } while (next); }
  /** Первый раз — всё, порциями; потом только новое и дополненное. */
  function load(force) {
    const id = V.mine ? V.cloud().user.playerId : ''; if (id !== who) { rows = new Map(); leads = []; since = ''; at = 0; who = id; V.done = false; rev++; }
    if (!id) return Promise.resolve(); if (busy) return busy; if (!force && Date.now() - at < 20000) return Promise.resolve();
    const noted = V.st !== ''; V.st = V.done && !noted ? '' : 'load'; V.err = '';
    return busy = (async () => {
      try {
        let got, e; do { got = []; e = edits; await pull('leads_pull', { p_limit: 200 }, d => got.push(...d.rows)); } while (e !== edits);      // пока грузили, заявку изменили — список уже старый
        const same = V.done && JSON.stringify(leads) === JSON.stringify(got); leads = got;
        const was = since; let first = true, n = 0, now = '';
        await pull('visits_pull', was ? { p_since: was, p_limit: 500 } : { p_limit: 500 }, d => { now ||= d.now; for (const v of d.rows) { const old = rows.get(v.id); if (!old || JSON.stringify(old) !== JSON.stringify(v)) { rows.set(v.id, v); n++; } } if (!was && first && d.next) { first = false; show(); } });
        since = now; at = Date.now(); V.st = ''; const quiet = V.done && same && !n && !noted; V.done = true; if (!quiet) show();
      } catch (e) { V.st = 'err'; V.err = e.message || 'Нет связи'; at = Date.now(); show(); } finally { busy = null; }
    })();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && page === 'views') load(); });
  document.addEventListener('focusout', e => { if (V.late && e.target.closest?.('.v-filter')) { V.late = false; setTimeout(() => page === 'views' && refresh(), 0); } });
  return V;
})();
Acts.visitsAgain = () => { Visits.st = 'load'; refresh(); Visits.load(true); };

/** Все визиты одним списком, новые сверху: { id, i — номер в прежнем журнале, v — новый визит, at, site, co, ci, ip, isp, ref, src, ty, mo, os, app, sec, scr, cl, lg, who — чей, bot, n — который раз }. */
const viewList = (() => {
  let key = '', list = [];
  return () => {
    const k = Store.rev + '|' + Visits.rev; if (k === key) return list; key = k; list = [];
    const { cols, rows } = Store.data.views, at = new Map(cols.map((c, i) => [FinCore.norm(c), i])), col = n => at.get(FinCore.norm(n)), I = Object.fromEntries(Object.entries({ at: 'Дата записи', ip: 'IP-адрес', co: 'Страна', ci: 'Город', isp: 'Провайдер', ref: 'Источник (Ref)', ty: 'Тип устройства', br: 'Бренд', mo: 'Полное имя модели', os: 'ОС', app: 'Приложение', sec: 'Время на странице (с)', scr: 'Глубина скролла (%)', cl: 'Кликнул', lg: 'Язык / Регион', url: 'URL', text: 'Параметр (Текст)' }).map(([k, n]) => [k, col(n)]));
    rows.forEach((r, i) => {
      const g = k => { const v = r[I[k]]; return v === null || v === undefined || v === '—' || v === '?' || v === 'Unknown' ? '' : v; }, s = k => String(g(k)), num = k => g(k) === '' || isNaN(+g(k)) ? '' : +g(k), ref = s('ref'), tag = /^src=([^·]*)(?:·\s*)?/.exec(ref), where = s('url') + ' ' + s('text'), ip = s('ip'), real = /\d[.:]|:[\da-f]/i.test(ip), cl = g('cl');
      list.push({ id: 'o' + i, i, at: s('at'), site: /my-services|визитк/i.test(where) ? 'services' : /resume|резюме/i.test(where) ? 'resume' : '', co: s('co'), ci: s('ci'), ip, isp: s('isp'), ref: tag ? ref.slice(tag[0].length).trim() : ref, src: tag ? tag[1].trim() : '', ty: s('ty'), mo: s('mo') || s('br'), os: s('os'), app: s('app'), sec: num('sec'), scr: num('scr'), cl: typeof cl === 'boolean' ? cl ? 'Да' : 'Нет' : String(cl), lg: s('lg'), who: real ? 'ip' + ip : '', bot: false });
    });
    list.reverse();                                                       // прежний журнал идёт от старых к новым
    if (Visits.mine) for (const v of Visits.rows.values()) list.push({ id: v.id, v, at: v.at, site: v.site, co: v.country, ci: v.city, ip: v.ip, isp: v.isp, ref: v.ref, src: v.src, ty: v.device, mo: v.model, os: v.os, app: v.browser, sec: v.sec, scr: v.scroll, cl: v.acts.map(a => VACTS[a] || a).join(', '), lg: v.locale, who: v.who || (v.ip ? 'ip' + v.ip : ''), bot: v.bot });
    list = list.map((v, i) => [v, i]).sort((a, b) => a[0].at < b[0].at ? 1 : a[0].at > b[0].at ? -1 : a[1] - b[1]).map(x => x[0]);
    const n = new Map(); for (const v of list) if (v.who && !v.bot) n.set(v.who, (n.get(v.who) || 0) + 1); for (const v of list) v.n = n.get(v.who) || 1;
    return list;
  };
})();
function viewPass() {
  const f = Visits.f, [a, b] = f.period === 'own' ? [f.from, f.to] : f.period === 'week' ? [FinCore.addDays(FinCore.today(), -6), ''] : periodOf(f.period);
  return viewList().filter(v => (f.bots || !v.bot) && (!f.site || v.site === f.site) && (!f.src || v.src === f.src) && (!f.again || v.n > 1) && (!a || v.at.slice(0, 10) >= a) && (!b || v.at.slice(0, 10) <= b));
}
const viewCount = (list, fn) => { const m = new Map(); for (const x of list) { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
const viewPeople = list => new Set(list.filter(v => v.who).map(v => v.who)).size;

/* ── Шапка раздела: вкладки, отбор, состояние загрузки ── */
const viewsTab = () => pageArg === 'leads' && Visits.mine ? 'leads' : 'seen';
const viewsSeg = () => Visits.mine ? seg('viewsTab', [['seen', 'Просмотры'], ['leads', 'Заявки' + (Visits.fresh ? ` <i class="pill hot">${Visits.fresh}</i>` : '')]], viewsTab(), 'Раздел') : '';
Acts.viewsTab = d => go('views', d.v);
const viewsNote = () => !Visits.mine ? '' : Visits.st === 'err' ? `<p class="v-note bad" role="status">Новые визиты и заявки не загрузились: ${esc(Visits.err)}. <button type="button" class="link" data-act="visitsAgain">Повторить</button></p>` : Visits.st === 'load' ? '<p class="v-note" role="status">Загружаем новые визиты…</p>' : '';
function viewsFilter() {
  const f = Visits.f, all = viewList(), tags = viewCount(all.filter(v => v.src), v => v.src), bots = all.filter(v => v.bot).length, opt = (v, n, now) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(n)}</option>`;
  const sel = (k, name, list) => `<select id="vf-${k}" data-vf="${k}" class="${f[k] ? 'on' : ''}" aria-label="${name}">${list.map(([v, n]) => opt(v, n, f[k])).join('')}</select>`, chip = (k, n) => `<button type="button" class="chip" data-act="viewsFlag" data-k="${k}" aria-pressed="${f[k]}">${n}</button>`;
  return `<div class="v-filter chips">${sel('site', 'Сайт', [['', 'Оба сайта'], ...Object.entries(SITES)])}${sel('period', 'Период', [['', 'За всё время'], ['week', 'Последние 7 дней'], ...Object.entries(PERIODS).filter(p => p[0])])}${tags.length ? sel('src', 'Ссылка с меткой', [['', 'Все ссылки'], ...tags.map(([t, n]) => [t, `${t} (${n})`])]) : ''}${chip('again', 'Повторные')}${bots ? chip('bots', `Роботы: ${bots}`) : ''}
    ${f.period === 'own' ? `<label class="v-date"><span>С</span><input type="date" id="vf-from" data-vf="from" value="${f.from}"></label><label class="v-date"><span>По</span><input type="date" id="vf-to" data-vf="to" value="${f.to}"></label>` : ''}</div>`;
}
Acts.viewsFlag = d => { Visits.f[d.k] = !Visits.f[d.k]; Views.shown = 0; refresh(); };
document.addEventListener('change', e => { const k = e.target.dataset?.vf; if (!k) return; Visits.f[k] = e.target.value; Views.shown = 0; Visits.late = false; const id = e.target.id; refresh(); $(id)?.focus({ preventScroll: true }); });
const VIEWS_NONE = () => Visits.mine ? Visits.st === 'load' ? 'Загружаем…' : 'Визитов пока нет. Они появятся, когда кто-нибудь откроет резюме или визитку' : 'Просмотров нет. Они появятся после переноса таблицы с листом «Просмотры Резюме»';

Pages.views = {
  title: 'Просмотры', tab: 'more', up: 'more', add: () => [],
  draw(main) {
    Visits.load(); if (viewsTab() === 'leads') return drawLeads(main);
    if (!viewList().length) { main.innerHTML = `<div class="narrow v-page">${viewsSeg()}${viewsNote()}<section class="card"><p class="empty">${VIEWS_NONE()}</p></section></div>`; return; }
    const rows = viewPass(), num = n => n.toLocaleString('ru-RU'), day = v => v.at.slice(0, 10), days = rows.map(day).filter(FinCore.isDate);
    const top = (title, l, n = 6) => l.length ? `<section class="card"><h3>${title}</h3>${l.slice(0, n).map(([k, c]) => `<div class="meter"><span class="line"><span>${esc(k || 'Не указано')}</span><span class="sum">${num(c)}</span></span>${bar(c / l[0][1], 'net')}</div>`).join('')}</section>` : '';
    const ms = viewCount(rows, v => v.at.slice(0, 7)).filter(m => FinCore.isMonth(m[0])).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 12), max = Math.max(1, ...ms.map(m => m[1]));
    main.innerHTML = `<div class="v-page">${viewsSeg()}${viewsNote()}${viewsFilter()}${rows.length ? `<div class="cols"><div><section class="card"><p class="big mid">${num(rows.length)} ${plural(rows.length, 'просмотр', 'просмотра', 'просмотров')}</p><p class="hint">Разных посетителей: ${num(viewPeople(rows))}${days.length ? `, с ${dateRu(days.at(-1))} по ${dateRu(days[0])}` : ''}</p>
        <h4>По месяцам</h4>${ms.map(([m, c]) => `<div class="meter"><span class="line"><span>${monthName(m)}</span><span class="sum">${num(c)}</span></span>${bar(c / max, 'net')}</div>`).join('')}</section>
      ${top('Откуда перешли', viewCount(rows, v => viewSrc(v.ref)))}${top('По ссылкам с меткой', viewCount(rows.filter(v => v.src), v => v.src))}${top('Города', viewCount(rows, viewPlace))}${top('Устройства', viewCount(rows, v => v.mo || v.os))}</div>
      <div><section class="card"><h3>Все просмотры</h3><div class="rows" id="v-list"></div><button type="button" class="link" id="v-more" data-act="moreViews">Показать ещё</button></section></div></div>` : '<section class="card"><p class="empty">Под отбор ничего не подошло</p></section>'}</div>`;
    if (rows.length) { const was = Views.shown; Views.shown = 0; moreViews(Math.max(was, Views.STEP)); }
  }
};
const viewRow = (v, act = 'openView') => `<button type="button" class="tx" data-act="${act}" data-id="${esc(v.id)}"><span class="tx-main"><b>${esc(viewPlace(v))}</b><small>${esc([SITES[v.site], v.src && 'метка ' + v.src, v.mo || v.os || VDEV[v.ty] || 'Устройство не определено', viewSrc(v.ref)].filter(Boolean).join(' · '))}</small>${v.v && (v.sec || v.cl) ? `<small>${esc([v.sec && viewTime(v.sec), v.cl].filter(Boolean).join(' · '))}</small>` : ''}</span><small class="sum">${esc(viewWhen(v))}</small></button>`;
function moreViews(n = Views.STEP) {
  const rows = viewPass(), from = Views.shown, to = Math.min(rows.length, from + n); if (!$('v-list')) return;
  Views.shown = to; $('v-list').insertAdjacentHTML('beforeend', rows.slice(from, to).map(v => viewRow(v)).join('')); $('v-more').hidden = to >= rows.length;
}
Acts.moreViews = () => moreViews();

/* ── Карточка визита ── */
/* Полсотни столбцов прежней таблицы — по смыслу; незнакомые попадут в «Остальное» */
const VIEW_PARTS = [['Кто и откуда', ['Страна', 'Город', 'IP-адрес', 'Провайдер', 'Источник (Ref)', 'Часовой пояс', 'Язык / Регион', 'Номер визита']], ['Что делали', ['Время на странице (с)', 'Глубина скролла (%)', 'Кликнул', 'URL', 'Параметр (Текст)', 'UTM Source', 'UTM Medium', 'UTM Campaign']], ['Устройство', ['Тип устройства', 'Бренд', 'Модель', 'Полное имя модели', 'ОС', 'Версия ОС', 'Приложение', 'Версия приложения', 'Экран (от клиента)', 'Сенсорный экран']]];
function viewFacts(x) {
  if (x.v) { const v = x.v; return { parts: [['Кто и откуда', [['Сайт', SITES[v.site]], ['Страна', v.country], ['Город', v.city], ['IP-адрес', v.ip], ['Провайдер', v.isp], ['Источник', v.ref || 'Прямой заход'], ['Ссылка с меткой', v.src], ['UTM Source', v.utm_source], ['UTM Medium', v.utm_medium], ['UTM Campaign', v.utm_campaign], ['Часовой пояс', v.tz], ['Робот', v.bot ? 'Да' : '']]],
    ['Что делали', [['Время на странице', viewTime(v.sec)], ['Прокрутка', v.scroll + '%'], ['Дошёл до разделов', v.sections.map(s => VSECS[s] || s).join(', ')], ['Действия', x.cl || 'Нет'], ['Язык на сайте', { ru: 'Русский', kg: 'Кыргызский', en: 'Английский' }[v.lang] || v.lang]]], ['Устройство', [['Вид', VDEV[v.device]], ['Модель', v.model], ['Система', v.os], ['Браузер', v.browser], ['Экран', v.screen.replace('x', '×')], ['Язык устройства', v.locale]]]], rest: v.ua ? [['Строка браузера', v.ua]] : [] }; }
  const { cols, rows } = Store.data.views, r = rows[x.i] || [], show = v => v === null || v === undefined || v === '' || v === '—' ? '' : typeof v === 'boolean' ? v ? 'Да' : 'Нет' : String(v), left = new Map(cols.map((c, i) => [FinCore.norm(c), [c, show(r[i])]])); left.delete(FinCore.norm('Дата записи'));
  const parts = VIEW_PARTS.map(([n, l]) => [n, l.map(c => { const k = FinCore.norm(c), v = left.get(k); left.delete(k); return v; }).filter(v => v && v[1])]).filter(p => p[1].length);
  return { parts, rest: [...left.values()].filter(v => v[1]) };
}
Acts.openView = d => {
  const x = viewList().find(v => v.id === d.id); if (!x) return;
  const { parts, rest } = viewFacts(x), more = x.who ? viewList().filter(v => v.who === x.who && v !== x) : [], lead = x.v ? Visits.leads.filter(l => l.visit === x.id) : [];
  openSheet({ title: 'Просмотр', cls: 'small view', focus: 'header button', body: `<p class="big mid">${esc(viewPlace(x))}</p><p class="what">${FinCore.isDate(x.at.slice(0, 10)) ? dayFull(x.at.slice(0, 10)) + ', ' + esc(x.at.slice(11, 16)) : esc(x.at)}</p>
    ${lead.length ? `<h4>${lead.length > 1 ? 'Заявки' : 'Заявка'} с этого визита</h4><div class="rows">${lead.map(leadRow).join('')}</div>` : ''}${parts.map(([n, l]) => `<h4>${n}</h4>${facts(l)}`).join('')}${rest.length ? `<details class="more"><summary>Остальное: ${rest.length}</summary>${facts(rest)}</details>` : ''}
    ${more.length ? `<h4>Другие визиты этого посетителя: ${more.length}</h4><div class="rows">${more.slice(0, 30).map(v => viewRow(v, 'swapView')).join('')}</div>${more.length > 30 ? '<p class="hint">Показаны последние 30</p>' : ''}` : ''}` });
};
Acts.swapView = d => { sheets.at(-1)?.close(); Acts.openView(d); };

/* ── Заявки ── */
const leadPill = l => `<i class="pill lead-${l.status}">${LEAD_ST[l.status]}</i>`;
const leadRow = l => `<button type="button" class="tx" data-act="openLead" data-id="${esc(l.id)}"><span class="tx-main"><b>${esc(l.name)}</b><small>${esc(l.contact)}</small>${l.message ? `<small class="note">${esc(l.message)}</small>` : ''}</span><span class="lead-side">${leadPill(l)}<small class="sum">${esc(viewWhen(l))}</small></span></button>`;
const leadsNone = () => Visits.st === 'load' ? 'Загружаем…' : Visits.st === 'err' ? 'Заявки не загрузились' : 'Заявок пока нет. Они появятся, когда кто-нибудь заполнит форму на сайте';
function drawLeads(main) {
  const l = Visits.leads; main.innerHTML = `<div class="narrow v-page">${viewsSeg()}${viewsNote()}<section class="card"><h3>${l.length ? `${l.length.toLocaleString('ru-RU')} ${plural(l.length, 'заявка', 'заявки', 'заявок')}` : 'Заявки'}</h3>${l.length ? `<div class="rows">${l.map(leadRow).join('')}</div>` : `<p class="empty">${leadsNone()}</p>`}</section></div>`;
}
/** Чем ответить: по виду контакта. Ссылка собирается только из проверенных знаков. */
function leadLinks(s) {
  const out = [], mail = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(s)?.[0], tg = !mail && /(?:^|\s|t\.me\/)@?([a-z]\w{4,31})$/i.exec(s.trim())?.[1], tel = !mail && /^[\d\s()+.-]+$/.test(s) && s.replace(/\D/g, '');
  if (mail) out.push(['mailto:' + mail, 'Написать на почту']); if (tg && /@|t\.me/.test(s)) out.push(['https://t.me/' + tg, 'Написать в Telegram']);
  if (tel && tel.length >= 9 && tel.length <= 15) { const n = tel.length === 10 && tel[0] === '0' ? '996' + tel.slice(1) : tel.length === 9 ? '996' + tel : tel; out.push([`https://wa.me/${n}`, 'Написать в WhatsApp'], ['tel:+' + n, 'Позвонить']); }
  return out.length ? `<div class="lead-go">${out.map(([h, n]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('')}</div>` : '';
}
Acts.openLead = d => openCard(() => {
  const l = Visits.leads.find(x => x.id === d.id); if (!l) return null; const v = l.visit && Visits.rows.get(l.visit);
  return { title: 'Заявка', foot: cardFoot([{ act: 'dropLead', id: l.id, n: 'Удалить', ic: 'trash', cls: 'danger' }]), body: `<p class="big mid">${esc(l.name)}</p><p class="what">${esc(l.contact)}</p>${leadLinks(l.contact)}${l.message ? `<p class="lead-text">${esc(l.message)}</p>` : ''}
    <h4>Состояние</h4><div class="seg" role="group" aria-label="Состояние заявки">${Object.entries(LEAD_ST).map(([k, n]) => `<button type="button" data-act="leadSet" data-id="${esc(l.id)}" data-v="${k}" aria-pressed="${k === l.status}">${n}</button>`).join('')}</div>
    <h4>Откуда</h4>${facts([['Когда', viewWhen(l)], ['Сайт', SITES[l.site]], ['Ссылка с меткой', l.src]])}${v ? `<div class="rows">${viewRow(viewList().find(x => x.id === l.visit))}</div>` : '<p class="hint">Визит этой заявки не записан</p>'}` };
});
const leadsDraw = () => { Visits.touch(); if (page === 'views') refresh(); else for (const s of [...sheets]) s.draw?.(); };
Acts.leadSet = async d => {
  const l = Visits.leads.find(x => x.id === d.id), was = l?.status; if (!l || was === d.v) return; l.status = d.v; leadsDraw();
  Visits.edited(); try { await Visits.cloud().rpc('lead_set', { p_id: l.id, p_status: d.v }); toast('Заявка: ' + LEAD_ST[d.v].toLowerCase()); } catch (e) { l.status = was; leadsDraw(); toast('Не записано: ' + e.message); } finally { Visits.edited(); }
};
Acts.dropLead = async d => {
  const l = Visits.leads.find(x => x.id === d.id); if (!l || !await KuArcade.confirm(`Заявка от «${l.name}» удалится навсегда. Визит останется.`, { title: 'Удалить заявку?', ok: 'Удалить', danger: true })) return;
  Visits.edited(); try { await Visits.cloud().rpc('lead_drop', { p_id: l.id }); const i = Visits.leads.findIndex(x => x.id === l.id); if (i >= 0) Visits.leads.splice(i, 1); leadsDraw(); toast('Заявка удалена'); } catch (e) { toast('Не удалено: ' + e.message); } finally { Visits.edited(); }
};
