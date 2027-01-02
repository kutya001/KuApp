"""Группа toguz для browser_test.py: «Тогуз коргоол» — меню, ход нажатием, подглядывание, раскладка, ответ компьютера, подсказка, отмена, сохранение, «Назад», вдвоём, клавиатура, темы, партия по сети.
   SCREEN=390 — один экран (сеть — на 390), SHOTS=папка — картинки."""
import __main__ as T, os

ALL = ((390, 844), (360, 640), (844, 390), (1280, 800))
FIT = """() => { const out = [], ov = document.querySelector('.ku-overlay.open'), see = [...document.querySelectorAll('.kg-s.on button, .kg-s.on .g-pill, .ku-overlay.open button')].filter(e => e.checkVisibility() && (!ov || e.closest('.ku-overlay')));
  if (document.documentElement.scrollWidth > innerWidth) out.push('шире экрана');
  for (const e of see) { const r = e.getBoundingClientRect(), n = e.id || e.textContent.slice(0, 20); if (r.left < -1 || r.right > innerWidth + 1) out.push('за краем ' + n); if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) out.push('мелко ' + n); if (r.left < 62 && r.top < 62 && r.bottom > 0) out.push('под стрелкой ' + n); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + n); }
  if (K.scr === 'game') { const a = K.A, V = Board.V; if (V.x < a.x - 1 || V.y < a.y - 1 || V.x + V.w > a.x + a.w + 1 || V.y + V.h > a.y + a.h + 1) out.push('доска не помещается'); if (V.w < Math.min(a.w - 10, 1100)) out.push('доска узкая ' + V.w); if (V.cell < 36 || V.hh < 50) out.push('лунки мелкие'); if (V.slots.length < 10) out.push('коргоолы не лежат в один слой'); } return out; }"""
SPY = "window.__fin = []; const o = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a); return o(...a); }; 1"
E = lambda f, s: f.evaluate('s => __ev(s)', s)


async def launch(pg):
    f = await T.launch(pg, 'toguz'); await pg.wait_for_timeout(300); await pg.evaluate('Turn.stop(); Turn.hide(); 1'); await f.evaluate(SPY); return f


async def shot(pg, name):
    if os.environ.get('SHOTS'): await pg.wait_for_timeout(300); await pg.screenshot(path=f"{os.environ['SHOTS']}/tg-{name}.png")


async def local(b, w, h):
    check = T.check; tag = f'Тогуз {w}×{h}: '; c = await T.context(b, (w, h)); pg = await T.home(c); f = await launch(pg); ev = lambda s: E(f, s)
    async def fit(name): await pg.wait_for_timeout(500); r = await f.evaluate('s => __ev("(" + s + ")()")', FIT); check(not r, tag + name + ': всё помещается', r)
    async def spot(i): return await ev(f"(() => {{ const q = Board.hole({i}), r = frameElement.getBoundingClientRect(); return [q.x + r.left, q.y + r.top]; }})()")
    async def tap(i): await (pg.touchscreen.tap if w < 1000 else pg.mouse.click)(*await spot(i))
    ready = lambda: f.wait_for_function("__ev('mine() && P.reply < 0')", timeout=20000)
    await fit('меню'); await shot(pg, f'menu-{w}'); await f.click('#btn-rules'); await fit('правила'); check(await f.locator('#ov-rules svg').count() == 5, tag + 'примеры в правилах'); await shot(pg, f'rules-{w}'); await ev('kuBack()'); await f.click('#btn-stat'); check('Мастер: побед 0' in await f.inner_text('.ku-dialog.open'), tag + 'статистика'); await shot(pg, f'stat-{w}'); await f.locator('.ku-dialog .ku-btn').first.click()
    await f.click('#btn-settings'); await f.click('[data-seg=speed] [data-v=fast]'); check(await ev('K.opt.speed') == 'fast', tag + 'скорость раскладки выбирается'); await fit('настройки'); await ev('kuBack()')
    # ход нажатием, раскладка, ответ
    await f.click('#btn-ai'); await fit('партия'); await shot(pg, f'start-{w}'); await tap(12); check(await ev('G.m.length') == 0 and 'своих' in await f.inner_text('#tip'), tag + 'чужая лунка не ходит'); await ev("K.opt.speed = 'mid'; 1"); await tap(8); check(await ev("G.m.join() === '9' && !!P.anim"), tag + 'ход нажатием'); await pg.wait_for_timeout(600); n = await ev('P.show.slice(0, 18).reduce((a, v) => a + v) + P.anim.L.way.length - P.anim.k'); check(n == 162, tag + 'раскладка по одному', n); await shot(pg, f'sow-{w}')
    await ev("K.opt.speed = 'fast'; 1"); await f.wait_for_function("__ev('G.a[18] === 10 && G.m.length === 2')", timeout=15000); check(True, tag + 'чётное взято, компьютер ответил'); await ready(); check(await ev('G.a.slice(0, 20).reduce((a, v) => a + v)') == 162, tag + 'на доске и в казанах 162')
    # подглядеть и передумать; подсказка; отмена
    free = await ev("G.a.slice(0, 9).findIndex(v => v > 1)"); x, y = await spot(free); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(120); check(await ev(f'P.pre === {free}'), tag + 'придержали — видно, куда упадёт'); await shot(pg, f'peek-{w}'); x, y = await spot(9); await pg.mouse.move(x, y); await pg.mouse.up(); check(await ev('G.m.length') == 2, tag + 'увели палец — хода нет')
    await f.click('#tool-hint'); await f.wait_for_function("__ev('P.hint >= 0')", timeout=8000); check('Лунка' in await f.inner_text('#tip') and await ev('G.legal.includes(P.hint % 9)'), tag + 'подсказка', await f.inner_text('#tip')); await f.click('#tool-undo'); check(await ev('G.m.length') == 0 and await ev('turn()') == 0, tag + 'отмена возвращает и ход компьютера')
    # закрыть и продолжить, «Назад», испорченное
    await tap(4); await ready(); m = await ev('G.m.join()'); await pg.evaluate('closeApp()'); f = await launch(pg); await f.click('#btn-continue'); check(await ev('G.m.join()') == m and await ev('P.me') == 0, tag + 'партия продолжилась'); await ready(); await pg.go_back(); await pg.wait_for_timeout(200); await fit('пауза'); check(await f.locator('#ov-pause.open').count() == 1, tag + '«Назад» — пауза'); await pg.go_back(); await pg.wait_for_timeout(200); check(await ev('K.scr') == 'menu', tag + 'ещё раз — меню')
    await ev("localStorage.setItem('toguz_save', JSON.stringify({ v: 1, mode: 'ai', s: { m: '30', me: 0, lvl: 'easy' } })); K.menu(); 1"); await f.click('#btn-continue'); check(await ev("K.scr === 'menu' && !localStorage.getItem('toguz_save')"), tag + 'испорченное сохранение не открывается')
    # туз и победа
    await f.click('#btn-ai'); await ev("ask = () => {}; G.a = Toguz.make([5, 0, 0, 0, 0, 0, 0, 3, 4], [2, 9, 9, 9, 9, 9, 9, 9, 9], { kaz: [30, 46] }); G.legal = Toguz.legal(G.a); 1"); await tap(7); await f.wait_for_function("__ev('!P.anim && !P.show')", timeout=9000); check(await ev('G.a[20]') == 9 and await ev('G.a[18]') == 33, tag + 'туз поставлен'); await shot(pg, f'tuz-{w}')
    await ev("G.a = Toguz.make([5, 0, 0, 0, 0, 0, 0, 3, 4], [0, 1, 9, 9, 9, 9, 9, 9, 9], { kaz: [80, 5], tuz: [0, -1] }); G.legal = Toguz.legal(G.a); 1"); await tap(8); await f.wait_for_selector('#ov-over.open', timeout=9000); check(await f.inner_text('#o-t') == 'Победа!' and await f.evaluate('__fin') == [['win', {'mode': 'easy'}]], tag + 'победа сообщена один раз', await f.evaluate('__fin')); await fit('итог'); await shot(pg, f'over-{w}'); await f.click('#btn-view'); check(await f.locator('#ov-over.open').count() == 0, tag + 'можно посмотреть доску'); await ev('K.menu(); 1'); check('побед на этом уровне: 1' in await f.inner_text('#btn-ai'), tag + 'счёт побед в меню')
    # вторым: доска повёрнута; сдача
    await pg.evaluate('closeApp()'); f = await launch(pg); await f.click('[data-seg=side] [data-v=b]'); await f.click('#btn-ai'); await ready(); check(await ev('P.me === 1 && G.m.length === 1 && Board.hole(9).y > Board.hole(0).y && Board.hole(9).x < Board.hole(17).x'), tag + 'вторым: свои лунки снизу, компьютер начал'); await f.click('#tool-flag'); await f.locator('.ku-dialog .ku-btn', has_text='Сдаться').click(); await f.wait_for_selector('#ov-over.open', timeout=6000); check((await f.evaluate('__fin'))[-1][0] == 'loss' and await f.inner_text('#o-t') == 'Поражение', tag + 'сдача — поражение'); await f.click('#btn-over-menu'); await f.click('[data-seg=side] [data-v=a]')
    # вдвоём и клавиатура; остаток разлетается по казанам
    n = len(await f.evaluate('__fin')); await f.click('#btn-duo'); await f.focus('#cv'); await pg.keyboard.press('3'); check(await ev('G.m.join()') == '3', tag + 'ход цифрой'); await f.wait_for_function("__ev('mine()')", timeout=9000)
    for k in ('ArrowRight', 'ArrowRight', 'Enter'): await pg.keyboard.press(k)
    check(await ev('G.m.length') == 2, tag + 'ход стрелками и Enter', await ev('G.m.join()')); await f.wait_for_function("__ev('mine()')", timeout=9000); await pg.keyboard.press('u'); check(await ev('G.m.length') == 1, tag + 'U отменяет')
    await ev("G.a = Toguz.make([0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 1, 11, 0, 0, 0, 0, 0], { kaz: [75, 75], s: 1 }); G.legal = Toguz.legal(G.a); 1"); await tap(11); await f.wait_for_selector('#ov-over.open', timeout=9000); r = await f.inner_text('#ov-over'); check('Победил второй' in r and '75 : 87' in r and len(await f.evaluate('__fin')) == n, tag + 'ходить нечем: остаток — тому, где лежит', r)
    # меньше движения: итог хода сразу
    await ev("K.data.set.calm = true; K.play('duo'); 1"); await tap(0); check(await ev('!P.anim && G.m.length === 1 && mine()'), tag + 'без движения ход показан сразу'); await ev('K.data.set.calm = false; 1')
    # темы: доска рисуется, числа видны
    if w in (390, 1280):
        await ev("G = Toguz.game(); (() => { const r = K.rnd(5); for (let i = 0; i < 44; i++) Toguz.play(G, G.legal[r.int(G.legal.length)]); G.a[20] = 14; G.a[14] = 0; G.a[21] = 2; G.a[2] = 0; settle(); P.last = [3, 12]; })(); 1")
        for th in ('light', 'dark', 'warm', 'neon'):
            for art in ('original', 'neon'):
                await ev(f"KuTheme.set('{th}'); KuTheme.setArt('{art}'); 1"); await pg.wait_for_timeout(150)
                q = await ev("(() => { const V = Board.V, r = K.cv.width / K.A.W, lum = (x, y, w, h) => { const d = K.cv.getContext('2d').getImageData(x * r, y * r, w * r, h * r).data, l = []; for (let i = 0; i < d.length; i += 4) { const c = [0, 1, 2].map(k => { const v = d[i + k] / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); l.push(.2126 * c[0] + .7152 * c[1] + .0722 * c[2]); } l.sort((a, b) => a - b); return (l[l.length - 3] + .05) / (l[l.length >> 1] + .05); }, h = Board.hole(5), z = Board.kazan(0); return [lum(h.x - V.cell * .3, V.low + V.hh + 3, V.cell * .6, V.nh - 4), lum(z.x + z.w - V.num * 1.6, z.y + 6, V.num * 1.3, z.h - 12), lum(z.x + 12, z.y + (V.tall ? 6 : z.h / 2 - 8), 40, 17)]; })()"); check(min(q) > 4.4, tag + f'{th}, {art}: числа и имена читаются', q); await shot(pg, f'look-{th}-{art}-{w}')
    await ev('K.menu()'); check(await ev('kuBack()') is False, tag + '«Назад» с меню закрывает игру'); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


BOT = "clearInterval(window.__b); main = main || makeToguzAI(Toguz); K.data.set.calm = true; window.__b = setInterval(() => { if (!K.net || !mine() || N.busy || N.sent < G.m.length) return; commit(STRONG ? main.think(G.a, 'hard', () => .5, 40).m : G.legal[Math.random() * G.legal.length | 0]); }, 30); 1"


async def net(b):
    check, tag, L = T.check, 'Тогуз по сети: ', []
    for size, who in (((390, 844), 'Айдай'), ((844, 390), 'Тимур')): c = await T.context(b, size); pg = await T.home(c); await T.register(pg, who); f = await launch(pg); await E(f, "K.opt.speed = 'fast'; 1"); L.append((c, pg, f))
    (c1, p1, f1), (c2, p2, f2) = L
    async def meet():
        await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
        for _ in range(40):
            code = T.sql("select id from private.rooms where game = 'toguz' and status = 'waiting'")
            if code and code[0]: break
            await p1.wait_for_timeout(200)
        await f2.click('#btn-net'); await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click()
        for f in (f1, f2): await f.wait_for_function("__ev('!!K.net && K.on')", timeout=15000)
    both = lambda s: f1.wait_for_function(f'__ev("{s}")', timeout=12000), lambda s: f2.wait_for_function(f'__ev("{s}")', timeout=12000)
    await meet(); check([await E(f1, 'P.me'), await E(f2, 'P.me')] == [0, 1] and await E(f2, 'Board.flip') == 1, tag + 'первым ходит создатель, у каждого свои лунки снизу'); check(not await f1.locator('#tool-undo').is_visible() and not await f1.locator('#tool-hint').is_visible(), tag + 'отмены и подсказки нет')
    q = await E(f1, "(() => { const h = Board.hole(8), r = frameElement.getBoundingClientRect(); return [h.x + r.left, h.y + r.top]; })()"); await p1.touchscreen.tap(*q); await both[1]('G.m.length === 1 && mine()'); check(await E(f1, 'G.a.join()') == await E(f2, 'G.a.join()') and await E(f2, 'G.a[18]') == 10, tag + 'ход дошёл со взятием')
    await c2.set_offline(True); await E(f2, 'commit(G.legal[0]); 1'); await p2.wait_for_timeout(2500); check(await E(f1, 'G.m.length') == 1 and await E(f2, 'G.m.length === 2 && N.bad > 0'), tag + 'без связи ход ждёт'); await c2.set_offline(False); await both[0]('G.m.length === 2'); check(True, tag + 'связь вернулась — ход дошёл'); await p1.wait_for_timeout(1500); await shot(p1, 'net-390'); await shot(p2, 'net-844')
    async def finish(first):
        for f in (f1, f2): await E(f, 'K.net.sess.pollInterval = K.net.sess.pollIntervalIdle = 60; 1'); await E(f, BOT.replace('STRONG', 'true' if f is first else 'false'))
        for f in (f1, f2): await f.wait_for_selector('#ov-over.open', timeout=70000)
        for f in (f1, f2): await E(f, 'clearInterval(window.__b); 1')
        return [await f1.inner_text('#o-t'), await f2.inner_text('#o-t')]
    r = await finish(f1); check(r == ['Победа!', 'Поражение'] and await E(f1, 'G.m.join()') == await E(f2, 'G.m.join()'), tag + 'итог у обоих', r); await p1.wait_for_timeout(900); check(T.sql("select winner from public.matches where game = 'toguz'") == ['0'] and T.sql("select sum(wins + losses + draws) from public.game_stats where game = 'toguz'") == ['2'], tag + 'партия записана один раз'); await shot(p1, 'net-over')
    await f2.click('#btn-again')
    for w in both: await w('K.on && !G.over && K.net.round === 2')
    check([await E(f1, 'P.me'), await E(f2, 'P.me')] == [1, 0], tag + '«Ещё раз»: первым ходит другой'); await f2.click('#tool-flag'); await f2.locator('.ku-dialog .ku-btn', has_text='Сдаться').click()
    for f in (f1, f2): await f.wait_for_selector('#ov-over.open', timeout=9000)
    check([await f1.inner_text('#o-t'), await f2.inner_text('#o-t')] == ['Победа!', 'Поражение'] and 'сдался' in await f1.inner_text('#o-s'), tag + 'сдача')
    # невозможный ход и ход за соперника не применяются
    for bad in ('0', '11'):
        if bad == '0': await f1.click('#btn-again')
        else: await meet()
        for w in both: await w('K.on && !!K.net && !G.over')
        a, z = (f1, f2) if await E(f1, 'mine()') else (f2, f1); await E(a, f"K.net.sess.move({{ v: 1, m: '{bad}' }}, {await E(a if bad == '11' else z, 'K.net.seat')}, null, false); 1"); await z.wait_for_selector('.ku-dialog', timeout=9000); check('не по правилам' in await z.inner_text('.ku-dialog') and await E(z, 'K.scr') == 'menu', tag + f'подделка «{bad}» не принята'); await z.locator('.ku-dialog .ku-btn').first.click(); await a.wait_for_selector('.ku-dialog', timeout=9000); await a.locator('.ku-dialog .ku-btn').first.click()
    await meet(); await E(f1, 'commit(0); 1'); await both[1]('G.m.length === 1'); await p1.go_back(); await f1.click('#btn-quit'); await f1.locator('.ku-dialog .ku-btn', has_text='Выйти').click(); await f2.wait_for_selector('.ku-dialog', timeout=9000); check('выходит из игры' in await f2.inner_text('.ku-dialog') and await E(f2, 'K.scr') == 'menu', tag + 'соперник вышел — сказано'); await f2.locator('.ku-dialog .ku-btn').first.click()
    check(T.sql("select private.tg_title('toguz')") == ['Тогуз коргоол'], tag + 'название для приглашений'); check(not p1.errs and not p2.errs, tag + 'без ошибок', p1.errs[:2] + p2.errs[:2]); await c1.close(); await c2.close()


async def kid(b, w, h):
    """Курс и партия в «Школе логики» с обычным движением: раскладка, ошибка, подсказка, тактика, партия, сохранение, темы."""
    from browser_kidschool import fit, CONTRAST
    check = T.check; tag = f'Тогуз в «Школе» {w}×{h}: '; c = await T.context(b, (w, h)); pg = await T.home(c); pg.set_default_timeout(12000); await pg.evaluate("localStorage.setItem('kuapp_install_hide','1'); 1"); f = await T.launch(pg, 'kidschool'); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000); ev = lambda s: E(f, s); until = lambda s, t=15000: f.wait_for_function('s => __ev(s)', arg=s, timeout=t); pit = lambda i: f.click(f'#stage [data-i="{i}"]')
    step = lambda s: ev(f"openStep(course('toguz'), course('toguz').steps.findIndex(s => s.id === '{s}'))"); await f.click('[data-age="2"]'); await ev('Voice.stop?.(); 1')
    await step('b3'); await pit(7); check('своих лунок' in await f.inner_text('#st-text') and await ev('cur.miss') == 0, tag + 'чужая лунка — не ошибка'); await pit(6); check('Можно больше' in await f.inner_text('#st-text') and await ev('cur.miss') == 1, tag + 'слабое взятие — сказано, сколько', await f.inner_text('#st-text')); await f.click('#btn-hint'); check(await f.locator('#stage .key').count() == 1, tag + 'подсказка показывает, куда'); await pit(2); await until("!document.querySelector('.hand').hidden"); await pg.wait_for_timeout(900); await shot(pg, f'kid-sow-{w}'); await until('cur.done'); check(await f.inner_text('#stage [data-i=k0] b') == '18', tag + 'взятое в казане')
    await step('d1'); await f.evaluate("() => { __ev('window.__t = 0'); }"); ok = await ev("TgKid.firsts(TgKid.pos(cur.q), cur.q.get)[0]"); bad = await ev(f"Toguz.legal(TgKid.pos(cur.q)).find(m => m !== {ok})"); await pit(bad); check(await ev('cur.miss') == 1, tag + 'тактика: слабый первый ход не принят'); await pit(ok); await until("document.querySelector('.tgi b').textContent === 'Второй ход'"); await f.click('#btn-hint'); await f.click('#stage .c.key'); await until('cur.done'); check(True, tag + 'тактика: после ответа второй ход решает')
    for age, lvl, n in ((0, 0, 5), (1, 1, 6), (3, 3, 9)):
        await ev(f"S.age = {age}; show('games')"); await f.click(f'[data-g=toguz][data-l="{lvl}"]'); await fit(f, f'{tag}партия, ступень {age} — '); check(await ev("document.querySelectorAll('.tgb .c').length") == 2 * n, f'{tag}ступень {age}: лунок по {n}'); await pit(n - 1); await until('cur.ctl.moves.length >= 2 && Toguz.turn(cur.ctl.game.a) === 0', 20000); await pg.wait_for_timeout(200); await until("document.querySelector('.hand').hidden && /Твой ход/.test(document.getElementById('st-text').textContent)"); await shot(pg, f'kid-game{n}-{w}'); await f.click('#btn-hint'); check(await f.locator('#stage .key').count() >= 1, f'{tag}ступень {age}: подсказка в партии')
    await ev('kuBack()'); await ev('kuBack()'); await f.click('#btn-play'); await f.click('#btn-resume'); check(await ev('cur.ctl.moves.length') == 2 and await f.locator('.tgb .c').count() == 18, tag + 'партия продолжается'); await f.click('#btn-again'); check(await ev('cur.ctl.moves.length') == 0 and await f.inner_text('#stage [data-i="8"] b') == '9', tag + 'ход вернулся')
    check(await ev("!Party.valid({ g: 'toguz', lvl: 0, m: ['3x3', '9'] }) && !Party.valid({ g: 'toguz', lvl: 0, m: ['3x3'] }) && !Party.valid({ g: 'toguz', lvl: 0, m: ['99x1', '1'] }) && Party.valid({ g: 'toguz', lvl: 0, m: ['3x3', '1'] })"), tag + 'испорченная партия не откроется')
    # партия до конца: ребёнок ходит по подсказке, без движения
    await pg.emulate_media(reduced_motion='reduce'); await ev("S.age = 0; 1"); await ev("startParty('toguz', 0)"); await f.evaluate("s => { __ev(s); }", "(async () => { for (let i = 0; i < 400 && cur && !cur.done; i++) { const g = cur.ctl.game; if (!g.over && Toguz.turn(g.a) === 0) { cur.ctl.hint(); [...document.querySelectorAll('#stage .c.key')].find(b => g.legal.includes(+b.dataset.i))?.click(); } await new Promise(r => setTimeout(r, 60)); } })()"); await until("document.getElementById('over').classList.contains('open')", 60000); check(await ev('S.games.toguz.n === 1 && Store.party() === null'), tag + 'партия доиграна и записана'); await shot(pg, f'kid-end-{w}'); await f.click('#ov-ok')
    for art in ('original', 'neon'):
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate('([a, t]) => { KuTheme.setArt(a); KuTheme.set(t); }', [art, th]); bad = []
            for s in ('c5', 'z4', 'd5'): await step(s); await pg.wait_for_timeout(150); bad += await f.evaluate(CONTRAST); await shot(pg, f'kid-look-{art}-{th}-{s}-{w}')
            check(not bad, f'{tag}{art}, {th}: текст читается', bad[:5])
    check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_toguz(b):
    T.open_new()
    for w, h in ALL:
        if os.environ.get('SCREEN') in (None, str(w)): await local(b, w, h)


async def t_toguznet(b): T.open_new(); await net(b)


async def t_toguzkid(b):
    T.open_new()
    for w, h in ALL:
        if w in (390, 844) and os.environ.get('SCREEN') in (None, str(w)): await kid(b, w, h)
