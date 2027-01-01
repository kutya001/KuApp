"""Имущество и амортизация в «Учёте компаний» (группа coassets), линии на графиках обоих учётов: настоящий Chromium, четыре размера и четыре темы. Все данные выдуманные."""
import __main__ as T
import browser_cross as X
from browser_company import CON2

LINES = "(() => { const c = document.querySelector('#main .chart'), b = [...c.querySelectorAll('.band')], w = c.getBoundingClientRect(); return { paths: c.querySelectorAll('path.ln').length, dots: c.querySelectorAll('circle.dot').length, n: b.length, on: c.querySelectorAll('.band.on').length, out: [...c.querySelectorAll('.dot')].filter(d => { const r = d.getBoundingClientRect(); return r.left < w.left - 6 || r.right > w.right + 6 || r.top < w.top - 6 || r.bottom > w.bottom + 6; }).length, crowd: [...c.querySelectorAll('.band text')].map(t => t.getBoundingClientRect()).some((r, i, l) => i && r.left < l[i - 1].right - 1) }; })()"
NET = "CoCore.profit(Store.D, now()).V.net['']"


async def lines(f, ev, tag, name, want):
    r = await ev(LINES); T.check(r['paths'] == want and r['dots'] == r['n'] * want and r['on'] == 1 and not r['out'] and not r['crowd'], tag + name + ' — линии с точками, подписи не наезжают', r)
    read = f.locator('#main .read').first; a = await read.inner_text(); await f.locator('#main .chart .band').nth(1).click(position={'x': 5, 'y': 60}); b = await read.inner_text(); T.check(b != a and any(c.isdigit() for c in b), tag + name + ' — у точки видны дата и суммы', (a, b)); await f.page.keyboard.press('ArrowRight'); c = await read.inner_text(); T.check(c not in (a, b), tag + name + ' — стрелка ведёт к следующему месяцу', (b, c))


async def t_coassets(b):
    async for w, tag, pg, f, ev, quiet, fit, said, num in X.screens(b, 'company', 'Имущество'):
        await f.wait_for_selector('[data-act=newCompany]'); await ev(X.CO); await f.wait_for_selector('.hero'); desk = w >= 1000
        item = lambda n: f.locator('#as-grid tbody tr[data-i]' if desk else '#main .meter', has_text=n)
        async def openit(n): await item(n).first.click(); await f.wait_for_selector('.sheet .facts')
        async def edit(n): await openit(n); await f.click('#as-edit'); await f.wait_for_selector('#as-n')
        async def shut(): await f.locator('.sheet header button').last.click()
        # графики — линии
        await ev("Per.scope = 'all', go('reports', 'profit')"); await fit('график ОПУ'); await lines(f, ev, tag, 'ОПУ', 3); await f.locator('#main .chart').scroll_into_view_if_needed(); await X.shot(pg, f'company-линии-{w}'); await ev("Per.scope = 'all', go('reports', 'flow')"); await lines(f, ev, tag, 'ОДДС', 2)
        # список
        await ev("go('assets')"); await fit('имущество список'); T.check(await item('').count() == 3 and 'Клавиатура' not in await f.inner_text('#main'), tag + 'три крупные покупки попали сами', await item('').count())
        await openit('Ноутбук'); await fit('имущество карточка новая'); t = await f.inner_text('.sheet'); T.check(await f.locator('.sheet .as-y').count() == 4 and 'Декабрь' in t and num((await f.inner_text('.sheet .big')).split('осталось')[0]) == 60000, tag + 'карточка: остаток и график по годам', (await f.locator('.sheet .as-y').count(), t[:200]))
        T.check(await f.locator('.sheet .chart path.ln').count() == 1, tag + 'остаток линией'); await f.click('#as-edit'); await fit('имущество правка'); await f.fill('#as-who', 'Офис'); await f.fill('#as-res', '12000'); await f.select_option('#as-life', '12'); await f.locator('#as-det').click(); s = await f.inner_text('.as-shift'); net = await ev(NET)
        T.check('уменьшится' in s, tag + 'до записи видно, как изменится прибыль', s); await f.click('#as-ok'); await said('Сохранено'); d = await ev(NET) - net; T.check(d == -(5000 * 100 * 6 - 2000 * 100 * 6) and str(abs(d) // 100)[:2] in s, tag + 'прибыль изменилась на столько, сколько обещали', (d, s))
        r = await ev("(a => [a.life, a.res, a.rec.who, a.ops.length, a.left])(assetsNow().find(a => a.x.n === 'Ноутбук'))"); T.check(r == [12, 1200000, 'Офис', 1, 4200000], tag + 'срок, стоимость в конце и «у кого» записаны', r)
        await f.locator('#toast button').click(); await said('Отменено'); T.check(await ev('Store.D.asset.size') == 0 and await ev(NET) == net, tag + 'правка отменяется целиком')
        # закрыть с введённым
        await edit('Ноутбук'); await f.fill('#as-n', 'Другое'); await shut(); T.check(await f.locator('.ku-dialog').count() == 1 or 'не сохранится' in await f.inner_text('body'), tag + 'введённое не теряется молча'); await f.get_by_role('button', name='Закрыть', exact=True).last.click(); await f.wait_for_function("!document.querySelector('.sheet')")
        # объединение
        await edit('первый этап'); await f.click('#as-join'); await f.locator('.many .check', has_text='второй этап').click(); await f.click('#pm-ok'); T.check(await f.locator('.as-ops li').count() == 2, tag + 'две оплаты в одной вещи'); await f.fill('#as-n', 'Сайт'); await fit('имущество объединение'); await f.click('#as-ok'); await said('Сохранено'); T.check(await ev("assetsNow().length") == 2 and await ev("assetsNow().find(a => a.x.n === 'Сайт').v") == 54000000, tag + 'сайт — одна вещь за всю сумму'); await fit('имущество объединено')
        await edit('Сайт'); await f.locator('[data-off]').first.click(); await f.click('#as-ok'); await said('Сохранено'); T.check(await ev("assetsNow().length") == 3, tag + 'оплату можно вынуть обратно')
        # продажа с приходом из операций
        await ev("Store.save([{ k: 'op', i: 'sellop', d: { t: 'in', d: '2026-11-20', m: '2026-11', a: 5500000, w: 'w', art: 'g10', n: 'Продали ноутбук' } }])"); await quiet(); await ev('refresh()'); net = await ev(NET); await edit('Ноутбук'); await f.click('[data-end=sold]'); await f.click('[data-pick=sop]'); await f.locator('.pick .opt', has_text='Продали ноутбук').click(); await fit('имущество продажа'); await f.click('#as-ok'); await said('Сохранено')
        r = await ev("(a => [a.gone, a.left, a.sale.got, a.sale.rest])(assetsNow().find(a => a.x.n === 'Ноутбук'))"); left = 7200000 - 200000 * 4; T.check(r == ['2026-11', 0, 5500000, left], tag + 'продан в месяц прихода', r); T.check(await ev(NET) == net - 5500000 + (5500000 - left) + 200000 * 2, tag + 'приход не посчитан дважды', (await ev(NET), net))
        await ev("Per.scope = 'all', go('reports', 'profit')"); T.check('Результат от продажи' in await f.inner_text('.cross'), tag + 'строка продажи в ОПУ'); await f.locator('.cross tr.s', has_text='Результат от продажи').locator('td button').last.click(); await quiet(); T.check(await ev("page") == 'ops' and sorted(await ev("CoCore.filter(Store.D, Ops.f).map(x => x.n)")) == ['Ноутбук', 'Продали ноутбук'], tag + 'из ОПУ — к покупке и продаже'); await ev("Acts.crossBack()")
        await ev("go('assets')"); T.check(await item('Ноутбук').count() == 0, tag + 'проданное не среди служащих'); await f.click('[data-act=assetT][data-v=old]'); T.check(await item('Ноутбук').count() == 1, tag + 'и есть среди списанных'); await openit('Ноутбук'); T.check('Убыток от продажи' in await f.inner_text('.sheet'), tag + 'в карточке — убыток от продажи'); await shut(); await f.click('[data-act=assetT][data-v=""]')
        # вручную, до начала учёта
        bal = await ev("[...CoCore.balances(Store.D).values()].join()"); await f.click('#fab') if await f.locator('#fab').is_visible() else await ev("Acts.assetNew()"); await fit('имущество новое'); await f.click('#as-ok'); T.check(await ev('Store.D.asset.size') == 2, tag + 'без названия не записывается', await ev('Store.D.asset.size'))
        await f.fill('#as-n', 'Стол и стулья'); await f.fill('#as-v', '36000'); await f.fill('#as-d', '2025-01-15'); await f.click('#as-ok'); await said('Добавлено'); r = await ev("(a => [a.v, a.done, a.ops.length])(assetsNow().find(a => a.x.n === 'Стол и стулья'))"); T.check(r == [3600000, 2300000, 0] and await ev("[...CoCore.balances(Store.D).values()].join()") == bal, tag + 'добавлено вручную, деньги не тронуты', r); T.check(await ev("CoCore.profit(Store.D, now()).months[0]") == '2025-10', tag + 'месяцев до начала учёта в ОПУ нет')
        # настройка
        await f.click('[data-act=assetSet]'); await fit('настройка амортизации'); net = await ev(NET); T.check('месяца' in await f.locator('#ss-same option').first.inner_text(), tag + 'у «Когда начинать» свои подписи'); await f.fill('#ss-min', '1000'); await f.select_option('#ss-life', '60'); await f.select_option('[data-art=g51]', '24'); s = await f.inner_text('.as-shift'); T.check('Прошлые месяцы' in s and 'прибыль' in s, tag + 'настройка: видна разница прибыли', s); await f.click('#ss-ok'); await said('Сохранено')
        r = await ev("assetsNow().map(a => a.x.n + ':' + a.life).sort()"); T.check('Клавиатура:60' in r and await ev("Store.D.art.get('g51').life") == 24 and await ev('CoCore.setOf(Store.D).min') == 100000, tag + 'срок, порог и срок статьи записаны', r); await f.locator('#toast button').click(); await said('Отменено'); T.check(await ev(NET) == net and await ev('Store.D.set.size') == 0, tag + 'настройка отменяется целиком')
        # выгрузка и зритель
        async with pg.expect_download() as dl: await f.click('[data-act=assetCsv]')
        p = await (await dl.value).path(); csv = open(p, encoding='utf-8-sig').read(); T.check(csv.count('\n') == await ev('assetsNow().length') and 'Стол и стулья' in csv, tag + 'выгружено в таблицу', csv[:200])
        await ev("Store.role = 'view', go('assets')"); await openit('Стол'); T.check(await f.locator('#as-edit').count() == 0 and not await f.locator('#fab').is_visible(), tag + 'зритель смотрит, но не меняет'); await shut(); await f.click('[data-act=assetSet]'); T.check(await f.locator('#ss-ok').count() == 0 and await f.locator('#ss-life').is_disabled(), tag + 'зрителю настройка без правки'); await shut(); await ev("Store.role = 'owner'")
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate("t => KuTheme.set(t)", th); await ev("go('assets')"); await quiet()
            for n, q in (('список', None), ('карточка', 'Acts.asset({ id: assetsNow()[0].id })'), ('правка', 'assetForm(assetsNow()[0])'), ('настройка', 'Acts.assetSet()')):
                if q: await ev(q)
                await quiet(); bad = await f.evaluate(CON2.replace("'button, small, b, p, h1, h2, span'", "'button, small, b, p, h1, h2, span, th, td, dt, dd, summary'")); T.check(not bad, f'{tag}{th}, имущество {n}: текст читается', bad[:6]); await X.shot(pg, f'company-{th}-имущество-{n}-{w}')
                if q: await ev('sheets.at(-1).close()')
        await f.evaluate("t => KuTheme.set(t)", 'light')
