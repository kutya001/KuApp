"""Левая панель на компьютере в «Моём учёте», «Учёте компаний» и «Моём дневнике»: парящий островок, сворачивается в значки, выбор помнит устройство. На телефоне её нет. Данные выдуманы."""
import asyncio, os, re
import __main__ as T
from browser_cross import FIN, CO

LOOK = """q => { const e = document.querySelector(q), r = e.getBoundingClientRect(), s = getComputedStyle(e), b = [...e.querySelectorAll('button')].filter(x => x.offsetParent).map(x => { const q = x.getBoundingClientRect(); return [x.innerText.trim() || x.getAttribute('aria-label') || x.title || '', Math.round(q.width), Math.round(q.height), x.scrollWidth <= x.clientWidth + 1]; });
  return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), b: Math.round(innerHeight - r.bottom), round: parseFloat(s.borderRadius), shadow: s.boxShadow !== 'none', b_: b }; }"""


async def t_side(b):
    T.open_new()
    for w, h in T.SIZES4:
        desk = w >= 1000; c = await T.context(b, (w, h)); await c.clock.set_fixed_time('2026-12-12T06:00:00Z'); pg = await T.home(c); await T.register(pg, 'Владелец')
        for app, panel, btn, main in (('finance', 'nav', '#side-btn', '#main'), ('company', 'nav', '#side-btn', '#main'), ('diary', '#rail', '#thin', '#cols')):
            f = await T.launch(pg, app); tag = f'Панель, {app} {w}×{h}: '; ev = (lambda s, f=f: f.evaluate('s => __ev(s)', s)) if app == 'company' else f.evaluate; shot = lambda n: pg.screenshot(path=os.environ['SHOTS'] + f'/side-{app}-{w}-{n}.png') if os.environ.get('SHOTS') else pg.wait_for_timeout(0)
            if app == 'finance': await ev(FIN); await ev("go('home')")
            if app == 'company': await f.wait_for_selector('[data-act=newCompany]'); await ev(CO); await f.wait_for_selector('.hero')
            if app == 'diary': await f.wait_for_function("Store.state === 'ok'", timeout=8000)
            quiet = lambda: f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=8000)
            if not desk: T.check(not await f.is_visible(btn), tag + 'кнопки сворачивания нет'); await pg.evaluate('closeApp()'); continue
            x = lambda: f.evaluate('q => document.querySelector(q).getBoundingClientRect().left', main)
            for want in ('mini', 'full'):
                if await f.evaluate("q => document.querySelector(q).offsetWidth < 100", panel) != (want == 'mini'): await f.click(btn)
                await quiet(); r = await f.evaluate(LOOK, panel); T.check(r['l'] == 12 and r['t'] == 12 and r['b'] >= 10 and r['round'] >= 20 and r['shadow'], tag + want + ' — островок с отступом и скруглением', r)
                T.check((r['w'] < 80 if want == 'mini' else r['w'] > 200) and abs(await x() - (r['l'] + r['w'] + 12)) <= 14, tag + want + ' — ширина, экран рядом', (r['w'], await x())); bad = [q for q in r['b_'] if not q[0] or q[1] < 40 or q[2] < 40 or not q[3]]; T.check(not bad and len(r['b_']) > 8, tag + want + ' — у кнопок есть названия, ничего не обрезано', bad); await shot(want)
            await f.click(btn); await quiet(); T.check(await f.evaluate("localStorage.getItem('kuapp_device_side')") == 'mini', tag + 'выбор запомнен'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
            f = await T.launch(pg, app); await f.wait_for_function("q => document.querySelector(q).offsetWidth < 80", arg=panel, timeout=5000); T.check(True, tag + 'открылась свёрнутой'); await f.click(btn)
            if app != 'diary':
                ev = (lambda s, f=f: f.evaluate('s => __ev(s)', s)) if app == 'company' else f.evaluate; await ev("go('home')"); await f.wait_for_selector('main .card'); await quiet(); n = await f.evaluate("(() => { document.querySelector('nav [data-page=ops]').click(); return document.getAnimations().length; })()"); T.check(n > 0, tag + 'раздел выезжает плавно', n); await quiet()
                T.check(await f.evaluate("getComputedStyle(document.querySelector('#main')).transform") == 'none', tag + 'после движения экран на месте')
            await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
        if desk:      # ответ сервера приходит раньше, чем загрузились все файлы приложения
            seen = []
            async def slow(r):
                await asyncio.sleep(.5); seen.append(await r.request.frame.evaluate("dispatchEvent(new Event('ku-cloud'))")); await r.continue_()
            await c.route(re.compile(r'finance/js/table\.js'), slow); was = len(pg.errs); f = await T.launch(pg, 'finance'); await f.wait_for_selector('main .card'); await pg.wait_for_timeout(300); T.check(seen == [True] and len(pg.errs) == was, f'Панель {w}×{h}: медленная загрузка «Моего учёта» — без ошибок', [seen, pg.errs[was:]]); await pg.evaluate('closeApp()')
        T.check(not pg.errs, f'Панель {w}×{h}: без ошибок', pg.errs[:3]); await c.close()
