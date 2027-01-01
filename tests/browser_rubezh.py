"""«Рубеж» внутри платформы: меню без сети, бой с клавиатуры и пальцами, «←» не накрыта, настройки под префиксом игры."""
import os
import __main__ as T


async def t_rubezh(b):
    T.open_new()
    for size in ((1280, 800), (844, 390), (390, 844), (360, 640)):
        c = await T.context(b, size); pg = await T.home(c); tag = f'Рубеж {size[0]}×{size[1]}: '
        f = await T.launch(pg, 'rubezh'); await pg.locator('#app-splash').wait_for(state='hidden', timeout=30000); await f.wait_for_function('!!window.__rubezh', timeout=30000)
        T.check(await f.locator('#btn-play').is_visible() and not await f.locator('#btn-online').count(), tag + 'меню без игры по сети')
        brand = await f.evaluate("document.querySelector('.brand').getBoundingClientRect().top")
        T.check(brand >= 60, tag + 'название ниже кнопки «←»', brand)
        await f.click('#btn-play'); await f.click('#btn-start'); await f.wait_for_function("__rubezh.state === 'play' && __rubezh.session.me()", timeout=30000)
        await pg.wait_for_timeout(1500)
        over = await f.evaluate("""() => [...document.querySelectorAll('.radar, .tbtn, .tutorial, .vitals, .ammo')].filter(e => e.checkVisibility()).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < 60 && r.top < 60; }).map(e => e.className)""")
        T.check(not over, tag + 'в бою под «←» ничего нет', over)
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/rubezh-{size[0]}-game.png')
        if size == (1280, 800):
            p = lambda: f.evaluate('(() => { const a = __rubezh.session.me(); return [a.pos.x, a.pos.z] })()')
            a = await p(); await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(1200); await pg.keyboard.up('KeyW')
            T.check(await p() != a, tag + 'W — идём')
        await f.evaluate('kuBack()'); T.check(await f.evaluate('__rubezh.state') == 'pause', tag + '«Назад» — пауза')
        T.check(await f.locator('#pause-tools [data-ku-theme]').is_visible(), tag + 'на паузе есть «Тема»')
        await f.click('#btn-settings'); await f.fill('#name', 'Кутман')
        T.check('Кутман' in (await f.evaluate("localStorage.getItem('rubezh_settings')") or ''), tag + 'настройки сохраняются под префиксом игры')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
