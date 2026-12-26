"""Группа kit для browser_test.py: общий каркас мини-игр (shared/js/ku-game.js) на примере «Башни» — меню, партия, пауза, «Назад», сохранение, гонка по сети."""
import __main__ as T, os

DROP = "n => { for (let i = 0; i < n; i++) { const c = __ev('T.cur'), b = __ev('T.b'); c[c.ax] = b[b.length - 1][c.ax]; __ev('drop')(); } return __ev('K.pts'); }"
MISS = "() => { const c = __ev('T.cur'); c[c.ax] = 9; __ev('drop')(); }"


async def opened(b, size, who, app='tower'):
    T.sql(f"insert into private.access_rules values ('{app}', true, true) on conflict do nothing")
    c = await T.context(b, size); pg = await T.home(c)
    if who: await T.register(pg, who)
    f = await T.launch(pg, app); await f.wait_for_selector('#btn-play'); return c, pg, f


async def fits(f):
    """Кнопки на экране, не уже 44 точек и не под «←»."""
    await f.page.wait_for_timeout(450)      # окна выезжают с увеличением: ждём, пока встанут
    return await f.evaluate("""() => [...document.querySelectorAll('button')].filter(e => { const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility()) return false; const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!at || !(e === at || e.contains(at))) return false;
      return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1 || r.height < 43.5 || r.width < 43.5 || (r.left < 62 && r.top < 62); }).map(e => e.outerHTML.slice(0, 90))""")


async def t_kit(b):
    check, only, shots = T.check, os.environ.get('SCREEN'), os.environ.get('SHOTS')
    for w, h in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Каркас {w}×{h}: '; c, pg, f = await opened(b, (w, h), 'Строитель'); ev = f.evaluate
        async def shot(n):
            if shots: await pg.wait_for_timeout(300); await pg.screenshot(path=f'{shots}/kit-{n}-{w}.png')
        check(await fits(f) == [], tag + 'меню помещается', await fits(f)); await shot('menu')
        await f.click('#btn-rules'); check(await f.is_visible('#ov-rules'), tag + 'правила открываются'); check(await fits(f) == [], tag + 'правила помещаются', await fits(f)); check(await ev('kuBack()') and not await f.is_visible('#ov-rules'), tag + '«Назад» закрывает правила')
        await f.click('#btn-settings'); await shot('set'); check(await fits(f) == [], tag + 'настройки помещаются', await fits(f)); await ev('kuBack()')
        # партия, пауза, сохранение
        await f.click('#btn-play'); check(await ev(DROP, 4) == 4, tag + 'четыре этажа ровно'); check(await fits(f) == [], tag + 'в игре всё на месте', await fits(f)); await f.click('#btn-pause'); check(await f.is_visible('#ov-pause'), tag + 'пауза'); check(await fits(f) == [], tag + 'пауза помещается', await fits(f)); await shot('pause')
        t0 = await ev("__ev('K.time')"); await pg.wait_for_timeout(400); check(await ev("__ev('K.time')") == t0, tag + 'на паузе время стоит'); await ev('kuBack()'); check(not await f.is_visible('#ov-pause'), tag + '«Назад» снимает паузу')
        steps = []
        for _ in range(6):
            steps.append(await ev('kuBack()'))
            if not steps[-1]: break
        check(steps[-1] is False and len(steps) <= 4 and await ev("__ev('K.scr')") == 'menu', tag + '«Назад» — пауза, меню, выход', steps); check(await f.is_visible('#btn-continue'), tag + 'партию можно продолжить'); await shot('cont'); check(await fits(f) == [], tag + 'меню с «Продолжить» помещается', await fits(f))
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300); f = await T.launch(pg, 'tower'); ev = f.evaluate; await f.click('#btn-continue'); check(await ev("__ev('K.pts')") == 4, tag + 'после перезахода партия та же')
        await ev(MISS); await f.wait_for_selector('#ov-over', state='visible'); t = await f.inner_text('#ov-over'); check('4' in t and 'рекорд' in t.lower(), tag + 'итог и рекорд', t); check(await fits(f) == [], tag + 'итог помещается', await fits(f)); await shot('over'); await f.click('#btn-again'); check(await ev("__ev('K.on')") and await ev("__ev('K.pts')") == 0, tag + '«Ещё раз» начинает сначала')
        await ev(MISS); await f.wait_for_selector('#ov-over', state='visible'); await ev('kuBack()'); await ev('kuBack()'); check(await ev("__ev('K.scr')") == 'menu' and not await f.is_visible('#btn-continue'), tag + 'после итога — в меню, продолжать нечего')
        # испорченное сохранение не ломает игру
        await ev("localStorage.setItem('tower_save', '{\"v\":1,\"mode\":\"play\",\"args\":{},\"s\":{\"b\":\"мусор\"}}')"); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300); f = await T.launch(pg, 'tower'); await f.wait_for_selector('#btn-play')
        if await f.is_visible('#btn-continue'): await f.click('#btn-continue'); await pg.wait_for_timeout(300)
        check(await f.evaluate("__ev('K.scr')") == 'menu', tag + 'испорченная партия — просто меню'); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def meet(p1, f1, f2, game):
    """Первый создаёт комнату, второй входит по коду."""
    T.sql("delete from private.rooms where true"); await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
    for _ in range(40):
        code = T.sql(f"select id from private.rooms where game like '{game}%'")
        if code: break
        await p1.wait_for_timeout(200)
    await f2.click('#btn-net'); await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click(); return code[0]


async def t_kitrace(b):
    """Гонка: отсчёт, счёт соперника, итог у обоих, запись партии, «Ещё раз», выход."""
    check, shots, tag = T.check, os.environ.get('SHOTS'), 'Гонка: '
    c1, p1, f1 = await opened(b, (360, 640), 'Айдай'); c2, p2, f2 = await opened(b, (1280, 800), 'Тимур'); await meet(p1, f1, f2, 'tower')
    for f in (f1, f2): await f.wait_for_function("__ev('!!K.race && K.race.dl > 0')", timeout=15000)
    check(await f1.evaluate("__ev('K.args.seed')") == await f2.evaluate("__ev('K.args.seed')"), tag + 'задание у обоих одно'); check(await f1.evaluate("__ev('K.paused()')"), tag + 'до отсчёта играть нельзя')
    if shots: await p1.wait_for_timeout(500); await p1.screenshot(path=f'{shots}/race-count-360.png')
    for f in (f1, f2): await f.wait_for_function("__ev('K.on && !K.wait')", timeout=15000)
    await f1.evaluate(DROP, 5); await f2.evaluate(DROP, 2); await f2.wait_for_function("document.querySelector('#f-b').textContent === '5'", timeout=15000); await f1.wait_for_function("document.querySelector('#f-b').textContent === '2'", timeout=15000); check(True, tag + 'счёт соперника виден обоим'); check(await fits(f1) == [] and await fits(f2) == [], tag + 'всё помещается', [await fits(f1), await fits(f2)])
    if shots: await p1.screenshot(path=f'{shots}/race-360.png'); await p2.screenshot(path=f'{shots}/race-1280.png')
    # попытка кончилась — начинается новая, лучшая остаётся
    await f1.evaluate(MISS); await f1.wait_for_function("__ev('K.race.best') === 5 && __ev('K.pts') === 0", timeout=8000); await f1.evaluate(DROP, 1); await p1.wait_for_timeout(1500); check(await f2.inner_text('#f-b') == '5', tag + 'засчитана лучшая попытка')
    T.sql("update private.rooms set state = jsonb_set(state, '{dl}', to_jsonb((extract(epoch from clock_timestamp()) * 1000)::bigint + 1500)) where true"); await f2.evaluate("__ev('K.race.dl = Date.now() + K.race.off + 1500')"); await f1.evaluate("__ev('K.race.dl = Date.now() + K.race.off + 1500')")
    for f, want in ((f1, 'Победа!'), (f2, 'Поражение')): await f.wait_for_selector('#ov-over', state='visible', timeout=25000); t = await f.inner_text('#ov-over'); check(want in t and ('5 : 2' in t or '2 : 5' in t), tag + 'итог: ' + want, t)
    if shots: await p1.wait_for_timeout(300); await p1.screenshot(path=f'{shots}/race-over-360.png')
    await p1.wait_for_timeout(1500); check(T.sql("select count(*) from public.matches where game = 'tower'") == ['1'], tag + 'партия записана', T.sql('select * from public.matches'))
    await f1.click('#btn-again')
    for f in (f1, f2): await f.wait_for_function("__ev('K.race && K.race.round === 2 && K.on && !K.wait')", timeout=20000)
    check(await f1.evaluate("__ev('K.args.seed')") == await f2.evaluate("__ev('K.args.seed')"), tag + 'вторая гонка началась у обоих'); await f2.evaluate("__ev('K.menu()')"); await f1.wait_for_selector('.ku-dialog.open', timeout=15000); check('Тимур' in await f1.inner_text('.ku-dialog.open'), tag + 'выход соперника виден'); await f1.locator('.ku-dialog .ku-btn').first.click(); check(await f1.evaluate("__ev('K.scr')") == 'menu', tag + 'после выхода соперника — меню')
    check(not p1.errs and not p2.errs, tag + 'без ошибок', [p1.errs[:2], p2.errs[:2]]); await c1.close(); await c2.close()


KIT = ('flapball', 'onefill', 'sand', 'tower', 'escape', 'colorfill', 'ballrun', 'arrows', 'helix', 'paintmaze', 'woodblock', 'dots', 'checkers')


async def t_kitall(b):
    """Все игры каркаса одинаково: меню, правила, настройки, каждый режим, пауза, обе графики и четыре темы — всё помещается, без ошибок."""
    check, only, shots, apps = T.check, os.environ.get('SCREEN'), os.environ.get('SHOTS'), [a for a in KIT if os.environ.get('APPS', a).find(a) >= 0]; T.open_new()
    for w, h in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        c = await T.context(b, (w, h)); pg = await T.home(c)
        for app in apps:
            f = await T.launch(pg, app); ev = f.evaluate; await f.wait_for_selector('#btn-rules'); tag = f'{app} {w}×{h}: '
            async def ok(name):
                bad = await fits(f); check(bad == [] and await ev('document.documentElement.scrollWidth <= innerWidth'), tag + name, bad)
                if shots: await pg.screenshot(path=f'{shots}/{app}-{name}-{w}.png')
            await ok('меню'); await f.click('#btn-rules'); await ok('правила'); await ev('kuBack()'); await f.click('#btn-settings'); await ok('настройки'); await ev('kuBack()')
            modes = await ev("__ev('(K.o.modes || [])').map(m => m.v).filter(v => v !== 'levels')") or ['play']
            if await ev("!!__ev('K.o.levels')"): modes.append('level')
            for m in modes:
                await ev("m => { m === 'level' ? __ev(\"K.play('level', { n: 1 })\") : __ev('K').play(m, {}); }", m); await ok('режим ' + m); check(await ev("__ev('K.scr')") == 'game', tag + f'режим {m} идёт')
                if m == modes[0]:
                    await f.click('#btn-pause'); await ok('пауза'); await ev('kuBack()')
                    for art, th in (('neon', 'neon'), ('neon', 'dark'), ('original', 'dark'), ('original', 'warm'), ('original', 'light')):
                        await ev("([a, t]) => { KuTheme.setArt(a); KuTheme.set(t); }", [art, th]); await pg.wait_for_timeout(250)
                        if shots: await pg.screenshot(path=f'{shots}/{app}-{art}-{th}-{w}.png')
                    await ev("KuTheme.set('light')")
                await ev("__ev('K.menu()')")
            n = 0
            while n < 6 and await ev('kuBack()'): n += 1
            check(n < 6, tag + '«Назад» доводит до выхода', n); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); pg.errs.clear(); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(200)
        await c.close()


async def t_kitnets(b):
    """Каждая игра-гонка: оба заходят, отсчёт, у обоих одно задание, итог у обоих, запись партии."""
    check = T.check; T.open_new(); c1 = await T.context(b, (390, 844)); p1 = await T.home(c1); await T.register(p1, 'Айдай'); c2 = await T.context(b, (844, 390)); p2 = await T.home(c2); await T.register(p2, 'Тимур')
    for app in [a for a in KIT if a not in ('dots', 'checkers') and os.environ.get('APPS', a).find(a) >= 0]:
        tag = f'Гонка {app}: '; f1, f2 = await T.launch(p1, app), await T.launch(p2, app); await meet(p1, f1, f2, app)
        try:
            for f in (f1, f2): await f.wait_for_function("__ev('!!K.race && K.race.dl > 0 && K.on && !K.wait')", timeout=20000)
        except Exception: check(False, tag + 'началась', [await f1.evaluate("__ev('K.scr')"), await f2.evaluate("__ev('K.scr')"), p1.errs[:2], p2.errs[:2]]); continue
        same = [await f.evaluate("__ev('K.args.seed')") for f in (f1, f2)]; check(same[0] == same[1] and same[0] is not None, tag + 'задание одно', same); check(await fits(f1) == [] and await fits(f2) == [], tag + 'всё помещается', [await fits(f1), await fits(f2)])
        if os.environ.get('SHOTS'): await p1.screenshot(path=f"{os.environ['SHOTS']}/{app}-race-390.png")
        await f1.evaluate("__ev('K.score(Math.max(K.pts, K.o.duel.goal || 0) + (K.o.duel.goal ? 0 : 100000))')")
        if not await f1.evaluate("!!__ev('K.o.duel.goal')"):
            await f2.wait_for_function("+document.querySelector('#f-b').textContent >= 100000", timeout=15000)
            for f in (f1, f2): await f.evaluate("__ev('K.race.dl = Date.now() + K.race.off + 500')")
            T.sql("update private.rooms set state = jsonb_set(state, '{dl}', to_jsonb((extract(epoch from clock_timestamp()) * 1000)::bigint - 2000)) where true")
        for f, want in ((f1, 'Победа!'), (f2, 'Поражение')):
            try: await f.wait_for_selector('#ov-over', state='visible', timeout=25000); t = await f.inner_text('#ov-over')
            except Exception: t = 'итога нет'
            check(want in t, tag + 'итог: ' + want, t)
        await p1.wait_for_timeout(1200); check(T.sql(f"select count(*) from public.matches where game = '{app}'") == ['1'], tag + 'партия записана'); check(not p1.errs and not p2.errs, tag + 'без ошибок', [p1.errs[:2], p2.errs[:2]]); p1.errs.clear(); p2.errs.clear()
        for p in (p1, p2): await p.evaluate('closeApp()'); await p.wait_for_timeout(200)
    await c1.close(); await c2.close()
