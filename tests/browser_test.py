"""Проверка платформы в браузере. Нужны: Node 18+, pip install playwright, playwright install chromium.
   python tests/browser_test.py            — всё
   python tests/browser_test.py launch     — одна группа: launch | kucraft | cache | dictionary | admin | utils | blockblast | mathcross | offline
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


async def touch_drag(pg, a, z, steps=8):
    cdp = await pg.context.new_cdp_session(pg)
    P = lambda x, y: {'touchPoints': [{'x': x, 'y': y, 'id': 1}]}
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', **P(*a)})
    for k in range(1, steps + 1):
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', **P(a[0] + (z[0] - a[0]) * k / steps, a[1] + (z[1] - a[1]) * k / steps)}); await pg.wait_for_timeout(16)
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await cdp.detach(); await pg.wait_for_timeout(250)


async def hooked(b, app, size):
    """Приложение с доступом к внутренностям: window.__ev('выражение')."""
    c = await context(b, size); src = (ROOT / f'apps/{app}.html').read_text('utf-8'); end = 'menu();\n})();\n</script>'
    assert src.count(end) == 1; src = src.replace(end, 'window.__ev = c => eval(c);\n' + end)
    await c.route(f'**/{app}.html*', lambda r: r.fulfill(body=src, content_type='text/html; charset=utf-8'))
    pg = await home(c); f = await launch(pg, app); await pg.wait_for_timeout(500)
    return c, pg, f, lambda e: f.evaluate('c => __ev(c)', e)


async def t_blockblast(b):
    for size in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        c, pg, f, ev = await hooked(b, 'blockblast', size); tag = f'Block Blast {size[0]}×{size[1]}: '
        await f.click('#btn-classic'); await pg.wait_for_timeout(500)
        g = await ev('({x:G.x,y:G.y,c:G.c,B:G.B,W:G.W,H:G.H,s:G.slots})')
        check(g['c'] >= 24 and all(q['x'] >= -1 and q['x'] + q['w'] <= g['W'] + 1 and q['y'] + q['h'] <= g['H'] + 1 for q in g['s']), tag + 'поле и лоток помещаются', g)
        box = await f.evaluate("(() => { const r = document.getElementById('cv').getBoundingClientRect(); return [r.left, r.top]; })()")
        for corner in ('[0,0]', '[N-w,N-h]'):                          # в том числе самый низ поля
            i, tx, ty, w, h = await ev(f"(()=>{{const i=S.p.findIndex(Boolean),q=SHAPES[S.p[i].s],w=q.w,h=q.h,[x,y]={corner};return [i,x,y,w,h]}})()")
            fits = await ev(f'fits(S.b,SHAPES[S.p[{i}].s],{tx},{ty})'); s = g['s'][i]; a = (box[0] + s['x'] + s['w'] / 2, box[1] + s['y'] + s['h'] / 2)
            touch = size[0] < 1000; land = g['W'] > g['H'] * 1.15
            z = (box[0] + g['x'] + (tx + w / 2) * g['c'], box[1] + g['y'] + (ty + h) * g['c'] + g['c'] * (.15 if land else 1.1) if touch else box[1] + g['y'] + (ty + h / 2) * g['c'])
            check(z[1] < size[1] - 2, tag + 'палец не уходит за экран при постановке в нижний ряд', z)
            m0 = await ev('S.moves')
            if touch: await touch_drag(pg, a, z)
            else: await pg.mouse.move(*a); await pg.mouse.down(); await pg.mouse.move(*z, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(250)
            check(await ev('S.moves') == m0 + (1 if fits else 0), tag + 'фигура ставится перетаскиванием', [corner, fits])
        score = await ev('S.score'); await pg.go_back(); f = await launch(pg, 'blockblast'); await pg.wait_for_timeout(400); await f.click('#btn-classic'); await pg.wait_for_timeout(300)
        check(await f.evaluate("__ev('S.score')") == score > 0, tag + 'партия продолжается после выхода')
        if size[0] == 1280:
            m0 = await f.evaluate("__ev('S.moves')"); await f.evaluate("__ev('S.b.fill(0)')"); await f.focus('#cv')
            for k in ('ArrowDown', 'ArrowLeft', 'Enter'): await pg.keyboard.press(k)
            check(await f.evaluate("__ev('S.moves')") == m0 + 1, tag + 'клавиатура')
        await f.evaluate("__ev(\"start('adv',1,true);S.got=S.need.slice();S.b.fill(0);for(let x=1;x<8;x++)S.b[x]=1;S.p[0]={s:0,c:1,g:[0]};drop(0,0,0)\")"); await pg.wait_for_timeout(1300)
        check(await f.locator('#ov-win.open').count() == 1, tag + 'победа в приключении')
        await f.evaluate("__ev(\"start('classic',0,true);S.b=S.b.map((_,i)=>(i%8+(i>>3))%2);S.p=[{s:0,c:1,g:[0]},{s:9,c:1,g:[0,0,0,0]},null];drop(0,0,0)\")"); await pg.wait_for_timeout(1900)
        check(await f.locator('#ov-over.open').count() == 1, tag + 'конец партии')
        check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()


async def t_mathcross(b):
    for size in ((390, 844), (360, 640), (844, 390), (568, 320), (1280, 800)):
        c, pg, f, ev = await hooked(b, 'mathcross', size); tag = f'Кроссворд {size[0]}×{size[1]}: '
        await ev("start('classic',3,2,true)"); await pg.wait_for_timeout(500)
        q = await f.evaluate("""() => { const r = s => document.querySelector(s).getBoundingClientRect(), b = r('#board'), p = r('#pool'), a = r('.mc-acts'), h = r('.mc-hud');
          const hit = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
          return { cs: __ev('cs'), over: hit(b, p) || hit(b, h) || hit(p, a) || hit(p, h), inside: [b, p, a, h].every(x => x.left >= -1 && x.right <= innerWidth + 1 && x.top >= 0 && x.bottom <= innerHeight + 1) }; }""")
        check(q['inside'] and not q['over'], tag + 'эксперт помещается без наложений', q); check(q['cs'] >= 16, tag + 'клетка не мельче 16 px', q); print('   ', size, 'клетка', q['cs'])
        touch = size[0] < 1000; el = "(i,v)=>{const r=(v===undefined?__ev('els')[i]:document.querySelector('.mc-t[data-v=\"'+v+'\"]')).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}"
        cell, v = await ev('(()=>{const i=blanks()[3];return [i,P.sol[i]]})()')
        z = await f.evaluate(f'({el})({cell})'); a = await f.evaluate(f'({el})(0,{v})')
        if touch: await touch_drag(pg, a, (z[0], z[1] + 46))
        else: await pg.mouse.move(*a); await pg.mouse.down(); await pg.mouse.move(*z, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(200)
        check(await ev(f'value({cell})') == v, tag + 'число ставится перетаскиванием')
        tap = pg.touchscreen.tap if touch else pg.mouse.click
        await tap(*z); await pg.wait_for_timeout(120); await tap(*z); await pg.wait_for_timeout(120)
        check(await ev(f'value({cell})') is None, tag + 'повторное нажатие убирает число')
        a = await f.evaluate(f'({el})(0,{v})'); await tap(*a); await pg.wait_for_timeout(120)
        check(await ev(f'value({cell})') == v, tag + 'клетка, потом число')
        await f.click('#btn-undo'); check(await ev(f'value({cell})') is None, tag + 'отмена')
        await ev(f"put({cell}, poolCount().keys().next().value === {v} ? [...poolCount().keys()][1] : poolCount().keys().next().value)"); await ev(f'sel={cell},hint()')
        check(await ev(f'value({cell})===P.sol[{cell}] && S.lock.includes({cell}) && S.hints===2'), tag + 'подсказка исправляет ошибку')
        check(await ev('[...poolCount().values()].every(n=>n>=0)'), tag + 'запас чисел сходится')
        await pg.go_back(); f = await launch(pg, 'mathcross'); await pg.wait_for_timeout(300); await f.evaluate("__ev(\"start('classic',3,2)\")")
        check(await f.evaluate(f"__ev('S.lock.includes({cell}) && S.hints===2')"), tag + 'кроссворд продолжается после выхода')
        await f.evaluate("__ev(\"blanks().forEach(i=>{if(value(i)===null)put(i,P.sol[i])})\")"); await pg.wait_for_timeout(1300)
        check(await f.locator('#ov-win.open').count() == 1, tag + 'победа')
        await f.evaluate("__ev(\"start('arcade',0,0,true);S.lives=1;const B=blanks(),V=B.map(i=>P.sol[i]);const k=V.findIndex(x=>x!==V[0]);[V[0],V[k]]=[V[k],V[0]];B.forEach((i,n)=>put(i,V[n]))\")"); await pg.wait_for_timeout(1500)
        check(await f.locator('#ov-lose.open').count() == 1, tag + 'аркада: попытки кончились')
        if not touch:
            await f.evaluate("__ev(\"start('classic',0,1,true)\")"); i, v = await f.evaluate("__ev('[sel,P.sol[sel]]')")
            for ch in str(v): await pg.keyboard.press(ch)
            await pg.wait_for_timeout(900); check(await f.evaluate(f"__ev('value({i})')") == v, tag + 'ввод числа с клавиатуры')
        check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()


# Мгновенный удар: угол, сила, биток; шары докатываются сразу, решение принимает судья
BILLIARD_FAST = """window.__shot = (b, ang, p) => {
  const g = gameState; g.stroke = null; g.selectedBall = b; g.aimAngle = ang; fireShot(b, ang, p, new Vec2(0, 0), 0);
  for (let i = 0; i < 60000 && stepPhysics(SUBSTEP); i++); falling = []; g.ballsMoving = false; ballsVersion++; onTurnEnd(); };
window.__best = l => { const it = aiThink(l); let r; do r = it.next(); while (!r.done); return r.value; };
window.__play = l => { const g = gameState, me = g.currentPlayer; closeModalSilent();
  if (g.phase === 'pick') { applyPick(balls.find(canPickBall)); afterDecision(); }
  else if (g.phase === 'choose') { closeChoice(); applyChoice('shoot'); afterDecision(); }
  else { const c = __best(l); if (c.at) { balls[0].x = c.at.x; balls[0].y = c.at.y; ballsVersion++; } __shot(c.b, c.ang, c.p); }
  return me; };"""


async def t_billiard(b):
    ok = lambda f, js: f.evaluate(js)
    fit = """() => { const bad = []; for (const e of document.querySelectorAll('.ku-screen.active button, .ku-overlay.open button')) {
      const r = e.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > innerWidth + 1)) bad.push(e.id || e.textContent.trim()); }
      return bad.concat(document.documentElement.scrollWidth > innerWidth + 1 ? ['прокрутка'] : []); }"""
    for size in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        c = await context(b, size); pg = await home(c); f = await launch(pg, 'billiard'); await pg.wait_for_timeout(400)
        n = f'Бильярд {size[0]}×{size[1]}: '
        check(not await ok(f, fit), n + 'меню помещается', await ok(f, fit))
        r = await ok(f, "(() => { const r = $('btn-ai').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; })()")
        check(r[0] >= 0 and r[1] <= r[2], n + '«Против компьютера» видно без прокрутки', r)
        await f.click('#btn-train'); await pg.wait_for_timeout(500)
        check(not await ok(f, fit), n + 'тренировка помещается', await ok(f, fit))
        v = await ok(f, "[...document.querySelectorAll('.ku-screen.active [data-tr]')].filter(e => e.offsetWidth).map(e => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e.contains(t) && r.width >= 36; })")
        check(v == [True, True], n + 'кнопки тренировки на месте', v)
        check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()

    c = await context(b); pg = await home(c); f = await launch(pg, 'billiard'); await ok(f, BILLIARD_FAST)
    check(await ok(f, "$('btn-continue').hidden"), 'Бильярд: без партии «Продолжить» скрыта')
    # тренировка: фол без наказания, удар возвращается
    await f.click('#btn-train'); await pg.wait_for_timeout(300)
    a = await ok(f, "JSON.stringify(ballsSnapshot())")
    await ok(f, "__shot(balls[0], Math.PI, .1)")
    r = await ok(f, "[gameState.phase, gameState.currentPlayer, solo.shots, gameState.score1, gameState.score2, $('modal-message').classList.contains('open')]")
    check(r == ['aim', 1, 1, 0, 0, False], 'Бильярд: в тренировке фол не наказывается', r)
    await ok(f, 'trainUndo()')
    check(a == await ok(f, "JSON.stringify(ballsSnapshot())") and await ok(f, "gameState.phase === 'place' && solo.shots === 0"), 'Бильярд: удар возвращён, шары на прежних местах')
    await ok(f, "__play(3); for (let i = 0; i < 12; i++) __play(3)"); r = await ok(f, '[solo.shots, solo.pots, gameState.score1]')
    check(r[0] == 13 and r[1] == r[2] and r[1] > 0, 'Бильярд: счёт тренировки', r)
    await ok(f, 'trainHand()'); check(await ok(f, "gameState.phase") == 'place', 'Бильярд: биток с руки в тренировке')
    await ok(f, 'toMenu()'); check('тренировка' in await f.inner_text('#continue-sub'), 'Бильярд: тренировка сохранена')
    await f.click('#btn-continue'); await pg.wait_for_timeout(300)
    check(await ok(f, 'isTrain() && solo.shots') == 13, 'Бильярд: тренировка продолжена')
    await ok(f, 'toMenu(); dropSave(); renderMenu()')

    # компьютер ходит сам, по-настоящему: думает, целится, бьёт
    for kind in ('free', 'moscow'):
        await f.click(f'#kind-seg button[data-kind="{kind}"]' if await f.locator(f'#kind-seg button[data-kind="{kind}"]').count() else f'#kind-seg button:nth-child({1 if kind == "free" else 2})')
        await f.click('#level-seg [data-l="2"]'); await f.click('#btn-ai'); await pg.wait_for_timeout(300)
        check(await ok(f, 'isAi() && myAction() && gameState.kind') == kind, f'Бильярд ({kind}): начинает игрок')
        await ok(f, "initGame(gameState.kind, 2)"); await pg.wait_for_timeout(400)
        check(await ok(f, '!myAction() && !canControl()'), f'Бильярд ({kind}): в ход компьютера стол закрыт')
        try:
            await f.wait_for_function('gameState.shotSeq >= 1 && !gameState.ballsMoving', timeout=40000)
            for _ in range(40):                               # довести до хода игрока и снова отдать ход
                if await ok(f, 'gameState.shotSeq') >= 5 or await ok(f, "gameState.phase === 'over'"): break
                if await ok(f, "$('modal-message').classList.contains('open')"): await ok(f, 'closeModal()')
                if await ok(f, 'gameState.currentPlayer === 1 && !gameState.ballsMoving'): await ok(f, '__play(1)')
                await pg.wait_for_timeout(1000)
            check(await ok(f, 'gameState.shotSeq') >= 3, f'Бильярд ({kind}): партия идёт', await ok(f, '[gameState.phase, gameState.currentPlayer, gameState.shotSeq]'))
        except Exception as e: check(False, f'Бильярд ({kind}): компьютер не сходил', repr(e)[:200])
        await ok(f, 'toMenu()'); s = await ok(f, 'loadSave()')
        if s:
            await f.click('#btn-continue'); await pg.wait_for_timeout(100)
            r = await ok(f, '[isAi(), solo.level, gameState.score1, gameState.score2, gameState.kind]')
            check(r == [True, 2, s['snap']['score1'], s['snap']['score2'], kind], f'Бильярд ({kind}): партия продолжена', r)
        await ok(f, 'toMenu(); dropSave(); renderMenu()')

    # выход, пока шары катятся: удар доигран и засчитан
    await f.click('#btn-ai'); await ok(f, "beginStroke(balls[0], Math.PI, .1, () => fireShot(balls[0], Math.PI, .1, new Vec2(0, 0), 0), 0, null); toMenu()")
    r = await ok(f, '(() => { const s = loadSave().snap; return [s.shotSeq, s.currentPlayer, !!(s.verdict && s.verdict.foul)]; })()')
    check(r == [1, 2, True], 'Бильярд: выход во время удара не отменяет фол', r)
    # испорченное сохранение не ломает меню
    for bad in ('{', '{"v":1,"snap":{}}', '{"v":1,"solo":{"mode":"ai","level":9},"snap":null}', '[]'):
        await ok(f, f"store.set('billiard_save', {json.dumps(bad)}); renderMenu()")
        check(await ok(f, "$('btn-continue').hidden"), 'Бильярд: испорченное сохранение отброшено', bad)
    # конец партии: статистика один раз, сохранение убрано
    await f.click('#btn-ai'); await ok(f, "gameState.score1 = 7; gameState.pocketed1 = ['1','2','3','4','5','6','7']; award(1, '8'); finishGame(); if ($('modal-title').textContent !== 'ПОБЕДА!') showWin()")
    r = await ok(f, "[$('modal-title').textContent, aiStats()[2], !!loadSave()]")
    check(r == ['ПОБЕДА!', {'w': 1, 'l': 0}, False], 'Бильярд: победа записана', r)
    await f.click('#modal-ok'); await pg.wait_for_timeout(200)
    check(await ok(f, 'gameState.currentPlayer') == 2, 'Бильярд: следующую партию разбивает компьютер')
    await ok(f, 'toMenu(); dropSave(); renderMenu()')
    # вдвоём — как раньше
    await f.click('#btn-local'); await pg.wait_for_timeout(200)
    for _ in range(12): await ok(f, "gameState.phase !== 'over' && __play(1)")
    check(await ok(f, '!isAi() && !isTrain() && gameState.shotSeq > 3'), 'Бильярд: игра вдвоём работает')
    await ok(f, "if (gameState.phase === 'over') { closeModalSilent(); initGame('free', 1); } saveGame(true)"); await pg.go_back(); await pg.wait_for_timeout(500)
    f = await launch(pg, 'billiard'); await pg.wait_for_timeout(300)
    check('вдвоём' in await f.inner_text('#continue-sub'), 'Бильярд: партия вдвоём ждёт после закрытия', await ok(f, "[store.get('billiard_save').slice(0, 900), $('continue-sub').textContent]"))
    check(not pg.errs, 'Бильярд: без ошибок', pg.errs); await c.close()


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
            for name, fn in (('kucraft', t_kucraft), ('cache', t_cache), ('dictionary', t_dictionary), ('admin', t_admin), ('utils', t_utils), ('blockblast', t_blockblast), ('mathcross', t_mathcross), ('billiard', t_billiard), ('launch', t_launch)):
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
