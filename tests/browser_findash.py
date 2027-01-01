"""«Мой учёт»: графики под сводной таблицей и отчётом «По месяцам», топливо, план и оплата в календаре. Часы стоят на 12.12.2026, данные выдуманы."""
import os
import __main__ as T
from browser_cross import FIN, screens

FUEL = """Store.change(D => { D.ref.items.push({ id: 'wash', n: 'Мойка', k: 'auto' }, { id: 'taxi', n: 'Такси', k: '' }); D.tx = D.tx.filter(x => x.i !== 'fuel'); D.auto.cars.push({ id: 'car', n: 'Пример' }); let n = 0; const add = (d, a, i, t) => D.tx.push({ id: 'z' + ++n, t: 'e', d, a, w: 'k', w2: '', k: i === 'taxi' ? '' : 'auto', i, p: '', n: t, m: '' });
  for (let i = 0, m = '2025-01'; m <= '2026-12'; i++, m = FinCore.addMonths(m, 1)) { D.auto.log.push({ id: 'o' + i, d: m + '-01', c: 'car', km: 10000 + i * 1000, n: '' }); if (m < '2026-12') { add(m + '-05', 320000 + i * 4000, 'fuel', 'Бензин-40'); add(m + '-20', 320000 + i * 4000, 'fuel', 'Бензин-40'); add(m + '-21', 100000, 'wash', ''); add(m + '-22', 50000, 'taxi', ''); } } FinCore.sortTx(D.tx); })"""


async def t_findash(b):
    async for w, tag, pg, f, ev, quiet, fit, said, num in screens(b, 'finance', 'Графики'):
        shot = lambda n: pg.screenshot(path=os.environ['SHOTS'] + f'/dash-{w}-{n}.png') if os.environ.get('SHOTS') else quiet()
        low = lambda q: ev(f"document.querySelector('{q}').scrollIntoView({{ block: 'start' }})")
        sel = lambda q: f.locator(q); txt = lambda q: f.locator(q).first.inner_text()
        # сводная: числа под таблицей те же, что в ней, нажатия меняют общий отбор
        await ev(FIN); await ev(FUEL); await ev("go('rep', 'cross')"); await quiet(); await fit('сводная'); await low('.dash'); await shot('cross'); await low('.dash-l'); await shot('lists')
        r = await ev("(() => { const l = CrossT.cross.R.lines, v = k => l.find(x => x.key === k).v[''], B = PlanCore.board(CrossT.cross.z.items, CrossT.cross.z.months, FinCore.today()); return [v('in') === B.inc, v('out') === B.exp, document.querySelectorAll('.dash .chart svg').length, document.querySelectorAll('[data-dash=outk] .meter').length]; })()"); T.check(r == [True, True, 2, 4], tag + 'итоги графиков равны таблице', r)
        await sel('[data-dash=outk] .meter', ).filter(has_text='Машина').click(); await quiet(); r = await ev("[CrossT.cross.F.f.k, [...new Set(CrossT.cross.z.items.map(x => x.k))], [...document.querySelectorAll('[data-dash=outi] .meter .line>span:first-child')].map(e => e.innerText).sort()]"); T.check(r == [['out/auto'], ['auto'], ['Бензин', 'Мойка']], tag + 'нажали «Машина» — таблица и графики только по ней', r); await fit('отбор по виду')
        T.check('Машина' in await txt('.cross-f') and await sel('.dash-k').inner_text() != '' and 'Отложено' not in await txt('.dash-k'), tag + 'отбор виден над таблицей'); await sel('[data-dash=outk] .meter').first.click(); await quiet(); T.check(await ev("!CrossT.cross.F.f.k.length") and await sel('[data-dash=outk] .meter').count() == 4, tag + 'второе нажатие снимает отбор')
        b = sel('.dash-c .band[data-key="2026-03"]'); await b.scroll_into_view_if_needed(); await b.click()
        if await sel('.dash-c .read [data-v="2026-03"]').count(): await sel('.dash-c .read [data-v="2026-03"]').click()
        await quiet(); r = await ev("[CrossT.cross.F.per, CrossT.cross.z.months.join()]"); T.check(r == ['2026-03:2026-03', '2026-03'] and 'Сравнение: Февраль 2026' in (await txt('.dash-t')), tag + 'месяц с графика стал периодом, сравнение — с предыдущим', (r, await txt('.dash-t'))); await fit('один месяц')
        await ev("Acts.crossReset({ id: 'cross' }); crossSift('cross', { t: 'in' }); refresh()"); await quiet(); T.check(await sel('[data-dash^=out]').count() == 0 and await sel('[data-dash=ink]').count() == 1 and await sel('.dash-c .ln').count() == 1, tag + 'только доходы — расходов на графиках нет'); await ev("Acts.crossReset({ id: 'cross' })")
        # по месяцам: свой отбор и те же графики
        await ev("Rep.scope='year';Rep.m='2026-12';go('rep', 'months')"); await quiet(); await fit('месяцы'); await shot('months'); all_ = await txt('#rep table tfoot td:nth-child(3)')
        await sel('.cross-f [data-k=i]').click(); await f.locator('.sheet .check', has_text='Продукты').click(); await sel('#pm-ok').click(); await quiet(); got = await txt('#rep table tfoot td:nth-child(3)'); want = await ev("fmtShort(Store.data.tx.filter(x => x.i === 'shop' && x.d.startsWith('2026')).reduce((s, x) => s + x.a, 0))")
        T.check(got == want != all_, tag + 'отбор по статье меняет таблицу месяцев', (all_, got, want)); T.check(await sel('.dash-e svg').count() == 1, tag + 'и графики под ней'); await fit('месяцы с отбором'); await sel('.cross-f [data-act=crossReset]').click(); await quiet(); T.check(await txt('#rep table tfoot td:nth-child(3)') == all_, tag + '«Сбросить» возвращает всё')
        # топливо
        await ev("go('rep', 'fuel')"); await quiet(); await fit('топливо'); await shot('fuel'); await low('.fuel-t'); await shot('fuel2'); await low('.dash'); await shot('fuel3')
        r = await ev("[...document.querySelectorAll('.fuel-t tbody tr')].map(t => [...t.cells].map(c => c.innerText))"); v = [[num(x) for x in q[1:]] for q in r]; T.check([q[0] for q in r] == ['100 км', '1 км', '1 литр', '1 сом', '100 сом'] and abs(v[0][1] - 8) < .01 and abs(v[1][0] - v[1][1] * v[2][0]) < .01 and abs(v[2][2] - 12.5) < .01 and abs(v[3][1] * v[2][0] - 1) < .01, tag + 'сколько стоит километр, литр и сом — сходится', r)
        t = await txt('.fuel-t'); T.check('Мойка' in t and 'Такси' not in t, tag + 'остальные расходы на машину — без такси', t[-120:]); T.check(await sel('.fuel-c svg').count() == 6 and await sel('.fuel-c[data-f=rate] .dot').count() == 11, tag + 'динамика: шесть графиков по месяцам', (await sel('.fuel-c svg').count(), await sel('.fuel-c[data-f=rate] .dot').count()))
        for q in ("Rep.scope='month';Rep.m='2026-11'", "Rep.scope='all'"): await ev(q + ";go('rep','fuel')"); await quiet(); await fit('топливо, другой период'); T.check(await sel('.fuel-t').count() == 1 and await sel('.fuel-c svg').count() >= 5, tag + 'топливо: ' + q[11:16], await sel('.fuel-c svg').count())
        # календарь
        await ev("go('plans')"); await quiet(); await fit('календарь'); await low('.pay-dash'); await shot('plans')
        r = await ev("(() => { const now = FinCore.today(), E = PlanCore.agenda(Store.data.plans, { now, to: '2026-12-31', paid: planPaid() }), need = E.filter(e => e.ym === '2026-12' && PlanCore.side(e.r) === 'out'), s = l => planRound(l.reduce((n, e) => n + (e.paid ? e.paid.a : e.r.a), 0)); return [[...document.querySelectorAll('.pay-dash .kpi dd')].map(e => e.innerText.replace('≈ ', '')), [s(need), s(need.filter(e => e.paid)), s(need.filter(e => !e.paid))]]; })()"); T.check(r[0][:3] == r[1], tag + 'надо, заплачено, осталось', r)
        T.check(await sel('.pay-m svg').count() == 1 and await sel('.pay-d svg').count() == 1, tag + 'два графика'); b = sel('.pay-m .band[data-key="2026-11"]'); await b.scroll_into_view_if_needed(); await b.click()
        if await sel('.pay-m .read [data-m="2026-11"]').count(): await sel('.pay-m .read [data-m="2026-11"]').click()
        await quiet(); T.check('Ноябрь 2026' in await txt('.pay-dash h3') and 'Ноябрь 2026' in await txt('.stepper'), tag + 'месяц с графика открывается в календаре'); await fit('прошлый месяц'); await ev("PayCal.m = ''; go('home')")
