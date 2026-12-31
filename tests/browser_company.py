"""«Учёт компаний» в настоящем Chromium: завести компанию, загрузить выписки, разнести по статьям, записать, поправить, отменить, отчёты,
   постоянные платежи, люди и роли, вторая вкладка, работа без сети, таблица туда и обратно; четыре размера и четыре темы. Данные выдуманные."""
import csv, io, json, os
import __main__ as T
from browser_battle import shot
from browser_studio import FIT, CONTRAST

ROOT = "(document.querySelector('#ku-lock') ? '#ku-lock' : document.querySelector('.sheet-bg:last-of-type .sheet') ? '.sheet-bg:last-of-type .sheet' : '#app')"
FIT2 = FIT[:FIT.index("top = !")] + "top = " + ROOT + FIT[FIT.index(", root = document"):]
FIT2 = FIT2.replace("top !== '#sheet-box'", "top === '#app'").replace("e.closest('#view, #pl-body, #ar-body')", "e.closest('#main')").replace("e.closest('.bub, .para')", "e.closest('.bub, .para, .wide-t, .grid, .link')").replace("if (e.tagName === 'BUTTON' && (r.width", "if (e.tagName === 'BUTTON' && !e.closest('.wide-t, .grid, .rf-scroll') && !(e.matches('.link, .chip, .icon-btn, .t-name, .t-arr') && innerWidth > 1000) && (r.width").replace("if (r.left < -1", "if (e.closest('.wide-t, .grid, .rf-scroll, .chips.line')) continue; if (r.left < -1")
assert "e.closest('#main')" in FIT2 and "top === '#app'" in FIT2, 'проверка вёрстки студии изменилась — поправьте замены выше'
CON2 = CONTRAST[:CONTRAST.index("document.querySelector(!document")] + "document.querySelector(" + ROOT + CONTRAST[CONTRAST.index(");\n  for (const e of root"):]
A1, A2, FIRM = '1111222233334444', '5555666677778888', 'ОсОО Ромашка'


def bakai(acc, opening, rows):
    bal, out = opening, [['Выписка по счету'], [f'KGS {acc}'], ['с 01.05.2026 по 31.05.2026'], [f'Клиент: {FIRM}'], [f'Входящий остаток: {opening}'], ['Дата операции', '№ док.', 'Отправитель/получатель', 'Пополнение', 'Списание', 'Остаток', 'Детализация', 'Дата исполнения']]
    for d, t, doc, a, b, who, det in rows: bal = round(bal + a - b, 2); out.append([d, doc, who, a or None, b or None, bal, det, f'{d} {t}'])
    return T.make_xlsx({'Лист': out + [[f'Исходящий остаток: {bal}']]})


MAIN = [('02.05.2026', '10:00:00', '1', 50000, 0, 'Иванов Иван', 'Взнос учредителя'), ('03.05.2026', '11:00:00', '2', 0, 20000, f'{FIRM} {A2}', 'Перевод между своими счетами'), ('04.05.2026', '12:00:00', '3', 0, 1500, 'Кафе Пример', 'Оплата по QR'), ('06.05.2026', '12:00:00', '4', 0, 1250.5, 'Кафе Пример', 'Оплата по QR'), ('20.05.2026', '12:00:00', '5', 12000, 0, 'Клиент Один', 'Оплата по счету')]
CARD = [('03.05.2026', '11:02:00', '9', 20000, 0, f'{FIRM} {A1}', 'Перевод между своими счетами'), ('07.05.2026', '08:00:00', '12', 0, 450.5, 'SERVICE.EXAMPLE', 'Торговая точка SERVICE.EXAMPLE')]
XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
files = lambda *l: [{'name': n, 'mimeType': XLSX, 'buffer': b} for n, b in l]
SIZES = [(360, 640), (390, 844), (844, 390), (1280, 800)]


async def t_company(b):
    T.open_new(); only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag, wide = f'Компания {w}: ', w >= 1000; c = await T.context(b, (w, h)); pg = await T.home(c); await T.register(pg, 'Владелец'); f = await T.launch(pg, 'company'); ev = lambda s: f.evaluate('s => __ev(s)', s)
        async def quiet(): await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity) && document.querySelector('#busy').hidden", timeout=8000)
        async def fit(name): await quiet(); await ev("document.querySelector('#toast').classList.remove('show')"); bad = await f.evaluate(FIT2); T.check(not bad, tag + name + ' — помещается', bad[:6]); await shot(pg, f"company-{name.replace(' ', '_')}-{w}")
        async def said(t): await f.wait_for_function("t => document.querySelector('#toast.show')?.textContent.includes(t)", arg=t, timeout=6000)
        async def pick(text, new=False):
            s = f.locator('.sheet-bg.pick').last
            if new: await s.locator('input').fill(text); await s.locator('.opt.add').click()
            else: await s.locator('.opt', has_text=text).first.click()
        async def ok(): await f.locator('.ku-dialog button:not(.ghost)').click()
        async def add(name):
            await f.click('#fab')
            if await f.locator('.fab-bg').count(): await f.locator('.fab-bg [role=menuitem]', has_text=name).click()
        go = lambda p, a='': ev(f"go('{p}', '{a}')")

        # первая компания
        await f.wait_for_selector('[data-act=newCompany]'); await fit('начало'); await f.click('[data-act=newCompany]'); await fit('новая компания'); await f.click('#n-ok'); await said('Впишите название'); await f.fill('#n-n', 'ОсОО «Ромашка» <b>1</b>'); await f.click('#n-ok'); await said('Компания заведена')
        T.check(await ev('Store.name') == 'ОсОО «Ромашка» b1/b' and await ev('Store.D.art.size') > 20 and await ev('Store.owner'), tag + 'компания заведена, справочники есть', await ev('Store.name')); await fit('пустая')

        # выписки: два файла сразу, статья — сразу похожим
        await go('load'); await fit('выписки'); await f.set_input_files('#file', files(('a.xlsx', bakai(A1, 100, MAIN)), ('b.xlsx', bakai(A2, 0, CARD)))); await f.wait_for_selector('.save-bar'); await fit('разбор')
        T.check(await f.locator('.st .ok').count() == 2 and await f.locator('.grp').count() == 4 and 'Переводы между своими кошельками: 1' in await f.inner_text('#main'), tag + 'обе выписки сходятся, 4 группы, перевод один', await f.inner_text('#main'))
        cafe = f.locator('.grp', has_text='Кафе Пример'); T.check('2 раза' in await cafe.inner_text(), tag + 'похожие строки вместе'); await cafe.locator('[data-k=art]').click(); await fit('выбор статьи'); await pick('Прочие расходы'); await f.locator('.grp', has_text='Кафе Пример').locator('[data-k=p]').click(); await pick('Кафе «Пример»', True); await said('Добавлено')
        inv = f.locator('.grp', has_text='Иванов'); await inv.locator('[data-k=art]').click(); await pick('Вложения инвестора'); await f.locator('.grp', has_text='Иванов').locator('[data-k=p]').click(); await pick('Иванов Иван', True); await said('Добавлено')
        await f.locator('.grp', has_text='Клиент Один').locator('[data-k=art]').click(); await pick('Оплата от клиентов'); T.check(await ev('Store.D.ops.length') == 0, tag + 'до кнопки ничего не записано'); await fit('разнесено')
        await f.click('[data-act=loadSave]'); await said('Записано: 6 операций. Без статьи осталось 1'); sums = await ev("[...CoCore.balances(Store.D)].map(([w, a]) => [Store.D.wallet.get(w).n, a])"); T.check(sorted(a for _, a in sums) == [0, 1954950, 3934950], tag + 'остатки после загрузки', sums)
        T.check(await ev("Store.D.ops.filter(x => x.p && Store.D.party.get(x.p).n.startsWith('Кафе')).length") == 2, tag + 'статья и получатель поставлены обеим строкам')
        await go('load'); await f.set_input_files('#file', files(('a.xlsx', bakai(A1, 100, MAIN)))); await f.wait_for_selector('.save-bar'); T.check(await f.locator('[data-act=loadSave]').is_disabled() and 'Новых строк нет' in await f.inner_text('.save-bar'), tag + 'повторная загрузка пропущена'); await f.click('[data-act=loadStop]')
        await f.set_input_files('#file', files(('c.xlsx', bakai(A1, 77, [('10.06.2026', '10:00:00', '70', 0, 100, 'Кафе Пример', 'Оплата по QR')])))); await f.wait_for_selector('.st .no'); T.check('Не сходится' in await f.inner_text('.st') and 'Прочие расходы' in await f.inner_text('#main'), tag + 'несходство видно, статья подставлена сама'); await fit('не сходится'); await f.click('[data-act=loadFix]'); T.check(await f.locator('.st .no').count() == 0, tag + 'остаток можно исправить'); await f.click('[data-act=loadStop]')
        await f.set_input_files('#file', [{'name': 'x.zip', 'mimeType': 'application/zip', 'buffer': b'PK'}]); await said('архив'); await f.set_input_files('#file', files(('d.xlsx', T.make_xlsx({'Л': [['а', 'б'], [1, 2]]})))); await said('не похоже на выписку')

        # обзор и операции
        await go('home'); await fit('обзор'); T.check('Без статьи: 1' in await f.inner_text('#main') and '58\u00a0899' in (await f.inner_text('.hero')).replace(' ', '\u00a0').replace('\u202f', '\u00a0'), tag + 'обзор: сумма и напоминание о статьях', await f.inner_text('.hero')); await f.click('[data-act=opsBy][data-art="-"]'); await quiet()
        if wide: await f.locator('.grid tbody tr', has_text='SERVICE').first.wait_for()
        else: T.check(await f.locator('.tx').count() == 1, tag + 'отбор «без статьи»')
        await ev('Acts.opsClear({})'); await fit('операции'); oid = await ev("Store.D.ops.find(x => x.a === 45050).id"); await ev(f"Acts.openOp({{ id: '{oid}' }})"); await fit('операция'); T.check('Торговая точка SERVICE' in await f.inner_text('.sheet'), tag + 'видно описание банка')
        await f.click('#v-edit'); await fit('правка'); await f.click('[data-pick=art]'); await pick('Серверы и сервисы'); await f.fill('#f-n', '<i>хостинг</i>'); await f.click('#f-ok'); await said('Сохранено'); T.check(await ev(f"nameOf('art', Store.D.op.get('{oid}').art)") == 'Серверы и сервисы' and await ev(f"Store.D.op.get('{oid}').src.length") == 1, tag + 'правка сохранена, связь с выпиской цела')
        await go('home'); await add('Расход'); await fit('новая операция'); await f.click('#f-ok'); await said('Впишите сумму'); await f.fill('#f-sum', '1 000 + 500,50'); await f.click('[data-pick=art]'); await pick('Аренда'); await f.click('[data-pick=p]'); await pick('Хозяин офиса', True); await f.wait_for_function("document.querySelectorAll('.sheet-bg').length === 1"); T.check(await f.input_value('#f-sum') == '1 000 + 500,50', tag + 'введённая сумма не пропала'); await f.click('#f-ok'); await said('Записано')
        new = await ev("Store.D.ops.find(x => x.a === 150050)?.id"); T.check(new, tag + 'сумма сложилась'); await ev(f"Acts.openOp({{ id: '{new}' }})"); await f.click('#v-del'); await ok(); await said('Операция удалена'); T.check(await ev(f"!Store.D.op.has('{new}')"), tag + 'удалена'); await f.click('#toast button'); await said('Отменено'); T.check(await ev(f"Store.D.op.has('{new}')"), tag + 'удаление отменено')
        await add('Перевод'); await f.fill('#f-sum', '100'); await f.click('[data-pick=w2]'); await pick('Касса'); await f.click('#f-ok'); await said('Записано'); T.check(await ev("Store.D.ops.some(x => x.t === 'move' && x.a === 10000)"), tag + 'перевод')
        # записанное руками и пришедшее в выписке; непонятный файл рядом не пропадает молча
        day = '.'.join(reversed((await ev("Store.D.op.get('%s').d" % new)).split('-'))); await go('load'); await f.set_input_files('#file', files(('e.xlsx', bakai(A2, 0, [(day, '12:00:00', '77', 0, 1500.5, 'Хозяин', 'Аренда офиса')])), ('чужой.xlsx', T.make_xlsx({'Л': [['а', 'б'], [1, 2]]})))); await f.wait_for_selector('[data-act=loadSay]'); await fit('проверьте')
        T.check('чужой.xlsx' in await f.inner_text('#main') and await f.locator('[data-act=loadSay][data-v=same]').get_attribute('aria-pressed') == 'true' and await ev("Load.items[0].id") == new, tag + 'похожее на ручную запись — та же операция, непрочитанный файл назван'); await f.click('[data-act=loadSay][data-v=other]'); T.check(await ev("Load.items[0].st") == 'new' and await f.locator('[data-act=loadSay][data-v=other]').get_attribute('aria-pressed') == 'true', tag + 'можно сказать, что это разные'); await f.click('[data-act=loadSay][data-v=same]'); await f.click('[data-act=loadSave]'); await said('Записано: 1')
        T.check(await ev(f"Store.D.op.get('{new}').src?.length === 1 && Store.D.op.get('{new}').p") and await ev("Store.D.ops.filter(x => x.a === 150050).length") == 1, tag + 'строка выписки присоединилась, контрагент цел'); await go('home')
        await add('Расход'); await f.fill('#f-sum', '5'); T.check(await f.evaluate('kuBack()') and await f.locator('.ku-dialog').count(), tag + '«Назад» с введённым спрашивает'); await ok(); await f.wait_for_function("!document.querySelector('.sheet-bg')"); await go('ops')
        if not wide: await f.fill('#ops-q', 'хозяин'); await f.wait_for_function("document.querySelectorAll('.tx').length === 1"); await f.fill('#ops-q', ''); await f.click('[data-act=opsFilter]'); await fit('отбор'); await f.click('.sheet .seg [data-v=in]'); await f.click('#o-ok'); T.check(await f.locator('.tx').count() == 2, tag + 'отбор прихода'); await ev('Acts.opsClear({})')

        # курс, отчёты
        await go('rates'); await add('Курс'); await fit('новый курс'); await f.fill('#k-v', '87,45'); await f.fill('#k-d', '2026-01-01'); await f.click('#k-ok'); await said('Курс записан'); await fit('курсы'); await go('home'); T.check('$' in await f.inner_text('.hero'), tag + 'рядом доллары')
        await go('reports'); await fit('отчёты'); await ev("Per.scope = 'year'; Per.m = '2026-12'")
        for r in ('profit', 'flow', 'arts', 'parties', 'projects', 'wallets', 'invest'): await go('rep', r); await fit('отчёт ' + r)
        T.check('50\u00a0000' in (await f.inner_text('#rep .big')).replace('\u202f', '\u00a0').replace(' ', '\u00a0') and 'Иванов Иван' in await f.inner_text('#rep'), tag + 'вложения: кто и сколько', await f.inner_text('#rep .big')); P = await ev("CoCore.profit(Store.D, now()).V.net['2026-05']"); T.check(P == 1200000 - 275050 - 45050, tag + 'вложения не в прибыли', P)
        await ev("Per.m = '2024-12'"); await go('rep', 'flow'); T.check(await f.locator('#rep .big').count() == 1, tag + 'год без записей: отчёт не падает'); await ev("Per.m = '2026-12'")
        await go('rep', 'profit'); await f.locator('.cross-top [data-act=crossLv]').last.click(); cell = f.locator('.cross tr', has_text='Прочие расходы').locator('[data-act=crossOpen]').last; await cell.evaluate("b => b.scrollIntoView({ block: 'center' })"); await cell.click(); await quiet(); T.check(await ev('page') == 'ops' and await ev("CoCore.filter(Store.D, Ops.f).length") == 2, tag + 'из отчёта — к операциям'); await ev('Acts.opsClear({})')

        # срезы: вкладки, период, группы с суммами
        await go('ops'); n = lambda flt: ev("CoCore.filter(Store.D, { %s }).length" % flt); text = lambda q: f.locator(q).inner_text(); word = lambda k: f"{k} операц"
        async def cut(name): await f.click('#ops-by'); await pick(name); await quiet()
        await f.click('[data-act=opsTab][data-v=out]'); await quiet(); T.check(word(await n("t: 'out'")) in await text('#main') and await ev("document.activeElement.dataset.v") == 'out', tag + 'вкладка «Расходы»'); await f.click('#ops-per'); await fit('выбор периода'); await pick('Май 2026'); await quiet()
        T.check(await ev('Ops.f.m') == '2026-05' and word(await n("t: 'out', m: '2026-05'")) in await text('#main') and 'Май 2026' in await text('#ops-per'), tag + 'период выбран'); await f.click('#ops-per'); await f.locator('.sheet-bg.pick').last.locator('.opt', has_text='Всё время').click(); await f.click('[data-act=opsTab][data-v=""]'); await quiet()
        for name in ('По месяцам', 'По контрагентам', 'По проектам', 'По кошелькам', 'По статьям'): await cut(name); await fit('срез ' + name)
        T.check(await ev("Grid.look('co-ops').by") == 'art', tag + 'срез запомнен')
        if wide:
            tree = f.locator('#ops-tree .t-name'); T.check(await f.locator('.g-band').count() > 2 and await tree.count() > 2, tag + 'слева узлы, в таблице группы', await text('#ops-tree'))
            arr = f.locator('#ops-tree .t-arr[aria-expanded=false]'); q = await tree.count()
            while await arr.count(): await arr.first.click()
            T.check(await tree.count() > q, tag + 'узлы раскрылись')
            await tree.filter(has_text='Прочие расходы').first.click(); await quiet(); T.check(await ev("CoCore.filter(Store.D, Ops.f).length") == 2 and await f.locator('.grid tbody tr.g-band').count() == 2 and await tree.count() > 2, tag + 'выбран узел: внутри по дням, остальные узлы на месте'); await fit('выбран узел')
            await tree.first.click(); await f.click('#ops-side'); await quiet(); T.check(await f.locator('#ops-tree').count() == 0, tag + 'список слева убран'); await fit('без списка'); await f.click('#ops-side')
        else:
            gid = await ev("'g:' + Store.D.art.get(Store.D.ops.find(x => x.p && nameOf('art', x.art) === 'Прочие расходы').art).g"); g = f.locator(f'[id="cut-{gid}"]'); await g.click(); T.check(await g.get_attribute('aria-expanded') == 'true' and await f.locator('.cuts-l > .kind > .sub').count() == 1, tag + 'группа раскрылась'); await f.locator('.cuts-l .sub .meter', has_text='Прочие расходы').click(); T.check(await f.locator('.cuts-l .tx', has_text='Кафе').count() == 2, tag + 'внутри статьи — операции'); await fit('срез раскрыт')
            await f.locator('.cuts-l .tx').first.click(); await f.click('.sheet header button'); T.check(await f.locator('.cuts-l .tx').count() >= 2, tag + 'после записи группа осталась открытой')
            cdp = await c.new_cdp_session(pg); box = await (await f.frame_element()).bounding_box()
            async def drag(dx, x0):
                y = box['y'] + h * .8
                for i in range(9): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove' if i else 'touchStart', 'touchPoints': [{'x': x0 + dx * i / 8, 'y': y}]}); await pg.wait_for_timeout(16)
                await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await quiet()
            await drag(-150, w * .7); a = await ev("Ops.f.t || ''"); await drag(150, w * .3); T.check([a, await ev("Ops.f.t || ''")] == ['out', ''], tag + 'свайп листает вкладки', a); await drag(150, w * .3); T.check(await ev("Ops.f.t || ''") == '' and not await ev('sheets.length'), tag + 'у крайней вкладки упёрся')
        await cut('По дням'); await go('reports'); await ev("Per.scope = 'year'; Per.m = '2026-12'"); await go('rep', 'arts'); await quiet(); k0 = f.locator('#rep [data-act=repOpen]').first; await k0.click(); T.check(await k0.get_attribute('aria-expanded') == 'true' and await f.locator('#rep .sub:not([hidden]) .meter').count() > 0, tag + 'отчёт: вид раскрылся в статьи'); await fit('отчёт раскрыт')
        await ev("Store.D.ops.unshift({ ...Store.D.ops.find(x => nameOf('art', x.art) === 'Прочие расходы'), id: 'проба', d: '2026-04-10', a: 100000 }), Per.scope = 'month', Per.m = '2026-05', refresh()"); t = (await text('#rep')).replace('\u202f', ' ').replace('\u00a0', ' '); T.check('Месяцем раньше — 1 000' in t and '+1 751 к прошлому' in t, tag + 'отчёт: разница с прошлым месяцем', t[:300]); await ev("Store.D.ops.shift(), Per.scope = 'year', Per.m = '2026-12', refresh()")
        await f.locator('#rep .meter', has_text='Прочие расходы').last.click(); await quiet(); T.check(await ev('page') == 'ops' and await ev("CoCore.filter(Store.D, Ops.f).length") == 2, tag + 'статья ведёт к своим операциям'); await ev('Acts.opsClear({})')

        # постоянный платёж
        await go('calendar'); await fit('платежи пусто'); await f.click('#main [data-act=editRepeat]'); await ev("PayCal.tab = 'once'"); await fit('новый платёж'); await f.fill('#p-n', 'Аренда офиса'); await f.fill('#p-a', '9000'); await f.click('[data-pick=p]'); await pick('Хозяин офиса'); await f.select_option('#p-day', '31'); await f.click('#p-ok'); await said('Добавлено'); await fit('платежи')
        T.check(await ev("CoCore.dues(Store.D, now()).every(x => x.ym > now().slice(0, 7))"), tag + 'за этот месяц уже оплачено записью выше'); t = ' '.join((await f.inner_text('.pay-all')).split()); T.check('Аренда офиса' in t and '9 000' in t and await ev("dateRu(CoCore.dues(Store.D, now())[0]?.d || PlanCore.dueDay({ day: 31 }, FinCore.addMonths(now().slice(0, 7), 1)))") in t, tag + 'новый платёж сразу в таблице, срок — следующий месяц', t[:300]); await f.locator('[data-act=calStep]').last.click(); await f.locator('[data-act=dueOpen]').first.click(); await fit('платёж к оплате'); await f.click('#d-pay'); T.check(await f.input_value('#f-sum') == '9 000', tag + 'оплата заполнена', await f.input_value('#f-sum')); await f.click('#f-ok'); await said('Записано')

        # справочники
        await go('refs', 'party'); await fit('справочники'); await go('refs', 'art'); await fit('статьи'); await ev("Acts.editRef({ k: 'art', id: [...Store.D.art.values()].find(a => a.n === 'Аренда').id })"); await fit('статья'); await f.click('#r-del'); await ok(); await said('удалить нельзя'); await f.click('.sheet header button')
        await go('refs', 'project'); await add('Проект'); await f.fill('#r-n', 'Сайт'); T.check(await f.evaluate('kuBack()') and await f.locator('.ku-dialog').count() == 1, tag + 'справочник: введённое не пропадает молча'); await f.locator('.ku-dialog button.ghost').click(); await f.fill('#r-a', '100 000'); await fit('проект'); await f.click('#r-ok'); await said('Добавлено'); await go('refs', 'wallet'); await add('Кошелёк'); await fit('кошелёк'); await f.fill('#r-n', 'Касса'); await f.click('#r-ok'); await said('уже есть'); await f.click('.sheet header button'); await ok()

        # люди: второй человек только смотрит; правки приходят ему сами
        c2 = await T.context(b, (w, h)); p2 = await T.home(c2); who = await T.register(p2, 'Учредитель'); await go('people'); await f.wait_for_selector('#people [data-act=person]'); await fit('люди'); await add('Человек'); await fit('добавить человека'); await f.fill('#h-l', 'нет-такого'); await f.click('#h-ok'); await said('нет'); await f.fill('#h-l', who); await f.fill('#h-t', 'Учредитель'); await f.click('#h-ok'); await said('Добавлен')
        g = await T.launch(p2, 'company'); await g.wait_for_selector('.hero'); g2 = lambda s: g.evaluate('s => __ev(s)', s); T.check(await g.locator('#fab').is_hidden() and not await g2('Store.edit') and await g2('Store.D.ops.length') == await ev('Store.D.ops.length'), tag + 'зритель всё видит, добавлять не может'); await g2(f"Acts.openOp({{ id: '{oid}' }})"); T.check(await g.locator('#v-edit').count() == 0, tag + 'и менять тоже'); await g2("go('load')"); T.check('могут владелец и бухгалтер' in await g.inner_text('#main'), tag + 'выписки зрителю закрыты'); T.check(await g2("Store.save([{ k: 'party', i: 'x', d: { n: 'x' } }]).then(() => 'да', e => e.code)") == 'NO_ROLE', tag + 'и сервер не пускает')
        await g2("go('home')"); await f.evaluate("__ev(\"put([{ k: 'party', i: 'nov', d: { n: 'Новый' } }], '')\")"); await g2('Store.pull()'); T.check(await g2("Store.D.party.has('nov')"), tag + 'чужая правка пришла')
        await ev(f"Acts.person({{ id: '{who}' }})"); await f.click('.sheet [value=book]'); await f.click('#h-ok'); await said('Сохранено'); await g2('Store.pull()'); T.check(await g2('Store.edit') and await g.locator('#fab').is_visible(), tag + 'роль сменилась на ходу')
        # оба открыли одну запись: вторая правка не затирает первую
        await ev(f"Acts.openOp({{ id: '{oid}' }})"); await f.click('#v-edit'); await g2(f"put([{{ k: 'op', i: '{oid}', d: {{ ...clean(Store.D.op.get('{oid}')), n: 'правка второго' }} }}], '')"); await f.fill('#f-n', 'правка первого'); await f.click('#f-ok'); await said('изменил кто-то другой'); T.check(await f.locator('#f-n').input_value() == 'правка первого' and await ev(f"Store.D.op.get('{oid}').n") == 'правка второго', tag + 'чужая правка цела, своё введённое не пропало'); await f.click('.sheet header button'); await ok()
        await ev(f"Acts.person({{ id: '{who}' }})"); await f.click('#h-del'); await ok(); await said('Доступ закрыт'); await g2('Store.pull()'); await g.wait_for_selector('[data-act=newCompany]'); T.check(await g2('Store.D.ops.length') == 0 and not await g2("new Promise(r => { const q = indexedDB.open('kuapp_company'); q.onsuccess = () => { const o = q.result.transaction('c').objectStore('c').getAllKeys(); o.onsuccess = () => { q.result.close(); r(o.result.filter(k => k !== 'list').length); }; }; })"), tag + 'доступ забрали — на устройстве ничего не осталось'); await c2.close()

        # история и отмена пачки
        await go('log'); await f.wait_for_selector('#log [data-act=batch]'); await fit('история'); await ev(f"Acts.rowLog({{ k: 'op', id: '{oid}' }})"); await f.wait_for_selector('.hist .grp'); await fit('история записи'); T.check('правка второго' in await f.inner_text('.hist'), tag + 'видно, кто что менял'); await f.click('.sheet header button')
        rev = await ev("Store.rows.get('party nov').r"); await ev(f"Acts.batch({{ id: '{rev}' }})"); await f.click('#b-undo'); await ok(); await said('Отменено'); T.check(await ev("!Store.D.party.has('nov')"), tag + 'изменение отменено'); first = await ev(f"Store.D.op.get('{oid}').r"); r0 = await ev("KuCloud.rpc('company_log', { p_company: Store.id }).then(l => l.find(b => b.note === 'Выписка' && b.n > 1).rev)"); await ev(f"Acts.batch({{ id: '{r0}' }})"); await fit('пачка'); await f.click('#b-undo'); await said('уже менялась позже'); await f.click('.sheet header button')

        # таблица туда и обратно
        n = await ev('Store.D.ops.length'); text = await ev('CoCore.toCsv(Store.D)'); await ev("KuCloud.rpc('company_create', { p_name: 'Копия', p_items: null }).then(id => Store.lists(id))"); await go('load'); await f.set_input_files('#file', [{'name': 'x.csv', 'mimeType': 'text/csv', 'buffer': text.encode()}]); await f.wait_for_selector('[data-act=tableSave]'); await fit('таблица'); await f.click('[data-act=tableSave]'); await said(f'Записано: {n}'); T.check(await ev('Store.D.ops.length') == n and len(list(csv.reader(io.StringIO(text), delimiter=';'))) == n + 1, tag + 'таблица загрузилась в другую компанию')
        # кошелёк из таблицы номера счёта не знает: выписка находит его по названию, второго такого же не заводит
        purses = await ev('Store.D.wallet.size'); await go('load'); await f.set_input_files('#file', files(('a.xlsx', bakai(A1, 100, MAIN)))); await f.wait_for_selector('.save-bar'); T.check(await ev(f"Load.items.every(i => i.st === 'done') && Load.accs['{A1}'].w === [...Store.D.wallet.values()].find(w => w.n.endsWith('4444')).id"), tag + 'выписка после таблицы: тот же кошелёк, строки не задвоились')
        await f.click('[data-act=loadFix]'); await f.click('[data-act=loadSave]'); await f.wait_for_function("!document.querySelector('.save-bar')"); T.check(await ev('Store.D.wallet.size') == purses and await ev(f"[...Store.D.wallet.values()].filter(w => w.acc === '{A1}').length") == 1, tag + 'номер счёта записан в тот же кошелёк')
        await go('home'); await f.click('[data-act=companies]'); await fit('компании'); await f.locator('[data-c]', has_text='Ромашка').click(); await f.wait_for_function("__ev('Store.name').includes('Ромашка') && document.querySelector('.hero')"); await go('more'); await fit('ещё')

        # темы, код на вход
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate("t => KuTheme.set(t)", th)
            for p in ('home', 'ops', 'load', 'people'):
                await go(p); await quiet(); bad = await f.evaluate(CON2); T.check(not bad, f'{tag}{th}, {p}: текст читается', bad[:5])
            await go('rep', 'profit'); await quiet(); bad = await f.evaluate(CON2); T.check(not bad, f'{tag}{th}, прибыль: текст читается', bad[:5]); await shot(pg, f'company-тема-{th}-{w}'); await go('home'); await shot(pg, f'company-тема-обзор-{th}-{w}')
        await ev('Acts.lock()'); T.check(await f.locator('#ku-lock .kl-check', has_text='Учёт компаний').count() == 1, tag + 'код на вход закрывает и это приложение'); await f.click('.kl-z')

        # без сети: смотреть можно, менять нельзя; сеть вернулась — работает
        await go('home'); await c.route('**/rest/v1/**', lambda r: r.abort()); await ev('Store.pull()'); await f.wait_for_selector('.warn-bar'); T.check(await f.locator('#fab').is_hidden() and await ev('Store.D.ops.length') == n, tag + 'без сети записи на месте, добавлять нельзя'); await fit('без сети')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await T.launch(pg, 'company'); await f.wait_for_selector('.hero'); T.check(await ev('Store.D.ops.length') == n, tag + 'открылась копия без сети'); await c.unroute('**/rest/v1/**'); await ev('Store.pull()'); await f.wait_for_function("!document.querySelector('.warn-bar')"); T.check(await f.locator('#fab').is_visible(), tag + 'сеть вернулась')
        await go('reports'); await go('rep', 'arts'); T.check(await f.evaluate('kuBack()') and await ev('page') == 'reports' and await f.evaluate('kuBack()') and await ev('page') == 'home' and not await f.evaluate('kuBack()'), tag + '«Назад» по шагу')

        # удалить: только с названием
        await go('people'); await f.click('[data-act=deleteCo]'); await fit('удалить'); await f.fill('.sheet #n-n', 'не то'); await f.click('#n-ok'); await said('не совпадает'); await f.fill('.sheet #n-n', await ev('Store.name')); await f.click('#n-ok'); await said('Компания удалена'); T.check(await ev('Store.name') == 'Копия', tag + 'осталась вторая компания')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
