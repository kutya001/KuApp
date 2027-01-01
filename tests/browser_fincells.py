"""«Мой учёт» на компьютере: ячейки как в Excel — выделение, буфер обмена, массовая правка, отмена. Мышь, клавиши и буфер настоящие, данные выдуманы."""
import os, re
import __main__ as T
import browser_cross as X

SEED = """(() => { const S = FinCore.emptyData(), R = S.ref, now = FinCore.today(), cm = now.slice(0, 7), pm = FinCore.addMonths(cm, -1); window.PM = pm;
  R.wallets.push({ id: 'wA', n: 'Карта', def: 1 }, { id: 'wB', n: 'Наличные' }, { id: 'wX', n: 'Тайник', off: 1 });
  R.kinds.push({ id: 'k1', n: 'Еда' }, { id: 'k2', n: 'Работа' }, { id: 'k3', n: 'Дом', b: 500000 });
  R.items.push({ id: 'i1', n: 'Продукты', k: 'k1' }, { id: 'i2', n: 'Кофе', k: 'k1' }, { id: 'i3', n: 'Кофе', k: 'k2' }, { id: 'i4', n: 'Ремонт', k: 'k3' }, { id: 'i5', n: 'Старая статья', k: 'k3', off: 1 });
  R.srcs.push({ id: 's1', n: 'Зарплата', t: 'i' }, { id: 's2', n: 'Налог', t: 'h' }); R.parties.push({ id: 'p1', n: 'ОсОО "Ромашка"' }, { id: 'p2', n: '"Лютик"' });
  const t = (id, t, d, a, o) => S.tx.push({ id, t, d, a, w: 'ah'.includes(t) ? '' : 'wA', w2: '', k: '', i: '', p: '', n: '', m: 'iah'.includes(t) ? d.slice(0, 7) : '', ...o });
  for (let i = 1; i <= 12; i++) t('e' + i, 'e', pm + '-' + String(i).padStart(2, '0'), i * 10000 + (i === 3 ? 50 : 0), { i: 'i1', k: 'k1', n: 'трата ' + i });
  t('c1', 'i', pm + '-13', 5000000, { i: 's1', p: 'p1', n: 'приход' }); t('c2', 'a', pm + '-14', 6000000, { i: 's1', p: 'p1', n: 'начислено' }); t('c3', 'm', pm + '-15', 70000, { w2: 'wB', n: 'перевод' });
  S.auto.cars.push({ id: 'a1', n: 'Седан' }); for (let i = 1; i <= 4; i++) S.auto.log.push({ id: 'l' + i, d: pm + '-0' + i, c: 'a1', km: 1000 * i, n: '' });
  R.pcats.push({ id: 'pc', n: 'Бакалея' }); R.prods.push({ id: 'pr1', n: 'Чай', k: 'pc' }, { id: 'pr2', n: 'Рис', k: 'pc' }); for (let i = 1; i <= 3; i++) S.buys.push({ id: 'b' + i, s: 'o', d: pm + '-0' + i, p: 'pr1', q: i, a: 1000, n: '' });
  FinCore.sortTx(S.tx); Store.save(S); go('home'); })()"""


async def t_fincells(b):
    T.open_new(); await cells(b); await big(b); await company(b); await phone(b)


async def open_app(b, app, size=(1280, 800)):
    c = await T.context(b, size); await c.grant_permissions(['clipboard-read', 'clipboard-write']); pg = await T.home(c)
    if app == 'company': await T.register(pg, 'Владелец')
    f = await T.launch(pg, app); return c, pg, f


async def type_in(k, text):
    """Набор в ячейке. Русских букв на клавиатуре браузера для проверок нет, поэтому сначала открываем правку."""
    if not text.isascii(): await k.press('F2'); await k.press('Control+a')
    await k.type(text)


def tools(pg, f, grid):
    """Руки: ячейка по записи и столбцу, протягивание, буфер."""
    k = pg.keyboard; ev = f.evaluate; G = f'.grid[data-grid="{grid}"]'
    async def cell(i, key):
        n = await ev("([g, k]) => [...document.querySelectorAll(g + ' .g-sort')].findIndex(b => b.dataset.k === k)", [G, key]); return f.locator(f'{G} tbody tr[data-i="{i}"] td').nth(n)
    async def row(text): return int(await f.locator(f'{G} tbody tr[data-i]:not(.g-band)').filter(has=f.locator('td', has_text=re.compile('^' + re.escape(text) + '$'))).first.get_attribute('data-i'))
    async def mid(l): r = await l.bounding_box(); return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    async def drag(a, z, steps=6):
        await a.evaluate("(e, z) => { const s = e.closest('.g-scroll'), h = s.querySelector('thead').offsetHeight, t = Math.min(e.parentNode.offsetTop, z.parentNode.offsetTop) - h; if (t < s.scrollTop || t + 180 > s.scrollTop + s.clientHeight - h) s.scrollTop = t - 40; }", await z.element_handle()); await pg.wait_for_timeout(40)      # строка могла уйти под шапку
        x, y = await mid(a); u, v = await mid(z); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(u, v, steps=steps); await pg.mouse.up(); await pg.wait_for_timeout(60)
    async def on(l):
        await l.click()
        if await f.locator('.g-ed').count(): await k.press('Escape')      # второй щелчок по той же ячейке начал правку
    k.on = on
    async def put(text): await ev('t => navigator.clipboard.writeText(t)', text)
    async def got(): await k.press('Control+c'); await pg.wait_for_timeout(60); return (await ev('navigator.clipboard.readText()')).replace('\r\n', '\n')
    async def sel(): return await ev("g => { const t = [...document.querySelectorAll(g + ' td.sel')], q = s => document.querySelectorAll(g + ' td.' + s).length; return [t.length, q('s-t'), q('s-b'), q('s-l'), q('s-r'), document.querySelectorAll(g + ' tbody [aria-selected=true]').length]; }", G)
    async def foot(): await pg.wait_for_timeout(60); return (await f.locator(f'{G} .g-foot').inner_text()).replace('\u00a0', ' ').replace('\n', ' ')
    async def paste(text=None):
        if text is not None: await put(text)
        await k.press('Control+v'); await pg.wait_for_timeout(120)
    k.say = lambda text: type_in(k, text)
    return k, ev, G, cell, row, drag, put, got, sel, foot, paste


RAW = "JSON.stringify(Object.entries(Store.raw).sort())"
DISK = "JSON.stringify(Object.keys(localStorage).filter(Store.own).sort().map(k => [k, localStorage.getItem(k)]))"
tx = lambda *f: "Object.fromEntries(Store.data.tx.map(x => [x.id, [" + ','.join('x.' + q for q in f) + "].join('|')]))"


async def cells(b):
    c, pg, f = await open_app(b, 'finance'); tag = 'Ячейки: '; await f.evaluate(SEED); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'ops'); ok = lambda v, n, x='': T.check(v, tag + n, x)
    shot = lambda n: pg.screenshot(path=os.environ['SHOTS'] + f'/fincells-{n}.png') if os.environ.get('SHOTS') else pg.wait_for_timeout(1)
    toast = lambda: f.locator('#toast').inner_text(); sheet = f.locator('.sheet-bg').last
    await ev("Acts.openOps({ t: 'exp' })"); await pg.wait_for_timeout(200); at = {i: await row(f'трата {i}') for i in (1, 5, 9, 10, 11, 12)}; snap = await ev(DISK)

    # выделение мышью: через названия групп по дням, обратно и вбок
    await drag(await cell(at[12], 'n'), await cell(at[10], 'a')); s = await sel(); ok(s == [6, 2, 2, 3, 3, 6], 'протянули мышью: 3 строки × 2 столбца, рамка по краям, названия групп не входят', s)
    t = await foot(); ok('Выделено: 6' in t and 'Сумма 3 300 ' in t + ' ' and 'Среднее 1 100' in t and 'Количество 3' in t, 'сумма, среднее и количество внизу', t); await shot('light-range')
    ok(await ev("sheets.length") == 0 and not await f.locator('.g-ed').count(), 'протягивание ничего не открыло'); ok(await f.locator(G + ' .g-scroll').get_attribute('aria-multiselectable') == 'true', 'для чтения с экрана: можно выбрать несколько')
    t = await got(); ok(t == 'трата 12\t1200\nтрата 11\t1100\nтрата 10\t1000', 'Ctrl+C: числа без пробелов и знаков, столбцы через табуляцию', repr(t))
    await drag(await cell(at[9], 'a'), await cell(at[12], 'i')); s = await sel(); ok(s[0] == 4 * len(await ev("[...document.querySelectorAll('.grid[data-grid=ops] tr[data-i=\"%d\"] td.sel')].map(e => e.dataset.c)" % at[9])) and s[0] > 8, 'вверх и влево — тоже', s)
    await (await cell(at[5], 'n')).click(); s = await sel(); ok(s[0] == 0 and s[5] == 1 and 'Расходы' in await foot(), 'щелчок снял выделение, внизу снова итоги', s)
    await (await cell(at[1], 'a')).click(modifiers=['Shift']); s = await sel(); ok(s[0] == 10 and not await f.locator('.g-ed').count(), 'Shift + щелчок', s)
    await k.press('Escape'); ok((await sel())[0] == 0, 'Esc снимает выделение')

    # клавиши
    await (await cell(at[9], 'n')).click(); await (await cell(at[5], 'n')).click(); await k.press('Shift+ArrowDown'); await k.press('Shift+ArrowDown'); await k.press('Shift+ArrowRight'); s = await sel(); ok(s[0] == 6, 'Shift + стрелки шагают через названия групп', s)
    await k.press('Shift+ArrowUp'); s = await sel(); ok(s[0] == 4, 'и обратно', s); await k.press('Control+Shift+ArrowUp'); t = await foot(); ok('Выделено: 16' in t, 'Ctrl+Shift+↑ — до края', t); await k.press('Control+Shift+ArrowDown'); t = await foot(); ok('Выделено: 10' in t, 'Ctrl+Shift+↓ — до края', t)
    await (await cell(at[5], 'a')).click(); await k.press('Control+Space'); t = await foot(); ok('Выделено: 12' in t and 'Сумма 7 800,50' in t, 'Ctrl+Пробел — столбец', t)
    await k.press('Escape'); await k.press('Shift+Space'); cols = await f.locator(G + ' .g-sort').count(); s = await sel(); ok(s[0] == cols, 'Shift+Пробел — строка', s); await k.press('Control+a'); t = await foot(); ok(f'Выделено: {12 * cols}' in t, 'Ctrl+A — всё', t)
    await f.locator(G + ' .g-sort[data-k=a]').click(); await f.locator(G + ' .g-sort[data-k=a]').click(); ok((await sel())[0] == 0 and await ev("Grid.state('ops').sort.k") == 'a', 'щелчок по заголовку сортирует, прежнее выделение снято'); await ev("Grid.reset('ops'); refresh()")

    # правка одной ячейки — как раньше, и внутри выделения
    await (await cell(at[5], 'n')).dblclick(); ok(await f.locator('.g-ed input').input_value() == 'трата 5', 'двойной щелчок — правка'); await k.press('Escape'); await k.say('x1'); await k.press('Enter'); ok((await ev(tx('n')))['e5'] == 'x1', 'набор с клавиатуры меняет одну ячейку'); await k.press('Control+z'); ok(await ev(DISK) == snap, 'и отменяется')
    await drag(await cell(at[12], 'n'), await cell(at[10], 'n')); await k.say('одно'); ok((await sel())[0] == 3 and 'Ctrl+Enter' in await foot(), 'при наборе выделение остаётся, внизу подсказка', (await sel(), await foot())); await k.press('Enter'); r = await ev(tx('n')); ok([r['e12'], r['e11']] == ['одно', 'трата 11'], 'просто Enter — только одна ячейка', r); await k.press('Control+z')

    # Ctrl+Enter во все; одна запись и одна отмена
    await ev("() => { window.saves = 0; const p = Storage.prototype, was = p.setItem; p.setItem = function (k) { if (String(k).startsWith('finance_')) saves++; return was.apply(this, arguments); }; }")
    await drag(await cell(at[12], 'i'), await cell(at[10], 'i')); await k.say('ремон'); await k.press('Control+Enter'); await pg.wait_for_timeout(100); r = await ev(tx('i', 'k')); ok([r[x] for x in ('e12', 'e11', 'e10', 'e9')] == ['i4|k3'] * 3 + ['i1|k1'], 'Ctrl+Enter: статья во все выделенные, вид — за статьёй', r)
    ok(await ev('saves') == 1, 'одна запись в хранилище', await ev('saves')); ok('Изменено ячеек: 3' in await toast(), 'сообщение', await toast()); await f.locator('#toast button').click(); ok(await ev(DISK) == snap, '«Отменить» в сообщении вернула всё байт в байт')
    await drag(await cell(at[12], 'i'), await cell(at[10], 'i')); await k.say('Новинка'); await k.press('Control+Enter'); ok('нового не заводит' in await toast() and await ev('Store.data.ref.items.length') == 5, 'нового в списках не заводит'); await k.press('Escape'); await k.press('Escape')
    for key, val, want in (('d', '20', 'd'), ('n', 'общее', 'n'), ('a', '12,5', 'a')):
        await drag(await cell(at[12], key), await cell(at[10], key)); await k.say(val); await k.press('Control+Enter'); await pg.wait_for_timeout(100); r = await ev(tx(want)); ok(len({r['e12'], r['e11'], r['e10']}) == 1 and r['e12'] in (await ev('PM') + '-20', 'общее', '1250'), f'Ctrl+Enter: столбец {key}', r); await k.press('Control+z'); await pg.wait_for_timeout(60); ok(await ev(DISK) == snap, f'Ctrl+Z: столбец {key} — байт в байт')

    # меню и окно «Изменить выделенные»
    await drag(await cell(at[12], 'w'), await cell(at[10], 'w')); await (await cell(at[10], 'w')).click(button='right'); t = await f.locator('.g-menu').inner_text(); ok('Изменить выделенные' in t and (await sel())[0] == 3, 'правая кнопка не снимает выделение', t); await shot('light-menu')
    await f.locator('.g-menu button', has_text='Изменить выделенные').click(); t = await sheet.inner_text(); ok('Наличные' in t and 'Тайник' not in t and 'Записать в 3 ячейки' in t, 'окно: кошельки без скрытого', t); await sheet.locator('.opt', has_text='Наличные').click(); await shot('light-sheet'); await sheet.locator('#g-m-ok').click(); await pg.wait_for_timeout(100)
    r = await ev(tx('w')); ok([r['e12'], r['e10'], r['e9']] == ['wB', 'wB', 'wA'], 'окно записало кошелёк', r); await k.press('Control+z'); ok(await ev(DISK) == snap, 'и одна отмена')
    await k.press('Control+a'); await (await cell(at[10], 'a')).click(button='right'); await f.locator('.g-menu button', has_text='Изменить выделенные').click(); ok(await sheet.locator('#g-m-c').input_value() == str(await ev("[...document.querySelectorAll('.grid[data-grid=ops] .g-sort')].findIndex(b => b.dataset.k === 'a')")), 'в окне выбран столбец под курсором'); await sheet.locator('#g-m-c').select_option(label='Дата'); await sheet.locator('input[type=date]').fill('2026-01-02'); await sheet.locator('#g-m-ok').click(); await pg.wait_for_timeout(150); ok(await ev("Store.data.tx.filter(x => x.t === 'e' && x.d === '2026-01-02').length") == 12, 'дата у всех из окна'); await k.press('Control+z'); ok(await ev(DISK) == snap, 'отмена даты — байт в байт')

    # вставка: одно значение на диапазон, плитка, блок; неизменившееся не трогаем
    await drag(await cell(at[12], 'n'), await cell(at[9], 'n')); await paste('и сюда'); r = await ev(tx('n')); ok([r[x] for x in ('e12', 'e11', 'e10', 'e9')] == ['и сюда'] * 4 and r['e8'] == 'трата 8', 'одно скопированное значение заполнило диапазон', r); await k.press('Control+z')
    await (await cell(at[12], 'n')).click(); await paste('раз\t1 234,50\r\n"строка\r\nс ""переносом"""\t2\u00a0000\r\n"Просто" кавычки\t3,1\r\n'); await pg.wait_for_timeout(80); r = await ev(tx('n', 'a')); ok([r[x] for x in ('e12', 'e11', 'e10', 'e9')] == ['раз|123450', 'строка с "переносом"|200000', '"Просто" кавычки|310', 'трата 9|90000'], 'блок из Excel: пробелы в числах, кавычки, перенос строки внутри ячейки', r); await k.press('Control+z'); ok(await ev(DISK) == snap, 'блок отменён — байт в байт')
    await drag(await cell(at[12], 'i'), await cell(at[11], 'k')); t = await got(); await drag(await cell(at[10], 'i'), await cell(at[9], 'k')); await ev('saves = 0'); await paste(); ok(await ev('saves') == 0 and 'Менять нечего' in await toast(), 'те же значения — записи нет', await toast())

    # сама таблица → сама таблица, все столбцы, включая названия в кавычках
    await ev("Acts.openOps({ t: '' }); Grid.state('ops').g = []; Grid.state('ops').std = false; refresh()"); await pg.wait_for_timeout(150); await ev("Store.change(D => { const x = D.tx.find(x => x.id === 'c1'); D.tx[D.tx.indexOf(x)] = { ...x, p: 'p2', n: '=1+1' }; })"); await ev('refresh()'); base = await ev(DISK)
    a = await row('перевод'); await (await cell(a, 'n')).click(); await k.press('Escape'); await (await cell(a, 'd')).click(); await k.press('Shift+Space'); await k.press('Shift+ArrowDown'); await k.press('Shift+ArrowDown'); t = await got(); ok("'=1+1" in t and '"Лютик"' in t and (await ev('PM')).split('-')[1] + '.' in t, 'копия трёх разных операций: формула обезврежена', repr(t))
    await (await cell(await row('трата 12'), 'd')).click(); await paste(t); await pg.wait_for_timeout(100); q = "['e12', 'e11', 'e10', 'c3', 'c2', 'c1'].map(id => { const { id: _, ts, ...x } = Store.data.tx.find(x => x.id === id); return JSON.stringify(x); })"; r = await ev(q); ok(not await ev('sheets.length') and r[:3] == r[3:], 'перевод, начисление и выплата вставились поверх трат целиком: вид, оба кошелька, месяц', r); await k.press('Control+z'); ok(await ev(DISK) == base, 'и вернулись байт в байт')

    # ошибки: ничего не записано, пока не решит человек
    i12 = await row('трата 12'); await (await cell(i12, 'i')).click(); await ev('saves = 0'); await paste('Ремонт\nНет такой\nКофе\nСтарая статья'); t = await sheet.inner_text(); ok('Пока ничего не записано' in t and '«Нет такой» — такого в списке нет' in t and 'таких несколько (Еда, Работа)' in t and '«Старая статья»' in t and '1 из 4' in t, 'список того, что не подошло', t); await shot('light-errors')
    ok(await ev('saves') == 0 and await ev(DISK) == base, 'до ответа ничего не записано'); await sheet.locator('footer button', has_text='Отменить').click(); ok(await ev(DISK) == base and await ev('sheets.length') == 0, '«Отменить» — ничего не записано')
    await k.press('Control+v'); await sheet.locator('footer .main').click(); await pg.wait_for_timeout(100); r = await ev(tx('i')); ok([r[x] for x in ('e12', 'e11', 'e10', 'e9')] == ['i4', 'i1', 'i1', 'i1'] and await ev('Store.data.ref.items.length') == 5, '«Записать подходящие» — только они, новых статей нет', r); await k.press('Control+z'); ok(await ev(DISK) == base, 'отмена — байт в байт')
    await k.on(await cell(i12, 'i')); await paste('Кофе\tРабота'); r = await ev(tx('i', 'k')); ok(r['e12'] == 'i3|k2', 'одинаковые названия различает вид рядом', r); await k.press('Control+z')
    for key, val, why in (('a', 'много', 'сумма не распознана'), ('d', '500', 'дата не распознана'), ('w', 'Тайник', 'скрыто'), ('t', 'Кража', 'такого в списке нет'), ('a', '0', 'введите сумму')):
        await k.on(await cell(i12, key)); await paste(val); t = await sheet.inner_text() if await ev('sheets.length') else ''; ok(why in t and await ev(DISK) == base, f'не подошло: {val}', t); await k.press('Escape'); await pg.wait_for_timeout(40)
    a = await row('перевод'); await drag(await cell(a, 'w'), await cell(await row('=1+1'), 'w')); await k.say('Нал'); await k.press('Control+Enter'); t = await sheet.inner_text(); ok('в такой строке не заполняется' in t and '2 из 3' in t, 'чужой вид записи: у начисления кошелька нет', t); await sheet.locator('footer .main').click(); await pg.wait_for_timeout(80); r = await ev(tx('w', 'w2')); ok([r['c3'], r['c2'], r['c1']] == ['wB|wA', '|', 'wB|'], 'перевод поменял кошельки местами, как при правке одной ячейки', r); await k.press('Control+z'); ok(await ev(DISK) == base, 'отмена')
    await drag(await cell(a, 'i'), await cell(await row('трата 12'), 'i')); await k.press('Delete'); await pg.wait_for_timeout(80); r = await ev(tx('i', 'k')); ok([r['c2'], r['c1'], r['e12']] == ['|', '|', '|k1'], 'Delete очищает, вид расхода остаётся', r); await k.press('Control+z'); await drag(await cell(i12, 'a'), await cell(i12 + 2, 'a')); await k.press('Delete'); ok('пустыми не бывают' in await toast() and await ev(DISK) == base, 'сумму Delete не стирает')

    # строки ниже последней и строка добавления
    last = await ev("[...document.querySelectorAll('.grid[data-grid=ops] tbody tr[data-i]')].at(-1).dataset.i"); await (await cell(last, 'd')).click(); pm = await ev('PM'); d = '.'.join(reversed(pm.split('-'))); one = f'05.{d}\tРасход\tРемонт\tДом\tНаличные\t\t\t\tвставка %d\t%d\n'
    await paste(one % (0, 50) + one % (1, 60) + one % (2, 70)); t = await f.locator('.ku-dialog').inner_text(); ok('Добавить 2 операции?' in t and 'изменить: 1' in t and await ev(DISK) == base, 'ниже последней — сначала вопрос', t); await shot('light-add'); await f.locator('.ku-dialog button', has_text='Не добавлять').click(); ok(await ev(DISK) == base, 'отказались — ничего')
    await k.press('Control+v'); await f.locator('.ku-dialog button', has_text='Добавить').first.click(); await pg.wait_for_timeout(120); r = await ev("Store.data.tx.filter(x => x.n.startsWith('вставка')).map(x => [x.d, x.t, x.i, x.k, x.w, x.w2, x.m, x.a].join())"); ok(sorted(r) == sorted(f'{pm}-05,e,i4,k3,wB,,,{a}' for a in (5000, 6000, 7000)) and await ev('new Set(Store.data.tx.map(x => x.id)).size === Store.data.tx.length'), 'добавлены со всеми полями', r); await k.press('Control+z'); ok(await ev(DISK) == base, 'одна отмена убрала новые и вернула прежнюю')
    await f.locator(G + ' .g-add td').first.click(); await k.press('Escape'); await k.press('Home'); await paste(one % (5, 80)); ok(await ev("Grid.state('ops').draft.a") == 8000 and await ev(DISK) == base, 'одна строка в строку добавления — только заполнила её', await toast()); await ev("Grid.state('ops').draft = null; refresh()")
    await f.locator(G + ' .g-add td').first.click(); await k.press('Escape'); await k.press('Home'); await paste('Дата\tТип\n' + one % (6, 80) + 'чушь' + one % (7, 90)); t = await sheet.inner_text(); ok('новых — 1' in t and '«чушь' in t and '«Тип»' not in t, 'много строк в строку добавления: шапку пропустили, ошибку показали', t); await k.press('Escape'); ok(await ev(DISK) == base, 'и ничего не записали')

    # даты в разном виде; другая вкладка успела записать — поверх не пишем
    await k.on(await cell(i12, 'd')); await paste('03.02.2026 10:20\n2026-02-04\n5/2/2026'); r = await ev(tx('d')); ok([r['e12'], r['e11'], r['e10']] == ['2026-02-03', '2026-02-04', '2026-02-05'], 'даты из Excel и Google Таблиц', r); await k.press('Control+z'); ok(await ev(DISK) == base, 'отмена')
    await ev("(() => { const o = JSON.parse(localStorage.finance_ref); o.ref.wallets[0].n = 'Из другой вкладки'; localStorage.finance_ref = JSON.stringify(o); })()"); other = await ev(DISK); await k.on(await cell(i12, 'n')); await paste('a\nb'); t = await f.locator('.ku-dialog').inner_text(); ok('в другой вкладке' in t and await ev(DISK) == other and await ev("Store.data.ref.wallets[0].n") == 'Из другой вкладки', 'чужая запись цела, наша не сделана', t); await k.press('Enter'); await ev(SEED); await ev("Acts.openOps({ t: '' })"); await pg.wait_for_timeout(100); i12 = await row('трата 12')

    # чужая правка между вставкой и отменой
    await k.on(await cell(i12, 'n')); await paste('a\nb'); await ev("Store.change(D => { const i = D.tx.findIndex(x => x.id === 'e11'); D.tx[i] = { ...D.tx[i], a: 777 }; })"); await f.locator('#toast button').click(); await pg.wait_for_timeout(80); r = await ev(tx('n', 'a')); ok(r['e12'] == 'трата 12|120000' and r['e11'] == 'b|777' and 'не тронуты: 1' in await toast(), 'отмена не стирает то, что поправили позже', (r, await toast())); await ev(SEED)

    # другие таблицы: закупки с расчётными столбцами, пробег, справочники
    await ev("go('buys')"); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'buys'); base = await ev(DISK); await k.on(await cell(0, 'p')); await paste('Рис\tБакалея\tОткрыт\t05.' + d + '\t2,5\t10\t25'); ok(not await ev('sheets.length') and await ev("Store.data.buys.filter(x => x.p === 'pr2' && x.q === 2.5 && x.a === 1000).length") == 1, 'закупка: верный итог рядом не мешает', await ev('sheets.length && sheets[0].el.innerText')); await k.press('Control+z'); ok(await ev(DISK) == base, 'закупки: отмена')
    await drag(await cell(0, 'x1'), await cell(2, 'x1')); await paste('5'); t = await sheet.inner_text(); ok('считается само' in t and 'Ничего не подошло' in t, 'расчётный столбец не меняется', t); await k.press('Escape'); await drag(await cell(0, 'q'), await cell(2, 'x1')); t = await foot(); ok('Сумма 96' in t, 'количества и деньги складываются', t); await (await cell(0, 'x1')).click(button='right'); await f.locator('.g-menu button', has_text='Изменить выделенные').click(); ok('Сумма' not in await sheet.locator('select').inner_text(), 'в окне расчётного столбца нет'); await k.press('Escape')
    await ev("go('auto')"); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'log'); await (await cell(0, 'km')).click(); await k.press('Control+Space'); ok('Сумма 10 000' in await foot(), 'пробег: сумма', await foot()); await k.say('77'); await k.press('Control+Enter'); await pg.wait_for_timeout(80); ok(await ev('Store.data.auto.log.every(x => x.km === 77)'), 'пробег: во все'); await k.press('Control+z'); ok(await ev(DISK) == base, 'пробег: отмена')
    await ev("go('list', 'kinds')"); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'ref-items'); a = await row('Продукты'); await k.on(await cell(a, 'k')); await paste('Дом'); await pg.wait_for_timeout(80); ok(await ev("Store.data.tx.filter(x => x.i === 'i1').every(x => x.k === 'k3')"), 'статья переехала — операции за ней'); await k.press('Control+z'); ok(await ev(DISK) == base, 'и обратно')
    await k.on(await cell(0, 'n')); await k.press('Control+Space'); await k.say('Двойник'); await k.press('Control+Enter'); t = await sheet.inner_text(); ok('такое название уже есть' in t and '1 из 5' in t and await ev(DISK) == base, 'одинаковых названий не заводит', t); await k.press('Escape'); await ev('while (sheets.length) sheets.at(-1).close()')
    await ev("go('list', 'wallets')"); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'ref-wallets'); await (await cell(0, 'off')).click(); changed = await ev(DISK) != base; await pg.wait_for_timeout(60); await k.press('Control+z'); ok(changed and await ev(DISK) == base, 'отметка одним щелчком — как раньше')
    await drag(await cell(0, 'def'), await cell(1, 'def')); await paste('Нет\nДа'); await pg.wait_for_timeout(80); ok(await ev("Store.data.ref.wallets.filter(w => w.def).map(w => w.id).join()") == 'wB', 'основной кошелёк — один, сменился вставкой'); await k.press('Control+z'); ok(await ev(DISK) == base, 'и вернулся')
    await ev("go('home')"); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'last'); await drag(await cell(0, 'a'), await cell(2, 'a')); t = await foot(); ok('Количество 3' in t and not await ev('sheets.length'), 'таблица для просмотра: выделение и сумма', t); await paste('1'); ok('только для просмотра' in await toast(), 'и вставки нет')
    for th in ('dark', 'neon', 'warm'):
        await ev("t => { KuTheme.set(t); Acts.openOps({ t: 'exp' }); }", th); k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'ops'); await pg.wait_for_timeout(150); await drag(await cell(await row('трата 12'), 'w'), await cell(await row('трата 9'), 'a')); s = await ev("getComputedStyle(document.querySelector('td.sel.s-t.s-l') ).boxShadow + getComputedStyle(document.querySelector('td.sel:not(.at)')).backgroundColor"); ok(s.count('2px') >= 2 and 'rgba' in s, f'рамка и фон видны, тема {th}', s); await shot(th + '-range')
    await ev("KuTheme.set('light')"); ok(not pg.errs, 'без ошибок', pg.errs[:3]); await c.close()


async def big(b):
    """Тысяча строк: страницы, прокрутка у края, скорость."""
    c, pg, f = await open_app(b, 'finance'); tag = 'Ячейки, 1200 строк: '; await f.evaluate(SEED); await f.evaluate("(() => { const S = Store.data; for (let i = 0; i < 1200; i++) S.tx.push({ id: 'z' + i, t: 'e', d: FinCore.addDays('2024-01-01', i % 300), a: 1000 + i, w: 'wA', w2: '', k: 'k1', i: 'i1', p: '', n: 'массив ' + i, m: '' }); FinCore.sortTx(S.tx); Store.save(S); Grid.keep('ops', { n: 100 }); Acts.openOps({ t: 'exp' }); const G = Grid.state('ops'); G.g = []; G.std = false; refresh(); })()")
    k, ev, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'ops'); ok = lambda v, n, x='': T.check(v, tag + n, x); await pg.wait_for_timeout(200); base = await ev(DISK)
    x0 = await (await cell(2, 'a')).bounding_box(); await pg.mouse.move(x0['x'] + 20, x0['y'] + 10); await pg.mouse.down(); await pg.mouse.move(x0['x'] + 20, 790, steps=5); await pg.wait_for_timeout(900); await pg.mouse.move(x0['x'] + 20, 500, steps=3); await pg.mouse.up(); t = await foot(); n = int(t.split('Выделено: ')[1].split(' ')[0]); ok(25 < n <= 98 and await ev("document.querySelector('.grid[data-grid=ops] .g-scroll').scrollTop") > 300, 'у края таблица листается, выделение растёт', t)
    await ev("document.querySelector('.grid[data-grid=ops] .g-scroll').scrollTop = 0"); await pg.wait_for_timeout(100); ok((await sel())[0] >= 10 and f'Выделено: {n}' in await foot(), 'после прокрутки выделение на месте'); ok(await f.locator(G + ' tbody tr').count() < 60, 'в странице только видимые строки')
    await (await cell(0, 'i')).click(); await k.press('Control+Space'); t = await foot(); ok('Выделено: 1 212' in t, 'Ctrl+Пробел — столбец на всех страницах', t); t = await got(); ok(t.count('\n') == 1211, 'и копия целиком', t.count('\n'))
    await k.press('Control+a'); await pg.wait_for_timeout(80); fit = await ev("() => { const f = document.querySelector('.grid[data-grid=ops] .g-foot'), p = f.querySelector('.g-pages').getBoundingClientRect(), s = f.querySelector('.g-sel').getBoundingClientRect(), b = f.getBoundingClientRect(); return [p.right <= s.left + 1 || p.bottom <= s.top + 1, s.right <= b.right + 1, f.scrollWidth <= f.clientWidth + 1, [...f.querySelectorAll('.g-sel span')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= b.right + 1), b.height < 56]; }"); ok(all(fit), 'внизу листалка и суммы не налезают друг на друга', fit)
    if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + '/fincells-light-pages.png')
    await k.press('Escape'); await k.press('Control+Shift+ArrowDown'); ok('Выделено: 100' in await foot(), 'Ctrl+Shift+↓ — до конца страницы')
    await k.press('Control+Home'); await k.press('Control+Space'); await k.say('Ремонт'); await k.press('Control+Enter'); t = await f.locator('.ku-dialog').inner_text(); ok('1 212' in t.replace('\u00a0', ' ') and 'на других страницах' in t and await ev(DISK) == base, 'строки на других страницах — сначала вопрос', t)
    await ev("() => { window.T0 = 0; window.T1 = 0; const w = refresh; window.refresh = refresh = function () { const r = w(); T1 = performance.now(); return r; }; }"); await f.locator('.ku-dialog button').first.evaluate("b => { b.addEventListener('click', () => { T0 = performance.now(); }, true); b.click(); }"); await f.wait_for_function("Store.data.tx.filter(x => x.i === 'i4').length === 1212"); ms = await ev('T1 - T0'); print(f'  1212 ячеек за {ms:.0f} мс'); ok(0 < ms < 1500, '1212 ячеек без заметного зависания', ms)
    await k.press('Control+z'); ok(await ev(DISK) == base, 'одна отмена — байт в байт')
    await k.press('Control+a'); await k.press('Escape'); await f.locator(G + ' [data-pg="1"]').click(); await pg.wait_for_timeout(80); await (await cell(3, 'n')).click(); await k.press('Shift+ArrowDown'); ok((await sel())[0] == 2, 'на второй странице тоже'); await f.locator(G + ' [data-pg="-1"]').click(); await pg.wait_for_timeout(80); ok((await sel())[0] == 0, 'перешли на другую страницу — выделение снято')
    await f.locator(G + ' .search input').fill('массив 11'); await pg.wait_for_timeout(250); await (await cell(0, 'n')).click(); await k.press('Control+Space'); n = int((await foot()).split('Выделено: ')[1].split(' ')[0]); await k.say('отбор'); await k.press('Control+Enter'); await pg.wait_for_timeout(150)
    if await f.locator('.ku-dialog').count(): await f.locator('.ku-dialog button').first.click(); await pg.wait_for_timeout(150)
    ok(0 < n < 1212 and await ev("Store.data.tx.filter(x => x.n === 'отбор').length") == n, 'под отбором меняется только видимое', n); await k.press('Control+z'); ok(await ev(DISK) == base, 'отмена под отбором'); ok(not pg.errs, 'без ошибок', pg.errs[:3]); await c.close()


async def company(b):
    c, pg, f = await open_app(b, 'company'); tag = 'Ячейки, «Учёт компаний»: '; await f.wait_for_selector('[data-act=newCompany]'); await f.evaluate('s => __ev(s)', X.CO); await f.wait_for_selector('.hero'); ev = lambda s: f.evaluate('s => __ev(s)', s); await ev("go('ops')"); await pg.wait_for_timeout(300)
    k, _, G, cell, row, drag, put, got, sel, foot, paste = tools(pg, f, 'co-ops'); ok = lambda v, n, x='': T.check(v, tag + n, x); l = [int(x) for x in await f.evaluate("[...document.querySelectorAll('.grid[data-grid=co-ops] tbody tr[data-i]:not(.g-band)')].map(r => r.dataset.i)")]; rev = await ev('Store.rev')
    await drag(await cell(l[0], 'd'), await cell(l[3], 'a')); s = await sel(); ok(s[0] == 12 and not await ev('sheets.length'), 'выделение', s); t = await foot(); ok('Количество 4' in t and 'Сумма' in t, 'сумма', t); t = await got(); ok(t.count('\n') == 3 and t.count('\t') == 8 and t.split('\t')[0].count('.') == 2, 'копия', repr(t))
    if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + '/fincells-company.png')
    await paste('1\t2\t3'); ok('только для просмотра' in await f.locator('#toast').inner_text() and not await ev('sheets.length'), 'вставки нет'); await k.press('Delete'); await k.say('5'); await k.press('Control+Enter'); await ev('while (sheets.length) sheets.at(-1).close()'); ok(not await f.locator('.g-ed').count() and await ev('Store.rev') == rev, 'правки нет')
    await (await cell(l[0], 'a')).click(); ok(await ev('sheets.length') == 1, 'щелчок по-прежнему открывает карточку'); await ev('while (sheets.length) sheets.at(-1).close()'); await drag(await cell(l[0], 'd'), await cell(l[1], 'd')); await (await cell(l[0], 'd')).click(button='right'); t = await f.locator('.g-menu').inner_text(); ok('Скопировать выделенные' in t and 'Изменить' not in t and 'Очистить' not in t, 'в меню правки нет', t); ok(not pg.errs, 'без ошибок', pg.errs[:3]); await c.close()


async def phone(b):
    c, pg, f = await open_app(b, 'finance', (390, 844)); await f.evaluate(SEED); await f.evaluate("Acts.openOps({})"); T.check(not await f.locator('.grid').count() and await f.locator('main .tx').count() > 5, 'Ячейки: на телефоне по-прежнему карточки'); await c.close()
