"""«Мой учёт» и «Учёт компаний»: любой график — на весь экран. SCREEN=390 — один экран, ONLY=finance|company — одно приложение."""
import __main__ as T, os
from browser_cross import screens
from browser_findash import FIN, CO, FUEL

FILL = """(() => { const s = document.querySelector('.max .sheet').getBoundingClientRect(), c = document.querySelector('.max :is(.ch, .chart) svg, .max .dn svg, .max .hb, .max .sc, .max .pcal')?.getBoundingClientRect();
  return { full: s.left <= 0 && s.top <= 0 && s.width >= innerWidth - 1 && s.height >= innerHeight - 1, w: c?.width || 0, h: c?.height || 0, W: innerWidth, H: innerHeight, bad: /NaN|undefined/.test(document.querySelector('.max').innerHTML) }; })()"""


async def t_finfull(b):
    for app, name in (('finance', 'Весь экран, мой учёт'), ('company', 'Весь экран, компания')):
        if os.environ.get('ONLY', app) != app: continue
        async for w, tag, pg, f, ev, quiet, fit, said, num in screens(b, app, name):
            co = app == 'company'; pg.set_default_timeout(6000); sel = lambda q: f.locator(q); up = lambda: f.locator('.max').count(); h0 = pg.viewport_size['height']
            shot = lambda n: pg.screenshot(path=os.environ['SHOTS'] + f'/full-{app}-{w}-{n}.png') if os.environ.get('SHOTS') else quiet()
            async def back(): r = await ev('kuBack()'); await quiet(); return r
            if co: await f.wait_for_selector('[data-act=newCompany]'); await ev(CO); await f.wait_for_selector('.hero')
            else: await ev(FIN); await ev(FUEL)
            # карточки дэшборда, платежей и топлива
            for tab in ('dash', 'pay', *(() if co else ('fuel',))):
                await ev(f"go('reports', '{tab}')"); await quiet(); ids = await ev("[...document.querySelectorAll('.bd-g .full-b')].map(e => e.dataset.v)")
                have = await ev("[...document.querySelectorAll('.bd-g .blk')].filter(e => e.querySelector('.ch svg, .dn svg, .hb')).map(e => e.dataset.id)"); T.check(have and not set(have) - set(ids), tag + tab + ': кнопка у каждого графика', set(have) - set(ids)); await fit(tab + ' с кнопками'); await shot(tab)
                for i in ids:
                    await sel(f'.bd-g [data-a=full][data-v={i}]').click(); await quiet(); r = await ev(FILL); svg = await sel('.max .ch svg').count()
                    T.check(r['full'] and not r['bad'] and r['w'] > 100 and (not svg or r['h'] >= min(150, r['H'] * .35) and r['w'] > r['W'] * .8), tag + f'{tab}: {i} на весь экран', r)
                    if i in ('coutk', 'tout', 'couti', 'cout', 'grid') or tab == 'fuel' and i == ids[0]: await fit(f'{tab}: {i} на весь экран'); await shot(f'{tab}-{i}')
                    T.check(await back() is True and not await up(), tag + f'{tab}: {i} — «Назад» закрывает')
            # срок, шаг и вид меняются прямо в окне, дэшборд идёт следом
            await ev("go('reports', 'dash')"); await quiet(); await sel('.bd-g [data-a=full][data-v=tout]').click(); await quiet()
            if h0 > 480:
                for u, n in (('q', 4), ('m', 12)): await sel(f'.max [data-a=unit][data-v={u}]').click(); await quiet(); T.check(await sel('.max .hitb').count() == n and await up() == 1, tag + 'шаг в окне: ' + u)
                await sel('.max [data-a=per][data-v=q]').click(); await quiet(); T.check(await sel('.max .hitb').count() == 3 and await ev('Board.state.per') == 'q' and await sel('.bd-g .blk[data-id=tout] .hitb').count() == 3, tag + 'срок в окне меняет и дэшборд')
                await sel('.max [data-a=per][data-v=c]').click(); await f.fill('#bx-from', '2026-11-01'); await sel('#bx-from').blur(); await quiet(); T.check(await ev('Board.state.from') == '2026-11-01' and await up(), tag + 'свои даты в окне'); await sel('.max [data-a=per][data-v=y]').click(); await quiet()
                if await sel('.max [data-a=allf]').is_visible(): await sel('.max [data-a=allf]').click(); await quiet(); await sel('.sheet-bg:not(.max) [data-a=dim][data-v=w]').click()
                else: await sel('.max [data-a=dim][data-v=w]').click()
                await quiet(); await ev("while (sheets.length > 1) sheets.at(-1).close()"); T.check(await up() == 1, tag + 'выбор фильтра открывается поверх и не закрывает график')
            await sel('.max [data-a=type][data-v=cols]').click(); await quiet(); T.check(await up() == 1 and await sel('.bd-g .blk[data-id=tout] [data-a=type][data-v=cols]').get_attribute('aria-pressed') == 'true', tag + 'вид диаграммы меняется и в окне, и на дэшборде')
            await pg.keyboard.press('Escape'); await quiet(); T.check(not await up() and await ev('page') == 'reports', tag + 'Esc закрывает'); await sel('.bd-g .blk[data-id=tout] [data-a=type][data-v=line]').click(); await quiet()
            await sel('.bd-g [data-a=full][data-v=tout]').click(); await quiet(); await sel('.max .read [data-a=ops]').click(); await quiet(); T.check(not await up() and await ev('page') == 'ops', tag + '«Операции» из окна'); await ev('kuBack()'); await quiet()
            # остальные графики обоих приложений
            for p in ("go('home')", *(("go('reports', 'profit')", "go('reports', 'flow')") if co else ("go('plans')",))):
                await ev(p); await quiet(); n = await ev("document.querySelectorAll('#main .chart svg').length"); k = await sel('#main .full-b').count(); T.check(k == n, tag + p + ': кнопка у каждого графика', (k, n)); await fit(p + ' с кнопками')
                for i in range(k): await sel('#main .full-b').nth(i).click(); await quiet(); r = await ev(FILL); T.check(r['full'] and not r['bad'] and r['w'] > r['W'] * .8 and r['h'] >= min(150, r['H'] * .35), tag + p + f': график {i + 1}', r); await fit(p + f', график {i + 1}'); await shot(('home' if 'home' in p else p[-8:-2].strip("'")) + str(i)); await ev('refresh()'); T.check(await up() == 1, tag + 'обновление окно не закрывает'); await sel('.max header button').click(); await quiet()
