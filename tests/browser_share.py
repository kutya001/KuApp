"""Группа share для browser_test.py: «Поделиться» с KuApp — настоящая форма POST через Service Worker, «Входящие» дневника, файл .md, код, вход, без сети. Тексты выдуманы.
SCREEN=390 — один экран. Меню «Поделиться» самого Android здесь не проверяется: браузер проверок его не показывает."""
import __main__ as T, os, pathlib

MD = '---\ntags: [поход, дом]\n---\n# План похода\n\nВзять **нож** и <img src=x onerror="window.hit=1">\n\n## Еда\n- рис\n- [ ] Купить чай\n\n```js\nconst a = 1;\n```\n'
# подключение в apps/diary/index.html ставит другая часть работы; нет его — подставляем сами
INJECT = """() => { if (document.querySelector('script[src="js/inbox.js"]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/inbox.css'; document.head.append(l); const s = document.createElement('script'); s.src = 'js/inbox.js'; document.body.append(s); }"""
POST = """([action, o]) => { const f = document.createElement('form'); f.method = 'POST'; f.enctype = 'multipart/form-data'; f.action = action; const add = (n, v) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; f.append(i); };
  add('title', o.title || ''); add('text', o.text || ''); add('url', ''); const d = new DataTransfer(); for (const [n, t, type] of o.files || []) d.items.add(new File([typeof t === 'string' ? t : Uint8Array.from(t)], n, { type: type || '' })); const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.name = 'files'; i.files = d.files; f.append(i); document.body.append(f); f.submit(); }"""


async def t_share(b):
    check = T.check; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS'); inject = 'inbox.js' not in (T.ROOT / 'apps/diary/index.html').read_text('utf-8')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Поделиться {w}×{h}: '; c = await T.context(b, (w, h), sw='allow'); c.set_default_timeout(12000); pg = await c.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200])); logs = []; pg.on('console', lambda m: logs.append(m.text))
        await pg.emulate_media(reduced_motion='reduce'); await c.add_init_script("Object.defineProperty(window, 'launchQueue', { value: { setConsumer: f => { window.__open = f; } }, configurable: true })")

        async def frame():
            for _ in range(120):
                f = next((f for f in pg.frames if '/apps/diary/' in f.url), None)
                try:
                    if f and inject and await f.evaluate("document.readyState === 'complete'"): await f.evaluate(INJECT)
                    if f and await f.evaluate("typeof KuInbox === 'object' && Store.state !== 'load'"): return f
                except Exception: pass
                await pg.wait_for_timeout(100)
            await shot('fail'); raise RuntimeError('дневник не открылся: ' + str([f.url for f in pg.frames]) + str(pg.errs))

        async def send(base='app/', wait=True, **o):
            async with pg.expect_navigation(url=lambda u: 'share' not in u or '?share=' in u): await pg.evaluate(POST, [T.URL + base + 'share', o])
            if wait: f = await frame(); await f.wait_for_selector('.sheet'); return f

        async def shot(n):
            if shots: await pg.wait_for_timeout(250); await pg.screenshot(path=f'{shots}/share-{n}-{w}.png')

        async def fit(f, n):
            r = await f.evaluate("""() => { const bad = [], S = document.querySelector('.sheet'), R = S?.getBoundingClientRect(); if (document.documentElement.scrollWidth > innerWidth) bad.push('страница шире экрана'); if (S && S.scrollWidth > S.clientWidth + 1) bad.push('окно шире себя');
              for (const e of (S || document.querySelector('.inb')).querySelectorAll('button,input,textarea')) { if (!e.checkVisibility() || e.closest('.md,.cm-editor,.tagc')) continue; const r = e.getBoundingClientRect(); if (R && (r.left < R.left - 1 || r.right > R.right + 1)) bad.push('вылезло: ' + e.outerHTML.slice(0, 90)); if (r.height < 43.5) bad.push('мелко: ' + e.outerHTML.slice(0, 90)); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) bad.push('обрезано: ' + e.textContent); if (r.left < 64 && r.top < 64) bad.push('под «←»: ' + e.outerHTML.slice(0, 90)); } return bad.slice(0, 5); }""")
            check(r == [], tag + n + ': всё на месте', r)
        left = lambda: pg.evaluate('KuShare.list().then(l => l.length)')
        pages = lambda f: f.evaluate("Store.all().filter(p => !p.day).map(p => p.title).sort()")

        # без входа: сначала вход, присланное ждёт
        await pg.goto(T.URL + 'app/'); await T.ready(pg); await pg.evaluate('navigator.serviceWorker.ready.then(() => 1)'); await pg.wait_for_function('!!navigator.serviceWorker.controller')
        await send(wait=False, title='Статья о реках', text='https://example.com/rivers?a=1'); f = await frame(); await f.wait_for_selector('.inb .says'); check('Войдите' in await f.inner_text('.inb') and await left() == 1 and not await pg.evaluate('location.search'), tag + 'без входа присланное лежит на устройстве'); await shot('login')
        await pg.wait_for_function('Later.done'); await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())"); login = await T.register(pg, 'Автор'); f = await frame(); await f.wait_for_selector('.sheet'); check(await f.input_value('#i-title') == 'Статья о реках' and await f.locator('#i-md a[href="https://example.com/rivers?a=1"]').inner_text() == 'Статья о реках', tag + 'вошли — окно открылось само, ссылка разобрана', await f.input_value('#i-text')); await fit(f, 'ссылка'); await shot('link')
        check(await f.get_attribute('[data-to=note]', 'aria-pressed') == 'true' and await pages(f) == [], tag + 'по умолчанию «Заметка», без нажатия ничего не записано'); check(await f.evaluate("document.activeElement.tagName") == 'BUTTON', tag + 'клавиатура сама не выскакивает')
        # «Решу позже», строка на «Главном»
        await f.fill('#i-title', 'Про реки'); await f.click('#i-later'); await f.wait_for_selector('.inb [data-act=inbox]'); check('Вам прислали: 1' in await f.inner_text('.inb'), tag + 'строка на «Главном»'); await fit(f, 'строка'); await shot('home')
        await f.evaluate("(Store.pull(), draw())"); await pg.wait_for_timeout(300); check(await f.locator('.inb').count() == 1, tag + 'строка одна и переживает перерисовку')
        await f.click('.inb [data-act=inbox]'); check(await f.input_value('#i-title') == 'Про реки', tag + 'правка не потерялась'); await f.click('[data-to=task]'); check('](' not in await f.input_value('#i-text'), tag + 'в примечании задачи ссылка обычным адресом'); await fit(f, 'задача'); await shot('task'); await f.click('#i-ok'); await f.wait_for_function("!sheetEl && Store.tasks.length === 1 && !Store.tasks[0].wait"); check(await f.evaluate("[Store.tasks[0].title, Store.tasks[0].note]") == ['Про реки', 'Статья о реках: https://example.com/rivers?a=1'], tag + 'задача с ссылкой в примечании', await f.evaluate("Store.tasks[0].note")); await f.wait_for_function("KuInbox.count === 0"); check(await left() == 0, tag + 'разобранное с устройства убрано')
        # файл .md: заметка, двойное нажатие, чужая разметка
        f = await send(files=[['поход.md', MD, 'text/markdown']]); check(await f.get_attribute('[data-to=task]', 'aria-pressed') == 'true', tag + 'последний выбор запомнен'); await f.click('[data-to=note]'); check(await f.input_value('#i-title') == 'План похода' and await f.locator('#i-md strong').count() == 1 and 'План похода' not in await f.inner_text('#i-md'), tag + '.md: название из заголовка, текст без повтора, разметка видна'); check(await f.locator('#i-md img').count() == 0 and not await f.evaluate('!!window.hit'), tag + 'чужой HTML — просто текст'); await fit(f, 'файл'); await shot('md')
        await f.click('#i-see'); check(await f.is_visible('#i-text'), tag + 'текст можно править'); await fit(f, 'правка'); await shot('edit'); await f.evaluate("(b => { b.click(); b.click(); })(document.querySelector('#i-ok'))"); await f.wait_for_function("!sheetEl && !!Store.named('План похода')"); await pg.wait_for_timeout(500); check(await pages(f) == ['План похода'] and await f.evaluate("Store.named('План похода').section") == 'notes', tag + 'двойное нажатие — одна заметка', await pages(f)); r = await f.evaluate("[Store.named('План похода').body, typeof Tags === 'undefined' ? [] : Tags.of(Store.named('План похода').body)]"); check('- [ ] Купить чай' in r[0] and '# План' not in r[0] and ('поход' in r[1] or not r[1]), tag + 'теги файла дошли до заметки', r); check(await f.evaluate("Store.get(cur)?.title") == 'План похода', tag + 'открылась сохранённая заметка')
        # обновили страницу: ничего не повторяется
        await pg.reload(); await T.ready(pg); check(await left() == 0 and not await pg.evaluate("location.search"), tag + 'обновление страницы ничего не присылает снова')
        # запись дошла, а ответ — нет: второй раз не пишем
        f = await send(title='Обрыв', text='Строка про обрыв связи'); await f.click('[data-to=note]'); await f.evaluate("(() => { const s = Store.save; Store.save = async (...a) => { await s(...a); Store.save = s; const e = new Error('обрыв'); e.code = 'OFFLINE'; throw e; }; })()"); await f.click('#i-ok'); await f.wait_for_selector('.ku-overlay.open'); await f.evaluate('KuArcade.back()'); check(await f.is_visible('#i-wait') and await left() == 1, tag + 'нет ответа — присланное осталось с пометкой'); await shot('wait'); await f.click('#i-ok'); await f.wait_for_function("!sheetEl"); check((await pages(f)).count('Обрыв') == 1 and await left() == 0, tag + 'дошедшее второй раз не записано', await pages(f))
        # в сегодняшний день
        f = await send(text='Купить билеты\nhttps://example.com/t'); await f.click('[data-to=day]'); await shot('day'); await f.click('#i-ok'); await f.wait_for_function("!sheetEl && !!Store.day(today())"); check(await f.evaluate("Store.day(today()).body") == '## События\n- [Купить билеты](https://example.com/t)', tag + 'ссылка стала пунктом дня', await f.evaluate("Store.day(today()).body"))
        # несколько файлов: мусор отклонён, остальное одной кнопкой; занятое название получает номер
        f = await send(files=[['а.md', '# Первый\n#важное #дом\nодин'], ['б.txt', list('Второй файл'.encode('cp1251')), 'text/plain'], ['в.md', '# План похода\nдругой'], ['г.txt', [0, 1, 2, 255, 0]]]); check(await f.locator('[data-u]').count() == 4 and 'не подходит' in await f.inner_text('.inb-l'), tag + 'четыре файла списком'); await fit(f, 'список'); await shot('many'); await f.locator('[data-u]').nth(3).click(); check('Это не текст' in await f.inner_text('.sheet'), tag + 'двоичный файл отклонён словами'); await fit(f, 'не текст'); await f.click('#i-back')
        await f.click('#i-all'); await f.wait_for_function("!!Store.named('План похода 2')"); await f.wait_for_function('KuInbox.count === 1'); check(await pages(f) == sorted(['План похода', 'Обрыв', 'Первый', 'б', 'План похода 2']) and await f.evaluate("Store.named('б').body") == 'Второй файл' and '#важное' in await f.evaluate("Store.named('Первый').body"), tag + 'все подходящие сохранены, windows-1251 прочитан', await pages(f))
        await f.wait_for_selector('#i-del'); await f.click('#i-del'); await f.wait_for_selector('.ku-overlay.open'); await f.locator('.ku-overlay.open button', has_text='Удалить').click(); await f.wait_for_function("!sheetEl && KuInbox.count === 0"); check(await left() == 0, tag + '«Удалить» убирает с устройства')
        # такое название уже есть
        f = await send(files=[['а.md', '# Первый\nеще раз']]); await f.click('[data-to=note]'); await f.click('#i-ok'); await f.wait_for_selector('.ku-overlay.open'); check('уже есть' in await f.inner_text('.ku-overlay.open'), tag + 'занятое название — объяснили'); await f.evaluate('KuArcade.back()'); await f.evaluate('kuBack()'); check(await f.evaluate('!sheetEl') and await left() == 1, tag + '«Назад» закрывает окно, присланное остаётся')
        # без сети: задача в очереди, заметка ждёт и сохраняется после возвращения связи
        await c.set_offline(True); await f.evaluate("KuInbox.look().then(() => Acts.inbox())"); await f.wait_for_selector('#i-ok'); await f.fill('#i-title', 'Без сети'); await f.click('#i-ok'); await f.wait_for_selector('.ku-overlay.open'); check('Нет связи' in await f.inner_text('.ku-overlay.open') and await left() == 1, tag + 'без сети заметка осталась во «Входящих»'); await f.evaluate('KuArcade.back()'); await f.click('#i-later')
        f = await send(text='Позвонить в мастерскую'); await f.wait_for_selector('[data-u]'); await f.locator('[data-u]').nth(1).click(); await f.click('[data-to=task]'); await f.click('#i-ok'); await f.wait_for_function("KuInbox.count === 1"); check(await f.evaluate("Store.tasks.some(t => t.title === 'Позвонить в мастерскую' && t.wait)"), tag + 'без сети задача встала в очередь'); await shot('offline')
        await c.set_offline(False); await f.evaluate('Store.pull()'); await f.wait_for_function("Store.tasks.some(t => t.title === 'Позвонить в мастерскую' && !t.wait)"); await f.wait_for_selector('#i-ok'); await f.click('[data-to=note]'); await f.click('#i-ok'); await f.wait_for_function("!!Store.named('Без сети')"); check(await f.evaluate("Store.tasks.filter(t => t.title === 'Позвонить в мастерскую').length") == 1 and await left() == 0, tag + 'связь вернулась: одна задача, одна заметка')
        # кнопка «Открыть файл» в «Заметках»
        await f.evaluate("(shut(), sec = 'notes', tab.notes = 'all', q = null, view('list'))"); await f.wait_for_selector('.inb [data-act=inboxFile]'); await shot('notes')
        async with pg.expect_file_chooser() as ch: await f.click('.inb [data-act=inboxFile]')
        await (await ch.value).set_files([{'name': 'рецепт.markdown', 'mimeType': 'text/markdown', 'buffer': 'Плов на костре'.encode()}]); await f.wait_for_selector('#i-ok'); check(await f.input_value('#i-title') == 'рецепт', tag + 'файл из дневника — те же шаги'); await f.click('#i-del'); await f.wait_for_selector('.ku-overlay.open'); await f.locator('.ku-overlay.open button', has_text='Удалить').click(); await f.wait_for_function('!sheetEl')
        # компьютер: «Открыть с помощью» → KuApp; дневник открыт и закрыт
        for n in ('открыт', 'закрыт'):
            if n == 'закрыт': await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400)
            await pg.evaluate("n => __open({ files: [{ getFile: async () => new File(['# Файл ' + n], n + '.md') }] })", n); f = await frame(); await f.wait_for_selector('#i-title'); check(await f.input_value('#i-title') == 'Файл ' + n, tag + 'файл через KuApp, дневник ' + n); await f.evaluate('shut()'); await pg.evaluate('KuShare.list().then(l => KuShare.drop(l.map(x => x.id)))'); await f.evaluate('KuInbox.look()')
        # код дневника: сначала код, потом окно
        await f.evaluate("""async () => { const b = x => btoa(String.fromCharCode(...new Uint8Array(x))), salt = crypto.getRandomValues(new Uint8Array(16)), k = await crypto.subtle.importKey('raw', new TextEncoder().encode('1234'), 'PBKDF2', false, ['deriveBits']);
          localStorage.kuapp_lock = JSON.stringify({ v: 1, salt: b(salt), hash: b(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 150000 }, k, 256)), apps: { diary: 1 } }); }""")
        async with pg.expect_navigation(url=lambda u: '?share=' in u or 'share' not in u): await pg.evaluate(POST, [T.URL + 'app/share', {'text': 'Под замком'}])
        f = await frame(); await f.wait_for_selector('.kl-pad'); await pg.wait_for_timeout(700); check(await f.locator('.sheet').count() == 0, tag + 'код ещё не введён — окна нет')
        for d in '1234': await f.click(f'.kl-pad [data-n="{d}"]')
        await f.wait_for_selector('#i-ok'); check(await f.input_value('#i-title') == 'Под замком', tag + 'после кода — присланное'); await f.evaluate("localStorage.removeItem('kuapp_lock')"); await f.click('[data-to=note]'); await f.click('#i-ok'); await f.wait_for_function("!sheetEl")
        # отдельно установленный дневник, чужой сайт, пустое, без Service Worker
        f = await send('a/diary/', title='Сам дневник', text='строка'); check('/a/diary/' in pg.url and await f.input_value('#i-title') == 'Сам дневник', tag + 'адрес /a/diary/share принимает сам'); await f.evaluate('shut()'); await pg.evaluate('KuShare.list().then(l => KuShare.drop(l.map(x => x.id)))')
        n = len(await pages(f)); alien = T.URL.replace('127.0.0.1', 'localhost'); await pg.goto(alien + 'apps/index.json'); await pg.evaluate(POST, [T.URL + 'app/share', {'text': 'Чужое'}]); await pg.wait_for_url(T.URL + 'app/**'); f = await frame(); await f.wait_for_selector('.sheet'); check('прислал сайт localhost' in await f.inner_text('.sheet') and len(await pages(f)) == n, tag + 'форма с чужого сайта: показан адрес, ничего не записано', await f.inner_text('.sheet')); await shot('alien'); await f.evaluate('shut()'); await pg.evaluate('KuShare.list().then(l => KuShare.drop(l.map(x => x.id)))')
        await send(wait=False, text=' '); await pg.wait_for_function("document.querySelector('#toast')?.textContent.includes('Присланное пустое')"); check(True, tag + 'пустое — объяснили')
        await pg.goto(T.URL + 'app/?share=lost'); await pg.wait_for_function("document.querySelector('#toast')?.textContent.includes('Поделитесь ещё раз')"); check(True, tag + 'без Service Worker — понятный ответ')
        # дневник закрыт этому человеку
        await T.ready(pg); own = f"select id, 'diary', false from public.players where login = '{login}'"; T.sql('insert into private.access_own ' + own); await pg.evaluate('Access.load()'); await pg.wait_for_function("!canPlay('diary')")
        await send(wait=False, text='Некуда'); await pg.wait_for_function("document.querySelector('#toast')?.textContent.includes('пока не открыт')"); check(await left() == 0 and 'Нет доступа' in await pg.inner_text('#apps-body'), tag + 'дневник закрыт — объяснили, на устройстве ничего не осталось'); await shot('denied'); T.sql("delete from private.access_own"); await pg.evaluate('Access.load()'); await pg.wait_for_function("canPlay('diary')")
        # темы
        if shots:
            f = await send(files=[['поход.md', MD.replace('План', 'Другой план'), 'text/markdown']]); await f.click('[data-to=note]')
            for th in ('light', 'dark', 'warm', 'neon'): await pg.evaluate('t => KuTheme.set(t)', th); await f.wait_for_function("t => document.documentElement.dataset.theme === t", arg=th); await shot('theme-' + th)
        check(not any(x in l for l in logs for x in ('Плов', 'Чужое', 'замком', 'реках')), tag + 'присланного нет в консоли'); check(pg.errs == [], tag + 'ошибок нет', pg.errs); await c.close()
