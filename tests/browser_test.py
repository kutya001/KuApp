"""Проверка платформы в браузере. Нужны: Node 18+, pip install playwright, playwright install chromium.
   python tests/browser_test.py            — всё
   python tests/browser_test.py launch     — одна группа: launch | kucraft | cache | dictionary | admin | utils | offline
   Боевой сервер не затрагивается: запросы к Google Apps Script идут в tests/gas-server.mjs."""
import asyncio, http.server, json, pathlib, subprocess, sys, threading, urllib.request
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT, GAS = 8791, 8792
URL = f'http://127.0.0.1:{PORT}/'
SCREENS = {'360×640': (360, 640), '390×844': (390, 844), '844×390': (844, 390), '1280×800': (1280, 800)}
KUCRAFT_HOOK = 'function loop(t) {'          # сюда тест подставляет доступ к внутренностям игры
results = []


def check(ok, name, extra=''):
    results.append((bool(ok), name))
    if not ok: print('  СБОЙ', name, extra)


def sheet(name): return json.load(urllib.request.urlopen(f'http://127.0.0.1:{GAS}/sheet/{name}'))


async def context(b, size=(390, 844), sw='block', net=True):
    c = await b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=size[0] < 1000, is_mobile=size[0] < 1000, service_workers=sw)
    if sw == 'block':
        async def route(r):
            u = r.request.url
            if u.startswith((URL, 'data:', 'blob:')): await r.continue_()
            elif 'script.google.com' in u and net:
                body = (r.request.post_data or '').encode()
                try:
                    out = await asyncio.to_thread(lambda: urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{GAS}/', body)).read())
                    await r.fulfill(body=out, content_type='application/json', headers={'access-control-allow-origin': '*'})
                except Exception: await r.abort()
            else: await r.abort()
        await c.route('**/*', route)
        src = (ROOT / 'apps/kucraft.html').read_text('utf-8')
        assert src.count(KUCRAFT_HOOK) == 1
        src = src.replace(KUCRAFT_HOOK, 'window.__ev = c => eval(c);\n' + KUCRAFT_HOOK)
        await c.route('**/kucraft.html*', lambda r: r.fulfill(body=src, content_type='text/html; charset=utf-8'))
    return c


async def home(c):
    pg = await c.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200]))
    await pg.goto(URL); await pg.wait_for_selector('[data-id="tetris"]')
    return pg


async def launch(pg, app, file=None):
    await pg.locator(f'[data-id="{app}"]').first.click()
    name = (file or app) + '.html'
    for _ in range(80):
        f = next((f for f in pg.frames if name in f.url), None)
        if f:
            try:
                if await f.evaluate('document.readyState') == 'complete': return f
            except Exception: pass
        await pg.wait_for_timeout(100)
    raise RuntimeError('не открылось: ' + app)


async def login(pg, code):
    await pg.evaluate("showView('login')")
    await pg.fill('#login-code', code); await pg.evaluate('doLoginAction()')
    await pg.wait_for_function('!!currentUser', timeout=8000)
    await pg.wait_for_timeout(300)


async def t_launch(b):
    apps = [g for c in json.loads((ROOT / 'apps/index.json').read_text('utf-8'))['categories'] for g in c['games']]
    for label, size in SCREENS.items():
        c = await context(b, size)
        for g in apps:
            pg = await home(c)
            try:
                f = await launch(pg, g['id'], g['file'][:-5]); await pg.wait_for_timeout(700)
                over = await f.evaluate('document.documentElement.scrollWidth - innerWidth')
                text = await f.evaluate("(document.body.innerText || '').trim().length")
                check(over <= 1 and text > 5, f'{label} {g["id"]}: не пусто и не шире экрана', [over, text])
                await pg.go_back(); await pg.wait_for_timeout(400)
                check(not await pg.evaluate('appOpen()'), f'{label} {g["id"]}: «Назад» закрывает')
            except Exception as e: check(False, f'{label} {g["id"]}', str(e)[:200])
            check(not pg.errs, f'{label} {g["id"]}: без ошибок', pg.errs[:2])
            await pg.close()
        await c.close()


async def new_world(pg, f):
    await f.evaluate("void __ev('createWorld()')")
    for _ in range(150):
        if await f.evaluate("__ev(\"mode==='game'&&!busy\")"): break
        await pg.wait_for_timeout(200)
    await pg.wait_for_timeout(1200)


PUT = "() => __ev(`(()=>{const i=((H-5)*W+(W>>1))*W+(W>>1);blk[i]=3;changed();return [cur.id,i]})()`)"
GET = """async ([id, i]) => { const d = await new Promise((ok, no) => { const q = indexedDB.open('kucraft');
  q.onsuccess = () => { const g = q.result.transaction('data').objectStore('data').get(id); g.onsuccess = () => { q.result.close(); ok(g.result); }; g.onerror = no; }; });
  if (!d) return 'нет мира'; const o = new Uint8Array(d.W * d.W * d.H); __ev('rleDec')(d.blocks, o); return o[i]; }"""


async def t_kucraft(b):
    c = await context(b); pg = await home(c)
    f = await launch(pg, 'kucraft'); await new_world(pg, f)
    key = await f.evaluate(PUT)
    await pg.go_back()
    check(not await pg.evaluate('appOpen()'), 'КуКрафт: платформа закрывает окно сразу')
    f = await launch(pg, 'kucraft')                                    # повторный запуск ждёт записи
    check(await f.evaluate(GET, key) == 3, 'КуКрафт: блок, поставленный перед самым «Назад», сохранён')
    check(await pg.evaluate("document.querySelectorAll('iframe').length") == 1, 'КуКрафт: старое окно выгружено')
    await new_world(pg, f); key = await f.evaluate(PUT)
    await pg.locator('#btn-float-back').click(); await pg.wait_for_timeout(50)
    f = await launch(pg, 'kucraft')
    check(await f.evaluate(GET, key) == 3, 'КуКрафт: то же кнопкой «←»')
    await new_world(pg, f)
    t = await f.evaluate("""async () => { const t0 = performance.now(); const h = setInterval(() => __ev('changed()'), 200);
      const s = __ev('lastSave'); while (__ev('lastSave') === s && performance.now() - t0 < 15000) await new Promise(r => setTimeout(r, 100)); clearInterval(h); return performance.now() - t0; }""")
    check(t < 10500, 'КуКрафт: при непрерывной стройке сохраняется не реже раза в ~8 с', t)
    check(not pg.errs, 'КуКрафт: без ошибок', pg.errs); await c.close()


async def t_cache(b):
    c = await context(b); pg = await home(c)
    check(await pg.evaluate('kucraftWorldCount()') == 0, 'очистка: без базы — ноль миров')
    f = await launch(pg, 'kucraft'); await new_world(pg, f); await pg.go_back(); await pg.wait_for_timeout(1500)
    answers = []
    async def dlg(d):
        a = answers.pop(0) if answers else True
        await (d.accept() if a else d.dismiss())
    pg.on('dialog', dlg)
    await pg.evaluate("localStorage.setItem('snake_x','1')")
    answers[:] = [True, False]; await pg.evaluate('clearAppCache()')
    check(await pg.evaluate('kucraftWorldCount()') == 1 and await pg.evaluate("localStorage.getItem('snake_x')") is None, 'очистка: миры можно оставить')
    answers[:] = [True, True]; await pg.evaluate('clearAppCache()')
    check(await pg.evaluate('kucraftWorldCount()') == 0, 'очистка: миры удаляются по согласию')
    await c.close()


async def t_dictionary(b):
    c = await context(b); pg = await home(c)
    f = await launch(pg, 'dictionary'); await pg.wait_for_timeout(1500)
    check(await f.evaluate('data.words.length') == 3, 'Словарь: гость читает слова')
    await f.evaluate('openAddWord()')
    check(not await f.evaluate("document.getElementById('modal-bg').classList.contains('show')"), 'Словарь: гостю правка недоступна')
    await pg.go_back(); await login(pg, 'player-test')
    f = await launch(pg, 'dictionary'); await pg.wait_for_timeout(1500)
    idx = await f.evaluate("data.words.findIndex(w => w.wordFrom === 'Сыр')")
    await f.evaluate(f"openEditWord({idx}); document.getElementById('m-ew-to').value = 'Cheddar'; saveWord({idx})"); await pg.wait_for_timeout(800)
    check([r[4] for r in sheet('dict_words')[1:]] == ['Bread', '', 'Cheddar', 'Honey'], 'Словарь: правка попадает в свою строку при пустой строке выше', sheet('dict_words'))
    await f.evaluate(f'void deleteWord({idx})'); await pg.wait_for_timeout(300)
    await f.locator('.ku-dialog .ku-btn.red').click(); await pg.wait_for_timeout(800)
    check([r[4] for r in sheet('dict_words')[1:]] == ['Bread', '', '', 'Honey'], 'Словарь: удаляется нужное слово', sheet('dict_words'))
    await f.evaluate("importJSON({words:[{wordFrom:'Мёд',wordTo:'Honey!',category:'food'},{wordFrom:'Чай',wordTo:'Tea',category:'food'}]})"); await pg.wait_for_timeout(800)
    check([r[4] for r in sheet('dict_words')[1:]] == ['Bread', '', '', 'Honey!', 'Tea'], 'Словарь: импорт обновляет и добавляет', sheet('dict_words'))
    check(not pg.errs, 'Словарь: без ошибок', pg.errs); await c.close()


async def t_admin(b):
    c = await context(b, (1280, 800)); pg = await home(c)
    await pg.evaluate("switchTab('stats')"); await pg.wait_for_timeout(600)
    check('Ошибка' not in await pg.inner_text('#stats-content'), 'Статистика открывается гостю')
    c2 = await context(b); p2 = await home(c2); await login(p2, 'player-test'); await c2.close()
    await login(pg, 'admin-test'); await pg.evaluate("switchTab('settings')"); await pg.wait_for_timeout(300)
    r = await pg.evaluate("""async () => { _adminUsers = (await apiRead('sys_Users!A2:H')).values; const i = _adminUsers.findIndex(x => x[3] === 'player');
      const id = _adminUsers[i][1]; _adminUsers.unshift(['x', 'x']); await adminToggleBlock(i + 1); return id; }""")
    row = next(x for x in sheet('sys_Users') if x[1] == r)
    check(row[6] == 'blocked' and sum(x[6] == 'blocked' for x in sheet('sys_Users')) == 1, 'Админ: блокируется нужный пользователь при сдвиге строк')
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    n = len(sheet('dict_categories'))
    await pg.evaluate("""async () => { await refreshDbCache(); await openDataSheet('dict_categories'); _dataRows = [['другое', 'x', '']]; await deleteDataRow(2); }""")
    check(len(sheet('dict_categories')) == n, 'Админ: изменившаяся строка не удаляется')
    await pg.evaluate('deleteDataRow(2)')
    check(len(sheet('dict_categories')) == n - 1, 'Админ: неизменившаяся строка удаляется')
    check(not pg.errs, 'Админ: без ошибок', pg.errs); await c.close()


async def t_utils(b):
    c = await context(b, net=False); pg = await home(c)
    f = await launch(pg, 'tpb', 'TrainingProgramBuilder'); await pg.wait_for_timeout(600)
    check(await f.evaluate("document.querySelectorAll('#root svg').length") > 2, 'Конструктор: работает без внешних библиотек, иконки на месте')
    empty = await f.evaluate("[...document.querySelectorAll('#root svg')].filter(s => !s.innerHTML.trim()).length")
    check(empty == 0, 'Конструктор: пустых иконок нет', empty)
    await pg.go_back()
    f = await launch(pg, 'trainer'); await pg.wait_for_timeout(1000)
    await f.evaluate("document.querySelector('#btn-reset') && (state.stepIdx = 1, btnReset.click())"); await pg.wait_for_timeout(200)
    check(await f.locator('.ku-dialog').count() == 1, 'Тренер: вопрос о сбросе — окно в стиле платформы')
    await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(200)
    check(await f.evaluate('state.stepIdx') == 0, 'Тренер: сброс выполняется после подтверждения')
    check(not pg.errs, 'Утилиты: без ошибок', pg.errs); await c.close()


async def t_offline(b, server):
    c = await context(b, sw='allow'); pg = await home(c)
    for _ in range(60):
        n = await pg.evaluate("(async () => { const k = await caches.keys(); return k.length ? (await (await caches.open(k[0])).keys()).map(r => r.url) : []; })()")
        if any('shoulder_rehab_p4' in u for u in n): break
        await pg.wait_for_timeout(500)
    check(any('react-dom' in u for u in n) and any('shoulder_rehab_p4' in u for u in n), 'Офлайн: библиотеки и программы в кэше', len(n))
    server.shutdown(); server.server_close()
    await pg.reload(); await pg.wait_for_selector('[data-id="tetris"]')
    for app, file in (('tetris', None), ('kucraft', None), ('tpb', 'TrainingProgramBuilder'), ('trainer', None)):
        f = await launch(pg, app, file); await pg.wait_for_timeout(900)
        check(await f.evaluate("document.body.innerText.trim().length") > 20 and 'Нет подключения' not in await f.evaluate('document.body.innerText'), f'Офлайн: {app} открывается')
        if app == 'trainer': check(await f.evaluate('workoutsData.length') > 1, 'Офлайн: в Тренере все программы', await f.evaluate('workoutsData.length'))
        await pg.go_back(); await pg.wait_for_timeout(300)
    await c.close()


async def main():
    only = sys.argv[1:]
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
        def log_message(self, *a): pass
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    gas = subprocess.Popen(['node', str(ROOT / 'tests/gas-server.mjs'), str(GAS)], stdout=subprocess.PIPE); gas.stdout.readline()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            for name, fn in (('kucraft', t_kucraft), ('cache', t_cache), ('dictionary', t_dictionary), ('admin', t_admin), ('utils', t_utils), ('launch', t_launch)):
                if only and name not in only: continue
                print('—', name)
                try: await fn(b)
                except Exception as e: check(False, name + ': тест прерван', repr(e)[:500])
            if not only or 'offline' in only:
                print('— offline'); await t_offline(b, server)        # последним: останавливает сервер
            await b.close()
    finally: gas.kill()
    bad = [n for ok, n in results if not ok]
    print(f'ИТОГО: {len(results)} проверок, сбоев: {len(bad)}'); sys.exit(bool(bad))


asyncio.run(main())
