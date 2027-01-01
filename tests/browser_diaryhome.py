"""Группа diaryhome для browser_test.py: «Мой дневник» 9.7 — «Главное» и звёздочка у задач. Имена выдуманы. SCREEN=390 — один экран."""
import __main__ as T, os

SEED = """async () => { const P = (section, title, o = {}) => ({ section, title, day: null, note: '', names: [], body: '', links: [], ...o }), D = n => shift(n), soc = (a, b, kind) => Store.tie(null, { kind, a, b, word: '', since: '', note: '' }, 'тест');
  await Store.save(() => [P('me', 'Автор', { self: true }), P('family', 'Гүлнара', { sex: 'f', note: 'Сестра', body: '## Истории\\nВышивает' }), P('people', 'Тимур', { note: 'Тренер' }), P('people', 'Азат'), P('people', 'Прохожий'), P('places', 'Бассейн'), P('work', 'Пекарня', { work: { color: 'people' } }), P('notes', 'Тайное', { hidden: true, body: 'Скрытый текст' })], 'тест');
  await Store.save(() => [P('work', 'Новая печь', { own: Store.named('Пекарня').id, body: 'Привезли печь', work: { on: D(0) } }), P('notes', 'Рецепт плова', { body: 'Рис и морковь' }), P('day', 'Вчерашний', { day: D(-1), body: '## События\\n- Гулял с [[Гүлнара]]' })], 'тест');
  await soc(self().id, Store.named('Гүлнара').id, 'sibling'); await soc(self().id, Store.named('Тимур').id, 'friend'); await soc(self().id, Store.named('Азат').id, 'known');
  await new Promise(r => setTimeout(r, 30)); await Store.save(() => [P('day', 'Долгий день', { day: D(0), body: '## События\\nПлавали с [[Тимур|Тимуром]] и [[Азат|Азатом]] в [[Бассейн|бассейне]], потом зашли к [[Гүлнара|Гүлнаре]].\\n\\n' + 'Вечером долго говорили о новой печи. '.repeat(30) })], 'тест');
  const t = (title, o) => KuCloud.rpc('diary_task_save', { p_task: { title, ...o } }); await t('Испечь хлеб', { page: Store.named('Пекарня').id, day: D(-2) }); await t('Подстричься', { day: D(0) }); await t('Купить муку', { day: D(0) }); await t('Починить велосипед', {}); await t('Полить цветы', { day: D(3), status: 'doing' });
  await t('Давнее дело', { status: 'done' }); await Store.pull(); }"""


async def t_diaryhome(b):
    check, sql = T.check, T.sql; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Главное {w}×{h}: '; c = await T.context(b, (w, h)); pg = await T.home(c); duo = w >= 800; login = await T.register(pg, 'Автор'); pg.set_default_timeout(8000); f = await T.launch(pg, 'diary'); ev = f.evaluate; await f.wait_for_selector('.hg')
        text = lambda s='#list': f.inner_text(s); wait = f.wait_for_function
        async def shot(n, full=False):
            if not shots: return
            await pg.wait_for_timeout(350); await pg.screenshot(path=f'{shots}/home-{n}-{w}.png')
            if full:
                n0 = await ev("$('#list').scrollHeight"); y = h - 150
                for i in range(1, 9):
                    if y * i >= n0: break
                    await ev("y => { $('#list').scrollTop = y; }", y * i); await pg.wait_for_timeout(60); await pg.screenshot(path=f'{shots}/home-{n}-{w}-{i}.png')
                await ev("$('#list').scrollTop = 0")
        async def fit(name, sel='#list'):
            r = await ev("""s => { const see = [...document.querySelectorAll(s + ' button,' + s + ' h2,' + s + ' h3,' + s + ' .task b')].filter(e => e.checkVisibility() && e.getClientRects().length), out = see.filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }),
              cut = see.filter(e => e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1 && !e.closest('.md,.hg')), small = innerWidth >= 1000 ? [] : see.filter(e => e.tagName === 'BUTTON' && !e.closest('.md')).filter(e => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 40; }); return [document.documentElement.scrollWidth <= innerWidth && document.querySelector('#list').scrollWidth <= document.querySelector('#list').clientWidth, ...[out, cut, small].map(l => l.slice(0, 3).map(e => e.outerHTML.slice(0, 110)))] }""", sel); check(r == [True, [], [], []], tag + name + ': помещается, кнопки под палец', r)
        t = await text(); check('Здесь появится ваша последняя запись' in t and 'На сегодня всё сделано' in t and await ev('sec') == 'main', tag + 'дневник открывается на «Главном», пустое объяснено', t); await fit('пустое')
        check(await f.locator('nav [data-sec]').evaluate_all("l => l.map(x => x.dataset.sec).join()") == ('main,day,task,work,notes,people,family,me' if w >= 1000 else 'main,day,task,notes'), tag + 'разделы в панели'); await ev(SEED); await wait("Store.tasks.length === 6"); await ev('draw()')
        # календарь
        cell = lambda n: f'.hg [data-day="{n}"]' ; D = lambda n: ev('n => shift(n)', n); now = await D(0)
        if duo: check('Долгий день' in await text('.hd.now .en') and await f.locator('.hd.now .ht').count() == 1 and 'и ещё 1' in await text('.hd.now'), tag + 'в клетке запись и задачи дня', await text('.hd.now'))
        else: check(await f.locator('.hd.now .dots i').count() == 1 and await f.locator('.hd.now .dots u').count() == 1 and 'Долгий день' in await text('.hday') and 'Подстричься' in await text('.hday'), tag + 'знаки в клетке, день — под календарём', await text('.hday'))
        m = await text('.h-cal h2'); await f.click('[data-act=homeMonth][data-n="1"]'); m1 = await text('.h-cal h2'); await f.click('[data-act=homeMonth][data-n="0"]'); check(m1 != m and await text('.h-cal h2') == m and not await f.locator('[data-act=homeMonth][data-n="0"]').count(), tag + 'месяцы листаются, «Сегодня» возвращает', [m, m1])
        # последняя запись, связи, недавнее
        t = await text('.h-note'); check('Долгий день' in t and 'Тимуром' in t and len(t) < 800 and '…' in t and 'сегодня' in t, tag + 'последняя запись: начало текста и когда', t); check(await f.locator('.h-note .md a').count() == 4, tag + 'имена в тексте — ссылки')
        names = await f.locator('#hnet g').evaluate_all("l => l.map(x => x.getAttribute('aria-label'))"); check(set(names) >= {'Тимур', 'Азат', 'Бассейн', 'Гүлнара'} and len(names) == 5, tag + 'связи последней записи', names)
        r = await ev("(() => { const b = [...document.querySelectorAll('#hnet text')].map(e => e.getBoundingClientRect()), s = $('#hnet').getBoundingClientRect(); return [b.some((x, i) => b.some((y, j) => j > i && x.left < y.right - 2 && y.left < x.right - 2 && x.top < y.bottom - 4 && y.top < x.bottom - 4)), b.every(x => x.left >= s.left - 1 && x.right <= s.right + 1 && x.bottom <= s.bottom + 1)]; })()"); check(r == [False, True], tag + 'подписи связей не сходятся и не вылезают', r)
        check('Рецепт плова' in await text('.h-rec') and 'Долгий день' not in await text('.h-rec') and await f.locator('.h-rec .lnb').count() == 5, tag + 'пять недавних, последней среди них нет', await text('.h-rec'))
        # счёт
        n = lambda: ev("Object.fromEntries([...document.querySelectorAll('.hst')].map(x => [x.dataset.t, +x.querySelector('b').textContent]))"); r = await n(); check(r == {'all': 11, 'family': 3, 'people': 1, 'work': 1, 'who': 3, 'known': 2, 'places': 1}, tag + 'счёт записей, людей и мест; родные — не знакомые, личное не считается', r)
        check('Тайное' not in await text() and 'Скрытый' not in await text(), tag + 'личное не показано'); await ev('Acts.priv()'); check((await n())['all'] == 12, tag + 'со включённым показом личное считается', await n()); await ev('Acts.priv()')
        s = lambda: ev("[...document.querySelectorAll('.hsts b')].map(x => +x.textContent)"); check(await s() == [4, 1, 1, 1, 0], tag + 'счёт задач', await s())
        # звёздочка
        t = await text('.h-imp'); check('Отметьте задачу звёздочкой' in t and 'Испечь хлеб' in t and 'Полить цветы' in t and 'велосипед' not in t, tag + 'сегодняшние, просроченные и ближайшие', t)
        await f.locator('.h-imp .task', has_text='Подстричься').locator('.star').click(); await wait("Store.tasks.filter(t => t.star).length === 1"); await ev("KuCloud.rpc('diary_task_save', { p_task: { title: 'Бросить всё', star: true } }).then(() => Store.pull())"); await wait("document.querySelectorAll('.h-imp .star[aria-pressed=true]').length === 2")
        check(await ev("Store.tasks.slice(0, 2).every(t => t.star)") and await s() == [5, 1, 1, 1, 2], tag + 'важные — первыми', await ev('Store.tasks.map(t => t.title)')); check(await f.locator('.hd.now .ht.imp' if duo else '.hd.now .dots .ic').count() == 1, tag + 'важная видна в календаре'); await ev("KuTheme.set?.('light')"); await fit('полное'); await shot('full', True)
        check(sql(f"select t.title from private.diary_tasks t join public.players p on p.id = t.player_id where p.login = '{login}' and t.star order by 1") == ['Бросить всё', 'Подстричься'], tag + 'звёздочка записана на сервере')
        # «Задачи» открываются на важных
        main = '#read' if duo else '#list'; await f.click('.h-imp [data-sec=task]'); check(await ev('Work.when') == 'imp' and await f.locator(main + ' .task').count() == 2, tag + '«Задачи» открываются на «Важных»', await text(main)); await fit('важные', main); await shot('tasks')
        await f.click(main + ' .plus'); await f.wait_for_selector('.quick'); check(await f.get_attribute('.q-star', 'aria-pressed') == 'true', tag + 'новая отсюда — сразу важная'); await shot('quick'); await f.fill('#q-t', 'Позвонить Азату'); await f.keyboard.press('Enter') if hasattr(f, 'keyboard') else await pg.keyboard.press('Enter'); await wait("Store.tasks.some(t => t.title === 'Позвонить Азату' && t.star && !t.wait)"); await ev('shut()')
        await f.locator(main + ' .task .x', has_text='Бросить всё').click(); await f.wait_for_selector('#t-star'); check(await f.get_attribute('#t-star', 'aria-pressed') == 'true', tag + 'важность видна в окне задачи'); await shot('win'); await f.click('#t-star'); await f.click('#t-ok'); await wait("!sheetEl && Store.tasks.filter(t => t.star).length === 2"); check('Бросить всё' not in await text(main), tag + 'сняли в окне — ушла из важных')
        await f.locator('#toast button').click(); await wait("Store.tasks.filter(t => t.star).length === 3"); check(True, tag + '«Отменить» возвращает звёздочку')
        r = await ev("""async () => { const t = Store.tasks.find(t => t.title === 'Подстричься'); await KuCloud.rpc('diary_task_save', { p_task: { id: t.id, base: t.rev, title: 'Подстричься коротко' } }); await Store.pull(); return Store.tasks.find(x => x.id === t.id).star; }"""); check(r is True, tag + 'прежнее приложение без звёздочки её не снимает', r)
        await f.click('[data-act=taskWhen][data-t=days]'); await ev("for (const t of Store.tasks) t.star = false"); await T.d_sec(f, 'main'); await T.d_sec(f, 'task'); check(await ev('Work.when') == 'days', tag + 'важных нет — открыта прежняя вкладка', await ev('Work.when'))
        # переходы и «Назад»
        await ev('kuBack()'); check(await ev('sec') == 'main', tag + '«Назад» из раздела — на «Главное»'); await f.locator('.h-note .btn').scroll_into_view_if_needed(); y = await ev("$('#list').scrollTop"); await f.click('.h-note .btn'); check(await ev('sec') == 'day' and 'Вечером' in await text('#read'), tag + 'последняя запись открывается'); await ev('kuBack()'); check(await ev("sec") == 'main' and abs(await ev("$('#list').scrollTop") - y) < 3, tag + '«Назад» — туда же, где были', [await ev('sec'), y, await ev("$('#list').scrollTop")]); check(not await ev('kuBack()'), tag + 'с «Главного» — выход')
        await f.evaluate("document.querySelector('#hnet [data-go][aria-label=Тимур]').dispatchEvent(new MouseEvent('click', { bubbles: true }))"); check(await ev("Store.get(cur).title") == 'Тимур' and await ev('sec') == 'people', tag + 'точка на рисунке открывает страницу'); await ev('kuBack()')
        for k, want in (('all', "sec === 'notes'"), ('work', "sec === 'work'"), ('who', "sec === 'people'"), ('places', "sec === 'places'")): await ev("k => Acts.homeStat({ t: k })", k); check(await ev(want), tag + 'счёт открывает список: ' + k); await ev('kuBack()'); check(await ev('sec') == 'main', tag + 'и возвращает: ' + k, await ev('sec'))
        await f.click('.hst[data-t=known]'); t = await text('.sheet'); check('Тимур' in t and 'Азат' in t and 'Прохожий' not in t and 'Гүлнара' not in t, tag + 'знакомые — списком', t); await fit('список', '.sheet'); await ev('shut()'); await f.click('.hst[data-t=family]'); t = await text('.sheet'); check('Вчерашний' in t and 'Долгий день' in t and 'Гүлнара' in t and 'плова' not in t, tag + 'записи о семье — списком', t); await ev('shut()')
        await f.click('.hsts [data-t=late]'); check(await ev("Work.when === 'days' && Work.day === 'late'"), tag + '«Просрочено» открывает просроченные'); await ev('kuBack()')
        # день из календаря
        d = await ev("(() => { const d = shift(1), m = today().slice(0, 7); return d.slice(0, 7) === m ? d : ''; })()")
        if d:
            if not duo: await f.click(cell(d)); check(await f.get_attribute(cell(d), 'aria-pressed') == 'true' and 'Завтра' in await text('.hday'), tag + 'нажатый день — под календарём'); r = await ev("(r => [r.width < 60, r.height < 60])(document.querySelector('.hp').getBoundingClientRect())"); check(r == [True, True] and await f.is_visible('#fab'), tag + 'выделена одна клетка, «Добавить» на месте', r); await shot('day'); await f.click('.hday [data-act=newTask]')
            else: await f.click(cell(d))
            await f.wait_for_selector('.quick'); check(await f.locator('.quick [aria-pressed=true]', has_text='Завтра').count() == 1, tag + 'на будущий день — новая задача'); await ev('shut()')
        check(not pg.errs, tag + 'без ошибок', pg.errs[:3])
        if shots and w in (390, 1280):
            for th in ('dark', 'warm', 'neon'): await ev("t => { document.documentElement.dataset.theme = t; }", th); await shot(th)
        await c.close()
