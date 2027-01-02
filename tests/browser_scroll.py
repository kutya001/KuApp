"""Прокрутка страниц меню пальцем и колесом: «Главная», «Игры», «Приложения», «Онлайн», «Рейтинг», «Профиль», «Настройки». SCREEN=390 — один экран."""
import __main__ as T, os


async def swipe(pg, cdp, x, y, d=120):
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    for i in range(1, 9): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - d * i / 8}]}); await pg.wait_for_timeout(16)
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(120)


async def t_scroll(b):
    only = os.environ.get('SCREEN'); T.open_new()
    for w, h in ((390, 844), (360, 640), (844, 390), (1280, 800), (1000, 700)):
        if only and str(w) != only: continue
        c = await T.context(b, (w, h)); pg = await T.home(c); await T.register(pg, 'Листаю'); await pg.wait_for_timeout(600); cdp = await c.new_cdp_session(pg)
        for page in ('home', 'games', 'apps', 'online', 'stats', 'profile', 'settings'):
            await pg.evaluate('p => go(p)', page); await pg.wait_for_timeout(700); tag = f'Прокрутка {w}×{h}, {page}: '
            m = await pg.evaluate("""() => { const e = [...document.querySelectorAll('.page')].find(x => !x.hidden); e.scrollTop = 0; return { id: e.id, sh: e.scrollHeight, ch: e.clientHeight, b: Math.round(e.getBoundingClientRect().bottom), h: innerHeight, doc: document.documentElement.scrollHeight }; }""")
            T.check(m['b'] <= m['h'] + 1, tag + 'страница не выше экрана', m)
            top = "() => [...document.querySelectorAll('.page')].find(x => !x.hidden).scrollTop"
            for px in (.3, .5, .8):                                                       # жест начинается и на карточках, и между ними
                for py in (.35, .6, .75):
                    if m['sh'] - m['ch'] < 4: continue
                    await pg.evaluate("() => { [...document.querySelectorAll('.page')].find(x => !x.hidden).scrollTop = 0; }")
                    x, y = (w * px if w < 960 else 280 + (w - 280) * px), h * py
                    if w < 1000: await swipe(pg, cdp, x, y)
                    else: await pg.mouse.move(x, y); await pg.mouse.wheel(0, 160); await pg.wait_for_timeout(250)
                    s = await pg.evaluate(top); who = await pg.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return e.id || e.className || e.tagName; }", [x, y]); T.check(s > 2, tag + f'от точки {px};{py} ({who})', [s, m])
        await c.close()
