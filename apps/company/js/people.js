'use strict';
/* Компании, люди и роли, история изменений. */
const ROLES = { owner: ['Владелец', 'всё, включая людей и удаление компании'], book: ['Бухгалтер', 'записи, выписки, справочники'], view: ['Только смотрит', 'видит все записи и отчёты, менять ничего не может'] };
Acts.companies = () => {
  const s = openSheet({ title: 'Компании', cls: 'small', body: `<div class="rows">${Store.list.map(c => `<button type="button" class="row" data-c="${esc(c.id)}" ${c.id === Store.id ? 'aria-current="true"' : ''}><span><b>${esc(c.name)}</b><small>${ROLES[c.role][0]}</small></span>${c.id === Store.id ? ic('check') : ''}</button>`).join('')}</div><button type="button" class="btn wide" id="c-new" style="margin-top:12px">${ic('plus')}Новая компания</button>` });
  s.el.addEventListener('click', async e => { const b = e.target.closest('[data-c]'); if (!b) return; s.close(); if (b.dataset.c === Store.id) return; Load = null; Ops.f = {}; Per.reset(); await busy(() => Store.open(b.dataset.c), 'Открываем…'); go('home'); });
  s.$('#c-new').onclick = () => { s.close(); Acts.newCompany(); };
};
Acts.newCompany = () => {
  const s = openSheet({ title: 'Новая компания', cls: 'small', body: `<div class="form"><label>Название<input id="n-n" maxlength="80" autocomplete="organization" placeholder="Например, ОсОО «Ромашка»"></label><label class="check"><input type="checkbox" id="n-s" checked><span>Заполнить справочники<small>обычные статьи доходов и расходов, их можно изменить</small></span></label></div>`, foot: '<button type="button" class="btn main" id="n-ok">Завести</button>' });
  const id = crypto.randomUUID(), seed = CoCore.seed(), purse = [{ k: 'wallet', i: FinCore.newId(), r: 0, d: { n: 'Касса', cur: CoCore.BASE } }];      // один номер на все попытки: повтор после обрыва связи не заведёт вторую компанию
  s.$('#n-n').onkeydown = e => { if (e.key === 'Enter') s.$('#n-ok').click(); };
  s.$('#n-ok').onclick = async () => { const n = s.$('#n-n').value.trim(); if (n.length < 2) { toast('Впишите название'); return s.$('#n-n').focus(); }
    if (!await busy(() => KuCloud.rpc('company_create', { p_name: n, p_items: s.$('#n-s').checked ? seed : purse, p_id: id }), 'Заводим…')) return; s.close(); Load = null; Ops.f = {}; Per.reset(); await busy(() => Store.lists(id)); go('home'); toast('Компания заведена'); };
};

const People = { id: '', list: null };
async function loadPeople() { const id = Store.id; try { const l = await KuCloud.rpc('company_people', { p_company: id }); if (Store.id === id) { People.id = id; People.list = l; if (page === 'people') refresh(); } } catch (e) { if (page === 'people' && $('people')) $('people').innerHTML = `<p class="empty">${esc(e.message)}</p>`; } }
Pages.people = {
  title: 'Компания и люди', tab: 'more', up: 'more', add: () => Store.owner ? [{ act: 'person', n: 'Человек' }] : [],
  draw(main) {
    const l = People.id === Store.id ? People.list : null;
    main.innerHTML = `<div class="narrow"><section class="card"><small>Компания</small><h2 style="margin:2px 0 6px">${esc(Store.name)}</h2><p class="hint">Ваша роль: ${ROLES[Store.role]?.[0].toLowerCase() || ''} — ${ROLES[Store.role]?.[1] || ''}</p><div class="btns">${Store.owner ? '<button type="button" class="btn" data-act="renameCo">Переименовать</button><button type="button" class="btn danger" data-act="deleteCo">Удалить компанию</button>' : '<button type="button" class="btn danger" data-act="leaveCo">Выйти из компании</button>'}</div></section>
      <section class="card rows" id="people"><div class="card-head"><h3>Кто видит эту компанию</h3></div>${l ? l.map(p => `<${Store.owner ? 'button type="button"' : 'div'} class="row" ${Store.owner ? `data-act="person" data-id="${esc(p.login || '')}"` : ''}><span><b>${esc(p.name)}${p.me ? ' (вы)' : ''}</b><small>${esc([p.login, ROLES[p.role][0].toLowerCase(), p.title].filter(Boolean).join(' · '))}</small>${p.open ? '' : '<small class="bad">Приложение ему ещё не открыто: Управление → Доступ</small>'}</span>${Store.owner ? ic('next') : ''}</${Store.owner ? 'button' : 'div'}>`).join('') : '<p class="empty">Загружаем…</p>'}</section>
      <p class="hint" style="margin:0 6px">Другие пользователи KuApp эту компанию не видят, пока владелец их не добавит.</p></div>`;
    if (!l) loadPeople();
  }
};
Acts.person = ({ id }) => {
  const p = id && People.list?.find(x => x.login === id), s = openSheet({ title: p ? p.name : 'Добавить человека', cls: 'small', focus: p ? '#h-t' : '#h-l', body: `<div class="form">${p ? '' : '<label>Логин в KuApp<input id="h-l" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false"></label>'}<div class="fld"><span class="lbl">Роль</span>${Object.entries(ROLES).map(([v, [n, t]]) => `<label class="check"><input type="radio" name="role" value="${v}" ${v === (p?.role || 'view') ? 'checked' : ''}><span>${n}<small>${t}</small></span></label>`).join('')}</div><label>Должность, если нужно<input id="h-t" maxlength="60" autocomplete="off" placeholder="Например, учредитель" value="${esc(p?.title || '')}"></label></div>`, foot: `${p ? '<button type="button" class="btn danger" id="h-del">Убрать</button>' : ''}<button type="button" class="btn main" id="h-ok">${p ? 'Сохранить' : 'Добавить'}</button>` });
  const send = async role => { const login = p ? p.login : s.$('#h-l').value.trim(); if (!login) { toast('Впишите логин'); return s.$('#h-l').focus(); }
    const l = await busy(() => KuCloud.rpc('company_person', { p_company: Store.id, p_login: login, p_role: role, p_title: s.$('#h-t').value.trim() })); if (!l) return; s.close(); People.list = l; if (p?.me) await busy(() => Store.lists()); refresh(); const q = l.find?.(x => x.login === login.toLowerCase()); toast(!role ? 'Доступ закрыт' : q && !q.open ? 'Добавлен. Откройте ему приложение: Управление → Доступ' : p ? 'Сохранено' : 'Добавлен'); };
  s.$('#h-ok').onclick = () => send(s.el.querySelector('[name=role]:checked').value);
  if (p) s.$('#h-del').onclick = async () => { if (await KuArcade.confirm('Компания сразу пропадёт у этого человека. Его записи останутся.', { title: `Убрать: ${p.name}?`, ok: 'Убрать', danger: true })) send(null); };
};
Acts.leaveCo = async () => { const me = KuCloud.user?.login; if (me && await KuArcade.confirm('Вернуть доступ сможет только владелец.', { title: `Выйти из «${Store.name}»?`, ok: 'Выйти', danger: true }) && await busy(() => KuCloud.rpc('company_person', { p_company: Store.id, p_login: me, p_role: null }))) { await busy(() => Store.lists()); go('home'); } };
Acts.renameCo = () => { const s = openSheet({ title: 'Название компании', cls: 'small', body: `<div class="form"><label>Название<input id="n-n" maxlength="80" value="${esc(Store.name)}"></label></div>`, foot: '<button type="button" class="btn main" id="n-ok">Сохранить</button>' }); s.$('#n-ok').onclick = async () => { const n = s.$('#n-n').value.trim(); if (await busy(() => KuCloud.rpc('company_rename', { p_company: Store.id, p_name: n }))) { s.close(); await busy(() => Store.lists()); refresh(); toast('Сохранено'); } }; };
Acts.deleteCo = () => { const s = openSheet({ title: 'Удалить компанию?', cls: 'small', body: `<p>Удалятся все операции, справочники и история — у всех, кто её видит. Вернуть будет нельзя. Сначала можно выгрузить операции в Excel: «Ещё» → «Выгрузить».</p><div class="form" style="margin-top:12px"><label>Чтобы подтвердить, впишите название: ${esc(Store.name)}<input id="n-n" autocomplete="off"></label></div>`, foot: '<button type="button" class="btn danger" id="n-ok">Удалить навсегда</button>' });
  s.$('#n-ok').onclick = async () => { if (await busy(() => KuCloud.rpc('company_delete', { p_company: Store.id, p_name: s.$('#n-n').value }))) { s.close(); Load = null; await busy(() => Store.lists()); go('home'); toast('Компания удалена'); } }; };

/* ── История ── */
const KNAMES = { op: 'операция', wallet: 'кошелёк', group: 'вид операций', art: 'статья', ptype: 'вид контрагентов', party: 'контрагент', project: 'проект', repeat: 'постоянный платёж', rate: 'курс', asset: 'имущество', set: 'настройка' };
const FIELDS = { t: ['Вид', v => CoCore.TYPES[v]], d: ['Дата', v => FinCore.isDate(v) ? dateRu(v) : v], m: ['Начислено', v => monthName(v)], a: ['Сумма', v => fmt(v)], a2: ['Пришло', v => fmt(v)], w: ['Кошелёк', v => nameOf('wallet', v)], w2: ['Куда', v => nameOf('wallet', v)], art: ['Статья', v => nameOf('art', v)], p: ['Контрагент', v => nameOf('party', v)], pr: ['Проект', v => nameOf('project', v)], g: ['Вид', v => nameOf('group', v)], ty: ['Вид', v => nameOf('ptype', v)], n: ['Название', v => v], link: ['Документ', v => v], rep: ['Постоянный платёж', v => nameOf('repeat', v)], per: ['За месяц', v => monthName(v)], tech: ['Техническая', v => v ? 'да' : 'нет'], np: ['В прибыли', v => v ? 'нет' : 'да'], pl: ['Строка ОПУ', v => ({ ...CoCore.PL.in, ...CoCore.PL.out })[v]], cf: ['Раздел ОДДС', v => PlanCore.FLOWS[v]], life: ['Срок службы', v => lifeText(v)], wo: ['Продано или списано', v => monthName(v)], res: ['Стоимость в конце срока', v => fmt(v)], got: ['Продано за', v => fmt(v)], sop: ['Приход от продажи', v => { const x = Store.D.op.get(v); return x ? `${dateRu(x.d)}, ${fmt(x.a)}` : 'удалён'; }], ops: ['Покупок', v => v.length], who: ['У кого', v => v], det: ['Заметка', v => v], min: ['Списывать покупки от', v => fmt(v)], same: ['Начинать', v => v ? 'с месяца покупки' : 'со следующего месяца'], inv: ['Вложения', v => v ? 'да' : 'нет'], off: ['Скрыто', v => v ? 'да' : 'нет'], open: ['Начальный остаток', v => fmt(v)], acc: ['Счёт', v => v], cur: ['Валюта', v => v], day: ['День', v => v], ev: ['Как часто', v => CoCore.EVERY[v]], ap: ['Сумма примерная', v => v ? 'да' : 'нет'], on: ['Оплату ищем с', v => FinCore.isDate(v) ? dateRu(v) : v], quiet: ['Напоминать', v => v ? 'нет' : 'да'], v: ['Курс', v => v], c: ['Валюта', v => v] };
/** Что поменялось — словами. */
const diffText = (k, was, now) => Object.keys({ ...was, ...now }).filter(f => FIELDS[f] && JSON.stringify(was?.[f]) !== JSON.stringify(now?.[f])).map(f => { const n = k === 'op' && f === 'n' ? 'Примечание' : k === 'asset' && f === 'v' ? 'Стоимость' : k === 'asset' && f === 'm' ? 'Списывать с' : FIELDS[f][0], s = v => v === undefined ? 'пусто' : String((k === 'asset' && f === 'v' ? fmt : FIELDS[f][1])(v) ?? ''); return was && now ? `${n}: ${s(was[f])} → ${s(now[f])}` : `${n}: ${s((now || was)[f])}`; });
const rowName = (k, d) => k === 'op' ? `${CoCore.TYPES[d.t]} ${fmtShort(d.a)}${d.art ? ', ' + nameOf('art', d.art) : ''}` : k === 'rate' ? `${d.c} ${dateRu(d.d)}` : k === 'set' ? 'Настройка амортизации' : d.n;
const stamp = at => { const t = new Date(at), p = n => String(n).padStart(2, '0'); return `${p(t.getDate())}.${p(t.getMonth() + 1)}.${t.getFullYear()} ${p(t.getHours())}:${p(t.getMinutes())}`; };
const deed = (was, now) => !was ? 'добавлено' : !now ? 'удалено' : 'изменено';
Acts.rowLog = async ({ k, id }) => { const l = await busy(() => KuCloud.rpc('company_log', { p_company: Store.id, p_kind: k, p_id: id })); if (Array.isArray(l)) openSheet({ title: 'Кто и когда менял', cls: 'nar hist', body: l.map(x => `<div class="grp"><b>${esc(x.who || 'Удалённый аккаунт')}</b><small> ${stamp(x.at)} · ${deed(x.was, x.now)}${x.note ? ' · ' + esc(x.note) : ''}</small>${x.was && x.now ? `<pre>${esc(diffText(k, x.was, x.now).join('\n'))}</pre>` : ''}</div>`).join('') || '<p class="empty">Записей нет</p>' }); };
const Log = { id: '', ver: -1, list: null, more: false };
async function loadLog(more) {
  const id = Store.id, ver = Store.ver; try { const l = await KuCloud.rpc('company_log', { p_company: id, p_before: more ? Log.list.at(-1).rev : null }); if (Store.id !== id) return; Object.assign(Log, { id, ver, list: more ? [...Log.list, ...l] : l, more: l.length === 50 }); if (page === 'log') refresh(); }
  catch (e) { if (page === 'log' && $('log')) $('log').innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}
Pages.log = {
  title: 'История', tab: 'more', up: 'more',
  draw(main) {
    const ok = Log.id === Store.id && Log.ver === Store.ver && Log.list;
    main.innerHTML = `<div class="narrow"><section class="card rows" id="log">${ok ? Log.list.map(b => `<button type="button" class="row" data-act="batch" data-id="${b.rev}"><span><b>${esc(b.n > 1 ? `${b.note || 'Изменения'}: ${b.n}` : rowName(b.k, b.now || b.was))}</b><small>${esc(b.who || 'Удалённый аккаунт')} · ${stamp(b.at)} · ${b.n > 1 ? 'пачкой' : `${KNAMES[b.k]}, ${deed(b.was, b.now)}`}${b.n === 1 && b.note ? ' · ' + esc(b.note) : ''}</small></span>${ic('next')}</button>`).join('') || '<p class="empty">Изменений ещё не было</p>' : '<p class="empty">Загружаем…</p>'}</section>${ok && Log.more ? '<button type="button" class="btn wide" data-act="logMore">Раньше</button>' : ''}</div>`;
    if (!ok) loadLog();
  }
};
Acts.logMore = () => loadLog(true);
/** Пачка изменений целиком, с отменой. Отменить можно, только пока её строки никто не менял после. */
Acts.batch = async ({ id }) => {
  const l = await busy(() => KuCloud.rpc('company_log', { p_company: Store.id, p_rev: +id })); if (!Array.isArray(l)) return;
  const s = openSheet({ title: l.length > 1 ? `Изменения: ${l.length}` : 'Изменение', cls: 'nar hist', focus: 'header button', body: l.slice(0, 200).map(x => `<div class="grp"><b>${esc(rowName(x.k, x.now || x.was))}</b><small> ${KNAMES[x.k]}, ${deed(x.was, x.now)}</small><pre>${esc(diffText(x.k, x.was, x.now).join('\n'))}</pre></div>`).join('') + (l.length > 200 ? `<p class="hint">Показаны первые 200</p>` : ''), foot: Store.edit ? '<button type="button" class="btn danger" id="b-undo">Отменить это изменение</button>' : '' });
  if (Store.edit) s.$('#b-undo').onclick = async () => {
    const same = x => { const r = Store.rows.get(x.k + ' ' + x.i); return x.now ? r?.r === +id : !r; }, bad = l.filter(x => !same(x)).length;
    if (bad) return toast(bad === l.length ? 'Это уже менялось позже — отменить нельзя' : `Часть строк (${bad}) уже менялась позже — отменить всё сразу нельзя`);
    if (!await KuArcade.confirm(l.length > 1 ? `Все изменения этой пачки (${l.length}) вернутся назад.` : 'Запись станет такой, как до этого изменения.', { title: 'Отменить изменение?', ok: 'Отменить изменение', cancel: 'Оставить', danger: true })) return;
    if (await put(l.map(x => ({ k: x.k, i: x.i, d: x.was })), 'Отменено', 'Отмена')) s.close();
  };
};
