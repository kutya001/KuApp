"""Проверка платформы в браузере. Нужны: Node 20+, PostgreSQL 16+, PostgREST (переменная POSTGREST),
   pip install playwright, playwright install chromium (или готовый браузер в CHROMIUM).
   python tests/browser_test.py                 — всё
   python tests/browser_test.py launch farm     — отдельные группы, список — в GROUPS внизу файла
   PORT=8801 python tests/browser_test.py farm  — другой порт, чтобы запускать группы одновременно
   Настоящий проект Supabase не затрагивается: сайт и временная база поднимаются из tests/supabase-stack.mjs."""
import traceback, asyncio, base64, hashlib, json, os, pathlib, subprocess, sys, urllib.error, urllib.parse, urllib.request
from playwright.async_api import async_playwright
import check as pick
from browser_diary import t_diarywork
from browser_editor import t_diaryedit
from browser_plans import t_diaryplans, t_diaryquick
import browser_kit
import browser_audit3
from browser_kitblocks import t_kitblocks
from browser_kitpuzzle import t_kitpuzzle
from browser_kitarcade import t_kitarcade
from browser_kitduo import t_kitduo
from browser_skyhop import t_skyhop
import browser_scroll
from browser_toguz import t_toguz, t_toguzkid, t_toguznet

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT = int(os.environ.get('PORT', 8791))
URL = f'http://127.0.0.1:{PORT}/'
SCREENS = {'360×640': (360, 640), '390×844': (390, 844), '844×390': (844, 390), '1280×800': (1280, 800)}
results = []
sys.path.insert(0, str(ROOT / 'tests'))
from browser_menu import t_xp, t_links


# игры, вышедшие после 6.0: пока администратор не открыл их в «Доступе», их видит только он
FRESH = ('kidschool', 'chess', 'company', 'spider', 'durak', 'battleship', 'flapball', 'onefill', 'sand', 'tower', 'escape', 'colorfill', 'ballrun', 'arrows', 'helix', 'paintmaze', 'woodblock', 'dots', 'checkers', 'skyhop', 'rubezh', 'toguz', 'namaz')
WANT = set(filter(None, os.environ.get('APPS', '').split(',')))                    # только эти приложения: APPS=chess,snake; пусто — все


def want(*apps): return not WANT or bool(WANT & set(apps))


def open_new(): sql(''.join(f"insert into private.access_rules values ('{a}', true, true) on conflict do nothing;" for a in FRESH))


def check(ok, name, extra=''):
    results.append((bool(ok), name))
    if not ok: print('  СБОЙ', name, extra)
    elif os.environ.get('SAY'): print('  ок', len(results), name)


def sql(q):
    """Запрос к временной базе; строки результата — списком."""
    out = urllib.request.urlopen(urllib.request.Request(URL + '__test/sql', q.encode())).read().decode()
    return out.split('\n') if out else []


async def context(b, size=(390, 844), sw='block', net=True, guide=False):
    c = await b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=size[0] < 1000, is_mobile=size[0] < 1000, service_workers=sw, device_scale_factor=float(os.environ.get('DPR', 1)))
    # доступ к внутренностям приложений: скрипты живут в общей области видимости страницы
    await c.add_init_script('window.__ev = c => (0, eval)(c)')
    # обучение при первом запуске закрыло бы проверяемое приложение; его самого проверяет группа guide (guide=True)
    if not guide: await c.add_init_script("try { localStorage.kuapp_noguide ??= '1' } catch {}")
    if sw == 'block':
        async def route(r):
            u = r.request.url
            if u.startswith(('data:', 'blob:')) or u.startswith(URL) and (net or '/v1/' not in u): await r.continue_()
            else: await r.abort()
        await c.route('**/*', route)
    return c


async def ready(pg):
    """Меню на экране и догружены скрипты, которым на первом экране нечего делать (Later в core.js)."""
    await pg.wait_for_selector('.last, .blank'); await pg.wait_for_function('Later.done')


async def home(c):
    pg = await c.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200]))
    await pg.goto(URL); await ready(pg)
    return pg


async def write(f, area, text):
    """Набрать текст в редакторе дневника: он прячет textarea и сам держит её в ногу с собой."""
    await f.wait_for_function('() => sheetEl?.ed?.view'); await f.evaluate("([s, t]) => { const v = sheetEl.ed.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } }); if (document.querySelector(s).value !== t) throw new Error('редактор не передал текст окну'); }", [area, text])


NOW = None                                                                              # какая группа идёт


def declared(app):
    """Группа открывает только то, что за ней записано в check.py: иначе правка этого приложения её не запустит."""
    v = pick.GROUPS.get(NOW, '').split()
    ok = (not v or app in pick.apps_of(NOW) or '+' + app in v) and ('apps' not in v or want(app))
    if not ok: raise RuntimeError(f'группа {NOW} открыла {app}: допишите в GROUPS файла tests/check.py или закройте условием want()')


async def launch(pg, app, was=None):
    """was — прежнее окно этого приложения, если оно ещё дописывает сохранение и закрывается: ждём новое."""
    declared(app)
    if app == 'diary' and not getattr(pg, 'moves', os.environ.get('MOTION')): await pg.emulate_media(reduced_motion='reduce')      # уходящая копия экрана мешала бы искать кнопки; сами переходы проверяет diarymotion
    if not await pg.locator(f'[data-id="{app}"]').count(): await pg.evaluate("id => go(toolList().some(g => g.id === id) ? 'tools' : 'games')", app)
    await pg.locator(f'[data-id="{app}"]').first.click()
    name = f'/apps/{app}/'
    for _ in range(80):
        f = next((f for f in pg.frames if name in f.url and f is not was), None)
        if f:
            try:
                if await f.evaluate('document.readyState') == 'complete': return f
            except Exception: pass
        await pg.wait_for_timeout(100)
    raise RuntimeError('не открылось: ' + app)


PASS = 'пароль-для-проверки'
users = 0


async def register(pg, name='Игрок'):
    """Новый игрок через окно регистрации; возвращает логин."""
    global users
    users += 1; login = f'player{users}'
    await pg.evaluate("openLogin('register')")
    await pg.fill('#login-name', login); await pg.fill('#login-nick', name); await pg.fill('#login-pass', PASS); await pg.click('#btn-login')
    await pg.wait_for_function('!!KuCloud.user', timeout=8000)
    await pg.evaluate('Saves.sync()')
    return login


async def login(pg, name, password=PASS):
    await pg.evaluate('openLogin()')
    await pg.fill('#login-name', name); await pg.fill('#login-pass', password); await pg.click('#btn-login')
    await pg.wait_for_function('!!KuCloud.user', timeout=8000)


async def login_admin(pg): await login(pg, 'boss', 'boss-password')


async def answer(pg, *values):
    """Ответить на вопросы платформы по очереди: True — главная кнопка, False — отмена, 'alt' — третья."""
    for v in values:
        b = pg.locator('dialog.dlg[open]:not(#login) button[value="' + {True: 'ok', False: 'no'}.get(v, 'alt') + '"]')
        await b.click(timeout=8000); await pg.wait_for_timeout(150)


async def t_launch(b):
    apps = [g for c in json.loads((ROOT / 'apps/index.json').read_text('utf-8'))['categories'] for g in c['games']]
    open_new()      # новая игра закрыта, пока её не откроет администратор
    only = os.environ.get('SCREEN')                                  # один экран: SCREEN=844 — удобно запускать параллельно
    for label, size in SCREENS.items():
        if only and str(size[0]) != only: continue
        c = await context(b, size)
        for g in [g for g in apps if want(g['id'])]:
            pg = await home(c)
            try:
                f = await launch(pg, g['id']); await pg.wait_for_timeout(700)
                over = await f.evaluate('document.documentElement.scrollWidth - innerWidth')
                text = await f.evaluate("(document.body.innerText || '').trim().length")
                check(over <= 1 and text > 5, f'{label} {g["id"]}: не пусто и не шире экрана', [over, text])
                for _ in range(3):                                      # первое нажатие может закрыть окно-приветствие
                    await pg.go_back(); await pg.wait_for_timeout(300)
                    if not await pg.evaluate('appOpen()'): break
                check(not await pg.evaluate('appOpen()'), f'{label} {g["id"]}: «Назад» закрывает с первого экрана')
            except Exception as e: check(False, f'{label} {g["id"]}', str(e)[:200])
            check(not pg.errs, f'{label} {g["id"]}: без ошибок', pg.errs[:2])
            await pg.close()
        await c.close()


async def t_menu(b):
    """Главная, разделы и «Назад» платформы: один шаг, а не выход с сайта."""
    only = os.environ.get('SIZE')                                     # одна ширина экрана: SIZE=390
    for size in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(size[0]) != only: continue
        c = await context(b, size); pg = await home(c); tag = f'Меню {size[0]}×{size[1]}: '; ev = pg.evaluate; at = lambda: ev('page')
        check(await at() == 'home' and await pg.locator('.blank').count() == 2, tag + 'первый экран — Главная, у новичка подсказки')
        r = await ev("[gameList().length, toolList().length, allGames().length, toolList().map(g => g.id).sort().join()]"); check(r[0] + r[1] == r[2] and 'finance' in r[3], tag + 'всё поделено на игры и приложения', r)
        nav = 'side-nav' if size[0] >= 960 else 'bnav'; check(await ev(f"[...document.querySelectorAll('#{nav} button')].map(b => b.innerText.trim()).join()") == ('Главная,Игры,Приложения,Онлайн' if size[0] >= 960 else 'Главная,Игры,Приложения,Онлайн,Профиль'), tag + 'разделы меню')
        await pg.click(f'#{nav} [data-go=games]'); check(await pg.locator('#apps-body .tile').count() == r[0] and not await pg.locator('#apps-body [data-id=finance]').count(), tag + 'в «Играх» только игры')
        await pg.click('#apps-body [data-fav=tetris]'); await pg.click(f'#{nav} [data-go=tools]'); check(await pg.locator('#apps-body .tile').count() == r[1], tag + 'в «Приложениях» только приложения'); await pg.click('#apps-body [data-fav=finance]')
        await ev("store.set(LS.launches, JSON.stringify(Object.fromEntries(['snake', 'pong', 'finance', 'sudoku', 'wordle'].map((id, i) => [id, Date.now() - i * 9e6]))))")
        await pg.click(f'#{nav} [data-go=home]'); check(await ev("[...document.querySelectorAll('.last')].map(e => e.dataset.id).join()") == 'snake,pong,finance,sudoku', tag + 'четыре последних')
        check(await ev("[...document.querySelectorAll('.grid.home .tile')].map(e => e.dataset.id).join()") == 'finance,tetris', tag + 'избранное с Главной')
        check(await ev("document.querySelector('.lasts').getBoundingClientRect().bottom < document.querySelector('.grid.home').getBoundingClientRect().top"), tag + 'последние выше избранного')
        bad = []
        for p in ('home', 'games', 'tools', 'online', 'stats', 'profile', 'settings'):
            await ev(f"go('{p}')")
            if not await ev("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.bnav button, .seg button')].every(b => b.scrollWidth <= b.clientWidth + 1)"): bad.append(p)
        check(not bad, tag + 'ничего не выходит за край', bad)
        # «Назад»: по шагу за нажатие
        await ev("go('home')"); await pg.locator('.sec-h').first.click(); await ev("go('games')"); await pg.fill('#apps-search', 'змей'); await pg.go_back(); check(await ev("query === '' && page === 'games'"), tag + '«Назад» снимает поиск')
        await ev("setFilter('duo')"); await pg.go_back(); check(await ev("filter === 'all' && page === 'games'"), tag + '«Назад» снимает фильтр')
        await pg.go_back(); check(await at() == 'home', tag + '«Назад» из раздела — на Главную')
        await pg.click('#bnav [data-go=profile]' if size[0] < 960 else '#side-user'); await pg.click('#btn-news'); await pg.go_back(); check(await ev("!document.querySelector('dialog[open]') && page === 'profile'"), tag + '«Назад» закрывает окно платформы'); await pg.go_back(); check(await at() == 'home', tag + 'из профиля — на Главную')
        # игра: шаг отдаётся ей, закрывается только с первого экрана; адрес — игры
        f = await launch(pg, 'snake'); await f.evaluate("window.__n = 2; window.kuBack = () => __n-- > 0; 1"); check((await ev('location.hash')) == '#snake', tag + 'в адресе — игра')
        await pg.go_back(); a = await ev('appOpen()'); await pg.locator('#btn-float-back').click(); a2 = await ev('appOpen()'); await pg.go_back(); check(a and a2 and not await ev('appOpen()') and await ev("location.hash") == '', tag + 'игра закрывается, когда ей некуда шагать', [a, a2])
        f = await launch(pg, 'snake'); await f.evaluate("window.kuBack = () => { throw Error('проба') }; 1"); await pg.go_back(); check(not await ev('appOpen()'), tag + 'ошибка в игре не запирает')
        f = await launch(pg, 'snake'); await f.evaluate("window.__r = null; window.kuBack = () => true; KuArcade.confirm('Проба?').then(v => { __r = v }); 1"); await pg.go_back(); await pg.wait_for_timeout(100); check(await f.evaluate('__r') is False and await ev('appOpen()'), tag + 'сначала закрывается вопрос игры'); await ev('closeApp()')
        await pg.locator('.main').click(position={'x': 5, 'y': 5}) if size[0] < 960 else None
        await ev("go('home')"); await pg.keyboard.press('Shift'); await pg.go_back(); await pg.wait_for_timeout(200); check('Ещё раз' in await pg.inner_text('#toast') and await ev('history.state.kuBack') == 0 and await at() == 'home', tag + 'на Главной — предупреждение, выход со второго раза')
        check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()
    c = await context(b, (390, 844)); pg = await home(c); f = await launch(pg, 'snake'); await pg.wait_for_timeout(500)      # полный экран: браузер сам тратит «Назад» на выход из него
    if await pg.evaluate('!!document.fullscreenElement'):
        await f.evaluate("window.__n = 0; window.kuBack = () => { __n++; return true }; 1"); await pg.evaluate('document.exitFullscreen()'); await pg.wait_for_timeout(500); check(await f.evaluate('__n') == 1, 'Меню: выход из полного экрана — один шаг в игре')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); check(not await pg.evaluate('appOpen()'), 'Меню: закрытие игры лишнего шага не делает'); check(await pg.evaluate('page') != 'online' and not pg.errs, 'Меню: без ошибок', pg.errs)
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
    await pg.evaluate('closeApp()')
    check(not await pg.evaluate('appOpen()'), 'КуКрафт: платформа закрывает окно сразу')
    f = await launch(pg, 'kucraft')                                    # повторный запуск ждёт записи
    check(await f.evaluate(GET, key) == 3, 'КуКрафт: блок, поставленный перед самым «Назад», сохранён')
    check(await pg.evaluate("document.querySelectorAll('iframe').length") == 1, 'КуКрафт: старое окно выгружено')
    await new_world(pg, f); key = await f.evaluate(PUT)
    for _ in range(4):                                                  # пауза → список миров → закрыть
        if await pg.evaluate('appOpen()'): await pg.locator('#btn-float-back').click(); await pg.wait_for_timeout(700)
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
    f = await launch(pg, 'kucraft'); await new_world(pg, f); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(1500)
    await pg.evaluate("localStorage.setItem('snake_x','1'); go('settings'); settTab = 'memory'; settOpen = true; renderSettings()")
    await pg.click('[data-act=clear-games]'); await answer(pg, True, False); await pg.wait_for_timeout(300)
    check(await pg.evaluate('kucraftWorldCount()') == 1 and await pg.evaluate("localStorage.getItem('snake_x')") is None, 'очистка: миры можно оставить')
    check(await pg.evaluate("!!localStorage.getItem('mcg_launches')"), 'очистка: ключи платформы на месте')
    await pg.click('[data-act=clear-games]'); await answer(pg, True, True); await pg.wait_for_timeout(500)
    check(await pg.evaluate('kucraftWorldCount()') == 0, 'очистка: миры удаляются по согласию')
    await c.close()


async def own_words(pg):
    """Запасная страница прежнего «Словаря» (words.html): из «Студии» на неё ссылок нет, но она должна работать. Новые «Мои слова» — группа ownwords."""
    f = await launch(pg, 'dictionary'); await f.wait_for_selector('#app'); await f.evaluate("location.replace('words.html')")
    for _ in range(80):
        o = next((x for x in pg.frames if x.url.endswith('/apps/dictionary/words.html')), None)
        if o and await o.evaluate("typeof navigate === 'function' && document.readyState === 'complete'"): break
        await pg.wait_for_timeout(100)
    await pg.wait_for_timeout(1000); return o


async def t_dictionary(b):
    sql("""delete from dict_words; insert into dict_categories (id,name,icon) values ('food','Еда','🍎'),('home','Дом','🏠') on conflict do nothing;
      insert into dict_languages (code,name) values ('ru','Русский'),('en','English') on conflict do nothing;
      insert into dict_words (category,lang_from,word_from,lang_to,word_to) values ('food','ru','Хлеб','en','Bread'),('food','ru','Сыр','en','Cheese'),('food','ru','Мёд','en','Honey')""")
    words = lambda: sql('select word_to from dict_words order by id')
    c = await context(b); pg = await home(c)
    f = await own_words(pg)
    check(await f.evaluate('data.words.length') == 3, 'Мои слова: гость читает слова'); check(await f.evaluate('!!Platform && !!Platform.ui.openSettings'), 'Мои слова: связь с платформой')
    await f.evaluate('openAddWord()')
    check(not await f.evaluate("document.getElementById('modal-bg').classList.contains('show')"), 'Мои слова: гостю правка недоступна')
    await pg.evaluate('closeApp()'); await register(pg)
    f = await own_words(pg)
    idx = await f.evaluate("data.words.findIndex(w => w.wordFrom === 'Сыр')")
    await f.evaluate(f"openEditWord({idx}); document.getElementById('m-ew-to').value = 'Cheddar'; saveWord({idx})"); await pg.wait_for_timeout(800)
    check(words() == ['Bread', 'Cheddar', 'Honey'], 'Мои слова: правка попадает в своё слово', words())
    await f.evaluate(f'void deleteWord({idx})'); await pg.wait_for_timeout(300)
    await f.locator('.ku-dialog .ku-btn.red').click(); await pg.wait_for_timeout(800)
    check(words() == ['Bread', 'Honey'], 'Мои слова: удаляется нужное слово', words())
    await f.evaluate("importJSON({words:[{wordFrom:'Мёд',wordTo:'Honey!',category:'food'},{wordFrom:'Чай',wordTo:'Tea',category:'food'}]})"); await pg.wait_for_timeout(1000)
    check(words() == ['Bread', 'Honey!', 'Tea'], 'Мои слова: импорт обновляет и добавляет', words())
    await f.evaluate("openAddCat(); document.getElementById('m-catid').value='pets'; document.getElementById('m-catname').value='Питомцы'; addCat()"); await pg.wait_for_timeout(600)
    check('pets' in sql('select id from dict_categories'), 'Мои слова: категория добавлена')
    await f.evaluate("qz = {words:[1,2,3,4], score:3}; updateRating()"); await pg.wait_for_timeout(700)
    check(sql('select quizzes_done, quiz_score from dict_ratings') == ['1|75'] and await f.evaluate('data.ratings[0].is_me'), 'Мои слова: результат теста в рейтинге', sql('select * from dict_ratings'))
    check(not pg.errs, 'Мои слова: без ошибок', pg.errs); await c.close()


async def t_platform(b):
    """Вход, перенос на другое устройство, облачные сохранения, управление игроками."""
    c = await context(b); pg = await home(c)
    await pg.evaluate("localStorage.setItem('snake_best', '10')")
    name = await register(pg, 'Проба'); await pg.wait_for_timeout(400)
    me = await pg.evaluate('KuCloud.user.playerId')
    check(sql(f"select value from player_saves where player_id='{me}' and key='snake_best'") == ['10'], 'Облако: сохранение отправлено')
    check(sql("select count(*) from player_saves where key ~ '^(kuapp_(secret|auth|pid|user|theme)|mcg_|cms_)'") == ['0'], 'Облако: ключи входа не выгружаются')
    c2 = await context(b, (1280, 800)); p2 = await home(c2)
    await p2.evaluate("localStorage.setItem('snake_best', '7'); openLogin()")
    await p2.fill('#login-name', name); await p2.fill('#login-pass', 'не тот пароль'); await p2.click('#btn-login'); await p2.wait_for_function("$('login-err').textContent")
    check('Неверный логин или пароль' in await p2.inner_text('#login-err'), 'Вход: неверный пароль — понятное сообщение', await p2.inner_text('#login-err'))
    await login(p2, name.upper())
    check(await p2.evaluate('KuCloud.user.playerId') == me, 'Вход: на втором устройстве тот же игрок')
    await answer(p2, True); await p2.wait_for_timeout(600)
    check(await p2.evaluate("localStorage.getItem('snake_best')") == '10', 'Облако: при расхождении выбрана версия из облака')
    await p2.evaluate("localStorage.setItem('snake_best', '25'); Saves.push()"); await pg.evaluate('Saves.sync()')
    check(await pg.evaluate("localStorage.getItem('snake_best')") == '25', 'Облако: новый рекорд пришёл на первое устройство')
    # приложение отправляет очки через PlatformAPI
    await pg.evaluate("PlatformAPI.gameplay.submitScore('snake', 100, 5)")
    check(await pg.evaluate('KuCloud.user.total_xp') == 5 and sql(f"select total_xp from players where id='{me}'") == ['5'], 'Очки и опыт сохранены')
    await pg.evaluate("go('stats')"); await pg.wait_for_selector('.board, .empty')
    # администратор
    ca = await context(b, (1280, 800)); pa = await home(ca); await login_admin(pa)
    # профиль: имя и пароль
    await pg.evaluate("profTab = 'acc'; go('profile')"); await pg.click('[data-act=name]'); await pg.fill('dialog.dlg[open] input', 'Проба Два'); await answer(pg, True); await pg.wait_for_timeout(400)
    check(sql(f"select name from players where id='{me}'") == ['Проба Два'] and 'Проба Два' in await pg.inner_text('.me'), 'Профиль: имя изменено')
    await pg.click('[data-act=password]'); await pg.fill('#pass-old', PASS); await pg.fill('#pass-new', 'новый-пароль-1'); await pg.click('#btn-pass'); await pg.wait_for_function("!$('pass').open")
    check(True, 'Профиль: пароль изменён')
    # управление
    await pa.evaluate("go('admin')"); await pa.wait_for_selector('.totals'); check('всего игроков' in await pa.inner_text('.totals'), 'Админ: сводка')
    await pa.click('[data-adm=players]'); await pa.wait_for_selector('.user-row'); await pa.fill('#adm-find', name); await pa.wait_for_timeout(700)
    check(await pa.locator('#adm-list .user-row').count() == 1, 'Админ: поиск находит одного игрока')
    await pa.click('#adm-list .user-row'); await pa.click('[data-act=block]'); await pa.locator('dialog.dlg[open] button[value=ok]').click(); await pa.wait_for_timeout(600)
    check(sql("select id from players where status='blocked'") == [me], 'Админ: блокируется нужный игрок')
    await pg.evaluate('KuCloud.refresh()'); check(await pg.evaluate('!KuCloud.user'), 'Заблокированный игрок выходит из аккаунта')
    check('заблокирован' in await pa.inner_text('.adm-d.card'), 'Админ: карточка показывает новое состояние'); await pa.click('.adm-d.card [data-x]'); await pa.wait_for_function("!document.querySelector('dialog[open]')"); await pa.click('[data-new]')
    for v in ('Новичок', 'Novichok', 'выданный-пароль'): await pa.fill('dialog.dlg[open] input', v); await answer(pa, True)
    await answer(pa, True); check(sql("select name from players where login='novichok'") == ['Новичок'], 'Админ: аккаунт создан')
    c3 = await context(b); p3 = await home(c3); await login(p3, 'novichok', 'выданный-пароль'); check(True, 'Выданный логин работает'); await c3.close()
    for tab in ('rooms', 'log'): await pa.click('[data-adm=home]'); await pa.wait_for_selector('.totals'); await pa.click(f'[data-adm={tab}]'); await pa.wait_for_selector('#admin-body table, #admin-body .empty b')
    await pa.click('[data-adm=home]'); await pa.wait_for_selector('.totals'); await pa.click('[data-adm=tables]'); await pa.wait_for_selector('#tab-data table')
    n = int(sql('select count(*) from dict_categories')[0]); sql("insert into dict_categories (id,name) values ('tmp','Временная')")
    await pa.select_option('#tbl-name', 'dict_categories'); await pa.locator('tr', has_text='Временная').locator('[data-del]').click(); await answer(pa, True); await pa.wait_for_timeout(500)
    check(sql('select count(*) from dict_categories') == [str(n)], 'Админ: строка таблицы удалена')
    for q in (pg, p2, pa): check(not q.errs, 'Платформа: без ошибок', q.errs)
    for x in (c, c2, ca): await x.close()


async def t_saves(b):
    """Прогресс уходит в базу во время игры и при закрытии вкладки; запуск по ссылке начинается со свежего прогресса."""
    c = await context(b); pg = await home(c); name = await register(pg, 'Сохраняющий'); me = await pg.evaluate('KuCloud.user.playerId')
    val = lambda k: sql(f"select value from player_saves where player_id='{me}' and key='{k}'")
    async def wait(k, v, ms):
        for _ in range(ms // 250):
            if val(k) == [v]: return True
            await asyncio.sleep(.25)
        return False
    f = await launch(pg, 'snake'); await f.evaluate("localStorage.setItem('snake_best', '11')")
    check(await wait('snake_best', '11', 26000), 'Сохранения: рекорд ушёл в базу, не выходя из игры', val('snake_best')); check(await pg.evaluate('appOpen()'), 'Сохранения: игра при этом открыта')
    await f.evaluate("document.addEventListener('visibilitychange', () => localStorage.setItem('snake_best', '12'))"); f = None          # игра дописывает прогресс в последний момент
    await pg.goto('about:blank'); check(await wait('snake_best', '12', 5000), 'Сохранения: закрыли вкладку во время игры — прогресс в базе', val('snake_best'))
    c2 = await context(b, (1280, 800)); p2 = await home(c2); await login(p2, name); await p2.evaluate('Saves.sync()'); check(await p2.evaluate("localStorage.getItem('snake_best')") == '12', 'Сохранения: прогресс пришёл на другое устройство')
    await p2.goto('about:blank'); sql(f"update player_saves set value = '40', rev = rev + 1 where player_id='{me}' and key='snake_best'")
    # что лежит на устройстве в миг запуска игры. Не в самом окне игры: браузер иногда не выполняет там начальный скрипт повторно
    await c2.add_init_script("{ const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src'); Object.defineProperty(HTMLIFrameElement.prototype, 'src', { ...d, set(v) { if (v.includes('/apps/snake/')) window.seen = localStorage.getItem('snake_best'); d.set.call(this, v); } }); }")
    await p2.goto(URL + '?app=snake'); f = None
    for _ in range(90):
        f = next((f for f in p2.frames if '/apps/snake/' in f.url), None)
        if f: break
        await p2.wait_for_timeout(100)
    await f.wait_for_load_state(); seen = await p2.evaluate('window.seen')
    check(seen == '40', 'Сохранения: ярлык открывает игру уже со свежим прогрессом', seen)
    await p2.evaluate('closeApp()'); await p2.wait_for_timeout(600); check(val('snake_best') == ['40'] and await p2.evaluate("!document.querySelector('dialog.dlg[open]')"), 'Сохранения: лишних вопросов нет', val('snake_best'))
    # Студия языка: занимались на двух устройствах — складывается само, без вопроса
    study = lambda n, word: json.dumps({'on': 1, 'done': {n: 100}, 'w': {word: [2, 105, 0]}, 'days': {str(100 + len(n)): 5}}, ensure_ascii=False)
    await p2.evaluate("v => localStorage.setItem('lang_en', v)", study('u1', 'bread')); await p2.evaluate('Saves.sync()')
    row = json.dumps({**json.loads(study('u02', 'milk'))}, ensure_ascii=False).replace("'", "''"); sql(f"update player_saves set value = '{row}', rev = rev + 1 where player_id='{me}' and key='lang_en'")
    await p2.evaluate("v => localStorage.setItem('lang_en', v)", study('u1', 'cheese')); await p2.evaluate('Saves.sync()'); got = json.loads(val('lang_en')[0]); here = json.loads(await p2.evaluate("localStorage.getItem('lang_en')"))
    check(set(got['done']) == {'u1', 'u02'} and set(got['w']) == {'cheese', 'milk'} and here == got and await p2.evaluate("!document.querySelector('dialog.dlg[open]')"), 'Сохранения: занятия языком с двух устройств сложились без вопроса', got)
    # вид отчётов настроили на двух устройствах — остаётся тот, что новее, и вопроса нет
    board = lambda t: json.dumps({'t': t, 'lay': {'dash': {'off': [f'k{t}']}}})
    for app in ('finance', 'company'):
        k = app + '_board'; put = "([k, v]) => localStorage.setItem(k, v)"; await p2.evaluate(put, [k, board(10)]); await p2.evaluate('Saves.sync()')
        for cloud, mine, want in ((20, 15, 20), (30, 40, 40)):
            sql(f"update player_saves set value = '{board(cloud)}', rev = rev + 1 where player_id='{me}' and key='{k}'"); await p2.evaluate(put, [k, board(mine)]); await p2.evaluate('Saves.sync()')
            got = [json.loads(x)['t'] for x in (val(k)[0], await p2.evaluate("k => localStorage.getItem(k)", k))]; check(got == [want, want] and await p2.evaluate("!document.querySelector('dialog.dlg[open]')"), f'Сохранения: вид отчётов ({app}) — остаётся новый, без вопроса', (cloud, mine, got))
    for q in (pg, p2): check(not q.errs, 'Сохранения: без ошибок', q.errs)
    await c.close(); await c2.close()


async def t_progress(b):
    """Видно, что прогресс сохраняется: значок на «←», надпись рядом, итог после выхода — гость, аккаунт, без сети, свои хранилища."""
    kind = lambda pg: pg.evaluate('SaveMark.kind')
    async def tip(pg, text, ms=6000):
        try: await pg.wait_for_function("t => !$('save-tip').hidden && $('save-tip').textContent.includes(t)", arg=text, timeout=ms); return True
        except Exception: return False
    async def said(pg, text, ms=9000):
        try: await pg.wait_for_function("t => $('toast').classList.contains('show') && $('toast').textContent.includes(t)", arg=text, timeout=ms); return True
        except Exception: return False
    c = await context(b, (360, 640)); pg = await home(c); f = await launch(pg, 'snake')
    check(await tip(pg, 'Без входа прогресс только на этом устройстве') and await kind(pg) == 'guest', 'Прогресс: гость предупреждён сразу')
    await f.evaluate("localStorage.setItem('snake_best', '7')"); check(await tip(pg, 'Сохранено на этом устройстве') and await kind(pg) == 'device', 'Прогресс: гость видит запись на устройстве')
    await pg.evaluate('closeApp()'); check(await said(pg, 'Змейка: прогресс сохранён на этом устройстве'), 'Прогресс: итог после выхода у гостя', await pg.inner_text('#toast'))
    name = await register(pg, 'Заметный'); await pg.evaluate("$('toast').className = 'toast'"); me = await pg.evaluate('KuCloud.user.playerId')
    f = await launch(pg, 'snake'); check(await tip(pg, 'Прогресс сохраняется сам') and await kind(pg) == 'ok', 'Прогресс: с аккаунтом — галочка')
    box = await pg.evaluate("(() => { const d = $('save-dot').getBoundingClientRect(), t = $('save-tip').getBoundingClientRect(); return [d.right, d.bottom, t.right, getComputedStyle($('save-tip')).pointerEvents]; })()")
    check(box[0] <= 64 and box[1] <= 64 and box[2] <= 360 and box[3] == 'none', 'Прогресс: значок в своём углу, надпись на экране и не мешает касаниям', box)
    await pg.wait_for_function("$('save-tip').hidden"); await f.evaluate("localStorage.setItem('snake_best', '8')"); await pg.wait_for_function("SaveMark.kind === 'later'", timeout=2000)
    ok = await tip(pg, 'Прогресс сохранён'); val = sql(f"select value from player_saves where player_id='{me}' and key='snake_best'")
    check(ok and val == ['8'] and await kind(pg) == 'ok', 'Прогресс: «сохранён» появляется, когда запись уже в базе', val)
    await c.set_offline(True); await f.evaluate("localStorage.setItem('snake_best', '9')"); check(await tip(pg, 'Нет сети', 26000) and await kind(pg) == 'offline', 'Прогресс: без сети — честно сказано')
    await c.set_offline(False); check(await tip(pg, 'Прогресс сохранён', 12000), 'Прогресс: сеть вернулась — досохранилось')
    await pg.evaluate('closeApp()'); check(await said(pg, 'Змейка: прогресс сохранён'), 'Прогресс: итог после выхода', await pg.inner_text('#toast'))
    await pg.evaluate("$('toast').className = 'toast'"); await launch(pg, 'snake'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(900)
    check(not await pg.evaluate("$('toast').classList.contains('show') && /Змейка/.test($('toast').textContent)"), 'Прогресс: ничего не менялось — лишнего не говорит', await pg.inner_text('#toast'))
    f = await launch(pg, 'kucraft'); await f.wait_for_function("!syncing && $('menuHint').textContent.startsWith('Миры сохраняются')"); await f.evaluate("tellPlatform('device')"); check(await kind(pg) == 'exit' and await tip(pg, 'в облако — при выходе'), 'Прогресс: КуКрафт — мир пока на устройстве', await kind(pg))
    await f.evaluate("tellPlatform('ok')"); check(await kind(pg) == 'ok', 'Прогресс: КуКрафт — мир в облаке'); await pg.evaluate('closeApp()')
    f = await launch(pg, 'marketplace'); await f.wait_for_function('cloudMode && !!currentUser', timeout=8000)
    await f.evaluate("commit('market_save_profile', {p: {name: 'Лавка', role: 'buyer', email: 'l@x.kg', phone: '+996700000003', emailVerified: true}})"); check(await tip(pg, 'Данные сохранены'), 'Прогресс: СтройМаркет сообщает о записи')
    await pg.evaluate('closeApp()'); bad = []
    for app in await pg.evaluate('allGames().map(g => g.id)'):
        await pg.evaluate('id => launchApp(id)', app); await pg.wait_for_function("SaveMark.run?.hello", timeout=20000)
        if not await pg.evaluate("SaveMark.run.id === session.appId && !!$('save-dot').querySelector('svg path') && ['ok', 'busy', 'later'].includes(SaveMark.kind)"): bad.append((app, await kind(pg)))
    check(not bad, 'Прогресс: значок есть во всех играх и приложениях', bad); check(not pg.errs, 'Прогресс: без ошибок', pg.errs)
    await c.close()


async def t_market(b):
    """Продавец и покупатель с разных устройств: товар → заявка → переписка."""
    async def user(size, prof):
        c = await context(b, size); pg = await home(c); await register(pg, prof['name']); f = await launch(pg, 'marketplace')
        await f.wait_for_function("cloudMode && !!currentUser", timeout=8000)
        await f.evaluate("p => commit('market_save_profile', {p})", {**prof, 'emailVerified': True, 'verified': 2}); await f.evaluate('enterPlatform()')
        return c, pg, f
    c1, p1, seller = await user((1280, 800), {'name': 'БетонСтрой', 'role': 'seller', 'email': 's@x.kg', 'phone': '+996700000001'})
    await seller.evaluate("openProductForm()"); await p1.wait_for_timeout(200)
    await seller.fill('#pf-name', 'Бетон М300'); await seller.fill('#pf-price', '4500'); await seller.evaluate('saveProduct()'); await p1.wait_for_timeout(500)
    check(sql('select name, price::int from market_products') == ['Бетон М300|4500'], 'Маркет: товар опубликован', sql('select name, price from market_products'))
    c2, p2, buyer = await user((390, 844), {'name': 'Покупатель', 'role': 'buyer', 'email': 'b@x.kg', 'phone': '+996700000002'})
    check(await buyer.evaluate('DB.products.length') == 1, 'Маркет: покупатель видит товар')
    await buyer.evaluate("openCreateRequest(DB.products[0].id)"); await buyer.fill('#cr-qty', '3'); await buyer.evaluate('submitRequest(DB.products[0].id)'); await p2.wait_for_timeout(500)
    check(sql('select status, quantity, total_price::int from market_requests') == ['open|3|13500'], 'Маркет: заявка создана', sql('select * from market_requests'))
    await seller.evaluate("refreshMarket()"); await seller.evaluate("switchTab('requests')")
    check('Бетон М300' in await seller.inner_text('#req-list'), 'Маркет: заявка у продавца'); await seller.evaluate("changeReqStatus(DB.requests[0].id, 'assigned')"); await p1.wait_for_timeout(400)
    await buyer.evaluate("openSellerChat(DB.products[0].sellerId)"); await p2.wait_for_timeout(500)
    await buyer.fill('.chat-inp', 'Когда доставка?'); await buyer.click('.chat-send-btn'); await p2.wait_for_timeout(500)
    await seller.evaluate("refreshMarket()"); await seller.evaluate("openChat(DB.chats[0].id)")
    check('Когда доставка?' in await seller.inner_text('#chat-conv'), 'Маркет: сообщение дошло')
    await buyer.evaluate('refreshMarket()'); check(await buyer.evaluate("DB.requests[0].status") == 'assigned', 'Маркет: статус дошёл до покупателя')
    for q in (p1, p2): check(not q.errs, 'Маркет: без ошибок', q.errs)
    await c1.close(); await c2.close()


async def t_online(b):
    """Крестики-нолики по сети: комната, ходы двух игроков, выход соперника. Realtime на стенде нет — работает опрос."""
    open_new()
    c1 = await context(b); p1 = await home(c1); await register(p1, 'Первый'); f1 = await launch(p1, 'tictac')
    c2 = await context(b, (1280, 800)); p2 = await home(c2); await register(p2, 'Второй'); f2 = await launch(p2, 'tictac')
    was = sql("select id from private.rooms")               # комнаты групп, прошедших раньше в этой же базе
    await f1.evaluate("settings.v = 'c3'; openNetLobby()"); await f1.locator('text=/создать комнату/i').first.click()
    for _ in range(40):
        code = [r for r in sql("select id from private.rooms") if r not in was]
        if code: break
        await p1.wait_for_timeout(200)
    check(len(code) == 1 and len(code[0]) == 4, 'Сеть: комната создана', code)
    await f2.evaluate("settings.v = 'c3'; openNetLobby()"); await f2.wait_for_timeout(500)
    await f2.fill('.kn-inp[placeholder=КОД]', code[0]); await f2.locator('.kn-btn', has_text='Войти').first.click()
    for f in (f1, f2): await f.wait_for_function('typeof net !== "undefined" && !!net', timeout=15000)
    first, second = (f1, f2) if await f1.evaluate('net.seat === net.xSeat') else (f2, f1)
    for n, (f, i) in enumerate(((first, 0), (second, 4), (first, 1), (second, 5), (first, 2))):
        await f.wait_for_function(f'net.moves.length === {n} && !net.sending', timeout=15000); await f.evaluate(f'onCell({i}, {{}})')
    for f in (f1, f2):
        try: await f.wait_for_function('net.moves.length === 5', timeout=15000); ok = True
        except Exception: ok = False
        check(ok, 'Сеть: пять ходов дошли', await f.evaluate('net && net.moves'))
    await p1.wait_for_timeout(1500); check(sql('select count(*) from matches') == ['1'], 'Сеть: победа засчитана', sql('select * from matches'))
    # приглашение из раздела «Онлайн»: у второго игрока открывается игра и партия начинается
    await p1.evaluate('closeApp()'); await p2.evaluate('closeApp()'); await p1.wait_for_timeout(300)
    for app, ready in (('reversi', "typeof net !== 'undefined' && !!net"), ('wallrush', "typeof net !== 'undefined' && !!net"), ('billiard', "typeof net !== 'undefined' && !!net"), ('sudoku', "typeof isDuelNet === 'function' && !!isDuelNet()"), ('tictac', "typeof net !== 'undefined' && !!net"), ('battleship', "typeof NET !== 'undefined' && !!NET"), ('durak', "typeof NET !== 'undefined' && !!NET")):
        await p2.evaluate('Online.ping()'); await p1.evaluate("go('online')"); await p1.evaluate('Online.load()')
        await p1.locator('.user-row', has_text='Второй').locator('[data-call]').click(); await p1.locator(f'dialog[open] button[value={app}]').click()
        for _ in range(60):
            if sql('select count(*) from private.invites') == ['1']: break
            await p1.wait_for_timeout(200)
        await p2.evaluate('Online.ping()'); await p2.click('#invite [data-inv=yes]')
        ok = True
        for pg in (p1, p2):
            f = None
            for _ in range(50):
                f = next((f for f in pg.frames if f'/apps/{app}/' in f.url), None)
                if f: break
                await pg.wait_for_timeout(100)
            try: await f.wait_for_function(ready, timeout=15000)
            except Exception: ok = False
        check(ok, f'Приглашение: {app} — партия началась у обоих')
        await p1.evaluate('closeApp()'); await p2.evaluate('closeApp()'); await p1.wait_for_timeout(300)
    # быстрая игра
    await p1.evaluate("go('online')"); await p1.click('[data-quick=wallrush]')
    for _ in range(50):
        if sql("select count(*) from private.rooms where status='waiting'") == ['1']: break
        await p1.wait_for_timeout(200)
    await p2.evaluate("go('online')"); await p2.click('[data-quick=wallrush]')
    try: await p2.wait_for_function("document.querySelector('#app-iframe').contentWindow.__ev?.('typeof net !== \"undefined\" && !!net')", timeout=15000); ok = True
    except Exception as e: ok = False
    check(ok, 'Быстрая игра: второй игрок сразу попал к первому')
    for q in (p1, p2): check(not q.errs, 'Сеть: без ошибок', q.errs)
    await c1.close(); await c2.close()


async def t_worlds(b):
    """КуКрафт: мир виден на втором устройстве, правки и удаление доходят."""
    c = await context(b, (1280, 800)); pg = await home(c); name = await register(pg); f = await launch(pg, 'kucraft'); await new_world(pg, f)
    key = await f.evaluate(PUT); await pg.evaluate('closeApp()'); await pg.wait_for_function("!document.querySelector('iframe.retired')", timeout=20000)
    check(sql('select deleted, data is not null from kucraft_worlds') == ['f|t'], 'Миры: мир ушёл в облако', sql('select world_id, deleted from kucraft_worlds'))
    c2 = await context(b, (1280, 800)); p2 = await home(c2); await login(p2, name)
    f2 = await launch(p2, 'kucraft'); await f2.wait_for_selector('.world', timeout=10000)
    check(await f2.evaluate(GET, key) == 3, 'Миры: на втором устройстве тот же блок')
    await f2.click('.world .del'); await f2.locator('.ku-dialog .ku-btn.red').click(); await p2.wait_for_timeout(1500)
    check(sql('select deleted, data is null from kucraft_worlds') == ['t|t'], 'Миры: удаление дошло до облака')
    f = await launch(pg, 'kucraft'); await pg.wait_for_timeout(1500)
    check(await f.locator('.world').count() == 0, 'Миры: удалённый мир исчез и на первом устройстве')
    for q in (pg, p2): check(not q.errs, 'Миры: без ошибок', q.errs)
    await c.close(); await c2.close()


async def t_builder(b):
    """Конструктор: администратор правит программу, Тренер показывает новую версию."""
    c = await context(b, (1280, 800)); pg = await home(c); await login_admin(pg); f = await launch(pg, 'tpb'); await pg.wait_for_timeout(500)
    await f.locator('[title="Загрузить список программ"]').first.click(); await pg.wait_for_timeout(900)
    names = await f.evaluate("JSON.parse(localStorage.cms_programs).map(p => p.title)"); check(len(names) > 1, 'Конструктор: список программ загружен', names)
    await f.locator(f'text={names[0]}').first.click(); await pg.wait_for_timeout(800)
    title = f.locator(f'input[value="{names[0]}"]').first; await title.fill('Проверка сборки'); await f.locator('button:has-text("Сохранить")').first.click(); await pg.wait_for_timeout(1200)
    check(sorted(sql('select path from content_docs'))[0] == 'workouts/index.json' and int(sql('select count(*) from content_docs')[0]) == 2, 'Конструктор: программа и индекс в базе', sql('select path from content_docs'))
    await pg.evaluate('closeApp()'); f = await launch(pg, 'trainer'); await pg.wait_for_timeout(1200)
    check(any('Проверка сборки' in str(x) for x in await f.evaluate('workoutsIndex.map(w => w.title)')), 'Тренер: видит правку', await f.evaluate('workoutsIndex.map(w => w.title)'))
    check(not pg.errs, 'Конструктор: без ошибок', pg.errs); await c.close()


async def t_themes(b):
    """Каждая тема доходит до всех приложений, основной текст читается."""
    ratio = """() => { const lum = c => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const s = getComputedStyle(document.documentElement), p = document.createElement('i'); document.body.append(p); const val = n => { p.style.color = `var(${n})`; return lum(getComputedStyle(p).color); };
      const r = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05); const out = [r(val('--text'), val('--bg1')), r(val('--muted'), val('--bg1'))]; p.remove(); return out; }"""
    c = await context(b); pg = await home(c)
    for t in ('light', 'dark', 'warm', 'neon'):
        await pg.click('#btn-theme'); await pg.click(f'#theme-pop [data-theme-id={t}]')
        r = await pg.evaluate(ratio); check(r[0] >= 7 and r[1] >= 4.5, f'Тема {t}: текст платформы контрастный', r)
        for app in ('tictac', '2048', 'tetris', 'minesweeper', 'dictionary', 'trainer', 'tpb', 'marketplace'):
            f = await launch(pg, app); await pg.wait_for_timeout(250)
            check(await f.evaluate('document.documentElement.dataset.theme') == t, f'Тема {t}: {app}')
            await pg.evaluate('closeApp()'); await pg.wait_for_timeout(120)
    f = await launch(pg, 'tictac'); await pg.evaluate("KuTheme.set('light')"); await pg.wait_for_timeout(200)
    check(await f.evaluate('document.documentElement.dataset.theme') == 'light', 'Тема меняется и в открытой игре')
    check(not pg.errs, 'Темы: без ошибок', pg.errs); await c.close()


async def t_news(b):
    """Кнопка «?»: точка о новой версии, окно помещается, история раскрывается, игра открывается."""
    for label, size in SCREENS.items():
        c = await context(b, size); await c.add_init_script("if (!localStorage.kuapp_news) { localStorage.kuapp_news = '4.1'; localStorage.mcg_launches = '{}'; }"); pg = await home(c); n = f'Новости {label}: '
        await pg.evaluate("$('btn-install').hidden = false")
        r = await pg.evaluate("""() => { const e = [...document.querySelectorAll('.top .brand, .top-actions > *')].map(e => e.getBoundingClientRect()).filter(r => r.width); return document.documentElement.scrollWidth <= innerWidth && e.every(r => r.left >= 0 && r.right <= innerWidth) && e.every((a, i) => e.every((b, j) => i >= j || a.right <= b.left + 1 || b.right <= a.left + 1)); }"""); check(r, n + 'кнопки шапки помещаются')
        await pg.evaluate("$('btn-install').hidden = true"); check(await pg.evaluate("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.top .brand b')].every(e => !e.offsetWidth || e.getBoundingClientRect().right < $('btn-random').getBoundingClientRect().left)"), n + 'название не наезжает на кнопки')
        check(await pg.evaluate("$('btn-news').classList.contains('dot')"), n + 'точка о новой версии'); await pg.click('#btn-news')
        r = await pg.evaluate("""() => { const d = document.querySelector('.news').getBoundingClientRect(), l = document.querySelector('.news-list'); return [d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight, l.scrollWidth <= l.clientWidth, l.scrollHeight > l.clientHeight]; }"""); check(r == [True] * 3, n + 'окно помещается, список листается', r)
        check(await pg.evaluate("CHANGELOG.filter(r => versionNewer(r.v, '4.1')).length === document.querySelectorAll('.ver[open]').length && versionNewer('4.10', '4.9')"), n + 'раскрыты непросмотренные версии')
        await pg.locator('.ver').last.locator('summary').click(); check(await pg.locator('.ver').last.evaluate('e => e.open'), n + 'старая версия раскрывается')
        await pg.click('[data-news-close]'); await pg.wait_for_timeout(200); check(await pg.evaluate("!document.querySelector('.news') && !$('btn-news').classList.contains('dot')"), n + 'закрылось, точка пропала')
        await pg.reload(); await ready(pg); check(not await pg.evaluate("$('btn-news').classList.contains('dot')"), n + 'точка не возвращается')
        await pg.click('#btn-news'); await pg.locator('[data-news-app=farm]').first.scroll_into_view_if_needed() if await pg.locator('.ver[open] [data-news-app=farm]').count() else await pg.locator('.ver').nth(await pg.evaluate("CHANGELOG.findIndex(r => r.v === '4.2')")).locator('summary').click()
        await pg.locator('.ver[open] [data-news-app=farm]').first.click(); await pg.wait_for_timeout(200); check(await pg.evaluate("appOpen() && !document.querySelector('.news')"), n + 'игра открывается из новостей'); check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()
    c = await context(b); pg = await home(c); check(not await pg.evaluate("$('btn-news').classList.contains('dot')"), 'Новости: у нового игрока точки нет')
    await pg.evaluate("go('settings'); settTab = 'update'; settOpen = true; renderSettings()"); await pg.click('[data-act=news]'); check(await pg.locator('.news').count() == 1, 'Новости: открываются из настроек'); await c.close()


async def t_utils(b):
    c = await context(b, net=False); pg = await home(c)
    if want('tpb'):
        f = await launch(pg, 'tpb'); await pg.wait_for_timeout(600)
        check(await f.evaluate("document.querySelectorAll('#root svg').length") > 2, 'Конструктор: работает без внешних библиотек, иконки на месте')
        empty = await f.evaluate("[...document.querySelectorAll('#root svg')].filter(s => !s.innerHTML.trim()).length")
        check(empty == 0, 'Конструктор: пустых иконок нет', empty)
        await pg.evaluate('closeApp()')
    if want('trainer'):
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
    c = await context(b, size); pg = await home(c); f = await launch(pg, app); await pg.wait_for_timeout(500)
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
        score = await ev('S.score'); await pg.evaluate('closeApp()'); f = await launch(pg, 'blockblast'); await pg.wait_for_timeout(400); await f.click('#btn-classic'); await pg.wait_for_timeout(300)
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


async def t_full(b):
    """Телефон: игра открывается на весь экран и выходит из него при закрытии; настройка выключает."""
    for size in ((390, 844), (844, 390)):
        c = await context(b, size); pg = await home(c); tag = f'Полный экран {size[0]}×{size[1]}: '; full = '!!document.fullscreenElement'
        f = await launch(pg, 'kucraft'); await pg.wait_for_timeout(500)
        check(await pg.evaluate(full), tag + 'включается при запуске игры')
        r = await pg.evaluate("(() => { const r = document.getElementById('app-iframe').getBoundingClientRect(); return [r.left, r.top, r.width - innerWidth, r.height - innerHeight]; })()")
        check(r == [0, 0, 0, 0], tag + 'игра занимает всё окно', r)
        await f.evaluate('window.kuBack = () => true; 1'); await pg.evaluate('document.exitFullscreen()'); await pg.wait_for_timeout(500); await pg.touchscreen.tap(size[0] - 14, size[1] / 2); await pg.wait_for_timeout(500)
        check(await pg.evaluate(full), tag + 'после «Назад» возвращается касанием')
        await pg.evaluate("launchApp('tetris')"); await pg.wait_for_timeout(300); await pg.locator('#btn-float-back').click(); await pg.wait_for_timeout(400)
        check(not await pg.evaluate(full), tag + 'выключается при закрытии')
        await launch(pg, 'trainer'); await pg.wait_for_timeout(300); check(not await pg.evaluate(full), tag + 'приложения с текстом — в обычном окне'); await pg.locator('#btn-float-back').click(); await pg.wait_for_timeout(300)
        await pg.evaluate("openSett('screen')"); await pg.locator('[data-act=full-off]').click(); await pg.evaluate("go('apps')"); await launch(pg, 'tetris'); await pg.wait_for_timeout(300)
        check(not await pg.evaluate(full), tag + 'настройка выключает'); check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()


async def t_arcade(b):
    """Тетрис (и его Blast) и Змейка: управление работает, а показ плавно приходит туда, где фигура стоит по правилам."""
    for size in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if want('tetris'):
            c, pg, f, ev = await hooked(b, 'tetris', size); tag = f'Тетрис {size[0]}×{size[1]}: '
            await ev("startClassic('marathon');E.begin();handleEvents()"); await pg.wait_for_timeout(250)
            x0, r0 = await ev('[E.cur.x,E.cur.rot]'); t = await ev('E.cur.type')
            await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowUp'); await pg.wait_for_timeout(400)
            x, r, vx, ang, y, vy = await ev('[E.cur.x,E.cur.rot,G.vis.x,G.vis.ang,E.cur.y,G.vis.y]')
            check(x == x0 - 1 and (r == 1 or t == 'O'), tag + 'ход и поворот', [t, x0, x, r])
            check(vx == x and ang == 0 and abs(vy - y) < .6, tag + 'фигура доехала до своей клетки', [vx, x, ang, vy, y])
            await ev("for(let r=1;r<4;r++)for(let x=0;x<COLS;x++)E.board[E.total-r][x]='J';E.board[E.total-4][0]='T';E.hardDrop();handleEvents()"); await pg.wait_for_timeout(60)
            check(await ev("E.state==='clearing'&&!!G.drop"), tag + 'очистка линий с анимацией'); await pg.wait_for_timeout(900)
            check(await ev("E.state==='fall'&&!G.drop&&E.lines>=3&&E.board[E.total-1][0]==='T'&&G.shown===E.score&&$('#cScoreTop').textContent===fmt(E.score)"), tag + 'ряды упали, очки досчитались', await ev('[E.state,E.lines,E.score,G.shown]'))
            await pg.keyboard.press('KeyP'); await pg.wait_for_timeout(150); check(await f.locator('#pauseOverlay').is_visible(), tag + 'пауза')
            await ev("quitToMenu();startBlast();blast.pieces[0]={m:[[1,1]],ci:1,used:false}"); await pg.wait_for_timeout(700)
            box = await f.evaluate("(()=>{const q=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.top,r.width,r.height]};return [q('.tray-slot[data-i=\"0\"]'),q('#blastCanvas')]})()")
            (a, d, w, h), (l, tp, bw, bh) = box; s0 = (a + w / 2, d + h / 2); k = bw / await ev('BS'); lift = 70 if size[0] < 1000 else 24
            async def drag(z):
                if size[0] < 1000: await touch_drag(pg, s0, z)
                else: await pg.mouse.move(*s0); await pg.mouse.down(); await pg.mouse.move(*z, steps=6); await pg.mouse.up()
            await drag((l + bw / 2, max(2, tp - 60))); await pg.wait_for_timeout(500)
            check(await ev('!blast.pieces[0].used&&!blast.back&&!blast.drag'), tag + 'Blast: мимо поля — фигура вернулась в лоток')
            await drag((l + 3 * k, tp + 2.5 * k + lift)); await pg.wait_for_timeout(500)
            check(await ev('blast.board[2][2]===1&&blast.board[2][3]===1&&!blast.placed.length&&blast.shown===blast.score'), tag + 'Blast: фигура встала под палец', await ev('blast.board.flat().filter(v=>v!=null).length'))
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('snake'):
            c, pg, f, ev = await hooked(b, 'snake', size); tag = f'Змейка {size[0]}×{size[1]}: '
            await ev("UI.start({mode:'endless'});UI.ready=1"); await pg.wait_for_timeout(200)
            d0 = await ev('UI.G.snakes[0].dir'); key = 'ArrowRight' if d0 % 2 == 0 else 'ArrowDown'
            await pg.keyboard.press(key); await pg.wait_for_timeout(500)
            check(await ev('UI.G.snakes[0].dir') == (1 if d0 % 2 == 0 else 2), tag + 'поворот')
            check(await ev('(()=>{const s=UI.G.snakes[0],l=R.look.get(s);return Math.abs(Math.cos(l.ang)-SE.DX[s.dir])<.05})()'), tag + 'голова повернулась по ходу')
            n0 = await ev("(()=>{const G=UI.G,s=G.snakes[0];G.foods=[{c:G.nb[s.body[0]*4+s.dir],type:'apple',life:0,par:1}];return s.body.length})()"); await pg.wait_for_timeout(350)
            check(await ev('UI.G.snakes[0].body.length') == n0 + 1 and await ev('R.look.get(UI.G.snakes[0]).gulps.length') >= 0, tag + 'съела яблоко и выросла')
            await pg.keyboard.press('KeyP'); a0 = await ev('UI.G.acc'); await pg.wait_for_timeout(200); check(await ev("UI.state==='PAUSED'") and await ev('UI.G.acc') == a0, tag + 'пауза')
            await ev("UI.resume();UI.ready=1"); await pg.wait_for_timeout(100)
            await ev("(()=>{const G=UI.G,s=G.snakes[0];G.walls[G.nb[s.body[0]*4+s.dir]]=1;R.bgDirty=true})()"); await pg.wait_for_timeout(2000)
            check(await ev("UI.state==='OVER'"), tag + 'конец партии после удара о стену', await ev('UI.state'))
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()


async def t_shell(b):
    """Светлая тема и оригинальная графика по умолчанию, выбор графики, ярлыки, подсказка поворота."""
    c = await context(b); pg = await home(c)
    check(await pg.evaluate("document.documentElement.dataset.theme==='light'&&KuTheme.art()==='original'"), 'По умолчанию: светлая тема и оригинальная графика')
    check(await pg.locator('[data-id="clicker"]').count() == 0 and await pg.evaluate("appName('clicker')") == 'Атлет', 'Убранной игры нет в каталоге')
    f = await launch(pg, 'tetris'); check(await f.evaluate("document.documentElement.dataset.art") == 'original', 'Игра открылась в оригинальной графике')
    await f.evaluate("KuTheme.setArt('neon')"); check(await f.evaluate("KuTheme.art()") == 'neon' and await pg.evaluate("KuTheme.art()") == 'original', 'Выбор внутри игры не меняет общий')
    await pg.locator('#btn-float-back').click(); await pg.evaluate("openSett('view')"); await pg.locator('[data-act=art-original]').click()
    check(await pg.evaluate("localStorage.kuapp_art_tetris===undefined&&localStorage.kuapp_art==='original'"), 'Общий выбор отменяет выбор в играх')
    await pg.evaluate("openSett('links')"); check(await pg.locator('.sc-row [data-more]').count() == await pg.evaluate('allGames().length'), 'Ярлыки: все приложения в списке')
    q = await c.new_page(); await q.goto(URL + 'link.html?app=kucraft'); await q.wait_for_selector('#steps:not([hidden])'); cdp = await c.new_cdp_session(q); m = await cdp.send('Page.getAppManifest')
    check(m['url'].endswith('/links/kucraft.json') and not m['errors'] and await q.title() == 'КуКрафт', 'Ярлык: описание своей игры без ошибок', m['errors'])
    await q.click('#open'); await q.wait_for_function("typeof appOpen==='function'&&appOpen()"); check('/#kucraft' in q.url, 'Ярлык открывает игру', q.url)
    check(await q.evaluate("Turn.need") == 'landscape', 'Поворот: КуКрафту нужен альбом'); await q.wait_for_selector('#turn-tip:not([hidden])')
    await q.locator('#turn-tip [aria-label]').click(); await q.evaluate("closeApp()"); await q.wait_for_timeout(300); await q.evaluate("launchApp('kucraft')"); await q.wait_for_timeout(1300)
    check(await q.locator('#turn-tip').is_hidden(), 'Поворот: закрытая подсказка не возвращается'); await q.evaluate("closeApp()"); await q.wait_for_timeout(300)
    await q.evaluate("launchApp('sudoku')"); await q.wait_for_timeout(1300); check(await q.locator('#turn-tip').is_hidden(), 'Поворот: в нужном положении подсказки нет')
    check(not pg.errs, 'Оболочка: без ошибок', pg.errs); await c.close()


async def t_classic(b):
    """Сапёр и Судоку: оригинальный вид, правила классики, возврат хода, смена вида посреди партии."""
    c = await context(b); pg = await home(c)
    if want('minesweeper'):
        f = await launch(pg, 'minesweeper')
        await f.evaluate("startGame('easy')"); await f.evaluate("act('open', 40)"); await f.wait_for_function("G.state === 'play'")
        r = await f.evaluate("({mines:[...G.B.mine].filter(Boolean).length, safe:!G.B.mine[40], led:$('#led-mines').dataset.v, time:+$('#led-time').dataset.v, face:$('#btn-new').dataset.face})")
        check(r['mines'] == 10 and r['safe'], 'Сапёр: 10 мин, первый ход безопасный', r); check(int(r['led']) == 10 and r['time'] >= 1 and r['face'] == 'smile', 'Сапёр: счётчики и рожица', r)
        r = await f.evaluate("""(()=>{const n=G.B.num||G.B.n;const nb=G.B.nb;for(let i=0;i<81;i++){if(!G.open[i]||G.B.mine[i])continue;const m=nb[i].filter(j=>G.B.mine[j]);if(!m.length)continue;
      if(!nb[i].some(j=>!G.B.mine[j]&&!G.open[j]))continue;m.forEach(j=>act('flag',j));act('chord',i);return {left:nb[i].filter(j=>!G.B.mine[j]&&!G.open[j]).length,state:G.state}}return {left:0,state:G.state,none:1}})()""")
        check(r['left'] == 0 and r['state'] in ('play', 'won', 'win'), 'Сапёр: аккорд открывает соседей', r)
        before = await f.evaluate("[...G.open].join('')"); await f.evaluate("KuTheme.setArt('neon')"); await pg.wait_for_timeout(200)
        check(await f.evaluate("[...G.open].join('')") == before, 'Сапёр: смена графики не трогает партию'); await f.evaluate("KuTheme.setArt('original')")
        await f.evaluate("if (G.state==='play') act('open', [...G.B.mine].findIndex((m,i)=>m&&G.mark[i]!==1))"); await pg.wait_for_timeout(300)
        check(await f.evaluate("$('#btn-new').dataset.face") in ('dead', 'cool'), 'Сапёр: рожица после конца партии')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    if want('sudoku'):
        f = await launch(pg, 'sudoku')
        await f.evaluate("startNormal('classic',0,false)"); await f.wait_for_function("screen==='game' && !genBusy && !!G", timeout=20000)
        r = await f.evaluate("""(()=>{const i=[...G.board].findIndex(v=>!v),v=G.P.sol[i];select(i);place(v);const a=G.board[i];undo();const b=G.board[i];redo();const c=G.board[i];const g=[...G.given].findIndex(x=>x);const w=G.board[g];select(g);place(w%9+1);return {v,a,b,c,fixed:G.board[g]===w}})()""")
        check(r['a'] == r['v'] and r['b'] == 0 and r['c'] == r['v'], 'Судоку: отмена и возврат хода', r); check(r['fixed'], 'Судоку: данные цифры не меняются')
        await f.evaluate("KuTheme.setArt('neon')"); await pg.wait_for_timeout(150); check(await f.evaluate("G.board.filter(Boolean).length") > 0, 'Судоку: смена графики посреди партии')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    if want('breakout'):
        f = await launch(pg, 'breakout')
        await f.evaluate("startCampaign(0)"); await f.wait_for_function("!!W && W.left > 0"); await f.evaluate("introT = 0; W.action()")
        r = await f.evaluate("(()=>{W.applyCap('F',W.w/2,W.h/2);const a=W.net;W.applyCap('M',W.w/2,W.h/2);return [a,W.power]})()"); check(r == [True, 'M'], 'Арканоид: барьер и мегамяч', r)
        for art in ('neon', 'original'): await f.evaluate(f"KuTheme.setArt('{art}')"); await pg.wait_for_timeout(250)
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    if want('bounce'):
        f = await launch(pg, 'bounce'); await f.evaluate("startLevel(0)"); await pg.wait_for_timeout(500)
        x = await f.evaluate("W.x"); await f.evaluate("inp.right = true"); await pg.wait_for_timeout(700); check(await f.evaluate("W.x") > x, 'Bounce: мяч катится')
        for art in ('neon', 'original'): await f.evaluate(f"KuTheme.setArt('{art}')"); await pg.wait_for_timeout(250)
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    if want('dino'):
        f = await launch(pg, 'dino'); box = await pg.locator('#app-iframe').bounding_box()
        await f.evaluate("startGame('practice',{go:true})"); await f.wait_for_function("phase === 'run'", timeout=8000)
        await pg.locator('#app-splash').wait_for(state='hidden'); await pg.wait_for_timeout(300)
        await pg.touchscreen.tap(box['width'] / 2, box['height'] * .4); await pg.wait_for_timeout(90); check(await f.evaluate('G.dino.jumping'), 'Дино: касание поля — прыжок')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    if want('flappy'):
        f = await launch(pg, 'flappy')
        await f.evaluate("startRun('train')"); await pg.wait_for_timeout(600); await pg.touchscreen.tap(200, 700); await pg.wait_for_timeout(150)
        check(await f.evaluate("G.state === 'play' && G.run.flaps >= 1"), 'Флаппи: касание начинает полёт')
        await f.evaluate("pause()"); await pg.wait_for_timeout(200); await f.evaluate("resume()"); await pg.wait_for_timeout(400); n = await f.evaluate('G.run.flaps')
        await pg.touchscreen.tap(200, 700); await pg.wait_for_timeout(120); check(await f.evaluate("G.state") == 'play' and await f.evaluate('G.run.flaps') == n + 1, 'Флаппи: касание в отсчёте сразу продолжает полёт')
    check(not pg.errs, 'Классика: без ошибок', pg.errs); await c.close()


async def swipe(pg, x0, y0, x1, y1, steps=8):
    """Настоящее движение пальца: касание, ведение, отпускание."""
    cdp = await pg.context.new_cdp_session(pg)
    pt = lambda k: [{'x': x0 + (x1 - x0) * k, 'y': y0 + (y1 - y0) * k}]
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': pt(0)})
    for i in range(1, steps + 1): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': pt(i / steps)}); await pg.wait_for_timeout(16)
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await cdp.detach()


async def t_art(b):
    """Графика каждой игры переключается на ходу туда и обратно, без ошибок, и помнится."""
    open_new(); c = await context(b); pg = await home(c)
    cat = json.loads((ROOT / 'apps/index.json').read_text(encoding='utf-8'))
    for g in [g for k in cat['categories'] for g in k['games'] if not g.get('hidden') and want(g['id'])]:
        id_ = g['id']; pg.errs.clear(); f = await launch(pg, id_); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000)
        if not await f.locator('[data-ku-art], .ku-art-row').count():
            check(not pg.errs, f'Графика {id_}: одна, открывается без ошибок', pg.errs); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300); continue
        seen = [await f.evaluate('document.documentElement.dataset.art')]
        for art in ('neon', 'original'):
            await f.evaluate(f"KuTheme.setArt('{art}')"); await pg.wait_for_timeout(250); seen.append(await f.evaluate('document.documentElement.dataset.art'))
        check(seen == ['original', 'neon', 'original'] and not pg.errs, f'Графика {id_}: оригинальная сразу, неон и обратно', (seen, pg.errs)); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    await c.close()


FARM_AIM = """(x,z,y)=>{for(let i=0;i<30;i++){setCamera();const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2];cam.yaw=Math.atan2(-dx,-dz);wk.pitch=Math.atan2(-dy,Math.hypot(dx,dz))}}"""


async def t_farm3d(b):
    """Ферма от лица фермера внутри платформы: захват мыши, взгляд, ходьба, сбор и посев ряда удержанием; то же пальцами."""
    c = await context(b, (1280, 800)); pg = await home(c); await pg.evaluate("localStorage.setItem('farm_settings', JSON.stringify({low: true, intro: false}))")
    f = await launch(pg, 'farm'); await pg.locator('#app-splash').wait_for(state='hidden'); await f.locator('#btn-play3d').click(); await pg.wait_for_timeout(500)
    ev = f.evaluate; aim = lambda x, z, y=.08: ev(f'({FARM_AIM})({x},{z},{y})')
    check(await ev("!$('veil').hidden && cam.walk"), 'Ферма 3D: приглашение щёлкнуть'); await pg.mouse.click(640, 400)
    try: await f.wait_for_function('wk.locked', timeout=4000); ok = True
    except Exception: ok = False
    check(ok and await ev('document.pointerLockElement === cvO'), 'Ферма 3D: мышь захвачена внутри платформы', await ev('[wk.locked, wk.noLock]'))
    await ev("Object.assign(farmer,{x:10,z:14.6});cam.yaw=0;wk.pitch=.5"); y0 = await ev('cam.yaw'); await pg.mouse.move(900, 430, steps=6); await pg.wait_for_timeout(200)
    check(await ev('cam.yaw') < y0, 'Ферма 3D: мышь поворачивает взгляд'); z0 = await ev('farmer.z'); await pg.keyboard.down('KeyS'); await pg.wait_for_timeout(500); await pg.keyboard.up('KeyS')
    check(abs(await ev('farmer.z') - z0) > .3, 'Ферма 3D: WASD — ходьба')
    await ev("Object.assign(farmer,{x:10,z:14.6})"); n = await ev('S.inv.wheat || 0'); await aim(10.5, 12.5, .3); await pg.wait_for_timeout(200)
    await pg.mouse.down(); await pg.wait_for_timeout(80); await pg.mouse.up(); await pg.wait_for_timeout(250); check(await ev('S.inv.wheat') > n, 'Ферма 3D: щелчок собирает урожай', await ev("$('aim-t').innerText"))
    await pg.keyboard.press('Digit2'); await pg.wait_for_timeout(150); await ev("Object.assign(farmer,{x:9.08,z:15.2})"); await aim(9.5, 13.5); await pg.wait_for_timeout(150)
    await pg.mouse.down(); await pg.keyboard.down('KeyD')
    for _ in range(60):
        await pg.wait_for_timeout(40)
        if await ev("(wk.tgt&&wk.tgt.o?wk.tgt.o.x:0)==11"): break
    await pg.keyboard.up('KeyD'); await pg.wait_for_timeout(250); await pg.mouse.up(); check(await ev("S.objs.filter(o=>o.k==='bed'&&o.z===13&&o.c==='wheat').length") == 3, 'Ферма 3D: удержание засевает ряд', await ev("S.objs.filter(o=>o.k==='bed').map(o=>[o.x,o.z,o.c])"))
    await pg.mouse.wheel(0, 100); await pg.wait_for_timeout(200); check(await ev("tool && tool.t") == 'water', 'Ферма 3D: колесо меняет инструмент')
    await ev('document.exitPointerLock()'); await pg.wait_for_timeout(300); check(await ev("!wk.locked && !$('veil').hidden"), 'Ферма 3D: мышь отпущена — экран паузы')
    check(await pg.evaluate('appOpen()'), 'Ферма 3D: игра не закрылась'); check(not pg.errs, 'Ферма 3D: без ошибок', pg.errs); await c.close()
    c = await context(b); pg = await home(c); await pg.evaluate("localStorage.setItem('farm_settings', JSON.stringify({low: true, intro: false}))"); f = await launch(pg, 'farm'); ev = f.evaluate
    await pg.locator('#app-splash').wait_for(state='hidden'); await f.locator('#btn-play3d').tap(); await pg.wait_for_timeout(700); check(await ev("$('veil').hidden && !$('joy').hidden"), 'Ферма пальцем: джойстик без экрана захвата')
    j = await f.locator('#joy').bounding_box(); x0 = await ev('[farmer.x,farmer.z]'); cdp = await c.new_cdp_session(pg); jx, jy = j['x'] + j['width'] / 2, j['y'] + j['height'] / 2
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': jx, 'y': jy}]}); await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': jx, 'y': jy + 45}]}); await pg.wait_for_timeout(700)
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); x1 = await ev('[farmer.x,farmer.z]'); check(abs(x1[0] - x0[0]) + abs(x1[1] - x0[1]) > .3, 'Ферма пальцем: джойстик ведёт фермера', (x0, x1))
    y0 = await ev('cam.yaw'); await swipe(pg, 200, 420, 290, 420); await pg.wait_for_timeout(200); check(await ev('cam.yaw') != y0, 'Ферма пальцем: ведение поворачивает взгляд')
    await ev("Object.assign(farmer,{x:10,z:14.6})"); await ev(f'({FARM_AIM})(10.5,12.5,.3)'); await pg.wait_for_timeout(250); n = await ev('S.inv.wheat || 0'); await f.locator('#btn-act').tap(); await pg.wait_for_timeout(300)
    check(await ev('S.inv.wheat') > n, 'Ферма пальцем: большая кнопка собирает'); check(not pg.errs, 'Ферма пальцем: без ошибок', pg.errs); await c.close()


async def pong_main(b):
    """Телефон: старые сохранения читаются, тап → игра, палец ведёт ровно, партия доигрывается, «Ещё режимы», «Назад»."""
    c = await context(b); pg = await home(c)
    await pg.evaluate("""localStorage.setItem('pong_stats', JSON.stringify({played:9,wins:5,campaign:3,endless:7,aiW:[2,1,0,0],aiL:[0,1,1,0],ttW:[1,0,0,0],wallBest:44}));
      localStorage.setItem('pong_settings', JSON.stringify({points:5,aiLevel:0,aiChar:'spinner',winBy2:false,games:1})); localStorage.setItem('pong_history', JSON.stringify([{t:1,mode:'tennis',opp:'Новичок',res:'W',games:[1,0],scores:[[11,4]],dur:60,goals:0}]))""")
    f = await launch(pg, 'pong'); await pg.locator('#app-splash').wait_for(state='hidden'); ev = f.evaluate; cdp = await c.new_cdp_session(pg); vis = lambda s: f.locator(s).is_visible()
    check(await ev("[stats.played, stats.aiW[0], stats.endless, stats.wallBest, settings.points, settings.aiLevel, matchLog.length].join()") == '9,2,7,44,5,0,1', 'Пинг-понг: старые сохранения читаются')
    check(await f.locator('.mode:visible').count() == 2 and not await vis('#btn-tennis') and await vis('#q-level') and await ev('kuBack()') is False, 'Пинг-понг: на главном — два режима, «Назад» закрывает приложение')
    async def finger(k, x=0, y=0): await cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x, 'y': y}]})
    for btn, name in (('#btn-classic', 'Классика'), ('#btn-table', '3D')):
        await f.locator(btn).tap(); check(await ev("!!S && S.world.simple && S.world.constructor === PC.World && !!S.cfg.view3d") == (btn == '#btn-table') and await ev("curScreen === 'game' && S.world.simple"), f'Пинг-понг, {name}: один тап — игра')
        await ev("S.world.phaseT = -60"); k = await ev("S.cfg.view3d ? T3.near() : Render.scale")
        await finger('touchStart', 60, 780); await pg.wait_for_timeout(80); a = await ev("S.world.pads[0].x"); got = []
        for i in range(1, 9): await finger('touchMove', 60 + i * 10, 780 - i * 3); await pg.wait_for_timeout(60); got.append(await ev("S.world.pads[0].x") - a)
        check(a == 180 and all(abs(g - (i + 1) * 10 / k) < 1.5 for i, g in enumerate(got)), f'Пинг-понг, {name}: ракетка повторяет палец', (a, k, got))
        for x in (370, 385, 300): await finger('touchMove', x, 760); await pg.wait_for_timeout(50)
        await finger('touchMove', 300 - 30, 760); await pg.wait_for_timeout(60); e = await ev("360 - S.world.pads[0].w / 2 - S.world.pads[0].x"); check(e > 30 / k, f'Пинг-понг, {name}: от края ракетка отходит сразу', e); await finger('touchEnd')
        box = await ev("(()=>{const r=e=>document.querySelector(e).getBoundingClientRect(),c=r('#cv');return c.left>=0&&c.right<=innerWidth&&c.bottom<=innerHeight&&c.top>=r('#hud').bottom-1})()"); check(box, f'Пинг-понг, {name}: поле не перекрыто')
        await ev("S.world.phaseT = 5"); await ev("window.__bot = setInterval(() => { if (!S || S.ended) return; const b = S.world.balls[0]; if (b && b.held < 0) S.world.setTarget(0, PC.xAt(b, PC.FACE[0]) + 30 * Math.sin(S.playT * 3)); for (let i = 0; i < 20 && S && !S.ended; i++) { if (b && b.held < 0) S.world.setTarget(0, b.vy > 0 ? PC.xAt(b, PC.FACE[0]) + 30 : 180); S.world.step(); handleEvents(S.world.drain()); } }, 16), 0")
        await f.locator('#ov-over.open').wait_for(timeout=60000); await ev("clearInterval(__bot)"); check(await ev("Math.max(...S.world.score.pts)") >= 5, f'Пинг-понг, {name}: партия доигрывается')
        check(await ev("[kuBack(), curScreen, kuBack()].join()") == 'true,menu,false', f'Пинг-понг, {name}: из итога «Назад» — в меню')
    st = json.loads(await pg.evaluate("localStorage.getItem('pong_stats')")); check(st['played'] == 11 and sum(st['aiW'] + st['aiL']) == 6 and sum(st['d3W'] + st['d3L']) == 1 and st['campaign'] == 3 and st['wallBest'] == 44, 'Пинг-понг: статистика дописывается к прежней', st)
    await f.locator('#btn-table').tap(); check(await ev("[kuBack(), paused, kuBack(), curScreen, kuBack()].join()") == 'true,true,true,menu,false', 'Пинг-понг: «Назад» — пауза, меню, выход')
    await f.locator('#btn-more').tap(); await f.locator('#btn-tennis').tap(); check(await vis('#ov-setup') and await ev("[kuBack(), isOpen('ov-more'), kuBack(), topModal() || '-', kuBack()].join()") == 'true,true,true,-,false', 'Пинг-понг: из настройки «Назад» — к списку режимов')
    for q, want in (('tennis', "!!S.cfg.tt"), ('match', "!S.world.simple && S.mode === 'match'"), ('arcade', "S.world.arcade"), ('retro', "S.world.retro"), ('duo', "S.mode === 'duo' && !S.world.simple"), ('wall', "S.mode === 'wall'"), ('targets', "S.mode === 'targets'"), ('endless', "S.mode === 'survival'"), ('campaign', "S.mode === 'campaign'"), ('tour', "S.mode === 'tour'")):
        await f.locator('#btn-more').tap(); await f.locator('#btn-' + q).tap(); go = {'campaign': '#lv-play', 'tour': '#tour-play'}.get(q, '#su-play')
        if q not in ('wall', 'targets', 'endless'): await f.locator(go).tap()
        await pg.wait_for_timeout(120); check(await ev(f"!!S && ({want})"), 'Пинг-понг: «Ещё режимы» → ' + q); await ev('toMenu()')
    await f.locator('#q-vs [data-v=duo]').tap(); check(not await vis('#q-level'), 'Пинг-понг: вдвоём — уровень не нужен')
    for btn in ('#btn-classic', '#btn-table'):
        await f.locator(btn).tap(); await ev("S.world.phaseT = -60"); await pg.wait_for_timeout(100)
        for i in range(5): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove' if i else 'touchStart', 'touchPoints': [{'x': 150 + i * 12, 'y': 760, 'id': 1}, {'x': 250 - i * 12, 'y': 200, 'id': 2}]}); await pg.wait_for_timeout(40)
        p = await ev("S.world.pads.map(p => p.x)"); await finger('touchEnd'); check(p[0] > 210 and p[1] < 150, 'Пинг-понг вдвоём: два пальца ведут две ракетки ' + btn, p); await ev('toMenu()')
    check(not pg.errs, 'Пинг-понг: главные режимы без ошибок', pg.errs); await c.close()


async def pong_desk(b):
    """Компьютер: мышь — ракетка под курсором, клавиши ведут ровно; оба вида, телефон лёжа."""
    c = await context(b, (1280, 800)); pg = await home(c); f = await launch(pg, 'pong'); await pg.locator('#app-splash').wait_for(state='hidden'); ev = f.evaluate
    for btn in ('#btn-classic', '#btn-table'):
        await f.locator(btn).click(); await ev("S.world.phaseT = -60"); await pg.wait_for_timeout(700)
        r = await ev("(()=>{const r=document.getElementById('cv').getBoundingClientRect(),q=frameElement.getBoundingClientRect();return [r.left+q.left,r.top+q.top,r.width,r.height]})()")
        for d in (-90, 0, 70):
            await pg.mouse.move(r[0] + r[2] / 2 + d, r[1] + r[3] / 2 + d); await pg.wait_for_timeout(80)
            e = await ev("S.cfg.view3d ? (S.world.pads[0].x - 180) * T3.near() : (S.world.pads[0].x - 180) * Render.scale"); check(abs(e - d) < 2, 'Пинг-понг: ракетка под курсором ' + btn, (d, e))
        await pg.keyboard.down('KeyA'); await pg.wait_for_timeout(300); await pg.keyboard.up('KeyA'); await pg.wait_for_timeout(200); x = await ev("S.world.pads[0].x"); await pg.wait_for_timeout(100)
        check(x < 170 and await ev("S.world.pads[0].x") == x, 'Пинг-понг: клавиша ведёт, отпустили — стоит ' + btn, x); await pg.keyboard.press('Escape'); check(await ev('paused'), 'Пинг-понг: Esc — пауза'); await ev('toMenu()')
    for size in ((844, 390), (390, 844)):
        await pg.set_viewport_size({'width': size[0], 'height': size[1]})
        for art in ('neon', 'original'):
            await ev(f"KuTheme.setArt('{art}')")
            for vs in ('ai', 'duo'):
                for d3 in ('false', 'true'): await ev(f"settings.vs='{vs}'; startQuick({d3})"); await pg.wait_for_timeout(150); check(await ev("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.height>200})()"), f'Пинг-понг: поле помещается {size} {art} {vs} {d3}')
    check(not pg.errs, 'Пинг-понг: компьютер без ошибок', pg.errs); await c.close()


async def t_pong(b):
    """Главный экран из двух режимов, «Классика» и «3D» пальцем, мышью и клавишами, «Назад»; старые режимы и сохранения."""
    await pong_main(b); await pong_desk(b)
    c = await context(b); pg = await home(c); f = await launch(pg, 'pong'); await pg.locator('#app-splash').wait_for(state='hidden')
    await f.evaluate("settings.aiLevel = 0; startTennis()"); await f.wait_for_function("S && S.cfg.tt && S.world.phase === 'serve'", timeout=9000)
    cdp = await c.new_cdp_session(pg); x, y = 195.0, 640.0
    touch = lambda k: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x, 'y': y}]})
    await touch('touchStart'); best = 0; pts = [0, 0]
    for i in range(420):
        r = await f.evaluate("""(()=>{const W=S.world;if(W.phase==='serve'&&W.server===0)W.requestServe(0);const q=W.forecast(0,1.55),b=document.getElementById('cv').getBoundingClientRect();
          const p=TR.project(Math.max(-.9,Math.min(.9,q.lost?0:q.x)),1.55,.12);return {x:(p.x??p[0])+b.left,y:(p.y??p[1])+b.top+(typeof TOUCH_LIFT==='number'?TOUCH_LIFT:0),phase:W.phase,rally:W.pt?W.pt.rally:0,pts:W.score.pts}})()""")
        x += (r['x'] - x) * .35; y += (min(800, r['y']) - y) * .35; await touch('touchMove'); best = max(best, r['rally']); pts = r['pts']
        if sum(pts) >= 3 and best >= 4: break
        await pg.wait_for_timeout(35)
        if i == 60: await f.evaluate("KuTheme.setArt('neon')")
        if i == 90: await f.evaluate("KuTheme.setArt('original')")
    # соперник может держать мяч сколько угодно: розыгрыш есть — перестаём отбивать, и очко обязано засчитаться
    for i in range(300):
        if sum(pts) >= 1: break
        x += (30 - x) * .35; await touch('touchMove'); await f.evaluate("S.world.phase === 'serve' && S.world.server === 0 && S.world.requestServe(0)"); pts = await f.evaluate('S.world.score.pts'); await pg.wait_for_timeout(50)
    await touch('touchEnd'); check(best >= 4 and sum(pts) >= 1, 'Пинг-понг: пальцем получаются розыгрыши', (best, pts))
    for run in ("startDrill('wall')", "startDrill('targets')", "startVariant('arcade')", "startVariant('retro')", "startMatch()", "startTour(0)", "startDuo()"):
        await f.evaluate(run); await pg.wait_for_timeout(450); check(await f.evaluate("!!S && !S.ended"), 'Пинг-понг: ' + run)
    check(not pg.errs, 'Пинг-понг: без ошибок', pg.errs); await c.close()


async def t_touch(b):
    """Пальцем: свайпы 2048 (со старыми настройками), бросок в Баскетболе, крестовина Pac-Man; карты и фишки касанием."""
    c = await context(b); pg = await home(c); await pg.evaluate("localStorage.setItem('theme2048','neon');localStorage.setItem('bestScore2048','1234')")
    async def play(app):
        if await pg.evaluate('appOpen()'): await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
        f = await launch(pg, app); await pg.locator('#app-splash').wait_for(state='hidden'); await pg.wait_for_timeout(200); return f
    if want('2048'):
        f = await play('2048'); await f.evaluate("startGame(4,'classic')"); await pg.wait_for_timeout(300)
        check(await f.evaluate("document.body.dataset.tiles") == 'classic', '2048: старые настройки — оригинальные плитки'); sums = []
        for d in ((250, 500, 100, 500), (200, 400, 200, 560), (100, 500, 250, 500), (200, 560, 200, 400)): await swipe(pg, *d); await pg.wait_for_timeout(250); sums.append(await f.evaluate("JSON.stringify(G.cells)"))
        check(len(set(sums)) >= 3, '2048: свайпы двигают плитки')
    if want('basketball'):
        f = await play('basketball')
        await f.evaluate("startCampaign(0)"); await f.wait_for_function("state === 'play' && canShoot()"); balls = await f.evaluate("JSON.stringify([G.balls, G.shots, state])")
        await swipe(pg, 200, 420, 110, 540); await pg.wait_for_timeout(400); check(await f.evaluate("!canShoot() || JSON.stringify([G.balls, G.shots, state]) !== %r" % balls), 'Баскетбол: бросок пальцем')
    if want('pacman'):
        f = await play('pacman'); await f.evaluate("startGame('classic')"); await f.wait_for_function("game && game.phase === 'play'", timeout=9000)
        # кнопки теперь ниже, у самого края: пустая невидимая строка сообщений лежит там же, поэтому проверяем показанное сообщение игры
        toast = await f.evaluate("(async()=>{KuArcade.toast('🏆 Новый рекорд!','gold top',1800);await new Promise(r=>setTimeout(r,500));const r=document.querySelector('.ku-toast.show').getBoundingClientRect();return r.height>20&&[...document.querySelectorAll('#pad [data-d]')].every(b=>{const p=b.getBoundingClientRect();return r.bottom<=p.top||r.top>=p.bottom})})()"); check(toast, 'Pac-Man: сообщения не закрывают крестовину')
        await f.locator('[data-d=right]').tap(); await pg.wait_for_timeout(350); a = await f.evaluate("game.pac.x"); await pg.wait_for_timeout(250); check(await f.evaluate("game.pac.x") != a or not await f.evaluate("game.pac.moving"), 'Pac-Man: крестовина ведёт героя')
    if want('memory'):
        f = await play('memory'); await f.evaluate("void launch('classic')"); await f.wait_for_selector('.card[data-i]'); await pg.wait_for_timeout(1800)
        await f.locator('.card[data-i="0"]').tap(); await pg.wait_for_timeout(500); check(await f.locator('.card[data-i="0"]').evaluate("e => e.classList.contains('open')"), 'Найди пару: карта открывается')
    if want('fifteen'):
        f = await play('fifteen'); await f.evaluate("startGame(4,'num')"); await pg.wait_for_timeout(900); was = await f.evaluate("JSON.stringify([...G.cells])"); box = await f.evaluate("(()=>{const e=[...G.cells].indexOf(0),n=4,r=e/n|0,c=e%n,j=c?e-1:e+1;return j})()")
        await f.evaluate("window.__v = G.cells[%d]" % box); tile = await f.evaluate("(()=>{const e=[...document.querySelectorAll('#board *')].find(e=>e.textContent.trim()===String(window.__v)&&e.offsetWidth>30);const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
        await pg.touchscreen.tap(*tile); await pg.wait_for_timeout(350); now = await f.evaluate("JSON.stringify([...G.cells])"); check(now != was, 'Пятнашки: касание двигает фишку'); was = now
        for art in ('neon', 'original'): await f.evaluate(f"KuTheme.setArt('{art}')"); await pg.wait_for_timeout(200)
        check(await f.evaluate("JSON.stringify([...G.cells])") == was, 'Пятнашки: смена графики не трогает партию')
    check(not pg.errs, 'Касания: без ошибок', pg.errs); await c.close()


def make_xlsx(sheets):
    """Маленькая книга .xlsx: {лист: [строки]} — числа и текст, как их отдаёт Google Таблица."""
    import io, zipfile
    from xml.sax.saxutils import escape
    cell = lambda v: '<c/>' if v is None else f'<c><v>{v}</v></c>' if isinstance(v, (int, float)) else f'<c t="inlineStr"><is><t>{escape(v)}</t></is></c>'
    out = io.BytesIO(); rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'; main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('xl/workbook.xml', f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>' + ''.join(f'<sheet name="{escape(n)}" sheetId="{i}" r:id="r{i}"/>' for i, n in enumerate(sheets, 1)) + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="r{i}" Type="{rel}/worksheet" Target="worksheets/sheet{i}.xml"/>' for i, _ in enumerate(sheets, 1)) + '</Relationships>')
        for i, rows in enumerate(sheets.values(), 1):
            z.writestr(f'xl/worksheets/sheet{i}.xml', f'<worksheet xmlns="{main}"><sheetData>' + ''.join('<row>' + ''.join(cell(v) for v in r) + '</row>' for r in rows) + '</sheetData></worksheet>')
    return out.getvalue()


def finance_file():
    """Выдуманная таблица «Мой учёт» со всеми листами."""
    book = {
        'Кошельки': [['ID', 'Кошелёк', 'Активный', 'По умолчании'], ['w1', 'Карта', 'true', 'true'], ['w2', 'Наличные', 'true', 'false']],
        'Виды расходов': [['ID', 'Виды расходов', 'Is Active'], ['k1', 'Питание', 'true']],
        'Расходы': [['ID', 'Расход', 'Вид расхода', 'Is Active'], ['i1', 'Обеды', 'k1', 'true']],
        'Статьи': [['ID', 'Статья', 'Вид операции', 'Is Active'], ['s1', 'Зарплата', 'Выплата', 'true']],
        'ТРАНЗАКЦИИ РАСХОДОВ': [['ID', 'Отметка Времени', 'Кошелёк', 'Дата', 'Вид расхода', 'Расход', 'Сумма', 'Примечание'],
                               ['e1', None, 'w1', 46001, 'k1', 'i1', 250.5, 'обед'], ['e2', None, 'w2', '11.12.2025', 'k1', 'i1', 100, None], ['e3', None, 'w1', None, 'k1', 'i1', None, 'без суммы']],
        'ДОХОДЫ': [['ID', 'Отметка Времени', 'Месяц начисления', 'Дата', 'Контр.Агент', 'Вид операции', 'Статья', 'Сумма', 'Кошелёк'], ['d1', None, None, 46000, None, 'Выплата', 's1', 5000, 'w1']],
        'Переводы': [['ID', 'Дата', 'Отметка Времени', 'Сумма', 'Кошелёк с', 'Кошелёк на', 'Примечание'], ['m1', 46001, None, 500, 'w1', 'w2', None]],
        'Категории Продуктов': [['ID', 'Категория продукта'], [1, 'Овощи'], [2, 'Молочное']], 'Продукты': [['ID', 'Категория продукта', 'Продукт'], [1, 1, 'Морковь'], [2, 2, 'Кефир']],
        'Закупки': [['ID', 'Дата Запроса', 'Дата Факт', 'Категория продукта', 'Продукт', 'Кол-во Запрос', 'Кол-во Факт', 'Цена Запрос', 'Цена Факт', 'Сумма Запрос', 'Сумма Факт', 'Примечание', 'Статус'],
                    ['b1', 46001, 46002, 1, 1, 3, 2, 40, 45, 120, 90, None, '2.Выполнен'], ['b2', 46001, None, 2, 2, 1.5, None, 60, None, 90, 0, None, '1.Открыт']],
        'Машины': [['ID', 'Название', 'Дата покупки', 'Активность'], ['c1', 'Тестовая', 45000, 'true']], 'Пробег': [['ID', 'Дата', 'Пробег', 'Машина'], [1, 46000, 99700, 'c1']],
        'События по пробегу': [['UID', 'Дата и время', 'Напомнить за', 'Пробег', 'Описание', 'Примечание', 'Машина'], ['v1', 46000.5, 500, 100000, 'Замена масла', None, 'c1']],
        'Просмотры Резюме': [['Дата записи', 'Время (клиент)', 'Страна', 'Город', 'IP-адрес', 'Источник (Ref)'], ['2026-01-02 10:00:00', 0.5, 'Страна', 'Город', '192.0.2.1', 'https://example.com/a'], ['2026-01-02 10:00:00', 0.5, 'Страна', 'Город', '192.0.2.1', 'https://example.com/a']],
        'Касса': [['Дата', 'Кошелёк', 'СНН', 'Выплата', 'Расход', 'Перевод с', 'Перевод на', 'СНК'], [46002, 'w1', 0, 5000, 250.5, 500, 0, 4249.5], [46002, 'w2', 0, 0, 100, 0, 500, 400]],
    }
    return {'name': 'uchet.xlsx', 'mimeType': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'buffer': make_xlsx(book)}


async def t_finance(b):
    """«Мой учёт»: перенос таблицы, сверка остатков, повтор без дублей, новая запись, чужой аккаунт не видит записей."""
    file = finance_file()
    c = await context(b); pg = await home(c); await register(pg, 'Хозяин'); f = await launch(pg, 'finance')
    async def load():
        async with pg.expect_file_chooser() as fc: await f.evaluate("Acts.pickFile()")
        await (await fc.value).set_files(file); await f.locator('button:visible', has_text='Перенести').last.wait_for()
    await load(); check('Остатки сошлись' in await f.evaluate('document.body.innerText'), 'Учёт: остатки сошлись с «Кассой»')
    await f.locator('button:visible', has_text='Перенести').last.click(); await f.wait_for_function('Store.data.tx.length === 4')
    bal = await f.evaluate("[...FinCore.balances(Store.data).values()]"); check(sorted(bal) == [40000, 424950], 'Учёт: перенос из .xlsx, остатки', bal)
    r = await f.evaluate("(async()=>{const p=FinImport.plan(await FinXlsx.readBook([{name:'a.xlsx',buf:new Uint8Array(%s).buffer}]),Store.data,'merge');return [p.added,p.dup]})()" % list(file['buffer']))
    check(r == [0, 4], 'Учёт: повторный перенос без дублей', r)
    got = await f.evaluate("(D=>[D.ref.prods.length,D.ref.pcats.length,D.buys.map(FinCore.buySum),D.auto.cars[0].buy,D.auto.log.length,D.auto.ev.length,D.views.rows.length])(Store.data)")
    check(got == [2, 2, [9000, 9000], '2023-03-15', 1, 1, 2], 'Учёт: закупки, продукты, авто и просмотры перенесены', got)
    await f.evaluate("go('home')"); check('Замена масла' in await f.locator('main').inner_text(), 'Учёт: напоминание по пробегу на Обзоре')
    await f.evaluate("go('buys')"); await f.locator('[data-act=buyDone]').click(); await f.wait_for_function("Store.data.buys.every(x=>x.s==='d')"); await f.locator('#toast button').click()
    check(await f.evaluate("Store.data.buys.filter(x=>x.s==='o').length") == 1, 'Учёт: «Куплено» одним касанием и отмена')
    await f.evaluate("Acts.addBuy()"); await f.locator('#b-p').click(); await f.locator('.opt', has_text='Морковь').click(); await f.locator('#b-q').fill('2,5'); await f.locator('#b-a').fill('30'); await f.locator('#b-ok').click()
    check(await f.evaluate("Store.data.buys.some(x=>x.q===2.5&&x.a===3000&&x.p==='1')"), 'Учёт: новая закупка')
    await f.evaluate("go('auto')"); await f.locator('#fab').click(); await f.locator('[role=menuitem]', has_text='Напоминание').click(); await f.locator('#e-n').fill('Тормоза'); await f.locator('#e-km').fill('120000'); await f.locator('#e-ok2').click(); check(await f.evaluate("Store.data.auto.ev.length") == 2, 'Учёт: новое напоминание')
    await f.evaluate("go('views')"); await f.locator('[data-act=openView]').first.click(); check('192.0.2.1' in await f.locator('.sheet').inner_text(), 'Учёт: карточка просмотра'); await f.locator('.sheet header button').click()
    same = await f.evaluate("(()=>{const a=JSON.stringify(Store.data);Store.load();return a===JSON.stringify(Store.data)})()"); check(same, 'Учёт: записано и прочитано без потерь')
    await f.evaluate("openEntry()"); await pg.wait_for_timeout(300);
    check(await f.locator('[role=dialog]:visible, dialog[open]').count() > 0, 'Учёт: окно новой записи')
    await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300); await pg.evaluate('Saves.sync()')
    keys = await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('finance_')).sort()")
    me = await pg.evaluate('KuCloud.user.playerId'); n = int(sql(f"select count(*) from player_saves where player_id='{me}' and key like 'finance%' and value is not null")[0])
    check(n == len(keys) and n > 1, 'Учёт: записи в облаке хозяина', (n, keys))
    await pg.evaluate('KuCloud.logout()'); await pg.wait_for_function('!KuCloud.user'); await register(pg, 'Гость дома')
    other = await pg.evaluate('KuCloud.user.playerId')
    check(sql(f"select count(*) from player_saves where player_id='{other}' and key like '%finance%'") == ['0'], 'Учёт: чужие записи не ушли в облако другого игрока')
    check(await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('finance_')).length") == 0, 'Учёт: другой игрок не видит записей')
    await pg.evaluate("KuCloud.logout()"); await pg.wait_for_function('!KuCloud.user'); await login(pg, 'player%d' % (users - 1)); await pg.evaluate('Saves.sync()')
    back = await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('finance_')).sort()"); check(back == keys, 'Учёт: хозяин вернулся — записи на месте', back)
    check(await pg.locator('dialog[open]').count() == 0, 'Учёт: возвращение без лишних вопросов')
    await pg.evaluate("ask = async () => true; clearGames()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('finance_')).length") == len(keys), 'Учёт: «Удалить сохранения игр» не трогает записи')
    check(not pg.errs, 'Учёт: без ошибок', pg.errs); await c.close()


SIZES4 = [s for s in SCREENS.values() if os.environ.get('SCREEN') in (None, str(s[0]))]


async def finance_load(pg, f):
    async with pg.expect_file_chooser() as fc: await f.evaluate("Acts.pickFile()")
    await (await fc.value).set_files(finance_file()); await f.locator('#imp-ok', has_text='Перенести').click(); await f.wait_for_function('Store.data.tx.length === 4')
    await f.evaluate("$('toast').className = ''")


async def finui_tables(pg, f, tag):
    """Компьютер: таблица вместо карточек — строка добавления, правка в ячейке, сортировка, отбор, отмена, много записей."""
    await finui_tree(pg, f, tag); await f.evaluate("Grid.keep('ops', { g_all: [] }); Grid.reset('ops'); Ops.f = { type: '', q: '' }")                  # дальше — таблица без групп
    k = pg.keyboard; ev = f.evaluate; tx = lambda: ev('Store.data.tx.length'); cell = lambda i, c: f.locator(f'.grid tbody tr[data-i="{i}"] td').nth(c); col = lambda c: ev("c => [...document.querySelectorAll('.grid tbody tr[data-i]')].map(r => r.children[c].textContent)", c)
    await ev("go('ops')"); n = await tx(); heads = await ev("[...document.querySelectorAll('.grid th .g-sort span')].map(e => e.textContent)")
    check(heads == ['Дата', 'Тип', 'Статья', 'Вид расхода', 'Кошелёк', 'Куда', 'Контрагент', 'За месяц', 'Примечание', 'Сумма'], tag + ': операции таблицей со всеми столбцами', heads)
    # добавить строку с клавиатуры: статья подставляет вид, «сегодня» и кошелёк уже стоят
    await k.press('Insert'); await k.type('обе'); await k.press('Tab')
    for _ in range(9):
        if await ev("document.activeElement.getAttribute('aria-label')") == 'Сумма': break
        await k.press('Tab')
    await k.type('120+30,5'); await k.press('Enter'); await f.wait_for_function(f'Store.data.tx.length === {n + 1}')
    r = await ev("(x => [x.t, x.a, nameOf('items', x.i), nameOf('kinds', x.k), walletName(x.w), x.d === FinCore.today()])(Store.data.tx.at(-1))"); check(r == ['e', 15050, 'Обеды', 'Питание', 'Карта', True], tag + ': строка добавлена с клавиатуры', r)
    check(await ev("document.activeElement.getAttribute('aria-label')") == 'Статья', tag + ': курсор уже в следующей новой строке'); await k.press('Escape'); await k.press('Control+z'); check(await tx() == n, tag + ': Ctrl+Z убирает добавленное')
    # правка в ячейке: Enter пишет, Esc — нет; ошибка не записывается
    old = await ev("Store.data.tx.at(-1).a"); await cell(0, 9).dblclick(); await k.press('Control+a'); await k.type('77,7'); await k.press('Enter'); check(await ev("Store.data.tx.at(-1).a") == 7770, tag + ': сумма изменена прямо в ячейке')
    await cell(0, 8).dblclick(); await k.type('лишнее'); await k.press('Escape'); await cell(0, 9).dblclick(); await k.press('Control+a'); await k.type('сто'); await k.press('Enter'); await k.press('Escape')
    check(await ev("Store.data.tx.at(-1).a === 7770 && !Store.data.tx.some(x => x.n.includes('лишнее'))"), tag + ': Esc и ошибка ничего не меняют'); await k.press('Control+z'); check(await ev("Store.data.tx.at(-1).a") == old, tag + ': правка отменяется')
    # сортировка, отбор, поиск
    num = lambda l: [abs(float(s.replace('\u00a0', '').replace('\u202f', '').replace(' ', '').replace('−', '-').replace('+', '').replace(',', '.'))) for s in l]
    await f.locator('.g-sort[data-k=a]').click(); a = num(await col(9)); await f.locator('.g-sort[data-k=a]').click(); z = num(await col(9)); check(a == sorted(a, reverse=True) and z == sorted(a) and await f.locator('th[aria-sort=ascending]').count() == 1, tag + ': сортировка по сумме в обе стороны', (a, z)); await f.locator('.g-sort[data-k=a]').click()
    await f.locator('.g-fil[data-k=t]').click(); await f.locator('.g-pop .check', has_text='Перевод').click(); await k.press('Escape'); r = [await col(1), await f.locator('.g-chips .chip').count(), await ev('sheets.length')]; check(r == [['Перевод'], 1, 0], tag + ': отбор по столбцу', r); await f.locator('.g-chips .chip').click(); check(len(await col(1)) == n, tag + ': отбор снят')
    # удалить с отменой, повторить
    await f.locator('.grid tbody tr[data-i="1"] [data-g=del]').click(); m = await tx(); await f.locator('#toast button').click(); check([m, await tx()] == [n - 1, n], tag + ': строка удалена и возвращена'); await f.locator('.grid tbody tr[data-i="0"] [data-g=copy]').click(); await k.press('Control+Enter'); await f.wait_for_function(f'Store.data.tx.length === {n + 1}'); await k.press('Escape'); await k.press('Control+z'); check(await tx() == n, tag + ': строка повторена и убрана')
    await finui_menu(pg, f, tag, n)
    # остальные списки: закупка с фактом, лимит, пробег, новый кошелёк
    await ev("Buys.tab = 'o'; go('buys')"); await f.locator('[data-act=buyDone]').click(); await f.locator('#toast button').click(); await ev("Buys.tab = 'a'; go('buys')"); r = await ev("[...document.querySelectorAll('.grid th small')].map(e => e.textContent)"); check(r.count('план') == 4 and r.count('факт') == 4 and await ev("Store.data.buys.filter(x => x.s === 'o').length") == 1, tag + ': закупки — план и факт рядом', r)
    await ev("go('list', 'kinds')"); await f.locator('[data-grid=ref-kinds] tbody tr td').nth(1).dblclick(); await k.type('9000'); await k.press('Enter'); check(await ev("Store.data.ref.kinds[0].b") == 900000 and await f.locator('.grid').count() == 2, tag + ': лимит записан в ячейке, виды и статьи рядом'); await k.press('Control+z')
    await ev("go('list', 'wallets')"); await f.locator('#fab').click(); await k.type('Копилка'); await k.press('Control+Enter'); check(await ev("Store.data.ref.wallets.at(-1).n") == 'Копилка', tag + ': новый кошелёк строкой'); await k.press('Escape'); await k.press('Control+z')
    await ev("go('auto')"); await f.locator('#fab').click(); await f.locator('[role=menuitem]', has_text='Пробег').click(); await k.type('99900'); await k.press('Control+Enter'); r = await ev("[Store.data.auto.log.at(-1).km, document.querySelector('[data-grid=log] tbody tr[data-i] td:nth-child(4)').textContent]"); check(r == [99900, '200'], tag + ': пробег строкой, «Пройдено» посчитано', r); await k.press('Escape'); await k.press('Control+z')
    # много записей: в странице только видимые строки, на обычных мониторах ничего не вылезает
    await ev("Store.change(S => { for (let i = 0; i < 6000; i++) S.tx.push({ id: 'T' + i, t: 'e', d: '2025-06-15', a: 100 + i, w: S.ref.wallets[0].id, w2: '', k: S.ref.kinds[0].id, i: S.ref.items[0].id, p: '', n: 'проверка', m: '' }); })")
    for vw, vh in ((1366, 768), (1920, 1080), (1280, 800)):
        await pg.set_viewport_size({'width': vw, 'height': vh}); await pg.wait_for_timeout(400)
        await ev("go('reports')"); await ev("document.querySelector('#bd-wide:not([hidden])')?.textContent.includes('Расширить') && Board.act({ a: 'wide' })")
        bad = await ev("""(() => { const out = []; for (const [p, a] of [['home'], ['ops'], ['buys'], ['auto'], ['views'], ['data'], ['reports'], ...['wallets', 'kinds', 'srcs', 'parties', 'pcats'].map(l => ['list', l]), ...Object.keys(REPORTS).map(r => ['reports', r])]) { go(p, a); for (const x of $('main').getAnimations()) x.finish();
          const over = [...document.querySelectorAll('main *, nav *, #float *')].filter(e => e.offsetParent && !e.closest('.slide, .g-scroll, .cross, .tabs, svg, .sr')).filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); });
          const side = [...document.querySelectorAll('.g-scroll')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.closest('.grid').dataset.grid), m = $('main').getBoundingClientRect(), last = $('main').firstElementChild.getBoundingClientRect();
          if (over.length || document.documentElement.scrollWidth > innerWidth || innerWidth > 1300 && side.length || m.right - last.right > 40) out.push([p, a, over.length, side]); } return out; })()"""); check(not bad, f'{tag}: на {vw}×{vh} всё во всю ширину и помещается', bad)
    await ev("go('ops')"); await pg.wait_for_timeout(200); r = await ev("[document.querySelectorAll('.g-pages span').length, document.querySelector('.g-pages span').textContent.replace(/\\s/g, ''), document.querySelector('.g-sums').textContent.replace(/\\s/g, '').startsWith('600')]"); check(r[0] == 1 and r[1].startswith('1–100из600') and r[2], tag + ': страницы по 100, итог — по всем', r)
    await f.locator('[data-pg="1"]').click(); await f.locator('[data-pg="1"]').click(); a = await f.locator('.g-pages span').inner_text(); await f.locator('.g-scroll').focus(); await k.press('Alt+PageUp'); r = [a.replace('\xa0', ''), (await f.locator('.g-pages span').inner_text()).replace('\xa0', '')]; check(r[0].startswith('201–300') and r[1].startswith('101–200'), tag + ': листаются кнопкой и клавишами', r)
    for v, m in (('25', 25), ('500', 500), ('0', 6000)):
        await f.locator('.g-pages select').select_option(v); r = await ev("[+document.querySelector('.g-scroll').getAttribute('aria-rowcount') - 2, JSON.parse(localStorage.getItem('kuapp_device_tables')).ops.n, Store.keys?.().includes?.('kuapp_device_tables') || false]"); check((r[0] == m if v != '0' else r[0] >= 6000) and r[1] == int(v) and not r[2], tag + f': по {v} на странице, выбор запомнен', r)
    r = await ev("(async () => { const sc = document.querySelector('.g-scroll'); let max = 0; for (let i = 0; i < 20; i++) { sc.scrollTop = i * 11000; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); max = Math.max(max, sc.querySelectorAll('tbody tr').length); } return [max, sc.querySelectorAll('tbody tr[data-i]').length > 10, document.querySelector('.g-foot').textContent.includes('6')]; })()"); check(r[0] < 90 and r[1], tag + ': 6000 операций — рисуются только видимые строки', r)


async def finui_tree(pg, f, tag):
    """Компьютер: дерево слева с суммами, список по дням, доходы — по месяцам начисления."""
    ev = f.evaluate; k = pg.keyboard; names = lambda: ev("[...document.querySelectorAll('#ops-tree .t-name')].map(e => e.innerText.replace(/\\s+/g, ' ').trim())"); sub = lambda: ev("[...document.querySelectorAll('.g-band td > div')].map(e => e.innerText.replace(/\\s+/g, ' ').trim())"); rows = lambda: ev("document.querySelectorAll('.grid tbody tr[data-i]:not(.g-band)').length")
    await ev("""(() => { window.keepRaw = JSON.stringify(Store.data); Store.change(S => { const w = S.ref.wallets[0].id, x = (id, t, d, a, o = {}) => ({ id, t, d, a, w: 'ah'.includes(t) ? '' : w, w2: '', k: '', i: '', p: '', n: '', m: '', ...o }), P = p => ({ p, m: '2024-03' });
      S.ref.parties.push({ id: 'tp1', n: 'ОсОО Пример' }, { id: 'tp2', n: 'ИП Прошлый', off: 1 }); S.tx = [x('q1', 'e', '2023-12-30', 10000), x('q2', 'e', '2024-03-05', 20000), x('q3', 'e', '2024-03-05', 30000), x('q4', 'e', '2024-04-01', 40000),
        x('q5', 'a', '2024-03-31', 100000, P('tp1')), x('q6', 'h', '2024-03-31', 10000, P('tp1')), x('q7', 'i', '2024-04-10', 60000, P('tp1')), x('q8', 'a', '2024-02-28', 50000, { p: 'tp2', m: '2024-02' })]; }); Ops.f = { type: 'exp', q: '' }; go('ops'); })()""")
    r = [await names(), await sub(), await rows()]; check(r[0] == ['Все 1 000', '2024 900', 'Апрель 400', 'Март 500', '2023 100'] and [b.split(',')[0] for b in r[1]] == ['1 апреля 2024', '5 марта 2024', '30 декабря 2023'] and ' 500 2 операции' in r[1][1] and r[2] == 4, tag + ': расходы — годы и месяцы слева, список по дням с суммами', r)
    await f.locator('#ops-tree .t-name', has_text='Март').click(); r = [await rows(), await ev("[Ops.f.from, Ops.f.to, document.activeElement.id, document.querySelector('#ops-tree .t-row.on').innerText.includes('Март')]")]; check(r == [2, ['2024-03-01', '2024-03-31', 'tree-2024-03', True]], tag + ': щелчок по месяцу отбирает', r)
    await f.locator('.t-arr[aria-label*="2023"]').click(); a = len(await names()); await f.locator('.t-arr[aria-label*="2023"]').click(); r = [a, len(await names()), await rows()]; check(r == [6, 5, 2], tag + ': стрелка раскрывает год, не меняя отбор', r)
    # сортировка по сумме убирает дни, снова по дате — возвращает
    await f.locator('#tree-all').click(); await f.locator('.g-sort[data-k=a]').click(); r = [await sub(), await rows()]; await f.locator('.g-sort[data-k=a]').click(); await f.locator('.g-sort[data-k=a]').click(); check(r == [[], 4] and len(await sub()) == 3, tag + ': при сортировке по сумме список сплошной', r)
    # доходы: контрагенты с остатком, внутри виды; список по месяцу начисления
    await f.locator('[data-act=opsType][data-v=inc]').click(); r = [await names(), await sub()]; check(r[0] == ['Все 800', 'Актуальные 300', 'ОсОО Пример 300', 'Неактуальные 500'] and [b.split(' операц')[0] for b in r[1]] == ['Март 2024 300 3', 'Февраль 2024 500 1'], tag + ': доходы — остаток по контрагентам и по месяцам начисления', r)
    await f.locator('.t-arr[aria-label*="ОсОО"]').click(); r = await names(); check(r[3:6] == ['Выплата −600', 'Начисление 1 000', 'Удержание −100'], tag + ': внутри контрагента — выплата, начисление, удержание', r)
    await f.locator('#ops-tree .t-name', has_text='Удержание').click(); r = [await rows(), await ev("[Ops.f.type, Ops.f.p, Grid.state('ops').draft.t, Grid.state('ops').draft.p]")]; check(r == [1, ['hold', 'tp1', 'h', 'tp1']], tag + ': вид внутри контрагента отбирает его записи', r)
    await f.locator('#ops-tree .t-name', has_text='Неактуальные').click(); r = [await rows(), await f.locator('.g-chips .chip').all_inner_texts()]; check(r[0] == 1 and r[1] == ['Неактуальные контрагенты'], tag + ': отбор по неактуальным', r)
    await f.locator('[data-act=opsType][data-v=exp]').click(); r = await rows(); check(r == 4, tag + ': на другой вкладке отбор по контрагентам снят', r)
    # правка внутри группы, свои группы помнятся по вкладкам, дерево прячется
    await f.locator('.grid tbody tr[data-i]:not(.g-band)', has_text='400').first.locator('td').last.locator('xpath=preceding-sibling::td[1]').dblclick(); await k.press('Control+a'); await k.type('450'); await k.press('Enter'); r = await names(); check(r[0] == 'Все 1 050' and r[2] == 'Апрель 450', tag + ': правка сразу меняет суммы в дереве', r)
    await f.locator('.g-tools [data-g=groups]').click(); await f.locator('.g-menu button', has_text='Без групп').click(); await f.locator('[data-act=opsType][data-v=inc]').click(); a = len(await sub()); await f.locator('[data-act=opsType][data-v=exp]').click(); r = [a, len(await sub()), await rows()]; check(r == [2, 0, 4], tag + ': свои группы помнятся для вкладки', r)
    await f.locator('#ops-side').click(); a = await f.locator('#ops-tree').count(); await f.locator('#ops-side').click(); check([a, await f.locator('#ops-tree').count()] == [0, 1], tag + ': список слева прячется и возвращается')
    # страница считается по операциям, а не по заголовкам дней
    r = await ev("""(async () => { Grid.keep('ops', { g_exp: undefined, tree: undefined }); Grid.reset('ops'); Store.change(S => { for (let i = 0; i < 260; i++) S.tx.push({ id: 'z' + i, t: 'e', d: FinCore.addDays('2022-01-01', i), a: 100, w: S.ref.wallets[0].id, w2: '', k: '', i: '', p: '', n: '', m: '' }); }); go('ops'); const seen = [], n = () => document.querySelector('.g-pages span').textContent.replace(/\\s/g, '');
      const l = [n()]; document.querySelector('[data-pg="1"]').click(); l.push(n()); document.querySelector('[data-pg="1"]').click(); l.push(n(), document.querySelector('[data-pg="1"]').disabled, document.querySelector('.g-band') !== null); return l; })()"""); check(r == ['1–100из264', '101–200из264', '201–264из264', True, True], tag + ': страницы считают операции, а не заголовки', r)
    await ev("(() => { const was = JSON.parse(keepRaw); Store.change(S => { S.tx = was.tx; S.ref = was.ref; }); Grid.reset('ops'); Ops.f = { type: '', q: '' }; })()")


async def finui_menu(pg, f, tag, n):
    """Компьютер: меню ячейки, отбор «только» и «кроме», группы, порядок столбцов."""
    k = pg.keyboard; ev = f.evaluate; rows = lambda: ev("[...document.querySelectorAll('.grid tbody tr[data-i]:not(.g-band)')].length"); bands = lambda: ev("[...document.querySelectorAll('.g-band')].map(r => r.querySelector('b').textContent)"); pick = lambda t: f.locator('.g-menu button', has_text=t).first.click(); heads = lambda: ev("[...document.querySelectorAll('.grid th .g-sort')].map(e => e.dataset.k).join()")
    cell = lambda t, c: f.locator('.grid tbody tr[data-i]:not(.g-band)', has_text=t).first.locator(f'td[data-c="{c}"]'); kinds = await ev("new Set(Store.data.tx.map(x => nameOf('kinds', x.k))).size")
    await cell('Питание', 3).click(button='right'); t = await f.locator('.g-menu').inner_text(); check('Только «Питание»' in t and 'Кроме «Питание»' in t and 'Сгруппировать' in t and 'Сортировать' in t, tag + ': правая кнопка — меню ячейки', t)
    await pick('Только «Питание»'); r = [await rows(), await ev("[...document.querySelectorAll('.grid tbody td[data-c=\"3\"]')].every(e => e.textContent === 'Питание')")]; check(0 < r[0] < n and r[1], tag + ': «Только» отбирает по значению', r); got = r[0]
    await f.locator('.g-chips .chip').click(); await cell('Питание', 3).click(button='right'); await pick('Кроме'); r = await rows(); check(r == n - got and 'кроме Питание' in await f.locator('.g-chips').inner_text(), tag + ': «Кроме» прячет значение', r); await f.locator('.g-chips .chip').click()
    # группы: свёрнуты, с итогами; раскрываются мышью и клавишами; второй уровень; сортировка групп по сумме
    await cell('Питание', 3).click(button='right'); await pick('Сгруппировать'); b = await bands(); r = [await rows(), len(b), 'Питание' in b, await f.locator('.g-band', has_text='Питание').inner_text()]; check(r[0] == 0 and r[1] == kinds and r[2] and 'Расходы' in r[3], tag + ': группы по виду с итогами', (r, kinds))
    await f.locator('.g-band', has_text='Питание').click(); check(await rows() == got, tag + ': группа раскрылась', await rows()); await k.press('ArrowLeft'); a = await rows(); await k.press('ArrowRight'); check([a, await rows()] == [0, got], tag + ': стрелки сворачивают и раскрывают')
    await k.press('ArrowDown'); await k.press('ArrowDown'); await k.press('ArrowUp'); check(await ev("document.querySelector('.grid td.at') !== null"), tag + ': стрелки ходят и по строкам группы')
    await f.locator('.g-tools [data-g=groups]').click(); await pick('Дата по месяцам'); await f.locator('[data-g=wide]').click(); r = [await rows(), await f.locator('.g-chips .chip').count(), await ev("[...document.querySelectorAll('.g-band td > div')].some(e => e.style.paddingLeft === '30px')")]; check(r == [n, 2, True], tag + ': два уровня, развернуть всё', r)
    fit = await ev("(() => { const s = document.querySelector('.g-scroll').getBoundingClientRect(); return [...document.querySelectorAll('.g-band td > div')].every(e => { const r = e.getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1; }); })()"); check(fit, tag + ': строка группы не шире таблицы')
    await f.locator('.grid tbody tr[data-i]:not(.g-band) td[data-c="9"]').first.dblclick(); await k.press('Control+a'); await k.type('55,5'); await k.press('Enter'); r = await ev("Store.data.tx.filter(x => x.a === 5550).length"); await k.press('Control+z'); check(r == 1 and await ev("Store.data.tx.filter(x => x.a === 5550).length") == 0, tag + ': правка внутри группы записывается', r)
    await f.locator('.g-chips .chip').nth(1).click(); await f.locator('.g-sort[data-k=a]').click(); r = await ev("(() => { const m = new Map(); for (const x of Store.data.tx) m.set(nameOf('kinds', x.k) || 'Без вида', (m.get(nameOf('kinds', x.k) || 'Без вида') || 0) + x.a); return [...m].sort((a, b) => b[1] - a[1]).map(e => e[0]); })()"); check(await bands() == r, tag + ': группы встают по сумме', (await bands(), r)); await f.locator('.g-sort[data-k=a]').click(); await f.locator('.g-sort[data-k=a]').click()
    await f.locator('.g-chips .chip').first.click(); check(await rows() == n and not await bands(), tag + ': группы убраны')
    # порядок столбцов: перетащить, вернуть; клавиатура: Shift+F10
    was = await heads(); a = await f.locator('th[data-ci="9"] .g-sort').bounding_box(); z = await f.locator('th[data-ci="1"] .g-sort').bounding_box(); await pg.mouse.move(a['x'] + 20, a['y'] + 15); await pg.mouse.down(); await pg.mouse.move(z['x'] + 60, z['y'] + 15, steps=6); await pg.mouse.move(z['x'] + 4, z['y'] + 15); await pg.mouse.up(); await pg.wait_for_timeout(100)
    r = await heads(); check(r.startswith('d,a,t,i') and await f.locator('th[aria-sort=ascending], th[aria-sort=descending]').count() == 0, tag + ': столбец перетащен, сортировка не сработала', r); await ev("go('home'); go('ops')"); check(await heads() == r, tag + ': порядок запомнен')
    await f.locator('th[data-ci="1"] .g-sort').click(button='right'); await pick('Сдвинуть вправо'); r = await heads(); check(r.startswith('d,t,a,i'), tag + ': столбец сдвинут из меню', r); await f.locator('th[data-ci="1"] .g-sort').click(button='right'); await pick('Вернуть порядок'); check(await heads() == was, tag + ': прежний порядок возвращён')
    await f.locator('.grid tbody tr[data-i="2"] td[data-c="2"]').click(); await k.press('Shift+F10'); a = await f.locator('.g-menu').count(); await k.press('Escape'); check([a, await f.locator('.g-menu').count(), await ev("document.activeElement.className"), await ev('sheets.length')] == [1, 0, 'g-scroll', 0], tag + ': меню с клавиатуры, Esc закрывает')


async def finui_fuel(pg, f, tag, w):
    """Литры в записи и в отчёте; доходы — выплаты, начисления, удержания."""
    ev = f.evaluate
    await ev("""Store.change(D => { D.ref.kinds.push({ id: 'kf', n: 'Машина' }); D.ref.items.push({ id: 'if', n: 'Топливо', k: 'kf' }); D.ref.cars; D.auto.cars.push({ id: 'cf', n: 'Проверка' });
      for (const [i, d, km] of [[1, '2024-03-01', 1000], [2, '2024-03-31', 2000]]) D.auto.log.push({ id: 'OF' + i, d, c: 'cf', km, n: '' });
      const w = D.ref.wallets[0].id, t = (id, d, a, n) => D.tx.push({ id, t: 'e', d, a, w, w2: '', k: 'kf', i: 'if', p: '', n, m: '' }); t('F1', '2024-03-10', 400000, 'Бензин-50'); t('F2', '2024-03-20', 176000, 'Бензин-22, мойка'); t('F3', '2024-04-02', 100000, 'Газ-25'); t('F4', '2024-04-05', 90000, ''); D.tx.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); })""")
    await ev("openEntry(null, 'e', { i: 'if', k: 'kf' }); $('en-sum').value = '4000'; $('en-sum').oninput()"); check(await f.locator('#en-l').is_visible(), tag + ': у топлива есть поле «Литры»')
    await f.locator('#en-l').fill('45,5'); r = await ev("[En.n, $('en-n').value, $('en-price').textContent]"); check(r[0] == r[1] == 'Газ-45,5' and '87,91' in r[2], tag + ': литры пишутся в примечание, видна цена литра', r)
    await f.locator('#en-n').fill('Бензин-40'); check(await f.locator('#en-l').input_value() == '40', tag + ': из примечания литры видны в поле'); await f.locator('#en-l').fill('41'); check(await ev('En.n') == 'Бензин-41', tag + ': число меняется на месте')
    fit = await ev("(() => { const b = document.querySelector('.en-fields'); return b.scrollWidth <= b.clientWidth + 1; })()"); check(fit, tag + ': поле литров помещается')
    await f.locator('#en-kinds .chip', has_text='Недавние').click(); await f.locator('#en-items .chip[aria-pressed=false]:not(.more)').first.click(); r = await ev("[En.n, !!$('en-l')]"); check(r == ['', False], tag + ': другая статья — литры убраны', r); await ev("while (sheets.length) sheets.at(-1).close()")
    await ev("Acts.repFuel({ p: '2024' })"); t = (await f.inner_text('#rep')).replace('\xa0', ' '); check('97 л' in t and '7,2 л' in t and '80' in t and 'Без литров: 1' in t and 'Газ' in t, tag + ': отчёт «Топливо» — литры, цена, расход', t[:300])
    await ev("Acts.openTx({ id: 'F1' })"); t = (await f.locator('.sheet').last.inner_text()).replace('\xa0', ' '); check('50 л по 80' in t, tag + ': литры в карточке', t[:200]); await ev("sheets.at(-1).close()")
    # доходы: три вида
    await ev("""Store.change(D => { const s = (id, t, a) => D.tx.push({ id, t, d: '2024-05-31', a, w: t === 'i' ? D.ref.wallets[0].id : '', w2: '', k: '', i: D.ref.srcs[0]?.id || '', p: '', n: '', m: '2024-05' }); s('A1', 'a', 1000000); s('A2', 'h', 150000); s('A3', 'i', 500000); D.tx.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); }); Ops.f = { type: 'inc', q: '', from: '2024-05-01', to: '2024-05-31' }; go('ops')""")
    ids = lambda: ev("FinCore.filter(Store.data.tx, Ops.f, searchText).map(x => x.t).sort().join('')"); got = [await ids()]
    for n in ('Выплаты', 'Начисления', 'Удержания'): await f.locator('.seg[aria-label="Вид дохода"] button', has_text=n).click(); got.append(await ids())
    check(got == ['ahi', 'i', 'a', 'h'], tag + ': «Доходы» — выплаты, начисления и удержания', got)
    r = await ev("[...document.querySelectorAll('.seg')].filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth && [...e.children].every(b => b.scrollWidth <= b.clientWidth + 1); })"); check(r, tag + ': переключатели помещаются')
    await ev("Rep.scope = 'all'; go('reports', 'settle')"); t = (await f.inner_text('#rep')).replace('\xa0', ' '); check(all(q in t for q in ('10 000', '1 500', '5 000', '3 500')), tag + ': расчёты — начисленное и удержанное', t[:300])
    await ev("""Store.change(D => { D.ref.parties.push({ id: 'pz', n: 'ОсОО Пример', k: '' }); for (const x of D.tx) if (/^A[123]$/.test(x.id)) x.p = 'pz'; }); go('reports', 'settle')"""); t = ' '.join((await f.inner_text('#rep')).replace('\xa0', ' ').split()); check('ОсОО Пример' in t and all(s in t for s in ('Начислено', '10 000', '1 500', '5 000', '3 500')) and ('Осталось' in t), tag + ': по контрагенту — начислено, удержано, выплачено, осталось', t[:300])
    await ev("Acts.openRef({ l: 'parties', id: 'pz' })"); t = (await f.locator('.sheet').last.inner_text()).replace('\xa0', ' '); check('Осталось выплатить' in t and '3 500' in t, tag + ': то же в карточке контрагента', t[:300]); await f.locator('.sheet [data-act=openSettle]').click(); r = [await ev('page + pageArg'), await ev('sheets.length'), await f.locator('[data-settle=pz]').is_visible()]; check(r == ['reportssettle', 0, True], tag + ': оттуда — по месяцам', r)
    await ev("""Store.change(D => { D.ref.parties = D.ref.parties.filter(x => x.id !== 'pz'); D.tx = D.tx.filter(x => !/^[FA]\\d$/.test(x.id)); D.auto.log = D.auto.log.filter(x => x.c !== 'cf'); D.auto.cars = D.auto.cars.filter(x => x.id !== 'cf'); D.ref.items = D.ref.items.filter(x => x.id !== 'if'); D.ref.kinds = D.ref.kinds.filter(x => x.id !== 'kf'); }); Ops.f = { type: '', q: '' }; go('home')""")


async def finui_defaults(c, pg, f, tag, w):
    """Кошелёк и статья по умолчанию, выбор «вид → статья», свайп по вкладкам операций."""
    ev = f.evaluate; en = lambda: ev("[En.t, En.w, En.k, En.i, En.view].join()"); shut = lambda: ev("while (sheets.length) sheets.at(-1).close()")
    await ev("""Store.change(D => { D.ref.kinds.push({ id: 'kq', n: 'Дорога' }); for (let i = 0; i < 9; i++) D.ref.kinds.push({ id: 'kz' + i, n: 'Прочий вид ' + i }); D.ref.items.push({ id: 'iq1', n: 'Топливо', k: 'kq' }, { id: 'iq2', n: 'Такси', k: 'kq' }); })""")
    if w < 1000:
        await ev("go('more')"); await f.locator('#def-w').select_option('w2'); await f.locator('#def-i').select_option('iq2')
        r = await ev("[Store.data.ref.wallets.filter(x => x.def).map(x => x.id).join(), Store.data.ref.items.filter(x => x.def).map(x => x.id).join(), $('def-w').value, $('def-i').value]"); check(r == ['w2', 'iq2', 'w2', 'iq2'], tag + ': по умолчанию — один кошелёк и одна статья', r)
        await ev("go('ops')"); await f.locator('#fab').click()
    else:
        await ev("Store.change(D => markDef(D, 'wallets', 'w2')); go('list', 'kinds')"); await f.locator('#def-i').select_option('iq2'); r = await ev("Store.data.ref.items.filter(x => x.def).map(x => x.id).join()"); check(r == 'iq2', tag + ': статья по умолчанию выбирается над таблицей', r)
        await ev("go('ops')"); r = await f.locator('.grid').inner_text(); check('Такси' in r, tag + ': строка добавления сразу со статьёй'); await ev("openEntry()")
    check(await en() == 'e,w2,kq,iq2,kq', tag + ': новая запись сразу с кошельком и статьёй', await en())
    await f.locator('#en-kinds .chip', has_text='Питание').click(); r = [await en(), await f.locator('#en-items .chip').all_inner_texts()]; check(r[0] == 'e,w2,k1,,k1' and 'Обеды' in r[1] and 'Такси' not in r[1], tag + ': вид расхода показывает только свои статьи', r)
    await f.locator('#en-items .chip', has_text='Обеды').click(); check(await en() == 'e,w2,k1,i1,k1', tag + ': статья внутри вида', await en())
    await f.locator('#en-items .chip', has_text='Обеды').click(); check(await en() == 'e,w2,k1,,k1', tag + ': статью можно снять, вид остаётся', await en())
    await f.locator('#en-kinds .chip', has_text='Недавние').click(); await f.locator('#en-items .chip', has_text='Топливо').click(); check(await en() == 'e,w2,kq,iq1,', tag + ': «Недавние» — статьи любых видов', await en())
    r = await ev("(() => { const s = document.querySelector('.sheet').getBoundingClientRect(), k = $('en-kinds').getBoundingClientRect(); return [s.right <= innerWidth && k.right <= s.right + 1, document.querySelector('.en-fields').scrollWidth <= document.querySelector('.en-fields').clientWidth + 1]; })()"); check(all(r), tag + ': виды не распирают окно', r)
    await ev("Acts.enType({ v: 'i' })"); r = await en(); await ev("Acts.enType({ v: 'e' })"); check(r == 'i,w2,,,' and await en() == 'e,w2,kq,iq2,kq', tag + ': расход → доход → расход', (r, await en())); await shut()
    r = await ev("(() => { const x = Store.data.tx.find(y => y.t === 'e' && y.i === 'i1'); openEntry(x); return [En.w === x.w, En.i, En.view]; })()"); check(r == [True, 'i1', 'k1'], tag + ': правка не подставляет значения по умолчанию', r); await shut()
    if w < 1000:
        cdp = await c.new_cdp_session(pg); await ev("Ops.f = { type: '', q: '' }; go('ops')"); box = await f.locator('#ops-list').bounding_box(); y = box['y'] + 40; kind = lambda: ev("Ops.f.type + '|' + document.querySelector('.tools .seg [aria-pressed=true]').dataset.v")
        async def swipe(x1, x2, y2=y):
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x1, 'y': y}]})
            for i in range(1, 7): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x1 + (x2 - x1) * i / 6, 'y': y + (y2 - y) * i / 6}]})
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(260)
        a, z = box['x'] + box['width'] - 40, box['x'] + 60; got = []
        for x1, x2 in ((a, z), (a, z), (z, a), (z, a), (z, a)): await swipe(x1, x2); got.append(await kind())
        check(got == ['exp|exp', 'inc|inc', 'exp|exp', '|', '|'], tag + ': свайп листает вкладки, у края останавливается', got)
        await swipe(a, a - 20); await swipe(a, a - 30, max(4, y - 120)); r = [await kind(), await ev("sheets.length"), await ev("$('ops-list').style.transform")]; check(r == ['|', 0, ''], tag + ': короткое движение и прокрутка вкладку не меняют', r)
        for _ in range(5): await swipe(a, z)
        check(await kind() == 'mov|mov', tag + ': до последней вкладки', await kind()); await ev("Ops.f = { type: '', q: '' }; go('ops')")
    await ev("""Store.change(D => { markDef(D, 'items', ''); markDef(D, 'wallets', 'w1'); D.ref.kinds = D.ref.kinds.filter(k => !/^k[qz]/.test(k.id)); D.ref.items = D.ref.items.filter(i => !/^iq/.test(i.id)); }); go('home')""")


async def t_finui(b):
    """«Мой учёт»: «+» справа под пальцем, отчёты, карточки, облако. SCREEN=390 — один экран."""
    for (w, h) in SIZES4:
        if os.environ.get('SCREEN', str(w)) != str(w): continue
        c = await context(b, (w, h)); await c.add_init_script("localStorage.setItem('kuapp_theme', localStorage.getItem('kuapp_theme') || 'light')"); pg = await home(c); f = await launch(pg, 'finance'); await finance_load(pg, f); tag = f'Учёт {w}×{h}'
        # 7.3: тема — в «Ещё», на компьютере — в боковом меню
        desk = await f.evaluate('Desk.on'); await f.evaluate("go(Desk.on ? 'home' : 'more')")
        if await f.locator('[data-act=theme]:visible').count(): await f.locator('[data-act=theme]:visible').first.click(); await f.click('.ku-th [data-t=dark]'); await pg.wait_for_function("document.documentElement.dataset.theme === 'dark'", timeout=3000); check(await f.evaluate('document.documentElement.dataset.theme') == 'dark' and await pg.evaluate('document.documentElement.dataset.theme') == 'dark', tag + ': тема меняется'); await f.click('.ku-th [data-t=light]'); await f.click('.ku-th header button'); check(not await f.locator('.ku-th').count() and await f.evaluate('page') == ('home' if desk else 'more'), tag + ': окно темы закрыто, раздел прежний')
        else: check(False, tag + ': кнопка темы видна')
        await f.evaluate("go('home')")
        # «+» на каждом экране: в правом нижнем углу, не в меню и не под ним; на экранах «только посмотреть» его нет
        bad = await f.evaluate("""(() => { const out = [], P = [['home'], ['ops'], ['reports', 'dash'], ['reports', 'settle'], ['more'], ['buys'], ['auto'], ...Object.keys(LIST_INFO).filter(l => !['items', 'prods'].includes(l)).map(l => ['list', l])];
          for (const [p, a] of P) { go(p, a); const e = $('fab'), r = e.getBoundingClientRect(), n = document.querySelector('nav').getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            if (e.hidden || e.closest('nav') || !e.contains(hit) || innerWidth - r.right > 26 || r.right > innerWidth || (Desk.on ? r.height < 44 || r.bottom > $('main').getBoundingClientRect().top : r.width < 56 || r.height < 56 || innerHeight - r.bottom > 110 || r.bottom > innerHeight) || r.bottom > n.top && r.top < n.bottom && r.right > n.left && r.left < n.right) out.push(p + ' ' + (a || '')); }
          for (const p of ['views', 'data']) { go(p); if (!$('fab').hidden) out.push(p); } return out; })()"""); check(not bad, tag + (': «+» справа внизу во всех разделах' if w < 1000 else ': «+» в шапке справа, цифры не закрывает'), bad)
        bad = await f.evaluate("""(() => { const out = [], wide = see => { for (const a of $('main').getAnimations()) a.finish(); return (l => see ? l.slice(0, 4).map(e => e.tagName + '.' + e.className + ' ' + e.textContent.slice(0, 30)) : l.length)([...document.querySelectorAll('main *, .sheet *, #float *')].filter(e => e.offsetParent && !e.closest('.scroll, .slide, .tabs, .g-scroll, .cross, .chips.line, .sc, svg')).filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); })); };
          for (const id of Object.keys(REPORTS)) for (const s of ['m', 'y', 'a']) { Rep.scope = { m: 'month', y: 'year', a: 'all' }[s]; Rep.m = '2025-12'; Board.show('2025-12', id); Board.act({ a: 'per', v: s }); if ($('rep').innerText.trim().length < 20 || /NaN|undefined|Infinity/.test($('rep').innerHTML) || wide()) out.push([id + ' ' + s, wide(1)]); } return out; })()"""); check(not bad, tag + ': все отчёты открываются и помещаются', bad)
        r = await f.evaluate("(() => { Board.show('2025-12'); return $('rep').innerText.replace(/\\s+/g, ' '); })()"); check('Расходы 351' in r and 'Доходы 5 000' in r, tag + ': сводка считает верно', r[:200])
        await f.evaluate("Board.show('2025-12'); Board.act({ a: 'ops', t: 'out', c: '2025-12-11' })"); check(await f.evaluate('page') == 'ops' and 'Обеды' in await f.locator('#main').inner_text(), tag + ': день на графике показывает свои операции'); await f.evaluate("Ops.f = { type: '', q: '' }; go('reports', 'settle')")
        await f.locator('[data-act=repPick]').click(); await f.locator('#per').wait_for(); await f.locator('.sheet header button').click(); check(await f.evaluate('sheets.length') == 0, tag + ': выбор периода открывается и закрывается')
        # карточки: посмотреть, повторить, удалить и вернуть
        await f.evaluate("go('ops')"); await (f.locator('[data-act=openTx]', has_text='Обеды') if w < 1000 else f.locator('.grid tbody tr', has_text='Обеды').locator('[data-g=open]')).first.click(); t = await f.locator('.sheet').inner_text(); check('Карта' in t and 'Питание' in t or 'Наличные' in t, tag + ': карточка операции', t[:160])
        await pg.wait_for_timeout(350); box = await f.evaluate("(() => { const s = document.querySelector('.sheet').getBoundingClientRect(), k = document.querySelector('.sheet footer .main').getBoundingClientRect(); return [s.top >= 0 && s.bottom <= innerHeight && s.left >= 0 && s.right <= innerWidth, k.right > s.left + s.width * .8, k.height]; })()"); check(box[0] and box[1] and box[2] >= 44, tag + ': карточка на экране, главная кнопка справа', box)
        await f.locator('[data-act=copyTx]').click(); await f.locator('#en-ok').click(); await f.wait_for_function('Store.data.tx.length === 5'); check(await f.evaluate("Store.data.tx.at(-1).d === FinCore.today() && !sheets.length"), tag + ': «Повторить» — та же операция сегодня')
        await f.evaluate("Acts.openTx({ id: Store.data.tx.at(-1).id })"); await f.locator('[data-act=delTx]').click(); n = await f.evaluate('[Store.data.tx.length, sheets.length]'); await f.locator('#toast button').click(); check(n == [4, 0] and await f.evaluate('Store.data.tx.length') == 5, tag + ': удаление из карточки и отмена', n)
        bad = await f.evaluate("""(() => { const out = [], R = Store.data.ref; for (const l of ['wallets', 'kinds', 'items', 'srcs', 'parties', 'prods']) for (const x of R[l]) { Acts.openRef({ l, id: x.id }); if (sheets.length !== 1 || !document.querySelector('.sheet').innerText.includes(x.n) || /NaN|undefined/.test(document.querySelector('.sheet').innerHTML)) out.push(l + x.id); while (sheets.length) sheets.at(-1).close(); }
          for (const [a, l] of [['openBuy', Store.data.buys], ['openEv', Store.data.auto.ev]]) for (const x of l) { Acts[a]({ id: x.id }); if (sheets.length !== 1 || /NaN|undefined/.test(document.querySelector('.sheet').innerHTML)) out.push(a); while (sheets.length) sheets.at(-1).close(); } return out; })()"""); check(not bad, tag + ': карточки кошельков, статей, продуктов, закупок и напоминаний', bad)
        if w < 1000: check(await f.evaluate("(() => { for (const p of ['home', 'ops', 'buys', 'auto', 'views', 'reports']) { go(p); if (document.querySelector('.grid')) return false; } return !Desk.on && [...document.querySelectorAll('nav .wide')].every(e => !e.offsetParent); })()"), tag + ': таблиц нет, карточки как были')
        else: await finui_tables(pg, f, tag)
        await finui_defaults(c, pg, f, tag, w); await finui_fuel(pg, f, tag, w)
        await f.evaluate("go('home')"); b1 = await f.locator('#fab').bounding_box(); x, y = b1['x'] + 20, b1['y'] + 20
        if w < 1000:                                                  # пальцем: меню остаётся открытым и после того, как палец убрали
            cdp = await c.new_cdp_session(pg); await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); await f.locator('.fab-list').wait_for(); await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else: await pg.mouse.move(x, y); await pg.mouse.down(); await f.locator('.fab-list').wait_for(); await pg.mouse.up()
        await pg.wait_for_timeout(200); check(await f.locator('[role=menuitem]').count() == 6, tag + ': долгое нажатие — всё сразу')
        await pg.keyboard.press('Escape'); check(await f.evaluate('sheets.length') == 0, tag + ': меню закрывается'); check(not pg.errs, tag + ': без ошибок', pg.errs)
        if w == 390:
            # загрузил без входа — приложение говорит об этом; вошёл — всё ушло в облако; новая запись уходит сразу, без закрытия
            check('только на этом устройстве' in await f.locator('main').inner_text(), tag + ': без входа — предупреждение про облако')
            await f.locator('[data-act=cloud]').click(); await pg.locator('#login[open]').wait_for(); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200); await register(pg, 'Учётный')
            me = await pg.evaluate('KuCloud.user.playerId'); cloud = lambda: sql(f"select key||':'||rev from player_saves where player_id='{me}' and key like 'finance%' order by 1"); got = cloud(); check(len(got) >= 6, tag + ': после входа записи в облаке', got)
            f = await launch(pg, 'finance'); await f.wait_for_function('Store.data.tx.length === 5'); check('только на этом устройстве' not in await f.locator('main').inner_text(), tag + ': после входа предупреждения нет')
            await f.evaluate("Acts.copyTx({ id: Store.data.tx.at(-1).id })"); await f.locator('#en-ok').click(); await f.wait_for_function('Store.data.tx.length === 6')
            for _ in range(60):
                if cloud() != got: break
                await pg.wait_for_timeout(100)
            await f.evaluate("go('data')"); await f.wait_for_function("document.body.innerText.includes('Сохранено в облаке')"); check(cloud() != got and await f.evaluate('Store.data.tx.length') == 6, tag + ': новая запись ушла в облако, не закрывая приложение')
        if w >= 1000:
            # облако включено: правка из таблицы уходит сама, а начатая в это время ячейка не сбивается
            await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); await register(pg, 'Табличный'); me = await pg.evaluate('KuCloud.user.playerId')
            f = await launch(pg, 'finance'); await f.wait_for_function('Store.data.tx.length > 0'); await f.evaluate("go('ops')"); k = pg.keyboard
            revs = lambda: sql(f"select key||':'||rev from player_saves where player_id='{me}' and key like 'finance_tx%' order by 1"); cell = lambda i: f.locator(f'.grid tbody tr[data-i="{i}"] td').nth(9)
            got = revs(); await cell(0).dblclick(); await k.press('Control+a'); await k.type('321'); await k.press('Enter'); await cell(1).dblclick(); await k.press('Control+a'); await k.type('654')
            for _ in range(80):
                if revs() != got: break
                await pg.wait_for_timeout(100)
            await pg.wait_for_timeout(500); check(got and revs() != got, tag + ': правка из таблицы ушла в облако', (got, revs())); await k.press('Enter')
            r = await f.evaluate("[32100, 65400].map(a => Store.data.tx.filter(x => x.a === a).length)"); check(r == [1, 1], tag + ': отправка в облако не сбивает начатую правку', r)
        await c.close()


async def until(pg, ev, cond, ms=8000):
    """Дождаться условия внутри приложения; False — не дождались."""
    for _ in range(ms // 100):
        if await ev(f'!!({cond})'): return True
        await pg.wait_for_timeout(100)
    return False


async def t_puzzles(b):
    """Сортировка, Змейка-головоломка, Мемори, Крестики: партия до победы, отмена, показ совпадает с состоянием."""
    for size in SIZES4:
        if want('watersort'):
            c, pg, f, ev = await hooked(b, 'watersort', size); tag = f'Сортировка {size[0]}×{size[1]}: '
            await ev('startLevel(1)'); check(await until(pg, ev, "screen==='game'&&!G.busy&&G.P"), tag + 'уровень открылся')
            async def pour(m):
                for i in m: await f.locator('#tubes .tube-outer').nth(i).click(); await pg.wait_for_timeout(60)
            way = await ev('WSE.solve(G.P.tubes,G.P.cap,{}).path'); s0 = await ev('JSON.stringify(G.P.tubes)')
            await pour(way[0]); check(await ev('G.hist.length') == 1, tag + 'перелив касанием'); await ev('undo()'); await pg.wait_for_timeout(700)
            check(await ev('JSON.stringify(G.P.tubes)') == s0, tag + 'отмена')
            for m in way: await pour(m)                                       # подряд, не дожидаясь конца перелива
            check(await ev('G.over&&WSE.isSolved(G.P)') and await until(pg, ev, 'anyOverlay()'), tag + 'победа')
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('snakepuzzle'):
            c, pg, f, ev = await hooked(b, 'snakepuzzle', size); tag = f'Змейка-головоломка {size[0]}×{size[1]}: '
            await ev('startLevel(0)'); await pg.wait_for_timeout(300); k0 = await ev('JSON.stringify(state)')
            way = await ev("(()=>{const K=s=>JSON.stringify(s),q=[[state,'']],seen=new Set([K(state)]);while(q.length){const [s,p]=q.shift();for(const d of Object.keys(DIRS)){const r=step(lv,s,d,null);if(!r||r.dead)continue;if(r.win)return p+d;const k=K(r);if(!seen.has(k)){seen.add(k);q.push([r,p+d])}}if(seen.size>60000)return ''}return ''})()")
            check(way, tag + 'уровень проходим')
            await ev(f"tryMove('{way[0]}')"); await pg.wait_for_timeout(400); await ev('undo()'); await pg.wait_for_timeout(400)
            check(await ev('JSON.stringify(state)') == k0 and await ev('!anim&&!queue.length'), tag + 'ход и отмена')
            for d in way: await until(pg, ev, '!anim&&!queue.length'); await ev(f"tryMove('{d}')")
            check(await until(pg, ev, "phase==='won'"), tag + 'победа', await ev('phase')); check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('memory'):
            c, pg, f, ev = await hooked(b, 'memory', size); tag = f'Мемори {size[0]}×{size[1]}: '
            await ev("void launch('classic')"); await until(pg, ev, 'G&&G.deck&&document.querySelectorAll(".card").length===G.deck.length'); await pg.wait_for_timeout(300)
            pairs = await ev('(()=>{const m={};G.deck.forEach((s,i)=>(m[s]=m[s]||[]).push(i));return Object.values(m)})()')
            await f.locator(f'.card[data-i="{pairs[0][0]}"]').click(); await f.locator(f'.card[data-i="{pairs[1][0]}"]').click()
            check(await until(pg, ev, "!document.querySelector('.card.open')"), tag + 'промах закрылся')
            for p in pairs:
                for i in p: await f.locator(f'.card[data-i="{i}"]').click(force=True)
                await pg.wait_for_timeout(120)
            check(await until(pg, ev, "document.querySelector('.ku-overlay:not([hidden]),.overlay.show,.overlay.open,.modal.show')||anyOverlay()"), tag + 'победа')
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('tictac'):
            c, pg, f, ev = await hooked(b, 'tictac', size); tag = f'Крестики {size[0]}×{size[1]}: '
            await ev("enterGame('c3','2p')"); await pg.wait_for_timeout(400)
            async def put(i): await f.locator(f'#board .cell[data-i="{i}"]').click(); await pg.wait_for_timeout(120)
            await put(4); await put(0); await ev('undo()'); await pg.wait_for_timeout(500)
            n = await ev('S.G.count'); check(n < 2 and await ev("document.querySelectorAll('#board .cell .mark:not(.ghost)').length") == n, tag + 'отмена убрала знак', n)
            for i in ([4] if n == 0 else []) + [0, 2, 1, 6]: await put(i)
            check(await ev('S.G.count') == 5 and await ev("document.querySelectorAll('#board .cell .mark:not(.ghost)').length") == 5 and await ev('!TT.legalMoves(S.G).length||!!S.G.win||!!S.G.over'), tag + 'победный ряд')
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()


async def t_runners(b):
    """Pac-Man, Флаппи, Дино, Баскетбол: управление, пауза держит состояние, партия доходит до конца."""
    for size in SIZES4:
        if want('pacman'):
            c, pg, f, ev = await hooked(b, 'pacman', size); tag = f'Pac-Man {size[0]}×{size[1]}: '
            await ev("startGame('classic')"); check(await until(pg, ev, "game.phase==='play'"), tag + 'старт')
            await pg.keyboard.press('ArrowLeft'); await pg.wait_for_timeout(1200); check(await ev('game.score') > 0, tag + 'ест точки')
            await ev('pauseGame()'); await pg.wait_for_timeout(200); a = await ev('[game.pac.x,game.pac.y,game.score]'); await pg.wait_for_timeout(300)
            check(await ev('[game.pac.x,game.pac.y,game.score]') == a and await ev('paused'), tag + 'пауза'); await ev('resumeGame()')
            await until(pg, ev, "!paused&&game.phase==='play'"); await ev("(()=>{game.lives=1;const q=game.ghosts[0];q.state='out';q.fright=false;q.x=game.pac.x;q.y=game.pac.y})()")
            check(await until(pg, ev, 'game.lives===0', 10000), tag + 'конец партии', await ev('[game.phase,game.lives]')); await pg.wait_for_timeout(1500)
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('flappy'):
            c, pg, f, ev = await hooked(b, 'flappy', size); tag = f'Флаппи {size[0]}×{size[1]}: '
            await ev("startRun('classic')"); await pg.wait_for_timeout(300); await pg.keyboard.press('Space')
            check(await until(pg, ev, "G.state!=='ready'&&G.run.flaps>0"), tag + 'взмах')
            await pg.keyboard.press('KeyP'); await pg.wait_for_timeout(200); y = await ev('G.run.y'); await pg.wait_for_timeout(300); check(await ev('G.run.y') == y, tag + 'пауза'); await ev('resume()')
            check(await until(pg, ev, 'G.landed', 12000), tag + 'падение и конец', await ev('G.state')); await pg.wait_for_timeout(900)
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('dino'):
            c, pg, f, ev = await hooked(b, 'dino', size); tag = f'Дино {size[0]}×{size[1]}: '
            await ev("startGame('classic',{go:true})"); await pg.wait_for_timeout(500); await pg.keyboard.press('Space'); await pg.wait_for_timeout(500)
            check(await ev("phase==='run'&&G.dist>0"), tag + 'бежит'); await ev('pauseGame()'); await pg.wait_for_timeout(100); d = await ev('G.dist'); await pg.wait_for_timeout(300)
            check(await ev('G.dist') == d, tag + 'пауза'); await ev('resumeGame()')
            check(await until(pg, ev, "phase!=='run'&&phase!=='countdown'&&phase!=='pause'&&G.dist>" + str(d), 25000), tag + 'столкновение', await ev('phase')); await pg.wait_for_timeout(900)
            check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()

        if want('basketball'):
            c, pg, f, ev = await hooked(b, 'basketball', size); tag = f'Баскетбол {size[0]}×{size[1]}: '
            await ev('startCampaign(0)'); await until(pg, ev, 'canShoot()')
            a, p = await ev("(()=>{const w=G.world;for(let a=48;a<76;a+=2)for(let p=.15;p<1;p+=.004)if(w.predict(a,p,4).end.kind==='in'&&w.predict(a,p+.012,4).end.kind==='in')return [a,p+.006];return [55,.5]})()")
            await ev(f'launch({a},{p})'); check(await until(pg, ev, 'G.hits>0'), tag + 'точный бросок попал')
            check(await until(pg, ev, "state==='over'"), tag + 'уровень пройден'); await pg.wait_for_timeout(900)
            await ev('startSurvival()'); await until(pg, ev, 'canShoot()'); await ev('pause()'); check(await ev("state==='pause'"), tag + 'пауза')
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
        await pg.evaluate('closeApp()'); f = await launch(pg, 'mathcross'); await pg.wait_for_timeout(300); await f.evaluate("__ev(\"start('classic',3,2)\")")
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
    await ok(f, "if (gameState.phase === 'over') { closeModalSilent(); initGame('free', 1); } saveGame(true)"); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500)
    f = await launch(pg, 'billiard'); await pg.wait_for_timeout(300)
    check('вдвоём' in await f.inner_text('#continue-sub'), 'Бильярд: партия вдвоём ждёт после закрытия', await ok(f, "[store.get('billiard_save').slice(0, 900), $('continue-sub').textContent]"))
    check(not pg.errs, 'Бильярд: без ошибок', pg.errs); await c.close()


async def t_farm(b):
    fit = """() => { const bad = []; for (const e of document.querySelectorAll('button, .fm-chip, .fm-quest')) { const r = e.getBoundingClientRect(), v = getComputedStyle(e).visibility; if (r.width && v !== 'hidden' && !e.closest('#p-body,.ku-overlay') && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1 || (r.left < 62 && r.top < 60))) bad.push(e.id || e.textContent.trim().slice(0, 20)); } const p = $('p-body'); if (panel && p.scrollWidth > p.clientWidth + 1) bad.push('панель шире'); return bad; }"""
    for size in ((390, 844), (360, 640), (844, 390), (568, 320), (1280, 800)):
        c = await context(b, size); pg = await home(c); await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true, intro: false })"); f = await launch(pg, 'farm'); await pg.wait_for_timeout(700); n = f'Ферма {size[0]}×{size[1]}: '
        check(not await f.evaluate(fit), n + 'меню помещается', await f.evaluate(fit)); await f.click('#btn-play'); await pg.wait_for_timeout(400)
        for view in ('3d', 'iso', '2d'):
            await f.click(f'.fm-side [data-view="{view}"]'); await pg.wait_for_timeout(300); check(await f.evaluate('cam.mode') == view, n + 'вид ' + view)
            r = await f.evaluate("[[8.5, 13.5], [12, 12], [15, 10]].every(([x, z]) => { const p = project(x, 0, z), g = groundAt(...p); return Math.hypot(g[0] - x, g[1] - z) < .02; })"); check(r, n + view + ': касание попадает в свою клетку')
        check(not await f.evaluate(fit), n + 'экран игры помещается', await f.evaluate(fit))
        # прогулка: кнопки и джойстик на экране и не закрывают друг друга
        await f.click('.fm-side [data-view="3d"]'); await f.click('#btn-walk'); await f.evaluate("Object.assign(farmer, { x: 10.5, z: 13.4, ry: Math.PI / 2 }); wk.pitch = .3; cam.yaw = 0"); await pg.wait_for_timeout(500)
        check(await f.evaluate('cam.walk && !$("joy").hidden && !$("btn-act").hidden'), n + 'прогулка началась, есть кнопка действия'); bad = await f.evaluate(fit); check(not bad, n + 'прогулка помещается', bad)
        r = await f.evaluate('''(() => { const e = ['joy', 'btn-act', 'dock', 'btn-walk', 'btn-eye', 'btn-menu', 'btn-all', 'quest'].map($).filter(e => e && !e.hidden && e.getBoundingClientRect().width).map(e => [e.id, e.getBoundingClientRect()]), b = []; for (const [i, a] of e) for (const [j, c] of e) if (i < j && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) b.push(i + '×' + j); return b; })()'''); check(not r, n + 'кнопки прогулки не перекрываются', r)
        await f.click('#btn-walk'); check(await f.evaluate('!cam.walk && $("joy").hidden && !$("btn-rot").hidden'), n + 'прогулка закончилась')
        for p in ("{t:'shop'}", "{t:'orders'}", "{t:'market'}", "{t:'barn'}", "{t:'quests'}", "{t:'house'}", "{t:'obj',id:S.objs.find(o => o.k === 'bed' && !o.c).id}"):
            await f.evaluate(f'open({p})'); await pg.wait_for_timeout(260); bad = await f.evaluate(fit); check(not bad, n + 'панель ' + p, bad)
        check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def farm_idle(f, ms=30000):
    """Подождать, пока фермер доделает очередь."""
    try: await f.wait_for_function('Plan.idle', timeout=ms)
    except Exception: check(False, 'Ферма: очередь дел закончилась', await f.evaluate('[Plan.jobs.map(j => j.n), farmer.x, farmer.z, Plan.paused]'))


async def t_farm_queue(b):
    """Очередь дел: фермер подходит и только тогда действует; список правится; соседи и мена; компьютерная компоновка."""
    for size in ((1440, 900), (390, 844)):
        c = await context(b, size); pg = await home(c); await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true, intro: false, view: '2d' })"); f = await launch(pg, 'farm'); await pg.wait_for_timeout(500); await f.click('#btn-play'); await pg.wait_for_timeout(900); ev = f.evaluate; pc = size[0] > 999; n = f'Очередь {size[0]}: '
        await ev("applyView('2d')"); await pg.wait_for_timeout(300); box = await pg.locator('iframe').first.bounding_box() if await pg.locator('iframe').count() else {'x': 0, 'y': 0}
        async def click(x, z, y=0):
            p = await ev(f'project({x}, {y}, {z})'); await pg.mouse.click(box['x'] + p[0], box['y'] + p[1])
        groups = lambda: ev("Plan.groups().map(g => g[0].t + g.length).join()")
        at = await ev('[farmer.x, farmer.z]'); await click(11.5, 8.5, .3); check(await ev("panel && panel.t === 'market' && !Plan.jobs.length"), n + 'базар открывается сразу, фермер никуда не идёт'); await ev('close()')
        for t in ('shop', 'orders', 'market', 'barn', 'quests'): await f.click(f'#dock [data-p="{t}"]'); check(await ev('panel && panel.t') == t and not await ev('Plan.jobs.length'), n + 'окно с нижней панели открывается сразу: ' + t); await ev('close()')
        check(await ev('[farmer.x, farmer.z]') == at, n + 'ради окон фермер не сдвинулся')
        await ev("cam.x = 12; cam.z = 13; clampCam()"); await pg.wait_for_timeout(200); await click(13.5, 14.5); await farm_idle(f); check(await ev('Math.hypot(farmer.x - 13.5, farmer.z - 14.5)') < .2, n + 'фермер идёт, куда нажали')
        w = await ev('S.inv.wheat'); await ev("takeAll()"); k = await ev('Plan.jobs.length'); check(k == 4 and await ev('S.inv.wheat') == w, n + '«Собрать всё» — в очередь, а не сразу', k)
        await farm_idle(f); check(await ev('S.inv.wheat') == w + 8, n + 'весь урожай собран фермером')
        await ev("window.add_ = t => S.objs.filter(o => o.k === 'bed').forEach(o => { setTool(t); Plan.cell(o.x, o.z); }); add_({ t: 'seed', c: 'wheat' }); Plan.paintList(); $('plan-stop').click(); add_({ t: 'water' }); setTool(null); close()"); await pg.wait_for_timeout(1500)
        if not pc: check(await f.locator('#btn-plan').is_visible(), n + 'есть кнопка очереди'); await f.click('#btn-plan'); await pg.wait_for_timeout(300)
        g = await groups(); check(g.endswith('water6') and g.startswith('sow'), n + 'одинаковые дела собраны в строки', g); await f.click('[data-q="dn:0"]'); g2 = await groups(); check(g2.startswith('water6'), n + 'стрелка меняет порядок', g2)
        a = await f.locator('.q-h').nth(0).bounding_box(); z = await f.locator('.q-h').nth(1).bounding_box(); await pg.mouse.move(a['x'] + 8, a['y'] + 15); await pg.mouse.down(); await pg.mouse.move(z['x'] + 8, z['y'] + z['height'] - 3, steps=5); await pg.mouse.up(); check(await groups() == g, n + 'строка перетаскивается', await groups())
        await f.click('[data-q="ex:1"]'); await f.locator('[data-q^="one:"]').first.click(); check((await groups()).endswith('water5'), n + 'убрать одно дело из строки', await groups()); await ev("$('plan-clear').blur()")
        await ev('save()'); k = await ev('Plan.jobs.length'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await launch(pg, 'farm'); ev = f.evaluate; await pg.wait_for_timeout(500); check(await ev('Plan.jobs.length') == k, n + 'очередь сохранилась', (k, await ev('Plan.jobs.length')))
        await f.click('#btn-play'); await farm_idle(f); r = await ev("S.objs.filter(o => o.k === 'bed').map(o => (o.c ? 1 : 0) + (o.w ? 1 : 0)).join('')"); check(sorted(r) == list('122222'), n + 'после входа всё посажено и полито', r)
        # мена с соседом и купцом
        await ev("S.xp = xpAt[8]; S.coins = 500; S.barn = 9; for (const k of Object.keys(ITEMS)) S.inv[k] = 12; changed(); lvlQ.length = 0; document.querySelectorAll('.ku-overlay.open').forEach(e => e.classList.remove('open')); close(); cam.x = 12; cam.z = 21; clampCam()"); await pg.wait_for_timeout(400)
        await click(13.6, 24.9, .5); await f.wait_for_function("panel && panel.t === 'npc'", timeout=20000); check(await ev("Math.hypot(farmer.x - NPCS.aksakal.x, farmer.z - NPCS.aksakal.z)") < 1.6, n + 'фермер подошёл к аксакалу'); h = await ev('S.npc.aksakal.h')
        await f.locator('[data-a^="swap:"]:not([disabled])').first.click(); check(await ev('S.st.trades') == 1 and await ev('S.npc.aksakal.h') == h + 2, n + 'мена прошла, дружба выросла'); await f.locator('[data-a^="gift:"]').first.click(); await f.click('[data-a^="perk:"]'); check(await ev("S.npc.aksakal.p") >= 0, n + 'подарок и просьба')
        if pc:
            r = await ev('''(() => { const e = ['plan', 'quest', 'dock', 'hot', 'panel', 'btn-menu', 'btn-all'].map($).filter(e => !e.hidden && e.getBoundingClientRect().width).map(e => [e.id, e.getBoundingClientRect()]), b = []; for (const [i, a] of e) for (const [j, c] of e) if (i < j && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) b.push(i + '×' + j); return b; })()'''); check(not r, n + 'очередь, окно и панели не закрывают друг друга', r)
        check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def t_farm_raid(b):
    """Нажатия не пропадают (разговор, окно соседа, путь, поворот экрана); набег от предупреждения до награды; мирная жизнь; той, буря, сезоны."""
    shots = os.environ.get('SHOTS')
    for size in ((390, 844), (1280, 800), (844, 390), (360, 640)):
        c = await context(b, size); pg = await home(c); w = size[0]; n = f'Набеги {w}: '; await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true, intro: false, view: '2d' })"); f = await launch(pg, 'farm'); await pg.wait_for_timeout(400); await f.click('#btn-play'); await pg.wait_for_timeout(700); ev = f.evaluate
        async def shot(k):
            if shots: await pg.wait_for_timeout(350); await pg.screenshot(path=f'{shots}/raid-{k}-{w}.png')
        box = await pg.locator('iframe').first.bounding_box() if await pg.locator('iframe').count() else {'x': 0, 'y': 0}
        async def click(x, z, y=0):
            p = await ev(f'project({x}, {y}, {z})'); await pg.mouse.click(box['x'] + p[0], box['y'] + p[1])
        check(await ev('S.raid.next >= S.clock + 3.9 * MIN'), n + 'первые четыре минуты после входа набега нет')
        await ev("""S.xp = xpAt[14]; S.raid.next = 1e12; S.coins = 90000; S.barn = 6; S.clock = 3 * DAY + 10 * MIN; S.evd = 99; S.land.fill(1); S.inv = { wheat: 20, bread: 12, feed: 40 }; lvlQ.length = 0;
            window.put_ = k => { for (let z = 6; z < 22; z++) for (let x = 6; x < 22; x++) if (F.fits(k, x, z)) { const r = F.build(k, x, z); if (r.ok) return r.o; } }; window.pen_ = put_('coop'); F.buyAnimal(pen_); F.buyAnimal(pen_); pen_.f = 0; touch(); changed(); lvlQ.length = 0; document.querySelectorAll('.ku-overlay.open').forEach(e => e.classList.remove('open')); close(); setTool(null); cam.x = 12; cam.z = 12; cam.zoom = .8; clampCam()""")
        # ── цепочки нажатий
        free = """(() => { for (const b of [0, 40, -40, 80, -80, 120]) for (const a of [0, 40, -40, 80, -80, 120, -120]) { const x = W / 2 + a, y = H * .45 + b, p = pick(x, y); if (!p.o && p.gx !== undefined && !npcAt(x, y) && !beastAt(x, y) && document.elementFromPoint(x, y) === cvO && walkFree(p.gx, p.gz) && !(inMap(p.x, p.z) && F.landNear(chunkOf(p.x, p.z)))) return [x, y]; } })()"""; q = await ev(free); tap_ = lambda: pg.mouse.click(box['x'] + q[0], box['y'] + q[1])
        async def still(): await f.wait_for_function("() => !fly && !camGo && !document.getAnimations().some(a => a.playState === 'running' && a.effect.target && a.effect.target.closest('#panel, #talk'))"); await pg.wait_for_timeout(60)      # окно доехало, камера стоит: иначе «свободное» место окажется под окном
        await ev("window.end_ = 0; Talk.open([['aksakal', 'Раз.'], ['aksakal', 'Два.'], ['aksakal', 'Три.']], null, () => { end_++; })"); await tap_(); check(await ev("!Talk.on && end_ === 1 && Plan.jobs.some(j => j.t === 'go')"), n + 'нажатие мимо разговора: он закончен, фермер пошёл', await ev('[Talk.on, end_, Plan.jobs.map(j => j.t)]')); await ev('Plan.load([]); farmer.path = []')
        await ev("Talk.open([['aksakal', 'Раз.'], ['aksakal', 'Два.']])"); await f.click('#talk-go'); check(await ev('Talk.on'), n + 'кнопка «Дальше» разговор не обрывает'); await pg.keyboard.press('KeyO'); check(await ev("!Talk.on && panel && panel.t === 'orders'"), n + 'клавиша окна при разговоре открывает окно'); await ev('close()')
        await ev("window.pick_ = null; Talk.open([['aksakal', 'Раз.'], ['aksakal', 'Выбирай.']], [['Да', 'Рахмат!', 2], ['Нет', 'Ну что ж.', 1]], () => { pick_ = 1; }); window.h_ = F.npc('aksakal').h"); await tap_(); check(await ev("Talk.on && pick_ === null && document.querySelectorAll('#talk-a [data-k]').length === 2"), n + 'разговор с выбором: нажатие показывает ответы, но не выбирает'); await f.locator('#talk-a [data-k="1"]').click(); check(await ev("F.npc('aksakal').h - h_") == 1, n + 'ответ принят'); await tap_(); check(await ev('!Talk.on && pick_ === 1'), n + 'после ответа нажатие мимо заканчивает разговор'); await ev("Talk.end && Talk.on && Talk.end()")
        await ev("Plan.load([]); farmer.path = []; open({ t: 'npc', id: 'aksakal', at: 1 })"); await still(); q = await ev(free)
        await tap_(); check(await ev("!panel && Plan.jobs.some(j => j.t === 'go')"), n + 'нажатие мимо окна соседа закрывает его и выполняется', await ev('[panel && panel.t, Plan.jobs.map(j => j.t)]')); await ev('close(); Plan.load([]); farmer.path = []')
        await ev("open({ t: 'shop' })"); await still(); q = await ev(free)
        await tap_(); check(await ev('!panel && !Plan.jobs.length'), n + 'обычное окно нажатие мимо просто закрывает', await ev('[panel && panel.t, Plan.jobs.map(j => j.t)]')); await ev('close()')
        await ev("Plan.talk('aksakal'); Plan.talk('aksakal')"); check(await ev("Plan.jobs.filter(j => j.t === 'talk').length") == 1, n + 'повторное нажатие на соседа дело не удваивает')
        await ev("open({ t: 'shop' })"); check(await ev("Plan.jobs.some(j => j.t === 'talk')"), n + 'открытое окно путь к соседу не отменяет'); await f.wait_for_function("Plan.jobs.some(j => j.wait)", timeout=20000); check(await ev("panel.t") == 'shop', n + 'дошёл, а игрок занят — окно не сбивается'); await pg.set_viewport_size({'width': size[1], 'height': size[0]}); await pg.wait_for_timeout(300); check(await ev("panel && panel.t === 'shop' && Plan.jobs.some(j => j.t === 'talk')"), n + 'поворот экрана не теряет ни окно, ни дело'); await pg.set_viewport_size({'width': size[0], 'height': size[1]}); await pg.wait_for_timeout(300)
        await ev('close()'); await f.wait_for_function("Talk.on || panel && panel.t === 'npc'", timeout=9000); check(True, n + 'освободился — разговор начался'); await ev("if (Talk.on) Talk.leave(); if (Talk.on) Talk.end(); close(); Plan.load([])"); await pg.keyboard.press('KeyB'); await ev('window.kuBack && kuBack()'); check(await ev('!panel && playing'), n + '«Назад» закрывает окно, а не игру')
        # ── набег
        await ev("setTool(null); farmer.path = []; raidStart('thieves')"); await pg.wait_for_timeout(400); check(await f.locator('#alarm').is_visible() and 'Будут через' in await f.inner_text('#alarm'), n + 'предупреждение видно', await f.inner_text('#alarm'))
        r = await ev("(() => { const a = $('alarm').getBoundingClientRect(); return [a.left >= 0, a.right <= innerWidth, a.top >= 0, ...['dock', 'quest', 'h-time', 'tale-b', 'btn-map', 'btn-menu', 'btn-all'].map($).filter(e => !e.hidden && e.getBoundingClientRect().width).map(e => { const c = e.getBoundingClientRect(); return !(a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1); })]; })()"); check(all(r), n + 'полоска ничего не закрывает', r); await shot('warn')
        await f.click('#alarm [data-w]'); check('Башни' in await f.locator('#p-body').text_content(), n + 'окно «Дозор»'); await shot('win'); await ev('close()')
        await ev("Talk.open([['aksakal', 'Раз.']])"); t = await ev('raid.R.t'); await pg.wait_for_timeout(300); check(await ev('raid.R.t') == t, n + 'во время разговора набег ждёт'); await ev('Talk.leave()')
        await ev("(() => { const b = document.querySelector('#alarm .ku-btn'); window.same_ = b; raid.R.t = -7.5; alarm(); window.small_ = document.querySelector('#alarm small').textContent; raid.R.t = -3.5; alarm(); })()"); check(await ev("same_ && same_ === document.querySelector('#alarm .ku-btn') && small_ !== document.querySelector('#alarm small').textContent"), n + 'отсчёт идёт, а кнопка под пальцем та же')
        await ev("raid.R.go_ = raid.R.step; raid.R.step = () => {}")              # дальше набег идёт только по шагам теста, а не по часам компьютера
        await ev("raid.R.t = -.05; raid.R.go_(.1); for (const f of raid.R.foes) { f.wait = 0; f.way = []; f.x = pen_.x + 4; f.z = pen_.z + 3; } for (let i = 0; i < 400 && !raid.led.length; i++) raid.R.go_(.05)"); check(await ev('pen_.n < 2 && raid.led.length > 0'), n + 'барымтач уводит животное', await ev('[pen_.n, raid.led.length]')); k = await ev("(s => JSON.parse(JSON.stringify(s)).raid.gone.length + S.objs.find(o => o === pen_).n)(raidSave())"); check(k == 2, n + 'закрыли игру посреди угона — скот не пропал', k)
        await ev("syncAgents(); const f0 = raid.led[0].by; farmer.x = f0.x + 3; farmer.z = f0.z; f0.way = [[f0.x - 40, f0.z]]; for (const f of raid.R.foes) f.way = f0.way.slice(); raidHit(f0)"); check(await ev('raid.R.aim && raid.R.aim.loot !== undefined'), n + 'нажатие на врага — герой целится'); await shot('fight'); await ev("for (let i = 0; i < 6; i++) { raid.R.cd = 0; raid.R.hit(raid.led[0] ? raid.led[0].by : raid.R.foes[0], 1, 'hero'); }"); check(await ev('pen_.n') >= 1, n + 'отбитое животное дома')
        await f.click('#alarm [data-go="auto"]') if await f.locator('#alarm [data-go="auto"]').is_visible() else None; m = await ev('S.coins'); await ev("for (const f of raid.R.foes) { if (f.loot) { raid.R.hit(f, 9, 'hero'); } } raid.R.wave = raid.R.waves.length; for (const f of raid.R.foes) if (f.h > 0) raid.R.hit(f, 9, 'hero'); for (const f of raid.R.foes) { f.t = 9; f.way = []; } raid.R.go_(.2); raid.R.step = raid.R.go_"); await f.wait_for_function('!raid', timeout=9000); check(await ev('S.coins') > m and await ev('pen_.n') == 2 and await ev('S.st.raids') == 1, n + 'набег отбит: награда и весь скот на месте', await ev('[S.coins, pen_.n, S.st.raids]')); await ev('close()')
        await ev("settings()"); await f.locator('#set-peace').evaluate('e => e.click()'); check(await ev('S.raid.off === 1 && !F.raidDue()'), n + '«Мирная жизнь» выключает набеги'); await f.locator('#set-peace').evaluate('e => e.click()'); await f.locator('#set-raid [data-v="2"]').evaluate('e => e.click()'); check(await ev('S.raid.lv') == 2, n + 'сила набегов выбирается'); await f.locator('#set-raid').scroll_into_view_if_needed(); await shot('set'); await ev("ov('ov-set', false)")
        # ── буря, той, сезоны, постройки дозора
        await ev("F.makeStorm(); raidTick()"); await pg.wait_for_timeout(300); await shot('storm'); await f.click('#alarm [data-go="tie"]'); check(await ev("Plan.jobs.filter(j => j.t === 'tie').length") == await ev('S.storm.ids.length'), n + '«Закрепить всё» — дела в очереди'); await f.wait_for_function('S.storm.ok.length > 0', timeout=20000); await ev('Plan.load([]); S.clock = S.storm.end; raidTick()'); check(await ev('S.storm === null'), n + 'буря прошла')
        await ev("F.makeToi(); S.inv = Object.assign({}, S.toi.need); raidTick()"); await pg.wait_for_timeout(300); await f.click('#alarm [data-go="toi"]'); check(await ev('S.st.toi === 1 && guests.length === 7'), n + 'той начался, гости собрались'); await ev("cam.x = guests[0].c[0]; cam.z = guests[0].c[1]; clampCam()"); await shot('toi'); await ev('S.clock = S.toi.on; raidTick()'); check(await ev('!guests.length'), n + 'той закончился')
        await ev("for (const k of ['tower', 'kennel', 'camp', 'stake', 'stake']) put_(k); S.inv.bread = 9; F.feedMen(); touch(); changed(); raidTick()"); await pg.wait_for_timeout(300); check(await ev('guards.length') == 3, n + 'тобет и два джигита на посту', await ev('guards.length'))
        for v, d in (('2d', 9), ('iso', 6), ('3d', 9)) if w in (390, 1280) else ():
            await ev(f"applyView('{v}'); S.clock = {d} * DAY + 11 * MIN; sea = [0, 0, -1, 1][F.season()]; const o = S.objs.find(o => o.k === 'tower'); cam.x = o.x + 1; cam.z = o.z + 2; if (cam.mode === '3d') cam.dist = 14; clampCam()"); await pg.wait_for_timeout(1500); check(await ev('cam.mode') == v, n + 'вид работает: ' + v); await shot('look-' + v)
        if w == 1280:
            await ev("setWalk(true); raidStart('wolves'); raid.R.t = -.01; raid.R.step(.1); const f1 = raid.R.foes[0]; f1.wait = 0; f1.way = [[f1.x, f1.z]]; f1.st = 'come'; const d1 = [-Math.sin(cam.yaw), -Math.cos(cam.yaw)]; f1.x = farmer.x + d1[0] * 5; f1.z = farmer.z + d1[1] * 5; f1.way = [[f1.x + .01, f1.z]]; f1.st = 'work'; f1.need = 99; f1.to = S.objs.find(o => o.n); syncAgents(); cam.pitch = .15"); await pg.wait_for_timeout(1500); check(await ev("petted() && petted().beast.foe === 1"), n + 'от лица фермера враг под прицелом', await ev('petted()')); h = await ev('raid.R.foes[0].h'); await ev('wk.tgt = petted(); perform(wk.tgt)'); await pg.wait_for_timeout(300); check(await ev('raid.R.foes[0].h') < h, n + 'выстрел от лица фермера'); await shot('walk'); await ev('raidReset(); setWalk(false)')
        check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def t_farm_tale(b, sizes=((1280, 800),)):
    """Облёт при входе, сказание, поездка верхом, животные, волк, состязания."""
    for size in sizes:
        c = await context(b, size); pg = await home(c); await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true })"); f = await launch(pg, 'farm'); ev = f.evaluate; await pg.wait_for_timeout(500); n = f'Сказание {size[0]}: '
        raw = await ev("JSON.stringify([S.coins, S.objs.length, S.xp, S.tale])"); await f.click('#btn-play'); await pg.wait_for_timeout(900)
        check(await ev("Intro.on && !playing && S.objs.length > 100 && $('cine').offsetHeight > 0"), n + 'облёт показывает большой айыл'); await ev('save()'); check(await ev("!localStorage.farm_save || JSON.parse(localStorage.farm_save).s.objs.length < 60"), n + 'образец не попадает в сохранение')
        await f.click('#cine-x'); await f.wait_for_function('!Intro.on && playing', timeout=25000); check(await ev("JSON.stringify([S.coins, S.objs.length, S.xp, S.tale])") == raw, n + 'после облёта — своя ферма'); check(await ev('cfg.film'), n + 'облёт запомнен')
        await f.wait_for_function("!$('coach').hidden", timeout=15000); await f.click('#coach-x'); check(await ev("$('coach').hidden && !$('tale-b').hidden"), n + 'подсказка закрывается, полоска сказания видна')
        await f.click('#tale-b'); await pg.wait_for_timeout(300); check('Дым над долиной' in await f.inner_text('#p-body'), n + 'окно сказания'); await f.click('[data-a=talego]'); await f.wait_for_function('Talk.on', timeout=30000); check(await ev("Math.hypot(farmer.x - NPCS.bakai.x, farmer.z - NPCS.bakai.z)") < 2.2, n + 'фермер сам подошёл к Бакаю')
        for _ in range(16):
            if not await ev('Talk.on'): break
            if await f.locator('#talk-a button').count(): await f.locator('#talk-a button').first.click()
            else: await f.click('#talk-go')
            await pg.wait_for_timeout(120)
        check(await ev("!Talk.on && S.tale.s === 1 && F.hearts('bakai') >= 1"), n + 'разговор с выбором двигает сказание', await ev('JSON.stringify([S.tale, S.npc])'))
        # конь сам довозит до дальнего места
        await ev("hideCoach(); HINTS.forEach(h => S.st.seen['h_' + h.k] = 1); S.pets.horse = mkPet('horse'); S.xp = xpAt[9]; S.barn = 9; F.ev.length = 0; lvlQ.length = 0; sync()"); await f.click('#btn-map'); await pg.wait_for_timeout(300); check(await f.locator('.pin').count() == 9, n + 'на карте восемь мест и дом'); await f.click('[data-a="place:kol"]'); await f.click('[data-a="travel:kol"]')
        await f.wait_for_function('farmer.ride', timeout=20000); check(True, n + 'конь прискакал сам'); await f.wait_for_function("panel && panel.p === 'kol'", timeout=40000); check(await ev("!farmer.ride && S.st.seen.kol === 1"), n + 'доехал до озера и слез')
        # рыбалка: подсечь и вытянуть, держа по шкале
        await f.click('[data-a=fish]'); await pg.wait_for_timeout(200); r = await ev("""(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), a = S.st.fish; for (let i = 0; i < 1500 && Mini.on; i++) { const g = Mini.g; if (g.st === 'wait') g.bite = Math.min(g.bite, g.t + .1); if (g.st === 'bite') { Mini.down(5, 5); Mini.up(); } if (g.st === 'reel') g.ten < .6 ? Mini.hold = true : g.ten > .75 && (Mini.hold = false); Mini.step(1 / 30); if (i % 100 === 0) await w(1); } return [S.st.fish - a, Mini.on]; })()"""); check(r[0] > 0 and not r[1], n + 'форель поймана', r)
        check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def t_farm_life(b, sizes=((1280, 800),)):
    """Состязания, забота о животных, выпас, волк, дороги до всех мест, сохранение."""
    for size in sizes:
        c = await context(b, size); pg = await home(c); await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true, intro: false })"); f = await launch(pg, 'farm'); ev = f.evaluate; await pg.wait_for_timeout(500); n = f'Животные {size[0]}: '; await f.click('#btn-play'); await pg.wait_for_timeout(500)
        await ev("hideCoach(); HINTS.forEach(h => S.st.seen['h_' + h.k] = 1); S.pets.horse = mkPet('horse'); S.xp = xpAt[9]; S.barn = 9; F.ev.length = 0; lvlQ.length = 0; sync()")
        await ev("close(); farmer.x = 10.5; farmer.z = 46"); await ev('Mini.race()'); r = await ev("""(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 6 && Mini.g.go < .1; i++) await w(1); Mini.g.go = 0; for (let i = 0; i < 6000 && Mini.on && !Mini.g.place; i++) { const g = Mini.g; Mini.hold = !Mini.at(g.me.s, 0).bend && g.me.st > .06; Mini.step(1 / 30); if (i % 200 === 0) await w(1); } const p = Mini.g && Mini.g.place; for (let i = 0; i < 200 && Mini.on; i++) Mini.step(.05); return [p, S.st.races, Mini.on, farmer.ride]; })()"""); check(r[0] in (1, 2, 3) and r[1] == 1 and not r[2] and not r[3], n + 'скачки пройдены', r)
        await ev('Mini.jamby()'); await pg.wait_for_timeout(300); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200); check(not await ev('Mini.on'), n + 'из состязания можно выйти')
        # животные: забота делом фермера, имя, выпас, волк
        await ev("Object.assign(farmer, { x: 12, z: 11 }); S.clock = 9 * MIN; S.coins = 9e3; S.land.fill(1); { let i = [...Array(576).keys()].find(i => F.fits('coop', i % 24, i / 24 | 0)); const o = F.build('coop', i % 24, i / 24 | 0).o; F.buyAnimal(o); F.buyAnimal(o); } changed(); lvlQ.length = 0; document.querySelectorAll('.ku-overlay.open').forEach(e => e.classList.remove('open')); window.co_ = S.objs.find(o => o.k === 'coop'); open({ t: 'obj', id: co_.id })"); await pg.wait_for_timeout(400)
        check(await f.locator('.herd button').count() == 2, n + 'в загоне два имени'); await f.locator('.herd button').first.click(); await f.wait_for_function("panel && panel.t === 'beast'", timeout=20000); await f.click('[data-a*=":pet"]'); await f.wait_for_function('S.st.care > 0', timeout=15000); check(await ev('co_.a[0].l') == 4, n + 'курица поглажена')
        await f.click('[data-a^="rename:"]'); await f.fill('#name-i', 'Айпери'); await f.click('#name-ok'); await pg.wait_for_timeout(200); check(await f.inner_text('#p-title') == 'Айпери', n + 'имя сменилось'); await ev("co_.f = 0; close(); Plan.now({ t: 'graze', o: co_ })"); await f.wait_for_function('co_.g > 0', timeout=20000); check(True, n + 'куры ушли на луг')
        r = await ev("(() => { const T = document.querySelector('.ku-overlay.open'); S.clock = 22 * MIN; co_.f = 0; delete co_.g; S.wolf = -1; const d = F.wolfDue; F.wolfDue = () => true; wolfCd = 0; for (let i = 0; i < 9 && !wolf; i++) { wolfCd = 0; wolfTick(); } F.wolfDue = d; return !!wolf; })()"); check(r, n + 'волк пришёл'); await ev("chaseWolf(true)"); check(await ev("wolf.st === 'flee' && S.st.wolves === 1"), n + 'волк прогнан')
        r = await ev("Object.keys(PLACES).map(p => { const q = SPOT(p), r = route({ t: 'go', x: q.x, z: q.z, s: 0, p }, { x: 12.5, z: 14.5 }), e = r.p[r.p.length - 1]; return [p, r.ok, Math.hypot(e[0] - q.x, e[1] - q.z).toFixed(1)]; }).filter(a => !a[1] || a[2] > 3)"); check(not r, n + 'до всех мест есть дорога', r)
        r = await ev("Object.keys(NPCS).filter(id => { const n = NPCS[id], r = route({ t: 'talk', npc: id, x: n.x, z: n.z, s: 0 }, { x: 12.5, z: 14.5 }); return !r.ok; })"); check(not r, n + 'до каждого жителя можно дойти', r)
        await ev('save()'); s_ = await ev('JSON.stringify([S.tale, S.pets, S.st.seen])'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400); f = await launch(pg, 'farm'); await pg.wait_for_timeout(500); check(await f.evaluate('JSON.stringify([S.tale, S.pets, S.st.seen])') == s_, n + 'сказание и животные сохранились', (s_, await f.evaluate('JSON.stringify([S.tale, S.pets, S.st.seen])'))); check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def t_farm_tale_ph(b): await t_farm_tale(b, ((390, 844),))
async def t_farm_life_ph(b): await t_farm_life(b, ((390, 844),))


async def t_farm_back(b):
    """«Назад» телефона в Ферме: по одному шагу до главного экрана, ферма сохранена; листва рисуется и на WebGL 1."""
    c = await context(b); pg = await home(c); await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true })"); f = await launch(pg, 'farm'); ev = f.evaluate; await pg.wait_for_timeout(500)
    st = "[Intro.on, Talk.on, !!Mini.on, playing, (anyOv() || {}).id || '-', !!panel, !!tool, cam.walk].map(v => v === true ? 1 : v || 0).join()"
    async def steps(n):
        r = []
        for _ in range(n): r.append(('' if await ev('kuBack()') else '!') + await ev(st)); await pg.wait_for_timeout(80)
        return r
    check(await ev('kuBack()') is False, 'Ферма, «Назад»: на главном экране закрывать нечего')
    await f.click('#btn-play'); await pg.wait_for_timeout(600); check(await ev('Intro.on'), 'Ферма, «Назад»: идёт облёт'); await steps(2); await pg.wait_for_timeout(200); check(not await ev('Intro.on') and await ev('playing'), 'Ферма, «Назад»: облёт пропущен, ферма открыта')
    tail = ['0,0,0,1,ov-pause,0,0,0', '0,0,0,0,-,0,0,0', '!0,0,0,0,-,0,0,0']; top = '0,0,0,1,-,0,0,0'
    for name, js, first in (('окно', "open({ t: 'shop' })", [top]), ('стройка', "setTool({ t: 'build', k: 'path' })", [top]), ('прогулка', 'setWalk(true)', [top]), ('окно на прогулке', "setWalk(true); open({ t: 'shop' })", ['0,0,0,1,-,0,0,1', top]), ('состязание', 'Mini.jamby()', [top]), ('настройки', 'settings()', [top]), ('новый уровень', "ov('ov-level', true)", [top]),
                            ('разговор с ответами', "Talk.open([['bakai', 'а'], ['bakai', 'б'], ['bakai', 'в']], [['да', 'ок', 1], ['нет', 'ну', 1]], () => {})", ['0,1,0,1,-,0,0,0', top])):
        await ev("if (!playing) enter(); Talk.end(); if (coach) hideCoach(); HINTS.forEach(h => { S.st.seen['h_' + h.k] = 1; }); lvlQ.length = 0; document.querySelectorAll('.ku-overlay.open').forEach(e => e.classList.remove('open')); " + js); await pg.wait_for_timeout(150)
        r = await steps(len(first) + 3); check(r == first + tail, f'Ферма, «Назад»: {name} — по шагу до главного экрана', r)
    s = await ev("[JSON.parse(localStorage.farm_save).s.coins, S.coins]"); check(s[0] is not None and s[0] == s[1], 'Ферма, «Назад»: ферма сохранена', s)
    await c.close()


async def t_farm_play(b):
    async def pt(f, x, z): return await f.evaluate(f"project({x}, 0, {z})")
    c = await context(b); pg = await home(c); await pg.evaluate("localStorage.farm_settings = JSON.stringify({ low: true, intro: false })"); f = await launch(pg, 'farm'); await pg.wait_for_timeout(500); await f.click('#btn-play'); await pg.wait_for_timeout(400)
    touch = await c.new_cdp_session(pg)
    async def swipe(a, z):
        ev = lambda t, p: touch.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [{'x': p[0], 'y': p[1]}] if p else []})
        await ev('touchStart', a)
        for i in range(1, 9): await ev('touchMove', (a[0] + (z[0] - a[0]) * i / 8, a[1] + (z[1] - a[1]) * i / 8))
        await ev('touchEnd', None)
    for i, view in enumerate(('3d', 'iso', '2d')):                    # собрать и посадить одним движением в каждом виде
        await f.evaluate(f"applyView('{view}'); Object.assign(cam, {{ x: 10.5, z: 12.5 }}); setTool(null); close()"); await pg.wait_for_timeout(300)
        if i: await f.evaluate("S.objs.filter(o => o.k === 'bed' && o.z === 12).forEach(o => { o.c = 'wheat'; o.s = 0; o.e = S.clock; }); changed()"); await pg.wait_for_timeout(200)
        await f.evaluate("S.inv.wheat = 4"); await swipe(await pt(f, 9.5, 12.5), await pt(f, 11.5, 12.5)); await farm_idle(f)
        check(await f.evaluate("S.inv.wheat") == 10, f'Ферма {view}: три грядки собраны одним движением', await f.evaluate("S.inv.wheat"))
        p = await pt(f, 10.5, 12.5); await f.evaluate('for (const a of agents) if (a.x > 5 && a.x < 16 && a.z > 7 && a.z < 18) { a.x = 2; a.z = 2; a.tx = 2; a.tz = 2; }'); await pg.touchscreen.tap(*p); await pg.wait_for_timeout(500); check('посадить' in (await f.inner_text('#p-title')).lower(), f'Ферма {view}: нажатие на пустую грядку открывает семена', await f.evaluate('panel'))
        await f.click('[data-a="seed:wheat"]'); await pg.wait_for_timeout(200); await swipe(await pt(f, 9.5, 12.5), await pt(f, 11.5, 12.5)); await farm_idle(f)
        check(await f.evaluate("S.objs.filter(o => o.z === 12 && o.c === 'wheat').length") == 3, f'Ферма {view}: три грядки засеяны'); await f.click('#tool-x')
        x = await f.evaluate('[cam.x, cam.z]'); await swipe((200, 640), (120, 560)); y = await f.evaluate('[cam.x, cam.z]'); check(x != y, f'Ферма {view}: палец двигает ферму')
    # прогулка: джойстик, сбор на ходу, взгляд, стены, река, стройка, клавиши
    await f.evaluate("applyView('3d'); S.objs.filter(o => o.k === 'bed').forEach(o => { o.c = null; }); S.objs.filter(o => o.k === 'bed' && o.z === 12).forEach(o => { o.c = 'wheat'; o.s = 0; o.e = S.clock; }); S.inv.wheat = 4; changed()"); await f.click('#btn-walk')
    await f.evaluate("Object.assign(farmer, { x: 8.6, z: 12.5, ry: 0 }); cam.yaw = -Math.PI / 2"); await pg.wait_for_timeout(300)
    j = await f.locator('#joy').bounding_box(); jx, jy = j['x'] + j['width'] / 2, j['y'] + j['height'] / 2; g = await f.locator('#btn-act').bounding_box(); check(await f.inner_text('#act-t') == 'Собрать', 'Прогулка: кнопка предлагает собрать')
    pts = lambda *p: [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(p)]; at = (g['x'] + g['width'] / 2, g['y'] + g['height'] / 2)
    await touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': pts((jx, jy))}); await touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': pts((jx, jy - 30))}); await touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': pts((jx, jy - 30), at)})
    for _ in range(40):
        await pg.wait_for_timeout(150)
        if await f.evaluate('farmer.x') > 11: break
    await touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(400); x = await f.evaluate('farmer.x'); check(x > 11, 'Прогулка: джойстик ведёт фермера', x); check(await f.evaluate('S.inv.wheat') == 10, 'Прогулка: держишь кнопку — собираешь на ходу', await f.evaluate('S.inv.wheat')); check(await f.evaluate('!wk.jx && !wk.jy && !wk.act'), 'Прогулка: отпустил — стоит')
    y = await f.evaluate('[cam.yaw, wk.pitch]'); await swipe((200, 300), (280, 340)); check(await f.evaluate('[cam.yaw, wk.pitch]') != y, 'Прогулка: палец поворачивает взгляд'); await f.click('#btn-eye'); await pg.wait_for_timeout(200); check(await f.evaluate('walkFirst() && Math.abs(eye[0] - farmer.x) < .01'), 'Прогулка: вид глазами фермера'); await f.click('#btn-eye')
    r = await f.evaluate('''(() => { const go = (x, z, yaw, n = 400) => { Object.assign(farmer, { x, z }); cam.yaw = yaw; wk.vx = wk.vz = 0; wk.keys.add('KeyW'); wk.keys.add('ShiftLeft'); for (let i = 0; i < n; i++) walkStep(1 / 30); wk.keys.clear(); wk.vx = wk.vz = 0; return [farmer.x, farmer.z]; }; const h = S.objs.find(o => o.k === 'house'), s = KINDS.house.s, a = go(h.x + s / 2, h.z + s + 1, 0, 60), b = go(23.5, 22.3, -Math.PI / 2), c = go(24, 26, -Math.PI / 2, 130); return [a[1] >= h.z + s, b[0] < RIVER(b[1]) - 2, c[0] > RIVER(26) + 2, (go(24, 26, -Math.PI / 2, 900), inValley(farmer.x, farmer.z) && !wetAt(farmer.x, farmer.z))]; })()'''); check(r == [True] * 4, 'Прогулка: стена, река, мост и край долины', r)
    await f.evaluate("Object.assign(farmer, { x: 12, z: 16.6 }); cam.yaw = Math.PI; wk.pitch = .3; S.coins = 5000; S.xp = xpAt[12]; S.land.fill(1); touch(); setTool({ t: 'build', k: 'coop' })"); await pg.wait_for_timeout(300); a = await f.evaluate('[ghost.x, ghost.z]'); await f.evaluate('farmer.z += 2'); await pg.wait_for_timeout(300); check(await f.evaluate('[ghost.x, ghost.z]') != a, 'Прогулка: постройка идёт перед фермером'); await f.evaluate("setTool(null); lvlQ.length = 0; document.querySelectorAll('.ku-overlay.open').forEach(o => o.classList.remove('open'))")
    await f.evaluate("farmer.x = 12.5; farmer.z = 14.5; cam.yaw = 0; document.activeElement.blur()"); x = await f.evaluate('farmer.z'); await f.locator('body').press('KeyF'); check(not await f.evaluate('cam.walk'), 'Прогулка: F выключает'); await f.locator('body').press('KeyF'); await pg.keyboard.down('KeyS'); await pg.wait_for_timeout(700); await pg.keyboard.up('KeyS'); check(await f.evaluate('farmer.z') > x, 'Прогулка: WASD', await f.evaluate('farmer.z')); await f.evaluate("applyView('2d')"); check(await f.evaluate('!cam.walk && $("btn-walk").hidden && farmer.z < 24'), 'Прогулка: в 2D выключается')
    # стройка: магазин → место → готово; перенос
    await f.evaluate("applyView('iso'); S.xp = xpAt[12]; S.coins = 50000; lvlQ.length = 0; changed()"); await pg.wait_for_timeout(300)
    await f.evaluate("document.querySelectorAll('.ku-overlay.open').forEach(o => o.classList.remove('open'))")
    await f.click('#dock-shop'); await f.click('[data-a="tab:animal"]', timeout=20000); await f.click('[data-a="buy:coop"]'); await pg.wait_for_timeout(200)
    check(await f.evaluate('!!ghost && ghost.ok'), 'Ферма: для курятника найдено место'); await f.click('#tool-ok'); await farm_idle(f); await pg.wait_for_timeout(400)
    check(await f.evaluate("F.count('coop')") == 1 and await f.inner_text('#p-title') == 'Курятник', 'Ферма: курятник построен'); await f.click('[data-a^="animal:"]'); await f.click('[data-a^="feed:"]'); await pg.wait_for_timeout(300); await farm_idle(f)
    check(await f.evaluate("(o => o.n === 1 && o.f === 1)(S.objs.find(o => o.k === 'coop'))") and await f.evaluate("agents.filter(a => a.k === 'hen').length") == 1, 'Ферма: курица гуляет и накормлена')
    await f.evaluate("S.clock += 3 * MIN"); await pg.wait_for_timeout(500); await f.click('[data-a^="take:"]'); await farm_idle(f); check(await f.evaluate("S.inv.egg") == 1, 'Ферма: яйцо собрано')
    r = await f.evaluate("(() => { const o = S.objs.find(o => o.k === 'coop'); A.move(o.id); ghost.x = 7; ghost.z = 7; checkGhost(); const bad = ghost.ok; spotGhost(); checkGhost(); const ok = ghost.ok; placeGhost(); return [bad, ok, tool]; })()"); check(r == [False, True, None], 'Ферма: на дом поставить нельзя, рядом можно', r)
    # продажа и заказ
    await f.evaluate("S.inv.wheat = 30; S.orders[0] = { who: 1, need: { wheat: 5 }, coins: 40, xp: 4 }; open({ t: 'orders' })"); m = await f.evaluate('S.coins'); await f.click('[data-a="fill:0"]'); check(await f.evaluate('S.coins') >= m + 40 and await f.evaluate('S.inv.wheat') == 25, 'Ферма: заказ выполнен')
    await f.click('[data-p="market"]'); await f.click('[data-a="pick:wheat"]', timeout=20000); await f.click('#deal'); check(await f.evaluate('S.inv.wheat || 0') == 0, 'Ферма: партия продана')
    # все модели строятся, уровень, день / ночь / дождь — без ошибок в трёх видах
    await f.evaluate("S.land.fill(1); touch(); S.xp = xpAt[30]; S.tale.c = TALE.length; S.coins = 1e7; for (const k in KINDS) if (!KINDS[k].fixed) for (let i = 0; i < 576; i++) if (F.build(k, i % 24, i / 24 | 0).ok) break; changed()")
    await f.evaluate("document.querySelectorAll('.ku-overlay.open').forEach(o => o.classList.remove('open')); close()")
    check(await f.evaluate("Object.keys(KINDS).every(k => F.count(k))"), 'Ферма: построить можно всё')
    for view in ('3d', 'iso', '2d'):
        for t in (12, 22, 5): await f.evaluate(f"applyView('{view}'); S.clock = (Math.floor(S.clock / MIN / 24) * 24 + 24 + {t}) * MIN; changed()"); await pg.wait_for_timeout(250)
    # сохранение и рост без игры
    await f.evaluate("S.objs.filter(o => o.k === 'bed').forEach(o => { o.c = 'corn'; o.s = S.clock; o.e = S.clock + 60000; o.w = 1; }); setTool(null); save()"); n0 = await f.evaluate('S.objs.length'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(600)
    await pg.evaluate("(() => { const d = JSON.parse(localStorage.farm_save); d.at -= 36e5; localStorage.farm_save = JSON.stringify(d); })()"); f = await launch(pg, 'farm'); await pg.wait_for_timeout(400)
    check(await f.evaluate("S.objs.length") == n0 and await f.evaluate("S.objs.filter(o => o.k === 'bed').every(o => F.ready(o))"), 'Ферма: сохранилась и выросла без игры'); check('Продолжить' in await f.inner_text('#play-t'), 'Ферма: в меню «Продолжить»')
    await f.click('#btn-play'); check(await f.locator('#ov-away.open').count() == 1, 'Ферма: рассказывает, сколько созрело'); await f.click('#away-ok'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500)
    await pg.evaluate("localStorage.farm_save = '{сломано'"); f = await launch(pg, 'farm'); await pg.wait_for_timeout(300); check(await f.evaluate("S.coins === 60 && localStorage.farm_save_bad === '{сломано'"), 'Ферма: испорченное сохранение отложено, игра открылась')
    # без WebGL — рисованный 2D
    await f.evaluate("gl = null; glDead = true; applyView('3d')"); await pg.wait_for_timeout(200); check(await f.evaluate('cam.mode') == '2d', 'Ферма: без WebGL включается 2D')
    check(not pg.errs, 'Ферма: без ошибок', pg.errs); await c.close()


async def t_offline(b, stop):
    c = await context(b, sw='allow'); pg = await home(c)
    for _ in range(60):
        n = await pg.evaluate("(async () => { const k = await caches.keys(); return k.length ? (await (await caches.open(k[0])).keys()).map(r => r.url) : []; })()")
        if any('shoulder_rehab_p4' in u for u in n): break
        await pg.wait_for_timeout(500)
    check(any('react-dom' in u for u in n) and any('shoulder_rehab_p4' in u for u in n), 'Офлайн: библиотеки и программы в кэше', len(n))
    stop()
    await pg.reload(); await ready(pg)
    for app in ('tetris', 'kucraft', 'tpb', 'trainer'):
        f = await launch(pg, app); await pg.wait_for_timeout(900)
        check(await f.evaluate("document.body.innerText.trim().length") > 20 and 'Нет подключения' not in await f.evaluate('document.body.innerText'), f'Офлайн: {app} открывается')
        if app == 'trainer': await pg.wait_for_timeout(2500); check(await f.evaluate('workoutsData.length') > 1, 'Офлайн: в Тренере все программы', await f.evaluate('workoutsData.length'))
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300)
    f = await launch(pg, 'dictionary'); await f.wait_for_selector('[data-lang=en]', timeout=9000); await f.click('[data-lang=en]'); await f.wait_for_selector('[data-goal=it]'); await f.click('[data-goal=it]'); await f.wait_for_selector('.times'); check(await f.evaluate("window.__ev('B').units.length") == 38, 'Офлайн: «Студия языка» — уроки всех целей на месте')
    await f.evaluate("() => { const e = __ev; e('S').on = true; e(\"go('words')\"); document.querySelector('[data-wt=own]').click(); }"); check(await f.locator('#o-add').is_visible(), 'Офлайн: «Мои слова» открываются')
    await c.close()


# «Назад» внутри игр: кнопки меню, открывающие окна | как начать партию (щелчки; $ — выражение в приложении)
BACK_APPS = {
    'kidschool': ('btn-album btn-play btn-parents', "$startParty('ttt',0)"),
    'rubezh': ('btn-play btn-loadout btn-settings btn-controls', 'btn-play btn-start'),
    '2048': ('btn-rules btn-stats btn-settings', 'btn-new'), 'fifteen': ('btn-rules btn-ach btn-settings', 'btn-new'),
    'blockblast': ('btn-levels btn-rules btn-settings', 'btn-classic'), 'mathcross': ('btn-rules btn-stats btn-settings', 'btn-classic'),
    'memory': ('btn-rules btn-history btn-settings', 'btn-classic'), 'minesweeper': ('btn-rules btn-custom btn-settings', 'btn-easy'),
    'watersort': ('btn-levels btn-rules btn-free btn-settings', 'btn-campaign'), 'wordle': ('btn-rules btn-stats btn-settings', 'btn-free'),
    'snakepuzzle': ('btn-levels btn-skins btn-rules btn-settings', 'btn-play'), 'basketball': ('btn-rules btn-three btn-settings', 'btn-survival'),
    'bounce': ('btn-levels btn-rules btn-settings', 'btn-play'), 'breakout': ('btn-levels btn-rules btn-settings', 'btn-arcade'),
    'dino': ('btn-skins btn-rules btn-practice btn-settings', 'btn-classic'), 'flappy': ('btn-skins btn-train btn-rules btn-settings', 'btn-classic'),
    'pacman': ('btn-rules btn-stats btn-settings', 'btn-classic'), 'snake': ('btn-rules btn-classic btn-settings', 'btn-endless'),
    'sudoku': ('btn-new btn-camp btn-stats btn-rules btn-settings btn-duel', 'btn-new new-go'), 'tetris': ('btnRules btnAch btnSettings', 'btnPlayMarathon'),
    'billiard': ('btn-rules btn-settings btn-net', 'btn-train'), 'reversi': ('btn-rules btn-hist btn-settings btn-net', 'btn-hot'),
    'tictac': ('btn-rules btn-stats btn-settings btn-net', 'btn-2p'), 'wallrush': ('btn-rules btn-net', 'btn-2p'), 'battleship': ('btn-rules btn-settings btn-net', 'btn-ai p-rand p-ok'), 'durak': ('btn-rules btn-settings btn-net', 'btn-ai'), 'chess': ('btn-learn btn-tasks btn-past btn-ai', 'btn-ai btn-start'), 'spider': ('btn-rules btn-settings', 'btn-new'),
}
# что сейчас на экране: крупные видимые блоки
BACK_SEEN = """() => [...document.querySelectorAll('body [id], .ku-dialog, .kn-ov')].filter(e => { const r = e.getBoundingClientRect();
  return r.width > innerWidth * .4 && r.height > innerHeight * .3 && r.right > 5 && r.left < innerWidth - 5 && r.bottom > 5 && r.top < innerHeight - 5 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); }).map(e => e.id || e.className).sort().join()"""


async def back_apps(b):
    """Кнопка «Назад» телефона внутри платформы: приложения с формами, КуКрафт и мелкие особенности игр."""
    if want('dictionary'): await t_back_words()
    c = await context(b); pg = await home(c); await register(pg)
    async def press(n=1):
        for _ in range(n): await pg.go_back(); await pg.wait_for_timeout(350)
    opened = lambda: pg.evaluate('appOpen()')
    async def leave(tag, f, most=8):
        n = 0
        while await opened() and n < 9: await press(); n += 1
        check(n <= most, tag + 'закрывается', n)
    if want('wallrush'):
        f = await launch(pg, 'wallrush'); await f.click('#btn-1p'); await press(); ok = await f.evaluate("getComputedStyle(document.getElementById('diff-btns')).display === 'none'"); check(ok and await opened(), 'Назад, wallrush: выбор сложности — обратно в меню'); await leave('Назад, wallrush: ', f, 1)

    if want('dictionary'):
        tag = 'Назад, dictionary: '; f = await own_words(pg); view = lambda: f.evaluate('ui.view')
        await f.evaluate("navigate('settings')"); await f.evaluate("openUserMenu()"); await press(); check(await view() == 'settings' and not await f.locator('#modal-bg.show').count(), tag + 'окно закрылось, раздел остался')
        await press(); check(await view() == 'home' and not await f.locator('#btn-back').is_visible(), tag + 'раздел → главный экран, стрелка в шапке убрана', await view())
        await f.evaluate("navigate('words')"); await f.evaluate("openSessionConfig('cards')"); await press(); check(await view() == 'words', tag + 'настройка карточек закрылась', await view())
        await f.evaluate("navigate('cards')"); await pg.wait_for_timeout(200); await press(); check(await view() in ('words', 'home'), tag + 'из карточек — назад', await view()); await press(); check(await view() == 'home', tag + 'и на главный', await view())
        await f.fill('#search-input', 'хлеб'); await press(); check(await f.input_value('#search-input') == '' and await opened(), tag + 'поиск очищен'); await leave(tag, f, 2)

    if want('marketplace'):
        tag = 'Назад, marketplace: '; f = await launch(pg, 'marketplace'); await f.wait_for_function('cloudMode && !!currentUser', timeout=8000)
        await f.evaluate("p => commit('market_save_profile', {p})", {'name': 'Склад', 'role': 'seller', 'email': 's@x.kg', 'phone': '+996700000001', 'emailVerified': True, 'verified': 2}); await f.evaluate('enterPlatform()'); tab = lambda: f.evaluate('currentTab')
        await f.evaluate("switchTab('products')"); await f.evaluate('openProductForm()'); check(await tab() == 'product-form', tag + 'форма открыта', await tab()); await press(); check(await tab() == 'products', tag + 'форма → товары', await tab())
        await press(); check(await tab() == 'dashboard' and await opened(), tag + 'вкладка → главная вкладка', await tab()); await leave(tag, f, 1)

    if want('tpb'):
        tag = 'Назад, tpb: '; f = await launch(pg, 'tpb'); await pg.wait_for_timeout(600); shown = lambda: f.evaluate("() => { document.activeElement.blur(); return !!document.querySelector('.cms-head') + '|' + [...document.querySelectorAll('.mobile-nav-btn.active')].map(e => e.innerText.trim()).join() }")
        first = await shown(); nav = f.locator('.mobile-nav-btn'); await nav.nth(0).click(); menu = await shown(); await press(); check(menu != first and await shown() == first, tag + 'список закрывается', [first, menu, await shown()])
        await nav.nth(3).click(); idx = await shown(); await press(); check(idx != first and await shown() == first, tag + 'индексы → редактор', [idx, await shown()])
        await nav.nth(0).click(); await pg.wait_for_timeout(300); await f.get_by_role('button', name='Создать', exact=True).first.click(); await nav.nth(2).click(); await f.get_by_text('Изменить', exact=True).last.click(); await press(); a = await f.locator('.json-ta').count()
        await press(); q = await f.locator('.ku-dialog').count(); await press(); q2 = await f.locator('.ku-dialog').count(); check([a, q, q2] == [0, 1, 0] and await opened(), tag + 'JSON закрылся, о неприменённой правке — вопрос', [a, q, q2])
        await press(); await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(300); check(await f.evaluate('JSON.parse(localStorage.cms_programs).length') == 1, tag + 'программа осталась в списке'); await leave(tag, f, 1)

    if want('trainer'):
        tag = 'Назад, trainer: '; f = await launch(pg, 'trainer'); await pg.wait_for_timeout(1500)
        await f.click('#btn-menu'); await press(); check(not await f.locator('body.sidebar-open').count() and await opened(), tag + 'боковое меню закрылось')
        await f.click('#btn-select-program'); await pg.wait_for_timeout(300); n = 0
        while n < 4 and await opened() and await f.locator('.modal-backdrop.open').count(): await press(); n += 1
        check(0 < n < 3 and await opened(), tag + 'выбор программы закрылся', n)
        if not await f.evaluate('protocol.length'): await f.evaluate('loadProgram(0)'); await pg.wait_for_timeout(500)
        if await f.evaluate('protocol.length'):
            await f.click('#btn-main'); await pg.wait_for_timeout(1500); run = await f.evaluate('state.isRunning'); await press(); a = await f.evaluate('[state.isRunning, state.stepIdx < protocol.length]')
            check(run and a == [False, True] and await opened(), tag + 'тренировка → пауза', [run, a]); await press(); check(await f.locator('.ku-dialog').count() == 1, tag + 'с паузы — вопрос')
            await press(); check(not await f.locator('.ku-dialog').count() and await opened(), tag + '«Назад» на вопросе — остаться'); await press(); await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(300); check(await f.evaluate('state.stepIdx === 0 && !state.isRunning'), tag + 'закончил')
        else: check(False, tag + 'программа не выбрана')
        await leave(tag, f, 1)

    if want('kucraft'):
        tag = 'Назад, kucraft: '; f = await launch(pg, 'kucraft'); await pg.wait_for_timeout(500); await f.evaluate("document.getElementById('btnNew').click()"); await press(); check(not await f.evaluate("__ev('STACK.some(ovOpen)')") and await opened(), tag + 'окно нового мира закрылось')
        await new_world(pg, f); key = await f.evaluate(PUT); st = lambda: f.evaluate("__ev(\"[mode, running, tool, STACK.filter(ovOpen).join()].join('/')\")")
        await f.evaluate("__ev('openInv()')"); await press(); check(await st() == 'game/true/0/', tag + 'инвентарь → игра', await st())
        await f.evaluate("__ev('setTool(1)')"); await press(); check(await st() == 'game/true/0/', tag + 'выделение снято', await st())
        await press(); check(await st() == 'game/false/0/ovPause', tag + 'игра → пауза', await st())
        await f.evaluate("document.getElementById('pHelp').click()"); await press(); check(await st() == 'game/false/0/ovPause', tag + 'справка → пауза', await st())
        await press(); await pg.wait_for_timeout(1500); check((await st()).startswith('menu') and await opened(), tag + 'пауза → список миров', await st()); await leave(tag, f, 2)
        f = await launch(pg, 'kucraft'); await pg.wait_for_timeout(600); check(await f.evaluate(GET, key) == 3, tag + 'мир записан'); await leave(tag, f, 2)

    if want('2048'):
        # недоигранная партия остаётся после выхода «Назад»
        f = await launch(pg, '2048'); await leave('Назад, 2048: ', f) if await f.evaluate("!!document.querySelector('.ku-overlay.open')") else None
        if not await opened(): f = await launch(pg, '2048')
        await f.evaluate("document.getElementById('btn-new').click()"); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowDown'); await press(2); check(await opened() and await f.locator('#btn-continue').is_visible(), 'Назад, 2048: партия ждёт «Продолжить»'); await leave('Назад, 2048: ', f, 1)
    check(not pg.errs, 'Назад, приложения: без ошибок', pg.errs[:3]); await c.close()


async def t_back_words():
    sql("""insert into dict_categories (id,name,icon) values ('food','Еда','🍎') on conflict do nothing; insert into dict_languages (code,name) values ('ru','Русский'),('en','English') on conflict do nothing;
      insert into dict_words (category,lang_from,word_from,lang_to,word_to) values ('food','ru','Хлеб','en','Bread'),('food','ru','Сыр','en','Cheese')""")


async def back_net(b):
    """Партия по сети: «Назад» с паузы спрашивает и молча соперника не бросает."""
    cs = [await context(b) for _ in range(2)]; ps = [await home(c) for c in cs]
    for i, p in enumerate(ps): await register(p, f'Игрок{i + 1}')
    for app, ready in (('tictac', "typeof net !== 'undefined' && !!net"), ('wallrush', "typeof net !== 'undefined' && !!net"), ('reversi', "typeof net !== 'undefined' && !!net"), ('billiard', "typeof net !== 'undefined' && !!net"), ('sudoku', "typeof isDuelNet === 'function' && !!isDuelNet()")):
        if not want(app): continue
        tag = f'Назад по сети, {app}: '; fs = []
        for p in ps: await p.evaluate("go('online')"); await p.click(f'[data-quick={app}]'); await p.wait_for_timeout(1500)
        for p in ps:
            f = next(f for f in p.frames if f'/apps/{app}/' in f.url); fs.append(f); await f.wait_for_function(ready, timeout=20000)
        p, f = ps[0], fs[0]; await p.wait_for_timeout(1200)
        q = 0
        for _ in range(3):
            await p.go_back(); await p.wait_for_timeout(400)
            if await f.locator('.ku-dialog').count(): q = 1; break
        check(q and await f.evaluate(ready), tag + 'вопрос, партия идёт'); await p.go_back(); await p.wait_for_timeout(400); check(not await f.locator('.ku-dialog').count() and await f.evaluate(ready), tag + '«Назад» на вопросе — остаться')
        await p.go_back(); await p.wait_for_timeout(400); await f.locator('.ku-dialog .ku-btn').first.click(); await p.wait_for_timeout(700); check(not await f.evaluate(ready), tag + 'вышел')
        for x in ps: await x.evaluate('closeApp()')
        await p.wait_for_timeout(500)
    for p in ps: check(not p.errs, 'Назад по сети: без ошибок', p.errs[:3])
    for c in cs: await c.close()


async def t_back(b):
    """«Назад» в играх и приложениях: окно → партия → пауза → меню → закрыть, по шагу за нажатие. BACK_PART=1…4 — только часть."""
    part = int(os.environ.get('BACK_PART', 0))
    if part in (0, 4): await back_apps(b); await back_net(b)
    if part == 4: return
    names = list(BACK_APPS); names = [n for i, n in enumerate(names) if want(n) and (not part or i * 3 // len(names) == part - 1)]
    c = await context(b); pg = await c.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200]))
    back = lambda: pg.evaluate("KuArcade.back() || kuBack()")                # как делает платформа
    async def seen(): await pg.wait_for_timeout(380); return await pg.evaluate(BACK_SEEN)
    async def act(q):
        if q[0] == '$': await pg.evaluate('c => { __ev(c) }', q[1:].replace('~', ' '))
        else: await pg.evaluate("id => document.getElementById(id).click()", q)
    async def out(tag):
        n = 0
        while n < 9 and await back() is not False: n += 1; await pg.wait_for_timeout(120)
        check(n <= 8, tag + 'до закрытия не больше восьми нажатий', n)
    for app in names:
        tag = f'«Назад», {app}: '; wins, start = BACK_APPS[app]; pg.errs.clear()
        try:
            await pg.goto(f'{URL}apps/{app}/index.html'); await pg.wait_for_function('!!window.kuBack', timeout=15000); await pg.wait_for_timeout(500)
            if app == 'kidschool': await pg.click('[data-age="0"]')                      # первый экран — возраст, меню после него
            await out(tag); menu = await seen(); check(await back() is False, tag + 'в главном меню — false')
            bad = []
            for w in wins.split():
                await act(w); o = await seen(); r = await back(); a = await seen()
                if o == menu or r is not True or a != menu: bad.append([w, o == menu, r, a])
            check(not bad, tag + 'окна закрываются по одному', bad)
            for q in start.split(): await act(q); await pg.wait_for_timeout(250)
            await pg.wait_for_timeout(900); game = await seen(); r = await back(); pause = await seen()
            check(game != menu and r is True and pause not in (game, menu), tag + 'из партии — пауза', [game, r, pause])
            sub = await pg.evaluate("() => { const e = [...document.querySelectorAll('[id]')].find(e => /^(p-rules|btn-p-rules|btn-pause-rules|btn-rules2|btnPauseRules)$/.test(e.id) && e.checkVisibility()); if (e) e.click(); return !!e; }")
            if sub: o = await seen(); r = await back(); a = await seen(); check(o != pause and r is True and a == pause, tag + 'правила с паузы — обратно на паузу', [o, r, a])
            r = await back(); a = await seen(); check(r is True and a == menu, tag + 'с паузы — в меню', [r, a])
            check(await back() is False, tag + 'дальше некуда')
            for q in start.split(): await act(q); await pg.wait_for_timeout(250)
            if await pg.evaluate("!!document.querySelector('.ku-dialog')"): await pg.locator('.ku-dialog .ku-btn').first.click()
            await out(tag + 'снова из партии — ')
        except Exception as e: check(False, tag + 'прерван', repr(e)[:300])
        check(not pg.errs, tag + 'без ошибок', pg.errs[:3])
    await c.close()


AI_KEY = 'sk-ant-api03-' + 'vydumannyj-klyuch-' * 3          # выдуманный


def ai_op(**o):
    d = dict(row=0, source_text='', type='expense', flow='none', date='2025-12-20', amount='100', currency='', wallet='', wallet_new='', wallet_to='', wallet_to_new='', item='', item_new='', kind='', kind_new='', party='', party_new='', month='', note='', unsure='')
    return {**d, **o}


async def ai_stub(c):
    """Вместо серверов Claude: очередь ответов и список запросов. Ответ — словарь разбора, (код, тип ошибки), строка stop_reason или 'net'."""
    st = {'q': [], 'seen': [], 'wait': 0}
    async def route(r):
        q = r.request; body = json.loads(q.post_data or '{}'); st['seen'].append({'h': await q.all_headers(), 'b': body, 'url': q.url}); a = st['q'].pop(0) if st['q'] else {} if 'fallbacks' in body and 'system' in body else 'ok'
        if st['wait']: await asyncio.sleep(st['wait'])
        cors = {'access-control-allow-origin': '*', 'access-control-expose-headers': '*'}
        if a == 'net': return await r.abort()
        try:
            if isinstance(a, tuple): return await r.fulfill(status=a[0], headers={**cors, 'content-type': 'application/json'}, body=json.dumps({'type': 'error', 'error': {'type': a[1], 'message': 'проба ' + AI_KEY, **(a[2] if len(a) > 2 else {})}}))
            stop = 'end_turn' if isinstance(a, dict) or a == 'ok' else a; text = 'готово' if not isinstance(a, dict) else json.dumps({'operations': [], 'mileage': [], 'skipped': [], 'statement': {}, 'complete': True, 'comment': '', **a}, ensure_ascii=False)
            ev = [{'type': 'message_start', 'message': {'model': body['model'], 'usage': {'input_tokens': 5000, 'output_tokens': 1}}}, {'type': 'content_block_start', 'index': 0, 'content_block': {'type': 'text', 'text': ''}}] + [{'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': text[i:i + 40]}} for i in range(0, len(text), 40)] + [{'type': 'message_delta', 'delta': {'stop_reason': stop}, 'usage': {'output_tokens': 1000}}, {'type': 'message_stop'}]
            await r.fulfill(status=200, headers={**cors, 'content-type': 'text/event-stream'}, body=''.join(f'event: {e["type"]}\ndata: {json.dumps(e, ensure_ascii=False)}\n\n' for e in ev))
        except Exception: pass                                            # запрос успели отменить
    await c.route('https://api.anthropic.com/**', route)
    return st


def ai_png(w, h):
    import struct, zlib
    part = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + part(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + part(b'IDAT', zlib.compress(b''.join(b'\0' + b'\xf0\xf4\xff' * w for _ in range(h)))) + part(b'IEND', b'')


async def t_finai(b):
    """«Мой учёт», «Разнести»: ключ, текст, файлы, проверка списка, запись и отмена, ошибки, «назад». Вместо Claude — заглушка."""
    for (w, h) in SIZES4:
        c = await context(b, (w, h)); st = await ai_stub(c); pg = await home(c); f = await launch(pg, 'finance'); ev = f.evaluate; tag = f'Разнести {w}×{h}'; await finance_load(pg, f)
        n = lambda: ev('Store.data.tx.length'); back = lambda: ev('window.kuBack()'); sees = lambda: f.locator('.sheet').last.inner_text(); tick = lambda i: f.locator('.ai-row input').nth(i)
        async def fits(what):
            bad = await ev("""(() => { const o = [...document.querySelectorAll('.sheet *, #float *')].filter(e => e.offsetParent && !e.closest('svg, .sr')).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && e.tagName !== 'INPUT'; }); return o.slice(0, 4).map(e => e.tagName + '.' + (e.className || e.id)); })()""")
            check(not bad, f'{tag}: {what} — ничего не вылезает', bad)
        async def ask(text, *q):
            st['q'] = list(q); await f.locator('#ai-text').fill(text); await f.locator('#ai-go').click()
        # ключ: неверный не сохраняется, верный виден только хвостом и не попадает ни в копию, ни в список облака
        await ev("go('home')"); await fits('Обзор с кнопкой'); await f.locator('#ai-fab').click(); check('Нужен ключ' in await sees(), tag + ': без ключа — подсказка'); await fits('окно без ключа')
        await f.locator('.ai-need .btn').click(); await f.locator('#as-key').fill('пароль'); await f.locator('#as-ok').click(); check('Не похоже' in await sees() and not st['seen'], tag + ': чужая строка не отправляется'); await fits('настройки Claude')
        st['q'] = [(401, 'authentication_error')]; await f.locator('#as-key').fill(AI_KEY); await f.locator('#as-ok').click(); await f.locator('#as-say.bad').wait_for(); t = await sees()
        check('не подходит' in t and AI_KEY not in t and not await ev('AiKey.key'), tag + ': неверный ключ не сохранён'); await f.locator('#as-ok').click(); await f.wait_for_function('AiKey.key'); check(await until(pg, ev, 'sheets.length === 1'), tag + ': ключ принят')
        q = st['seen'][-1]; check(q['url'] == 'https://api.anthropic.com/v1/messages' and q['h']['x-api-key'] == AI_KEY and AI_KEY not in json.dumps(q['b']), tag + ': ключ уходит только в заголовке')
        r = await ev("[JSON.stringify(FinCore.makeBackup(Store.data)), document.documentElement.outerHTML, Object.keys(localStorage).filter(k => localStorage[k].includes('sk-ant-')), Object.keys(localStorage).some(k => Store.own(k) && localStorage[k].includes('sk-ant'))]")
        check('sk-ant-api' not in r[0] and AI_KEY not in r[1] and r[2] == ['kuapp_device_ai'] and not r[3], tag + ': ключа нет в копии и на экране', r[2:]); check(await pg.evaluate("!Object.values(SAVE_KEYS).flat().some(p => p && 'kuapp_device_ai'.startsWith(p))") if await pg.evaluate("typeof SAVE_KEYS !== 'undefined'") else True, tag + ': ключ не уходит в облако')
        # текст → список → правка → запись → отмена
        ops = [ai_op(source_text='обед 380', amount='380.50', item='i1', wallet='w1', party_new='Кафе <b>Пример</b>'), ai_op(source_text='такси', amount='250', item_new='Такси', kind_new='Дорога', unsure='Непонятно, какой картой'), ai_op(source_text='снял наличные', type='transfer', amount='1000', wallet='w1'), ai_op(source_text='обед', date='2025-12-10', amount='100', wallet='w2', item='i1')]
        n0 = await n(); await ask('Обед 380,50, такси 250, снял тысячу', {'operations': ops}); await f.locator('.ai-list').wait_for(); b0 = st['seen'][-1]['b']
        check(b0['model'] == 'claude-opus-5-6' and 'Обед 380,50' in b0['messages'][0]['content'][0]['text'] and 'w1 Карта' in b0['system'][1]['text'] and await n() == n0, tag + ': запрос со справочниками, до проверки ничего не записано')
        t = await sees(); check([await tick(i).is_checked() for i in range(4)] == [True, True, False, False] and await tick(2).is_disabled() and 'уже записано' in t and 'Новое в справочнике' in t and 'какой картой' in t, tag + ': повтор и неполный перевод без галочки', t[:300])
        check(await f.locator('#ai-ok').inner_text() == 'Записать всё (2)' and await f.locator('.ai-list b b').count() == 0 and '<b>Пример' in t, tag + ': счёт на кнопке, чужая разметка не исполняется'); await fits('список')
        await f.locator('.ai-main').nth(2).click(); await f.locator('#ae-ok').click(); check(await ev('sheets.length') == 2, tag + ': без второго кошелька строка не принимается'); await fits('правка'); await f.locator('#ae-w2').select_option(label='Наличные'); await f.locator('#ae-a').fill('1 200,25'); await f.locator('#ae-ok').click()
        check(await tick(2).is_checked() and '1\u00a0200,25' in (await f.locator('.ai-row').nth(2).inner_text()).replace('\u202f', '\u00a0'), tag + ': правка видна в списке'); await tick(1).uncheck(); check('(2)' in await f.locator('#ai-ok').inner_text(), tag + ': снятая строка не считается')
        await f.locator('#ai-ok').click(); r = await ev("[Store.data.tx.length, Store.data.tx.slice(-9).filter(x => [38050, 120025].includes(x.a)).map(x => [x.t, walletName(x.w), nameOf('parties', x.p)]), Store.data.ref.kinds.some(k => k.n === 'Дорога')]")
        check(r[0] == n0 + 2 and sorted(r[1]) == [['e', 'Карта', 'Кафе <b>Пример</b>'], ['m', 'Карта', '']] and not r[2], tag + ': записано только отмеченное, лишнего в справочниках нет', r)
        await f.locator('#toast button', has_text='Отменить').click(); r = await ev("[Store.data.tx.length, Store.data.ref.parties.some(p => p.n.includes('Кафе')), Ai.count]"); check(r == [n0, False, 4], tag + ': «Отменить» убирает всё сразу и возвращает список', r)
        # незаписанный список переживает закрытие окна и приложения; «назад» — по шагу
        await f.locator('#toast button').click(); await f.locator('.ai-list').wait_for(); await f.locator('[data-ai=more]').click(); r = [await back(), await f.locator('.ai-list').count(), await back(), await ev('sheets.length'), await ev("$('ai-fab').classList.contains('has')"), await back()]
        check(r == [True, 1, True, 0, True, False], tag + ': «назад» — к списку, закрыть окно, дальше выход', r)
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await launch(pg, 'finance'); ev = f.evaluate; await f.wait_for_function('Store.data.tx.length > 0'); await f.locator('#ai-fab').click(); check(await f.locator('.ai-row').count() == 4, tag + ': список цел после выхода из приложения')
        await f.locator('[data-ai=clear]').click(); await f.locator('.ku-dialog .ku-btn', has_text='Удалить').click(); await f.locator('#ai-text').wait_for()
        # файлы: картинка сжимается, длинный снимок режется, таблица уходит строками, пропуски и итоги видны
        async def attach(btn, *files):
            async with pg.expect_file_chooser() as fc: await f.locator(f'[data-ai={btn}]').click()
            await (await fc.value).set_files(list(files)); await f.locator('.ai-file').nth(len(files) - 1).wait_for()
        await attach('pics', {'name': 'чек.png', 'mimeType': 'image/png', 'buffer': ai_png(2600, 1300)}, {'name': 'список.png', 'mimeType': 'image/png', 'buffer': ai_png(400, 1600)}); await fits('картинки')
        st['q'] = [{'operations': [ai_op(amount='70', wallet='w1')]}]; await f.locator('#ai-go').click(); await f.locator('.ai-list').wait_for(); pics = [x for x in st['seen'][-1]['b']['messages'][0]['content'] if x['type'] == 'image']
        r = await ev("async l => Promise.all(l.map(async d => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + d; await i.decode(); return [i.width, i.height]; }))", [p['source']['data'] for p in pics]); check(r[0] == [2000, 1000] and len(r) == 4 and all(x == [400, 760] for x in r[1:3]), tag + ': картинки сжаты и разрезаны', r)
        await f.locator('[data-ai=more]').click(); csv = 'Дата;Описание;Сумма\r\n20.12.2025;Кофе;-50,00\r\n20.12.2025;Кофе;-50,00\r\n21.12.2025;Хлеб;-30,00\r\n'
        await attach('file', {'name': 'выписка.csv', 'mimeType': 'text/csv', 'buffer': csv.encode('cp1251')}); ops = [ai_op(row=i, source_text='кофе', amount='50.00', flow='out', wallet='w1') for i in (2, 3)]
        st['q'] = [{'operations': ops, 'skipped': [{'row': 1, 'text': 'Заголовок', 'reason': 'не операция'}], 'statement': {'total_out': '130.00'}}]; await f.locator('#ai-go').click(); await f.locator('.ai-list').wait_for(); t = await sees()
        check('2: 20.12.2025 | Кофе' in st['seen'][-1]['b']['messages'][0]['content'][0]['text'] and 'разница 30' in t and 'строки таблицы: 4' in t and await f.locator('.ai-row').count() == 3 and await f.locator('.ai-row input:checked').count() == 3, tag + ': выписка сверена, пропуск назван, одинаковые строки не повтор', t[:600]); await fits('список с выпиской')
        # PDF, HEIC, вставка из буфера, голос
        await f.locator('[data-ai=more]').click(); await attach('file', {'name': 'выписка.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4 proba'}); k = await f.locator('.ai-file').count()
        async with pg.expect_file_chooser() as fc: await f.locator('[data-ai=pics]').click()
        await (await fc.value).set_files([{'name': 'a.heic', 'mimeType': 'image/heic', 'buffer': b'proba'}]); await f.locator('.ku-dialog').wait_for(); check('HEIC' in await f.locator('.ku-dialog').inner_text() and await f.locator('.ai-file').count() == k == 1, tag + ': HEIC — понятное сообщение'); await ev('KuArcade.back()'); await pg.wait_for_timeout(250)
        await ev("(async () => { const c = document.createElement('canvas'); c.width = c.height = 50; const d = new DataTransfer(); d.items.add(new File([await new Promise(r => c.toBlob(r))], 'снимок.png', { type: 'image/png' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, cancelable: true })); })()"); check(await until(pg, ev, "document.querySelectorAll('.ai-file').length === 2"), tag + ': снимок экрана вставляется')
        await f.locator('#ai-text').fill('Обед 100'); has = await ev("!!(window.SpeechRecognition || window.webkitSpeechRecognition)"); await ev("(window.webkitSpeechRecognition || class {}).prototype.start = function () { window.rec = this; }"); await f.locator('#ai-mic').click()
        if has: await ev("rec.onresult({ results: [[{ transcript: 'такси двести' }]] })"); check(await f.locator('#ai-text').input_value() == 'Обед 100, такси двести' and await f.locator('#ai-mic').get_attribute('aria-pressed') == 'true', tag + ': голос добавляется к тексту'); await ev("rec.onerror({ error: 'not-allowed' })"); check('Разрешите' in await f.locator('#ai-mic-say').inner_text() and await f.locator('#ai-mic').get_attribute('aria-pressed') == 'false', tag + ': нет доступа к микрофону — подсказка')
        else: check('на клавиатуре' in await f.locator('#ai-mic-say').inner_text(), tag + ': без распознавания — подсказка')
        await f.locator('#ai-go').click(); await f.locator('.ai-list').wait_for(); r = [x['b']['messages'][0]['content'][0]['type'] for x in st['seen'][-3:]]; check(r == ['text', 'image', 'document'], tag + ': текст, картинка и PDF ушли каждый своим запросом', r); check('не нашлось' in await f.locator('.ku-dialog').inner_text(), tag + ': пустой разбор объяснён'); await ev('KuArcade.back()'); await pg.wait_for_timeout(250)
        # продолжение, отказ, ошибки, остановка
        await f.locator('[data-ai=more]').click(); await ask('Много всего', {'operations': [ai_op(amount='11', source_text='раз')], 'complete': False}, {'operations': [ai_op(amount='12', source_text='два')]}); await f.wait_for_function('Ai.count === 5'); check('первые 1 операций' in json.dumps(st['seen'][-1]['b'], ensure_ascii=False), tag + ': длинный источник читается в несколько ответов')
        for a, word, tries in (((401, 'authentication_error'), 'не подходит', 1), ((402, 'billing_error'), 'нет денег', 1), ((429, 'rate_limit_error'), 'Слишком много запросов', 3), ((429, 'rate_limit_error', {'details': {'error_code': 'enforced_spend_limit_reached'}}), 'лимит расходов', 1), ((529, 'overloaded_error'), 'перегружен', 3), ('net', 'Нет связи', 3), ('refusal', 'отказался', 1), ('max_tokens', 'не поместился', 1)):
            await ev('Ai.pause.splice(0, 9, 10, 10)'); await f.locator('[data-ai=more]').click(); k = len(st['seen']); await ask('Проба', *[a] * 3); await f.locator('.card.warn').wait_for(); t = await sees(); check(word in t and AI_KEY not in t and len(st['seen']) - k == tries and await ev('Ai.count') == 5, f'{tag}: ошибка «{word}» словами, список цел', [t[:200], len(st['seen']) - k])
            if word == 'не поместился': st['q'] = [{'operations': [ai_op(amount='13')]}]; await f.locator('[data-ai=again]').click(); check(await until(pg, ev, 'Ai.count === 6'), tag + ': «Повторить» после ошибки')
            else: await f.locator('[data-ai=forget]').click()
        await f.locator('[data-ai=more]').click(); st['wait'] = 1.5; await ask('Долго', {'operations': [ai_op(amount='14')]}); await f.locator('.ai-run').wait_for(); await fits('идёт разбор'); r = [await back(), await ev('sheets.length')]; check(r == [True, 0] and await until(pg, ev, 'Ai.count === 7'), tag + ': свёрнутый разбор доделан', r); await f.locator('#toast button').click()
        await f.locator('[data-ai=more]').click(); await ask('Стоп', {'operations': [ai_op()]}); await f.locator('[data-ai=stop]').click(); await f.locator('.card.warn').wait_for(); check('Остановлено' in await sees() and await ev('Ai.count') == 7, tag + ': остановка'); st['wait'] = 0
        # «назад» из любого места за несколько нажатий; начатая операция спрашивает один раз и её можно вернуть
        for go in ("Ai.open(); Acts.aiSetup()", "fabMenu(QUICK)", "go('list', 'kinds')", "go('reports', 'pay')", "go('data'); Acts.aiSetup()", "openEntry(); Acts.enParty()"):
            await ev(f'{go}; 1'); r = 0
            while r < 9 and await back(): r += 1; await pg.wait_for_timeout(20)
            check(0 < r < 7 and await ev("page === 'home' && !sheets.length"), f'{tag}: «назад» до Обзора — {go}', r)
        await ev("openEntry(); En.sheet.$('[data-key=\"7\"]').click()"); await back(); await f.locator('.ku-dialog').wait_for(); await ev('KuArcade.back()'); await pg.wait_for_timeout(300); check(await ev('sheets.length') == 1, tag + ': отказ закрывать оставляет окно'); await back(); check(await ev('sheets.length') == 0, tag + ': второе «назад» закрывает'); await f.locator('#toast button').click(); check(await ev("$('en-sum').value") == '7', tag + ': введённое вернулось'); await ev('sheets.at(-1).close()')
        # другой аккаунт на том же устройстве ключа не видит; удаление ключа
        if w == 390:
            await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400); await register(pg, 'Другой'); f = await launch(pg, 'finance'); ev = f.evaluate; check(await ev('[AiKey.key, Ai.count]') == ['', 0], tag + ': другому аккаунту ключ и список не видны'); sync = sql("select count(*) from player_saves where value::text like '%sk-ant%' or key like '%device_ai%'"); check(sync == ['0'], tag + ': в облаке ключа нет', sync)
            await pg.evaluate('closeApp()'); await pg.evaluate('KuCloud.logout()'); await pg.wait_for_function('!KuCloud.user'); f = await launch(pg, 'finance'); ev = f.evaluate
        await ev("go('data')"); await f.locator('main [data-act=aiSetup]').click(); await f.locator('#as-del').click(); await f.locator('.ku-dialog .ku-btn', has_text='Удалить').click(); check(await until(pg, ev, '!AiKey.key') and 'sk-ant-api' not in await ev("localStorage.getItem('kuapp_device_ai')"), tag + ': ключ удалён')
        check(not pg.errs, tag + ': без ошибок', pg.errs); await c.close()


def claude_post(path, body, token=None, form=False):
    """Запрос от имени Claude: без браузера, только адрес сервера и пропуск."""
    data = urllib.parse.urlencode(body).encode() if form else json.dumps(body).encode()
    h = {'content-type': 'application/x-www-form-urlencoded' if form else 'application/json', **({'authorization': 'Bearer ' + token} if token else {})}
    try: r = urllib.request.urlopen(urllib.request.Request(URL + path, data, h)); return r.status, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e: return e.code, None


async def claude_ask(pg, back='https://claude.ai/api/mcp/auth_callback', name='Claude'):
    """Открыть страницу согласия так, как это делает Claude."""
    word = 'word-' + 'x' * 40; ch = base64.urlsafe_b64encode(hashlib.sha256(word.encode()).digest()).rstrip(b'=').decode()
    # чужой адрес сервер не зарегистрирует, но номер приложения можно собрать и самому: страница обязана отказать сама
    async def there(r): await r.fulfill(status=200, content_type='text/html', body='ok')          # куда возвращает согласие: без страницы переход обрывался бы посреди следующего
    await pg.route(lambda u: u.startswith(back), there)
    cid = (claude_post('api/oauth/register', {'client_name': name, 'redirect_uris': [back]})[1] or {}).get('client_id') or base64.urlsafe_b64encode(json.dumps({'n': name, 'r': [back]}).encode()).rstrip(b'=').decode()
    await pg.goto(URL + 'connect.html?' + urllib.parse.urlencode({'client_id': cid, 'redirect_uri': back, 'response_type': 'code', 'state': 's', 'code_challenge': ch, 'code_challenge_method': 'S256', 'scope': 'finance', 'resource': URL + 'api/mcp'}))
    return cid, word, back


async def claude_allow(pg, ask):
    """Нажать «Разрешить» и обменять код на пропуск."""
    cid, word, back = ask
    async with pg.expect_request(lambda r: r.url.startswith(back)) as q: await pg.click('#yes')
    await pg.wait_for_url(back + '**'); a = urllib.parse.parse_qs(urllib.parse.urlparse((await q.value).url).query); assert a['state'] == ['s'] and a['iss'] == [URL.rstrip('/')]
    return claude_post('api/oauth/token', {'grant_type': 'authorization_code', 'code': a['code'][0], 'client_id': cid, 'redirect_uri': back, 'code_verifier': word}, form=True)[1]['access_token']


def claude(token, tool, **a):
    st, r = claude_post('api/mcp', {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': tool, 'arguments': a}}, token)
    if st != 200: return {'http': st}
    t = r['result']['content'][0]['text']; return {'error': t} if r['result'].get('isError') else json.loads(t)


async def t_finchat(b):
    """«Мой учёт» через Claude: согласие, запись из чата видна в приложении, журнал и отмена, правки с двух сторон, отключение. SCREEN=390 — один экран."""
    only = os.environ.get('SCREEN')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Claude в чате {w}×{h}: '; c = await context(b, (w, h)); pg = await home(c); fits = 'document.documentElement.scrollWidth <= innerWidth'
        f = await launch(pg, 'finance'); await f.evaluate("Acts.chatOpen()"); check('Нужен аккаунт' in await f.inner_text('#main'), tag + 'гостю — сначала войти'); await pg.evaluate('closeApp()')
        login_name = await register(pg, 'Кассир'); f = await launch(pg, 'finance'); await finance_load(pg, f)
        await pg.wait_for_function("Saves.state === 'ok'"); await pg.wait_for_timeout(2200); await pg.evaluate('Saves.sync()'); pid = await pg.evaluate('KuCloud.user.playerId')
        # согласие: чужой адрес — отказ; без входа — сначала логин; «Не разрешать» — ничего не выдано
        q = await c.new_page(); q.errs = []; q.on('pageerror', lambda e: q.errs.append(str(e)[:200]))
        await claude_ask(q, 'https://claude.ai.example.com/cb', 'Claude'); await q.wait_for_selector('#home:not([hidden])'); check('незнакомый адрес' in await q.inner_text('main') and not await q.is_visible('#yes'), tag + 'чужому адресу доступ не даём, хоть он и назвался Claude')
        ask = await claude_ask(q); await q.wait_for_selector('#yes'); t = await q.inner_text('main'); check('Что разрешить Claude' in t and 'Мой дневник' in t and login_name in t and 'управление сайтом' in t and await q.evaluate(fits), tag + 'видно, что разрешаем и чей аккаунт')
        if os.environ.get('SHOTS'): await q.screenshot(path=os.environ['SHOTS'] + f'/consent-{w}.png')
        async with q.expect_request(lambda r: 'error=access_denied' in r.url): await q.click('#no')
        await q.wait_for_url('**error=access_denied**')
        ask = await claude_ask(q); await q.wait_for_selector('#yes'); tk = await claude_allow(q, ask); check(claude(tk, 'finance_overview').get('operations_total') == 4 and not q.errs, tag + 'после «Разрешить» Claude видит учёт', q.errs); await q.close()
        c2 = await context(b, (w, h)); q = await c2.new_page(); ask = await claude_ask(q); await q.wait_for_selector('#l-name'); check(await q.evaluate(fits), tag + 'вход на странице согласия помещается')
        await q.fill('#l-name', login_name); await q.fill('#l-pass', 'не тот пароль'); await q.click('#l-ok'); await q.wait_for_selector('#err:not([hidden])'); await q.fill('#l-pass', PASS); await q.click('#l-ok'); await q.wait_for_selector('#yes'); check(True, tag + 'неверный пароль — ошибка, верный — вопрос о доступе'); await c2.close()
        # запись из чата появляется в открытом приложении
        ev = f.evaluate; n = lambda: ev('Store.data.tx.length'); wallet = (await ev('Store.data.ref.wallets.find(x => !x.off).n'))
        r = claude(tk, 'finance_add', operations=[{'type': 'expense', 'amount': 123.45, 'wallet': wallet, 'note': 'из чата'}]); check(r.get('status') == 'saved', tag + 'Claude записал', r); await pg.evaluate('Saves.sync()'); await pg.wait_for_timeout(100)
        check(await n() == 5 and await ev("Store.data.tx.some(x => x.n === 'из чата' && x.a === 12345)") and 'Записи обновились' in await f.inner_text('#toast'), tag + 'открытое приложение само показало запись', await n())
        # правки с двух сторон: без сети на телефоне и одновременно в чате
        await c.set_offline(True); await ev("Store.change(D => { D.tx.push({ ...D.tx[0], id: 'PHONE', n: 'с телефона' }); D.ref.wallets[0].n = 'Переименован'; })"); await pg.wait_for_timeout(1800); r = claude(tk, 'finance_add', confirmed=True, operations=[{'type': 'expense', 'amount': 50, 'wallet': wallet, 'item': 'Новая статья', 'kind': 'Новый вид', 'note': 'второй'}]); check(r.get('status') == 'saved', tag + 'Claude записал, пока телефон без сети', r)
        await c.set_offline(False); await pg.evaluate('Saves.sync()'); await pg.wait_for_function("Saves.state === 'ok'"); s = await ev("[Store.data.tx.length, Store.data.tx.some(x => x.id === 'PHONE'), Store.data.tx.some(x => x.n === 'второй'), Store.data.ref.wallets[0].n, Store.data.ref.items.some(x => x.n === 'Новая статья')]")
        check(s == [7, True, True, 'Переименован', True] and not await pg.locator('dialog.dlg[open]').count(), tag + 'правки соединились без вопросов', s); r = claude(tk, 'finance_search', text='телефона'); check(r.get('found') == 1 and claude(tk, 'finance_overview')['operations_total'] == 7, tag + 'и в облаке то же самое', r)
        # приложение закрыто, правки снова с двух сторон
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(600); await pg.evaluate('Saves.sync()'); claude(tk, 'finance_add', operations=[{'type': 'expense', 'amount': 61, 'wallet': 'Переименован', 'note': 'третий'}])
        await pg.evaluate("(async () => { const k = 'finance_ref', o = JSON.parse(store.get(k)); o.ref.cur = '$'; store.set(k, JSON.stringify(o)); const y = store.keys().filter(k => k.startsWith('finance_tx_')).at(-1), t = JSON.parse(store.get(y)); t.t.pop(); store.set(y, JSON.stringify(t)); await Saves.sync(); })()")
        s = claude(tk, 'finance_overview'); check(s.get('operations_total') == 7 and s.get('currency') == '$' and not await pg.locator('dialog.dlg[open]').count(), tag + 'удаление здесь и запись там соединились при закрытом приложении', s)
        # раздел: подключено, журнал, отмена, отключение
        f = await launch(pg, 'finance'); ev = f.evaluate; await f.wait_for_function('Store.data.tx.length === 7'); await ev("go('data')"); await f.locator('[data-act=chatOpen]').click(); await f.wait_for_selector('.chat-log'); t = await f.inner_text('#main')
        check('Подключено' in t and 'второй' not in t and 'Записано (1)' in t and await ev(fits) and await ev("[...document.querySelectorAll('#main button')].every(b => b.getBoundingClientRect().right <= innerWidth)"), tag + 'раздел: подключение и журнал помещаются', t[:200])
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/chat-{w}.png')
        check(await ev("$('chat-url') ? $('chat-url').value : ''") == URL + 'api/mcp', tag + 'адрес для подключения')
        await f.locator('[data-act=chatUndo]').first.click(); await f.wait_for_function("document.querySelectorAll('[data-act=chatUndo]').length === 2"); check(await ev('Store.data.tx.length') == 6, tag + 'отмена из журнала убрала запись', await ev('Store.data.tx.length'))
        await pg.wait_for_timeout(2500); s = claude(tk, 'finance_history'); check(s['actions'][0]['undone'] and claude(tk, 'finance_overview')['operations_total'] == 6, tag + 'отмена видна и Claude', s)
        check([await ev('kuBack()'), await ev('page'), await ev('kuBack()'), await ev('page')] == [True, 'data', True, 'more' if w < 960 else 'home'], tag + '«Назад» — по шагам', await ev('page'))
        await ev('Acts.chatOpen()'); await f.locator('[data-act=chatOff]').first.click(); await f.locator('.ku-dialog .ku-btn', has_text='Отключить').click(); await f.wait_for_function("$('toast').textContent.includes('Доступ отключён')"); check(claude(tk, 'finance_overview') == {'http': 401}, tag + 'после «Отключить» Claude сразу не пускают')
        # программа на этом компьютере и смена пароля
        q = await c.new_page(); await claude_ask(q, 'http://localhost:9/callback', 'Claude Code'); await q.wait_for_selector('#yes'); check('на этом компьютере' in await q.inner_text('main'), tag + 'о программе на компьютере предупреждаем отдельно')
        ask = await claude_ask(q); await q.wait_for_selector('#yes'); tk = await claude_allow(q, ask); await q.close(); check('error' not in claude(tk, 'finance_overview'), tag + 'подключился заново')
        await pg.evaluate("p => KuCloud.changePassword(p, 'другой-пароль-2')", PASS); check(claude(tk, 'finance_overview') == {'http': 401}, tag + 'смена пароля отключает Claude')
        # нет последнего общего состояния — как раньше, спросить
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(600); await pg.evaluate("(async () => { await Saves.sync(); await new Promise(r => { const q = indexedDB.deleteDatabase('kuapp_base'); q.onsuccess = q.onerror = r; }); })()")
        sql(f"update player_saves set value = replace(value, '\"cur\":\"$\"', '\"cur\":\"€\"'), rev = rev + 1 where player_id = '{pid}' and key = 'finance_ref'")
        await pg.evaluate("(() => { const o = JSON.parse(store.get('finance_ref')); o.ref.cur = '₸'; store.set('finance_ref', JSON.stringify(o)); Saves.sync(); return 1; })()"); await answer(pg, True); await pg.wait_for_function("Saves.state === 'ok'"); check(await pg.evaluate("JSON.parse(store.get('finance_ref')).ref.cur") == '€', tag + 'нечем соединить — вопрос, какой вариант оставить')
        check(not pg.errs, tag + 'без ошибок', pg.errs[:2]); await c.close()


async def pin(f, code):
    for d in code: await f.locator(f'#ku-lock [data-n="{d}"]').click()


# «Мой дневник» 7.0: на компьютере все разделы и поиск — в панели слева, на телефоне внизу пять кнопок, остальное — в «Ещё»
async def d_days(f):
    """Дневник открывается на «Главном»; прежние проверки начинаются с «Дней»."""
    await f.wait_for_selector('.hg'); await d_sec(f, 'day'); await f.wait_for_selector('.cal')


async def d_sec(f, sec):
    if not await f.locator(f'nav [data-sec={sec}]').count(): await f.click('#menu'); return await f.click(f'.sheet [data-sec={sec}]')
    await f.click(f'nav [data-sec={sec}]')


async def d_net(f):
    if not await f.locator('nav #net').count(): await f.click('#menu')
    await f.click('#net')


async def d_find(f, text):
    if not await f.is_visible('#q'): await f.click('#find')
    await f.fill('#q', text)


async def t_diary(b):
    """«Мой дневник»: запись с сайта и из Claude, страницы и ссылки, правка с двух сторон, версии и отмена, поиск, без сети, код на вход. Люди выдуманы. SCREEN=390 — один экран."""
    only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Дневник {w}×{h}: '; c = await context(b, (w, h)); pg = await home(c); wide = w >= 800; T = '(d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)(new Date())'
        async def shot(n, theme=None):
            if shots: await pg.wait_for_timeout(250); await pg.screenshot(path=f'{shots}/diary-{n}-{w}.png')
        async def fit(name, sel='body'):
            r = await f.evaluate("""s => { const v = [...document.querySelectorAll(s + ' button,' + s + ' input,' + s + ' textarea,' + s + ' h2,' + s + ' h3')].filter(e => !e.closest(".flt,.ed-tools") && e.checkVisibility() && e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }); return [document.documentElement.scrollWidth <= innerWidth, v.slice(0, 3).map(e => e.outerHTML.slice(0, 90))] }""", sel); check(r == [True, []], tag + name + ' помещается', r)
        f = await launch(pg, 'diary'); await f.wait_for_selector('.blank'); check('Нужен аккаунт' in await f.inner_text('#list') and not await f.is_visible('#fab') and not await f.is_visible('nav'), tag + 'гостю — сначала войти'); await fit('приглашение войти'); await f.click('[data-act=login]'); check(await pg.locator('#login[open]').count() == 1, tag + '«Войти» открывает вход'); await pg.evaluate("document.querySelector('#login').close()")
        name = await register(pg, 'Автор'); f = await launch(pg, 'diary'); ev = f.evaluate; await d_days(f); check('Здесь появятся ваши дни' in await f.inner_text('#list'), tag + 'пустой дневник объясняет, что делать')
        # запись на сайте
        await f.click('#fab'); await f.fill('#a-text', 'Сдали проект\nОбедал с <b>Тимуром</b>'); await fit('окно записи', '.sheet'); await shot('add'); await pg.wait_for_timeout(500); await f.click('.sheet [data-act=shut]'); await f.click('#fab'); await f.wait_for_selector('#a-text'); check('Сдали проект' in await f.input_value('#a-text'), tag + 'закрыли окно — набранное не пропало')
        await f.click('#a-ok'); await f.wait_for_selector('.day'); check(await ev('Store.days()[0].body') == '## События\n- Сдали проект\n- Обедал с <b>Тимуром</b>' and await ev('Store.days()[0].day') == await ev(T) and not await ev("document.querySelectorAll('.day b b, .md b').length"), tag + 'строки стали пунктами, разметка из текста не выполняется', await ev('Store.days()[0]'))
        await f.click('#fab'); await f.wait_for_selector('#a-text'); check(await f.input_value('#a-text') == '', tag + 'после записи черновик пуст'); await f.click('[data-h="Планы"]'); await f.fill('#a-text', 'Позвонить'); await f.click('#a-ok'); await f.wait_for_function("Store.days()[0].body.includes('- [ ] Позвонить')")
        # Claude
        q = await c.new_page(); ask = await claude_ask(q); await q.wait_for_selector('#yes'); check(await q.evaluate('document.documentElement.scrollWidth <= innerWidth'), tag + 'согласие помещается')
        if shots: await q.screenshot(path=f'{shots}/diary-consent-{w}.png')
        await q.uncheck('[value=finance]'); await q.uncheck('[value=diary]'); await q.click('#yes'); check('хотя бы один' in await q.inner_text('#err'), tag + 'без галочек не разрешаем'); await q.check('[value=diary]'); tk = await claude_allow(q, ask); await q.close()
        day = day2 = await ev(T); claude(tk, 'diary_overview')      # день браузера: у стенда он по UTC, вечером отстаёт от бишкекского
        r = claude(tk, 'diary_write', words='Мама рассказала про библиотеку, Тимур зовёт в поход', day_named=True, entries=[{'section': 'day', 'day': day2, 'title': 'Проект и ужин у родителей', 'text': '## События\n- [[Мама|Маме]] помог, [[Тимур]] зовёт в поход\n## Мысли\nХорошо, когда спокойно.'},
            {'section': 'family', 'title': 'Мама', 'about': 'День рождения 12 апреля', 'also_called': ['Нина Петровна'], 'text': '- **Работала:** в библиотеке\n\n## Истории\n**Каталог.** Переписала сама.'}, {'section': 'people', 'title': 'Тимур', 'about': 'Друг со школы', 'text': '- Любит горы'}, {'section': 'me', 'title': 'Детство', 'text': 'Рос в доме с садом. [[Мама]] водила в библиотеку.'}]); check(r.get('status') == 'saved', tag + 'Claude записал', r)
        check('Мой учёт' in claude(tk, 'finance_overview').get('error', ''), tag + 'учёт этому подключению закрыт'); await ev('looked = 0; look()'); await f.wait_for_function("Store.all().length >= 4"); await f.wait_for_function("document.querySelector('#list').innerText.includes('ужин у родителей')"); check('Мама' in await f.inner_text('.day .who') , tag + 'открытое приложение само показало записанное'); await shot('days'); await fit('лента')
        await f.locator('.day').first.click(); await f.wait_for_selector('#read .md li'); t = await f.inner_text('#read'); check('Маме' in t and '[[' not in t and 'Мысли' in t and 'Позвонить' in t, tag + 'страница дня', t[:300]); await shot('read'); await fit('страница дня')
        await f.locator('#read [data-act=tick]').first.click(); await f.wait_for_function("Store.days()[0].body.includes('- [x] Позвонить')"); check(await f.get_attribute('#read [data-act=tick]', 'aria-checked') == 'true', tag + 'дело отмечено прямо на странице')
        await f.locator('#read summary').last.click(); check('про библиотеку' in await f.inner_text('#read details:last-of-type'), tag + '«Моими словами» — сказанное дословно')
        await f.locator('#read .md a', has_text='Маме').click(); t = await f.inner_text('#read'); check('12 апреля' in t and 'Где упоминается' in t and 'Детство' in t and await ev('sec') == 'family' and await f.locator('nav [aria-current]').inner_text() == ('Семья' if w >= 1000 else 'Заметки'), tag + 'ссылка ведёт на страницу, видно, где о ней сказано', t[:200]); await shot('person')
        # правка: пока правили, Claude дополнил
        await f.click('.acts [data-act=edit]:visible, #dock [data-act=edit]:visible'); await write(f, '#e-body', '- **Работала:** библиотекарем'); await fit('окно правки', '.sheet'); await shot('edit'); claude(tk, 'diary_write', words='Мама любит сад', entries=[{'section': 'family', 'title': 'Нина Петровна', 'text': '- Любит сад'}]); await f.click('#e-ok'); await f.wait_for_selector('.ku-dialog.open'); check('изменил Claude' in await f.inner_text('.ku-dialog.open'), tag + 'правка поверх чужой — вопрос'); await f.locator('.ku-dialog .ku-btn', has_text='Записать мой').click(); await f.wait_for_function("Store.named('Мама').body === '- **Работала:** библиотекарем'")
        await f.click('.acts [data-act=hist]:visible, #dock [data-act=hist]:visible'); await f.wait_for_selector('[data-v]'); await fit('прежние версии', '.sheet'); await shot('hist'); await f.locator('[data-v]').first.click(); check('Любит сад' in await f.inner_text('.sheet .md'), tag + 'прежний вариант хранится'); await f.click('#v-ok'); await f.wait_for_function("Store.named('Мама').body.includes('Любит сад')")
        # своя страница, перенос, удаление, отмена
        await d_sec(f, 'notes'); await f.click('[data-act=tab][data-t=plain]'); await f.click('#list .add[data-act=edit]'); await f.click('#e-ok'); check('Нужно название' in await f.inner_text('#toast'), tag + 'без названия не сохраняем'); await f.fill('#e-title', 'мама'); await f.click('#e-ok'); check('уже есть' in await f.inner_text('#toast'), tag + 'второй такой же страницы не будет'); await f.fill('#e-title', 'Что взять в поход'); await write(f, '#e-body', '- [ ] Палатка\n  - [ ] колышки'); await f.click('#e-ok'); await f.wait_for_function("!!Store.named('Что взять в поход')"); await f.wait_for_selector('#read .md li[style*="--deep:1"]')
        await f.click('.acts [data-act=edit]:visible, #dock [data-act=edit]:visible'); await f.click('[data-ed=props]'); await f.click('#e-del'); await f.locator('.ku-dialog .ku-btn', has_text='Удалить').click(); await f.wait_for_function("!Store.named('Что взять в поход')"); await f.click('#menu'); await fit('меню', '.sheet'); await shot('menu'); await f.click('[data-act=log]'); await f.wait_for_selector('[data-act=undo]'); await shot('log'); check('Claude' in await f.inner_text('.sheet'), tag + 'в журнале видно, кто менял'); await f.locator('[data-act=undo]').first.click(); await f.locator('.ku-dialog .ku-btn', has_text='Отменить действие').click(); await f.wait_for_function("!!Store.named('Что взять в поход')"); check(True, tag + 'удалённое вернулось отменой'); await f.wait_for_function("document.querySelector('.sheet .ver')"); await f.click('.sheet [data-act=shut]')
        # поиск, Claude, скачивание
        await d_find(f, 'библиотеку маме'); t = await f.inner_text('#hits'); check('Детство' in t, tag + 'поиск не зависит от окончаний', t); await shot('find'); await f.fill('#q', 'яхта'); check('Ничего не нашлось' in await f.inner_text('#hits'), tag + 'пустой поиск'); await ev('Acts.unfind()'); await f.click('#menu'); await f.click('.sheet [data-act=claude]'); await f.wait_for_selector('[data-act=off]'); check(await f.input_value('#c-url') == URL + 'api/mcp' and 'Мой учёт' not in await f.inner_text('.sheet .ver'), tag + 'видно, что подключено'); await fit('раздел Claude', '.sheet'); await shot('claude'); await f.click('.sheet [data-act=shut]')
        await f.click('#menu')
        async with pg.expect_download() as dl: await f.click('[data-act=zip]')
        import zipfile; z = zipfile.ZipFile(await (await dl.value).path()); names = z.namelist(); check(z.testzip() is None and 'Семья/Мама.md' in names and f'Дни/{day2[:4]}/{day2}.md' in names and 'Любит сад' in z.read('Семья/Мама.md').decode(), tag + 'скачивается архив с файлами .md', names)
        # «Назад» по шагам
        await ev("(q = null, go(Store.named('Мама').id), Acts.menu(), 1)"); steps = []
        for _ in range(5):
            ok = await ev('kuBack()'); steps.append([ok, await ev('!!sheetEl'), await ev('document.body.dataset.view'), await ev('sec')])
            if not ok: break
        check(steps == ([[True, False, 'read', 'family'], [True, False, 'list', 'main'], [False, False, 'list', 'main']] if wide else [[True, False, 'read', 'family'], [True, False, 'list', 'family'], [True, False, 'list', 'main'], [False, False, 'list', 'main']]), tag + '«Назад» — по шагам', steps)
        await d_days(f); await ev("Acts.month({ n: -1 })"); check(await f.locator('.cal [data-day]').count() >= 28 and await f.locator('.day').count() >= 1, tag + 'прошлый месяц: пустые дни можно записать, лента остаётся'); await f.locator('.cal [data-day]').nth(4).click(); check(await f.input_value('#a-day') < day, tag + 'день из календаря подставился'); await f.click('.sheet [data-act=shut]'); await ev("Acts.month({ n: 1 })")
        # темы
        for th in ('dark', 'warm', 'neon', 'light'):
            await ev("t => { document.documentElement.dataset.theme = t; }", th); await f.locator('.day').first.click(); r = await ev("""() => { const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; }, lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
              const g = getComputedStyle(document.documentElement), bg = lum(rgb(g.getPropertyValue('--sheet'))), k = c => { const l = lum(rgb(c)); return (Math.max(l, bg) + .05) / (Math.min(l, bg) + .05); }; return ['--text', '--text-soft', '--muted', '--accent', '--bad'].map(v => [v, +k(g.getPropertyValue(v)).toFixed(1)]).filter(x => x[1] < 4.4); }"""); check(r == [], tag + f'тема {th}: текст читается', r); await shot(th)
            if not wide: await ev('kuBack()')
        # без сети: читать можно, набранное не теряется
        await ev("view('list')"); await c.set_offline(True); await ev("q = null, sec = 'day', view('list')"); await f.click('#fab'); await f.fill('#a-text', 'Без сети'); await f.click('#a-ok'); await f.wait_for_selector('.ku-dialog.open'); check('остался на этом устройстве' in await f.inner_text('.ku-dialog.open'), tag + 'без сети — понятное сообщение'); await f.locator('.ku-dialog .ku-btn').first.click(); await f.click('.sheet [data-act=shut]')
        await c.set_offline(False); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); await c.route('**/v1/rpc/diary_pull', lambda r: r.abort()); f = await launch(pg, 'diary'); ev = f.evaluate; await f.wait_for_selector('.says'); r = ['Нет связи' in await f.inner_text('.says'), await f.locator('.h-note .btn').count()]; await d_days(f); check(r == [True, 1] and await f.locator('.day').count() >= 1, tag + 'без сети дневник читается с устройства'); await c.unroute('**/v1/rpc/diary_pull'); await f.click('[data-act=pull]'); await f.wait_for_selector('.says', state='detached'); await f.click('#fab'); await f.wait_for_selector('#a-text'); check(await f.input_value('#a-text') == 'Без сети', tag + 'черновик дождался связи'); await f.click('#a-ok'); await f.wait_for_function("Store.days()[0].body.includes('Без сети')")
        # код на вход
        await f.click('#menu'); await f.click('[data-act=code]'); await f.wait_for_selector('.kl-check'); await shot('code'); await f.click('.kl-main'); await pin(f, '1234'); await f.wait_for_function("document.querySelector('.kl-text').textContent === 'Повторите код'"); await pin(f, '1235'); await f.wait_for_function("document.querySelector('.kl-text').textContent.includes('Коды разные')"); await f.wait_for_function("document.querySelector('.kl-text')?.textContent === 'Придумайте четыре цифры'"); await pin(f, '1234'); await f.wait_for_function("document.querySelector('.kl-text').textContent === 'Повторите код'"); await pin(f, '1234'); await f.wait_for_function("document.querySelector('.kl-text').textContent.includes('код включён')"); raw = await ev("localStorage.kuapp_lock"); check('1234' not in json.loads(raw)['hash'] and 'code' not in json.loads(raw), tag + 'код хранится отпечатком')
        await f.click('.kl-form > .kl-z'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await launch(pg, 'diary'); ev = f.evaluate; await f.wait_for_selector('#ku-lock .kl-pad'); await pg.wait_for_timeout(500); check(await ev('KuLock.on') and not await f.is_visible('#list') and not await f.is_visible('#fab') and not await ev('kuBack()'), tag + 'дневник закрыт кодом, под ним ничего не видно'); await shot('lock'); r = await ev("[...document.querySelectorAll('#ku-lock button, #ku-lock h2')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })"); check(r, tag + 'экран кода помещается целиком')
        await pin(f, '0000'); await f.wait_for_function("document.querySelector('.kl-text').textContent === 'Код не подошёл'"); await pg.keyboard.type('1234'); await f.wait_for_function('!KuLock.on'); check(await f.is_visible('#list'), tag + 'верный код открывает, цифры можно набрать с клавиатуры')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await launch(pg, 'finance'); ev = f.evaluate; await f.wait_for_selector('#ku-lock .kl-pad'); await pg.keyboard.press('+'); check(await ev('sheets.length') == 0 and not await f.is_visible('#main'), tag + 'тот же код закрывает «Мой учёт»')
        for _ in range(5): await pin(f, '0000'); await pg.wait_for_timeout(350)
        check('Слишком много' in await f.inner_text('.kl-text'), tag + 'пять ошибок — пауза')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await launch(pg, 'finance'); ev = f.evaluate; await f.wait_for_selector('#ku-lock .kl-pad'); await f.click('.kl-pad [data-n="1"]'); check('Слишком много' in await f.inner_text('.kl-text'), tag + 'закрыть и открыть приложение — пауза остаётся'); await f.click('.kl-pad [data-x]'); await f.fill('.kl-form input', 'не тот'); await f.click('.kl-main'); await f.wait_for_function("document.querySelector('.kl-text').textContent === 'Пароль не подошёл'"); await f.fill('.kl-form input', PASS); await f.click('.kl-main'); await f.wait_for_function("!KuLock.on && !localStorage.kuapp_lock"); check(await f.is_visible('.kl-check >> nth=0'), tag + 'забытый код снимается паролем, сразу можно задать новый')
        await f.click('.kl-form > .kl-z'); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(400)
        # другой игрок на этом устройстве
        await pg.evaluate('KuCloud.logout()'); await pg.wait_for_timeout(500); await register(pg, 'Другой'); f = await launch(pg, 'diary'); await d_days(f); check(await f.evaluate('Store.all().length') == 0, tag + 'другой игрок чужого не видит'); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def graph_leaf(f, pg, check, tag, w, h, shot):
    """7.6: панель страницы на графе (открыта «Политех»), правка на месте, переход по связям, живая физика."""
    await pg.emulate_media(reduced_motion='no-preference'); ev = f.evaluate; duo = w >= 800; card = lambda: f.inner_text('#card'); fb = await (await f.frame_element()).bounding_box(); pos = "t => { const n = G.N.find(n => n.p.title === t), r = document.querySelector('#net-c').getBoundingClientRect(); return [n.x * cam.k + cam.x + r.x, n.y * cam.k + cam.y + r.y]; }"
    await f.wait_for_function('!Net.on'); t = await card(); check('Кто здесь' in t and 'Азат' in t and 'Связей: ' in t, tag + 'в панели вся страница', t[:200]); r = await ev("(r => [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight])(document.querySelector('#card').getBoundingClientRect())"); check(r[2] <= r[4] + 1 and r[3] <= r[5] + 1 and (r[0] > r[4] * .4 if duo else r[1] > r[5] * .3), tag + ('панель справа' if duo else 'панель снизу'), r)
    q = await ev(pos, 'Политех'); check((q[0] < r[0] if duo else q[1] < r[1]) and q[0] > 0 and q[1] > 0, tag + 'выбранная точка не закрыта панелью', [q, r]); small = await ev("[...document.querySelectorAll('#card button')].filter(e => e.checkVisibility() && !e.closest('.md')).filter(e => { const r = e.getBoundingClientRect(); return innerWidth < 1000 && r.height < 43.5 || r.right > innerWidth + 1; }).map(e => e.outerHTML.slice(0, 90)).slice(0, 3)"); check(small == [], tag + 'кнопки панели под палец', small)
    check(await ev("hotNow().has(pick) && hotNow().size < G.N.length && G.N.filter(n => !hotNow().has(n.id)).every(n => n.f < .3) && G.N.filter(n => hotNow().has(n.id)).every(n => n.f === 1)"), tag + 'связи светятся, остальное потускнело')
    # правка, не уходя с графа
    await f.click('#card footer [data-act=edit]'); await f.wait_for_selector('.ed .cm-content'); check(await ev("!!document.querySelector('.slot') === duo()") and await f.is_visible('#net-c'), tag + 'правка открывается на месте панели'); await shot('leaf-edit'); await write(f, '#e-body', 'Черновик корпуса'); await f.wait_for_timeout(700); await ev('shut()'); await f.click('#card footer [data-act=edit]'); await f.wait_for_selector('#e-reset'); check(await f.input_value('#e-body') == 'Черновик корпуса', tag + 'недописанная правка дождалась'); await write(f, '#e-body', 'Главный корпус у парка. Здесь [[Марат]].'); await f.click('#e-ok'); await f.wait_for_function("!sheetEl && /у парка/.test(document.querySelector('#card').innerText)"); check(await ev("graphOn && Store.get(pick).title === 'Политех' && G.E.some(e => [e.a, e.b].map(n => n.p.title).sort().join() === 'Марат,Политех')"), tag + 'сохранено, граф остался, новая связь появилась')
    # по связям внутри панели
    await f.locator('#card .tie [data-go]', has_text='Азат').first.click(); await f.wait_for_function("Store.get(pick).title === 'Азат' && !Net.on"); q = await ev(pos, 'Азат'); r = await ev("(r => [r.left, r.top])(document.querySelector('#card').getBoundingClientRect())"); check(await ev('graphOn') and 'Азат' in await card() and (q[0] < r[0] if duo else q[1] < r[1]), tag + 'переход по связи ведёт граф к точке', [q, r]); await f.click('#card [data-act=leafBack]'); check(await ev("Store.get(pick).title") == 'Политех', tag + '«Назад» в панели'); await f.wait_for_function('!Net.on')
    if not duo:
        g = await f.locator('.lf-h .txt').bounding_box(); await pg.mouse.move(g['x'] + 20, g['y'] + 10); await pg.mouse.down(); await pg.mouse.move(g['x'] + 20, g['y'] - 160, steps=6); await pg.mouse.up(); await f.wait_for_function("document.querySelector('#card').offsetHeight > innerHeight * .8"); check(True, tag + 'панель тянется вверх на весь экран'); await shot('leaf-big'); await pg.wait_for_timeout(300); g = await f.locator('.lf-h .txt').bounding_box(); await pg.mouse.move(g['x'] + 20, g['y'] + 10); await pg.mouse.down(); await pg.mouse.move(g['x'] + 20, g['y'] + 130, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(350); check(await ev("pick && !leafBig && document.querySelector('#card').offsetHeight < innerHeight * .65"), tag + 'и обратно вниз')
    # физика: точку тянут — соседи идут следом, отпустили — всё успокаивается
    await ev('choose(0)'); await ev('fitAll()'); await f.wait_for_function('!Net.on'); q = await ev(pos, 'Политех'); was = await ev("G.N.filter(n => n.p.title !== 'Политех').map(n => [n.id, n.x, n.y])"); await pg.mouse.move(q[0] + fb['x'], q[1] + fb['y']); await pg.mouse.down(); await pg.mouse.move(q[0] + fb['x'] + 90, q[1] + fb['y'] + 40, steps=8); await pg.wait_for_timeout(500); near, far = await ev("was => { const id = G.N.find(n => n.p.title === 'Политех').id, s = Graph.near(G.E, id), d = was.map(([i, x, y]) => { const n = G.N.find(n => n.id === i); return [s.has(i), Math.hypot(n.x - x, n.y - y)]; }), m = k => { const l = d.filter(v => v[0] === k); return l.reduce((a, v) => a + v[1], 0) / (l.length || 1); }; return [m(true), m(false)]; }", was); check(near > 5 and near > far, tag + 'соседи тянутся за точкой', [near, far]); await shot('drag'); await pg.mouse.up(); await f.wait_for_function('!Net.on', timeout=12000); check(await ev("!pick && G.N.every(n => isFinite(n.x) && !n.held)"), tag + 'отпустили — граф успокоился')
    v = await ev("Math.max(...G.N.map(a => Math.max(...G.N.filter(b => b !== a).map(b => a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)))))"); check(v < 2, tag + 'точки не налезают друг на друга', v)
    if w >= 1000: q = await ev(pos, 'Азат'); await pg.mouse.move(q[0] + fb['x'], q[1] + fb['y']); await f.wait_for_function("Net.hov === Store.named('Азат').id"); await pg.wait_for_timeout(500); check(await ev("G.N.some(n => n.f < .3) && !pick"), tag + 'под мышью светятся связи'); await shot('hover'); await pg.mouse.move(fb['x'] + 5, fb['y'] + 5); await pg.wait_for_timeout(600); check(await ev("G.N.every(n => n.f === 1)"), tag + 'мышь ушла — всё снова яркое')
    await f.click('[data-act=force]'); check(await f.locator('#force input').count() == 3, tag + 'настройка движения'); await shot('force'); await ev("(e => { e.value = 2; e.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#force [data-k=len]'))"); await pg.wait_for_timeout(300); check(await ev("Net.F.len === 2 && Net.on > 0"), tag + 'ползунок сразу двигает граф'); await f.click('[data-act=forceBack]'); check(await ev('Net.F.len') == 1, tag + '«Как было»'); await ev('kuBack()'); check(await ev("graphOn && document.querySelector('#force').hidden"), tag + '«Назад» закрывает настройку')
    await ev("choose(Store.named('Политех').id)"); await f.wait_for_function('!Net.on'); await pg.emulate_media(reduced_motion='reduce')


async def t_diarymotion(b):
    """«Мой дневник» 7.6: переходы между разделами, вкладками и страницами — сторона, чистота после, «меньше движения»."""
    only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Переходы {w}×{h}: '; c = await context(b, (w, h)); pg = await home(c); pg.moves = True; await register(pg, 'Автор'); f = await launch(pg, 'diary'); ev = f.evaluate; await d_days(f); duo = w >= 800
        await ev("(async () => { await Store.save(() => [{ section: 'notes', title: 'Рецепт', day: null, names: [], body: 'Мука', links: [] }, { section: 'day', title: 'Было', day: shift(-1), names: [], body: '- Гулял', links: [] }, { section: 'day', title: 'Есть', day: today(), names: [], body: '- Дома', links: [] }], 'тест'); await Store.pull(); draw(); })()"); await f.wait_for_timeout(500)
        # куда едет: по первому кадру новой колонки и по уходящей копии
        LOOK = "async code => { const n = Motion.n; await eval(code); const g = [...document.querySelectorAll('.ghost')], a = document.getAnimations().filter(x => /^(list|read|cols|board)$/.test(x.effect.target.id)), x = a.length ? new DOMMatrix(a[0].effect.getKeyframes()[0].transform).m41 : 0; return [Motion.n - n, Math.sign(x), g.length > 0, g.every(e => e.inert && !e.querySelector('[id],[data-act],[data-go]'))]; }"
        for code, side, name in (("sec = 'notes', view('list')", 1, 'к следующему разделу'), ("sec = 'day', view('list')", -1, 'к прежнему разделу'), ("Acts.tab({ t: 'time' })", 1, 'к вкладке справа'), ("Acts.tab({ t: 'cal' })", -1, 'к вкладке слева'), ("go(Store.day(shift(-1)).id)", 0, 'открыли день'), ("go(Store.day(today()).id)", 1, 'к позднему дню'), ("sec = 'notes', view('list')", 1, 'к заметкам'), ("go(Store.named('Рецепт').id)", 1, 'вглубь'), ("kuBack()", -1, '«Назад»')):
            r = await ev(LOOK, code); check(r[0] <= 1 and (not side or not r[0] or r[1] == side) and r[3] and (r[0] == 1 or duo), tag + name, r)
            if shots and name == 'к заметкам': await pg.screenshot(path=f'{shots}/motion-{w}.png')
            await pg.wait_for_timeout(330); check(await ev("!document.querySelector('.ghost') && !document.getAnimations().some(a => /^(list|read|cols)$/.test(a.effect.target.id))"), tag + name + ': следов не осталось')
        for th in ('list', 'tree', 'ata', 'list'): await ev("t => { sec = 'family'; tab.family = t; view('list'); }", th); await pg.wait_for_timeout(60)
        await ev("Acts.net({})"); check(await f.is_visible('#net-c') and await ev("Net.on > 0"), tag + 'граф открывается с переходом'); await pg.wait_for_timeout(330); await ev("choose(Store.named('Рецепт').id)"); await pg.wait_for_timeout(300); check('Мука' in await f.inner_text('#card'), tag + 'панель на графе'); await f.click('#card [data-act=leafGo]'); check(not await ev('graphOn') and await ev('Store.get(cur).title') == 'Рецепт' and not await f.is_visible('#board'), tag + '«Открыть» ведёт на страницу'); await pg.wait_for_timeout(330); await ev("Acts.net({})"); await pg.wait_for_timeout(300); await ev('kuBack()'); check(not await ev('graphOn'), tag + 'с графа назад')
        for i in range(12): await ev("i => { sec = ['day', 'notes', 'task'][i % 3]; view('list'); }", i)
        check(await ev("document.querySelectorAll('.ghost').length") <= 2, tag + 'частые нажатия копий не копят'); await pg.wait_for_timeout(400); r = await ev("(async () => { const n = Motion.n; await Store.pull(); draw(); draw(); return Motion.n - n; })()"); check(r == 0, tag + 'обновление данных экран не двигает', r)
        if w >= 1000:      # большой дневник: граф из 900 страниц открывается быстро и двигается без остановок экрана
            r = await ev("async () => { const all = Store.all, P = [...Array(900)].map((_, i) => ({ id: 1e6 + i, section: ['notes', 'people', 'places'][i % 3], title: 'С' + i, names: [], body: i ? `[[С${Math.floor(i * .3)}]]` : '', links: [], day: null, note: '' })); Store.all = () => P; const t = performance.now(); Acts.net({}); const open = performance.now() - t; let worst = 0, last = performance.now(), n = 0; await new Promise(ok => { const f = () => { const x = performance.now(); worst = Math.max(worst, x - last); last = x; ++n < 60 ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); }); const ok = G.N.length === 900 && G.N.every(n => isFinite(n.x + n.y)); Store.all = all; kuBack(); return [Math.round(open), Math.round(worst), ok]; }"); check(r[0] < 2500 and r[1] < 500 and r[2], tag + 'граф из 900 страниц', r); print('граф 900: открытие, худший кадр, мс', r); await pg.wait_for_timeout(400)
        await pg.emulate_media(reduced_motion='reduce'); r = await ev(LOOK, "sec = 'notes', view('list')"); check(r[:3] == [0, 0, False], tag + '«меньше движения» — без переходов', r); check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_diarynet(b):
    """«Мой дневник» 5.8: связи с двух сторон, древо, «Жети ата», главы, заметки к людям, места, «Личное», граф. Люди выдуманы. SCREEN=390 — один экран."""
    only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Связи {w}×{h}: '; c = await context(b, (w, h)); pg = await home(c); wide = w >= 800; await register(pg, 'Автор'); f = await launch(pg, 'diary'); ev = f.evaluate; await d_days(f)
        async def shot(n):
            if shots: await pg.wait_for_timeout(300); await pg.screenshot(path=f'{shots}/net-{n}-{w}.png')
        async def fit(name, sel='body'):
            r = await ev("""s => { const v = [...document.querySelectorAll(s + ' button,' + s + ' input,' + s + ' h2,' + s + ' h3')].filter(e => !e.closest('.stage,.leg') && e.checkVisibility() && e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }); return [document.documentElement.scrollWidth <= innerWidth, v.slice(0, 3).map(e => e.outerHTML.slice(0, 90))] }""", sel); check(r == [True, []], tag + name + ' помещается', r)
        page = lambda t: ev("t => Store.named(t)?.id", t)
        async def link(who, role, to, new=False, **o):      # на странице who: кем ему приходится to
            await ev("t => go(Store.named(t).id)", who); await f.click('#read [data-act=link]:not([data-link])'); await f.click(f'#lk [data-r="{role}"]'); await f.fill('#l-find', to); await f.click('#lk [data-new]' if new else f'#lk [data-to]:has(b:text-is("{to}"))')
            for k, v in o.items(): await f.fill('#l-' + k, v)
            await f.click('#l-ok'); await f.wait_for_function("!sheetEl")
        # о себе и семья
        await d_sec(f, 'me'); await f.click('text=Рассказать о себе'); await write(f, '#e-body', 'Живу у озера.'); await f.fill('#e-years', '1996'); await f.click('#e-sex [data-x=m]'); await f.click('#e-ok'); await f.wait_for_function("!!self() && self().sex === 'm'"); check(True, tag + 'страница о себе создана')
        await d_sec(f, 'family'); await f.click('[data-t=tree]'); check('Древо появится' in await f.inner_text('#board') and await f.is_visible('#board .seg'), tag + 'пустое древо объясняет, что делать'); await f.click('#board [data-t=list]')
        await link('Обо мне', 'Папа', 'Марат', True); await link('Обо мне', 'Мама', 'Роза', True); await link('Марат', 'Папа', 'Сапар', True); await link('Обо мне', 'Жена', 'Айгерим', True, since='2020'); await link('Обо мне', 'Сын', 'Алихан', True); await link('Айгерим', 'Сын', 'Алихан'); await link('Марат', 'Дочь', 'Жылдыз', True)
        await link('Марат', 'Брат', 'Болот', True)
        r = await ev("[...kinOf(self().id)].map(([i, k]) => Store.get(i).title + ': ' + k).sort()"); check(r == ['Айгерим: жена', 'Алихан: сын', 'Болот: брат папы', 'Жылдыз: сестра', 'Марат: папа', 'Роза: мама', 'Сапар: отец папы'], tag + 'родство выведено само', r)
        check(await ev("Store.named('Роза').sex === 'f' && Store.named('Марат').links.length === 2 && !Store.named('Обо мне').links.some(l => l.kind === 'parent' && l.to === Store.named('Марат').id)"), tag + 'пол понят из связи, связь хранится один раз')
        await ev("go(Store.named('Марат').id)"); t = await f.inner_text('#read'); check('Обо мне' not in t.split('Связи')[0] and 'Сын' in t and 'Сапар' in t and 'Болот' in t, tag + 'связь видна с другой стороны', t[:300]); await shot('person'); await fit('страница человека')
        await f.click('#read [data-act=link]:not([data-link])'); await f.click('#lk [data-r="Сын"]'); await f.fill('#l-find', 'Сапар'); await f.locator('#lk [data-to]').first.click(); await fit('окно связи', '.sheet'); await shot('link'); await f.click('#l-ok'); await f.wait_for_selector('.ku-dialog.open'); check('предком' in await f.inner_text('.ku-dialog.open'), tag + 'предка нельзя записать сыном'); await f.locator('.ku-dialog .ku-btn').first.click(); await f.click('.sheet [data-act=shut]')
        # древо
        await d_sec(f, 'family'); await shot('family'); await fit('список семьи'); t = await f.inner_text('#list'); check('Близкие' in t and 'По папе' in t and 'Отец папы' in t, tag + 'семья разложена по родству', t[:200]); await f.click('[data-t=tree]'); await f.wait_for_selector('.kin.me')
        r = await ev("(() => { const c = [...document.querySelectorAll('.kin')].map(e => [e.textContent, e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]), at = t => c.find(x => x[0].startsWith(t)), bad = []; c.forEach((a, i) => c.slice(i + 1).forEach(b => { if (a[1] < b[1] + b[3] && b[1] < a[1] + a[3] && a[2] < b[2] + b[4] && b[2] < a[2] + a[4]) bad.push([a[0], b[0]]); })); return [c.length, bad, at('Сапар')[2] < at('Марат')[2] && at('Марат')[2] < at('Я')[2] && at('Я')[2] < at('Алихан')[2] && at('Я')[2] === at('Айгерим')[2]]; })()"); check(r == [8, [], True], tag + 'древо: все на месте, карточки не налезают', r); await shot('tree'); await fit('древо')
        await ev("fitAll()"); r = await ev("[...document.querySelectorAll('.kin')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })"); check(r, tag + '«Показать всё» вмещает древо целиком')
        await f.locator('.kin', has_text='Болот').dispatch_event('click'); check('Брат папы' in await f.inner_text('#card'), tag + 'нажатие на карточку говорит, кто это'); await shot('pick'); await fit('карточка'); await f.click('#card [data-act=root]'); check(await f.inner_text('.kin.me b') == 'Болот' and await f.is_visible('.back'), tag + 'родственник в центре'); await ev('kuBack()'); check(await f.inner_text('.kin.me b') == 'Я', tag + '«Назад» возвращает в центр меня')
        x = await ev('cam.x'); box = await f.locator('.field').bounding_box(); px, py = box['x'] + box['width'] * .5, box['y'] + box['height'] * .62; await pg.mouse.move(px, py); await pg.mouse.down(); await pg.mouse.move(px - 50, py - 10, steps=5); await pg.mouse.up(); check(abs(await ev('cam.x') - x + 50) < 14 and not await ev('pick'), tag + 'древо двигается, перетаскивание не нажимает'); k = await ev('cam.k'); await f.click('[data-act=zoom] >> nth=0'); check(await ev('cam.k') > k, tag + 'древо приближается')
        await f.click('#board [data-t=ata]'); t = await f.inner_text('.ata'); check(await f.locator('.ata li').count() == 8 and 'Марат' in t and 'Сапар' in t and await f.locator('.ata .no').count() == 5 and await f.locator('.ata [data-act=link]').count() == 1, tag + '«Жети ата»: известные и пустые места', t); await shot('ata'); await fit('жети ата'); await f.click('.ata [data-act=link]'); check(await f.get_attribute('#lk [data-r="Папа"]', 'aria-pressed') == 'true' and 'Сапар' in await f.inner_text('.sheet'), tag + 'пустое место сразу предлагает отца последнего предка'); await f.click('.sheet [data-act=shut]'); await f.click('[data-t=list]')
        # люди и места
        await d_sec(f, 'people'); await f.click('#list .add[data-act=edit]'); await f.fill('#e-title', 'Азат'); await f.click('#e-ok'); await f.wait_for_function("!!Store.named('Азат')"); await link('Азат', 'Друг', 'Тимур', True, since='2014', note='вместе учились'); await link('Азат', 'Место', 'Политех', True, word='учился'); await link('Обо мне', 'Место', 'Политех', word='учился')
        await ev("go(Store.named('Тимур').id)"); t = await f.inner_text('#read'); check('Азат' in t and 'Друг: с 2014, вместе учились' in t, tag + 'год и подпись видны у обоих', t); await d_sec(f, 'people'); check('Политех' in await f.locator('#list .grp').first.inner_text() and 'Без места' in await f.inner_text('#list'), tag + 'люди собраны по местам'); await f.click('[data-t=places]'); check('людей: 2' in await f.inner_text('#list'), tag + 'места со счётом людей'); await shot('places'); await ev("go(Store.named('Политех').id)"); t = await f.inner_text('#read'); check('Кто здесь' in t and 'Азат' in t and 'Учился' in t, tag + 'страница места', t)
        await f.click('#read [data-act=link]:not([data-link])'); await f.fill('#w-find', 'тим'); await f.click('[data-who]'); check('Политех' in await f.inner_text('.picked'), tag + 'к месту человека добавляют с его страницы'); await f.click('#l-ok'); await f.wait_for_function("!sheetEl && linksOf(Store.named('Политех')).length === 3")
        await ev("go(Store.named('Азат').id)"); await f.locator('.tie', has_text='Тимур').locator('.ib').click(); check(await f.input_value('#l-since') == '2014', tag + 'связь открывается на правку'); await f.fill('#l-since', '2015'); await f.click('#l-ok'); await f.wait_for_function("!sheetEl && Store.links().find(l => l.kind === 'friend').since === '2015'"); await f.locator('.tie', has_text='Тимур').locator('.ib').click(); await f.click('#l-del'); await f.locator('.ku-dialog .ku-btn', has_text='Убрать').click(); await f.wait_for_function("!Store.links().some(l => l.kind === 'friend')"); check(True, tag + 'связь убрана'); await f.click('#menu'); await f.click('[data-act=log]'); await f.locator('[data-act=undo]').first.click(); await f.locator('.ku-dialog .ku-btn', has_text='Отменить действие').click(); await f.wait_for_function("Store.links().some(l => l.kind === 'friend')"); check(True, tag + 'и вернулась отменой'); await f.wait_for_selector('.sheet .ver'); await f.click('.sheet [data-act=shut]')
        # главы и заметки
        for who in ('Обо мне', 'Роза'):
            await ev("t => go(Store.named(t).id)", who); await f.click('#read [data-act=chapter]'); await f.fill('#e-title', 'Детство'); await f.fill('#e-years', '1971–1988' if who == 'Роза' else '1996–2003'); await write(f, '#e-body', 'Лето у [[Сапар|Сапара]].'); await f.click('#e-ok'); await f.wait_for_function("!sheetEl")
        check(await ev("Store.all().filter(p => p.title === 'Детство').length") == 2 and 'Биография: Роза' in await f.inner_text('#read'), tag + 'глава «Детство» своя у каждого'); await f.click('.crumb'); check('1971–1988' in await f.inner_text('.time'), tag + 'главы стоят по годам'); await f.click('#read [data-act=noteTo]'); await f.fill('#e-title', 'Рецепт плова'); await f.click('#e-ok'); await f.wait_for_function("!sheetEl"); await f.click('#read [data-act=about]'); await fit('о ком заметка', '.sheet'); await f.fill('#a-find', 'жыл'); await f.click('#a-list [data-to]'); await f.wait_for_function("linksOf(Store.named('Рецепт плова')).length === 2"); await f.click('.sheet [data-act=shut]'); await ev("go(Store.named('Жылдыз').id)"); check('Рецепт плова' in await f.inner_text('#read'), tag + 'одна заметка видна у обоих')
        await d_sec(f, 'notes'); await f.click('[data-act=tab][data-t=plain]'); check('Роза' in await f.inner_text('.note .who') and 'Жылдыз' in await f.inner_text('.note .who'), tag + 'в списке видно, о ком заметка'); await d_sec(f, 'me'); check('1996–2003' in await f.inner_text('#list') and '1971' not in await f.inner_text('#list'), tag + 'в «Я» только мои главы'); await shot('me')
        # граф
        await d_net(f); await f.wait_for_selector('#net-c'); n = await ev('[G.N.length, G.E.length, G.N.every(n => isFinite(n.x) && isFinite(n.y))]'); check(n[0] == await ev('Store.all().length') and n[1] >= 15 and n[2], tag + 'на графе все страницы и связи', n); await shot('graph'); await fit('граф')
        q = await ev("(() => { const n = G.N.find(n => n.p.title === 'Политех'), r = document.querySelector('#net-c').getBoundingClientRect(); return [n.x * cam.k + cam.x + r.x, n.y * cam.k + cam.y + r.y]; })()"); fb = await (await f.frame_element()).bounding_box(); await pg.mouse.click(q[0] + fb['x'], q[1] + fb['y']); check('Политех' in await f.inner_text('#card'), tag + 'нажатие на точку показывает страницу', q); await shot('near'); await graph_leaf(f, pg, check, tag, w, h, shot); await ev('kuBack()'); check(await ev('graphOn && !pick'), tag + '«Назад» сначала снимает выбор')
        await f.click('[data-s=people]'); check(await ev("G.N.every(n => n.p.section !== 'people')"), tag + 'раздел на графе выключается'); await f.click('[data-s=people]'); await f.fill('#g-q', 'озера'); await pg.wait_for_timeout(150); check(await ev('graphOn') and not pg.errs, tag + 'поиск на графе'); await f.fill('#g-q', ''); await ev('kuBack()'); check(not await ev('graphOn') and not await f.is_visible('#board'), tag + '«Назад» закрывает граф')
        # личное
        await ev("Acts.edit({ page: Store.named('Тимур').id })"); await f.click('[data-ed=props]'); await f.check('#e-hid'); await f.click('#e-ok'); await f.wait_for_function("!sheetEl && !Store.named('Тимур')"); await d_sec(f, 'people'); r = [await f.inner_text('#list'), await ev("(q = 'тимур', view('list'), document.querySelector('#hits').innerText)"), await ev("(q = null, Acts.net({}), G.N.map(n => n.p.title).join())")]; check(not any('Тимур' in x for x in r), tag + 'личной страницы нет в списке, поиске и на графе', r); await ev('kuBack()'); await f.click('#menu'); await f.click('[data-act=log]'); await f.wait_for_selector('.sheet .ver'); t = await f.inner_text('.sheet'); check('Личная страница' in t and 'Тимур' not in t, tag + 'и в журнале её названия нет', t[:300]); await f.click('.sheet [data-act=shut]'); await f.click('#menu'); await f.click('[data-act=priv]'); check('Тимур' in await f.inner_text('#list'), tag + 'показ личного включается')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await launch(pg, 'diary'); await d_days(f); ev = f.evaluate; await f.wait_for_function("Store.state === 'ok'"); check(await ev("!Store.named('Тимур') && Store.hidden() === 1"), tag + 'закрыли дневник — личное снова скрыто')
        # темы: цвета точек видны на фоне
        for th in ('dark', 'warm', 'neon', 'light'):
            r = await ev("""t => { document.documentElement.dataset.theme = t; const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; }, lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
              const g = getComputedStyle(document.documentElement), bg = lum(rgb(g.getPropertyValue('--sheet'))); return ['day', 'me', 'family', 'people', 'places', 'notes', 'work'].map(v => { const l = lum(rgb(g.getPropertyValue('--g-' + v))); return [v, +((Math.max(l, bg) + .05) / (Math.min(l, bg) + .05)).toFixed(1)]; }).filter(x => x[1] < 3); }""", th); check(r == [], tag + f'тема {th}: точки графа видны', r)
            if shots: await ev("(Acts.net({}), 1)"); await shot('graph-' + th); await ev("(graphOn = false, sec = 'family', tab.family = 'tree', boardKey = '', view('list'), 1)"); await shot('tree-' + th); await ev("(tab.family = 'list', draw(), 1)")
        check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()

async def t_diarytime(b):
    """«Мой дневник» 5.9: хронология — годы, месяцы, дни, главы полосами, отбор по человеку, записи без даты, поправка даты, «Назад». Люди выдуманы. SCREEN=390 — один экран."""
    only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Хронология {w}×{h}: '; c = await context(b, (w, h)); pg = await home(c); wide = w >= 800; await register(pg, 'Автор'); f = await launch(pg, 'diary'); ev = f.evaluate; await d_days(f)
        async def shot(n):
            if shots: await pg.wait_for_timeout(300); await pg.screenshot(path=f'{shots}/time-{n}-{w}.png')
        async def fit(name, sel='body'):
            r = await ev("""s => { const v = [...document.querySelectorAll(s + ' button,' + s + ' input,' + s + ' h2,' + s + ' h3')].filter(e => !e.closest('.flt') && e.checkVisibility() && e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }); return [document.documentElement.scrollWidth <= innerWidth, v.slice(0, 3).map(e => e.outerHTML.slice(0, 90))] }""", sel); check(r == [True, []], tag + name + ' помещается', r)
        text = lambda: f.inner_text('#list')
        await f.click('[data-t=time]'); check('нет ничего с датой' in await text(), tag + 'пустая лента объясняет, что она пуста'); await ev('kuBack()'); check(await f.is_visible('.cal') and await f.is_visible('[data-t=time]'), tag + '«Назад» с хронологии ведёт к дням')
        await ev("""async () => { const P = (section, title, o = {}) => ({ section, title, day: null, note: '', names: [], body: '', links: [], ...o });
          const r = await Store.save(() => [P('me', 'Обо мне', { self: true, sex: 'm', years: '1996', body: '- **Родился:** 14 мая 1996, Каракол' }), P('people', 'Санжар', { body: '## Истории\\n**Рюкзак.** Нашли <b>через год</b>.' }), P('family', 'Дед', { sex: 'm', years: '1938–2015' }), P('notes', 'Рецепт', { body: 'Рис с вечера' }), P('people', 'Тайный', { years: '1990', hidden: true }),
            ...[['2024-06-15', 'Поход', 'Шли с [[Санжар|Санжаром]]'], ['2024-06-16', 'Спуск', 'Дождь'], ['2024-09-02', 'Садик', 'Первый день']].map(([day, title, body]) => P('day', title, { day, body }))], 'тест'); const id = r.pages.map(p => p.id);
          await Store.save(() => [P('me', 'Школа', { own: id[0], years: '2003–2014', body: 'В марте 2005 переехали.' }), P('me', 'Работа', { own: id[0], years: '2014 – сейчас' }), whole(Store.get(id[1]), { links: [{ to: id[0], kind: 'friend', word: '', since: '2008', note: '' }] })], 'тест'); }"""); await f.click('[data-t=time]')
        r = await ev("[...document.querySelectorAll('.yh > b')].map(e => e.textContent)"); check(r == ['2026', '2024', '2014', '2008', '2005', '2003', '1996', '1938'] or r == ['2024', '2015', '2014', '2008', '2005', '2003', '1996', '1938'] or r[-8:] == ['2024', '2015', '2014', '2008', '2005', '2003', '1996', '1938'], tag + 'годы по порядку, новое сверху', r)
        t = await text(); check('Июнь' in t and 'Спуск' in t and t.index('Садик') < t.index('Спуск') < t.index('Поход') and '28 лет' in t and 'записей нет' in t, tag + 'последний год раскрыт до дней', t[:400]); check('Тайный' not in t and '1990' not in t, tag + 'личного на ленте нет'); await shot('top'); await fit('лента')
        await f.click('#y2014 .yh'); check('Работа' in await f.inner_text('#y2014 .ms') and await f.locator('#y2014 .lanes i').count() == 2 and await f.locator('#y2008 .lanes i').count() == 1, tag + 'главы идут полосами'); await f.click('#y2014 .yh'); check(await f.locator('#y2014 .ms').count() == 0, tag + 'год сворачивается'); await f.click('#y2024 .mh >> nth=0'); check('Садик' not in await text(), tag + 'месяц сворачивается'); await f.click('#y2024 .mh >> nth=0')
        await ev("document.querySelector('#list').scrollTop = 120")
        await f.locator('.ev .txt', has_text='Поход').click(); check('Шли с Санжаром' in await f.inner_text('#read') and await ev("sec === 'day' && tab.day === 'time'"), tag + 'событие открывает страницу'); at = await ev('Line.at'); check(at > 50, tag + 'место ленты запомнено', at)
        if not wide: await ev('kuBack()'); check(await f.is_visible('.tl') and abs(await ev("document.querySelector('#list').scrollTop") - at) < 3, tag + '«Назад» возвращает на то же место ленты')
        # без даты
        check('2' == await f.inner_text('.ord b') and '<b>' not in await f.inner_text('#undated .ln >> nth=0'), tag + 'без даты: история и заметка'); await f.click('[data-act=tnone]'); await pg.wait_for_timeout(500); await shot('none'); await f.click('[data-act=queue]'); check('Рюкзак' in await f.inner_text('.ask') and '<b>через год</b>' in await f.inner_text('.ask'), tag + 'разметка из текста не выполняется'); await fit('окно даты', '.sheet')
        await f.click('#w-ok'); check(await f.is_visible('.sheet') and 'четырьмя' in await f.inner_text('#toast'), tag + 'без года не сохраняет'); await f.click('.sheet [data-m=span]'); await f.fill('#x-y', '2011'); await f.fill('#x-y2', '2010'); await shot('when'); await fit('период', '.sheet'); await f.click('#w-ok'); check('раньше' in await f.inner_text('#toast'), tag + 'конец раньше начала не принимает'); await f.click('.sheet [data-m=mon]'); await f.select_option('#x-m', '07'); await f.click('#w-ok')
        await f.wait_for_function("document.querySelector('.ask')?.innerText.includes('Рецепт')"); check(True, tag + 'сразу предлагает следующую запись'); await f.click('#w-no'); await f.wait_for_function('!sheetEl'); check(await f.locator('#undated').count() == 0 and await ev("Store.named('Санжар').body.includes('Рюкзак.** Нашли') && !Store.named('Санжар').body.includes('2011')"), tag + 'дата не нужна — больше не спрашивает, текст не изменён'); check('Рюкзак' in await f.inner_text('#y2011'), tag + 'запись встала в свой год')
        await f.locator('#y2011 .ev .ib').click(); check(await f.input_value('#x-y') == '2011' and await f.input_value('#x-m') == '07', tag + 'поправка открывается с прежней датой'); await f.click('.sheet [data-m=year]'); await f.fill('#x-y', '2012'); await f.click('#w-ok'); await f.wait_for_function("!sheetEl && !!document.querySelector('#y2012 .ev')"); await f.locator('#y2012 .ev .ib').click(); await f.click('#w-no'); await f.wait_for_function("!sheetEl && !document.querySelector('#y2012 .ev')"); check(True, tag + 'дата поправлена, событие убрано с ленты')
        await f.locator('#y2003 .yh').click(); await f.locator('#y2003 .ev .ib').click(); await f.click('.sheet [data-m=span]'); await f.fill('#x-y', '2004'); await f.click('#w-ok'); await f.wait_for_function("Store.named('Школа').years === '2004–2014'"); check(True, tag + 'дата главы меняется и на её странице')
        # отбор и порядок
        await f.click('.flt [data-s=family]'); t = await text(); check('Дед' in t and 'Садик' not in t, tag + 'отбор по разделу'); await f.click('[data-act=tpick]'); await f.fill('#w-find', 'санж'); await fit('чья хронология', '.sheet'); await f.click('#w-list [data-act=twho]'); await f.wait_for_selector('.flt [data-act=twho]'); r = await ev("shownEvents().on.map(e => e.t).join()"); check(r == 'Обо мне,Поход' or r == 'Санжар,Поход', tag + 'лента одного человека', r); await ev('kuBack()'); check(await ev('!Line.who') and await f.is_visible('.tl'), tag + '«Назад» снимает отбор')
        await ev("go(Store.named('Санжар').id)"); await f.click('#read .chr'); check(await ev("Store.get(Line.who).title") == 'Санжар' and await f.is_visible('.tl'), tag + 'хронология со страницы человека'); await shot('who'); await ev('kuBack()'); check('Санжар' in await f.inner_text('#read h2') and await ev("sec === 'people'"), tag + '«Назад» возвращает на страницу'); await d_sec(f, 'day'); await f.click('[data-t=time]'); await f.click('[data-s=""]'); await f.click('[data-act=tup]'); check(await f.locator('.yh > b').first.inner_text() == '1938' and 'Родился Дед' in await text(), tag + 'с начала жизни'); await shot('up')
        for th in ('dark', 'warm', 'neon', 'light'):
            await ev("t => { document.documentElement.dataset.theme = t; }", th); await fit('тема ' + th); await shot('theme-' + th)
        await c.set_offline(True); await f.locator('#y1938 .ev .ib').first.click(); await f.fill('#x-y', '1937'); await f.click('#w-ok'); await f.wait_for_selector('.ku-dialog.open'); check(await f.is_visible('.ask') and await f.input_value('#x-y') == '1937', tag + 'без сети дата не теряется и не записывается'); await f.locator('.ku-dialog .ku-btn').first.click(); await c.set_offline(False)
        check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_access(b):
    """Доступ: таблица администратора, меню гостя и игрока, ссылка на закрытое, отказ сервера."""
    sql(f"delete from private.access_rules where app_id in {FRESH}")      # другие группы её открывают
    only = os.environ.get('SIZE')
    for size in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(size[0]) != only: continue
        tag = f'Доступ {size[0]}×{size[1]}: '; sql("delete from private.access_own; update private.access_rules set guest = true, member = true; delete from private.access_rules where app_id = 'wordle'")
        cu = await context(b, size); pu = await home(cu); await pu.wait_for_selector('#shell'); name = f'Азат {size[0]}'
        check(await pu.evaluate("allGames().length === fullCatalog.flatMap(c => c.games).length - " + str(1 + len(FRESH)) + " && !allGames().some(g => g.lock) && !canPlay('wordle') && !canPlay('battleship')"), tag + 'гостю открыто всё, кроме нового')
        who = await register(pu, name); pid = await pu.evaluate('KuCloud.user.playerId')
        ca = await context(b, size); pg = await home(ca); await login_admin(pg); ev = pg.evaluate
        await ev("go('admin')"); await pg.click('[data-adm=access]'); await pg.click('[data-view=table]'); await pg.wait_for_selector('.acc .cell')
        check('Слово' in await pg.inner_text('.acc-new'), tag + 'о новой игре сказано')
        check(await ev("document.querySelectorAll('.acc .app button').length === fullCatalog.flatMap(c => c.games).length && document.documentElement.scrollWidth <= innerWidth"), tag + 'столбцы — весь каталог, страница не шире экрана')
        cell = lambda k, a: pg.locator(f'.acc [data-cell="{k}"][data-a="{a}"]')
        cls = lambda k, a: ev("([k, a]) => [...document.querySelectorAll('.acc .cell')].find(b => b.dataset.cell === k && b.dataset.a === a).className", [k, a])
        idle = lambda: pg.wait_for_function("AdminAccess && $('toast').classList.contains('show')", timeout=8000)
        db = lambda q: sql(q)[0]
        async def settle(q, want):
            for _ in range(60):
                got = (sql(q) or [''])[0]
                if got == want: return True
                await pg.wait_for_timeout(50)
            print('   ждали', want, 'в базе', got); return False
        # закреплённые шапка, правила и имена
        await ev("(() => { const a = document.querySelector('.acc'); a.scrollLeft = 9999; a.scrollTop = 200; })()"); await pg.wait_for_timeout(120)
        check(await ev("(() => { const a = document.querySelector('.acc').getBoundingClientRect(), t = e => document.querySelector(e).getBoundingClientRect(); return Math.abs(t('.acc .cat .nm').top - a.top) < 3 && Math.abs(t('.acc .d1 .nm').left - a.left) < 3 && t('.acc .d1').top >= t('.acc .app').top; })()"), tag + 'шапка, правила и имена на месте при прокрутке')
        # правило и отмена
        await cell('guest', 'farm').click(); check(await settle("select guest from private.access_rules where app_id = 'farm'", 'f') and 'no' in await cls('guest', 'farm'), tag + 'правило закрыто одним нажатием')
        await pg.wait_for_selector('#toast.show button'); await pg.click('#toast button'); check(await settle("select guest from private.access_rules where app_id = 'farm'", 't'), tag + '«Отменить» возвращает')
        await cell('guest', 'farm').click(); await settle("select guest from private.access_rules where app_id = 'farm'", 'f')
        for k in ('guest', 'user'): await cell(k, 'finance').click(); await settle(f"select {'guest' if k == 'guest' else 'member'} from private.access_rules where app_id = 'finance'", 'f')
        # личная отметка: три нажатия по кругу
        own = lambda a: f"select coalesce((select open::text from private.access_own where player_id = '{pid}' and app_id = '{a}'), 'как у всех')"
        for want, c in (('false', 'cell no own'), ('true', 'cell yes own'), ('как у всех', 'cell yes'), ('false', 'cell no own')):
            await cell(pid, 'tetris').click(); check(await settle(own('tetris'), want) and (await cls(pid, 'tetris')).strip() == c, tag + 'ячейка игрока: ' + want, await cls(pid, 'tetris'))
        # быстрые нажатия не теряют порядок
        for _ in range(4): await cell(pid, 'snake').click()
        check(await settle(own('snake'), 'false'), tag + 'четыре быстрых нажатия записаны по порядку')
        await cell(pid, 'snake').click(); await cell(pid, 'snake').click(); await settle(own('snake'), 'как у всех')
        # окно человека: категория целиком, вернуть, личное
        await pg.click(f'.acc [data-row="{pid}"]'); await pg.wait_for_selector('.acc-d'); check('Личных отличий: 1' in await pg.inner_text('.acc-d'), tag + 'окно игрока')
        check(await ev("(() => { const d = document.querySelector('.acc-d'); return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll('.ln')].every(l => l.scrollWidth <= l.clientWidth + 1); })()"), tag + 'окно игрока не шире экрана')
        await pg.click('.acc-d [data-all=false][data-g="1"]'); check(await settle(f"select count(*) from private.access_own where player_id = '{pid}' and not open", '4'), tag + 'категория закрыта целиком')
        await pg.click('.acc-d [data-reset]'); check(await settle(f"select count(*) from private.access_own where player_id = '{pid}'", '0'), tag + '«Сделать как у всех»')
        await pg.click('.acc-d [data-a=finance][data-s=true]'); await pg.click('.acc-d [data-a=tetris][data-s=false]'); await settle(own('tetris'), 'false'); check(db(own('finance')) == 'true', tag + 'открыто одному')
        await pg.go_back(); await pg.wait_for_selector('.acc-d', state='detached', timeout=3000); check(await ev("page === 'admin'"), tag + '«Назад» закрывает окно, а не раздел')
        # окно приложения
        await pg.click('.acc [data-app=finance]'); await pg.wait_for_selector('.acc-d .ln:has-text("Азат")'); check(await pg.locator('.acc-d .tri').count() == 3, tag + 'окно приложения: правила и личный доступ'); await pg.click('.acc-d [data-x]')
        # поиск и «с личным доступом»
        await pg.click('#acc-own'); await pg.wait_for_function("document.querySelectorAll('.acc tbody tr').length === 3"); await pg.fill('#acc-find', 'никого-такого'); await pg.wait_for_selector('.acc-none'); await pg.fill('#acc-find', who); await pg.wait_for_function("document.querySelectorAll('.acc tbody tr').length === 3"); check(True, tag + 'поиск по логину')
        # меню чужими глазами
        await pg.click('.acc [data-row=guest]'); await pg.click('.acc-d [data-see]'); await pg.wait_for_selector('#peek:not([hidden])')
        check(await pg.locator('.tile.lock[data-id=farm]').count() == 1 and not await pg.locator('[data-id=wordle]').count(), tag + 'меню глазами гостя'); await pg.click('[data-id=snake]'); check(not await ev('appOpen()'), tag + 'из чужого меню игра не запускается')
        await pg.go_back(); await pg.wait_for_selector('.acc .cell'); check(await ev("page === 'admin' && !Access.peek"), tag + '«Назад» возвращает в «Доступ»')
        await pg.click('[data-adm=home]'); await pg.click('[data-adm=log]'); await pg.wait_for_selector('#admin-body table'); check('Без регистрации: закрыто' in await pg.inner_text('#admin-body'), tag + 'изменения в журнале')
        # игрок: личное открыто, закрытого нет нигде
        await pu.evaluate("store.set(LS.launches, JSON.stringify({ tetris: Date.now(), snake: Date.now() - 1 })); store.set(LS.favs, JSON.stringify(['tetris', 'snake']))"); await pu.goto('about:blank'); await pu.goto(URL + '?app=tetris'); await pu.wait_for_selector('.deny')
        check('Попросите администратора' in await pu.inner_text('.deny') and not await pu.evaluate('appOpen()'), tag + 'ссылка на закрытое: «Нет доступа»'); await pu.click('.deny [data-go=home]'); await pu.wait_for_selector('.last')
        check(not await pu.locator('[data-id=tetris]').count() and await pu.locator('[data-id=snake]').count() == 2, tag + 'закрытого нет в последних и избранном')
        await pu.evaluate("go('tools')"); check(await pu.locator('[data-id=finance]').count() == 1, tag + 'открытое лично видно'); await pu.evaluate("setQuery('тетрис')"); check(not await pu.locator('.tile').count(), tag + 'закрытого нет в поиске')
        r = await pu.evaluate("KuCloud.rpc('submit_score', { p_app_id: 'tetris', p_raw_score: 1, p_xp: 1 }).catch(e => e.code)"); check(r == 'NO_ACCESS', tag + 'очки в закрытой игре сервер не принимает', r)
        # гость: замок ведёт в регистрацию, после неё игра открыта; закрытое не названо
        cg = await context(b, size); g = await home(cg); await g.evaluate("go('games')"); t = g.locator('.tile.lock[data-id=farm]'); check('После регистрации' in await t.inner_text(), tag + 'гость видит замок'); await t.click(); check(await g.evaluate("$('login').open && loginMode === 'register' && !appOpen()"), tag + 'замок открывает регистрацию'); await g.evaluate("$('login').close()")
        check(await g.evaluate("!allGames().some(g => g.id === 'finance') && !JSON.stringify(store.json(LS.access)).includes('finance')"), tag + 'закрытое гостю не названо')
        await g.goto('about:blank'); await g.goto(URL + '#finance'); await g.wait_for_selector('.deny [data-login]'); await g.evaluate("setQuery('')"); await g.evaluate("go('games')"); await register(g, 'Новичок'); await g.wait_for_selector('.tile[data-id=farm]:not(.lock)'); check(True, tag + 'после регистрации замок снят')
        # без сети меню остаётся прежним
        await cu.route('**/rest/v1/**', lambda r: r.abort()); await pu.reload(); await pu.wait_for_selector('.last'); await pu.evaluate("go('games')"); check(not await pu.locator('[data-id=tetris]').count() and await pu.locator('.tile').count() > 5, tag + 'без связи — последний известный доступ')
        for p in (pu, pg, g): check(not p.errs, tag + 'без ошибок', p.errs[:2])
        # нет ни связи, ни прошлого ответа — всё открыто, а не пустой экран
        cn = await context(b, size, net=False); n = await home(cn); check(await n.evaluate("allGames().length === fullCatalog.flatMap(c => c.games).length"), tag + 'первый визит без сервера: меню не пустое')
        for c in (cu, ca, cg, cn): await c.close()
    sql("delete from private.access_own; insert into private.access_rules values ('wordle', true, true) on conflict do nothing; update private.access_rules set guest = true, member = true")


sys.path.insert(0, str(ROOT / 'tests'))
import browser_guide                                                   # обучение и вид парящих островов
import browser_spider, browser_studio                                  # «Паук» и «Студия языка»
import browser_kidschool                                               # «Школа логики»
import browser_voice                                                   # озвучка
import browser_side, browser_diaryhome, browser_findash                                                 # «Мой учёт»: графики под отчётами и в календаре
import browser_share, browser_namaz, browser_diarymd                     # «Поделиться», «Намаз», Markdown и теги дневника
import browser_finfull                                                  # любой график на весь экран
import browser_finhide                                                 # «Мой учёт»: скрытый кошелёк
import browser_fincells                                                # «Мой учёт»: ячейки как в Excel
import browser_rubezh                                                  # «Рубеж»
import browser_chess                                                   # «Шахматы»
import browser_chat                                                    # чат
import browser_durak                                                   # «Дурак»
import browser_audit2                                                  # общая проверка логических игр
import browser_company, browser_cross, browser_refs, browser_assets                                                 # «Учёт компаний»
import browser_kids                                                    # детский режим и «Управление»
import browser_battle                                                  # «Морской бой»: свои проверки в отдельном файле
from browser_visits import t_visits
from browser_telegram import t_telegram                           # общие функции эта группа берёт из запущенного файла
from browser_games import t_controls, t_finish, t_theme, t_real                # берёт помощников отсюда же — поэтому в конце файла
import browser_audit1                                                  # разбор 11 аркад
GROUPS = {'share': browser_share.t_share, 'namaz': browser_namaz.t_namaz, 'namazreal': browser_namaz.t_namazreal, 'diarymd': browser_diarymd.t_diarymd, 'scroll': browser_scroll.t_scroll, 'finfull': browser_finfull.t_finfull, 'toguz': t_toguz, 'toguznet': t_toguznet, 'toguzkid': t_toguzkid, 'kidages': browser_kidschool.t_kidages, 'kidsteps': browser_kidschool.t_kidsteps, 'voice': browser_voice.t_voice, 'voicereal': browser_voice.t_voicereal, 'voiceload': browser_voice.t_voiceload, 'diaryhome': browser_diaryhome.t_diaryhome, 'side': browser_side.t_side, 'finhide': browser_finhide.t_finhide, 'findash': browser_findash.t_findash, 'fincells': browser_fincells.t_fincells, 'rubezh': browser_rubezh.t_rubezh, 'sets': browser_studio.t_sets, 'ownwords': browser_studio.t_ownwords, 'skyhop': t_skyhop, 'audit2': browser_audit2.t_audit2, 'guide': browser_guide.t_guide, 'kidschool': browser_kidschool.t_kidschool, 'audit3': browser_audit3.t_audit3, 'kids': browser_kids.t_kids, 'chat': browser_chat.t_chat, 'chatfit': browser_chat.t_chatfit, 'audit1': browser_audit1.t_audit1, 'company': browser_company.t_company, 'coassets': browser_assets.t_coassets, 'corefs': browser_refs.t_corefs, 'finplan': browser_cross.t_finplan, 'coplan': browser_cross.t_coplan, 'spider': browser_spider.t_spider, 'studio': browser_studio.t_studio, 'korean': browser_studio.t_korean, 'chess': browser_chess.t_chess, 'chesslearn': browser_chess.t_chesslearn, 'chessnet': browser_chess.t_chessnet, 'chesslook': browser_chess.t_chesslook, 'durak': browser_durak.t_durak, 'duraknet': browser_durak.t_duraknet, 'duraklook': browser_durak.t_duraklook, 'visits': t_visits, 'kitpuzzle': t_kitpuzzle, 'kitarcade': t_kitarcade, 'kitduo': t_kitduo, 'kitblocks': t_kitblocks, 'kit': browser_kit.t_kit, 'kitrace': browser_kit.t_kitrace, 'kitall': browser_kit.t_kitall, 'kitnets': browser_kit.t_kitnets, 'controls': t_controls, 'finish': t_finish, 'gametheme': t_theme, 'realxp': t_real, 'xp': t_xp, 'links': t_links, 'battleship': browser_battle.t_battleship, 'battlelook': browser_battle.t_battlelook, 'battlenet': browser_battle.t_battlenet, 'diarywork': t_diarywork, 'diaryplans': t_diaryplans, 'diaryquick': t_diaryquick, 'telegram': t_telegram, 'access': t_access, 'platform': t_platform, 'menu': t_menu, 'saves': t_saves, 'progress': t_progress, 'dictionary': t_dictionary, 'market': t_market, 'online': t_online, 'worlds': t_worlds, 'builder': t_builder, 'themes': t_themes, 'news': t_news,
          'kucraft': t_kucraft, 'cache': t_cache, 'utils': t_utils, 'blockblast': t_blockblast, 'arcade': t_arcade, 'full': t_full, 'puzzles': t_puzzles, 'shell': t_shell, 'classic': t_classic, 'finance': t_finance, 'finui': t_finui, 'finai': t_finai, 'finchat': t_finchat, 'diary': t_diary, 'diarynet': t_diarynet, 'diarymotion': t_diarymotion, 'diaryedit': t_diaryedit, 'diarytime': t_diarytime, 'touch': t_touch, 'pong': t_pong, 'farm3d': t_farm3d, 'art': t_art, 'runners': t_runners, 'mathcross': t_mathcross, 'billiard': t_billiard,
          'farm': t_farm, 'farmplay': t_farm_play, 'farmqueue': t_farm_queue, 'farmraid': t_farm_raid, 'farmtale': t_farm_tale, 'farmtaleph': t_farm_tale_ph, 'farmlife': t_farm_life, 'farmlifeph': t_farm_life_ph, 'farmback': t_farm_back, 'back': t_back, 'launch': t_launch}


async def main():
    only = sys.argv[1:]
    stack = subprocess.Popen(['node', str(ROOT / 'tests/supabase-stack.mjs'), str(PORT), '--test'], stdout=subprocess.PIPE)
    if not stack.stdout.readline(): sys.exit('Стенд не запустился')
    def stop(): stack.terminate(); stack.wait()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM'), args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            for name, fn in GROUPS.items():
                if only and name not in only: continue
                global NOW; NOW = name; print('—', name, flush=True)
                try: await fn(b)
                except Exception as e: check(False, name + ': тест прерван', [t.lineno for t in traceback.extract_tb(e.__traceback__)[1:5]] + [repr(e)[:1500]])
            if not only or 'offline' in only:
                NOW = 'offline'; print('— offline'); await t_offline(b, stop)          # последним: останавливает сервер
            await b.close()
    finally: stop()
    bad = [n for ok, n in results if not ok]
    print(f'ИТОГО: {len(results)} проверок, сбоев: {len(bad)}'); sys.exit(bool(bad))


asyncio.run(main())
