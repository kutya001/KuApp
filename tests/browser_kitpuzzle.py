"""Группа kitpuzzle для browser_test.py: «Заполнять блоки», «Многоцветное заполнение», «Указатели», «Закрась лабиринт». SCREEN=390 — один экран."""
import __main__ as T, os, json

APPS = ('onefill', 'colorfill', 'arrows', 'paintmaze')
# решить уровень до последнего хода и последний ход — для проверки итогов
SOLVE = {'onefill': 'for (const c of G.B.path.slice(G.p.length)) reach(c); 1', 'colorfill': 'for (const l of G.F.sol) { grab(l[0]); l.slice(1).forEach(reach); drop(); } 1', 'arrows': 'Arr.order(G.B).flat().forEach(fire); 1', 'paintmaze': "replay(G.M.sol.slice(0, -1)); go(G.M.sol.slice(-1)); 1"}


async def t_kitpuzzle(b):
    check, sql = T.check, T.sql; only = os.environ.get('SCREEN'); apps = [os.environ['APP']] if os.environ.get('APP') else APPS
    for a in APPS: sql(f"insert into private.access_rules values ('{a}', true, true) on conflict do nothing")
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        c = await T.context(b, (w, h)); pg = await T.home(c); cdp = await c.new_cdp_session(pg)
        for app in apps:
            tag = f'{app} {w}×{h}: '; pg.errs.clear(); f = await T.launch(pg, app); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000); ev = lambda e: f.evaluate('c => __ev(c)', e); wait = pg.wait_for_timeout
            await pg.evaluate("Turn.remember('no'); Turn.stop(); 1")                    # полоска «Удобнее вертикально» лежит поверх поля
            async def ok(js):
                """Условие выполнится в ближайшие секунды: нажатие доходит до игры не мгновенно."""
                for _ in range(40):
                    if await ev(js): return True
                    await wait(60)
                return False
            async def off(): r = await (await f.frame_element()).bounding_box(); return r['x'], r['y']
            async def drag(pts):
                """Вести пальцем (на компьютере — мышью) по точкам поля."""
                x, y = await off(); pts = [(x + p[0], y + p[1]) for p in pts]
                if w < 1000:
                    t = lambda k, p: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [{'x': p[0], 'y': p[1]}] if p else []})
                    await t('touchStart', pts[0])
                    for p, q in zip(pts, pts[1:]):                         # с живой скоростью: после мгновенного скачка Chrome глотает следующее нажатие
                        for k in (1, 2, 3): await t('touchMove', (p[0] + (q[0] - p[0]) * k / 3, p[1] + (q[1] - p[1]) * k / 3)); await wait(12)
                    await wait(90); await t('touchMove', pts[-1]); await wait(30)      # палец остановился: поднятый на ходу Chrome считает броском и тоже глотает следующее нажатие
                    await t('touchEnd', None)
                else:
                    await pg.mouse.move(*pts[0]); await pg.mouse.down()
                    for p in pts[1:]: await pg.mouse.move(*p)
                    await pg.mouse.up()
                await wait(60)
            mid = lambda js: ev(f"JSON.stringify(({js}).map(c => [X + (c % ({'G.F.N' if app == 'colorfill' else 'G.M.w' if app == 'paintmaze' else 'G.B.w'}) + .5) * S, Y + ((c / ({'G.F.N' if app == 'colorfill' else 'G.M.w' if app == 'paintmaze' else 'G.B.w'}) | 0) + .5) * S]))")
            async def cells(js): return json.loads(await mid(js))
            async def tap(sel): await (f.locator(sel).tap() if w < 1000 else f.locator(sel).click()); await wait(90)
            try:
                # меню: всё видно, крупное, под кнопкой «←» пусто
                r = await ev("(() => { const l = [...document.querySelectorAll('#kg-menu button')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()); return [Math.min(...l.map(r => r.height)), Math.max(...l.map(r => r.right)) - innerWidth, l.some(r => r.left < 64 && r.top < 64), document.querySelector('.m-in').scrollHeight - innerHeight]; })()")
                check(r[0] >= 43.5 and r[1] <= 0 and not r[2], tag + 'меню: кнопки не меньше 44 и не под «←»', r)
                # первый уровень — настоящими касаниями
                await tap('#btn-next'); await wait(350); check(await ok("K.mode === 'level' && K.args.n === 1 && K.on"), tag + '«Играть» открывает уровень 1')
                if app == 'onefill':
                    p = await cells('G.B.path'); await drag(p[:3]); check(await ok('G.p.length === 3'), tag + 'линия идёт за пальцем', await ev('G.p.length')); await drag([p[2], p[1]]); check(await ok('G.p.length === 2'), tag + 'назад — линия укорачивается'); await tap('#tool-undo'); check(await ok('G.p.length === 3'), tag + 'отмена')
                    await tap('#tool-again'); check(await ok('G.p.length === 1'), tag + 'заново'); await drag(p)
                elif app == 'colorfill':
                    p = await cells('G.F.sol[0]'); await drag(p); check(await ok('joined() === 1'), tag + 'пара соединяется пальцем'); x = await ev("(() => { const l = G.F.sol[0], F = G.F, m = l.slice(1, -1); for (let i = 1; i < F.k; i++) for (const e of [F.sol[i][0], F.sol[i].at(-1)]) for (const c of m) if (Flow.near(F.N, e, c)) return [e, c]; return null; })()")
                    if x: await drag(await cells(json.dumps(x))); check(await ok('joined() === 0') and await ev('Flow.ok(G.F, G.L)'), tag + 'чужая линия обрезается'); await tap('#tool-undo'); check(await ok('joined() === 1'), tag + 'отмена возвращает')
                    await tap('#tool-again'); check(await ok('Flow.filled(G.F, G.L) === 0'), tag + 'заново')
                    for i in range(await ev('G.F.k')): await drag(await cells(f'G.F.sol[{i}]'))
                elif app == 'arrows':
                    i = await ev("G.B.list.findIndex((a, i) => Arr.block(G.B, i) >= 0)")
                    if i >= 0: p = await cells(f'[last(G.B.list[{i}])]'); await drag(p); check(await ok('G.hp === 2') and await ev(f'alive({i})'), tag + 'занятая стрелка упирается, жизнь отнята'); await wait(1300); check(await ok(f'!G.bump[{i}]'), tag + 'и возвращается')
                    while await ev('G.B.left && !G.won'): p = await cells('[last(G.B.list[Arr.free(G.B)[0]])]'); await drag(p)
                else:
                    for i in range(await ev('G.M.sol.length')):
                        d = await ev(f'Maze.D[G.M.sol[{i}]]'); x, y = w * .4, h * .5; await drag([(x, y), (x + d[0] * 15, y + d[1] * 15), (x + d[0] * 40, y + d[1] * 40)]); await ok(f'G.way.length === {i + 1}'); await f.wait_for_function('() => __ev("!G.run")')
                        if i == 0: check(await ev('G.way.length') == 1 and await ev('done()') > 1, tag + 'взмах катит шарик и красит'); await tap('#tool-undo'); check(await ok('G.way.length + done() === 1'), tag + 'отмена'); await drag([(x, y), (x + d[0] * 40, y + d[1] * 40)]); await ok('G.way.length === 1'); await f.wait_for_function('() => __ev("!G.run")')
                        if i == 0:      # 7.3: один палец — один ход, шарик встаёт у стены ровно, без отскока
                            for back in (-1, 0): await tap('#tool-undo'); await ok('G.way.length === 0'); s = d if back else [d[1], d[0]]; await drag([(x, y), (x + d[0] * 45, y + d[1] * 45), (x + d[0] * 45 + s[0] * back * 60 + (0 if back else s[0] * 45), y + d[1] * 45 + s[1] * back * 60 + (0 if back else s[1] * 45))]); await wait(450); check(await ev('G.way.length') == 1, tag + ('палец вернулся' if back else 'палец ушёл вбок') + ' — ход всё равно один', await ev('G.way.length'))
                await f.wait_for_selector('#ov-over.open', timeout=12000); check(await ev('K.data.lvl') == 1 and await f.locator('#o-t').inner_text() == 'Уровень пройден!', tag + 'уровень пройден пальцем'); await wait(300)
                # дальше, подсказка, сохранение, «Назад», продолжение
                await tap('#btn-again'); await wait(200); check(await ok('K.args.n === 2'), tag + '«Дальше» — уровень 2'); await ev("K.play('level', { n: 40 }); 1"); await wait(150); await tap('#tool-hint'); await wait(300); check(await ok('G.hints === 1'), tag + 'подсказка считается')
                if app == 'paintmaze': await pg.keyboard.press({'R': 'ArrowRight', 'L': 'ArrowLeft', 'U': 'ArrowUp', 'D': 'ArrowDown'}[await ev('G.guide[0]')]); await f.wait_for_function('() => __ev("!G.run")'); check(await ok('G.way.length === 1') and await ev('G.guide.length') == 2, tag + 'клавиша по подсказке')
                elif app == 'arrows': check(await ev('Arr.block(G.B, G.tip)') == -1, tag + 'подсказка верна'); await pg.keyboard.press('Space'); await pg.keyboard.press('Space'); check(await ok('G.gone.length === 1'), tag + 'клавиши выпускают стрелку')
                elif app == 'onefill': n = await ev('G.p.length'); q = await ev("(() => { const d = G.B.nb[head()].find(c => !G.p.includes(c)) - head(); return { 1: 'ArrowRight', [-1]: 'ArrowLeft', [G.B.w]: 'ArrowDown', [-G.B.w]: 'ArrowUp' }[d]; })()"); await pg.keyboard.press(q); check(await ok(f'G.p.length === {n + 1}'), tag + 'клавиши ведут линию')
                else:
                    await ev('G.cx = -1; 1'); await pg.keyboard.press('Space'); i = await ev('G.F.dot[G.cx]'); await pg.keyboard.press('Space'); q = await ev("G.F.sol[0].slice(0, 2).join()"); d = [int(v) for v in q.split(',')]; await pg.keyboard.press({1: 'ArrowRight', -1: 'ArrowLeft'}.get(d[1] - d[0], 'ArrowDown' if d[1] > d[0] else 'ArrowUp')); await pg.keyboard.press('Space'); check(await ev('G.L[0].length') == 2 and i == 0, tag + 'клавиши ведут линию', await ev('G.L[0].length'))
                state = await ev('JSON.stringify(K.o.save())'); await pg.go_back(); check(await ok("!!document.querySelector('#ov-pause.open')"), tag + '«Назад» — пауза'); await pg.go_back(); check(await ok("K.scr === 'levels'"), tag + 'потом уровни'); await pg.go_back(); check(await ok("K.scr === 'menu'") and await f.is_visible('#btn-continue'), tag + 'потом меню с «Продолжить»')
                await pg.reload(); await pg.wait_for_selector('.last, .blank'); await wait(500); f = None if await pg.evaluate('appOpen()') else await T.launch(pg, app)
                while not f: await wait(100); f = next((q for q in pg.frames if f'/apps/{app}/' in q.url), None)
                await f.wait_for_selector('#btn-continue:not([hidden])'); await wait(700); await tap('#btn-continue'); await wait(200); check(await ok("K.scr === 'game'") and await ev('JSON.stringify(K.o.save())') == state and await ev('K.args.n') == 40, tag + 'партия продолжилась', [state[:80], (await ev('JSON.stringify(K.o.save())'))[:80]])
                # испорченное сохранение
                await ev(f"K.menu(); localStorage.setItem('{app}_save', JSON.stringify({{ v: 1, mode: 'level', args: {{ n: 40 }}, s: {{ p: [5, 900], L: [[1, 70]], gone: [999], hp: 9, way: 'RQ' }} }})); K.resume(); 1"); check(await ev("K.scr === 'menu'") and not await ev(f"!!localStorage.getItem('{app}_save')"), tag + 'испорченное сохранение — меню')
                await ev(f"localStorage.setItem('{app}_save', JSON.stringify({{ v: 1, mode: 'level', args: {{ n: 4000 }}, s: {{}} }})); K.resume(); 1"); check(await ev("K.scr === 'menu'"), tag + 'несуществующий уровень — меню')
                # поле помещается на всех размерах уровней; подписи и кнопки целы
                bad = await ev("(() => { const bad = []; for (let n = 1; n <= LEVELS.length; n += 7) { K.play('level', { n }); const B = G.B || G.M || { w: G.F.N, h: G.F.N }, A = K.A; if (X < A.x - .5 || Y < A.y - .5 || X + S * B.w > A.x + A.w + .5 || Y + S * B.h > A.y + A.h + .5 || S < 15) bad.push([n, S]); } return bad; })()"); check(not bad, tag + 'поле целиком на экране', bad)
                r = await ev("[...document.querySelectorAll('.g-tools button, #btn-pause')].map(e => e.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44 || r.right > innerWidth || r.bottom > innerHeight).length"); check(r == 0, tag + 'кнопки в игре не меньше 44', r)
                # гонка: одно зерно — одно задание; три решения — конец; подсказок нет
                r = await ev("""(async () => { const out = []; for (let q = 0; q < 2; q++) { K.play('duel', { seed: 77 }); out.push(G.set.join()); } K.play('duel', { seed: 78 }); out.push(G.set.join()); return out; })()"""); check(r[0] == r[1] != r[2], tag + 'гонка: одинаковое зерно — одинаковые поля', r)
                await ev("window.__done = 0; window.__race = K.finish; K.finish = () => { __done++; K.on = false; }; K.play('duel', { seed: 5 }); K.race = { sess: { leave() {} }, over: true }; 1"); await tap('#tool-hint'); check(await ev('G.hints') == 0, tag + 'в гонке подсказок нет')
                for i in range(3):
                    await ev(SOLVE[app]); await f.wait_for_function(f'() => __ev("K.pts") === {i + 1}', timeout=12000)
                    if i < 2: await f.wait_for_function('() => __ev("!G.won")', timeout=12000)
                await wait(1000); check(await ev('__done') == 1, tag + 'гонка: три поля — финиш один раз', await ev('__done')); await ev('K.race = null; K.finish = __race; K.menu(); 1')
                if app == 'arrows':
                    await ev("K.play('level', { n: 30 }); 1"); await ev("for (let q = 0; q < 3; q++) { const i = G.B.list.findIndex((a, i) => !G.bump[i] && Arr.block(G.B, i) >= 0); fire(i); } 1"); await f.wait_for_selector('#ov-over.open', timeout=12000); check(await f.locator('#o-t').inner_text() == 'Жизни кончились' and await ev('K.data.lvl') == 1, tag + 'три ошибки — проигрыш, уровень не засчитан')
                # лучший результат: звёзды не ухудшаются
                await ev(f"K.play('level', {{ n: 2 }}); {SOLVE[app]}"); await f.wait_for_selector('#ov-over.open', timeout=12000); check(await ev('K.data.star[2]') == 3 and await ev('K.data.lvl') == 2, tag + 'без подсказок — три звезды'); await ev(f"K.play('level', {{ n: 2 }}); G.hints = 2; {SOLVE[app]}"); await f.wait_for_selector('#ov-over.open', timeout=12000); check(await f.locator('#o-big').inner_text() == '★☆☆' and await ev('K.data.star[2]') == 3, tag + 'с подсказками звёзд меньше, лучший результат остаётся')
                # обе графики и четыре темы рисуются
                await ev("K.play('level', { n: 45 }); 1")
                for art in ('neon', 'original'):
                    for th in ('light', 'dark', 'warm', 'neon'): await ev(f"KuTheme.setArt('{art}'); KuTheme.set('{th}'); 1"); await wait(60)
                await pg.evaluate("KuTheme.set('light'); 1")
            except Exception as e: check(False, tag + 'прервано', repr(e)[:400])
            check(not pg.errs, tag + 'без ошибок', pg.errs[:3])
            if await pg.evaluate('appOpen()'): await pg.evaluate('closeApp()'); await wait(300)
        await c.close()
    if only in (None, '390'):
        for app in apps: await race(b, app)


async def race(b, app):
    """Настоящая гонка двоих через временную базу: поля одинаковые, счёт виден сопернику, третье решение — победа."""
    tag = f'{app} по сети: '; E = lambda f, s: f.evaluate('s => __ev(s)', s); P = []
    try:
        for size, name in (((360, 640), 'Айдай'), ((1280, 800), 'Тимур')):
            c = await T.context(b, size); pg = await T.home(c); await T.register(pg, name); f = await T.launch(pg, app); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000); P.append((c, pg, f))
        (c1, p1, f1), (c2, p2, f2) = P; await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
        for _ in range(60):
            code = T.sql(f"select id from private.rooms where game = '{app}'")
            if code: break
            await p1.wait_for_timeout(200)
        await f2.click('#btn-net'); await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click()
        for f in (f1, f2): await f.wait_for_function("() => __ev('!!K.race && K.on && !K.wait')", timeout=30000)
        T.check(await E(f1, 'G.set.join()') == await E(f2, 'G.set.join()'), tag + 'у обоих одни и те же поля')
        await E(f1, SOLVE[app]); await f2.wait_for_function("() => document.getElementById('f-b').textContent === '1'", timeout=15000); T.check(True, tag + 'соперник видит счёт')
        for i in (2, 3): await f1.wait_for_function("() => __ev('!G.won')", timeout=12000); await E(f1, SOLVE[app]); await f1.wait_for_function(f"() => __ev('K.pts') === {i}", timeout=12000)
        for f, t in ((f1, 'Победа!'), (f2, 'Поражение')): await f.wait_for_selector('#ov-over.open', timeout=20000); T.check(await f.inner_text('#o-t') == t, tag + t, await f.inner_text('#o-t'))
        for q in P: T.check(not q[1].errs, tag + 'без ошибок', q[1].errs[:3])
    except Exception as e: T.check(False, tag + 'прервано', repr(e)[:400])
    for q in P: await q[0].close()
