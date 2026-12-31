"""Группа audit2: ошибки, найденные при общей проверке логических игр.
   Сеть: ход принят, а ответ потерялся; ход до сервера не дошёл. Плюс итог партии, если игру закрыли прямо в окне итога."""
import json, os, random
import __main__ as T

# игра: (по чьей очереди ходить, позиция строкой, один ход)
NETS = {
    'tictac': ("net.sess.room.turn === net.seat && !net.sending", "S.G.cells.join('')", "onCell(S.G.cells.findIndex(c => !c), {})"),
    'reversi': ("canAct()", "G.board.join('')", "netMove(G.legal[0])"),
    'wallrush': ("canAct()", "JSON.stringify(serialize(S))", "(() => { const m = legalMoves(S, S.turn)[0]; pawnTo(m[0], m[1]); })()"),
    'sudoku': ("duelCanMove()", "G.board.join('') + G.duel.sc", "(() => { const i = G.board.findIndex(v => !v); duelMove(i, G.P.sol[i]); })()"),
}


async def pair(b, app):
    T.sql('delete from private.rooms'); out = []
    for name, size in (('Аня', (390, 844)), ('Боря', (1280, 800))):
        c = await T.context(b, size); pg = await T.home(c); await T.register(pg, name); out.append((c, pg))
    for _, pg in out: await pg.evaluate("go('online')")
    await out[0][1].evaluate(f"document.querySelector('[data-quick={app}]').click()")
    for _ in range(100):
        if T.sql("select count(*) from private.rooms where status='waiting'") == ['1']: break
        await out[0][1].wait_for_timeout(200)
    await out[1][1].evaluate(f"document.querySelector('[data-quick={app}]').click()")
    res = []
    for c, pg in out:
        for _ in range(100):
            f = next((f for f in pg.frames if f'/apps/{app}/' in f.url), None)
            if f: break
            await pg.wait_for_timeout(100)
        await f.wait_for_function('() => { try { return __ev("' + ('isDuelNet()' if app == 'sudoku' else '!!(net && net.%s)' % ('sess' if app == 'tictac' else 'room')) + '"); } catch (e) { return false; } }', timeout=20000)
        res.append((c, pg, f))
    return res


async def net_case(b, app):
    turn, pos, move = NETS[app]; tag = f'Сеть {app}: '; ps = await pair(b, app)
    ev = lambda f, e: f.evaluate('c => __ev(c)', e)

    async def until(f, e, ms=15000):
        try: await f.wait_for_function('c => { try { return !!__ev(c); } catch (e) { return false; } }', arg=e, timeout=ms); return True
        except Exception: return False

    async def mover():
        for _ in range(80):
            for i in (0, 1):
                if await ev(ps[i][2], turn): return ps[i], ps[1 - i]
            await ps[0][1].wait_for_timeout(150)
        raise RuntimeError('ходить некому')

    # 1. сервер ход принял, а ответ не дошёл; 2. ход не дошёл совсем
    for kind in ('ответ потерян', 'ход не дошёл'):
        (c, pg, f), (_, _, g) = await mover(); before = await ev(f, pos); hits = []

        def cut(lost, hits):
            async def go(r):                                              # у обработчика один аргумент: второй Playwright занял бы запросом
                if hits: return await r.fallback()
                hits.append(1)
                if lost: await r.fetch()
                await r.abort()
            return go
        await c.route('**/rpc/room_move', cut(kind == 'ответ потерян', hits)); await ev(f, move)
        for _ in range(50):
            if hits: break
            await pg.wait_for_timeout(100)
        T.check(hits, tag + kind + ': обрыв случился')
        if kind == 'ответ потерян':
            T.check(await until(g, turn), tag + kind + ': соперник получил ход'); T.check(await until(f, f'!({turn})'), tag + kind + ': сходивший узнал, что ход принят')
        else:
            T.check(await until(f, turn), tag + kind + ': можно сходить ещё раз', await ev(f, pos) == before)
            T.check(await ev(f, pos) == before, tag + kind + ': поле прежнее')
        await c.unroute('**/rpc/room_move')
        # партия продолжается: ходы доходят до обоих (в крестиках седьмой ход уже победный)
        for n in range(2 if app == 'tictac' else 3):
            (_, _, x), (_, _, y) = await mover(); was = await ev(y, pos); await ev(x, move)
            ok = await until(y, f"({pos}) !== {json.dumps(was)}") and await until(y, turn)
            T.check(ok, f'{tag}{kind}: дальше ход {n + 1} дошёл')
            if not ok: break
        a, z = await ev(ps[0][2], pos), await ev(ps[1][2], pos); T.check(a == z, tag + kind + ': поля одинаковы', [a, z])
    for c, pg, _ in ps: T.check(not pg.errs, tag + 'без ошибок', pg.errs[:2]); await c.close()


async def wall_end(b):
    """Последний ход не дошёл до сервера: победы ещё нет, ход можно повторить."""
    ps = await pair(b, 'wallrush'); ev = lambda f, e: f.evaluate('c => __ev(c)', e); tag = 'Стены, последний ход: '
    i = 0 if await ev(ps[0][2], 'canAct()') else 1; c, pg, f = ps[i]
    await ev(f, "S.pos[mySeat] = [mySeat ? AR - 1 : 1, 0]; S.pos[1 - mySeat] = [4, 4]; net.room.state = serialize(S)")
    await c.route('**/rpc/room_move', lambda r: r.abort()); await ev(f, "pawnTo(mySeat ? AR : 0, 0)"); await pg.wait_for_timeout(1500)
    T.check(not await ev(f, "gameOver || $('menu-end').classList.contains('open')"), tag + 'без сервера победы нет'); T.check(await ev(f, 'canAct()'), tag + 'ход вернулся')
    await c.unroute('**/rpc/room_move'); await ev(f, "pawnTo(mySeat ? AR : 0, 0)"); await pg.wait_for_timeout(2500)
    for _, q, g in ps: T.check(await ev(g, "gameOver && $('menu-end').classList.contains('open')"), tag + 'итог у обоих'); T.check(not q.errs, tag + 'без ошибок', q.errs[:2])
    for x, _, _ in ps: await x.close()


async def two_marks(b):
    """Пришли сразу два знака: в истории первым стоит ход того, чья была очередь, а не клетка с меньшим номером."""
    ps = await pair(b, 'tictac'); ev = lambda f, e: f.evaluate('c => __ev(c)', e); T.check(await ev(ps[0][2], 'S.G.turn') in (1, 2), 'Крестики: очередь известна')
    for i in (0, 1):
        got = await ps[i][2].evaluate("""() => { const r = net => __ev(net); const s = r('net.sess.room'), G = r('S.G'), t = G.turn, st = JSON.parse(JSON.stringify(s.state));
            const was = r('TT.netDecode'); const D = was(r('net.v'), st); D.G.cells[8] = t; D.G.cells[0] = 3 - t; TT.netDecode = () => D;
            try { r('netApply')({ ...s, state: st }); } finally { TT.netDecode = was; } return r('net.moves.slice()'); }""")
        T.check(got == [8, 0], 'Крестики: два знака сразу — порядок ходов верный', got)
    for c, pg, _ in ps: T.check(not pg.errs, 'Крестики: без ошибок', pg.errs[:2]); await c.close()


async def closed_on_result(b):
    """Игру закрыли, пока показывался итог: партия всё равно засчитана, и только один раз."""
    c = await T.context(b); pg = await T.home(c)
    await pg.evaluate("window.__fin = []; PlatformAPI.gameplay.finish = async (app, o) => { __fin.push([app, o]); }; 1")
    if T.want('2048'):
        f = await T.launch(pg, '2048'); await pg.wait_for_timeout(500); ev = lambda e: f.evaluate('c => { __ev(c); }', e)
        await ev("startGame(4, 'classic'); G.score = 1234; G.moves = 60; G.over = true; G.reason = 'over'; saveNow()")
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); await T.launch(pg, '2048'); await pg.wait_for_timeout(700)
        got = await pg.evaluate('__fin'); T.check(len(got) == 1 and got[0][1].get('score') == 1234 and got[0][1]['result'] == 'done', '2048: закрыли на итогах — партия и рекорд засчитаны', got)
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400); await T.launch(pg, '2048'); await pg.wait_for_timeout(700); T.check(len(await pg.evaluate('__fin')) == 1, '2048: второй раз не засчитывается')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400)
    if T.want('durak'):
        await pg.evaluate('__fin.length = 0'); f = await T.launch(pg, 'durak'); await pg.wait_for_timeout(500); ev = lambda e: f.evaluate('c => { __ev(c); }', e)
        await ev("startAI()"); await pg.wait_for_timeout(900)
        await ev("stopAll(); Object.assign(G.F, { stock: [], hands: G.F.hands.map((h, i) => i ? [0, 1] : [8]), tbl: [], out: [], att: 0, def: 1, turn: 0, lim: 2, max: 6 }); if (G.F.n > 2) { G.F.n = 2; G.F.hands.length = 2; } turn(0, { a: 'put', c: 8 }); if (G.F.ph === 'play') turn(1, { a: 'take' })")
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(600); got = await pg.evaluate('__fin'); T.check(len(got) == 1 and got[0][1]['result'] == 'win', 'Дурак: закрыли до окна итога — победа засчитана', got)
    T.check(not pg.errs, 'Закрыли на итогах: без ошибок', pg.errs[:2]); await c.close()


# чем начинается партия
START = {
    'blockblast': "start('classic', 0, true)", 'mathcross': "start('classic', 1, 2, true)", '2048': "startGame(4, 'classic')", 'fifteen': "startGame(3, 'num')", 'sudoku': "startNormal('classic', 0, false)",
    'minesweeper': "startGame('easy')", 'watersort': 'startLevel(1, true)', 'memory': "beginGame(E.newGame({ mode: 'classic', pairs: 6, set: settings.set, rnd: Math.random }))", 'snakepuzzle': 'startLevel(0, false)',
    'tictac': "enterGame('c3', 'ai', 'easy')", 'reversi': "startLocal('ai', {})", 'battleship': None, 'chess': "settings.color = 'w'; begin('ai')", 'durak': 'startAI()', 'spider': 'play(Spider.start(1, Spider.shuffle()), 0)',
    'wallrush': "mode = '1p'; hide('menu-main'); newGame()", 'wordle': 'startFree(5, true)',
}
KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Space', 'z', 'u', 'h', 'p', 'Backspace', '1', '5', 'r', 'f', 'd', 'Escape']


async def bot(b, app, seed):
    """Случайные нажатия, клавиши, поворот, сворачивание, «Назад»; потом то же с испорченными сохранениями."""
    rnd = random.Random(f'{app}{seed}'); tag = f'Бот {app}: '; c = await T.context(b, (390, 844)); pg = await T.home(c); mouse = pg.mouse; T.sql('select 1')

    async def opened():
        f = await T.launch(pg, app); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000); await pg.wait_for_timeout(350); return f

    async def play(f, n):
        if START[app]: await f.evaluate('c => { __ev(c); }', START[app]); await pg.wait_for_timeout(500)
        for i in range(n):
            w = pg.viewport_size; x, y, k = rnd.uniform(70, w['width'] - 8), rnd.uniform(70, w['height'] - 8), rnd.random()
            if k < .45: await pg.touchscreen.tap(x, y)
            elif k < .55: await pg.touchscreen.tap(x, y); await pg.touchscreen.tap(x, y)
            elif k < .72: await mouse.move(x, y); await mouse.down(); await mouse.move(rnd.uniform(70, w['width'] - 8), rnd.uniform(70, w['height'] - 8), steps=4); await mouse.up()
            elif k < .94: await pg.keyboard.press(rnd.choice(KEYS))
            elif k < .97: await pg.set_viewport_size({'width': w['height'], 'height': w['width']})
            else: await f.evaluate("() => { for (const h of [true, false]) { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } }")
            if not await pg.evaluate('appOpen()'): f = await opened()
            if i % 12 == 0: await pg.wait_for_timeout(120)
        return f
    try:
        f = await opened(); f = await play(f, 70); await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.wait_for_timeout(300)
        T.check(not pg.errs, tag + 'случайная игра без ошибок', pg.errs[:3]); pg.errs.clear()
        T.check(await f.evaluate('document.documentElement.scrollWidth - innerWidth') <= 1, tag + 'после поворотов не шире экрана')
        for _ in range(8):
            if not await pg.evaluate('appOpen()'): break
            await pg.go_back(); await pg.wait_for_timeout(350)
        T.check(not await pg.evaluate('appOpen()'), tag + '«Назад» выводит из игры, где бы она ни была')
        if await pg.evaluate('appOpen()'): await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
        good = await pg.evaluate("id => Object.fromEntries(Object.entries(localStorage).filter(([k]) => SAVE_KEYS[id]?.some(p => k.startsWith(p))))", app); T.check(good, tag + 'сохранение есть')
        for how in ('обрыв', 'пусто', 'не те типы', 'старое'):
            await pg.evaluate("""([all, how]) => { const bad = (v, d) => v === null ? 1 : Array.isArray(v) ? (d > 1 ? {} : v.map(x => bad(x, d + 1))) : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, bad(x, d + 1)])) : typeof v === 'number' ? 'x' : typeof v === 'string' ? -5 : null;
                for (const [k, v] of Object.entries(all)) { let o; try { o = JSON.parse(v); } catch (e) { o = v; }
                    localStorage.setItem(k, how === 'обрыв' ? v.slice(0, v.length >> 1) : how === 'пусто' ? 'null' : how === 'старое' ? '{"v":0}' : JSON.stringify(bad(o, 0))); } }""", [good, how])
            f = await opened(); alive = await f.evaluate("(document.body.innerText || '').trim().length"); f = await play(f, 8)
            T.check(alive > 5 and not pg.errs, f'{tag}сохранение испорчено ({how}) — игра открывается и идёт', pg.errs[:3]); pg.errs.clear(); await pg.set_viewport_size({'width': 390, 'height': 844})
            if await pg.evaluate('appOpen()'): await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    except Exception as e: T.check(False, tag + 'прерван', repr(e)[:400])
    await c.close()


def guides():
    """Инструкция есть у каждой игры и устроена, как договорились."""
    for app in filter(T.want, START):
        try: d = json.loads((T.ROOT / f'shared/guides/{app}.json').read_text('utf-8'))
        except Exception as e: T.check(False, f'Инструкция {app}: читается', repr(e)); continue
        ok = set(d) <= {'about', 'steps', 'tips'} and d['about'] and 3 <= len(d['steps']) <= 6 and len(d['tips']) <= 4 and all(set(s) <= {'icon', 'title', 'text', 'pc'} and s['icon'] and s['title'] and s['text'] for s in d['steps'])
        T.check(ok, f'Инструкция {app}: 3–6 шагов, до 4 советов')


async def t_audit2(b):
    T.open_new(); guides()
    for app in filter(T.want, START): await bot(b, app, os.environ.get('SEED', '1'))
    if T.want('2048', 'durak'): await closed_on_result(b)
    for app in filter(T.want, NETS): await net_case(b, app)
    if T.want('wallrush'): await wall_end(b)
    if T.want('tictac'): await two_marks(b)
    T.sql('delete from private.rooms')                               # следующая группа ждёт пустой список комнат
