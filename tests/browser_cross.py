"""Сводная таблица по месяцам и платёжный календарь в «Моём учёте» (группа finplan) и «Учёте компаний» (coplan): настоящий Chromium,
   четыре размера и четыре темы, часы остановлены на 12.12.2026. Все данные выдуманные."""
import json, os
import __main__ as T
from browser_battle import shot
from browser_company import FIT2, CON2, SIZES

NOW = '2026-12-12T06:00:00Z'
FIN = """Store.change(D => {
  D.ref.wallets = [{ id: 'k', n: 'Карта', open: 2500000 }, { id: 'c', n: 'Наличные', open: 300000 }]; D.ref.kinds = [{ id: 'home', n: 'Дом' }, { id: 'food', n: 'Питание' }, { id: 'auto', n: 'Машина' }];
  D.ref.items = [{ id: 'rent', n: 'Аренда квартиры', k: 'home' }, { id: 'net', n: 'Интернет', k: 'home' }, { id: 'shop', n: 'Продукты', k: 'food' }, { id: 'cafe', n: 'Кафе', k: 'food' }, { id: 'fuel', n: 'Бензин', k: 'auto' }];
  D.ref.srcs = [{ id: 'pay', n: 'Зарплата', t: 'a' }, { id: 'out', n: 'Выплата зарплаты', t: 'i' }, { id: 'tax', n: 'Налог', t: 'h' }, { id: 'side', n: 'Подработка', t: 'i' }]; D.ref.parties = [{ id: 'job', n: 'ОсОО Пример' }, { id: 'isp', n: 'Провайдер' }, { id: 'own', n: 'Хозяйка квартиры' }];
  let n = 0; const add = (t, d, a, o) => D.tx.push({ id: 't' + ++n, t, d, a, w: 'ah'.includes(t) ? '' : 'k', w2: '', k: '', i: '', p: '', n: '', ...(t !== 'e' && t !== 'm' ? { m: d.slice(0, 7) } : {}), ...o });
  for (let i = 0, m = '2025-10'; m <= '2026-12'; i++, m = FinCore.addMonths(m, 1)) { if (m < '2026-12') { add('a', m + '-28', 6500000, { p: 'job', i: 'pay' }); add('h', m + '-28', 650000, { p: 'job', i: 'tax' }); add('i', FinCore.addMonths(m, 1) + '-03', 5850000, { p: 'job', i: 'out', m }); add('e', m + '-05', 2500000, { k: 'home', i: 'rent', p: 'own' }); }
    if (m !== '2026-11') add('e', m + '-08', 120000, { k: 'home', i: 'net', p: 'isp' }); add('e', m + '-10', 900000 + i * 21000, { k: 'food', i: 'shop' }); if (i % 2) add('e', m + '-09', 180000 + i * 3000, { k: 'food', i: 'cafe' }); add('e', m + '-02', 400000, { k: 'auto', i: 'fuel' }); if (i % 4 === 1) add('i', m + '-11', 800000, { i: 'side' }); }
  FinCore.sortTx(D.tx); D.plans = [{ id: 'a', n: 'Аренда квартиры', a: 2500000, ev: 1, m: '2026-10', day: 15, k: 'home', i: 'rent', p: 'own', w: 'k', bell: 1 }, { id: 'b', n: 'Интернет', a: 120000, ev: 1, m: '2026-10', day: 8, k: 'home', i: 'net', p: 'isp', w: 'k', bell: 1 }, { id: 'c', n: 'Страховка машины', a: 850000, m: '2026-12', day: 24, w: 'k' }, { id: 'd', n: 'Подработка', t: 'in', a: 800000, m: '2026-12', day: 28, i: 'side', w: 'k' }];
})"""
CO = """(() => { const l = [], it = (k, i, d) => l.push({ k, i, d }); it('wallet', 'w', { n: 'Расчётный счёт', cur: 'KGS', open: 30000000 }); it('wallet', 'c', { n: 'Касса', cur: 'KGS' });
  for (const [g, n, t, arts] of [['g1', 'Продажи', 'in', ['Оплата от клиентов', 'Обслуживание']], ['g2', 'Офис', 'out', ['Аренда', 'Связь и интернет']], ['g3', 'Люди', 'out', ['Зарплата', 'Бухгалтерия']], ['g4', 'Реклама', 'out', ['Видеосъёмка']]]) { it('group', g, { n }); arts.forEach((a, i) => it('art', g + i, { n: a, t, g })); }
  for (const [i, n] of [['p1', 'Клиент Один'], ['p2', 'Хозяин офиса'], ['p3', 'Бухгалтер']]) it('party', i, { n });
  let n = 0; const op = (t, d, a, art, p, o) => it('op', 'o' + ++n, { t, d, m: d.slice(0, 7), a, w: 'w', art, ...(p ? { p } : {}), ...o });
  for (let i = 0, m = '2025-10'; m <= '2026-12'; i++, m = FinCore.addMonths(m, 1)) { op('in', m + '-07', 18000000 + i * 350000, 'g10', 'p1'); if (i % 3 === 1) op('in', m + '-09', 4500000, 'g11'); if (m < '2026-12') { op('out', m + '-10', 4000000, 'g20', 'p2'); op('out', m + '-28', 9500000, 'g30'); } op('out', m + '-04', 250000, 'g21'); if (m < '2026-11') op('out', m + '-05', 1500000, 'g31', 'p3'); if (i % 4 === 2) op('out', m + '-11', 2500000, 'g40'); }
  it('repeat', 'r1', { n: 'Аренда офиса', a: 4000000, ev: 1, day: 10, m: '2026-10', w: 'w', p: 'p2' }); it('repeat', 'r2', { n: 'Бухгалтерия', a: 1500000, ev: 1, day: 5, m: '2026-10', w: 'w', p: 'p3' }); it('repeat', 'r3', { n: 'Реклама на праздники', a: 3000000, day: 22, m: '2026-12', w: 'w' }); it('repeat', 'r4', { n: 'Доплата по договору', t: 'in', a: 6000000, day: 25, m: '2026-12', w: 'w' });
  return KuCloud.rpc('company_create', { p_name: 'ОсОО «Ромашка»', p_items: l, p_id: null }).then(id => Store.lists(id)); })()"""


async def screens(b, app, name):
    T.open_new(); only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'{name} {w}: '; c = await T.context(b, (w, h)); await c.clock.set_fixed_time(NOW); pg = await T.home(c); await T.register(pg, 'Владелец'); f = await T.launch(pg, app)
        ev = (lambda s, f=f: f.evaluate('s => __ev(s)', s)) if app == 'company' else (lambda s, f=f: f.evaluate(s))
        async def quiet(): await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=8000)
        async def fit(n): await quiet(); await ev("document.querySelector('#toast').className = ''"); bad = [x for x in await f.evaluate(FIT2) if not x.startswith('мелко link') and not (w >= 1000 and x.startswith('мелко') and int(x.split('×')[-1]) >= 32)]; T.check(not bad, tag + n + ' — помещается', bad[:6]); await shot(pg, f"{app}-{n.replace(' ', '_')}-{w}")
        async def said(t): await f.wait_for_function("t => document.querySelector('#toast.show')?.textContent.includes(t)", arg=t, timeout=6000)
        num = lambda s: float(s.replace('\u202f', '').replace('\u00a0', '').replace(' ', '').replace('−', '-').replace(',', '.') or 0)
        if os.environ.get('SHOTS'): await pg.add_style_tag(content='#toast, .save-tip { display: none !important }')
        yield w, tag, pg, f, ev, quiet, fit, said, num
        if f.is_detached(): await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await T.launch(pg, app); ev = lambda s, f=f: f.evaluate(s)      # проверка закрывала приложение
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate("t => KuTheme.set(t)", th)
            for p in (('rep', 'cross'), ('calendar' if app == 'company' else 'plans', '')):
                await ev(f"go('{p[0]}', '{p[1]}')"); await quiet(); bad = await f.evaluate(CON2.replace("'button, small, b, p, h1, h2, span'", "'button, small, b, p, h1, h2, span, th, td, dt, dd'").replace("e.closest('.later", "e.closest('.hid, .later")); T.check(not bad, f'{tag}{th}, {p[0]}: текст читается', bad[:6])
                await shot(pg, f'{app}-{th}-{p[0]}-{w}')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def table(w, tag, f, ev, fit, num, total):
    """Общее для обоих приложений: колонки, сворачивание, прокрутка, остаток сходится."""
    await ev("go('rep', 'cross')"); await fit('таблица'); T.check(await f.locator('.cross thead .yr').count() == 2 and await f.locator('.cross thead tr:nth-child(2) th').count() == 14, tag + 'прошлый год свёрнут, этот по месяцам')
    last = await f.locator('.cross tbody tr').last.locator('td').last.inner_text(); T.check(abs(num(last) - total / 100) < 1, tag + 'остаток на конец равен деньгам в кошельках', (last, total))
    r = await f.evaluate("(() => { const b = document.querySelector('.cross'), t = b.getBoundingClientRect(), q = s => b.querySelector(s).getBoundingClientRect(); b.scrollLeft = 99999; b.scrollTop = 99999; const x = [Math.round(q('tbody .c1').left - t.left), Math.round(q('tbody .c2').left - q('tbody tr.g .c1').right), Math.round(q('thead .c1').top - t.top), b.scrollWidth > b.clientWidth, t.width - q('thead .c1').width - q('thead .c2').width]; b.scrollLeft = 0; b.scrollTop = 0; return x; })()"); T.check(abs(r[0]) <= 1 and abs(r[1]) <= 1 and abs(r[2]) <= 1 and r[3] and r[4] > 130, tag + 'названия и месяцы закреплены при прокрутке', r)
    n = await f.locator('.cross tbody tr').count(); await f.click('[data-act=crossAll]'); m = await f.locator('.cross tbody tr').count(); await f.click('[data-act=crossAll]'); T.check(m < n and await f.locator('.cross tbody tr').count() == n, tag + 'статьи сворачиваются и возвращаются', (n, m))
    y = f.locator('[data-act=crossYear]'); await y.first.click(); T.check(await f.locator('.cross thead tr:nth-child(2) th').count() == 17, tag + 'прошлый год раскрылся'); await fit('таблица два года'); await f.locator('[data-act=crossYear]').first.click()


async def t_finplan(b):
    async for w, tag, pg, f, ev, quiet, fit, said, num in screens(b, 'finance', 'Учёт, платежи'):
        await ev("go('plans')"); await fit('календарь пусто'); await ev(FIN); await table(w, tag, f, ev, fit, num, await ev("[...FinCore.balances(Store.data).values()].reduce((a, b) => a + b, 0)"))
        await f.locator('.cross [data-act=crossOpen][data-t=out][data-i=shop][data-m="2026-11"]').click(); await quiet(); T.check(await ev('page') == 'ops' and await ev("FinCore.filter(Store.data.tx, Ops.f).length") == 1 and '[object' not in await f.inner_text('main'), tag + 'сумма открывает свои операции')
        await ev("go('rep', 'cross')"); await f.click('[data-act=crossBy][data-v=m]'); await fit('таблица по начислению'); T.check(await f.locator('.cross tbody tr').count() and 'Было на начало' not in await f.inner_text('.cross'), tag + 'по начислению — без остатков')
        await f.locator('.cross [data-act=crossOpen][data-t=in][data-g=job][data-m="2026-11"]').first.click(); await quiet(); got = await ev("FinCore.filter(Store.data.tx, Ops.f).map(x => x.t).sort().join('')"); T.check(got in ('ah', 'a', 'h') and 'начислено' in (await f.inner_text('main')).lower(), tag + 'начисленное открывается по месяцу начисления', got); await ev("Acts.opsClear && Acts.opsClear({})"); await ev("CrossT.by = 'd'")
        # календарь
        await ev("go('plans')"); await fit('календарь'); t = (await f.inner_text('main')).replace('\u202f', ' ').replace('\u00a0', ' '); T.check('Просрочено' in t and 'Интернет' in t, tag + 'просроченный платёж виден', t[:300]); got = await ev("PlanCore.agenda(Store.data.plans, { now: FinCore.today(), to: '2026-12-31', paid: planPaid() }).filter(e => !e.paid).map(e => e.r.id + e.d.slice(5))"); T.check(got == ['b11-08', 'a12-15', 'c12-24', 'd12-28'], tag + 'декабрьский интернет уже закрыт записью', got)
        await f.locator('.cal [data-d="2026-12-24"]').click(); await fit('календарь день'); T.check('Страховка машины' in await f.inner_text('main'), tag + 'день показывает свои платежи'); n = await ev('Store.data.tx.length')
        await f.locator('[data-act=planOpen]').first.click(); await fit('платёж'); await f.click('#d-pay'); await quiet(); await f.click('#en-ok'); await f.wait_for_function(f'Store.data.tx.length === {n + 1}'); T.check(await ev("Store.data.plans.find(r => r.id === 'c')['x2026-12'] === Store.data.tx.find(x => x.a === 850000).id"), tag + 'оплата записана и отмечена'); await quiet(); T.check('оплачено' in await f.inner_text('main'), tag + 'платёж закрыт на экране')
        await f.locator('[data-act=calDay]', has_text='Весь месяц').click(); await f.locator('.row.late [data-act=planOpen]').first.click(); await f.click('#d-skip'); await said('пропущен'); await f.locator('#toast button').click(); T.check(await ev("!Store.data.plans.find(r => r.id === 'b')['x2026-11']"), tag + 'пропуск отменяется')
        await f.locator('.row.late [data-act=planOpen]').first.click(); await f.click('#d-link'); await fit('уже записано'); await f.locator('.pick .opt').first.click(); await said('отмечен'); T.check(await f.locator('.row.late').count() == 0, tag + '«Уже есть в операциях» закрывает платёж')
        # новый разовый платёж из дня
        await f.locator('.cal [data-d="2026-12-20"]').click(); await f.click('[data-act=calAdd]'); await fit('новый платёж'); T.check(await f.input_value('#p-d') == '2026-12-20' and await f.input_value('#p-ev') == '0', tag + 'день уже подставлен'); await f.click('#p-ok'); await said('Впишите, за что'); await f.fill('#p-n', 'Подарок'); await f.fill('#p-a', '3 500,50'); await f.click('#p-ok'); await said('Добавлено'); T.check(await ev("Store.data.plans.at(-1).a") == 350050, tag + 'сумма с копейками')
        await f.locator('[data-act=calDay]', has_text='Весь месяц').click(); await f.click('[data-act=planAll]'); await fit('все платежи'); await f.locator('[data-act=editPlan]', has_text='Подарок').click(); await f.click('#p-del'); await said('удалено'); T.check(await ev('Store.data.plans.length') == 4, tag + 'платёж удалён')
        same = await ev("(() => { const a = JSON.stringify(Store.data.plans); Store.load(); return a === JSON.stringify(Store.data.plans); })()"); T.check(same, tag + 'записано и прочитано без потерь'); await ev("go('home')"); await fit('обзор'); T.check(await f.locator('main .card h3', has_text='Платежи').count() == 1, tag + 'ближайшие платежи на «Обзоре»'); await ev("go('more')"); await fit('ещё')
        if w == 390:      # напоминания: убрали последнее — на сервере тоже пусто, даже если приложение успели закрыть
            sent = lambda: f.wait_for_function("localStorage.getItem('kuapp_device_plan_days')", timeout=8000); await sent(); a = await f.evaluate("localStorage.getItem('kuapp_device_plan_days')"); T.check('2026-12-15' in a and '2027-01-15' in a, tag + 'дни напоминаний ушли', a); me = await pg.evaluate('KuCloud.user.playerId'); left = lambda: int(T.sql(f"select count(*) from private.reminders where player_id='{me}' and app='finance'")[0]); T.check(left() > 5, tag + 'напоминания на сервере', left())
            await ev("Store.change(D => { D.plans = D.plans.map(({ bell, ...r }) => r); })"); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f2 = await T.launch(pg, 'finance'); await f2.wait_for_function("localStorage.getItem('kuapp_device_plan_days').endsWith(':')", timeout=8000); T.check(left() == 0, tag + 'лишние напоминания сняты при следующем открытии', left()); f = f2


async def t_coplan(b):
    async for w, tag, pg, f, ev, quiet, fit, said, num in screens(b, 'company', 'Компания, платежи'):
        await f.wait_for_selector('[data-act=newCompany]'); await ev(CO); await f.wait_for_selector('.hero'); await fit('главная с платежами')
        await table(w, tag, f, ev, fit, num, await ev("[...CoCore.balances(Store.D).values()].reduce((a, b) => a + b, 0)"))
        await f.locator('.cross [data-act=crossOpen][data-t=out][data-i=g20][data-m="2026-11"]').click(); await quiet(); T.check(await ev('page') == 'ops' and await ev("CoCore.filter(Store.D, Ops.f).length") == 1, tag + 'сумма открывает свои операции'); await ev('Acts.opsClear({})')
        await ev("go('calendar')"); await fit('календарь'); got = await ev("CoCore.dues(Store.D, now()).map(e => e.r.id + e.d.slice(2) + (e.late ? '!' : ''))"); T.check(got == ['r226-11-05!', 'r226-12-05!', 'r126-12-10!', 'r326-12-22', 'r426-12-25', 'r227-01-05', 'r127-01-10'], tag + 'что ждёт оплаты', got)
        await f.locator('.cal [data-d="2026-12-25"]').click(); await fit('календарь день'); await f.locator('[data-act=dueOpen]').first.click(); await fit('поступление'); await f.click('#d-pay'); T.check(await f.input_value('#f-sum') == '60 000'.replace(' ', '\u00a0') or num(await f.input_value('#f-sum')) == 60000, tag + 'приход заполнен'); await f.click('#f-ok'); await said('Записано'); T.check(await ev("Store.D.ops.some(x => x.rep === 'r4' && x.t === 'in')") and 'пришло' in await f.inner_text('#main'), tag + 'поступление закрыто')
        await f.locator('.cal [data-d="2026-12-18"]').click(); await f.click('[data-act=calAdd]'); await fit('разовый платёж'); T.check(await f.input_value('#p-d') == '2026-12-18', tag + 'день уже подставлен'); await f.fill('#p-n', 'Вывеска'); await f.fill('#p-a', '7000'); await f.click('#p-ok'); await said('Добавлено'); T.check(await ev("[...Store.D.repeat.values()].some(r => r.n === 'Вывеска' && !r.ev && r.day === 18)"), tag + 'разовый платёж записан')
        await ev("go('repeats')"); await fit('все платежи'); await ev("Store.role = 'view', go('calendar')"); await f.locator('[data-act=dueOpen]').first.click(); await fit('платёж зрителю'); T.check(await f.locator('#d-pay, #d-edit').count() == 0, tag + 'зритель видит платёж без кнопок'); await f.click('.sheet header button'); await ev("Store.role = 'owner'")
