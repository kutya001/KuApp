"""Дэшборд отчётов «Моего учёта» и «Учёта компаний»: числа, диаграммы, отбор, платежи, топливо, расстановка, память в аккаунте. Часы стоят на 12.12.2026, данные выдуманы."""
import os
import __main__ as T
from browser_cross import FIN, CO, screens

FUEL = """Store.change(D => { D.ref.items.push({ id: 'wash', n: 'Мойка', k: 'auto' }, { id: 'taxi', n: 'Такси', k: '' }); D.tx = D.tx.filter(x => x.i !== 'fuel'); D.auto.cars.push({ id: 'car', n: 'Пример' }); let n = 0; const add = (d, a, i, t) => D.tx.push({ id: 'z' + ++n, t: 'e', d, a, w: 'k', w2: '', k: i === 'taxi' ? '' : 'auto', i, p: '', n: t, m: '' });
  for (let i = 0, m = '2025-01'; m <= '2026-12'; i++, m = FinCore.addMonths(m, 1)) { D.auto.log.push({ id: 'o' + i, d: m + '-01', c: 'car', km: 10000 + i * 1000, n: '' }); if (m < '2026-12') { add(m + '-05', 320000 + i * 4000, 'fuel', 'Бензин-40'); add(m + '-20', 320000 + i * 4000, 'fuel', 'Бензин-40'); add(m + '-21', 100000, 'wash', ''); add(m + '-22', 50000, 'taxi', ''); } } FinCore.sortTx(D.tx); })"""
IDS = "[...document.querySelectorAll('.bd-g .blk')].map(e => e.dataset.id)"
SUM = "(t, from = '', to = '9999', ok = () => true) => planRound(TX().filter(x => x.t === t && x.d >= from && x.d <= to && ok(x)).reduce((s, x) => s + x.a, 0))"


async def board(w, tag, pg, f, ev, quiet, fit, num, app):
    company = app == 'company'; key = app + '_board'; nar = w < 800
    shot = lambda n: pg.screenshot(path=os.environ['SHOTS'] + f'/bd-{app}-{w}-{n}.png') if os.environ.get('SHOTS') else quiet()
    low = lambda q: ev(f"document.querySelector('{q}').scrollIntoView({{ block: 'start' }})")
    sel = lambda q: f.locator(q); txt = lambda q: f.locator(q).first.inner_text(); blk = lambda i: f.locator(f'.blk[data-id={i}]')
    saved = lambda: ev(f"JSON.parse(localStorage.getItem('{key}'))"); ids = lambda: ev(IDS)
    await ev("globalThis.TX = () => " + ("CoCore.crossData(Store.D, 'd', now()).items" if company else "Store.data.tx.filter(x => x.t === 'e' || x.t === 'i').map(x => ({ ...x, t: x.t === 'e' ? 'out' : 'in' }))")); await ev('globalThis.SUM = ' + SUM)
    async def dash(): await ev("go('reports', 'dash')"); await quiet()
    async def pressed(a, v): return await sel(f'.bd [data-a={a}][data-v="{v}"]').first.get_attribute('aria-pressed') == 'true'
    await dash(); nar = await ev("!!document.querySelector('.nr')"); await fit('дэшборд'); await shot('top')
    want = ['kin', 'kout', 'knet', 'krest', 'coutk', 'couti', 'cinp', 'coutp', 'cini', 'coutw', *(['coutpr', 'cinpr'] if company else []), 'tin', 'tout', 'pout', 'pin', 'cout', 'cin', 'mat', 'bout', 'bin']; T.check(await ids() == want, tag + 'порядок карточек по умолчанию', await ids())
    for q in ('coutk', 'coutw', 'tin', 'pout', 'mat', 'bout'): await low(f'.blk[data-id={q}]'); await shot(q)
    r = [await txt('.blk[data-id=kin] dd'), await txt('.blk[data-id=kout] dd'), await ev("SUM('in', '2026')"), await ev("SUM('out', '2026')")]; T.check(r[:2] == r[2:], tag + 'доходы и расходы года — по операциям', r)
    rest = await ev("planRound([...CoCore.balances(Store.D).values()].reduce((a, b) => a + b, 0))" if company else "planRound([...FinCore.balances(Store.data).values()].reduce((a, b) => a + b, 0))"); T.check(await txt('.blk[data-id=krest] dd') == rest, tag + 'остаток равен деньгам в кошельках', (await txt('.blk[data-id=krest] dd'), rest))
    r = await ev("(() => { const l = CrossT.cross.R.lines, v = k => planRound(l.find(x => x.key === k).v['']); return [v('in'), v('out')]; })()"); T.check(r[0] and r == [await ev("SUM('in', '2026')"), await ev("SUM('out', '2026')")], tag + 'сводная таблица сходится с числами сверху', r)
    T.check(await sel('.cross').count() == 1 and await sel('.cross-top [data-act=crossDims]').count() == 1, tag + 'сводная таблица с настройкой на месте')
    r = await ev("['tin', 'tout'].map(i => [...document.querySelectorAll(`.blk[data-id=${i}] .v`)].length)"); T.check(min(r) >= 6, tag + 'суммы подписаны на графиках без наведения', r)
    # нажатие отбирает весь экран, повторное — снимает; таблица и графики идут за отбором
    g = '{ g: x => x.g, i: x => x.art }' if company else '{ g: x => x.k, i: x => x.i }'; first = blk('coutk').locator('.lg button').first; name = (await first.locator('span').inner_text()).strip(); await first.click(); await quiet()
    hit = await ev(f"(G => {{ const v = Board.state.f.c[0].split('|')[1]; return [SUM('out', '2026', '9999', x => G.g(x) === v), planRound(CrossT.cross.R.lines.find(x => x.key === 'out').v[''])]; }})({g})")
    T.check(hit[0] == hit[1] == await txt('.blk[data-id=kout] dd'), tag + 'отбор по виду: число сверху, таблица и операции сходятся', (name, hit, await txt('.blk[data-id=kout] dd'))); T.check('kin' in await ids() and 'tin' not in await ids() and name in await txt('.blk[data-id=coutk] h3'), tag + 'выбран вид расходов — доходные карточки не мешают', await ids()); await fit('отбор по виду'); await shot('pick')
    await blk('coutk').locator('.lg button', has_text=name).first.click(); await quiet(); T.check(not await ev('Object.keys(Board.state.f).length') and await ids() == want, tag + 'второе нажатие снимает отбор')
    # дерево
    async def open_dim(k):
        if nar: await f.click('.bd [data-a=allf]'); await fit('фильтры'); await f.click(f'.sheet [data-a=dim][data-v={k}]')
        else: await f.click(f'.bd-f [data-a=dim][data-v={k}]')
        await quiet()
    await open_dim('c'); await fit('дерево статей'); await shot('tree'); T.check(await sel('.tree .d0').count() == 2 and await sel('.tree .d1').count() > 3, tag + 'дерево: расходы и доходы, внутри виды'); b = sel('.tree .d1 [data-t=tick]').first; v = await b.get_attribute('data-v'); await b.click(); T.check(await sel(f'.tree [data-t=tick][data-v="{v}"]').get_attribute('aria-checked') == 'true' and await sel('.tree .d0 [data-t=tick]').first.get_attribute('aria-checked') == 'mixed', tag + 'ветка отмечена, раздел — частично'); await f.fill('.bd-tree input', 'ъъъ'); T.check('Ничего не нашлось' in await txt('.tree'), tag + 'поиск в дереве'); await f.fill('.bd-tree input', ''); await f.click('.bd-tree [data-t=ok]'); await quiet(); T.check(await ev('Board.state.f.c') == [v] and not await sel('.sheet').count(), tag + 'дерево отбирает ветку', await ev('Board.state.f'))
    await f.locator('.bd-f [data-a=reset]').click(); await quiet(); await open_dim('p'); t = await txt('.tree'); T.check('поставщики' in t and 'покупатели' in t, tag + 'контрагенты: поставщики и покупатели', t[:120]); await f.click('.bd-tree [data-t=close]'); await quiet()
    if await sel('.sheet').count(): await ev('while (sheets.length) sheets.at(-1).close()'); await quiet()
    await open_dim('w'); await fit('кошельки'); await ev('while (sheets.length) sheets.at(-1).close()'); await quiet()
    # сроки
    for p, n in (('q', 'квартал 2026'), ('m', 'Декабрь 2026'), ('a', ''), ('y', '2026 год')):
        await f.click(f'.bd-f [data-a=per][data-v={p}]'); await quiet(); await fit('срок ' + p); T.check(not n or n in await txt('.bd-f .step b'), tag + 'срок ' + p, n)
    await f.click('.bd-f [data-a=go][data-v="-1"]'); await quiet(); T.check('2025 год' in await txt('.bd-f .step b') and await txt('.blk[data-id=kout] dd') == await ev("SUM('out', '2025', '2025-12-31')"), tag + 'прошлый год: стрелка назад', await txt('.blk[data-id=kout] dd')); await f.click('.bd-f [data-a=go][data-v="1"]'); await quiet()
    await f.click('.bd-f [data-a=per][data-v=c]'); await f.fill('#bd-from', '2026-03-05'); await f.locator('#bd-from').blur(); await quiet(); await f.fill('#bd-to', '2026-04-20'); await f.locator('#bd-to').blur(); await quiet(); T.check(await txt('.blk[data-id=kout] dd') == await ev("SUM('out', '2026-03-05', '2026-04-20')") == await ev("planRound(CrossT.cross.R.lines.find(x => x.key === 'out').v[''])"), tag + 'свои даты: и числа, и таблица — только за них'); await fit('свои даты'); await f.click('.bd-f [data-a=per][data-v=y]'); await quiet()
    for u in ('q', 'y', 'm'): await sel(f'.bd [data-a=unit][data-v={u}]').click(); await quiet(); T.check(await ev("document.querySelectorAll('.blk[data-id=tout] .hitb').length") == {'q': 4, 'y': 1, 'm': 12}[u], tag + 'шаг графика ' + u)
    # виды диаграмм: каждый рисуется и помнится
    for k in ('pie', 'bars', 'cols', 'line', 'table', 'donut'): await blk('coutk').locator(f'[data-a=type][data-v={k}]').click(); await quiet(); h = await blk('coutk').inner_html(); T.check('NaN' not in h and 'undefined' not in h and await blk('coutk').locator({'pie': '.lg', 'donut': '.total', 'bars': '.hb', 'table': 'tfoot', 'cols': '.hitb', 'line': '.leg'}[k]).count(), tag + 'вид диаграммы ' + k); await fit('диаграмма ' + k)
    # операция за суммой и обратно
    await pg.mouse.move(1, 1); await low('.blk[data-id=tout]'); await blk('tout').locator('.read [data-a=ops]').scroll_into_view_if_needed(); at = await ev("document.querySelector('.blk[data-id=tout] .read [data-a=ops]').dataset.c"); mon = await ev(f"FinCore.MONTHS[{int(at[5:])} - 1].toLowerCase()"); await blk('tout').locator('.read [data-a=ops]').click(); await quiet(); T.check(await ev('page') == 'ops' and f'Расходы, {mon} 2026' in await txt('#main'), tag + 'сумма месяца открывает операции', (await txt('#main'))[:200]); await f.click('#head-back'); await quiet(); T.check(await ev('page') == 'reports', tag + 'и «назад» — к дэшборду')
    # платежи
    await f.click('.bd-tabs [data-v=pay]'); await quiet(); await fit('платежи'); await shot('pay'); r = await ev("[...document.querySelectorAll('.blk[data-id=cout] .tri b')].map(e => e.innerText)"); T.check(len(r) == 3 and '0' != r[0], tag + 'оплачено, просрочено, осталось', r)
    top = r; n = await sel('.pgr .cl').count(); T.check(n > 3, tag + 'кому и когда — таблицей', n); await low('.blk[data-id=grid]'); await shot('pay2'); await blk('cout').locator('[data-a=payst][data-v=late]').click(); await fit('список просроченных'); T.check('росрочен' in await txt('.sheet'), tag + 'нажали «Просрочено» — список'); await ev('while (sheets.length) sheets.at(-1).close()'); await quiet(); await f.click('.bd-f [data-a=per][data-v=m]'); await quiet(); await fit('платежи месяц'); T.check(await sel('.pcal .pd').count() == 31, tag + 'месяц — календарём'); await low('.blk[data-id=grid]'); await shot('pcal'); await f.click('.bd-f [data-a=per][data-v=y]'); await quiet()
    await dash(); r = await ev("[...document.querySelectorAll('.blk[data-id=pout] .tri b')].map(e => e.innerText)"); T.check(r == top, tag + 'те же суммы платежей на дэшборде', (r, top))
    # остальные отчёты — теми же вкладками
    for k in (('profit', 'flow', 'invest') if company else ('fuel', 'cash', 'settle')): await f.click(f'.bd-tabs [data-v={k}]'); await quiet(); await fit('вкладка ' + k); await shot(k); h = await f.inner_html('.bd'); T.check(len(await txt('#rep')) > 20 and 'NaN' not in h and 'undefined' not in h, tag + 'вкладка ' + k)
    # расстановка и память
    await dash(); await f.click('.bd [data-a=ed]'); await quiet(); await fit('настройка вида'); await shot('edit'); e = lambda i, a, d='': blk(i).locator(f'.ed [data-a={a}]' + (f'[data-d="{d}"]' if d else '')); await e('couti', 'mv', '-1').click(); await e('coutw', 'off').click(); await quiet(); T.check(await ids() == [x for x in ['kin', 'kout', 'knet', 'krest', 'couti', 'coutk', *want[6:]] if x != 'coutw'], tag + 'переставили и убрали', await ids())
    if not nar: await e('couti', 'wd', '1').click(); await quiet(); T.check(await ev("document.querySelector('.blk[data-id=couti]').style.gridColumn.includes('span 6')"), tag + 'карточка шире')
    await sel('#bd-tray [data-v=line]').click(); await quiet(); T.check('line' in await ids(), tag + 'запасную карточку достали')
    one, two = ('knet', 'krest') if nar else ('tin', 'tout'); a = await ids(); await blk(one).locator('.grip').scroll_into_view_if_needed(); g1 = await blk(one).locator('.grip').bounding_box(); g2 = await blk(two).bounding_box(); await pg.mouse.move(g1['x'] + 20, g1['y'] + 20); await pg.mouse.down(); await pg.mouse.move(g2['x'] + g2['width'] / 2, g2['y'] + 60, steps=8); await pg.wait_for_timeout(80); await pg.mouse.up(); await quiet(); b = await ids(); T.check(b.index(one) == a.index(two) and b.index(two) == a.index(one), tag + 'перетащили мышью', (a, b))
    await sel('.bd [data-a=edok]').click(); await quiet(); mine = await ids(); await blk('coutp').locator('[data-a=type][data-v=table]').click(); await f.click('.bd-f [data-a=side][data-v=out]'); await quiet(); s = await saved(); T.check(s['t'] > 0 and s['lay']['dash']['off'] == ['coutw'], tag + 'вид записан в сохранения аккаунта', s)
    await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400); f2 = await T.launch(pg, app); ev2 = (lambda q: f2.evaluate('s => __ev(s)', q)) if company else (lambda q: f2.evaluate(q)); await f2.wait_for_selector('.hero'); await ev2("go('reports')"); await f2.wait_for_selector('.bd-g .blk'); got = await ev2(IDS); T.check(got and got == [x for x in mine if x in got] and await ev2('Board.state.t') == 'out' and await f2.locator('.blk[data-id=coutp] table').count() == 1, tag + 'открыли снова — тот же порядок, отбор и виды', got)
    await ev2("Acts.bd({ a: 'reset' }); Acts.bd({ a: 'ed' }); Acts.bd({ a: 'edreset' }); Acts.bd({ a: 'edok' })"); T.check(await ev2(IDS) == want, tag + '«Как было вначале»', await ev2(IDS))


async def t_findash(b):
    for app, name in (('finance', 'Дэшборд, мой учёт'), ('company', 'Дэшборд, компания')):
        if os.environ.get('ONLY', app) != app: continue
        async for w, tag, pg, f, ev, quiet, fit, said, num in screens(b, app, name):
            sel = lambda q: f.locator(q); txt = lambda q: f.locator(q).first.inner_text(); company = app == 'company'; pg.set_default_timeout(6000)
            if company: await f.wait_for_selector('[data-act=newCompany]'); await ev(CO); await f.wait_for_selector('.hero')
            else: await ev(FIN)
            if not company:
                # топливо
                await ev(FUEL); await ev("go('reports', 'fuel')"); await quiet(); await fit('топливо')
                if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/bd-finance-{w}-fuel0.png')
                r = await ev("[...document.querySelectorAll('.fuel-t tbody tr')].map(t => [...t.cells].map(c => c.innerText))"); v = [[num(x) for x in q[1:]] for q in r]; T.check([q[0] for q in r] == ['100 км', '1 км', '1 литр', '1 сом', '100 сом'] and abs(v[0][1] - 8) < .01 and abs(v[1][0] - v[1][1] * v[2][0]) < .01 and abs(v[2][2] - 12.5) < .01 and abs(v[3][1] * v[2][0] - 1) < .01, tag + 'сколько стоит километр, литр и сом — сходится', r)
                t = await txt('.fuel-t'); T.check('Мойка' in t and 'Такси' not in t, tag + 'остальные расходы на машину — без такси', t[-120:]); T.check(await sel('.bd-g .ch svg').count() == 6, tag + 'динамика: шесть графиков', await sel('.bd-g .ch svg').count())
                for p in ('q', 'm', 'a', 'y'): await f.click(f'.bd-f [data-a=per][data-v={p}]'); await quiet(); await fit('топливо, срок ' + p); T.check('NaN' not in await f.inner_html('#bd-in'), tag + 'топливо: срок ' + p)
                # календарь
                await ev("go('plans')"); await quiet(); await fit('календарь')
                r = await ev("(() => { const now = FinCore.today(), E = PlanCore.agenda(Store.data.plans, { now, to: '2026-12-31', paid: planPaid() }), need = E.filter(e => e.ym === '2026-12' && PlanCore.side(e.r) === 'out'), s = l => planRound(l.reduce((n, e) => n + (e.paid ? e.paid.a : e.r.a), 0)); return [[...document.querySelectorAll('.pay-dash .kpi dd')].map(e => e.innerText.replace('≈ ', '')), [s(need), s(need.filter(e => e.paid)), s(need.filter(e => !e.paid))]]; })()"); T.check(r[0][:3] == r[1], tag + 'надо, заплачено, осталось', r)
                T.check(await sel('.pay-m .chart svg').count() == 1 and await sel('.pay-d .chart svg').count() == 1, tag + 'два графика'); q = sel('.pay-m .band[data-key="2026-11"]'); await q.scroll_into_view_if_needed(); await q.click()
                if await sel('.pay-m .read [data-m="2026-11"]').count(): await sel('.pay-m .read [data-m="2026-11"]').click()
                await quiet(); T.check('Ноябрь 2026' in await txt('.pay-dash h3') and 'Ноябрь 2026' in await txt('.stepper'), tag + 'месяц с графика открывается в календаре'); await ev("PayCal.m = ''; go('home')")
            await board(w, tag, pg, f, ev, quiet, fit, num, app)
