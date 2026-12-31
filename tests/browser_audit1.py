"""Группа audit1 для browser_test.py: разбор 11 аркад — два пальца, пауза с зажатым пальцем, поворот, «Назад», заново, инструкции."""
import __main__ as T, json, os, pathlib

START = {   # запуск партии; «идёт» — партия не стоит; пауза — открытое окно
    'tetris': "startClassic('marathon')", 'snake': "UI.start({mode:'classic',speed:3,maze:0})", 'breakout': 'startEndless()', 'bounce': 'startLevel(0)', 'pacman': "startGame('classic')",
    'flappy': "startRun('classic'); begin(performance.now())", 'dino': "startGame('classic',{go:true})", 'pong': 'startSurvival()', 'basketball': 'startSurvival()', 'billiard': "dropSave(); startLocal('ai')",
}
APPS = [*START, 'kucraft']
GUIDES = pathlib.Path(__file__).resolve().parent.parent / 'shared/guides'


async def t_audit1(b):
    check, shots = T.check, os.environ.get('SHOTS')
    for app in filter(T.want, APPS):
        g = json.loads((GUIDES / f'{app}.json').read_text())
        ok = set(g) <= {'about', 'steps', 'tips'} and g['about'] and 3 <= len(g['steps']) <= 6 and len(g.get('tips', [])) <= 4 and all(set(s) <= {'icon', 'title', 'text', 'pc'} and s['icon'] and s['title'] and s['text'] for s in g['steps'])
        check(ok, f'{app}: инструкция заполнена')
        c = await T.context(b); pg = await T.home(c); f = await T.launch(pg, app); await pg.wait_for_timeout(300)
        ev = lambda e: f.evaluate('c => { const r = __ev(c); return typeof r === "object" && r && !Array.isArray(r) ? 1 : r; }', e)
        d = await c.new_cdp_session(pg); box = await (await f.frame_element()).bounding_box()

        async def fingers(kind, *pts):
            """Касание CDP: список точек, которые сейчас на экране (для touchEnd — оставшиеся)."""
            await d.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': box['x'] + x, 'y': box['y'] + y, 'id': i} for i, x, y in pts]}); await pg.wait_for_timeout(40)
        opened = "document.querySelectorAll('.ku-overlay.open, .overlay:not([hidden])').length"            # у тетриса окна свои
        if app in START:
            # поворот туда-обратно, сворачивание, «Назад», заново — без ошибок, и партия на паузе
            await ev(START[app] + '; 1'); await pg.wait_for_timeout(250)
            for w, h in ((844, 390), (390, 844)): await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(200)
            if app != 'billiard':
                await ev("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; 1"); await pg.wait_for_timeout(120)
                check(await ev(opened) == 1, f'{app}: свернули — игра на паузе', await ev(opened))
            for _ in range(3): await ev(START[app] + '; 1')
            await pg.wait_for_timeout(200); check(await ev(opened) == 0, f'{app}: заново три раза подряд — идёт одна партия, окон нет')
            if shots: await pg.screenshot(path=f'{shots}/{app}-390.png')
        if app == 'snake':
            await ev("window.__t = []; UI.turn = d => __t.push(d); 1")
            await fingers('touchStart', (0, 250, 500)); await ev("$('screen-game').dispatchEvent(new PointerEvent('pointerup', { pointerId: 999, bubbles: true })); 1"); await fingers('touchMove', (0, 250, 440)); await fingers('touchEnd')
            check(await ev('__t') == [0], 'snake: подняли другой палец — ведущий продолжает поворачивать', await ev('__t'))
        if app == 'tetris':
            await ev('startBlast(); 1'); await pg.wait_for_timeout(300)
            x, y = await ev("(() => { const r = document.querySelector('#blastTray .tray-slot').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()"); x2 = await ev("(() => { const r = document.querySelectorAll('#blastTray .tray-slot')[1].getBoundingClientRect(); return r.x + r.width / 2; })()")
            await fingers('touchStart', (0, x, y)); await fingers('touchMove', (0, x, y - 60)); check(await ev('blast.drag.idx') == 0, 'tetris: фигура Block Blast в руке')
            await ev("document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 999, bubbles: true })); 1"); check(await ev('!!blast.drag'), 'tetris: отмена чужого касания не роняет фигуру')
            await fingers('touchStart', (0, x, y - 60), (1, x2, y)); check(await ev('blast.drag && blast.drag.idx') == 0, 'tetris: второй палец не подменяет фигуру в руке')
            await fingers('touchEnd'); check(await ev('blast.drag') is None, 'tetris: пальцы убрали — рука пуста')
        if app == 'bounce':
            await ev("startLevel(0); W.won = true; levelWon(); 1"); await pg.wait_for_timeout(60); await ev('pause(); 1'); await pg.wait_for_timeout(60)
            check(await ev("$('win-level').textContent === lvTitle(0) && $('win-stats').children.length === 6"), 'bounce: «пауза» сразу после победы — окно итога уже заполнено', await ev("$('win-level').textContent"))
            await ev("$('win-next').click(); 1"); await pg.wait_for_timeout(1000); check(await ev(opened) == 0, 'bounce: следующий уровень — прежний итог не всплывает')
        if app == 'pong':
            await ev('startSurvival(); 1'); await pg.wait_for_timeout(200)
            await fingers('touchStart', (0, 200, 600)); await fingers('touchMove', (0, 210, 600)); a = await ev('S.world.pads[0].tx'); await ev('pause(); 1')
            await fingers('touchMove', (0, 330, 600)); await ev('resume(); S.hold = 0; 1'); await fingers('touchMove', (0, 331, 600)); z = await ev('S.world.pads[0].tx'); await fingers('touchEnd')
            check(abs(z - a) < 8, 'pong: палец сдвинули на паузе — ракетка не прыгает', (a, z))
        if app == 'basketball':
            await ev("startTimed(); G.queued = { ang: 60, power: .5 }; 1"); await pg.wait_for_timeout(120); check(await ev('G.shots === 1 && !G.ready'), 'basketball: первый мяч летит')
            await fingers('touchStart', (0, 200, 400)); await fingers('touchMove', (0, 150, 480)); await pg.wait_for_timeout(700); check(await ev('G.ready'), 'basketball: следующий мяч в руках')
            await fingers('touchMove', (0, 120, 520)); await fingers('touchEnd'); await pg.wait_for_timeout(100); check(await ev('G.shots') == 2, 'basketball: потянули чуть раньше, чем мяч в руках, — бросок не потерян', await ev('G.shots'))
        check(not pg.errs, f'{app}: без ошибок', pg.errs[:2]); await c.close()
