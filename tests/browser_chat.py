"""Чат: chat — два игрока и администратор, меню и партия; chatfit — кнопка чата в каждой сетевой игре на четырёх экранах ничего не закрывает.
   SHOTS=папка — сохранить снимки, APPS=игра,игра — только эти."""
import os
import __main__ as T

SIZES = ((360, 640), (390, 844), (844, 390), (1280, 800))
EVIL = '<img src=x onerror="top.__x=1"><b>жирный</b> https://example.com'
FIT = """() => { const f = document.querySelector('.kc-fab'); if (!f || f.hidden) return ['кнопки нет']; const a = f.getBoundingClientRect(), out = [];
  if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) out.push('за краем'); if (a.left < 60 && a.top < 60) out.push('под стрелкой'); if (a.width < 44 || a.height < 44) out.push('мелкая');
  const ov = [...document.querySelectorAll('.ku-overlay.open')].pop() || document.body, vis = e => !e.closest('.kc-fab') && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const hit = r => r.width > 2 && r.height > 2 && Math.min(a.right, r.right) - Math.max(a.left, r.left) > 2 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 2;
  for (const e of ov.querySelectorAll('button,a,input,select,[role=button],[onclick]')) if (vis(e) && hit(e.getBoundingClientRect())) out.push('закрыла ' + (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 20));
  const w = document.createTreeWalker(ov, NodeFilter.SHOW_TEXT), g = document.createRange(); for (let n; n = w.nextNode();) { if (!n.nodeValue.trim() || /SCRIPT|STYLE/.test(n.parentElement.tagName) || !vis(n.parentElement)) continue; g.selectNodeContents(n); if (hit(g.getBoundingClientRect())) out.push('закрыла надпись ' + n.nodeValue.trim().slice(0, 20)); }
  return out; }"""


async def frame(pg, app):
    for _ in range(100):
        f = next((f for f in pg.frames if f'/apps/{app}/' in f.url), None)
        if f: return f
        await pg.wait_for_timeout(100)


async def shot(pg, name):
    if os.environ.get('SHOTS'): await pg.wait_for_timeout(250); await pg.screenshot(path=f"{os.environ['SHOTS']}/chat-{name}-{await pg.evaluate('innerWidth')}.png")


async def seen(where, text, ms=9000):
    try: await where.wait_for_function("t => [...document.querySelectorAll('.kc-t')].some(e => e.textContent === t)", arg=text, timeout=ms); return True
    except Exception: return False


async def say(where, text): await where.fill('.kc-inp', text); await where.press('.kc-inp', 'Enter')


async def quick(pg, app):
    await pg.evaluate("a => launchApp(a, { quick: true })", app)
    if app == 'chess': f = await frame(pg, app); await f.click('text=Найти соперника', timeout=9000); await f.click('.kn-box >> text=Быстрая игра', timeout=9000)      # у шахмат сначала своё окно: цвет и часы


async def pair(p1, p2, app):
    """Оба жмут «Быстрая игра»: первый открывает комнату, второй попадает к нему."""
    T.sql('delete from private.rooms where true'); await quick(p1, app); room = []
    for _ in range(75):
        room = T.sql("select id from private.rooms")
        if room: break
        await p1.wait_for_timeout(200)
    f1 = await frame(p1, app); return f1, room


async def t_chat(b):
    check = T.check; T.open_new(); c1 = await T.context(b, (390, 844)); p1 = await T.home(c1)
    check(not await p1.is_visible('[data-chat]'), 'Чат: гостю кнопки нет'); await T.register(p1, 'Айдай'); c2 = await T.context(b, (1280, 800)); p2 = await T.home(c2); await T.register(p2, '<i>Тимур</i>')
    for p in (p1, p2): await p.evaluate('Online.ping()')
    await p1.wait_for_selector('.chat-top'); await p2.wait_for_selector('.chat-item'); await shot(p1, 'menu'); await shot(p2, 'menu')
    # меню: сообщение доходит, счётчик растёт и гаснет, чужая разметка — просто текст
    await p1.click('.chat-top'); await p1.wait_for_selector('.chat-dlg .kc-empty >> text=никто ничего'); check(await p1.is_disabled('.kc-send'), 'Меню: пустое не отправить'); await say(p1, EVIL); check(await seen(p1, EVIL), 'Меню: своё видно')
    await p2.evaluate('Online.ping()'); await p2.wait_for_selector('.chat-item .kc-n:not([hidden])'); check(await p2.inner_text('.chat-item .kc-n') == '1', 'Меню: счётчик непрочитанных'); await p2.click('.chat-item'); check(await seen(p2, EVIL), 'Меню: сообщение дошло')
    T.sql("update public.players set name = '<i>Тимур</i>' where name like '%Тимур%'"); await say(p2, 'И вам привет'); check(await seen(p1, 'И вам привет'), 'Меню: ответ дошёл сам'); check('<i>Тимур</i>' in await p1.inner_text('.kc-list'), 'Меню: имя — текстом', await p1.inner_text('.kc-list'))
    safe = "[document.querySelectorAll('.kc-list img, .kc-list a, .kc-t b, .kc-who i').length, String(top.__x)]"; check(await p2.evaluate(safe) == [0, 'undefined'], 'Меню: текст не исполняется, ссылки не нажимаются', await p2.evaluate(safe))
    check(not await p1.is_visible('.kc-tell'), 'Меню: без бота «Уведомить» не показываем'); await shot(p1, 'open'); await shot(p2, 'open')
    # нет связи: понятное сообщение, повтор тем же номером не удваивает
    await p1.evaluate("window.__rpc = KuCloud.rpc; KuCloud.rpc = (n, a) => window.__rpc(n, a).then(r => { if (n !== 'chat_send') return r; const e = new Error('Нет связи с сервером, проверьте интернет'); e.code = 'OFFLINE'; throw e; }); 0")
    await say(p1, 'с перебоями'); await p1.wait_for_selector('.kc-m.fail, .kc-m.me >> text=с перебоями'); await p1.evaluate('KuCloud.rpc = window.__rpc; 0')
    if await p1.locator('.kc-m.fail').count(): await shot(p1, 'fail'); await p1.click('.kc-act >> text=Повторить')
    await p1.wait_for_function("!document.querySelector('.kc-m.fail')"); await p1.wait_for_timeout(300); check(T.sql("select count(*) from private.chat_messages where text = 'с перебоями'") == ['1'] and await p1.locator('.kc-t >> text=с перебоями').count() == 1, 'Меню: повтор не удвоил')
    # удалить своё
    await p1.click('.kc-m.me .kc-b >> nth=-1'); await p1.click('.kc-act >> text=Удалить'); await p1.click('.kc-act >> text=Точно удалить'); await p2.wait_for_function("![...document.querySelectorAll('.kc-t')].some(e => e.textContent === 'с перебоями')", timeout=9000); check(True, 'Меню: удалённое пропало у обоих')
    n = await p2.locator('.kc-m:not(.me) .kc-b[role=button]').count(); check(n == 0, 'Меню: чужое удалить нельзя', n)
    await p1.evaluate('Back.step()'); await p1.wait_for_timeout(200); check(not await p1.locator('.chat-dlg').count() and await p1.evaluate('page') == 'home', 'Меню: «Назад» закрывает чат'); await p2.press('.kc-inp', 'Escape'); check(not await p2.locator('.chat-dlg').count(), 'Меню: Escape закрывает')
    # комната ожидания и партия
    f1, room = await pair(p1, p2, 'tictac'); await f1.wait_for_selector('.kn-box .kn-btn >> text=Чат'); await shot(p1, 'wait'); await f1.click('.kn-box .kn-btn >> text=Чат'); check(await f1.locator('.kc-tab').count() == 2, 'Ожидание: чат открывается, вкладки комнаты и общего'); await f1.click('.kc-tab >> text=Общий'); check(await seen(f1, 'И вам привет'), 'Ожидание: общий чат виден'); await f1.click('.kc-x')
    await p2.evaluate("launchApp('tictac', { quick: true })"); f2 = await frame(p2, 'tictac')
    for f in (f1, f2): await f.wait_for_selector('.kc-fab:not([hidden])', timeout=15000)
    await f1.click('.kc-fab'); check(await f1.inner_text('.kc-tab.on') == 'Комната', 'Партия: открыта вкладка комнаты'); await say(f1, 'Удачи! ' + EVIL); await f2.wait_for_selector('.kc-peek', timeout=15000); check('Удачи' in await f2.inner_text('.kc-peek') and await f2.inner_text('.kc-fab .kc-n') == '1', 'Партия: подсказка и счётчик у соперника'); await shot(p2, 'peek')
    before = await f2.evaluate("__ev('JSON.stringify(net.moves)')"); await f2.click('.kc-fab'); await f2.click('.kc-inp'); await f2.type('.kc-inp', 'хожу 5 r'); await f2.press('.kc-inp', 'ArrowLeft'); await f2.press('.kc-inp', 'End'); await f2.press('.kc-inp', 'Enter'); check(await seen(f1, 'хожу 5 r'), 'Партия: ответ дошёл')
    check(await f2.evaluate("__ev('JSON.stringify(net.moves)')") == before, 'Партия: набор текста не ходит'); check(await f2.evaluate(safe) == [0, 'undefined'], 'Партия: текст не исполняется'); check(await f2.locator('.kc-tell:not([hidden]), .kc-link').count() == 0, 'Партия: уведомлений нет'); await shot(p1, 'game'); await shot(p2, 'game')
    check(T.sql(f"select count(*) from private.chat_messages where room_id = '{room[0]}'") == ['2'], 'Партия: переписка в своей комнате'); await p1.evaluate('Back.step()'); check(await f1.locator('.kc-dock').count() == 0 and await f1.is_visible('.kc-fab') and await p1.evaluate('appOpen()'), 'Партия: «Назад» закрывает только чат')
    # кнопку можно передвинуть, место запоминается
    r = await f1.evaluate("(() => { const r = document.querySelector('.kc-fab').getBoundingClientRect(); return [r.x + 23, r.y + 23]; })()"); await p1.mouse.move(*r); await p1.mouse.down(); await p1.mouse.move(200, 600, steps=6); await p1.mouse.up(); g = await f1.evaluate("(() => { const r = document.querySelector('.kc-fab').getBoundingClientRect(); return [r.x + 23, r.y + 23]; })()"); check(abs(g[0] - 200) < 4 and abs(g[1] - 600) < 4 and await f1.locator('.kc-dock').count() == 0, 'Партия: кнопка передвигается', g)
    await f1.evaluate("localStorage.removeItem('ku_chat_pos')"); await f2.click('.kc-x'); await f2.evaluate("__ev('leaveNet ? leaveNet() : 0')") if await f2.evaluate("__ev('typeof leaveNet === \"function\"')") else await p2.evaluate('closeApp()')
    if await p2.evaluate('appOpen()'): await f2.wait_for_function("!document.querySelector('.kc-fab')", timeout=5000); check(True, 'Вышел из партии — кнопки нет')
    for p in (p1, p2): await p.evaluate('closeApp()')
    # администратор: удалить чужое, запретить писать, снять запрет; уведомление в Telegram
    c3 = await T.context(b, (360, 640)); p3 = await T.home(c3); await T.login_admin(p3);
    T.sql("update private.telegram set status = 'on', ok_at = now(), bot = 'x', url = '', site = 'https://kuapp.test'; update public.players set tg_ok = true where true; insert into private.tg_links (player_id, user_id, name) select id, row_number() over (), name from public.players where auth_uid is not null")
    await p3.evaluate('Chat.open()'); await p3.wait_for_selector('.kc-tell:not([hidden])'); check(not await p3.is_checked('.kc-tell input'), 'Меню: «Уведомить» выключено, пока не попросят'); await p3.check('.kc-tell input'); await shot(p3, 'admin'); await say(p3, 'Сегодня турнир'); await p3.wait_for_selector('.kc-note >> text=отправлено: 2'); check(T.sql("select count(*) from private.tg_outbox where kind = 'chat'") == ['2'], 'Уведомление: двое в очереди'); check(not await p3.is_checked('.kc-tell input'), 'Уведомление: после отправки снова выключено')
    await p3.click('.kc-link >> text=Уведомления: да'); await p3.wait_for_selector('.kc-link >> text=Уведомления: нет'); check(T.sql("select count(*) from private.tg_people where 'chat' = any (off)") == ['1'], 'Уведомления себе выключаются')
    await p3.click('.kc-m:not(.me) .kc-b >> nth=0'); await p3.click('.kc-act >> text=Запретить писать'); await shot(p3, 'mute'); await p3.click('.kc-act >> text=На час'); await p3.wait_for_selector('.kc-note >> text=писать запрещено'); await p1.evaluate('Chat.open()'); await p1.wait_for_selector('.kc-note >> text=Администратор запретил вам писать'); check(await p1.is_disabled('.kc-inp'), 'Запрет: поле закрыто'); await shot(p1, 'muted')
    await p3.click('.kc-link >> text=Запреты'); await p3.wait_for_selector('.kc-mute'); await shot(p3, 'list'); await p3.click('.kc-act >> text=Разрешить'); await p3.wait_for_selector('.kc-empty'); check(T.sql('select count(*) from private.chat_people where muted_until > now()') == ['0'], 'Запрет снят')
    # четыре темы и ссылка из Telegram
    for th in ('light', 'dark', 'neon', 'warm'): await p2.evaluate("t => KuTheme.set(t)", th); await p2.evaluate('Chat.open()'); await p2.wait_for_selector('.kc-m'); await shot(p2, 'theme-' + th)
    await p2.goto(T.URL + '?go=chat'); await p2.wait_for_selector('.chat-dlg .kc-m', timeout=15000); check(True, 'Ссылка «Открыть чат» открывает чат')
    for p in (p1, p2, p3): check(not p.errs, 'Чат: без ошибок', p.errs[:3])
    for c in (c1, c2, c3): await c.close()


async def t_chatfit(b):
    check = T.check; T.open_new(); c1 = await T.context(b, SIZES[0]); p1 = await T.home(c1); await T.register(p1, 'Айдай'); c2 = await T.context(b, (390, 844)); p2 = await T.home(c2); await T.register(p2, 'Тимур')
    for app in T.pick.apps_of('chatfit'):
        if not T.want(app): continue
        try:
            await p1.set_viewport_size({'width': 360, 'height': 640}); f1, room = await pair(p1, p2, app); await quick(p2, app)
            if app == 'durak': await f1.wait_for_function("KuChat?.feed?.loaded", timeout=15000); await p2.wait_for_timeout(1500); await f1.evaluate("__ev(\"document.querySelector('#btn-room-start, #r-start')?.click()\")")
            await f1.wait_for_selector('.kc-fab:not([hidden])', timeout=20000); await p1.wait_for_timeout(1500)
        except Exception as e: check(False, f'{app}: кнопка чата появилась', repr(e)[:200]); await shot(p1, app + '-bad'); await p1.evaluate('closeApp()'); await p2.evaluate('closeApp()'); continue
        for w, h in SIZES:
            await p1.set_viewport_size({'width': w, 'height': h}); await p1.wait_for_timeout(1700); bad = await f1.evaluate(FIT); check(not bad, f'{app} {w}×{h}: кнопка чата ничего не закрывает', bad); await shot(p1, app)
        await f1.click('.kc-fab'); r = await f1.evaluate("(() => { const r = document.querySelector('.kc-dock').getBoundingClientRect(), i = document.querySelector('.kc-inp').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && i.bottom <= innerHeight && i.width > 150; })()"); check(r, app + ': лист чата помещается')
        await say(f1, 'Привет из ' + app); f2 = await frame(p2, app); await f2.wait_for_selector('.kc-fab:not([hidden])', timeout=15000); await f2.click('.kc-fab'); check(await seen(f2, 'Привет из ' + app, 15000), app + ': сообщение дошло сопернику'); T.sql("update private.chat_messages set created_at = created_at - interval '2 minutes'")
        check(not p1.errs and not p2.errs, app + ': без ошибок', [p1.errs[:2], p2.errs[:2]]); p1.errs.clear(); p2.errs.clear()
        for p in (p1, p2): await p.evaluate('closeApp()'); await p.wait_for_timeout(200)
    await c1.close(); await c2.close()
