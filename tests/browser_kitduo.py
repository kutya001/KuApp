"""Группа kitduo для browser_test.py: «Шашки» и «Точки и коробочки» — с компьютером, вдвоём, клавиатура, сохранение, четыре экрана, партия по сети. SCREEN=390 — один экран, SHOTS=папка — картинки, ONLY=local|net|checkers|dots."""
import __main__ as T, os

ALL = ((390, 844), (360, 640), (844, 390), (1280, 800))
FIT = """() => { const out = [], see = [...document.querySelectorAll('.kg-s.on button, .kg-s.on .g-pill, .ku-overlay.open button, .ku-overlay.open h2')].filter(e => e.checkVisibility() && (!document.querySelector('.ku-overlay.open') || e.closest('.ku-overlay')));
  if (document.documentElement.scrollWidth > innerWidth) out.push('шире экрана');
  for (const e of see) { const r = e.getBoundingClientRect(), n = e.id || e.textContent.slice(0, 20); if (r.left < -1 || r.right > innerWidth + 1) out.push('за краем ' + n); if (e.tagName === 'BUTTON' && r.height < 43.5) out.push('мелко ' + n); if (r.left < 62 && r.top < 62 && r.bottom > 0 && innerWidth) out.push('под стрелкой ' + n); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + n); }
  if (K.scr === 'game') { const a = K.A, s = V.S; if (V.x < a.x - 1 || V.y < a.y - 1 || V.x + s > a.x + a.w + 1 || V.y + s > a.y + a.h + 1) out.push('поле не помещается'); if (s < Math.min(a.w, a.h) * .8) out.push('поле мелкое'); } return out; }"""
SPY = "window.__fin = []; const o = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a); return o(...a); }; 1"


async def launch(pg, app):
    f = await T.launch(pg, app); await pg.wait_for_timeout(300); await pg.evaluate('Turn.stop(); Turn.hide(); 1'); return f      # подсказка «Поверните телефон» перекрывает низ поля


async def shot(pg, name):
    if os.environ.get('SHOTS'): await pg.wait_for_timeout(400); await pg.screenshot(path=f"{os.environ['SHOTS']}/{name}.png")


def tools(pg, f, tag):
    ev = lambda s: f.evaluate('s => __ev(s)', s)
    async def fit(name): await pg.wait_for_timeout(600); r = await f.evaluate('s => __ev("(" + s + ")()")', FIT); T.check(not r, tag + name + ': всё помещается', r)
    async def origin(): return await f.evaluate("(() => { try { const r = frameElement.getBoundingClientRect(); return [r.left, r.top]; } catch { return [0, 0]; } })()")
    return ev, fit, origin


async def opened(b, size, app, name=None):
    T.sql(f"insert into private.access_rules values ('{app}', true, true) on conflict do nothing"); c = await T.context(b, size); pg = await T.home(c)
    if name: await T.register(pg, name)
    f = await launch(pg, app); await pg.wait_for_timeout(400); return c, pg, f


async def checkers(b, w, h):
    tag = f'Шашки {w}×{h}: '; c, pg, f = await opened(b, (w, h), 'checkers'); ev, fit, origin = tools(pg, f, tag); await f.evaluate(SPY); await fit('меню'); await shot(pg, f'ch-menu-{w}')
    async def tap(s):
        p = await ev(f"pos(C.at(8 - {s[1]}, 'abcdefgh'.indexOf('{s[0]}')))"); o = await origin(); await (pg.touchscreen.tap if w < 1000 else pg.mouse.click)(p[0] + o[0], p[1] + o[1])
    async def drag(a, z):
        o = await origin(); q = [await ev(f"pos(C.at(8 - {s[1]}, 'abcdefgh'.indexOf('{s[0]}')))") for s in (a, z)]; q = [(x + o[0], y + o[1]) for x, y in q]; await pg.mouse.move(*q[0]); await pg.mouse.down(); await pg.mouse.move((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2, steps=3); await pg.mouse.move(*q[1], steps=3); await pg.mouse.up()
    ready = lambda: f.wait_for_function("__ev('mine() && !P.reply')", timeout=9000)
    await f.click('[data-seg=lvl] [data-v=easy]'); await f.click('#btn-ai'); await fit('партия'); await tap('c3'); T.check(await ev('P.sel') == 21, tag + 'шашка взята', await ev('P.sel')); await tap('e5'); T.check(await ev('G.m.length') == 0, tag + 'на чужое поле не ходит')
    await tap('c3'); await tap('d4'); T.check(await ev("G.m[0] + G.m.length") == 'lh1', tag + 'ход нажатиями', await ev('G.m.join()')); await ready(); T.check(await ev('G.m.length') == 2, tag + 'компьютер ответил'); await f.click('#tool-undo'); T.check(await ev('G.m.length') == 0 and await ev('G.s') == 1, tag + 'отмена возвращает и ход компьютера')
    await drag('g3', 'f4'); T.check(await ev('G.m.length') == 1, tag + 'ход перетаскиванием'); await ready()
    # закрыть и продолжить
    m = await ev('G.m.join()'); await pg.evaluate('closeApp()'); f = await launch(pg, 'checkers'); await f.evaluate(SPY); ev, fit, origin = tools(pg, f, tag); await pg.wait_for_timeout(300); T.check(await f.locator('#btn-continue').is_visible(), tag + 'есть «Продолжить»'); await f.click('#btn-continue'); T.check(await ev('G.m.join()') == m and await ev('P.me') == 1, tag + 'партия продолжилась'); await ready()
    await pg.go_back(); await pg.wait_for_timeout(200); T.check(await f.locator('#ov-pause.open').count() == 1, tag + '«Назад» — пауза'); await fit('пауза'); await pg.go_back(); await pg.wait_for_timeout(200); T.check(await ev('K.scr') == 'menu', tag + 'ещё раз — меню'); await ev("localStorage.setItem('checkers_save', JSON.stringify({ v: 1, mode: 'ai', s: { m: 'kg,zz', me: 1, lvl: 'easy' } })); K.menu(); 1"); await f.click('#btn-continue'); T.check(await ev('K.scr') == 'menu' and not await ev("localStorage.getItem('checkers_save')"), tag + 'испорченное сохранение не открывается')
    # обязательное взятие с развилкой, серия по шагам, победа
    await f.click('#btn-ai'); await ev("window.__ask = ask; ask = () => {}; G.b.fill(0); for (const [s, v] of [['c3', 1], ['h2', 1], ['d4', -1], ['d6', -1], ['f6', -1]]) G.b[C.at(8 - s[1], 'abcdefgh'.indexOf(s[0]))] = v; G.legal = C.moves(G.b, 1); 1"); await tap('h2'); T.check('Бить обязательно' in await f.inner_text('#tip'), tag + 'про обязательное взятие сказано', await f.inner_text('#tip'))
    await tap('c3'); await tap('e5'); T.check(await ev('P.pfx.length') == 1 and await ev('G.m.length') == 0, tag + 'на развилке серия ждёт выбора'); await pg.wait_for_timeout(300); await shot(pg, f'ch-fork-{w}'); await tap('g7'); T.check(await ev('G.m.length') == 1 and await ev('G.b.filter(v => v < 0).length') == 1, tag + 'серия закончена, побитые сняты')
    await ev("job++; P.reply = null; P.anim = null; G.b.fill(0); G.b[C.at(4, 3)] = -1; G.b[C.at(5, 2)] = 1; G.s = 1; G.legal = C.moves(G.b, 1); 1"); await tap('c3'); await tap('e5'); await f.wait_for_selector('#ov-over.open', timeout=6000); T.check(await f.inner_text('#o-t') == 'Победа!' and await f.evaluate('__fin') == [['win', {'mode': 'easy'}]], tag + 'победа сообщена один раз', await f.evaluate('__fin')); await fit('итог'); await shot(pg, f'ch-over-{w}')
    await ev('ask = __ask; 1'); await f.click('#btn-over-menu'); T.check('побед на этом уровне: 1' in await f.inner_text('#btn-ai'), tag + 'счёт побед в меню'); await f.click('[data-seg=side] [data-v=b]'); await f.click('#btn-ai'); await ready(); T.check(await ev('P.me') == -1 and await ev('G.m.length') == 1 and await ev('pos(0)[1] > pos(31)[1]'), tag + 'чёрными: доска повёрнута, компьютер начал')
    await f.click('#tool-flag'); await f.locator('.ku-dialog .ku-btn', has_text='Сдаться').click(); await f.wait_for_selector('#ov-over.open', timeout=6000); T.check((await f.evaluate('__fin'))[-1][0] == 'loss', tag + 'сдача — поражение'); await f.click('#btn-over-menu'); await f.click('[data-seg=side] [data-v=w]')
    # вдвоём, клавиатура, все виды
    n = len(await f.evaluate('__fin')); await f.click('#btn-duo'); await f.focus('#cv'); await ev('P.cur = 21; 1')
    for k in ('Enter', 'ArrowUp', 'Enter'): await pg.keyboard.press(k)
    T.check(await ev('G.m.length') == 1, tag + 'ход с клавиатуры', await ev('[P.cur, P.sel].join()')); await pg.wait_for_timeout(500); await pg.keyboard.press('u'); T.check(await ev('G.m.length') == 0, tag + 'U отменяет')
    await ev("P.lvl = 'easy'; window.__r = 1; G.b.fill(0); G.b[0] = -1; G.b[4] = -1; G.b[31] = 2; G.b[27] = 1; G.legal = C.moves(G.b, 1); G.calm = 29; 1"); await tap('g1'); q = await ev('C.name(fits()[0].t)'); await tap(q); await f.wait_for_selector('#ov-over.open', timeout=6000); T.check(await f.inner_text('#o-t') == 'Ничья' and len(await f.evaluate('__fin')) == n, tag + 'ничья вдвоём, опыт не просится', await f.inner_text('#o-t')); await f.click('#btn-view'); T.check(await f.locator('#ov-over.open').count() == 0, tag + 'можно посмотреть поле')
    if w == 390:
        await f.click('#btn-pause'); await f.click('#btn-again')
        for th in ('light', 'dark', 'warm', 'neon'):
            for art in ('original', 'neon'): await ev(f"KuTheme.set('{th}'); KuTheme.setArt('{art}'); 1"); await shot(pg, f'ch-{th}-{art}')
    T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def dots(b, w, h):
    tag = f'Точки {w}×{h}: '; c, pg, f = await opened(b, (w, h), 'dots'); ev, fit, origin = tools(pg, f, tag); await f.evaluate(SPY); await fit('меню'); await shot(pg, f'do-menu-{w}')
    async def at(e, dx=0, dy=0): o = await origin(); r, q, r2, q2 = await ev(f'Dots.ends(G.T, {e})'); v = await ev('[V.ox, V.oy, V.c]'); return v[0] + (q + q2) / 2 * v[2] + dx + o[0], v[1] + (r + r2) / 2 * v[2] + dy + o[1]
    async def tap(e): p = await at(e, 5, 5); await (pg.touchscreen.tap if w < 1000 else pg.mouse.click)(*p)
    ready = lambda: f.wait_for_function("__ev('mine() && !P.queue.length')", timeout=9000)
    await f.click('[data-seg=size] [data-v="4"]'); await f.click('#btn-ai'); await fit('партия'); await tap(0); T.check(await ev('G.m[0]') == 0 and await ev('G.s') == 1, tag + 'линия проведена', await ev('G.m.join()')); await ready(); T.check(await ev('G.m.length') >= 2, tag + 'компьютер ответил')
    # предпросмотр: ведём, меняем, уводим за край
    n = await ev('G.m.length'); e = await ev('[...G.e].lastIndexOf(0)'); z = await ev('[...G.e].indexOf(0)'); await pg.mouse.move(*await at(z)); await pg.mouse.down(); a = await ev('P.hov'); await pg.mouse.move(*await at(e), steps=5); d = await ev('P.hov'); T.check([a, d] == [z, e] and await ev('G.m.length') == n, tag + 'линия под пальцем подсвечена, но ещё не стоит', [a, d]); await pg.mouse.move(w - 3, h - 3, steps=3); await pg.mouse.up(); T.check(await ev('G.m.length') == n, tag + 'увели палец — линии нет')
    await f.click('#tool-undo'); T.check(await ev('G.m.length') == 0, tag + 'отмена'); await tap(5); await ready()
    m = await ev('G.m.join()'); await pg.evaluate('closeApp()'); f = await launch(pg, 'dots'); await f.evaluate(SPY); ev, fit, origin = tools(pg, f, tag); await pg.wait_for_timeout(300); await f.click('[data-seg=size] [data-v="6"]'); await f.click('#btn-continue'); T.check(await ev('G.m.join()') == m and await ev('G.n') == 4, tag + 'партия продолжилась на своём поле'); await pg.go_back(); await pg.wait_for_timeout(200); await fit('пауза'); await pg.go_back(); await pg.wait_for_timeout(200)
    await ev("localStorage.setItem('dots_save', JSON.stringify({ v: 1, mode: 'duo', s: { n: 4, first: 0, m: '0000' } })); K.menu(); 1"); await f.click('#btn-continue'); T.check(await ev('K.scr') == 'menu', tag + 'испорченное сохранение не открывается')
    # коробочка — ходишь ещё; доиграть до победы
    await f.click('[data-seg=size] [data-v="5"]'); await f.click('#btn-ai'); await ev('job++; P.queue = []; const q = G.T.be[12]; reset(begin(5, G.first, [q[0], q[1], q[2], 0])); if (G.s !== 0) reset(begin(5, 1 - G.first, [q[0], q[1], q[2], 0])); window.__q = q[3]; 1'); await tap(await ev('__q')); T.check(await ev('[G.s, ...G.sc].join()') == '0,1,0', tag + 'замкнул — коробочка и ход ещё раз', await ev('[G.s, ...G.sc].join()')); await pg.wait_for_timeout(500); await shot(pg, f'do-box-{w}')
    await ev("job++; const l = [...Array(60).keys()], g = Dots.game(5, 0); reset(begin(5, 0, l.slice(0, 59))); if (G.s) reset(begin(5, 1, l.slice(0, 59))); G.sc = [20, 4]; 1"); await tap(59); await f.wait_for_selector('#ov-over.open', timeout=6000); fin = await f.evaluate('__fin'); T.check(await f.inner_text('#o-t') == 'Победа!' and fin == [['win', {'mode': 'Легко 5×5'}]], tag + 'победа сообщена один раз', fin); await fit('итог'); await shot(pg, f'do-over-{w}')
    was = await ev('G.first'); await f.click('#btn-again'); T.check(await ev('G.first') == 1 - was, tag + 'в следующей партии начинает другой'); await ev("K.data.first = { ai: 1 }; K.play('ai', {}); 1"); await ready(); T.check(await ev('G.m.length') >= 1, tag + 'компьютер начал'); await ev('K.menu(); 1')
    await f.click('[data-seg=size] [data-v="6"]'); await f.click('#btn-duo'); await fit('поле 6×6'); await f.focus('#cv')
    for k in ('ArrowUp', 'ArrowRight', 'Enter'): await pg.keyboard.press(k)
    T.check(await ev('G.m.length') == 1, tag + 'линия с клавиатуры'); seen = await ev("(() => { const s = new Set([G.T.H]), q = [G.T.H]; while (q.length) { const e = q.pop(); for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) { P.hold = 0; P.cur = e; K.o.key(k); if (!s.has(P.cur)) { s.add(P.cur); q.push(P.cur); } } } return s.size; })()"); T.check(seen == 84, tag + 'стрелками доходишь до любой линии', seen); await pg.keyboard.press('u'); await pg.wait_for_timeout(200)
    await ev("window.__d = setInterval(() => { P.hold = 0; if (G.over) clearInterval(__d); else place([...G.e].indexOf(0)); }, 5); 1"); await f.wait_for_selector('#ov-over.open', timeout=9000); T.check('Победили' in await f.inner_text('#o-t') or await f.inner_text('#o-t') == 'Ничья', tag + 'вдвоём доиграли', await f.inner_text('#o-t')); T.check(len(await f.evaluate('__fin')) == 1, tag + 'вдвоём опыт не просится')
    if w == 390:
        await ev("K.play('duo'); reset(begin(6, 0, Array.from({ length: 60 }, (_, i) => i * 11 % 84))); 1")
        for th in ('light', 'dark', 'warm', 'neon'):
            for art in ('original', 'neon'): await ev(f"KuTheme.set('{th}'); KuTheme.setArt('{art}'); 1"); await shot(pg, f'do-{th}-{art}')
    T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


# за игрока ходит страница: сильный против случайного. На стенде нет Realtime, поэтому опрос делаем частым
BOT = {'checkers': "clearInterval(window.__b); main = makeCheckersAI(C); K.data.set.calm = true; window.__b = setInterval(() => { if (!K.net || !mine() || N.busy || N.sent < G.m.length) return; const l = C.distinct(G.legal), c = STRONG ? main.think({ b: Array.from(G.b), s: G.s, calm: G.calm }, 'mid', () => .5, 60).c : C.code(l[Math.random() * l.length | 0]); commit(G.legal.find(m => C.code(m) === c)); }, 30); 1",
       'dots': "clearInterval(window.__b); main = makeDotsAI(Dots); window.__b = setInterval(() => { if (!K.net || !mine()) return; place(main.think(G.n, G.m.slice(), STRONG ? 'hard' : 'easy', null, 60)[0]); }, 30); 1"}


async def net(b, app, size, room, title):
    tag = title + ' по сети: '; c1, p1, f1 = await opened(b, (390, 844), app, 'Айдай'); c2, p2, f2 = await opened(b, (1280, 800), app, 'Тимур'); E = lambda f, s: f.evaluate('s => __ev(s)', s)
    if size: await f1.click(f'[data-seg=size] [data-v="{size}"]')
    async def meet():
        await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
        for _ in range(40):
            code = T.sql(f"select id from private.rooms where game = '{room}' and status = 'waiting'")
            if code and code[0]: break
            await p1.wait_for_timeout(200)
        await f2.click('#btn-net'); await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click()
        for f in (f1, f2): await f.wait_for_function("__ev('!!K.net && K.on')", timeout=15000)
    if size:                                                             # тот же вход, что у приглашения: каркас отдаёт его в KuNet.entry
        await p2.evaluate('closeApp()'); f2 = await T.launch(p2, app); await p2.wait_for_timeout(300); await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
        for _ in range(40):
            code = T.sql(f"select id from private.rooms where game = '{room}' and status = 'waiting'")
            if code and code[0]: break
            await p1.wait_for_timeout(200)
        await p2.evaluate('closeApp()'); await p2.evaluate(f"launchApp('dots', {{ join: '{code[0]}' }}); 1"); await p2.wait_for_timeout(800); f2 = next(f for f in p2.frames if '/apps/dots/' in f.url); await f2.wait_for_load_state()
        for f in (f1, f2): await f.wait_for_function("__ev('!!K.net && K.on')", timeout=15000)
        T.check(await E(f2, 'G.n') == size, tag + 'размер поля — из комнаты', await E(f2, 'G.n'))
    else: await meet()
    who = 'P.me' if app == 'dots' else '(P.me > 0 ? 0 : 1)'; T.check([await E(f1, who), await E(f2, who)] == [0, 1], tag + 'первым ходит создатель'); T.check(not await f1.locator('#tool-undo').is_visible() and await f1.locator('#tool-flag').is_visible(), tag + 'отмены нет, сдаться можно')
    move = "commit(G.legal[0]); 1" if app == 'checkers' else "place([...G.e].findIndex((v, i) => !v && G.T.eb[i].every(b => G.c[b] < 2))); 1"; same = "G.m.join()"
    await E(f1, move); await f2.wait_for_function("__ev('G.m.length') === 1", timeout=8000); T.check(await E(f1, same) == await E(f2, same), tag + 'ход дошёл'); await f2.wait_for_function("__ev('mine()')", timeout=5000)
    # обрыв связи: ход остаётся на доске и уходит, когда связь вернулась
    await c2.set_offline(True); await E(f2, move); await p2.wait_for_timeout(2500); T.check(await E(f1, 'G.m.length') == 1 and await E(f2, 'G.m.length') == 2 and await E(f2, 'N.bad > 0'), tag + 'без связи ход ждёт', await E(f2, 'N.bad')); await shot(p2, f'{app}-offline'); await c2.set_offline(False)
    await f1.wait_for_function("__ev('G.m.length') === 2", timeout=15000); T.check(await E(f1, same) == await E(f2, same), tag + 'связь вернулась — ход дошёл'); await shot(p1, f'{app}-net')
    async def finish(first):
        for f in (f1, f2): await E(f, 'K.net.sess.pollInterval = K.net.sess.pollIntervalIdle = 60; 1'); await E(f, BOT[app].replace('STRONG', 'true' if f is first else 'false'))
        for f in (f1, f2): await f.wait_for_selector('#ov-over.open', timeout=70000)
        for f in (f1, f2): await E(f, 'clearInterval(window.__b); 1')
        return [await f1.inner_text('#o-t'), await f2.inner_text('#o-t')]
    r = await finish(f1); T.check(await E(f1, same) == await E(f2, same) and r in (['Победа!', 'Поражение'], ['Ничья', 'Ничья'], ['Поражение', 'Победа!']), tag + 'итог у обоих', r); await p1.wait_for_timeout(900)
    rows = T.sql(f"select winner from public.matches where game = '{room}'"); T.check(rows == [{'Победа!': '0', 'Поражение': '1', 'Ничья': '-1'}[r[0]]], tag + 'партия записана один раз', rows); stat = T.sql(f"select sum(wins + losses + draws) from public.game_stats where game = '{app}'"); T.check(stat == ['2'], tag + 'счёт побед — у обоих, под именем игры', stat); await shot(p1, f'{app}-net-over'); await shot(p2, f'{app}-net-over2')
    # реванш: стороны меняются
    await f2.click('#btn-again')
    for f in (f1, f2): await f.wait_for_function("__ev('K.on && !G.over && K.net.round === 2')", timeout=9000)
    T.check([await E(f1, who), await E(f2, who)] == ([1, 0] if app == 'checkers' else [0, 1]) and await E(f2, 'mine()') and not await E(f1, 'mine()'), tag + '«Ещё раз»: первым ходит другой'); r = await finish(f2); await p1.wait_for_timeout(900); rows = T.sql(f"select count(*) from public.matches where game = '{room}'"); T.check(rows == ['2'], tag + 'реванш записан', [r, rows])
    # сдача в свой ход
    await f1.click('#btn-again')
    for f in (f1, f2): await f.wait_for_function("__ev('K.on && !G.over && K.net.round === 3')", timeout=9000)
    await f1.click('#tool-flag'); await f1.locator('.ku-dialog .ku-btn', has_text='Сдаться').click()
    for f in (f1, f2): await f.wait_for_selector('#ov-over.open', timeout=9000)
    T.check([await f1.inner_text('#o-t'), await f2.inner_text('#o-t')] == ['Поражение', 'Победа!'] and 'сдался' in await f2.inner_text('#o-s'), tag + 'сдача'); await p1.wait_for_timeout(700); T.check(T.sql(f"select winner from public.matches where game = '{room}' order by id desc limit 1") == ['1'], tag + 'сдача записана')
    # невозможный ход и ход за меня: не применяются, партия останавливается
    for bad in ('чужой', 'двойной'):
        if bad == 'чужой': await f1.click('#btn-again')
        else: await meet() if not size else None
        if bad == 'двойной' and size: break
        for f in (f1, f2): await f.wait_for_function("__ev('K.on && !!K.net && !G.over')", timeout=9000)
        A, B = (f1, f2) if await E(f1, 'mine()') else (f2, f1); forged = ("{ v: 1, m: 'kc' }" if bad == 'чужой' else "{ v: 1, m: 'kg,8d' }") if app == 'checkers' else f"{{ v: 1, n: {size}, m: '0001' }}"
        await E(A, f"K.net.sess.move({forged}, {await E(A, 'K.net.seat') if bad == 'двойной' or app == 'dots' else await E(B, 'K.net.seat')}, null, false); 1"); await B.wait_for_selector('.ku-dialog', timeout=9000); T.check('не по правилам' in await B.inner_text('.ku-dialog') and await E(B, 'K.scr') == 'menu', tag + f'подделка ({bad}) не принята', await B.inner_text('.ku-dialog')); await B.locator('.ku-dialog .ku-btn').first.click()
        await A.wait_for_selector('.ku-dialog', timeout=9000); T.check(await E(A, 'K.scr') == 'menu', tag + 'у приславшего партия тоже кончилась'); await A.locator('.ku-dialog .ku-btn').first.click()
    # соперник вышел посреди партии
    if not size:
        await meet(); await E(f1, move); await f2.wait_for_function("__ev('G.m.length') === 1", timeout=8000); await p1.go_back(); await f1.click('#btn-quit'); await f1.locator('.ku-dialog .ku-btn', has_text='Выйти').click(); await f2.wait_for_selector('.ku-dialog', timeout=9000); T.check('выходит из игры' in await f2.inner_text('.ku-dialog') and await E(f2, 'K.scr') == 'menu' and await E(f1, 'K.scr') == 'menu', tag + 'соперник вышел — сказано'); await f2.locator('.ku-dialog .ku-btn').first.click()
        # решающий ход и сразу выход: итог всё равно засчитан
        await meet(); await E(f1, move); await f2.wait_for_function("__ev('mine()')", timeout=8000); await E(f2, "clearTimeout(K.net.sess.pollTimer); C.resign(G); send(); 1"); await p2.wait_for_timeout(700); await E(f2, 'K.menu(); 1'); await f1.wait_for_selector('#ov-over.open', timeout=9000); await f1.wait_for_function("document.getElementById('btn-again').textContent === 'Другой соперник'", timeout=9000); T.check(await f1.inner_text('#o-t') == 'Победа!' and await f1.inner_text('#btn-again') == 'Другой соперник', tag + 'сдался и сразу вышел — победа видна', await f1.inner_text('#ov-over'))
    n = T.sql(f"select count(*) from public.matches where game = '{room}'"); T.check(n == ['3' if size else '4'], tag + 'брошенные партии не записаны', n); T.check(not p1.errs and not p2.errs, tag + 'без ошибок', p1.errs[:2] + p2.errs[:2]); await c1.close(); await c2.close()


async def t_kitduo(b):
    only, part = os.environ.get('SCREEN'), os.environ.get('ONLY')
    if part in (None, 'local'):
        for w, h in ALL:
            if only and str(w) != only: continue
            if T.want('checkers'): await checkers(b, w, h)
            if T.want('dots'): await dots(b, w, h)
    if part in (None, 'net', 'checkers') and T.want('checkers'): await net(b, 'checkers', 0, 'checkers', 'Шашки')
    if part in (None, 'net', 'dots') and T.want('dots'): await net(b, 'dots', 4, 'dots_4', 'Точки')
