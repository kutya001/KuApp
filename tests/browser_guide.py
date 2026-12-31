"""Группа guide: обучение при первом запуске, «Как играть», раздел «Инструкции»; острова меню — читаемость на матовом фоне и число слоёв размытия.
   Общие функции берутся из запущенного browser_test.py. SCREEN=390 — один размер экрана; SHOTS=папка — сохранить снимки."""
import io, sys
from PIL import Image
from browser_menu import fits, screens, shot, THEMES

T = sys.modules['__main__']
OPEN = "!!document.querySelector('.kg-d[open]')"
STEP = "[...document.querySelectorAll('.kg-dots button')].findIndex(b => b.hasAttribute('aria-current'))"


def lum(p): return sum(k * (v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4) for k, v in zip((.2126, .7152, .0722), (x / 255 for x in p[:3])))
def ratio(a, b): return (max(a, b) + .05) / (min(a, b) + .05)


async def contrast(pg, css):
    """Наименьший контраст надписей внутри css с тем, что на самом деле под ними: снимок без текста, цвет — из стилей."""
    boxes = await pg.evaluate("""css => [...document.querySelectorAll(css)].filter(e => e.checkVisibility() && e.textContent.trim() && !e.children.length).map(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), p = document.createElement('canvas').getContext('2d');
      p.fillStyle = getComputedStyle(e).color; p.fillRect(0, 0, 1, 1); const at = (x, y) => { const h = document.elementFromPoint(x, y); return h === e || e.contains(h) }; return { seen: at(r.left + 1, r.top + 2) && at(r.right - 1, r.bottom - 2), t: e.textContent.trim().slice(0, 20), c: [...p.getImageData(0, 0, 1, 1).data], r: [r.left, r.top, r.right, r.bottom] } }).filter(b => b.seen && b.r[0] >= 0 && b.r[1] >= 0 && b.r[2] <= innerWidth && b.r[3] <= innerHeight)""", css)
    st = await pg.add_style_tag(content=f"{css}{{color:transparent!important}}"); im = Image.open(io.BytesIO(await pg.screenshot())).convert('RGB'); await st.evaluate('e => e.remove()')
    out = []
    for b in boxes:
        x0, y0, x1, y1 = map(int, b['r']); px = [im.getpixel((x, y)) for x in range(x0, max(x1, x0 + 1), 4) for y in range(y0, max(y1, y0 + 1), 3)]
        out.append((round(min(ratio(lum(b['c']), lum(p)) for p in px), 2), b['t']))
    return sorted(out)[:3] or [(0, 'надписей нет')]


async def t_guide(b):
    check, sql = T.check, T.sql; T.open_new()
    for label, size in screens():
        tag = f'Обучение {label}: '; phone = size[0] < 960
        c = await T.context(b, size, guide=True); pg = await T.home(c); ev = pg.evaluate; opened = lambda: ev(OPEN)
        # знакомство: карточка на Главной, само ничего не открывается
        check(await pg.locator('.meet').count() == 1 and not await opened(), tag + 'новичку предложено знакомство, окно само не выскакивает'); await shot(pg, 'знакомство')
        await pg.click('[data-meet=open]'); await pg.wait_for_selector('.kg-d[open]'); await fits(pg, tag, 'окно-обучения')
        n = await pg.locator('.kg-p').count(); check(n == 5 and await ev(STEP) == 0, tag + 'шаги и советы на месте', n)
        r = await ev("document.querySelector('.kg-p p').textContent"); check(('слева' in r) == (not phone), tag + 'текст для телефона и компьютера свой', r)
        for i in range(1, n): await pg.click('[data-g=next]'); await pg.wait_for_timeout(450); check(await ev(STEP) == i and await ev("(() => { const t = document.querySelector('.kg-t'), p = t.children[" + str(i) + "].getBoundingClientRect(), r = t.getBoundingClientRect(); return Math.abs(p.left - r.left) < 2 && [...t.children].every(e => e.scrollWidth <= e.clientWidth + 1) })()"), tag + f'«Дальше»: шаг {i + 1}')
        check('Понятно' in await pg.inner_text('[data-g=next]'), tag + 'на последнем шаге — «Понятно»'); await pg.keyboard.press('ArrowLeft'); await pg.wait_for_timeout(450); check(await ev(STEP) == n - 2, tag + 'стрелка листает назад')
        await pg.go_back(); await pg.wait_for_timeout(150); check(not await opened() and not await pg.locator('.meet').count(), tag + '«Назад» закрывает, карточка больше не нужна')
        # первый запуск игры: один раз
        f = await T.launch(pg, 'tetris'); await pg.wait_for_selector('.kg-d[open]', timeout=6000); check(await ev("document.querySelector('.kg-d').dataset.guide") == 'tetris' and 'удерживайте' in await pg.inner_text('.kg-n'), tag + 'первый запуск игры показал обучение'); await fits(pg, tag, 'первый-запуск')
        await pg.click('.kg-skip'); await pg.wait_for_timeout(200); check(not await opened() and await ev("appOpen() && document.activeElement.id === 'app-iframe'"), tag + '«Пропустить»: игра открыта, клавиатура у неё')
        # «←» удерживают: меню рамки; обычное нажатие — шаг назад
        await pg.locator('#btn-float-back').hover(); await pg.mouse.down(); await pg.wait_for_selector('.fr-menu[open]'); await pg.mouse.up(); await pg.wait_for_timeout(200)
        check(await ev("appOpen() && !!document.querySelector('.fr-menu[open]')"), tag + 'удержание «←» открывает меню, игра на месте'); await fits(pg, tag, 'меню-рамки')
        await pg.click('[data-f=howto]'); await pg.wait_for_selector('.kg-d[open]'); check(not await pg.locator('.kg-n').count(), tag + '«Как играть» во время игры'); await pg.click('.kg-skip')
        await f.evaluate("KuArcade.theme && KuArcade.theme()"); 
        if await f.locator('[data-howto]').count(): await f.locator('[data-howto]').click(); await pg.wait_for_selector('.kg-d[open]'); check(True, tag + '«Как играть» из окна «Тема» в игре'); await pg.click('.kg-skip')
        else: check(False, tag + '«Как играть» из окна «Тема» в игре', 'кнопки нет')
        await pg.locator('#btn-float-back').click(); await pg.wait_for_timeout(300); check(not await ev('appOpen()'), tag + 'обычное нажатие «←» — шаг назад')
        await T.launch(pg, 'tetris'); await pg.wait_for_timeout(1700); check(not await opened(), tag + 'второй раз обучения нет'); await ev('closeApp()')
        # нет файла, битый файл, нет сети: приложение открывается как обычно
        await c.route('**/shared/guides/snake.json', lambda r: r.fulfill(status=404, body='')); await c.route('**/shared/guides/pong.json', lambda r: r.fulfill(body='{"steps": 5}')); await c.route('**/shared/guides/dino.json', lambda r: r.abort())
        for app in ('snake', 'pong', 'dino'): await T.launch(pg, app); await pg.wait_for_timeout(1300); check(await ev('appOpen()') and not await opened(), tag + f'без инструкции {app} открывается'); await ev('closeApp()')
        # в тексте не разметка
        await c.route('**/shared/guides/2048.json', lambda r: r.fulfill(json={'about': '<b>x</b>', 'steps': [{'icon': '<i>', 'title': '<img src=x onerror=window.bad=1>', 'text': '<script>window.bad=1</script>'}]}))
        await ev("Guides.open('2048')"); await pg.wait_for_selector('.kg-d[open]'); check(await ev("!window.bad && !document.querySelector('.kg-d img')"), tag + 'текст инструкции экранирован'); await pg.click('.kg-skip')
        # окно приложения и раздел
        await ev("go('games')"); await pg.locator('.tile .more[data-more=tetris]').click(); await pg.click('[data-k=howto]'); await pg.wait_for_selector('.kg-d[open]'); check(not await pg.locator('.dlg.app').count(), tag + '«Как играть» в окне приложения'); await pg.click('.kg-skip')
        await pg.click('.top .howto' if phone else '#side-sett [data-go=guides]'); await pg.wait_for_selector('[data-topic=back]'); await fits(pg, tag, 'инструкции')
        r = await ev("[[...document.querySelectorAll('[data-topic]')].map(b => b.dataset.topic).sort().join(), document.querySelectorAll('#gd-list [data-howto]').length - 1 === allGames().filter(g => !g.lock).length]"); check(r == ['account,back,chat,install,kids,look,online', True], tag + 'общие темы и все приложения', r)
        await pg.fill('#gd-find', 'удерживайте'); check(await ev("[...document.querySelectorAll('[data-topic]')].map(b => b.dataset.topic).join()") == 'back', tag + 'поиск внутри текста'); await pg.fill('#gd-find', 'запас'); await pg.wait_for_function("document.querySelector('#gd-list [data-howto=tetris]')"); check(True, tag + 'поиск внутри инструкций к играм')
        await pg.fill('#gd-find', 'ыыы'); check('Ничего не нашлось' in await pg.inner_text('#gd-list'), tag + 'пустой поиск'); await fits(pg, tag, 'инструкции-пусто'); await pg.go_back(); check(await ev("page === 'guides' && !!document.querySelector('[data-topic=online]')"), tag + '«Назад» снимает поиск')
        await pg.click('[data-topic=online]'); await pg.wait_for_selector('.kg-d[open]'); await pg.click('.kg-skip'); await pg.click('[data-gd=off]'); check(await ev("Seen.has('любое')"), tag + 'показ при запуске выключается'); await pg.click('[data-gd=on]'); check(await ev("!Seen.has('любое')"), tag + 'и включается')
        await pg.go_back(); check(await ev('page') == 'home', tag + '«Назад» — на Главную')
        # игру уже открывали до появления обучения
        await ev("store.set(LS.launches, JSON.stringify({ ...launches(), sudoku: 1 }))"); await c.route('**/shared/guides/sudoku.json', lambda r: r.fulfill(json={'about': 'x', 'steps': [{'icon': '1', 'title': 'x', 'text': 'x'}]})); await T.launch(pg, 'sudoku'); await pg.wait_for_timeout(1500); check(not await opened() and await ev("Seen.has('sudoku')"), tag + 'знакомой игре обучение не навязывается'); await ev('closeApp()')
        check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        # острова: надписи читаются поверх любого содержимого, размытых слоёв немного, пункт «Чат» помещается
        c = await T.context(b, size); pg = await T.home(c); ev = pg.evaluate; tag = f'Острова {label}: '
        await ev("(() => { store.set(LS.launches, JSON.stringify({ snake: Date.now(), sudoku: Date.now() - 9e6 })); store.set(LS.favs, '[\"tetris\",\"2048\",\"pacman\"]'); go('games') })()")
        blur = "[...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && getComputedStyle(e).backdropFilter !== 'none').length"
        check(await ev(blur) <= 2, tag + 'размытых слоёв в каталоге не больше двух', await ev(blur))
        for th in THEMES:
            await ev(f"KuTheme.set('{th}')"); low = []
            for y in (0, 180, 420): await ev(f"$('tab-apps').scrollTop = {y}"); await pg.wait_for_timeout(120); low += await contrast(pg, ':is(.bnav span,.side span,.top b,.chip)'); 
            await shot(pg, 'каталог-' + th)
            for p in ('home', 'settings', 'profile', 'guides'): await ev(f"go('{p}')"); await pg.wait_for_timeout(200); low += await contrast(pg, ".page:not([hidden]) :is(small,b,h2,h3,p,.name,.muted,.btn)")
            check(min(low)[0] >= 4.5, tag + f'{th}: контраст надписей не ниже 4,5', sorted(low)[:4]); await ev("go('games')")
        await ev("KuTheme.set('light'); openSett('view')"); await pg.click('[data-act=glass-off]'); check(await ev(blur) == 0, tag + 'сплошные панели: размытия нет'); await pg.click('[data-act=glass-on]')
        await ev("(() => { PAGES.chat = { label: 'Чат', icon: 'send', render() {} }; renderNav() })()"); r = await ev("[...document.querySelectorAll('.bnav button, .side-nav button')].filter(b => b.offsetWidth).map(b => [b.innerText.trim(), b.scrollWidth <= b.clientWidth + 1, b.getBoundingClientRect().width >= 40])"); check(any(x[0] == 'Чат' for x in r) and all(x[1] and x[2] for x in r) and await ev("$('bnav').scrollWidth <= $('bnav').clientWidth + 1"), tag + 'место для «Чата» есть', r); await shot(pg, 'меню-с-чатом')
        check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

    # облако: увиденное на одном устройстве на другом не повторяется, списки складываются без вопросов
    c = await T.context(b, guide=True); pg = await T.home(c); name = await T.register(pg, 'Два устройства'); await pg.evaluate("Seen.add('tetris'); Saves.sync()")
    c2 = await T.context(b, guide=True); p2 = await T.home(c2); await p2.evaluate("Seen.add('snake')"); await T.login(p2, name); await p2.evaluate('Saves.sync()')
    check(await p2.evaluate("Seen.has('tetris') && Seen.has('snake')") and not await p2.locator('dialog[open]').count(), 'Обучение: второе устройство знает увиденное на первом, вопросов нет', await p2.evaluate("[Seen.all(), Saves.status]"))
    await pg.evaluate("Seen.add('pong'); Saves.push()"); await p2.evaluate("Seen.add('dino'); Saves.push()"); await pg.evaluate('Saves.sync()')
    r = await pg.evaluate("Object.keys(Seen.all()).sort().join()"); check(r == 'dino,pong,snake,tetris' and not await p2.locator('dialog[open]').count(), 'Обучение: одновременные правки сложились', r)
    check(not pg.errs + p2.errs, 'Обучение, облако: без ошибок', pg.errs + p2.errs); await c.close(); await c2.close()
