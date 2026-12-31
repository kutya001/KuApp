"""Группа skyhop для browser_test.py: «Выше облаков» — палец, клавиши, наклон и отказ в нём, порыв, пауза, «Продолжить», тропа дня, итог, темы. SCREEN=390 — один экран, SHOTS — папка для снимков."""
import __main__ as T, os
from browser_kit import fits

BOT = "(() => { window.hand = steer; steer = () => { const p = S.plats.filter(q => q.main && q.k > S.stand && !Sky.gone(q, S.t)).sort((a, b) => a.k - b.k)[0], q = S.vy < 0 && p && S.y < p.y ? S.plats.filter(e => e.y <= S.y && !Sky.gone(e, S.t)).sort((a, b) => b.y - a.y)[0] : p; return q ? Math.max(-1, Math.min(1, Sky.gap(Sky.px(q, S.t), S.x) / 7 - S.vx / 160)) : 0; }; })()"


async def t_skyhop(b):
    check, only, shots = T.check, os.environ.get('SCREEN'), os.environ.get('SHOTS'); T.open_new()
    for w, h in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        c = await T.context(b, (w, h)); pg = await T.home(c); f = await T.launch(pg, 'skyhop'); touch, tag = w < 1000, f'Выше облаков {w}×{h}: '; ev = lambda s: f.evaluate('s => { const r = __ev(s); return r === undefined || r && typeof r === "object" && !Array.isArray(r) ? null : r; }', s)
        async def shot(n):
            if shots: await pg.screenshot(path=f'{shots}/skyhop-{n}-{w}.png')
        await ev("window.__fin = []; KuArcade.finish = (...a) => { __fin.push(a); }"); check(await fits(f) == [], tag + 'меню помещается', await fits(f)); await shot('menu')
        await f.click('#btn-play'); await pg.wait_for_timeout(300); check(await ev("K.on && S.y > 0") and await f.locator('#tip.on').count() == 1, tag + 'улак прыгает сам, есть подсказка'); await ev("K.play('play', { seed: 7 })")
        # палец ведёт вбок, короткое нажатие — порыв
        cdp = await c.new_cdp_session(pg); my = h * .6
        async def finger(kind, x): await cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if x is None else [{'x': x, 'y': my}]})
        if touch:
            await finger('touchStart', w / 2); await finger('touchMove', w / 2 + 40); await pg.wait_for_timeout(180); v = await ev('S.vx'); await finger('touchMove', w / 2 + 10); await pg.wait_for_timeout(260); v2 = await ev('S.vx'); await finger('touchEnd', None); check(v > 25 and v2 < 0, tag + 'палец ведёт в обе стороны', [v, v2]); check(await ev('S.gust') == 1, tag + 'ведение не тратит порыв')
        await f.focus('#cv'); await pg.keyboard.down('ArrowLeft'); await pg.wait_for_timeout(250); a = await ev('S.vx'); await pg.keyboard.up('ArrowLeft'); await pg.wait_for_timeout(500); z = await ev('S.vx'); check(a < -30 and abs(z) < abs(a) / 2, tag + 'стрелка ведёт, отпустили — остановился', [a, z])
        await f.wait_for_function("__ev('S.vy < 0 && S.y > 8')", timeout=5000); await (pg.touchscreen.tap(w / 2, my) if touch else pg.keyboard.press('Space')); await pg.wait_for_timeout(120); check(await ev('S.gust') == 0 or await ev('S.vy') > 0, tag + 'порыв толкает вверх', await ev('[S.gust, S.vy]'))
        # бот поднимается; пауза; «Продолжить»
        await ev("K.play('play', { seed: 7 })"); await ev(BOT); await f.wait_for_function("__ev('Sky.metres(S) >= 40 || !!S.dead')", timeout=40000); check(await ev('!S.dead'), tag + 'простой ход доводит до 40 м', await ev('[Sky.metres(S), S.dead]')); await shot('play'); await pg.keyboard.press('KeyP'); await pg.wait_for_timeout(100); t0 = await ev('S.t'); await pg.wait_for_timeout(250); check(await ev('S.t') == t0 and await f.is_visible('#ov-pause'), tag + 'на паузе всё стоит'); m = await ev('Sky.metres(S)'); await ev('kuBack()'); await ev('K.menu()'); check(await f.is_visible('#btn-continue'), tag + 'есть «Продолжить»')
        await f.click('#btn-continue'); await pg.wait_for_timeout(80); n = await ev('Sky.metres(S)'); check(m <= n <= m + 8 and await ev('K.pts') == n, tag + 'подъём продолжается', [m, n]); await ev("K.menu(); (() => { const s = JSON.parse(localStorage.skyhop_save); s.s.plats = 'нет'; localStorage.skyhop_save = JSON.stringify(s); K.resume(); })()"); check(await ev('K.scr') == 'menu', tag + 'испорченное сохранение — просто меню')
        # зоны, темы, оба вида
        for i, at in enumerate((200, 480, 720, 1080, 1500)):
            await ev(f"K.play('play', {{ seed: {i + 3} }}); S.cam = {at} * 5 - 400; Sky.fill(S, K.rnd); for (let y = 0; y < 5; y++) {{ S.cam += 60; Sky.fill(S, K.rnd); }} S.plats = S.plats.filter(p => p.y > S.cam - 20); (() => {{ const p = S.plats.find(q => q.main && q.y > S.cam + 40); S.x = p.x; S.y = p.y + 4; S.stand = p.k - 1; S.top = S.y; S.safe = 9; }})()"); th, art = (('light', 'original'), ('dark', 'original'), ('warm', 'original'), ('neon', 'neon'), ('dark', 'neon'))[i]; await ev(f"KuTheme.set('{th}'); KuTheme.setArt('{art}')"); await pg.wait_for_timeout(350); await shot(f'zone{i + 1}')
            q = await ev("(() => { const d = K.cv.getContext('2d').getImageData(0, 0, K.cv.width, K.cv.height).data, s = new Set(); for (let i = 0; i < d.length; i += 404) s.add(d[i] + ',' + d[i + 1]); return s.size; })()"); check(q > 12, tag + f'зона {i + 2} рисуется ({th}, {art})', q)
        await ev("KuTheme.set('light'); KuTheme.setArt('original')")
        # тропа дня одна и та же, итог один раз
        await ev("__fin.length = 0; K.play('daily', {})"); s1 = await ev("S.seed + ':' + S.plats.slice(1, 6).map(p => p.x.toFixed(3)).join()"); await ev("S.top = 610; S.y = S.cam - 50; S.charm = false; S.vy = -9"); await f.wait_for_selector('#ov-over.open', timeout=6000); await pg.wait_for_timeout(400); check(await ev('__fin.length') == 1 and await ev('__fin[0][1].score') == 122, tag + 'итог сообщён один раз', await ev('JSON.stringify(__fin)')); check(await fits(f) == [], tag + 'итог помещается', await fits(f)); await shot('over')
        await f.click('#btn-again'); await pg.wait_for_timeout(150); check(await ev("S.seed + ':' + S.plats.slice(1, 6).map(p => p.x.toFixed(3)).join()") == s1, tag + 'тропа дня одинаковая при повторе'); await ev('K.menu()'); check('122' in await f.inner_text('#btn-daily'), tag + 'лучшее за сегодня — в меню')
        # наклон: выравнивание, ведение, отказ
        if touch:
            fire = "(v => { for (let i = 0; i < 12; i++) dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: v, gamma: v })); })"; await ev("steer = hand; K.opt.ctl = 'tilt'; K.play('play', { seed: 7 })"); await pg.wait_for_timeout(60); await ev(fire + '(9)'); c0 = await ev('steer()'); await ev(fire + '(26)'); c1 = await ev('steer()'); await ev(fire + '(-10)'); c2 = await ev('steer()'); check(c0 == 0 and c1 > .7 and c2 < -.7, tag + 'наклон ведёт, исходное положение — «прямо»', [c0, c1, c2])
            await ev('K.pause()'); await pg.wait_for_timeout(80); await ev("K.close('ov-pause')"); await ev(fire + '(26)'); check(await ev('steer()') == 0, tag + 'после паузы наклон выравнивается', await ev('steer()'))
            await ev("K.menu(); DeviceOrientationEvent.requestPermission = async () => 'denied'; K.play('play', { seed: 7 })"); await pg.wait_for_timeout(120); check(await ev('K.opt.ctl') == 'touch' and 'пальцем' in await f.inner_text('#tip'), tag + 'наклон не разрешили — остаётся палец')
        await ev('K.menu()'); check(await ev('kuBack()') is False, tag + '«Назад» с меню закрывает игру'); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
