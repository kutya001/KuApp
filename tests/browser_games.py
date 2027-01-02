"""Проверки игр в браузере: управление поверх поля, итог партии, кнопка «Тема».
   Запускаются из browser_test.py (группы controls, finish, theme); помощники — оттуда же."""
import json, os, sys

T = sys.modules['__main__']                                             # browser_test.py уже запущен: второй раз не импортируем
SIZES = [(390, 844), (360, 640), (844, 390), (1280, 800)]
sizes = lambda: [s for s in SIZES if s in T.SIZES4]


class Fingers:
    """Настоящие касания через CDP: можно держать несколько пальцев сразу."""
    def __init__(self, pg): self.pg, self.on, self.cdp = pg, {}, None

    async def send(self, kind):
        self.cdp = self.cdp or await self.pg.context.new_cdp_session(self.pg)
        await self.cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in self.on.items()]})

    async def down(self, i, at): self.on[i] = at; await self.send('touchStart')
    async def up(self, i): self.on.pop(i, None); await self.send('touchEnd')

    async def tap(self, at, ms=60):
        await self.down(9, at); await self.pg.wait_for_timeout(ms); await self.up(9)

    async def swipe(self, x, y, dx, dy):
        await self.down(9, (x, y))
        for k in range(1, 7): self.on[9] = (x + dx * k / 6, y + dy * k / 6); await self.send('touchMove'); await self.pg.wait_for_timeout(16)
        await self.up(9)


async def boxes(f, sel):
    """Видимые элементы: [слева, сверху, ширина, высота] в точках экрана."""
    return await f.evaluate("s => [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => [r.x, r.y, r.width, r.height])", sel)

mid = lambda b: (b[0] + b[2] / 2, b[1] + b[3] / 2)
hit = lambda a, b: a[0] < b[0] + b[2] - 1 and b[0] < a[0] + a[2] - 1 and a[1] < b[1] + b[3] - 1 and b[1] < a[1] + a[3] - 1


async def ready(b, app, size):
    c, pg, f, ev = await T.hooked(b, app, size)
    await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000)
    # подсказка «Удобнее играть…» и сообщения платформы временно лежат поверх игры — здесь проверяем саму игру
    await pg.add_style_tag(content='#toast,.toast,#turn-tip{display:none!important}')
    return c, pg, f, ev, Fingers(pg)


async def common(f, tag, size, sel, field, n):
    """Кнопки: сколько надо, от 44 точек, на экране, не друг на друге и не под «←» платформы; поле — во весь экран."""
    k = await boxes(f, sel); w, h = size
    T.check(len(k) == n and all(b[2] >= 44 and b[3] >= 44 for b in k), tag + f'кнопок {n}, каждая от 44 точек', k)
    T.check(all(b[0] >= 0 and b[1] >= 0 and b[0] + b[2] <= w and b[1] + b[3] <= h for b in k), tag + 'кнопки на экране', k)
    T.check(not any(hit(a, b) for i, a in enumerate(k) for b in k[i + 1:]) and not any(hit(b, [0, 0, 64, 64]) for b in k), tag + 'кнопки не мешают друг другу и «←»', k)
    if field:
        r = (await boxes(f, field))[0]; T.check(r[2] * r[3] >= w * h * .98, tag + 'поле во весь экран', round(r[2] * r[3] / w / h, 2))
    T.check(await f.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1'), tag + 'ничего не прокручивается')
    return k


async def t_controls(b):
    """Кнопки под большими пальцами поверх поля; важное под ними не прячется."""
    for size in sizes():
        w, h = size; touch = w < 1000; port = h > w; at = f'{w}×{h}: '
        # ── Bounce ──
        if T.want('bounce'):
            c, pg, f, ev, fg = await ready(b, 'bounce', size); tag = 'Bounce ' + at
            await ev('startLevel(0)'); await pg.wait_for_timeout(900)
            if touch:
                k = await common(f, tag, size, '#ctl .ku-fb', '#cv', 3); L, R, J = k
                T.check(L[0] < w * .5 < J[0] and R[0] < w * .5, tag + 'ходить — слева, прыжок — справа')
                x = await ev('W.x'); await fg.down(1, mid(R)); await pg.wait_for_timeout(600); x2 = await ev('W.x'); T.check(x2 > x, tag + 'вправо', [x, x2])
                y = await ev('W.y'); await fg.down(2, mid(J)); await pg.wait_for_timeout(220); y2 = await ev('W.y'); T.check(abs(y2 - y) > .01, tag + 'прыжок, не отпуская «вправо»', [y, y2])
                await fg.up(2); await fg.up(1); await pg.wait_for_timeout(1200)
                p = await ev('[(W.x - cam.x) * ts, (W.y - cam.y + padTop) * ts]'); T.check(not any(hit([p[0] - 14, p[1] - 14, 28, 28], q) for q in k), tag + 'мяч не под кнопками', p)
            T.check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

            # ── Змейка: «Кнопки», затем «Свайпы» ──
        if T.want('snake'):
            c, pg, f, ev, fg = await ready(b, 'snake', size); tag = 'Змейка ' + at
            T.check(await ev("P.settings.pad") is False, tag + 'сначала — свайпы')
            await ev("UI.start({ mode: 'classic', speed: 1, maze: 0 })"); T.check(await T.until(pg, ev, "UI.state === 'PLAYING'"), tag + 'старт')
            T.check(not await boxes(f, '#pad .ku-fb'), tag + 'со свайпами кнопок нет')
            if touch:
                d0 = await ev('UI.G.snakes[0].dir'); await fg.swipe(w * .55, h * .5, 0, 90 if d0 % 2 else 0) if d0 % 2 else await fg.swipe(w * .5, h * .5, 90, 0)
                await pg.wait_for_timeout(500); T.check(await ev('UI.G.snakes[0].dir') != d0 or await ev('UI.state') != 'PLAYING', tag + 'свайп поворачивает')
                await ev("P.settings.pad = true; UI.setPads(); UI.start({ mode: 'classic', speed: 1, maze: 0 })"); await T.until(pg, ev, "UI.state === 'PLAYING'"); await pg.wait_for_timeout(200)
                k = await common(f, tag, size, '#pad .ku-fb', None, 4); lf, rt, up, dn = k
                T.check(max(lf[0] + lf[2], rt[0] + rt[2]) < min(up[0], dn[0]), tag + '← → слева, ↑ ↓ справа')
                r = (await boxes(f, '#game-canvas, #cv, canvas'))[0]; T.check(not any(hit(r, q) for q in k), tag + 'кнопки не накрывают поле', [r, k])
                d0 = await ev('UI.G.snakes[0].dir'); await fg.tap(mid(dn if d0 % 2 else rt)); await pg.wait_for_timeout(500)
                T.check(await ev('UI.G.snakes[0].dir') == (2 if d0 % 2 else 1), tag + 'кнопка поворачивает', d0)
            T.check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

            # ── Pac-Man ──
        if T.want('pacman'):
            c, pg, f, ev, fg = await ready(b, 'pacman', size); tag = 'Pac-Man ' + at
            await ev("startGame('classic')"); T.check(await T.until(pg, ev, "game.phase === 'play'", 12000), tag + 'старт')
            if touch:
                k = await common(f, tag, size, '#pad .ku-fb', None, 4); lf, rt, up, dn = k
                T.check(max(lf[0] + lf[2], rt[0] + rt[2]) < min(up[0], dn[0]), tag + '← → слева, ↑ ↓ справа')
                r = (await boxes(f, 'canvas'))[0]; T.check(not any(hit(r, q) for q in k), tag + 'кнопки не накрывают лабиринт', [r, k])
                await fg.tap(mid(rt)); await pg.wait_for_timeout(300); x = await ev('game.pac.x'); await fg.tap(mid(lf)); await pg.wait_for_timeout(500)
                T.check(await ev('game.pac.x') < x, tag + 'кнопка ведёт героя'); x = await ev('game.pac.x')
                await fg.swipe(r[0] + r[2] / 2, r[1] + r[3] / 2, 90, 0); await pg.wait_for_timeout(450); T.check(await ev('game.pac.x') > x - 6, tag + 'свайп тоже работает', [x, await ev('game.pac.x')])
            T.check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

            # ── Дино ──
        if T.want('dino'):
            c, pg, f, ev, fg = await ready(b, 'dino', size); tag = 'Дино ' + at
            await ev("startGame('practice', { go: true })"); T.check(await T.until(pg, ev, "phase === 'run'"), tag + 'старт')
            if touch:
                k = await common(f, tag, size, '#zones b', '#cv', 2); dn, up = k
                T.check(dn[0] + dn[2] <= w / 2 <= up[0], tag + 'присед слева, прыжок справа')
                g = await ev('R.worldToCss(0, E.GROUND)[1]'); r = (await boxes(f, '#cv'))[0]
                if port: T.check(all(q[1] >= r[1] + g - 1 for q in k), tag + 'кнопки ниже дорожки', [g, k])
                await pg.wait_for_timeout(400); await fg.tap(mid(up)); T.check(await T.until(pg, ev, 'G.dino.jumping', 700), tag + 'прыжок')
                await T.until(pg, ev, '!G.dino.jumping'); await fg.down(1, mid(dn)); await pg.wait_for_timeout(200); T.check(await ev('G.dino.duck'), tag + 'присед, пока держат'); await fg.up(1)
            T.check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

            # ── Флаппи: экран любой, а мир один ──
        if T.want('flappy'):
            c, pg, f, ev, fg = await ready(b, 'flappy', size); tag = 'Флаппи ' + at
            await ev("startRun('classic')"); await pg.wait_for_timeout(300)
            r = (await boxes(f, '#cv'))[0]; T.check(r[2] >= w - 1 and r[3] >= h - 1, tag + 'поле во весь экран', r)
            v = await ev('({ w: View.viewW, h: View.viewH, x: View.birdSX, s: View.scale })')
            T.check(v['w'] >= 280 and v['h'] >= 640 - .5 and v['x'] > 40, tag + 'мир целиком: 640 в высоту и не меньше 280 в ширину', v)
            if port: T.check((v['h'] - 584) * v['s'] >= 90, tag + 'под полем — земля для пальца', v)
            # дальше 400 единиц перед птицей на любом экране ничего не видно
            far = await ev("(() => { const n = [], b = blit; const x = View.birdSX + 420; G.run.pipes.forEach(p => { p.x = G.run.x + 420 + p.i * 230; }); blit = (...a) => { if (a[1] === trunkPic(G.theme)) n.push(a[2]); return b(...a); }; draw(); blit = b; return n.length; })()")
            T.check(far == 0, tag + 'широкий экран не показывает трубы раньше', far)
            await ev("startRun('classic')"); await pg.wait_for_timeout(200)
            await (fg.tap((w * .7, h * .8)) if touch else pg.keyboard.press('Space')); await pg.wait_for_timeout(100)
            T.check(await ev("G.state === 'play' && G.run.flaps > 0"), tag + 'взмах касанием')
            T.check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()


# игра: [(что проверяем, как начать, как закончить, ожидаемый итог или None)]
MINES = "for (let k = 0; k < G.w * G.h && G.state === 'play'; k++) if (!G.B.mine[k] && G.open[k] !== 1) act('open', k)"
FINISH = {
    'rubezh': [('бой', "__rubezh.startLocal({map: 'quarter', mode: 'tdm', difficulty: 0, bots: 3}); setTimeout(() => { const m = __rubezh.session.match; m.over = true; m.winner = __rubezh.session.me().team }, 2000)", None, ('win', '*', False)),
               ('брошен', "__rubezh.startLocal({map: 'quarter', mode: 'tdm', difficulty: 0, bots: 3})", 'kuBack(); kuBack()', None)],
    'kidschool': [('победа', "startParty('ttt', 0)", "cur.ctl.win('win'); cur.ctl.win('win')", ('win', None, False)), ('поражение', "startParty('men', 1)", "cur.ctl.win('loss')", ('loss', None, False)), ('брошена', "startParty('pawns', 0)", "$('p-out').click()", None)],
    'spider': [('сошёлся', "play(Spider.start(1, Spider.shuffle()), 0)", "G.S.cols = [[12, 11, 10, 9, 8, 7, 6, 5, 4], [3, 2, 1, 0], ...Array.from({ length: 8 }, () => [])]; G.S.down = Array(10).fill(0); G.S.left = 0; G.S.done = Array.from({ length: 7 }, (_, k) => [1052 + k * 13]); act({ f: 1, i: 0, t: 0 }); act({ f: 1, i: 0, t: 0 })", ('win', 1299, False)),
               ('сдана', "play(Spider.start(2, Spider.shuffle()), 0); act({ deal: true })", "fresh(); document.querySelector('.ku-dialog .ku-btn').click()", ('loss', None, False)), ('брошена без ходов', "play(Spider.start(4, Spider.shuffle()), 0)", "fresh(); toMenu()", None)],
    'tetris': [('марафон', "startClassic('marathon')", "E.pieces = 30; E.score = 500; finishGame('over', 'blockout', true); finishGame('over', 'blockout', true)", ('done', 500, False)),
               ('спринт', "startClassic('sprint')", "E.pieces = 90; E.endTime = 65000; finishGame('won', 'lines', true)", ('win', 65000, True)),
               ('Blast', 'startBlast()', 'blast.score = 70; endBlast()', ('done', 70, False)),
               ('брошена', "startClassic('marathon')", 'E.pieces = 30; quitToMenu()', None)],
    'snake': [('классика', "UI.start({ mode: 'classic', speed: 3, maze: 0 })", 'UI.G.stepN = 50; UI.G.snakes[0].score = 40; UI.G.over = { r: "over" }; UI.onOver(); UI.saveResult("end")', ('done', 40, False)),
              ('брошена', "UI.start({ mode: 'classic', speed: 3, maze: 0 })", 'UI.G.stepN = 50; UI.quitGame()', None)],
    'breakout': [('уровень', 'startCampaign(0)', 'W.score = 900; ended = true; onClear()', ('win', 900, False)), ('проигрыш', 'startCampaign(1)', 'W.score = 300; ended = true; onOver()', ('loss', 300, False)),
                 ('забег', 'startEndless()', 'W.score = 700; endRun(false); endRun(false)', ('done', 700, False)), ('брошен', 'startEndless()', 'W.score = 700; endRun(false, true)', None)],
    'bounce': [('уровень', 'startLevel(0)', 'levelWon()', ('win', '*', False)), ('ноль очков', 'startLevel(0)', 'W.score = 0; gameOver()', None)],
    'pacman': [('партия', "startGame('classic')", 'game.score = 800; game.phase = "over"; showGameOver()', ('done', 800, False)), ('брошена', "startGame('classic')", 'game.score = 800; toMenu()', None)],
    'flappy': [('классика', "startRun('classic'); begin(performance.now())", 'G.run.score = 7; G.state = "dying"; showOver(); showOver()', ('done', 7, False)),
               ('испытание', "startRun('daily'); begin(performance.now())", 'G.run.score = 4; G.state = "dying"; showOver()', ('done', 4, False)),
               ('тренировка', "startRun('train'); begin(performance.now())", 'G.run.score = 9; finishTraining()', None), ('брошена', "startRun('classic'); begin(performance.now())", 'G.run.score = 7; toMenu()', None)],
    'dino': [('классика', "startGame('classic', { go: true })", None, ('done', '*', False))],
    'pong': [('матч', 'startMatch()', 'S.world.score.winner = 0; S.world.score.done = [[5, 2]]; onEnd(); onEnd()', ('win', None, False)), ('выживание', 'startSurvival()', 'S.world.score.pts[0] = 4; S.world.score.winner = 1; onEnd()', ('done', 4, False)),
             ('вдвоём', 'startDuo()', 'S.world.score.winner = 0; S.world.score.done = [[5, 2]]; onEnd()', None), ('стенка', "startDrill('wall')", 'S.world.d.points = 12; endDrill(); endDrill()', ('done', 12, False)), ('брошен', 'startMatch()', 'toMenu()', None)],
    'basketball': [('выживание', 'startSurvival()', 'G.score = 11; G.shots = 6; showResult(); showResult()', ('done', 11, False)), ('уровень', 'startCampaign(0)', 'G.shots = 3; G.endWin = true; showResult()', ('win', None, False))],
    'billiard': [('с компьютером', "startLocal('ai')", 'gameState.score1 = 8; finishGame(); showWin()', ('win', None, False)), ('вдвоём', 'startLocal(null)', 'gameState.score1 = 8; finishGame(); showWin()', None)],
    'blockblast': [('классика', "start('classic', 0, true)", 'S.score = 60; finish(false)', ('done', 60, False)), ('уровень', "start('adv', 2, true)", 'S.moves = 9; finish(true)', ('win', 9, True)), ('снова он же', "start('adv', 2, true)", 'S.moves = 8; finish(true)', ('done', 8, True))],
    'mathcross': [('классика', "start('classic', 1, 2, true)", 'S.t = 33; win()', ('win', 33, True)), ('с подсказкой', "start('classic', 1, 3, true)", 'S.hints--; win()', ('win', None, False))],
    '2048': [('классика', "startGame(4, 'classic')", "G.moves = 40; G.score = 300; endGame('over'); toMenu(); toMenu()", ('done', 300, False)), ('цель собрана', "startGame(4, 'hard')", "G.moves = 40; G.score = 900; G.won = true; endGame('over')", ('win', 900, False)),
             ('брошена', "startGame(4, 'classic')", "G.moves = 40; G.score = 300; finalizeCurrent('quit')", None)],
    'fifteen': [('сборка', "startGame(3, 'num')", 'G.moves = 30; win()', ('win', '*', True)), ('решение показали', "startGame(3, 'num')", 'G.shown = true; win()', None)],
    'sudoku': [('решено', "startNormal('classic', 0, false)", 'win()', ('win', '*', True)), ('вдвоём', "startDuelLocal('classic', 0)", 'G.duel.sc = [9, 4]; duelEnd()', None)],
    'minesweeper': [('поле', "startGame('easy')", 'act("open", 0);' + MINES, ('win', '*', True)), ('мина сразу', "startGame('easy')", 'act("open", 0); if (G.state === "play") act("open", [...G.B.mine].findIndex(m => m))', None)],
    'watersort': [('уровень', 'startLevel(1, true)', 'G.over = true; onWin()', ('win', '*', True)), ('снова он же', 'startLevel(1, true)', 'G.over = true; onWin()', ('done', '*', True))],
    'memory': [('классика', "beginGame(E.newGame({ mode: 'classic', pairs: 6, set: settings.set, rnd: Math.random }))", "G.moves = 9; G.over = true; G.result = 'win'; onOver(null)", ('win', 9, True)),
               ('вдвоём', "beginGame(E.newGame({ mode: 'duo', pairs: 6, set: settings.set, rnd: Math.random }))", "G.moves = 9; G.over = true; G.result = 'p1'; onOver(null)", None)],
    'snakepuzzle': [('уровень', 'startLevel(0, false)', 'showWin()', ('win', '*', True)), ('снова он же', 'startLevel(0, false)', 'showWin()', ('done', '*', True))],
    'tictac': [('с компьютером', "enterGame('c3', 'ai', 'easy')", 'cancelAI(); S.G.winner = S.aSym; finish(); finish()', ('win', None, False)), ('вдвоём', "enterGame('c3', '2p', 'easy')", 'S.G.winner = S.aSym; finish()', None)],
    'reversi': [('с компьютером', "startLocal('ai', {})", 'G.board.fill(G.my); G.over = true; recordResult(); recordResult()', ('win', None, False)), ('вдвоём', "startLocal('hot', {})", 'G.board.fill(1); G.over = true; recordResult()', None),
                ('брошена', "startLocal('ai', {})", 'recordResult(true)', None)],
    'wallrush': [('с компьютером', "mode = '1p'; hide('menu-main'); newGame()", 'finish(0)', ('win', '*', False)), ('проигрыш', 'newGame()', 'finish(1)', ('loss', None, False)), ('вдвоём', "mode = '2p'; newGame()", 'finish(0)', None)],
    'wordle': [('слово', 'startFree(5, true)', 'G.guesses = [G.target]; recordResult(true, false)', ('win', 1, True)), ('сдались', 'startFree(5, true)', 'G.guesses = [G.target]; recordResult(false, true)', None)],
    # на каркасе ku-game: K.finish одна на партию, гонки и игры вдвоём отдельно
    'chess': [('победа', "settings.coach = false; settings.color = 'w'; begin('ai')", "Brain.drop(); load(G, replay('e2e4 e7e5')); finish(1, 'mate')", ('win', None, False)), ('вдвоём', "begin('two')", "load(G, replay('e2e4 e7e5')); finish(1, 'mate')", None), ('брошена', "begin('ai')", 'toMenu()', None)],
    'checkers': [('победа', "K.play('ai')", "job++; G.over = true; G.win = P.me; G.why = 'проба'", ('win', None, False)), ('вдвоём', "K.play('duo')", "G.over = true; G.win = 1; G.why = 'проба'", None), ('брошена', "K.play('ai')", 'K.menu()', None)],
    'toguz': [('победа', "K.play('ai')", "job++; G.over = true; G.win = P.me; G.why = 'проба'", ('win', None, False)), ('вдвоём', "K.play('duo')", "G.over = true; G.win = 1; G.why = 'проба'", None), ('брошена', "K.play('ai')", 'K.menu()', None)],
    'dots': [('победа', "K.play('ai')", 'job++; P.queue = []; G.over = true; G.win = P.me', ('win', None, False)), ('вдвоём', "K.play('duo')", 'G.over = true; G.win = 1', None), ('брошена', "K.play('ai')", 'K.menu()', None)],
    'onefill': [('уровень', "K.play('level', { n: 1 })", 'G.B.path.slice(1).forEach(reach)', ('win', None, False)), ('брошена', "K.play('level', { n: 1 })", 'reach(G.B.path[1]); K.menu()', None)],
    'colorfill': [('уровень', "K.play('level', { n: 1 })", 'for (const l of G.F.sol) { grab(l[0]); l.slice(1).forEach(reach); drop(); }', ('win', None, False)), ('брошена', "K.play('level', { n: 1 })", 'hint(); K.menu()', None)],
    'arrows': [('уровень', "K.play('level', { n: 1 })", 'Arr.order(G.B).flat().forEach(fire)', ('win', None, False)),
               ('проигрыш', "K.play('level', { n: 30 })", 'for (let q = 0; q < 3; q++) fire(G.B.list.findIndex((a, i) => !G.bump[i] && Arr.block(G.B, i) >= 0))', ('loss', None, False)), ('брошена', "K.play('level', { n: 1 })", 'fire(Arr.free(G.B)[0]); K.menu()', None)],
    'paintmaze': [('уровень', "K.play('level', { n: 1 })", 'replay(G.M.sol.slice(0, -1)); go(G.M.sol.slice(-1))', ('win', None, False)), ('брошена', "K.play('level', { n: 1 })", 'go(G.M.sol[0]); K.menu()', None)],
    'flapball': [('полёт', "K.play('play', { seed: 7 })", "S.score = 12; S.dead = 'ground'; S.ev.push({ k: 'dead' }); events(); events()", ('done', 12, False)), ('брошен', "K.play('play', { seed: 7 })", 'S.got = 3; K.menu()', None)],
    'skyhop': [('подъём', "K.play('play', { seed: 7 })", "S.top = 600; S.dead = 'fall'; S.ev.push({ k: 'dead' }); events(); events()", ('done', 120, False)), ('тропа дня', "K.play('daily', {})", "S.top = 600; S.dead = 'fall'; S.ev.push({ k: 'dead' }); events()", ('done', 120, False)), ('брошен', "K.play('play', { seed: 7 })", 'S.hops = 5; K.menu()', None)],
    'ballrun': [('забег', "K.play('play', { seed: 5 })", "S.z = 140.5; S.dead = 'hit'; S.ev.push({ k: 'dead' }); events(); events()", ('done', 140, False)), ('брошен', "K.play('play', { seed: 5 })", 'S.z = 140; K.menu()', None)],
    'helix': [('уровень', "K.play('level', { n: 1 })", "S.ev.push({ k: 'win', th: 0 }); S.won = true; events(); events()", ('win', None, False)), ('бесконечно', "K.play('endless', {})", "S.score = 30; S.dead = 'spike'; S.ev.push({ k: 'dead' }); events()", ('done', 30, False)),
              ('шипы', "K.play('level', { n: 2 })", "S.dead = 'spike'; S.ev.push({ k: 'dead' }); events()", ('loss', None, False)), ('брошена', "K.play('endless', {})", 'S.i = 4; K.menu()', None)],
    'tower': [('партия', "K.play('play', {})", 'while (T.b.length < 7) T.b.push(T.b[T.b.length - 1]); end(); end()', ('done', 6, False)), ('брошена', "K.play('play', {})", 'K.menu()', None)],
    'sand': [('партия', "K.play('play', {})", "S.score = 90; S.ev = [{ t: 'over' }]; events(); events()", ('done', 90, False)), ('брошена', "K.play('play', {})", 'K.menu()', None)],
    'woodblock': [('партия', "K.play('play', {})", 'S.score = 70; over(); over()', ('done', 70, False)), ('брошена', "K.play('play', {})", 'K.menu()', None)],
    'escape': [('уровень', "K.play('level', { n: 1 })", 'solved(); solved()', ('win', None, False)), ('брошен', "K.play('level', { n: 1 })", 'K.menu()', None)],
    'trainer': [('тренировка', 'startTimer()', 'state.done = protocol.length; handleFinish()', ('done', None, False)), ('пролистали', 'resetUI(); startTimer()', 'state.stepIdx = protocol.length; handleFinish()', None)],
}


async def t_real(b):
    """Без подмен: каждая игра внутри платформы сообщает итог, и сервер его записывает."""
    c = await T.context(b, (390, 844)); pg = await T.home(c); await T.login_admin(pg); me = await pg.evaluate('KuCloud.user.playerId')
    T.sql(f"delete from scores where player_id = '{me}'"); apps = await pg.evaluate("allGames().filter(g => !toolList().some(t => t.id === g.id)).map(g => g.id)"); apps = [a for a in apps if T.want(a)]
    for app in apps:
        await pg.evaluate("id => launchApp(id)", app)
        for _ in range(100):
            f = next((f for f in pg.frames if f'/apps/{app}/' in f.url), None)
            try:
                if f and await f.evaluate("document.readyState === 'complete' && !!window.KuArcade?.finish"): break
            except Exception: pass
            await pg.wait_for_timeout(100)
        await f.evaluate("KuArcade.finish('win', { score: 7, mode: 'проверка' })"); await pg.wait_for_function('Xp.waiting === 0'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(100)
    got = T.sql(f"select app_id || ' ' || xp from scores where player_id = '{me}' order by 1"); want = sorted(apps)
    T.check(sorted(r.rsplit(' ', 1)[0] for r in got) == want and all(int(r.rsplit(' ', 1)[1]) in (20, 30) for r in got), 'Опыт: сервер записал итог каждой из ' + str(len(apps)) + ' игр', [a for a in want if a not in ' '.join(got)] or got)
    await c.close()


async def t_finish(b):
    """Каждая игра сообщает итог партии ровно один раз; вдвоём и брошенная — молчит."""
    cat = json.loads((T.ROOT / 'apps/index.json').read_text('utf-8'))['categories']
    games = [g['id'] for c in cat if c['id'] != 'tools' for g in c['games'] if g['id'] not in ('farm', 'kucraft', 'battleship', 'durak')]
    T.check(set(games) <= set(FINISH), 'Итог партии: проверены все игры', set(games) - set(FINISH))
    T.open_new(); c = await T.context(b); pg = await T.home(c)
    await pg.evaluate("window.__fin = []; PlatformAPI.gameplay.finish = async (app, o) => { __fin.push([app, o]); }; PlatformAPI.gameplay.submitScore = async app => { __fin.push([app, 'старый вызов']); }; 1")
    for app, cases in FINISH.items():
        if not T.want(app): continue
        pg.errs.clear()
        try:
            f = await T.launch(pg, app); await pg.wait_for_timeout(500); ev = lambda e: f.evaluate('c => { __ev(c); }', e)
            for name, start, end, want in cases:
                tag = f'Итог {app}, {name}: '
                await pg.evaluate('__fin.length = 0'); await ev(start); await pg.wait_for_timeout(900 if app != 'sudoku' else 1800)
                T.check(not await pg.evaluate('__fin.length'), tag + 'в начале тихо')
                if end: await ev(end)
                elif want: await pg.wait_for_function('__fin.length > 0', timeout=30000)
                await pg.wait_for_timeout(1500); got = await pg.evaluate('__fin')
                if want is None: T.check(not got, tag + 'не сообщается', got); continue
                T.check(len(got) == 1 and got[0][0] == app, tag + 'ровно один раз', got)
                if not got or not isinstance(got[0][1], dict): continue
                o = got[0][1]; score = o.get('score')
                T.check(o['result'] == want[0] and bool(o.get('lower')) == want[2] and (score is not None if want[1] == '*' else score == want[1]), tag + 'итог и счёт', o)
                T.check(len(o.get('mode') or '') <= 40 and (score is None or o.get('mode')), tag + 'у рекорда есть уровень или вид игры', o)
        except Exception as e: T.check(False, 'Итог ' + app, repr(e)[:300])
        T.check(not pg.errs, f'Итог {app}: без ошибок', pg.errs[:2])
        if await pg.evaluate('appOpen()'): await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    await c.close()


async def t_theme(b):
    """«Тема» в меню и в паузе каждой игры: четыре темы, видно сразу, на всей платформе."""
    T.open_new()
    cat = json.loads((T.ROOT / 'apps/index.json').read_text('utf-8'))['categories']
    games = [g['id'] for c in cat if c['id'] != 'tools' for g in c['games']]
    for size in sizes():
        c = await T.context(b, size); pg = await T.home(c)
        for app in filter(T.want, games):
            tag = f'Тема {app} {size[0]}×{size[1]}: '; pg.errs.clear()
            try:
                f = await T.launch(pg, app); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000); await pg.wait_for_timeout(500)
                n = await f.evaluate("[...document.querySelectorAll('[data-ku-theme]')].map(e => !!e.closest('.ku-overlay, .overlay, .ku-modal, [id*=pause i], [id*=Pause]'))")
                T.check(True in n and False in n, tag + 'кнопка в меню и в паузе', n)
                k = [q for q in await boxes(f, '[data-ku-theme]')]; T.check(len(k) == 1 and k[0][2] >= 44 and k[0][3] >= 44 and k[0][0] + k[0][2] <= size[0] and k[0][1] >= 0, tag + 'в меню видна и нажимается', k)
                over = await f.evaluate("""() => { const b = [...document.querySelectorAll('[data-ku-theme]')].find(e => e.offsetWidth).getBoundingClientRect();
                  return [...document.querySelectorAll('.ku-logo .ch, .ku-screen.active button, .ku-tagline')].filter(e => !e.matches('[data-ku-theme]') && !e.closest('[data-ku-theme]')).filter(e => { const r = e.getBoundingClientRect();
                    return r.width && r.left < b.right - 1 && b.left < r.right - 1 && r.top < b.bottom - 1 && b.top < r.bottom - 1; }).map(e => e.id || e.className) }""")
                T.check(not over, tag + 'не накрывает название и кнопки', over)
                await f.evaluate("[...document.querySelectorAll('[data-ku-theme]')].find(e => e.offsetWidth).click()"); await pg.wait_for_timeout(150)
                T.check(await f.locator('.ku-th [data-t]:visible').count() == 4, tag + 'четыре темы')
                for t in ('light', 'neon'):
                    await f.click(f'.ku-th [data-t={t}]'); await pg.wait_for_timeout(120)
                    T.check(await f.evaluate('document.documentElement.dataset.theme') == t == await pg.evaluate('document.documentElement.dataset.theme'), tag + 'меняется в игре и на платформе: ' + t)
                T.check(await f.evaluate('document.documentElement.scrollWidth <= innerWidth'), tag + 'ничего не шире экрана')
                await f.evaluate('KuArcade.back()'); await pg.wait_for_timeout(100); T.check(not await f.locator('.ku-th:visible').count(), tag + '«Назад» закрывает окно')
            except Exception as e: T.check(False, tag, repr(e)[:300])
            T.check(not pg.errs, tag + 'без ошибок', pg.errs[:2])
            if await pg.evaluate('appOpen()'): await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
        await c.close()
