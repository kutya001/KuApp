"""«Рубеж» внутри платформы: меню без сети, бой с клавиатуры и пальцами, «←» не накрыта, настройки под префиксом игры."""
import os
import __main__ as T


async def t_rubezh(b):
    T.open_new()
    for size in T.SIZES4:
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
        if size == (1280, 800):
            # Каждая карта на каждом качестве: собирается, шейдеры без ошибок, картинка не пустая, вызовов отрисовки немного
            for q, maps in (('low', ('port', 'base', 'city')), ('medium', ('terminal',)), ('high', ('village',))):
                for m in maps:
                    r = await f.evaluate('''async ([q, m]) => { __rubezh.settings.quality = q; __rubezh.startLocal({ map: m, mode: m === 'port' ? 'dom' : 'tdm', difficulty: 1, bots: 7 });
                        const R = __rubezh.renderer, M = __rubezh.session.match, me = __rubezh.session.me(), at = { x: me.pos.x + 2, y: 0.1, z: me.pos.z }; R.autoScale = false; const real = R.render; R.render = () => {};
                        R.effects.impact(at, { x: 0, y: 1, z: 0 }, 'metal'); R.effects.explosion(at, 'frag'); R.effects.explosion(at, 'smoke'); R.effects.casing(at, { x: 1, y: 0, z: 0 });
                        const v = { me, actors: M.actors, bullets: [], grenades: [], points: M.points || [], sites: [], bomb: null, myTeam: 0, teamMode: true }; real.call(R, v, 0.02, 1); real.call(R, v, 0.02, 1);
                        const g = R.three.getContext(), px = new Uint8Array(4), seen = new Set(); for (let i = 1; i < 9; i++) for (let j = 1; j < 9; j++) { g.readPixels(g.drawingBufferWidth * i / 9 | 0, g.drawingBufferHeight * j / 9 | 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); seen.add([px[0] >> 3, px[1] >> 3, px[2] >> 3].join()); }
                        const out = { q: R.quality, calls: R.three.info.render.calls, tri: R.three.info.render.triangles, colors: seen.size, lost: g.isContextLost(), err: g.getError(), bad: R.three.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable).length }; R.render = real; return out }''', [q, m])
                    T.check(r['q'] == q and not r['lost'] and not r['err'] and not r['bad'] and r['colors'] > 12 and r['calls'] < 130 and r['tri'] < 420000, tag + f'карта {m}, качество {q}: рисуется', r)
            # Качество падает, когда кадры долгие, и возвращается, когда запас есть
            r = await f.evaluate('''() => { const R = __rubezh.renderer, a = []; R.autoScale = true; R.scale = 1; R.slow = R.fast = R.seen = R.seenTime = R.lockUp = 0; for (let i = 0; i < 200; i++) R.adapt(40); a.push(R.scale); for (let i = 0; i < 6000; i++) R.adapt(16); a.push(R.scale); return a }''')
            T.check(r[0] < 0.8 and r[1] > r[0], tag + 'чёткость подстраивается под устройство', r)
        await f.evaluate('kuBack()'); T.check(await f.evaluate('__rubezh.state') == 'pause', tag + '«Назад» — пауза')
        T.check(await f.locator('#pause-tools [data-ku-theme]').is_visible(), tag + 'на паузе есть «Тема»')
        await f.click('#btn-settings'); await f.fill('#name', 'Кутман')
        T.check('Кутман' in (await f.evaluate("localStorage.getItem('rubezh_settings')") or ''), tag + 'настройки сохраняются под префиксом игры')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
