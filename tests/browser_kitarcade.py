"""Группа kitarcade для browser_test.py: «Флаппи мячик», «Бег шара», «Прыгучий мячик» — меню, управление пальцем и клавишами, итог, рекорд, сохранение, «Назад», гонка. SCREEN=390 — один экран, SHOTS=папка — снимки."""
import __main__ as T, os

APPS = ('flapball', 'ballrun', 'helix')
BOT = {     # играет за человека: теми же нажатиями, что и игрок
    'flapball': "setInterval(() => { if (!S || S.dead || K.paused()) return; const q = Flap.clone(S), n = q.got; for (let i = 0; i < 90 && !q.dead && q.got === n; i++) Flap.step(q, 1 / 120, K.rnd); const r = S.rings.find(e => !e.done); if (q.got === n && S.y < Flap.at(r, S.t)[1] + 8 && S.vy < 15) flap(); }, 25)",
    'ballrun': "setInterval(() => { if (!S || S.dead || K.paused()) return; go(); let b = null; for (const a of [0, -1, 1, -2, 2]) for (const j of [0, 1]) { const q = Run.clone(S); if (j) Run.jump(q); let i = 0; for (; i < 110 && !q.dead; i++) { q.tx = S.x + a * 1.2; Run.step(q, 1 / 120); } const v = i - Math.abs(a) - j * 3 - Math.abs(q.x) * .5; if (!b || v > b.v) b = { v, a, j }; } S.tx = S.x + b.a * 1.2; if (b.j) hop(); }, 40)",
    'helix': "setInterval(() => { if (!S || S.dead || S.won || K.paused()) return; const f = S.fl[S.i], p = Helix.local(S, f); let b = 99; for (let j = 0; j < 24; j++) if (!f.s[j] && !f.s[(j + 1) % 24] && f.s[0] !== 3) { const e = (j + 1 - p + 36) % 24 - 12; if (Math.abs(e) < Math.abs(b)) b = e; } if (b < 99) turn(Math.max(-.1, Math.min(.1, -b * Helix.U))); }, 25)"}


async def t_kitarcade(b):
    check, only, shots = T.check, os.environ.get('SCREEN'), os.environ.get('SHOTS')
    for a in APPS: T.sql(f"insert into private.access_rules values ('{a}', true, true) on conflict do nothing")
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        c = await T.context(b, (w, h)); pg = await T.home(c); touch = w < 1000
        for app in filter(T.want, APPS):
            tag = f'{app} {w}×{h}: '; f = await T.launch(pg, app); await pg.wait_for_timeout(300); ev = lambda e: f.evaluate('c => { const r = __ev(c); return typeof r === "object" && r && !Array.isArray(r) ? 1 : r; }', e); box = await (await f.frame_element()).bounding_box(); mx, my = box['x'] + w / 2, box['y'] + h * .6
            async def shot(n):
                if shots: await pg.screenshot(path=f'{shots}/{app}-{n}-{w}.png')
            async def drag(dx, dy, steps=6):
                """Провести пальцем или мышью."""
                if touch:
                    d = await c.new_cdp_session(pg); p = lambda k: [{'x': mx + dx * k / steps, 'y': my + dy * k / steps}]; await d.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': p(0)})
                    for k in range(1, steps + 1): await d.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': p(k)}); await pg.wait_for_timeout(16)
                    await d.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                else: await pg.mouse.move(mx, my); await pg.mouse.down(); await pg.mouse.move(mx + dx, my + dy, steps=steps); await pg.mouse.up()
            tap = lambda: pg.touchscreen.tap(mx, my) if touch else pg.mouse.click(mx, my)
            r = await ev("(() => { const l = [...document.querySelectorAll('#kg-menu button')].filter(e => e.checkVisibility()).map(e => [e.textContent, e.getBoundingClientRect(), e.scrollWidth > e.clientWidth + 1]); return l.filter(([, r, o]) => r.height < 43.5 || r.right > innerWidth + 1 || r.left < 0 || o || r.left < 64 && r.top < 64).map(q => q[0]); })()"); check(r == [], tag + 'кнопки меню под палец и на экране', r)
            await shot('menu'); await (f.tap if touch else f.click)('#btn-next' if app == 'helix' else '#btn-play'); await pg.wait_for_timeout(250); check(await ev("K.scr === 'game' && K.on") and await f.locator('#tip.on').count() == 1, tag + 'партия началась, есть подсказка')
            # палец
            if app == 'flapball':
                y = await ev('S.x'); await pg.wait_for_timeout(300); check(await ev('S.x') == y and await ev('wait'), tag + 'до первого нажатия мяч ждёт'); await tap(); await pg.wait_for_timeout(120); check(not await ev('wait') and await ev('S.x') > y, tag + 'нажатие — взмах')
            elif app == 'ballrun':
                check(await ev('wait'), tag + 'до первого движения шар ждёт'); await drag(60, 0); await pg.wait_for_timeout(150); check(await ev('S.x') > .3 and not await ev('wait'), tag + 'шар идёт за пальцем', await ev('S.x')); await ev('S.obs = []; S.pits = []; S.end = S.z + 400'); await drag(0, -70); await pg.wait_for_timeout(60); check(await ev('S.y') > 0, tag + 'взмах вверх — прыжок'); await pg.wait_for_timeout(1000); await tap(); await pg.wait_for_timeout(100); check(await ev('S.y') > 0, tag + 'короткое касание — прыжок')
            else:
                a = await ev('S.a'); await drag(50, 0); await pg.wait_for_timeout(60); check(await ev('S.a') > a + .2 and await ev('moved'), tag + 'башня крутится за пальцем', await ev('S.a')); check(await ev('S.lvl') == 1, tag + '«Играть» открывает следующий уровень')
            # клавиши
            await f.focus('#cv')
            if app == 'flapball': await ev('S.since = 9'); await pg.keyboard.press('Space'); check(await ev('S.since') < .5, tag + 'пробел — взмах')
            else:
                k = 'S.x' if app == 'ballrun' else 'S.a'; a = await ev(k); await pg.keyboard.down('ArrowLeft'); await pg.wait_for_timeout(200); await pg.keyboard.up('ArrowLeft'); v = await ev(k); check(v < a - .1, tag + 'стрелка влево', [a, v])
                if app == 'ballrun': await pg.wait_for_timeout(900); await pg.keyboard.press('Space'); await pg.wait_for_timeout(100); check(await ev('S.y') > 0, tag + 'пробел — прыжок')
            if app == 'flapball': await ev("K.play('play', { seed: 7 }); 1"); n = await ev("(() => { let k = 0; const f = Flap.flap; Flap.flap = s => { k++; f(s); }; for (let i = 0; i < 6; i++) K.cv.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: i > 0, bubbles: true })); Flap.flap = f; return k; })()"); check(n == 1, tag + 'удержанный пробел — один взмах', n)
            else: await f.focus('#cv'); await pg.keyboard.down('ArrowLeft'); await pg.wait_for_timeout(60); k = await ev('keys'); await ev("dispatchEvent(new Event('blur')); 1"); check(k and not await ev('keys'), tag + 'окно потеряло фокус — стрелка отпущена', k); await pg.keyboard.up('ArrowLeft')
            # бот играет, потом пауза, «Назад», продолжение
            await ev("K.play('" + ("endless', {}" if app == 'helix' else "play', { seed: 7 }") + "); 1"); await ev('window.__b = ' + BOT[app]); goal = {'flapball': 'S.got >= 3', 'ballrun': 'S.z > 60', 'helix': 'S.i >= 4'}[app]
            for _ in range(5):
                try: await f.wait_for_function(f"__ev(`{goal} || !!S.dead`)", timeout=25000)
                except Exception: pass
                if await ev(goal + ' && !S.dead'): break
                await ev("K.play('" + ("endless', {}" if app == 'helix' else "play', { seed: 7 }") + "); 1")
            check(await ev(goal), tag + 'бот проходит начало партии', await ev('[S.score || 0, S.dead]')); await shot('play'); await pg.keyboard.press('KeyP'); await pg.wait_for_timeout(200); check(await f.locator('#ov-pause.open').count() == 1, tag + 'пауза'); a = await ev('S.t'); await pg.wait_for_timeout(300); check(await ev('S.t') == a, tag + 'на паузе время стоит'); n = await ev('K.pts'); at = await ev({'flapball': 'S.got', 'ballrun': 'Math.floor(S.z)', 'helix': 'S.i'}[app]); await ev('clearInterval(__b); 1')
            await pg.go_back(); await pg.wait_for_timeout(250); check(await ev("K.scr") == 'menu' and await f.is_visible('#btn-continue'), tag + '«Назад» с паузы — в меню, есть «Продолжить»'); await pg.reload(); f = None      # адрес помнит игру: после обновления страницы она открывается сама
            for _ in range(60):
                f = next((q for q in pg.frames if f'/apps/{app}/' in q.url), None)
                if f: break
                await pg.wait_for_timeout(100)
            await f.wait_for_selector('#btn-continue'); await f.click('#btn-continue'); await pg.wait_for_timeout(250)
            m = await ev({'flapball': 'S.got', 'ballrun': 'Math.floor(S.z)', 'helix': 'S.i'}[app]); check(m >= at and m <= at + 6 and await ev('K.pts') >= n and await ev('!S.dead'), tag + 'партия продолжилась с того же места', [at, m, n, await ev('K.pts')])
            # конец, рекорд, новая партия
            await ev("window.__fin = []; const old_ = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a); return old_(...a); }; 1"); await ev({'flapball': 'wait = false; S.x = 0; S.rings[0].x < 0; S.y = 5; S.vy = -70; 1', 'ballrun': "go(); S.obs = [{ x: S.x, z: S.z + 2, w: 7, h: 3, d: 1, mv: null }]; 1", 'helix': 'S.combo = 0; S.fl[S.i].s = Array(24).fill(2); S.fl[S.i].sp = 0; 1'}[app]); await f.wait_for_selector('#ov-over.open', timeout=9000); r = await ev('__fin.map(a => [a[0], a[1].score])'); check(len(r) == 1 and r[0][0] == 'done' and r[0][1] >= n, tag + 'итог сообщён один раз', r); await shot('over')
            key = 'endless' if app == 'helix' else 'play'; check(await ev(f"K.best('{key}')") == r[0][1] and not await ev(f"localStorage.getItem('{app}_save')"), tag + 'рекорд записан, сохранение убрано'); await pg.wait_for_timeout(500); await f.click('#btn-again'); await pg.wait_for_timeout(250); check(await ev('K.on && !S.dead') and await ev('K.pts') == 0, tag + '«Ещё раз»')
            if app == 'helix':
                await ev("K.play('level', { n: 1 }); __fin.length = 0; 1"); await ev("S = Helix.load({ ...Helix.pack(S), i: Helix.total(1) }, 1, K.rnd); moved = true; 1"); await f.wait_for_selector('#ov-over.open', timeout=6000); check(await ev('__fin.map(a => a[0]).join()') == 'win' and await ev('K.data.lvl') == 1, tag + 'финиш открывает следующий уровень'); await shot('win'); await pg.wait_for_timeout(500); await f.click('#btn-again'); await pg.wait_for_timeout(200); check(await ev('S.lvl') == 2, tag + '«Дальше»')
            # испорченное сохранение, темы, графика
            await ev("K.menu(); localStorage.setItem('" + app + "_save', JSON.stringify({ v: 1, mode: '" + key + "', args: {}, s: { x: 'нет' } })); K.menu(); 1"); await f.click('#btn-continue'); await pg.wait_for_timeout(200); check(await ev("K.scr") == 'menu' and not await f.is_visible('#btn-continue'), tag + 'испорченное сохранение не мешает')
            if app == 'flapball':
                # партия версии 7.2: без вращения и качания кольца — должна продолжиться
                await ev("""K.menu(); localStorage.setItem('flapball_save', JSON.stringify({ v: 1, mode: 'play', args: {}, time: 9, pts: 9, s: { seed: 7, t: 12.5, x: 200, y: 51, vx: 22.4, vy: -8, since: .3, n: 6, got: 4, clean: 2, mult: 3, score: 9, dead: '', last: { x: 262, y: 46 }, rings: [{ k: 4, x: 215, y: 40, a: 11.4, th: .15, mv: '', amp: 0, per: 3.3, ph: 1, hit: false, done: false, gone: false }, { k: 5, x: 262, y: 46, a: 11.2, th: 0, mv: 'y', amp: 4, per: 3.2, ph: 2, hit: false, done: false, gone: false }] } })); K.menu(); 1""")
                await f.click('#btn-continue'); await pg.wait_for_timeout(200); await tap(); await pg.wait_for_timeout(300); check(await ev("K.on && !S.dead && S.got === 4 && K.pts === 9 && S.x > 200 && Number.isFinite(S.y + S.ang + S.w)"), tag + 'сохранение прежней версии продолжается', await ev('[S.x, S.y, S.got, S.dead]'))
                # удар об обод: мяч закрутился, кольцо вздрогнуло; с «Меньше движения» полёт тот же
                hit = "(calm => { K.data.set.calm = calm; K.play('play', { seed: 7 }); K.tip(''); wait = false; const q = S.rings[0]; S.x = q.x - q.a - 1; S.y = q.y + 9; S.vx = 10; S.vy = -30; q.th = 0; for (let i = 0; i < 26; i++) { Flap.step(S, 1 / 120, K.rnd); events(); } return [S.x, S.y, S.w, Math.hypot(q.ox, q.oy) + Math.abs(q.ot)]; })"
                h1 = await ev(hit + '(false)'); await shot('hit'); h2 = await ev(hit + '(true)'); await ev('K.data.set.calm = false; 1'); check(abs(h1[2]) > .5 and h1[3] > .005, tag + 'удар: мяч крутится, кольцо вздрагивает', h1); check(h1 == h2, tag + '«Меньше движения»: физика та же', h2)
            await ev(f"K.play('{key}', {{}}); 1"); bad = []
            for th in ('light', 'dark', 'warm', 'neon'):
                for art in ('original', 'neon'):
                    await ev(f"KuTheme.set('{th}'); KuTheme.setArt('{art}'); 1"); await pg.wait_for_timeout(120); q = await ev("(() => { const g = K.cv.getContext('2d'), d = g.getImageData(0, K.cv.height * .4, K.cv.width, K.cv.height * .3).data, s = new Set(); for (let i = 0; i < d.length; i += 40) s.add(d[i] + ',' + d[i + 1]); return s.size; })()"); await shot(f'{th}-{art}')
                    if q < 5: bad.append([th, art, q])
            check(not bad, tag + 'поле рисуется во всех темах и видах', bad); await ev("KuTheme.set('light'); KuTheme.setArt('original'); 1")
            await pg.go_back(); await pg.wait_for_timeout(150); await pg.go_back(); await pg.wait_for_timeout(150); await pg.go_back(); await pg.wait_for_timeout(300); check(not await pg.evaluate('appOpen()'), tag + '«Назад» выходит из игры'); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); pg.errs.clear()
        await c.close()
    if only and only != '390': return
    # гонка: у обоих одно задание, проигрыш — новая попытка, время вышло — итог
    for app in filter(T.want, APPS):
        tag = f'{app}, по сети: '; ca, cb = await T.context(b, (390, 844)), await T.context(b, (390, 844)); pa, pb = await T.home(ca), await T.home(cb); await T.register(pa, 'Первый'); await T.register(pb, 'Второй'); fa, fb = await T.launch(pa, app), await T.launch(pb, app); ev = lambda f, e: f.evaluate('c => { const r = __ev(c); return typeof r === "object" && r && !Array.isArray(r) ? 1 : r; }', e)
        await fa.click('#btn-net'); await fa.locator('.kn-ov .kn-btn', has_text='Создать').first.click(); await fa.wait_for_function("/[A-ZА-Я0-9]{4,6}/.test((document.querySelector('.kn-ov .kn-code, .kn-ov [class*=code]') || {}).textContent || '')", timeout=9000); code = await fa.evaluate("document.querySelector('.kn-ov .kn-code, .kn-ov [class*=code]').textContent.trim()")
        await fb.click('#btn-net'); await fb.fill('.kn-inp[placeholder=КОД]', code); await fb.locator('.kn-ov .kn-btn', has_text='Войти').first.click()
        for f in (fa, fb): await f.wait_for_function("__ev('!!K.race && K.on')", timeout=20000)
        look = {'flapball': 'S.rings.map(r => r.y.toFixed(2)).slice(0, 4).join()', 'ballrun': 'S.seed', 'helix': "S.fl.slice(0, 5).map(f => f.s.join('')).join()"}[app]; check(await ev(fa, look) == await ev(fb, look), tag + 'задание одинаковое')
        await ev(fa, "K.score(9); 1"); await ev(fa, {'flapball': "S.dead = 'ground'; S.ev.push({ k: 'dead' }); events(); 1", 'ballrun': "S.z = 9.5; S.dead = 'fall'; S.ev.push({ k: 'dead' }); events(); 1", 'helix': "S.score = 9; S.dead = 'spike'; S.ev.push({ k: 'dead' }); events(); 1"}[app]); await pa.wait_for_timeout(400); check(await ev(fa, '!S.dead && K.on && !!K.race'), tag + 'после проигрыша — новая попытка')
        await fb.wait_for_function("__ev(\"document.getElementById('f-b').textContent\") * 1 >= 9", timeout=15000); check(True, tag + 'счёт соперника виден'); check(not pa.errs and not pb.errs, tag + 'без ошибок', (pa.errs + pb.errs)[:3]); await ca.close(); await cb.close()
