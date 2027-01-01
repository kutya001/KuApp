"""Чат: chat — три игрока и администратор, меню и партия; chatfit — кнопка чата в каждой сетевой игре на четырёх экранах ничего не закрывает.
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


LOOK = """() => { const d = document.querySelector('.kc'), out = [], W = innerWidth, H = innerHeight; if (!d) return ['чата нет']; if (document.documentElement.scrollWidth > W + 1) out.push('страница шире экрана');
  for (const e of d.querySelectorAll('button,input,textarea,.kc-title,.kc-b')) { if (!e.checkVisibility() || e.closest('.kc-chips')) continue; const r = e.getBoundingClientRect(), l = e.closest('.kc-list,.kc-rows'); if (r.left < -1 || r.right > W + 1 || !l && (r.top < -1 || r.bottom > H + 1)) out.push('за краем: ' + e.className); if (e.tagName === 'BUTTON' && (r.height < 35 || r.width < 35)) out.push('мелкая: ' + e.className + ' ' + Math.round(r.height)); }
  return out; }"""


async def find(pg, name):
    """«Написать» → поиск → игрок."""
    await pg.click('.kc-new'); await pg.fill('.kc-find', name); await pg.locator('.kc-p', has_text=name).first.click(); await pg.wait_for_selector('.kc-main .kc-inp:enabled')


async def t_chat(b):
    check = T.check; T.open_new(); slow = lambda: T.sql("update private.chat_letters set created_at = created_at - interval '2 minutes'")
    c1 = await T.context(b, (390, 844)); p1 = await T.home(c1); check(not await p1.is_visible('[data-chat]'), 'Чат: гостю кнопки нет'); await T.register(p1, 'Айдай'); c2 = await T.context(b, (1280, 800)); p2 = await T.home(c2); await T.register(p2, 'Тимур')
    for p in (p1, p2): await p.evaluate('Online.ping()')
    await p1.wait_for_selector('.chat-top'); await p2.wait_for_selector('.chat-item'); safe = "[document.querySelectorAll('.kc img, .kc a, .kc-t b, .kc-title i, .kc-pt i').length, String(top.__x)]"; cols = "['.kc-side','.kc-main'].map(s => document.querySelector(s).checkVisibility())"
    T.sql("update public.players set name = '<i>Тимур</i>' where name = 'Тимур'")
    # телефон: список → «Написать» → переписка, и обратно по шагу
    await p1.click('.chat-top'); await p1.wait_for_selector('.kc-empty >> text=Переписок пока нет'); check(await p1.evaluate(cols) == [True, False], 'Телефон: сначала список'); check('Общий' not in await p1.inner_text('.kc'), 'Общего чата нет'); await shot(p1, 'empty')
    await p1.click('.kc-new'); await p1.fill('.kc-find', 'такого нет'); await p1.wait_for_selector('.kc-empty >> text=Никого не нашлось'); await p1.fill('.kc-find', 'тим'); await p1.wait_for_selector('.kc-p >> text=Тимур'); await shot(p1, 'find'); check(not await p1.evaluate(LOOK), 'Телефон: поиск помещается', await p1.evaluate(LOOK))
    await p1.click('.kc-p'); await p1.wait_for_selector('.kc-empty >> text=увидите только вы двое'); check(await p1.evaluate(cols) == [False, True] and await p1.is_disabled('.kc-send'), 'Телефон: переписка на весь экран, пустое не отправить'); await say(p1, EVIL); check(await seen(p1, EVIL), 'Меню: своё видно')
    check(not await p1.is_visible('.kc-tell'), 'Меню: без бота «Уведомить» не показываем'); check(not await p1.is_visible('.kc-chips'), 'Меню: без игр отбора нет')
    await p1.evaluate('Back.step()'); check(await p1.evaluate(cols) == [True, False] and await p1.input_value('.kc-find') == 'тим', 'Телефон: «Назад» — к списку'); await p1.evaluate('Back.step()'); await p1.wait_for_selector('.kc-p >> text=Вы: <img'); await shot(p1, 'list'); await p1.evaluate('Back.step()'); await p1.wait_for_timeout(200); check(not await p1.locator('.chat-dlg').count() and await p1.evaluate('page') == 'home', 'Телефон: «Назад» закрывает чат')
    # компьютер: две колонки, счётчик, чужая разметка — просто текст
    await p2.evaluate('Online.ping()'); await p2.wait_for_selector('.chat-item .kc-n:not([hidden])'); check(await p2.inner_text('.chat-item .kc-n') == '1', 'Меню: счётчик непрочитанных'); await shot(p2, 'menu'); await p2.click('.chat-item'); await p2.wait_for_selector('.kc-p .kc-n'); check(await p2.evaluate(cols) == [True, True], 'Компьютер: две колонки'); await shot(p2, 'columns')
    await p2.click('.kc-p'); check(await seen(p2, EVIL), 'Меню: сообщение дошло'); await p2.wait_for_function("!document.querySelector('.kc-p .kc-n')", timeout=9000); check(True, 'Меню: прочитанное больше не новое'); check(await p2.evaluate(safe) == [0, 'undefined'], 'Меню: текст не исполняется, ссылки не нажимаются', await p2.evaluate(safe)); check(not await p2.evaluate(LOOK), 'Компьютер: всё помещается', await p2.evaluate(LOOK))
    await say(p2, 'И вам привет'); await p1.click('.chat-top'); await p1.locator('.kc-p', has_text='Тимур').click(); check(await seen(p1, 'И вам привет'), 'Меню: ответ дошёл'); check(await p1.inner_text('.kc-main .kc-title') == '<i>Тимур</i>', 'Меню: имя — текстом')
    # нет связи: понятное сообщение, повтор тем же номером не удваивает
    await p1.evaluate("window.__rpc = KuCloud.rpc; KuCloud.rpc = (n, a) => window.__rpc(n, a).then(r => { if (n !== 'chat_write') return r; const e = new Error('Нет связи с сервером, проверьте интернет'); e.code = 'OFFLINE'; throw e; }); 0")
    await say(p1, 'с перебоями'); await p1.wait_for_selector('.kc-m.fail, .kc-m.me >> text=с перебоями'); await p1.evaluate('KuCloud.rpc = window.__rpc; 0')
    if await p1.locator('.kc-m.fail').count(): await shot(p1, 'fail'); await p1.click('.kc-act >> text=Повторить')
    await p1.wait_for_function("!document.querySelector('.kc-m.fail')"); await p1.wait_for_timeout(300); check(T.sql("select count(*) from private.chat_letters where text = 'с перебоями'") == ['1'] and await p1.locator('.kc-t >> text=с перебоями').count() == 1, 'Меню: повтор не удвоил')
    # удалить своё
    await p1.click('.kc-m.me .kc-b >> nth=-1'); await p1.click('.kc-act >> text=Удалить'); await p1.click('.kc-act >> text=Точно удалить'); await p2.wait_for_function("![...document.querySelectorAll('.kc-t')].some(e => e.textContent === 'с перебоями')", timeout=9000); check(True, 'Меню: удалённое пропало у обоих')
    n = await p2.locator('.kc-m:not(.me) .kc-b[role=button]').count(); check(n == 0, 'Меню: чужое удалить нельзя', n); await p2.press('.kc-inp', 'Escape'); await p2.wait_for_selector('.chat-dlg', state='detached', timeout=3000); check(True, 'Компьютер: Escape закрывает'); await p1.click('.kc-main .kc-x'); slow()
    # комната ожидания: писать сопернику ещё некому, открывается список; потом партия
    f1, room = await pair(p1, p2, 'tictac'); await f1.wait_for_selector('.kn-box .kn-btn >> text=Чат'); await f1.click('.kn-box .kn-btn >> text=Чат'); await f1.wait_for_selector('.kc-p >> text=Тимур'); check(True, 'Ожидание: открывается список разговоров'); await shot(p1, 'wait'); await f1.click('.kc-side .kc-x')
    await p2.evaluate("launchApp('tictac', { quick: true })"); f2 = await frame(p2, 'tictac')
    for f in (f1, f2): await f.wait_for_selector('.kc-fab:not([hidden])', timeout=15000)
    await f1.click('.kc-fab'); await f1.wait_for_selector('.kc-empty >> text=В этой игре вы ещё не'); check(await f1.inner_text('.kc-chip.on') == 'Крестики-нолики' and not await f1.locator('.kc-main .kc-back').count(), 'Партия: сразу переписка с соперником по этой игре'); await say(f1, 'Удачи! ' + EVIL); await f2.wait_for_selector('.kc-peek', timeout=15000); check('Удачи' in await f2.inner_text('.kc-peek') and await f2.inner_text('.kc-fab .kc-n') == '1', 'Партия: подсказка и счётчик у соперника'); await shot(p2, 'peek')
    before = await f2.evaluate("__ev('JSON.stringify(net.moves)')"); await f2.click('.kc-fab'); await f2.click('.kc-inp'); await f2.type('.kc-inp', 'хожу 5 r'); await f2.press('.kc-inp', 'ArrowLeft'); await f2.press('.kc-inp', 'End'); await f2.press('.kc-inp', 'Enter'); check(await seen(f1, 'хожу 5 r'), 'Партия: ответ дошёл')
    check(await f2.evaluate("__ev('JSON.stringify(net.moves)')") == before, 'Партия: набор текста не ходит'); check(await f2.evaluate(safe) == [0, 'undefined'], 'Партия: текст не исполняется'); check(await f2.locator('.kc-tell:not([hidden]), .kc-link').count() == 0, 'Партия: уведомлений нет')
    for p, f, w, h in ((p1, f1, 390, 844), (p1, f1, 844, 390), (p2, f2, 1280, 800)):
        await p.set_viewport_size({'width': w, 'height': h}); await p.wait_for_timeout(300)
        for th in ('light', 'dark'): await p.evaluate("t => KuTheme.set(t)", th); await shot(p, 'game-' + th)
        check(not await f.evaluate(LOOK), f'Партия {w}×{h}: чат помещается', await f.evaluate(LOOK))
    await p1.set_viewport_size({'width': 390, 'height': 844}); check(T.sql(f"select count(*) from private.chat_letters where room = '{room[0]}' and game = 'tictac'") == ['2'], 'Партия: сообщения помечены игрой и комнатой'); await p1.evaluate('Back.step()'); check(await f1.locator('.kc-dock').count() == 0 and await f1.is_visible('.kc-fab') and await p1.evaluate('appOpen()'), 'Партия: «Назад» закрывает только чат')
    # кнопку можно передвинуть, место запоминается
    r = await f1.evaluate("(() => { const r = document.querySelector('.kc-fab').getBoundingClientRect(); return [r.x + 23, r.y + 23]; })()"); await p1.mouse.move(*r); await p1.mouse.down(); await p1.mouse.move(200, 600, steps=6); await p1.mouse.up(); g = await f1.evaluate("(() => { const r = document.querySelector('.kc-fab').getBoundingClientRect(); return [r.x + 23, r.y + 23]; })()"); check(abs(g[0] - 200) < 4 and abs(g[1] - 600) < 4 and await f1.locator('.kc-dock').count() == 0, 'Партия: кнопка передвигается', g)
    await f1.evaluate("localStorage.removeItem('ku_chat_pos')"); await f2.click('.kc-x >> visible=true'); await p2.evaluate('closeApp()'); await p1.wait_for_timeout(300); await f1.click('.kc-fab'); await say(f1, 'спасибо за игру'); check(await seen(f1, 'спасибо за игру'), 'Соперник вышел: дописать можно')
    for p in (p1, p2): await p.evaluate('closeApp()')
    # комнаты больше нет — переписка по игре на месте, отбирается; снова в игре — прежняя переписка; «Дурак» втроём
    T.sql('delete from private.rooms where true'); slow(); await p2.evaluate('Chat.open()'); await p2.click('.kc-p'); await p2.wait_for_selector('.kc-chip >> text=Крестики'); check(await p2.locator('.kc-t').count() == 5 and 'комната ' + room[0] in await p2.inner_text('.kc-list'), 'Комната удалена: в переписке всё, игра подписана', await p2.inner_text('.kc-list')); await shot(p2, 'all')
    await p2.click('.kc-chip >> text=Крестики'); await p2.wait_for_function("document.querySelectorAll('.kc-t').length === 3"); check(True, 'Отбор по игре'); await say(p2, 'а это из меню'); check(await seen(p2, 'а это из меню') and await p2.inner_text('.kc-chip.on') == 'Все', 'Отбор: своё сообщение из меню не пропадает из виду'); await p2.evaluate('Back.step()')
    f1, _ = await pair(p1, p2, 'tictac'); await quick(p2, 'tictac'); await f1.click('.kc-fab:not([hidden])', timeout=15000); check(await seen(f1, 'хожу 5 r') and not await f1.locator('.kc-t >> text=а это из меню').count(), 'Снова в игре: прежняя переписка по ней')
    for p in (p1, p2): await p.evaluate('closeApp()')
    c4 = await T.context(b, (390, 844)); p4 = await T.home(c4); await T.register(p4, 'Бермет'); await p1.evaluate("localStorage.setItem('durak_settings', '{\"n\":3}')"); f1, _ = await pair(p1, p2, 'durak'); await quick(p2, 'durak'); await quick(p4, 'durak'); f4 = await frame(p4, 'durak'); await f1.wait_for_function("KuChat?.desk?.rows.length === 2", timeout=20000); await f1.click('.kc-fab:not([hidden])'); await f1.wait_for_selector('.kc-p'); check(await f1.locator('.kc-p').count() == 2 and 'всем' not in (await f1.inner_text('.kc')).lower(), '«Дурак»: выбор, кому писать'); await shot(p1, 'table')
    slow(); await f1.locator('.kc-p', has_text='Бермет').click(); await say(f1, 'только тебе'); await f4.wait_for_selector('.kc-peek', timeout=15000); check('только тебе' in await f4.inner_text('.kc-peek'), '«Дурак»: дошло выбранному'); f2 = await frame(p2, 'durak'); await p2.wait_for_timeout(1000); check(not await f2.locator('.kc-peek').count() and not await f2.is_visible('.kc-fab .kc-n'), '«Дурак»: третий не видит'); await p1.evaluate('Back.step()'); check(await f1.locator('.kc-p').count() == 2 and await f1.is_visible('.kc-p >> nth=0'), '«Дурак»: «Назад» — к выбору')
    for p in (p1, p2, p4): await p.evaluate('closeApp()')
    # блокировка
    slow(); await p4.evaluate('Chat.open()'); await p4.click('.kc-p'); await p4.click('[aria-label="Ещё"]'); await p4.click('.kc-act >> text=Заблокировать'); await p4.wait_for_selector('.kc-note >> text=Вы заблокировали'); check(await p4.is_disabled('.kc-inp'), 'Блокировка: поле закрыто'); await shot(p4, 'blocked')
    await p1.evaluate('Chat.open()'); await p1.locator('.kc-p', has_text='Бермет').click(); await say(p1, 'ау'); await p1.wait_for_selector('.kc-why >> text=не принимает'); check(True, 'Блокировка: отправителю — понятный отказ'); await p1.click('.kc-act >> text=Убрать'); await p4.click('.kc-act >> text=Разблокировать'); await p4.wait_for_selector('.kc-inp:enabled'); await say(p1, 'теперь дошло'); check(await seen(p4, 'теперь дошло'), 'Блокировка снята'); await p1.click('.kc-main .kc-x')
    # администратор: чужого не видит, запрещает писать; уведомление в Telegram
    c3 = await T.context(b, (360, 640)); p3 = await T.home(c3); await T.login_admin(p3)
    T.sql("update private.telegram set status = 'on', ok_at = now(), bot = 'x', url = '', site = 'https://kuapp.test'; update public.players set tg_ok = true where true; insert into private.tg_links (player_id, user_id, name) select id, row_number() over (), name from public.players where auth_uid is not null")
    await p3.evaluate('Chat.open()'); await p3.wait_for_selector('.kc-empty >> text=Переписок пока нет'); check(True, 'Администратор: чужих переписок нет'); await find(p3, 'Айдай'); await p3.wait_for_selector('.kc-tell:not([hidden])'); check(not await p3.is_checked('.kc-tell input'), 'Меню: «Уведомить» выключено, пока не попросят'); await p3.check('.kc-tell input'); await shot(p3, 'admin'); await say(p3, 'Сегодня турнир'); await p3.wait_for_selector('.kc-note >> text=Уведомление в Telegram отправлено')
    check(T.sql("select count(*) from private.tg_outbox where kind = 'chat'") == ['1'] and not await p3.is_checked('.kc-tell input'), 'Уведомление: одному адресату, после отправки снова выключено'); check(not await p3.evaluate(LOOK), 'Телефон 360: всё помещается', await p3.evaluate(LOOK))
    await p3.click('[aria-label="Ещё"]'); await p3.click('.kc-act >> text=Запретить писать'); await shot(p3, 'mute'); await p3.click('.kc-act >> text=На час'); await p3.wait_for_selector('.kc-note >> text=запрещено писать'); await p1.evaluate('Chat.open()'); await p1.locator('.kc-p', has_text='Админ').click(); await p1.wait_for_selector('.kc-note >> text=Администратор запретил вам писать'); check(await p1.is_disabled('.kc-inp'), 'Запрет: поле закрыто'); await shot(p1, 'muted')
    await p3.evaluate('Back.step()'); await p3.evaluate('Back.step()'); await p3.click('.kc-link >> text=Уведомления в Telegram: да'); await p3.wait_for_selector('.kc-link >> text=Уведомления в Telegram: нет'); check(T.sql("select count(*) from private.tg_people where 'chat' = any (off)") == ['1'], 'Уведомления себе выключаются')
    await p3.click('.kc-link >> text=Кому запрещено'); await p3.wait_for_selector('.kc-mute'); await shot(p3, 'bans'); await p3.click('.kc-act >> text=Разрешить'); await p3.wait_for_selector('.kc-empty >> text=никому не запрещено'); check(T.sql('select count(*) from private.chat_people where muted_until > now()') == ['0'], 'Запрет снят')
    # экраны, темы, ссылка из Telegram
    await p2.evaluate('Chat.open()'); await p2.locator('.kc-p', has_text='Айдай').click(); await p2.wait_for_selector('.kc-t')
    for w, h in ((1280, 800), (844, 390), (390, 844)):
        await p2.set_viewport_size({'width': w, 'height': h}); await p2.wait_for_timeout(200); check(not await p2.evaluate(LOOK), f'Меню {w}×{h}: всё помещается', await p2.evaluate(LOOK))
        for th in ('light', 'dark', 'neon', 'warm') if w == 1280 else ('light', 'dark'): await p2.evaluate("t => KuTheme.set(t)", th); await shot(p2, 'menu-' + th)
    await p2.goto(T.URL + '?go=chat'); await p2.wait_for_selector('.chat-dlg .kc-p', timeout=15000); check(True, 'Ссылка «Открыть чат» открывает чат')
    # база ещё не обновлена или отказала — понятная надпись, а не пустой экран
    await p4.evaluate("document.querySelector('.chat-dlg').close()"); await p4.wait_for_selector('.chat-dlg', state='detached'); await p4.evaluate("window.__rpc = KuCloud.rpc; KuCloud.rpc = n => Promise.reject(Object.assign(new Error('База данных ещё не подготовлена'), { code: 'NOT_READY' })); Chat.open()"); await p4.wait_for_selector('.kc-note >> text=ещё не подготовлена'); check(True, 'Отказ сервера виден')
    # мгновенный канал (на стенде его нет, подставляем): одна подписка на свою тему, сообщение и «прочитано» приходят по сигналу, без опроса
    c5 = await T.context(b, (1280, 800)); p5 = await T.home(c5); await p5.evaluate("window.__ch = {}; KuCloud.channel = (t, e, fn, on) => { __ch[t] = fn; on(true); return Promise.resolve(() => { delete __ch[t]; }); }; 0"); slow()
    T.sql("update private.telegram set status = 'off'"); await T.register(p5, 'Живой'); await p5.evaluate('Online.ping()'); await p5.wait_for_selector('.chat-item'); me = await p5.evaluate('KuCloud.user.playerId'); a = await p1.evaluate('KuCloud.user.playerId'); topics = await p5.evaluate('Object.keys(__ch).sort()'); check(topics == ['chat:' + me, 'player:' + me], 'Канал: только свои темы', topics)
    write = "([to, text]) => KuCloud.rpc('chat_write', { p_id: crypto.randomUUID(), p_to: to, p_text: text }).then(m => m.id)"; fire = "([e, m]) => __ch['chat:' + KuCloud.user.playerId](m, e)"
    i = await p1.evaluate(write, [me, 'сигнал раз']); await p5.evaluate(fire, ['new', {'id': i, 'from': a, 'to': me}]); check(await p5.inner_text('.chat-item .kc-n') == '1', 'Канал: счётчик меню растёт сразу'); await p5.evaluate(fire, ['read', {'with': a, 'unread': 0}]); check(not await p5.is_visible('.chat-item .kc-n'), 'Канал: прочитал в другом месте — счётчик погас')
    await p5.click('.chat-item'); await p5.click('.kc-p'); await seen(p5, 'сигнал раз'); await p5.wait_for_timeout(600); i = await p1.evaluate(write, [me, 'сигнал два']); await p5.evaluate(fire, ['new', {'id': i, 'from': a, 'to': me}]); check(await seen(p5, 'сигнал два', 2500), 'Канал: сообщение по сигналу'); await p5.evaluate(fire, ['gone', {'id': i, 'from': a, 'to': me}]); await p5.wait_for_timeout(100); check(not await p5.locator('.kc-t >> text=сигнал два').count(), 'Канал: удалённое исчезает по сигналу')
    for p in (p1, p2, p3, p4, p5): check(not p.errs, 'Чат: без ошибок', p.errs[:3])
    for c in (c1, c2, c3, c4, c5): await c.close()


async def t_chatfit(b):
    check = T.check; T.open_new(); c1 = await T.context(b, SIZES[0]); p1 = await T.home(c1); await T.register(p1, 'Айдай'); c2 = await T.context(b, (390, 844)); p2 = await T.home(c2); await T.register(p2, 'Тимур')
    for app in T.pick.apps_of('chatfit'):
        if not T.want(app): continue
        try:
            await p1.set_viewport_size({'width': 360, 'height': 640}); f1, room = await pair(p1, p2, app); await quick(p2, app)
            if app == 'durak': await f1.wait_for_function("KuChat?.desk?.data", timeout=15000); await p2.wait_for_timeout(1500); await f1.evaluate("__ev(\"document.querySelector('#btn-room-start, #r-start')?.click()\")")
            await f1.wait_for_selector('.kc-fab:not([hidden])', timeout=20000); await p1.wait_for_timeout(1500)
        except Exception as e: check(False, f'{app}: кнопка чата появилась', repr(e)[:200]); await shot(p1, app + '-bad'); await p1.evaluate('closeApp()'); await p2.evaluate('closeApp()'); continue
        for w, h in SIZES:
            await p1.set_viewport_size({'width': w, 'height': h}); await p1.wait_for_timeout(1700); bad = await f1.evaluate(FIT); check(not bad, f'{app} {w}×{h}: кнопка чата ничего не закрывает', bad); await shot(p1, app)
        await f1.click('.kc-fab'); r = await f1.evaluate("(() => { const r = document.querySelector('.kc-dock').getBoundingClientRect(), i = document.querySelector('.kc-inp').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && i.bottom <= innerHeight && i.width > 150; })()"); check(r, app + ': лист чата помещается')
        await say(f1, 'Привет из ' + app); f2 = await frame(p2, app); await f2.wait_for_selector('.kc-fab:not([hidden])', timeout=15000); await f2.click('.kc-fab'); check(await seen(f2, 'Привет из ' + app, 15000), app + ': сообщение дошло сопернику'); T.sql("update private.chat_letters set created_at = created_at - interval '2 minutes'")
        check(not p1.errs and not p2.errs, app + ': без ошибок', [p1.errs[:2], p2.errs[:2]]); p1.errs.clear(); p2.errs.clear()
        for p in (p1, p2): await p.evaluate('closeApp()'); await p.wait_for_timeout(200)
    await c1.close(); await c2.close()
