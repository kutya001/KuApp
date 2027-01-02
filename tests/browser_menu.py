"""Группы browser_test.py: xp — опыт за партии и «Профиль», links — прямые ссылки и отдельная установка приложений.
   Общие функции берутся из запущенного browser_test.py. SCREEN=390 — один размер экрана; SHOTS=папка — сохранить снимки."""
import asyncio
import json, os, sys

T = sys.modules['__main__']
THEMES = ('light', 'dark', 'neon', 'warm')
FIT = """() => { const w = innerWidth, out = [], box = document.querySelector('dialog[open]') || document.querySelector('.page:not([hidden])');
  if (document.documentElement.scrollWidth > w) out.push('страница шире экрана');
  for (const e of box.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.chips,svg,.tbl-wrap,#admin-tabs,.kg-p[aria-hidden=true]')) continue;
    if (r.right > w + 1 || r.left < -1) out.push('за краем: ' + (e.className || e.tagName));
    if (/^(BUTTON|A)$/.test(e.tagName) && matchMedia('(pointer:coarse)').matches && r.height < 43.5) out.push('мелкая кнопка ' + Math.round(r.height) + ': ' + (e.className || e.innerText)); }
  const side = document.querySelector('.side'); if (side.offsetWidth && [...side.querySelectorAll('button')].some(e => e.getBoundingClientRect().right > side.getBoundingClientRect().right)) out.push('меню слева шире своего места');
  return [...new Set(out)].slice(0, 5); }"""


def screens():
    only = os.environ.get('SCREEN')
    return [(k, v) for k, v in T.SCREENS.items() if not only or str(v[0]) == only]


async def shot(pg, name):
    d = os.environ.get('SHOTS')
    if d: await pg.wait_for_timeout(250); await pg.evaluate("$('toast').className = 'toast'"); await pg.wait_for_timeout(250); await pg.screenshot(path=f"{d}/{name}-{await pg.evaluate('innerWidth')}.png")


async def fits(pg, tag, name):
    r = await pg.evaluate(FIT); T.check(not r, f'{tag}{name}: всё помещается, кнопки не мельче 44px', r); await shot(pg, name)


async def toast(pg, text):
    try: await pg.wait_for_function("t => $('toast').classList.contains('show') && $('toast').textContent.includes(t)", arg=text, timeout=5000); return True
    except Exception: return False


async def t_xp(b):
    """Опыт: гость, перенос через обрыв связи, чужая очередь, профиль с графиком и рейтинг."""
    check, sql = T.check, T.sql
    for label, size in screens():
        tag = f'Опыт {label}: '; c = await T.context(b, size); pg = await T.home(c); ev = pg.evaluate
        # гость: те же 5/20/30 и предел 100, прежняя запись не испорчена
        await ev("store.set(LS.guestScores, JSON.stringify({ snake: { score: 40, xp: 7, ts: 1700000000000 } }))")
        r = await ev("""async () => { const f = o => PlatformAPI.gameplay.finish('snake', o), a = [];
          for (const o of [{ score: 10 }, { score: 50 }, { score: 20, result: 'win' }, { score: 60 }, { result: 'win' }, {}]) a.push((await f(o)).xp); return a }""")
        check(r == [5, 30, 20, 30, 15, 0], tag + 'гость: партия, рекорд, победа, предел 100 в день', r)
        g = await ev("store.json(LS.guestScores).snake"); check(g['score'] == 60 and g['xp'] == 107 and g['ts'], tag + 'прежний формат гостя сохранён', g)
        await ev("go('profile')"); t = await pg.inner_text('#xp-col'); check('107' in t and 'Раньше' not in t and await pg.locator('.ev').count() == 6, tag + 'гость видит свой опыт', t[:200]); await fits(pg, tag, 'гость')
        await pg.click('[data-per="0"]'); check('Раньше, до новых правил' in await pg.inner_text('#xp-col'), tag + 'прежний опыт отдельной строкой')
        # игрок
        await T.register(pg, 'Азат Пробный'); me = await ev('KuCloud.user.playerId'); total = lambda: int(sql(f"select total_xp from players where id='{me}'")[0])
        await ev("go('games')"); r = await ev("PlatformAPI.gameplay.finish('snake', { result: 'win', score: 5 })"); check(r['xp'] == 20 and total() == 20 and await toast(pg, 'Победа: +20 опыта'), tag + 'победа записана, подсказка показана', r)
        # обрыв: две партии ждут, повтор того же номера не удваивает
        await c.route('**/rest/v1/rpc/game_finish', lambda r: r.abort())
        await ev("async () => { await PlatformAPI.gameplay.finish('tetris', { result: 'win', key: '11111111-1111-4111-8111-111111111111' }); await PlatformAPI.gameplay.finish('tetris', {}) }")
        check(await ev('Xp.waiting') == 2 and total() == 20 and await toast(pg, 'позже'), tag + 'без связи партии ждут')
        await pg.reload(); await pg.wait_for_selector('.last, .blank'); await pg.wait_for_function('!!KuCloud.user'); await pg.wait_for_timeout(500); check(await ev('Xp.waiting') == 2, tag + 'очередь переживает перезагрузку')
        # ответ потерялся по дороге: сервер засчитал, повтор не удваивает
        await c.unroute('**/rest/v1/rpc/game_finish'); await ev("KuCloud.rpc('game_finish', store.json(LS.xpQueue)[0].args)"); check(total() == 40, tag + 'первая из ждущих дошла')
        await ev("dispatchEvent(new Event('online'))"); await pg.wait_for_function('Xp.waiting === 0'); await pg.wait_for_timeout(200); check(total() == 45 and await ev('KuCloud.user.total_xp') == 45, tag + 'связь вернулась: дошло всё и один раз', total())
        # отказ по существу очередь не запирает; чужая запись ждёт хозяина
        r = await ev("async () => { store.set(LS.xpQueue, JSON.stringify([{ who: 'чужой', at: Date.now(), args: { p_app: 'snake', p_key: '22222222-2222-4222-8222-222222222222', p_result: 'win' } }, { who: KuCloud.user.playerId, at: Date.now(), args: { p_app: 'нет такой игры!', p_key: '33333333-3333-4333-8333-333333333333', p_result: 'win' } }])); await Xp.flush(); return [Xp.waiting, store.json(LS.xpQueue)?.map(i => i.who)] }")
        check(r == [0, ['чужой']] and total() == 45, tag + 'чужая партия не засчитана, ошибочная убрана', r)
        # история за месяц и больше: дни по Бишкеку, недели, прежний опыт
        sql(f"""insert into scores (player_id, app_id, xp, reason, rated, created_at) select '{me}', (array['snake','tetris','2048','sudoku','pong','dino','chess'])[1 + i % 7], 5 + 5 * (i % 6), (array['play','win','record'])[1 + i % 3], 0, now() - i * interval '19 hours' from generate_series(1, 90) i;
          insert into scores (player_id, app_id, xp, reason, rated, created_at) values ('{me}', 'reversi', 25, 'net_win', 20, now() - interval '1 day'), ('{me}', 'snake', 900, 'old', 0, now() - interval '200 days');
          update players set total_xp = (select sum(xp) from scores where player_id = '{me}'), rated_xp = 20 where id = '{me}'""")
        for d, n in ((7, 7), (30, 30)):
            r = await ev(f"KuCloud.rpc('xp_stats', {{ p_days: {d} }})"); want = sql(f"select sum(xp) from scores where player_id='{me}' and reason<>'old' and (created_at at time zone 'Asia/Bishkek')::date > (now() at time zone 'Asia/Bishkek')::date - {n}")
            check(sum(x['xp'] for x in r['rows']) == int(want[0]) and r['old'] == 900 and len(r['feed']) == min(20, sum(x['n'] for x in r['rows'])), tag + f'сервер: {d} дней', [sum(x['xp'] for x in r['rows']), want, r['old']])
        r = await ev("KuCloud.rpc('xp_stats', { p_days: 0 })"); check(sum(x['xp'] for x in r['rows']) + r['old'] == r['total'] == total() and all(__import__('datetime').date.fromisoformat(x['d']).weekday() == 0 for x in r['rows']), tag + 'всё время: недели с понедельника, сумма сходится', [r['old'], r['total']])
        await ev("go('profile')"); await pg.wait_for_selector('.chart .bar'); await pg.wait_for_function("document.querySelector('.xp-t b').textContent.replace(/\\s/g, '') === String(KuCloud.user.total_xp)"); await fits(pg, tag, 'опыт-7')
        n = lambda: ev("[...document.querySelectorAll('.day-tbl tbody tr')].length")
        await pg.click('[data-xp=table]'); check(await n() == 7, tag + 'таблица за 7 дней'); await fits(pg, tag, 'таблица'); await pg.click('[data-xp=table]')
        await pg.click('[data-per="30"]'); await pg.wait_for_function("document.querySelector('.ch-h p').textContent.includes('30 дней') && document.querySelectorAll('.chart .bar').length > 15"); await fits(pg, tag, 'опыт-30')
        await pg.locator('.chart').focus(); await pg.keyboard.press('ArrowLeft'); check(await pg.locator('.tip:not([hidden])').count() == 1 and 'опыта' in await pg.inner_text('.tip'), tag + 'стрелки показывают день'); await pg.keyboard.press('Escape')
        await pg.click('[data-per="0"]'); await pg.wait_for_function("document.querySelector('.ch-h h3').textContent.includes('неделям') && document.querySelector('.old')"); check('900' in await pg.inner_text('.old'), tag + '«Раньше» за всё время'); await fits(pg, tag, 'опыт-всё')
        await pg.click('[data-xp=more]'); await pg.wait_for_function("document.querySelectorAll('.ev').length === 40"); check(True, tag + 'история догружается')
        await pg.click('.by [data-game=snake]'); await pg.wait_for_function("[...document.querySelectorAll('.ev b')].every(e => e.textContent === 'Змейка')"); check(await pg.locator('.flt .chip').count() == 1, tag + 'отбор по игре'); await pg.click('.flt .chip')
        await pg.click('[data-met=rated]'); await pg.wait_for_function("document.querySelectorAll('.ev').length === 1"); check('+20' in await pg.inner_text('.ev') and 'Победа по сети' in await pg.inner_text('.ev'), tag + 'рейтинговый опыт'); await pg.click('[data-met=xp]'); await pg.click('[data-per="7"]')
        # темы
        for th in THEMES: await ev(f"KuTheme.set('{th}')"); await pg.wait_for_timeout(200); await fits(pg, tag, 'тема-' + th)
        await ev("KuTheme.set('light')")
        # аккаунт, настройки, рейтинг
        if size[0] < 1100: await pg.click('[data-ptab=acc]')
        check(await pg.locator('[data-act=remove]').count() == 1 and not await pg.locator('#tab-profile [data-go=admin]').count(), tag + 'игрок может удалить аккаунт, управления не видит'); await fits(pg, tag, 'аккаунт')
        await pg.click('#tab-profile [data-go=settings]'); check(await ev("page") == 'settings', tag + 'настройки из аккаунта'); await fits(pg, tag, 'настройки')
        for s in await ev("Object.keys(SETT).filter(settShown)"): await ev(f"openSett('{s}')"); await fits(pg, tag, 'настройки-' + s)
        if size[0] < 960: await pg.go_back(); check(await ev("page === 'settings' && !settOpen"), tag + '«Назад» — к списку настроек'); await pg.click('#btn-up'); check(await ev('page') == 'profile', tag + '«←» — в профиль')
        await ev("go('stats')"); await pg.wait_for_selector('.board'); check(await pg.locator('.rank.self').count() == 1 and await pg.locator('[data-stats]').count() == 2, tag + 'общий рейтинг'); await pg.click('[data-stats=rated]'); check('20' in await pg.inner_text('.rank.self .num'), tag + 'рейтинговый'); await fits(pg, tag, 'рейтинг')
        # старая копия сайта читает прежние поля
        r = await ev("KuCloud.rpc('ratings')"); check({'xp', 'my_place', 'wins'} <= set(r) and all(set(x) == {'name', 'xp', 'is_me'} for x in r['xp']), tag + 'прежние поля рейтинга на месте', list(r))
        check(not await ev("/\\bXP\\b/.test(document.body.innerText)"), tag + 'слова «XP» на странице нет'); check(not pg.errs, tag + 'без ошибок', pg.errs); await c.close()
        # блоки Telegram: есть модуль — вызываются, ошибка в нём страницу не ломает
        c = await T.context(b, size); pg = await T.home(c); ev = pg.evaluate; await ev("Object.assign(KuTelegram, { profileBlock: h => { h.textContent = 'блок-тг' }, notifyBlock: () => { throw Error('проба') } })")
        await T.login_admin(pg); await ev("profTab = 'acc'; go('profile')"); check('блок-тг' in await pg.inner_text('#tab-profile'), tag + 'блок Telegram в профиле')
        check(await pg.locator('.row-b[disabled]').count() == 1 and not await pg.locator('[data-act=remove]').count() and 'Администратора удалить нельзя' in await pg.inner_text('#tab-profile'), tag + 'администратор не может удалить себя'); r = await ev("KuCloud.rpc('delete_my_account').then(() => 'удалён', e => e.message)"); check(r != 'удалён', tag + 'и сервер тоже отказывает', r); await fits(pg, tag, 'аккаунт-админ')
        await ev("openSett('tg')"); check(await ev('settTab') == 'tg' and not pg.errs, tag + 'ошибка блока уведомлений не мешает')
        await pg.click('#tab-settings .sett-list [data-sett=guide]') if size[0] >= 960 else await ev("openSett('guide')"); await ev("go('admin')"); await pg.wait_for_selector('.totals'); await pg.click('[data-adm=time]'); await pg.wait_for_selector('#admin-body .totals, #admin-body .empty'); check(await ev("$('admin-body').innerText.length") > 20, tag + 'время и запуски — в управлении'); await fits(pg, tag, 'время'); await c.close()


async def t_links(b):
    """Адрес /a/<id>/: приложение без общего меню, своё описание, вход по ссылке, «Назад», ярлыки, работа без сети."""
    check, sql, URL = T.check, T.sql, T.URL
    for label, size in screens():
        tag = f'Ссылки {label}: '; sql("update private.access_rules set guest = app_id not in ('farm', 'wordle'), member = app_id <> 'wordle'")
        c = await T.context(b, size); await c.add_init_script("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.copied = t } } }); navigator.share = async d => { window.shared = d }")
        pg = await T.home(c); ev = pg.evaluate; opened = "typeof appOpen === 'function' && appOpen()"
        await ev("go('games')"); await pg.locator('.tile .more[data-more=snake]').click(); await pg.wait_for_selector('.dlg.app[open]'); check(await pg.inner_text('.link-box') == URL + 'a/snake/', tag + 'прямая ссылка в окне'); await fits(pg, tag, 'окно')
        await pg.click('[data-k=copy]'); await pg.click('[data-k=share]'); r = await ev('[copied, shared.url, shared.title]'); check(r == [URL + 'a/snake/', URL + 'a/snake/', 'Змейка'], tag + 'копирование и «Поделиться»', r)
        await pg.click('[data-k=fav]'); check(await ev("favs().includes('snake')") and 'Убрать' in await pg.inner_text('.dlg.app'), tag + 'избранное из окна')
        await pg.click('[data-k=inst]')
        for d in ('pc', 'android', 'ios'): await pg.click(f'[data-dev={d}]'); check(await pg.locator('.steps li').count() == 3, tag + 'шаги: ' + d); await fits(pg, tag, 'установка-' + d)
        await pg.go_back(); check(not await pg.locator('dialog[open]').count(), tag + '«Назад» закрывает окно')
        await pg.locator('.tile[data-id=snake]').click(button='right'); check(await pg.locator('.dlg.app[open]').count() == 1 and not await ev('appOpen()'), tag + 'правая кнопка открывает окно')
        if size[0] < 960:
            await pg.keyboard.press('Escape'); await pg.locator('.tile[data-id=snake]').dispatch_event('pointerdown', {'pointerType': 'touch', 'clientX': 5, 'clientY': 5, 'bubbles': True}); await pg.wait_for_selector('.dlg.app[open]', timeout=2000); check(True, tag + 'долгое нажатие открывает окно')
        await pg.click('[data-k=inst]')
        async with c.expect_page() as pi:
            await pg.click('[data-k=install]')
        q = await pi.value; q.errs = []; q.on('pageerror', lambda e: q.errs.append(str(e)[:200])); await q.wait_for_selector('.inst'); check('Змейка' in await q.inner_text('.inst') and not await q.evaluate('appOpen()') and q.url == URL + 'a/snake/', tag + 'страница установки', q.url); await fits(q, tag, 'страница-установки')
        cdp = await c.new_cdp_session(q); m = await cdp.send('Page.getAppManifest'); d = json.loads(m['data']); check(m['url'].endswith('/links/a/snake.json') and not m['errors'] and d['scope'] == d['id'] == '/a/snake/' and await q.title() == 'Змейка', tag + 'своё описание без ошибок', (m['url'], m['errors'], d.get('id'), d.get('scope'), await q.title()))
        s = await c.new_page(); hold = asyncio.Event()                                     # база отвечает медленно: название не ждёт её
        async def slow(r): await hold.wait(); await r.continue_()
        await s.route('**/content_docs*', slow); await s.goto(URL + 'a/snake/?install'); await s.wait_for_selector('.inst'); check(await s.title() == 'Змейка', tag + 'медленная сеть: название сразу своё', await s.title()); hold.set(); await s.wait_for_timeout(200); await s.close()
        await q.click('[data-install]'); check(await q.locator('[data-install]').is_disabled(), tag + '«Установить» ждёт ответа браузера'); await q.wait_for_selector('.inst-help', timeout=8000); check('KuApp' in await q.inner_text('.inst-help') and await q.locator('[data-install]').is_enabled(), tag + 'браузер молчит — показано, что делать'); await fits(q, tag, 'установка-помощь')
        await q.evaluate("(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked = 1 }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e) })()"); await q.click('[data-install]'); check(await q.evaluate('window.asked') == 1, tag + 'кнопка «Установить» вызывает окно браузера'); await q.evaluate("dispatchEvent(new Event('appinstalled'))"); check('Готово' in await q.inner_text('.inst'), tag + 'после установки — «Готово»')
        await q.click('.inst [data-id]'); await q.wait_for_function(opened); check(q.url == URL + 'a/snake/', tag + 'адрес остаётся своим', q.url); check(not q.errs, tag + 'установка без ошибок', q.errs); await q.close()
        # без косой черты, сразу приложение, меню нет
        q = await c.new_page(); q.errs = []; q.on('pageerror', lambda e: q.errs.append(str(e)[:200])); bad = []; q.on('response', lambda r: bad.append(r.url) if r.status == 404 else None)
        await q.goto(URL + 'a/2048'); await q.wait_for_function(opened); check(q.url == URL + 'a/2048/' and not await q.locator('.bnav, .side').first.is_visible(), tag + 'сразу приложение, без меню', q.url); f = next(f for f in q.frames if '/apps/2048/' in f.url); await f.wait_for_load_state(); await shot(q, 'одно-приложение')
        await f.evaluate("window.__n = 1; window.kuBack = () => __n-- > 0; 1"); await q.locator('#btn-float-back').click(); check(await q.evaluate('appOpen() && !!Solo.id'), tag + '«←» сначала шаг в приложении')
        await q.locator('#btn-float-back').click(); await q.wait_for_function('!appOpen()'); check(await q.evaluate("location.pathname") == '/' and await q.evaluate("page === 'home' && !!document.querySelector('.last') && document.title === 'KuApp'"), tag + '«←» на первом экране — в каталог'); check(await q.evaluate("getComputedStyle(document.querySelector(innerWidth < 960 ? '.bnav' : '.side')).display") != 'none', tag + 'меню вернулось')
        r = [u for u in bad if not u.startswith(URL + 'a/')]; check(not r and await q.evaluate("[...document.querySelectorAll('link[rel=stylesheet]')].every(l => l.sheet && l.href.startsWith(location.origin + '/') && !l.href.includes('/a/'))"), tag + 'все файлы нашлись', r[:4])      # забегание браузера вперёд по /a/… на сайте снимает <base> из сборки; check(not q.errs, tag + 'без ошибок', q.errs); await q.close()
        # закрытое: гость входит и попадает туда, куда шёл; нет такого приложения
        q = await c.new_page(); await q.goto(URL + 'a/farm/'); await q.wait_for_selector('.deny'); check('Войдите' in await q.inner_text('.deny'), tag + 'закрытое гостю — «войдите»'); await fits(q, tag, 'войдите'); await q.click('.deny [data-login=register]'); await q.keyboard.press('Escape'); await T.register(q, 'По ссылке'); await q.wait_for_function(opened + " && session.appId === 'farm'"); check(True, tag + 'после регистрации открылось само')
        await q.goto(URL + 'a/snake/'); await q.wait_for_function(opened); await q.goto(URL + 'a/netu/'); await q.wait_for_selector('.deny'); check('Такого приложения нет' in await q.inner_text('.deny'), tag + 'неверная ссылка'); await q.click('.deny [data-go=home]'); check(await q.evaluate("location.pathname + page") == '/home', tag + 'из неё — в KuApp')
        await q.goto(URL + 'a/wordle/'); await q.wait_for_selector('.deny'); check('Нет доступа' in await q.inner_text('.deny') and not await q.locator('.deny [data-login]').count(), tag + 'закрытое игроку — «Нет доступа»'); await q.close()
        # установленный KuApp живёт в …/app/ и не накрывает адреса отдельных приложений
        q = await c.new_page(); await q.goto(URL + 'app/'); await q.wait_for_selector('#apps-body *'); cdp = await c.new_cdp_session(q); m = await cdp.send('Page.getAppManifest'); d = json.loads(m['data']); check(d['scope'] == './app/' and not m['errors'] and not await q.evaluate('!!Solo.id') and q.url.split('#')[0] == URL + 'app/', tag + 'KuApp по адресу /app/', [q.url, m['errors']]); await q.goto(URL + 'app/?app=snake'); await q.wait_for_function(opened); check('/app/' in q.url, tag + 'ярлык установленного KuApp', q.url); await q.close()
        # прежние адреса
        for u in ('?app=2048', '#2048'): q = await c.new_page(); await q.goto(URL + u); await q.wait_for_function(opened); check(await q.evaluate("session.appId === '2048' && !Solo.id && location.hash === '#2048'"), tag + 'прежний адрес ' + u); await q.close()
        check(not pg.errs, tag + 'каталог без ошибок', pg.errs); await c.close()
    # без сети: сначала обычный визит по прямой ссылке, потом сервер «пропал»
    c = await T.context(b, sw='allow'); pg = await c.new_page(); await pg.goto(URL + 'a/snake/'); await pg.wait_for_function('typeof appOpen === "function" && appOpen()')
    for _ in range(60):
        n = await pg.evaluate("(async () => { const k = await caches.keys(); return k.length ? (await (await caches.open(k[0])).keys()).map(r => new URL(r.url).pathname) : [] })()")
        if any('/apps/snake/' in u for u in n) and '/' in n: break
        await pg.wait_for_timeout(500)
    check('/' in n and '/a/snake/' not in n and not any('/apps/tetris/' in u for u in n), 'Ссылки без сети: в памяти оболочка и только своё приложение', len(n))
    await c.set_offline(True); await pg.goto('about:blank'); await pg.goto(URL + 'a/snake/'); await pg.wait_for_function('typeof appOpen === "function" && appOpen()'); await pg.wait_for_timeout(1200); f = next((f for f in pg.frames if '/apps/snake/' in f.url), None)
    t = await f.evaluate('document.body.innerText') if f else ''; check(len(t) > 20 and 'Нет подключения' not in t, 'Ссылки без сети: приложение открылось', t[:100]); await c.close()
