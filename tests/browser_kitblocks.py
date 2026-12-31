"""Группа kitblocks для browser_test.py: «Сыпучий песок», «Деревянные блоки», «Побег» — палец, клавиши, итог, сохранение, «Назад», рекорд, гонка. SCREEN=390 — один экран, SHOTS — папка для снимков."""
import __main__ as T, os

SCREENS = ((390, 844), (360, 640), (844, 390), (1280, 800))


async def t_kitblocks(b):
    check, sql = T.check, T.sql; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for i in ('sand', 'woodblock', 'escape'): sql(f"insert into private.access_rules values ('{i}', true, true) on conflict do nothing")
    for (w, h) in SCREENS:
        if only and str(w) != only: continue
        c = await T.context(b, (w, h)); pg = await T.home(c); cdp = await c.new_cdp_session(pg); touch = w < 1000
        for name, fn in (('sand', sand), ('woodblock', wood), ('escape', escape)):
            if not T.want(name): continue
            f = await T.launch(pg, name); await pg.wait_for_timeout(400); tag = f'{name} {w}×{h}: '; ev = lambda s, f=f: f.evaluate('s => { const r = __ev(s); return r === undefined ? null : r; }', s); fr = await (await f.frame_element()).bounding_box()

            async def drag(a, z, steps=8, wait=0, hold=False):
                """Вести палец (на большом экране — мышь) из a в z; координаты — внутри игры."""
                p = lambda k: (fr['x'] + a[0] + (z[0] - a[0]) * k / steps, fr['y'] + a[1] + (z[1] - a[1]) * k / steps)
                if touch:
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [dict(zip('xy', p(0)))]})
                    for k in range(1, steps + 1):
                        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [dict(zip('xy', p(k)))]})
                        if wait: await pg.wait_for_timeout(wait)
                    if hold: return
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                else:
                    await pg.mouse.move(*p(0)); await pg.mouse.down()
                    for k in range(1, steps + 1):
                        await pg.mouse.move(*p(k))
                        if wait: await pg.wait_for_timeout(wait)
                    if hold: return
                    await pg.mouse.up()

            async def up(): await (cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}) if touch else pg.mouse.up())

            async def fit(where):
                if where in ('пауза', 'итог'): await pg.wait_for_timeout(350)              # окно ещё раскрывается
                r = await ev("(() => { const see = [...document.querySelectorAll('button, .g-pill, .m-head h1')].filter(e => e.checkVisibility() && !e.closest('.lv-list') && e.getClientRects().length), b = e => e.getBoundingClientRect(); return [see.filter(e => b(e).right > innerWidth + 1 || b(e).left < -1 || e.scrollWidth > e.clientWidth + 1).map(e => e.outerHTML.slice(0, 90)), see.filter(e => e.tagName === 'BUTTON' && (b(e).height < 43.5 || b(e).width < 43.5)).map(e => e.outerHTML.slice(0, 90)), see.filter(e => b(e).left < 64 && b(e).top < 64 && !e.closest('.ku-overlay')).map(e => e.outerHTML.slice(0, 90))]; })()"); check(r == [[], [], []], tag + where + ': кнопки видны, под палец, угол «←» свободен', r)
            async def shot(n):
                if shots: await pg.screenshot(path=f'{shots}/{name}-{n}-{w}.png')
            async def back(n=1):
                for _ in range(n): await ev('kuBack()'); await pg.wait_for_timeout(80)
            await ev("window.__fin = []; KuArcade.finish = (...a) => { __fin.push(a); }"); await fit('меню'); await shot('menu')
            for th, art in (('light', 'original'), ('warm', 'neon'), ('dark', 'original'), ('neon', 'neon'), ('light', 'original')): await ev(f"KuTheme.set('{th}'); KuTheme.setArt('{art}')"); await pg.wait_for_timeout(90)
            await f.click('#btn-rules'); check(await f.is_visible('#ov-rules'), tag + 'правила открываются'); await back(); check(not await f.is_visible('#ov-rules'), tag + '«Назад» закрывает правила')
            await fn(pg, f, ev, tag, check, drag, up, fit, shot, back)
            await ev('K.menu()'); check(await ev('kuBack()') is False, tag + '«Назад» с меню закрывает игру'); check(not pg.errs, tag + 'без ошибок', pg.errs[:2]); pg.errs.clear(); await pg.go_back(); await pg.wait_for_timeout(300)
        await c.close()
    if (not only or only == '390'): await race(b)


async def pause_and_resume(pg, f, ev, tag, check, fit, back, state):
    """Пауза, выход, «Продолжить» — та же партия; испорченное сохранение не ломает игру."""
    was = await ev(state); await back(); check(await f.is_visible('#ov-pause'), tag + '«Назад» ставит паузу'); await fit('пауза'); await f.click('#btn-quit'); await pg.wait_for_timeout(120)
    await ev("K.scr !== 'menu' && K.menu()"); check(await f.is_visible('#btn-continue'), tag + 'в меню есть «Продолжить»'); await fit('меню с продолжением'); await f.click('#btn-continue'); await pg.wait_for_timeout(60); now = await ev(state); check(now == was and was, tag + 'партия продолжается', [was, now])
    await ev("K.menu(); (() => { const k = K.o.id + '_save', s = JSON.parse(localStorage[k]); s.s = { b: 1, g: 'zz', log: [[0, 9, 9]] }; localStorage[k] = JSON.stringify(s); K.resume(); })()"); check(await ev('K.scr') == 'menu' and not await f.is_visible('#btn-continue'), tag + 'испорченное сохранение — просто меню')


async def sand(pg, f, ev, tag, check, drag, up, fit, shot, back):
    inside = "F.x >= 0 && F.x + F.w <= K.A.W && F.y >= K.A.y && F.y + F.h <= K.A.H && F.y + F.h > K.A.H * .6"
    await f.click('#btn-play'); await pg.wait_for_function("1"); await f.wait_for_function("__ev('S && S.cur && S.cur.y > -4')", timeout=8000); check(await ev(inside), tag + 'поле целиком на экране'); await fit('игра')
    mid = await ev('[F.x + F.w / 2, F.y + F.h * .5]'); x0 = await ev('S.cur.x'); await drag(mid, (mid[0] - 60, mid[1] + 3), wait=12); x1 = await ev('S.cur.x'); check(x1 < x0 and await ev('S.pieces') == 0, tag + 'палец ведёт фигуру влево', [x0, x1])
    s0 = await ev('JSON.stringify(S.cur.c)'); await ev('S.cur.c = Sand.SHAPES[2].map(q => q.slice())'); s0 = await ev('S.cur.c.join()'); await drag(mid, mid, 1); check(await ev('S.cur.c.join()') != s0, tag + 'нажатие поворачивает')
    await drag((mid[0], mid[1] - 40), (mid[0], mid[1] + 90), 5); await f.wait_for_function("__ev('S.pieces') === 1", timeout=4000); check(True, tag + 'взмах вниз сбрасывает'); await pg.wait_for_timeout(350); await shot('land')
    await f.wait_for_function("__ev('S.cur && S.cur.y > -2')"); x0 = await ev('S.cur.x'); await pg.keyboard.down('ArrowRight'); await pg.wait_for_timeout(250); await pg.keyboard.up('ArrowRight'); x1 = await ev('S.cur.x'); await pg.wait_for_timeout(120); check(x1 > x0 + 8 and await ev('S.cur.x - ' + str(x1)) <= 3, tag + 'стрелка ведёт и отпускает', [x0, x1]); await pg.keyboard.press('Space'); await f.wait_for_function("__ev('S.pieces') === 2", timeout=4000); check(await ev('S.score') == 10, tag + 'пробел сбрасывает, счёт за фигуру')
    await pause_and_resume(pg, f, ev, tag, check, fit, back, 'S.pieces + ":" + S.score + ":" + S.nxt.col + ":" + [...S.g].filter(Boolean).length')
    await f.click('#btn-play'); await ev("(() => { S.cur.y = 0; for (let y = 120; y < 140; y++) for (let x = 0; x < 80; x++) S.g[y * 80 + x] = (y < 130 ? 1 : 2) << 3 | (x + y) % 8; for (let y = 120; y < 130; y++) S.g[y * 80 + 40] = 24; S.awake = S.moved = true; })()"); await f.wait_for_function("__ev('S.flash')", timeout=3000); await pg.wait_for_timeout(120); await shot('flash'); await f.wait_for_function("__ev('S.score') > 150", timeout=4000); await pg.wait_for_timeout(200); await shot('clear'); check('210' in await f.inner_text('#p-b') or await ev('S.score') >= 200, tag + 'полоса исчезла и дала очки', await f.inner_text('#p-b'))
    await ev("(() => { for (let y = 12; y < 140; y++) for (let x = 0; x < 80; x++) S.g[y * 80 + x] = (1 + (x / 8 | 0) % 3) << 3 | (x * y) % 8; S.score = 321; Sand.drop(S); })()"); await f.wait_for_selector('#ov-over.open', timeout=6000); fin = await ev('__fin'); check(len(fin) == 1 and fin[0][0] == 'done' and fin[0][1]['score'] >= 321, tag + 'песок до верха — конец, ровно один итог', fin); await fit('итог'); await shot('over')
    check(await ev("JSON.parse(localStorage.sand_data).best.play") >= 321 and await ev('localStorage.sand_save') is None, tag + 'рекорд записан, сохранение убрано'); await back(); check(await ev('K.scr') == 'menu' and 'рекорд' in await f.inner_text('#btn-play'), tag + 'рекорд виден в меню')


async def wood(pg, f, ev, tag, check, drag, up, fit, shot, back):
    await f.click('#btn-play'); await pg.wait_for_timeout(450); check(await ev("(() => { const m = spr.f * B.c, l = slots.at(-1), a = [B.x - m, B.y - m, B.x + 9 * B.c + m, B.y + 9 * B.c + m]; return a[0] >= 0 && a[1] >= K.A.y - 1 && a[2] <= K.A.x + K.A.w && a[3] <= K.A.y + K.A.h && l.x + l.w <= K.A.w + 1 && l.y + l.h <= K.A.y + K.A.h + 1; })()"), tag + 'доска и фигуры целиком на экране'); await fit('игра')
    # фигуру ведут туда, где её угол окажется над клетками (0,0), (6,6) — в том числе в самый низ доски
    async def put(i, cx, cy, hold=False):
        a = await ev(f"(() => {{ const r = rest({i}), s = SHAPES[S.tray[{i}]]; return [r.x + s.w * r.c / 2, r.y + s.h * r.c / 2]; }})()"); z = await ev(f"(() => {{ const s = SHAPES[S.tray[{i}]], tx = B.x + {cx} * B.c, ty = B.y + {cy} * B.c, d = {{ i: {i}, x: tx + s.w * B.c / 2, y: 0, mouse: {'false' if touch(pg) else 'true'} }}; for (d.y = 0; d.y < K.A.H && goal(d).y < ty; d.y++); return [d.x, d.y]; }})()"); await drag(a, z, 10, 12, hold)
    await ev("S.tray = [Wood.SHAPES.find(s => s.c.join() === '0,0,1,0,2,0').id, Wood.SHAPES.find(s => s.n === 9).id, 0]; S.b.fill(0); refresh()"); await put(0, 0, 0, True); await pg.wait_for_timeout(150); await shot('drag'); check(await ev("(a => a && a.x + ':' + a.y)(aim())") == '0:0', tag + 'тень показывает место'); await up(); check(await ev('S.b.slice(0, 4).map(v => v ? 1 : 0).join("")') == '1110' and await ev('S.score') == 3, tag + 'фигура встала')
    await put(1, 6, 6); check(await ev('S.units') == 1 and await ev('S.b.slice(27).every(v => !v)') and await ev('S.score') == 3 + 27, tag + 'дотянулись до нижнего угла, квадрат 3×3 исчез', await ev('[S.units, S.score]')); await pg.wait_for_timeout(160); await shot('clear')
    await f.click('#tool-undo'); check(await ev('S.score') == 3 and await ev('S.tray[1]') is not None, tag + 'отмена вернула ход'); await f.click('#tool-undo'); check(await ev('S.score') == 3, tag + 'вторая отмена подряд не работает')
    a = await ev("(r => [r.x + 5, r.y + 5])(rest(1))"); await drag(a, (a[0] + 3, a[1] + 3), 3); check(await ev('S.tray[1] != null && S.score') == 3, tag + 'мимо доски — фигура возвращается')
    await pg.keyboard.press('Digit3'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowDown'); await pg.wait_for_timeout(80); await shot('keys'); await pg.keyboard.press('Enter'); check(await ev('S.tray[2]') is None and await ev('S.score') == 4, tag + 'с клавиатуры ставится'); await pg.keyboard.press('Tab'); check(await ev('kb && kb.i') == 1, tag + 'Tab выбирает оставшуюся')
    await pause_and_resume(pg, f, ev, tag, check, fit, back, 'S.b.join("") + S.tray.join() + S.score + ":" + S.seed + ":" + S.i')
    await f.click('#btn-play'); await ev("S.b = S.b.map((_, i) => (i % 9 + (i / 9 | 0)) % 2 ? 0 : 2); S.b[0] = 0; S.b[1] = 0; S.score = 250; S.tray = [Wood.SHAPES.find(s => s.c.join() === '0,0,1,0').id, 9, 9]; refresh(); place(0, 0, 0)"); await pg.wait_for_timeout(700); await shot('stuck'); await f.wait_for_selector('#ov-over.open', timeout=6000); fin = await ev('__fin'); check(len(fin) == 1 and fin[0][0] == 'done' and fin[0][1]['score'] == 252, tag + 'не помещается — конец, ровно один итог', fin); await fit('итог'); await shot('over')
    check(await ev("JSON.parse(localStorage.woodblock_data).best.play") == 252, tag + 'рекорд записан'); await back(); check('252' in await f.inner_text('#btn-play'), tag + 'рекорд виден в меню')


def touch(pg): return pg.viewport_size['width'] < 1000


async def escape(pg, f, ev, tag, check, drag, up, fit, shot, back):
    await f.click('#btn-level'); await pg.wait_for_timeout(700); check(await ev("B.x >= 0 && B.y >= K.A.y && B.x + 6 * B.c <= K.A.w && B.y + 6 * B.c <= K.A.y + K.A.h && B.c >= 44") and await ev('K.args.n') == 1, tag + 'стоянка целиком на экране, первый уровень'); await fit('игра'); await shot('game')
    async def slide(i, to, over=0):
        a, z = await ev(f"(() => {{ const c = S.cars[{i}], m = (c.k + .5) * B.c, q = p => (p + c.l / 2) * B.c, r = p => c.v ? [B.x + m, B.y + q(p)] : [B.x + q(p), B.y + m]; return [r(S.pos[{i}]), r({to} + {over})]; }})()"); await drag(a, z, 8, 14)
    run = await ev('Park.solve(S.cars, S.pos)'); i, to = run[0]; frm = await ev(f'S.pos[{i}]'); await slide(i, to, .3 if to > frm else -.3); await pg.wait_for_timeout(350); check(await ev(f'S.log.length === 1 && Park.valid(S.cars, S.pos) && Math.abs(S.vis[{i}] - S.pos[{i}]) < .02'), tag + 'машина едет за пальцем и встаёт в клетку', await ev('JSON.stringify([S.log, S.vis])')); at = await ev(f'S.pos[{i}]'); check(await ev('S.log[0][2]') == at and '1' in await f.inner_text('#p-b'), tag + 'ход посчитан')
    await slide(i, -9 if at > frm else 9); await pg.wait_for_timeout(300); check(await ev(f"(([a, b]) => S.pos[{i}] === a || S.pos[{i}] === b)(Park.range(S.cars, S.pos, {i})) && Park.valid(S.cars, S.pos)"), tag + 'сквозь соседей и стену не едет')
    await f.click('#tool-again'); check(await ev('S.log.length') == 0, tag + '«Заново»'); await slide(i, to); await pg.wait_for_timeout(200); await f.click('#tool-undo'); check(await ev('S.log.length === 0 && S.pos.every((p, i) => p === S.cars[i].p)'), tag + '«Отменить»')
    await f.click('#tool-hint'); check(await ev('[S.hint.i, S.hint.to].join()') == f'{i},{to}', tag + 'подсказка — верный ход'); await pg.wait_for_timeout(120); await shot('hint'); await slide(i, to); await pg.wait_for_timeout(200)
    await pause_and_resume(pg, f, ev, tag, check, fit, back, 'S.pos.join() + ":" + S.log.length + ":" + S.used + ":" + K.args.n')
    # тот же уровень с начала, без подсказок: последний ход — палец
    await f.click('#btn-level'); await pg.wait_for_timeout(600); run = await ev('Park.solve(S.cars, S.pos)')
    for i, to in run[:-1]: await slide(i, to); await pg.wait_for_timeout(120)
    check(await ev('Park.range(S.cars, S.pos, 0)[1]') == 4, tag + 'выезд свободен'); await slide(0, 4, .9); await pg.wait_for_timeout(260); await shot('exit'); await f.wait_for_selector('#ov-over.open', timeout=5000); fin = await ev('__fin'); check(len(fin) == 1 and fin[0][0] == 'win', tag + 'победа, ровно один итог', fin); check(await f.inner_text('#o-big') == '★★★', tag + 'три звезды за наименьшее число ходов', await f.inner_text('#o-big')); await fit('итог')
    await f.click('#btn-again'); await pg.wait_for_timeout(300); check(await ev('K.args.n') == 2, tag + '«Дальше» — второй уровень')
    # клавиши: решение второго уровня только стрелками
    run = await ev('Park.solve(S.cars, S.pos)')
    for i, to in run:
        for _ in range(14):
            if await ev('sel') == i: break
            await pg.keyboard.press('Tab')
        d = await ev(f'{to} - S.pos[{i}]'); v = await ev(f'S.cars[{i}].v')
        for _ in range(abs(d)): await pg.keyboard.press(('ArrowDown' if d > 0 else 'ArrowUp') if v else ('ArrowRight' if d > 0 else 'ArrowLeft'))
    await f.wait_for_selector('#ov-over.open', timeout=5000); check(await ev('__fin.length') == 2 and await f.inner_text('#o-big') == '★★★', tag + 'решается одними клавишами'); await back(); check(await ev('K.scr') == 'levels' and '2 из' in await f.inner_text('#lv-n'), tag + '«Назад» — к списку уровней', await f.inner_text('#lv-n')); await shot('levels')
    await ev("K.play('level', { n: 120 })"); await pg.wait_for_timeout(700); await shot('hard'); t = await ev("(() => { const t = performance.now(); hint(); return performance.now() - t; })()"); check(t < 1500 and await ev('!!S.hint'), tag + 'подсказка на самом трудном уровне', t)
    await ev('K.menu()'); await f.click('#btn-levels'); await back(); check(await ev('K.scr') == 'menu', tag + 'из списка — в меню')


async def race(b):
    """Гонка вдвоём: одинаковое задание, счёт соперника, общий итог."""
    for name in filter(T.want, ('sand', 'woodblock', 'escape')):
        P = []; tag = f'Гонка {name}: '
        for size, who in (((390, 844), 'Айдай'), ((1280, 800), 'Тимур')): c = await T.context(b, size); pg = await T.home(c); await T.register(pg, who); P.append((c, pg, await T.launch(pg, name)))
        (_, p1, f1), (_, p2, f2) = P; E = lambda f, s: f.evaluate('s => { const r = __ev(s); return r === undefined ? null : r; }', s); await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
        for _ in range(40):
            code = T.sql(f"select id from private.rooms where game = '{name}'")
            if code: break
            await p1.wait_for_timeout(200)
        await f2.click('#btn-net'); await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click()
        for f in (f1, f2): await f.wait_for_function("__ev('K.mode === \"duel\" && K.on && !K.wait && !!K.race && K.race.dl > 0')", timeout=20000)
        key = {'sand': '[S.nxt.c.join(), S.nxt.col, S.cur.col].join()', 'woodblock': 'S.seed + S.tray.join()', 'escape': 'S.list.map(q => q.map + q.flip).join()'}[name]; a = [await E(f, key) for f in (f1, f2)]; T.check(a[0] == a[1], tag + 'задание одинаковое', a)
        if name == 'escape':
            T.check(await E(f1, 'S.list.length === 3 && S.list.every(q => q.min >= 7 && q.min <= 12)'), tag + 'три нетрудных стоянки')
            for k in range(3):
                await E(f1, 'for (const m of Park.solve(S.cars, S.pos)) commit(...m)'); await f1.wait_for_function(f"__ev('S.done') === {k + 1}", timeout=5000)
                if not k: await f2.wait_for_function("document.getElementById('f-b').textContent === '1'", timeout=9000); T.check(True, tag + 'соперник видит счёт')
        elif name == 'woodblock':
            await E(f1, "(() => { const k = S.tray[0], q = Wood.anywhere(S.b, SHAPES[k]); place(0, ...q); })()"); n = await E(f1, 'S.score'); await f2.wait_for_function(f"document.getElementById('f-b').textContent === '{n}'", timeout=9000); T.check(True, tag + 'соперник видит счёт'); await E(f2, 'over()'); await E(f1, 'over()')
        else:
            await f1.wait_for_function("__ev('S.cur && S.cur.age > .3')", timeout=9000); await E(f1, 'Sand.drop(S)'); await f2.wait_for_function("+document.getElementById('f-b').textContent >= 5", timeout=9000); T.check(True, tag + 'соперник видит счёт')
            await E(f1, "S.score = 90; K.score(90); S.ev = [{ t: 'over' }]; events()"); T.check(await E(f1, 'K.on && S.score === 0 && !K.race.done && K.race.best === 90'), tag + 'после проигрыша — новая попытка, лучший счёт остаётся'); T.sql("update private.rooms set state = jsonb_set(state, '{dl}', to_jsonb((extract(epoch from now()) * 1000)::bigint)) where game = 'sand'")
        for f in (f1, f2): await f.wait_for_selector('#ov-over.open', timeout=20000)
        T.check([await f.inner_text('#o-t') for f in (f1, f2)] == ['Победа!', 'Поражение'], tag + 'итог у обоих', [await f.inner_text('#o-t') + await f.inner_text('#o-big') for f in (f1, f2)])
        for c, pg, f in P: T.check(not pg.errs, tag + 'без ошибок', pg.errs[:2]); await c.close()
