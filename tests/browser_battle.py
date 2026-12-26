"""«Морской бой» в настоящем Chromium: игра против компьютера, вдвоём и по сети, четыре размера, оба вида графики, четыре темы.
   Запуск — через tests/browser_test.py: battleship, battlenet, battlelook. Картинки: SHOTS=папка."""
import os
import __main__ as T

ALL = {'360×640': (360, 640), '390×844': (390, 844), '844×390': (844, 390), '1280×800': (1280, 800)}
# мой флот для клавиатуры и сети не важен; чужой в игре против компьютера подставляем свой, чтобы партия была короткой и предсказуемой
FLEET = '[[0,0,4],[0,2,3],[5,2,3],[0,4,2],[3,4,2],[6,4,2],[0,6,1],[2,6,1],[4,6,1],[6,6,1]].map(([x,y,l])=>({x,y,l,v:false}))'
# что не помещается, что меньше 44 точек и что перекрыто стрелкой платформы (левый верхний угол 64×64)
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, vis = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  if (document.documentElement.scrollWidth > W) out.push('страница шире экрана');
  const roots = [...document.querySelectorAll('.ku-overlay.open, .ku-dialog')], root = roots.pop() || document.querySelector('.s.on');
  for (const e of root.querySelectorAll('button, canvas, .fleet, b, small, p, h1, h2, label')) { if (!vis(e) || e.closest('.dock') && e.tagName === 'CANVAS') continue; const r = e.getBoundingClientRect(), id = e.id || e.className || e.textContent.trim().slice(0, 20), scroll = e.closest('.ku-body, .ku-card, .s-menu, .n-in') ;
    if (!r.width || e.id === 'hero') continue;
    if (r.left < -1 || r.right > W + 1 || !scroll && (r.top < -1 || r.bottom > H + 1)) out.push(['за краем', id, r.left | 0, r.top | 0, r.right | 0, r.bottom | 0].join(' '));
    if (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(['мелко', id, r.width | 0, r.height | 0].join(' '));
    if (r.left < 62 && r.top < 62 && r.right > 2 && r.bottom > 2 && e.tagName !== 'P') out.push(['под стрелкой', id].join(' '));
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(['обрезано', id].join(' ')); }
  const q = [...root.querySelectorAll('.p-top, .p-hint, .dock, .p-btns, .bt-top, .bt-foe canvas, .bt-me canvas, .cap, #cv-place')].filter(vis);
  for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) { const a = q[i].getBoundingClientRect(), b = q[j].getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push('наложение ' + (q[i].id || q[i].className) + ' и ' + (q[j].id || q[j].className)); }
  return out; }"""


def sizes():
    only = os.environ.get('SCREEN'); return {k: v for k, v in ALL.items() if not only or str(v[0]) == only}


async def shot(pg, name):
    if os.environ.get('SHOTS'): await pg.wait_for_timeout(400); await pg.screenshot(path=f"{os.environ['SHOTS']}/{name}.png")


async def fit(f, tag):
    # окно появляется с увеличением: мерить, пока оно растёт, нельзя
    await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=8000)
    bad = await f.evaluate(FIT); T.check(not bad, tag + 'всё помещается', bad)


async def tap(pg, f, x, y, board='fcv'):
    """Нажать на клетку поля соперника (или расстановки) по-настоящему."""
    r = await f.evaluate(f"__ev('(() => {{ const r = {board}.getBoundingClientRect(); return [r.left + {board}._l + ({x} + .5) * {board}._k, r.top + {board}._l + ({y} + .5) * {board}._k]; }})()')")
    o = await f.evaluate("(() => { try { const r = frameElement.getBoundingClientRect(); return [r.left, r.top]; } catch { return [0, 0]; } })()")
    await pg.mouse.click(r[0] + o[0], r[1] + o[1])


async def opened(b, size, net=False, name='Игрок'):
    T.sql("insert into private.access_rules values ('battleship', true, true) on conflict do nothing")
    c = await T.context(b, size); pg = await T.home(c)
    if net: await T.register(pg, name)
    f = await T.launch(pg, 'battleship'); await pg.wait_for_timeout(500); return c, pg, f


CELLS = [(x + i, y) for x, y, l in ((0, 0, 4), (0, 2, 3), (5, 2, 3), (0, 4, 2), (3, 4, 2), (6, 4, 2), (0, 6, 1), (2, 6, 1), (4, 6, 1), (6, 6, 1)) for i in range(l)]


async def ready(f): await f.wait_for_function("__ev('!!G && myTurn() && !G.busy')", timeout=60000)


async def computer(b, label, size):
    tag = f'Морской бой {label}: '; c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s)
    await fit(f, tag + 'меню — '); await f.click('#lvl [data-v=easy]'); await f.click('#btn-ai'); await fit(f, tag + 'расстановка — ')
    # корабли: из запаса на поле, поворот, запрет касания, обратно
    T.check(await f.locator('#p-ok').is_disabled() and await f.locator('#dock button').count() == 10, tag + 'пустым флотом в бой нельзя')
    k = await ev('pcv._k'); a = await f.locator('#dock button').first.bounding_box(); z = await f.locator('#cv-place').bounding_box(); l = await ev('pcv._l')
    async def drag(x0, y0, x1, y1):
        await pg.mouse.move(x0, y0); await pg.mouse.down(); await pg.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, steps=4); await pg.mouse.move(x1, y1, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(60)
    at = lambda x, y: (z['x'] + l + (x + .5) * k, z['y'] + l + (y + .5) * k)
    await drag(a['x'] + a['width'] / 2, a['y'] + a['height'] / 2, at(2, 3)[0] - k / 2 + k / 2, at(2, 3)[1])
    s = await ev('PL.ships.map(s => [s.x, s.y, s.l, s.v]).join()'); T.check(s.endswith(',3,4,false'), tag + 'корабль перетащен на поле', s)
    x = int(s.split(',')[0]); await pg.mouse.click(*at(x + 1, 3)); T.check(await ev('PL.ships[0].v') is True, tag + 'нажатие поворачивает корабль')
    s0 = await ev('PL.ships[0].x + "," + PL.ships[0].y'); await f.locator('#dock button').first.focus(); await pg.keyboard.press('Enter'); T.check(await ev('PL.ships.length') == 2, tag + 'корабль ставится и с клавиатуры')
    await pg.mouse.move(*at(*map(int, s0.split(',')))); await pg.mouse.down(); d = await f.locator('#dock').bounding_box(); await pg.mouse.move(d['x'] + d['width'] / 2, d['y'] + d['height'] / 2, steps=5); await pg.mouse.up(); T.check(await ev('PL.ships.length') == 1, tag + 'корабль можно вернуть в запас')
    await f.click('#p-rand'); T.check(await ev('Sea.valid(PL.ships)') and not await f.locator('#p-ok').is_disabled(), tag + 'случайная расстановка верна'); await fit(f, tag + 'расставлено — ')
    await shot(pg, f'place-{size[0]}'); await f.click('#p-ok'); await ev(f"G.p[1] = Sea.side({FLEET}, 'Компьютер'); fleets()"); await fit(f, tag + 'бой — ')
    # выстрел по отпусканию; увели палец с поля — выстрела нет
    r = await f.locator('#cv-foe').bounding_box(); await pg.mouse.move(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); await pg.mouse.down(); before = await ev('G.p[0].shots'); await pg.mouse.move(3, size[1] - 3, steps=3); await pg.mouse.up(); await pg.wait_for_timeout(500)
    T.check(before == 0 and await ev('G.p[0].shots') == 0, tag + 'увели палец с поля — выстрела нет')
    await tap(pg, f, 0, 0); await pg.wait_for_timeout(500); T.check(await ev('[G.p[0].shots, G.p[1].m[0], G.turn].join()') == '1,2,0', tag + 'попал — стреляет ещё')
    await tap(pg, f, 0, 0); await pg.wait_for_timeout(450); T.check(await ev('G.p[0].shots') == 1, tag + 'в ту же клетку второй раз нельзя')
    await tap(pg, f, 9, 9); await pg.wait_for_timeout(450); T.check(await ev('G.p[1].m[99]') == 1, tag + 'промах отмечен'); await ready(f)
    T.check(await ev('G.p[1].shots') >= 1, tag + 'компьютер ответил', await ev('G.p[1].shots')); await fit(f, tag + 'бой идёт — '); await shot(pg, f'battle-{size[0]}')
    # пауза и настройки; партия сохранилась
    await f.click('#btn-pause'); await fit(f, tag + 'пауза — '); await shot(pg, f'pause-{size[0]}'); await f.click('#ov-pause [data-open=ov-set]'); await fit(f, tag + 'настройки — ')
    await f.locator('label:has(#s-snd)').click(); T.check(await ev('settings.snd') is False, tag + 'звук выключается'); await f.click('#ov-set [data-close]'); await f.click('#ov-pause [data-open=ov-rules]'); await fit(f, tag + 'правила — '); await shot(pg, f'rules-{size[0]}'); await f.click('#ov-rules [data-close]')
    await f.click('#btn-quit'); st = await ev('JSON.stringify(Save.get().p.map(p => p.m.join("")))'); await pg.evaluate('closeApp()'); f = await T.launch(pg, 'battleship'); await pg.wait_for_timeout(400); ev = lambda s: f.evaluate('s => __ev(s)', s)
    T.check(await f.locator('#btn-continue').is_visible(), tag + 'есть «Продолжить»'); await fit(f, tag + 'меню с «Продолжить» — '); await shot(pg, f'menu-{size[0]}'); await f.click('#btn-continue')
    T.check(await ev('JSON.stringify(G.p.map(p => p.m.join("")))') == st and await ev('settings.snd') is False, tag + 'партия и настройки продолжились')
    # доиграть до победы
    await f.evaluate("() => { window.__fin = []; const o = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a); return o(...a); }; }")
    for x, y in CELLS[1:]:
        await ready(f); await ev(f'tap({x}, {y})')
    await f.wait_for_selector('#ov-over.open', timeout=8000); await fit(f, tag + 'победа — '); await pg.wait_for_timeout(300); await shot(pg, f'win-{size[0]}')
    fin = await f.evaluate('__fin'); T.check(len(fin) == 1 and fin[0][0] == 'win' and fin[0][1] == {'score': 21, 'lower': True, 'mode': 'easy'}, tag + 'победа записана один раз, счёт — выстрелы', fin)
    T.check(await ev('Save.get()') is None and await f.inner_text('#o-t') == 'Победа', tag + 'сохранение убрано после конца')
    await f.click('#ov-over [data-close]'); await shot(pg, f'reveal-{size[0]}'); await f.click('#btn-pause'); await f.click('#btn-again'); T.check(await ev('scr') == 'place', tag + '«Ещё раз» — новая расстановка')
    # проигрыш: без счёта
    await f.click('#p-rand'); await f.click('#p-ok'); await ev("G.p[0].ships.slice(1).forEach(s => Sea.cells(s).forEach(([x, y]) => Sea.fire(G.p[0], x, y)))"); await ev('Sea.cells(G.p[0].ships[0]).slice(1).forEach(([x, y]) => Sea.fire(G.p[0], x, y))'); await ev('land(1, G.p[0], G.p[0].ships[0].x, G.p[0].ships[0].y)')
    await f.wait_for_selector('#ov-over.open', timeout=8000); fin = await f.evaluate('__fin'); T.check(len(fin) == 2 and fin[1] == ['loss', {'mode': 'easy'}], tag + 'поражение записано без счёта', fin)
    T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def keyboard(b):
    tag = 'Морской бой, клавиатура: '; c, pg, f = await opened(b, (1280, 800)); ev = lambda s: f.evaluate('s => __ev(s)', s)
    await f.focus('#btn-ai'); await pg.keyboard.press('Enter'); await f.focus('#p-rand'); await pg.keyboard.press('Enter'); await ev(f'PL.ships = {FLEET}'); await f.focus('#cv-place'); await pg.keyboard.press('Enter')
    for _ in range(9): await pg.keyboard.press('Enter')
    await pg.keyboard.press('ArrowRight'); T.check(await ev('[PL.sel.x, PL.sel.y].join()') == '7,6', tag + 'стрелка двигает выбранный корабль', await ev('[PL.sel.x, PL.sel.y].join()'))
    await f.focus('#p-ok'); await pg.keyboard.press('Enter'); await ev(f"G.p[1] = Sea.side({FLEET}, 'Компьютер'); fleets()"); await pg.keyboard.press('ArrowUp'); T.check(await ev('cur.join()') == '4,4' and 'Д-5' in await f.inner_text('#live'), tag + 'клетка выбрана и названа вслух', await f.inner_text('#live'))
    await pg.keyboard.press('Enter'); await pg.wait_for_timeout(500); T.check(await ev('G.p[1].m[44]') == 2 and 'Попали' in await f.inner_text('#live'), tag + 'Enter стреляет', await f.inner_text('#live'))
    await pg.keyboard.press('p'); T.check(await f.locator('#ov-pause.open').count() == 1, tag + 'P — пауза'); await pg.keyboard.press('Escape'); T.check(await f.locator('#ov-pause.open').count() == 0, tag + 'Esc закрывает'); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def two(b, label, size):
    """Вдвоём на одном телефоне: чужой флот не виден ни минуты, между ходами — экран передачи."""
    tag = f'Морской бой вдвоём {label}: '; c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s); await f.evaluate("() => { window.__fin = 0; KuArcade.finish = () => __fin++; }")
    await f.click('#btn-hot'); await f.click('#p-rand'); await f.click('#p-ok'); T.check(await ev('scr') == 'pass' and not await f.locator('#cv-place').is_visible(), tag + 'после расстановки — передача'); await fit(f, tag + 'передача — '); await shot(pg, f'pass-{size[0]}')
    await f.click('#ps-ok'); T.check(await ev('PL.ships.length') == 0 and 'Игрок 2' in await f.inner_text('#p-t'), tag + 'второй расставляет с чистого поля'); await f.click('#p-rand'); await f.click('#p-ok'); await f.click('#ps-ok')
    await ev(f"G.p = [Sea.side({FLEET}, 'Игрок 1'), Sea.side({FLEET}, 'Игрок 2')]; names()"); await tap(pg, f, 9, 9); await f.wait_for_function("__ev('scr') === 'pass'", timeout=5000); T.check(not await f.locator('#cv-me').is_visible() and 'Игрок 2' in await f.inner_text('#ps-t'), tag + 'промах — передача телефона')
    await f.click('#ps-ok'); T.check(await ev('[G.view, G.turn, G.p[0].m.reduce((a, b) => a + b), foeB().name].join()') == '1,1,0,Игрок 1', tag + 'поле развернулось ко второму'); await fit(f, tag + 'бой — ')
    for x, y in CELLS: await ready(f); await ev(f'tap({x}, {y})')
    await f.wait_for_selector('#ov-over.open', timeout=8000); T.check(await f.inner_text('#o-t') == 'Победил игрок 2' and await f.evaluate('__fin') == 0, tag + 'победитель назван, опыт не просится', await f.inner_text('#o-t'))
    T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_battleship(b):
    """Против компьютера и вдвоём."""
    for label, size in sizes().items(): await computer(b, label, size); await two(b, label, size)
    if not os.environ.get('SCREEN') or os.environ['SCREEN'] == '1280': await keyboard(b)


async def t_battlelook(b):
    """Оба вида графики в четырёх темах: поле рисуется, слова читаются."""
    ratio = """() => { const lum = c => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, out = [];
      const bg = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor, a = c.match(/[\\d.]+/g); if (a && (a.length < 4 || +a[3] > .9)) return c; } return getComputedStyle(document.documentElement).getPropertyValue('--bg1').replace(/#(..)(..)(..)/, (_, r, g, b) => `rgb(${[r, g, b].map(x => parseInt(x, 16))})`); };
      for (const e of document.querySelectorAll('.s.on :is(button, small, b, p), .ku-overlay.open :is(button, h2, p, span)')) { if (!e.checkVisibility() || !e.textContent.trim() || e.disabled || e.closest('.m-head')) continue; const s = getComputedStyle(e); if (s.webkitBackgroundClip === 'text') continue; /* заголовок-переливом — общий для всех игр */ const a = lum(s.color), z = lum(bg(e)), r = (Math.max(a, z) + .05) / (Math.min(a, z) + .05), big = parseFloat(s.fontSize) >= 22; if (r < (big ? 3 : 4.5)) out.push([e.id || e.textContent.trim().slice(0, 16), r.toFixed(2)]); } return out; }"""
    for label, size in sizes().items():
        if size[0] not in (390, 1280): continue
        c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s); seen = set()
        for art in ('original', 'neon'):
            for t in ('neon', 'light', 'dark', 'warm'):
                tag = f'Морской бой {label}, {art}, {t}: '; await f.evaluate("([a, t]) => { KuTheme.setArt ? KuTheme.setArt(a) : KuTheme.art(a); KuTheme.set(t); }", [art, t]); await pg.wait_for_timeout(150)
                T.check(await f.evaluate('[KuTheme.art(), document.documentElement.dataset.theme]') == [art, t], tag + 'вид и тема включены', await f.evaluate('[KuTheme.art(), document.documentElement.dataset.theme]'))
                await ev('toMenu()'); bad = await f.evaluate(ratio); await shot(pg, f'look-menu-{size[0]}-{art}-{t}')
                await ev("startPlace('ai')"); await f.click('#p-rand'); bad += await f.evaluate(ratio)
                await ev(f"begin('ai', [Sea.side({FLEET}, 'Вы'), Sea.side({FLEET}, 'Компьютер')], {{ lvl: 'easy' }}); show('battle'); for (const [x, y] of [[0,2],[1,2],[2,2],[5,2],[8,8],[4,9]]) Sea.fire(G.p[1], x, y); for (const [x, y] of [[0,0],[0,6],[7,8]]) Sea.fire(G.p[0], x, y); names()")
                await pg.wait_for_timeout(200); bad += await f.evaluate(ratio); await shot(pg, f'look-{size[0]}-{art}-{t}'); seen.add(await ev("fcv.toDataURL().length + ':' + [...fcv.getContext('2d').getImageData(fcv.width - 40, fcv.height - 20, 1, 1).data].join()"))
                await f.click('#btn-pause'); bad += await f.evaluate(ratio); await f.click('#ov-pause [data-close]'); T.check(not bad, tag + 'текст контрастный', bad)
        await f.evaluate("() => document.querySelectorAll('[data-ku-theme]').forEach(b => { if (!b.firstChild) b.textContent = '◐ Тема'; })"); await ev('toMenu()'); await fit(f, f'Морской бой {label}: меню с кнопкой «Тема» — '); await shot(pg, f'theme-menu-{size[0]}')
        await ev("begin('ai', [Sea.side(Sea.random(), 'Вы'), Sea.side(Sea.random(), 'Компьютер')], { lvl: 'easy' }); show('battle')"); await f.click('#btn-pause'); await fit(f, f'Морской бой {label}: пауза с кнопкой «Тема» — '); await shot(pg, f'theme-pause-{size[0]}')
        T.check(len({s.split(':')[1] for s in seen}) >= 2, f'Морской бой {label}: два вида графики отличаются', seen); T.check(not pg.errs, f'Морской бой {label}, вид: без ошибок', pg.errs[:3]); await c.close()


async def t_battlenet(b):
    """По сети: два игрока, свой флот не уходит сопернику, возвращение в бой, итог, реванш, сдача."""
    tag = 'Морской бой по сети: '; c1, p1, f1 = await opened(b, (360, 640), True, 'Айдай'); c2, p2, f2 = await opened(b, (1280, 800), True, 'Тимур'); E = lambda f, s: f.evaluate('s => __ev(s)', s)
    await f1.click('#btn-net'); await f1.locator('text=/создать комнату/i').first.click(); code = []
    for _ in range(40):
        code = T.sql("select id from private.rooms where game = 'battleship'")
        if code: break
        await p1.wait_for_timeout(200)
    await f2.click('#btn-net'); await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click()
    for f in (f1, f2): await f.wait_for_function("__ev('scr') === 'place'", timeout=15000)
    T.check('осталось' in await f1.inner_text('#p-s') and 'Тимур' in await f1.inner_text('#p-s'), tag + 'видны соперник и время', await f1.inner_text('#p-s')); await fit(f1, tag + 'расстановка — '); await fit(f2, tag + 'расстановка, компьютер — ')
    for f in (f1, f2):
        await f.click('#p-rand'); await E(f, f'PL.ships = {FLEET}; drawDock()'); await f.click('#p-ok')
        if f is f1: await f1.wait_for_function("__ev('scr') === 'wait'", timeout=8000); await p1.wait_for_timeout(700); await fit(f1, tag + 'ожидание — '); await shot(p1, 'net-wait-360')
    for f in (f1, f2): await f.wait_for_function("__ev('scr === \"battle\" && !!G')", timeout=15000)
    T.check(await E(f1, 'foeB().ships.length') == 0 and 'fleets":null' in await E(f1, 'JSON.stringify(NET.sess.room.state)'), tag + 'чужой флот не приходит')
    A, B, pa, pb = (f1, f2, p1, p2) if await E(f1, 'G.turn') == 0 else (f2, f1, p2, p1); await tap(pa, A, 0, 0); await A.wait_for_function("__ev('G.p[1].m[0]') === 2", timeout=8000); await B.wait_for_function("__ev('G.p[0].m[0]') === 2", timeout=8000)
    T.check(await E(A, 'G.turn') == 0 and await E(B, 'G.turn') == 1, tag + 'попадание видно обоим, ход остался'); T.check(await A.locator('#tm').is_visible(), tag + 'идёт отсчёт времени')
    for f, n in ((f1, 360), (f2, 1280)): await fit(f, tag + f'бой {n} — ')
    await shot(p1, 'net-battle-360'); await shot(p2, 'net-battle-1280')
    for q in ("false, 'hit', 9, 9, 0", "false, 'sunk', 9, 9, 4", "true, 'sunk', 9, 9, 4", "true, 'miss', 9, 9, 0", "false, 'miss', 9, 9, 0"): await E(f1, f"tell({q}, 'Александра-Мария Длинноимённая')"); await fit(f1, tag + f'надпись ({q}) — ')
    await tap(pa, A, 9, 9); await B.wait_for_function("__ev('G.turn') === 0", timeout=8000); T.check('Ваш ход' in await B.inner_text('#st-t'), tag + 'промах — ход соперника', await B.inner_text('#st-t'))
    # закрыл приложение и вернулся в тот же бой
    await pb.evaluate('closeApp()'); B2 = await T.launch(pb, 'battleship'); await B2.wait_for_selector('#btn-resume-net:not([hidden])', timeout=8000); await fit(B2, tag + 'меню с возвращением — '); await B2.click('#btn-resume-net'); await B2.wait_for_function("__ev('scr === \"battle\" && !!G')", timeout=8000)
    T.check(await E(B2, '[G.turn, G.p[0].m[0], G.p[0].m[99], G.p[0].ships.length].join()') == '0,2,1,10', tag + 'вернулся в бой: поле и ход на месте', await E(B2, '[G.turn, G.p[0].m[0], G.p[0].m[99], G.p[0].ships.length].join()'))
    if B is f1: f1 = B2
    else: f2 = B2
    B = B2
    for x, y in CELLS:
        await B.wait_for_function("__ev('!!G && !G.busy && G.turn === 0')", timeout=8000); await tap(pb, B, x, y); await B.wait_for_function(f"__ev('G.p[1].m[{y * 10 + x}]') === 2", timeout=8000)
    for f in (A, B): await f.wait_for_selector('#ov-over.open', timeout=10000)
    T.check([await B.inner_text('#o-t'), await A.inner_text('#o-t')] == ['Победа', 'Поражение'], tag + 'итог у обоих'); await B.wait_for_selector('#o-xp div', timeout=8000); await A.wait_for_selector('#o-xp div', timeout=8000)
    T.check('+25' in await B.inner_text('#o-xp') and '+20' in await B.inner_text('#o-xp') and '+5' in await A.inner_text('#o-xp'), tag + 'опыт показан настоящий', [await B.inner_text('#o-xp'), await A.inner_text('#o-xp')]); T.check(T.sql("select count(*) from matches where game = 'battleship'") == ['1'], tag + 'партия засчитана один раз')
    for f, n in ((f1, 360), (f2, 1280)): await fit(f, tag + f'итог {n} — ')
    await shot(p1, 'net-over-360'); await shot(p2, 'net-over-1280')
    # реванш — только если согласны оба
    await B.click('#btn-again'); await A.wait_for_function("document.getElementById('o-n').textContent.includes('хочет ещё партию') && !document.getElementById('o-n').hidden", timeout=8000); T.check(await E(B, 'scr') == 'battle' and await B.locator('#btn-again').is_disabled(), tag + 'реванш ждёт согласия'); await A.click('#btn-again')
    for f in (A, B): await f.wait_for_function("__ev('scr') === 'place'", timeout=8000)
    # время вышло: клиенты сами просят сервер — сначала флоты ставятся случайно, потом пропускается ход
    late = lambda: T.sql("set kuapp.battle = 'on'; update private.rooms set ver = ver + 1, state = state || '{\"dl\":1}' where game = 'battleship' and status = 'playing'"); late()
    for f in (A, B): await f.wait_for_function("__ev('scr === \"battle\" && !!G && !G.over')", timeout=15000)
    T.check(await E(A, 'Sea.valid(G.p[0].ships)') and await E(B, 'Sea.valid(G.p[0].ships)'), tag + 'не успел расставить — корабли поставлены случайно'); turn = await E(A, 'G.turn'); late()
    await A.wait_for_function(f"__ev('G.turn') === {1 - turn}", timeout=15000); T.check('пропуск 1 из 3' in (await A.inner_text('#st-s') + await B.inner_text('#st-s')).lower(), tag + 'не успел выстрелить — ход у соперника', [await A.inner_text('#st'), await B.inner_text('#st')])
    # «Назад» бой не бросает, сдаться — отдельной кнопкой и после вопроса
    await pa.go_back(); await pa.wait_for_timeout(300); T.check(await A.locator('#ov-pause.open').count() == 1 and await A.locator('#btn-giveup').is_visible(), tag + '«Назад» — пауза'); await fit(A, tag + 'пауза — '); await A.click('#btn-giveup'); await A.wait_for_selector('.ku-dialog'); await A.locator('.ku-dialog .ku-btn', has_text='Сдаться').click()
    for f in (A, B): await f.wait_for_selector('#ov-over.open', timeout=10000)
    T.check(await A.inner_text('#o-t') == 'Поражение' and 'вышел из боя' in await B.inner_text('#o-s'), tag + 'сдача — поражение', [await A.inner_text('#o-t'), await B.inner_text('#o-s')]); T.check(T.sql("select count(*) from matches where game = 'battleship'") == ['2'], tag + 'сдача засчитана')
    for p in (p1, p2): T.check(not p.errs, tag + 'без ошибок', p.errs[:3])
    await c1.close(); await c2.close()
