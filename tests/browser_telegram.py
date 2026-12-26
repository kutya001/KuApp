"""Группа browser_test.py: telegram — подключение бота, обязательная привязка, забытый пароль, смена, настройки, приглашения.
   Telegram поддельный (fakeTelegram в supabase-stack.mjs). SCREEN=390 — один размер экрана; SHOTS=папка — сохранить снимки."""
import json, os, re, sys, urllib.request

T = sys.modules['__main__']
THEMES = ('light', 'dark', 'neon', 'warm')
FIT = """() => { const w = innerWidth, out = [], box = document.querySelector('dialog[open]') || document.querySelector('.page:not([hidden])');
  if (document.documentElement.scrollWidth > w) out.push('страница шире экрана');
  for (const e of box.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('svg,.tbl-wrap,.seg,.quick,.themes,#sett-body>.panel')) continue;
    if (r.right > w + 1 || r.left < -1) out.push('за краем: ' + (e.className || e.tagName));
    if (/^(BUTTON|A|SUMMARY)$/.test(e.tagName) && (e.closest('.tg') || e.closest('#login')) && !e.closest('.note a,.pass,.seg') && !e.matches('.dlg-x,.note a') && r.height < 43.5) out.push('мелкая кнопка ' + Math.round(r.height) + ': ' + (e.innerText || e.className)); }
  return [...new Set(out)].slice(0, 5); }"""
CHAT = [700000]


def tg(**kw): return json.loads(urllib.request.urlopen(urllib.request.Request(T.URL + '__test/tg', json.dumps(kw).encode())).read())


def last(chat): return tg(chat=chat)['sent'][-1]


async def shot(pg, name):
    d = os.environ.get('SHOTS')
    if d: await pg.wait_for_timeout(300); await pg.screenshot(path=f"{d}/{name}-{await pg.evaluate('innerWidth')}.png")


async def fits(pg, tag, name):
    r = await pg.evaluate(FIT); T.check(not r, f'{tag}{name}: всё помещается, кнопки не мельче 44px', r); await shot(pg, name)


async def title(pg, text):
    try: await pg.wait_for_function("t => (document.querySelector('dialog.tg[open] h2')?.textContent || '').includes(t)", arg=text, timeout=9000); return True
    except Exception: return False


async def confirm(pg, chat, tap='Да, это я'):
    """Человек открывает бота по ссылке с экрана и отвечает на его вопрос."""
    await pg.wait_for_selector('dialog.tg[open] [data-t=open]'); url = await pg.get_attribute('dialog.tg[open] [data-t=open]', 'href')
    tg(do='say', chat=chat, text='/start ' + url.split('start=')[1]); tg(do='tap', chat=chat, label=tap)


ACC = "profTab = 'acc'; go('profile')"      # «Профиль», вкладка «Аккаунт»


async def t_telegram(b):
    check, sql = T.check, T.sql; only = os.environ.get('SCREEN')
    for label, size in T.SCREENS.items():
        if only and str(size[0]) != only: continue
        tag = f'Telegram {label}: '; pages = []
        async def person():
            c = await T.context(b, size); pg = await T.home(c); pages.append(pg); return pg
        sql("update private.telegram set status = 'off'; delete from private.tg_links; delete from private.tg_people; delete from private.tg_codes; delete from private.tg_tries; delete from private.tg_outbox; delete from private.invites; update public.players set tg_ok = false")
        CHAT[0] += 100; me, new, other, old = CHAT[0], CHAT[0] + 1, CHAT[0] + 2, CHAT[0] + 3
        # прежний игрок появился до бота
        po = await person(); lo = await T.register(po, 'Айжан'); check(not await po.locator('dialog.tg').count(), tag + 'без бота ничего не требуется')
        await po.evaluate("localStorage.setItem('snake_best', '25'); Saves.sync()"); await po.wait_for_timeout(500)
        # администратор подключает бота
        pa = await person(); await T.login_admin(pa); await pa.evaluate("adminTab = 'telegram'; go('admin')"); await pa.wait_for_selector('#tg-token'); await fits(pa, tag, 'admin-off')
        await pa.fill('#tg-token', '123:неверный'); await pa.click('[data-t=connect]'); await pa.wait_for_selector('#tg-bad .note'); check('не принял' in await pa.inner_text('#tg-bad') and not await pa.input_value('#tg-token'), tag + 'плохой токен: понятно и поле пустое'); await fits(pa, tag, 'admin-bad')
        token = tg()['token']; await pa.fill('#tg-token', token); await pa.click('[data-t=connect]'); await pa.wait_for_selector('[data-t=test]'); text = await pa.content()
        check('@kuapp_test_bot' in text and token not in text and 'сохранён, скрыт' in text, tag + 'бот подключён, токена на странице нет'); await pa.wait_for_selector('#tg-people .user-row')
        await pa.click('[data-t=self]'); await confirm(pa, me); check(await title(pa, 'Telegram привязан'), tag + 'администратор привязал себя'); await pa.click('dialog.tg [data-t=x].btn'); await pa.wait_for_selector('text=Сюда приходят сообщения о новых')
        await pa.click('[data-t=test]'); await pa.wait_for_function("$('toast').textContent.includes('отправлено')"); check('Проверка связи' in last(me)['text'], tag + 'проверка дошла'); await fits(pa, tag, 'admin-on')
        # новый игрок: шаг привязки, «Нет», занятый Telegram, готово
        pn = await person(); await pn.evaluate("openLogin('register')"); await pn.wait_for_function("$('login-hint').textContent.includes('Telegram')"); await fits(pn, tag, 'reg-form'); await pn.evaluate("$('login').close()")
        ln = await T.register(pn, 'Бакыт'); ok = await title(pn, 'Привяжите Telegram'); await pn.wait_for_selector('.linkbox'); check(ok and ln in await pn.inner_text('dialog.tg'), tag + 'после регистрации — шаг привязки'); await fits(pn, tag, 'reg-link')
        await pn.click('dialog.tg summary'); await fits(pn, tag, 'reg-hand'); await pn.keyboard.press('Escape'); await pn.keyboard.press('Escape'); await pn.wait_for_timeout(200); check(await pn.evaluate("!!document.querySelector('dialog.tg[open]')"), tag + 'обязательный экран клавишей не закрыть')
        url = await pn.get_attribute('dialog.tg [data-t=open]', 'href'); tg(do='say', chat=me, text='/start ' + url.split('start=')[1])
        check(await title(pn, 'уже занят'), tag + 'занятый Telegram: понятное окно'); await fits(pn, tag, 'reg-busy'); await pn.click('dialog.tg [data-t=again]')
        await confirm(pn, new, 'Нет'); check(await title(pn, 'отменена'), tag + '«Нет» в чате виден на сайте'); await pn.click('dialog.tg [data-t=again]'); await pn.wait_for_selector('.linkbox')
        await pn.evaluate("document.querySelector('dialog.tg [data-t=open]').addEventListener('click', e => e.preventDefault())"); await pn.click('dialog.tg [data-t=open]'); await pn.wait_for_selector('.tg .wait'); await fits(pn, tag, 'reg-wait')
        await confirm(pn, new); check(await title(pn, 'Готово, Бакыт'), tag + 'экран сам заметил привязку'); await fits(pn, tag, 'reg-done'); await pn.click('dialog.tg [data-t=x]'); check(not await pn.evaluate('KuCloud.user.gate') and not await pn.locator('dialog.tg').count(), tag + 'можно играть')
        # прежний игрок: заслон, исключение, привязка, сохранения целы
        await po.evaluate("localStorage.setItem('snake_best', '40')"); await po.reload(); check(await title(po, 'Чтобы продолжить'), tag + 'прежнего игрока просят привязать'); await po.wait_for_selector('.linkbox'); check('прогресс на месте' in await po.inner_text('dialog.tg'), tag + 'сказано, что прогресс цел'); await fits(po, tag, 'gate')
        if size[0] == 390:
            for th in THEMES: await po.evaluate('t => KuTheme.set(t)', th); await shot(po, 'gate-' + th); await pa.evaluate('t => KuTheme.set(t)', th); await shot(pa, 'admin-' + th)
            await po.evaluate("KuTheme.set('light')"); await pa.evaluate("KuTheme.set('light')")
        await po.click('dialog.tg [data-t=none]'); await fits(po, tag, 'gate-none'); await po.click('dialog.tg [data-t=ask]'); await po.wait_for_selector('.tg .note.good'); await pa.evaluate('renderAdmin()'); await pa.wait_for_selector('#tg-people .btn.primary'); check('просит сделать исключение' in await pa.inner_text('#tg-people'), tag + 'просьба видна администратору')
        await pa.locator('#tg-people .user-row', has_text=lo).locator('button').click(); await pa.wait_for_selector('#tg-people .badge'); await po.click('dialog.tg [data-t=back]'); await po.wait_for_function("!document.querySelector('dialog.tg')", timeout=9000)
        await po.wait_for_function("Saves.status.includes('Не удалось') === false"); check(not await po.evaluate('KuCloud.user.gate'), tag + 'исключение пускает само, без перезагрузки')
        await pa.locator('#tg-people .user-row', has_text=lo).locator('button').click(); await pa.wait_for_function("!document.querySelector('#tg-people .badge')"); await po.evaluate("KuCloud.rpc('online_ping').catch(() => {})"); check(await title(po, 'Чтобы продолжить'), tag + 'отказ сервера открывает экран привязки')
        await confirm(po, old); check(await title(po, 'С возвращением, Айжан'), tag + 'прежний игрок привязал'); await po.click('dialog.tg [data-t=x]'); await po.evaluate('Saves.sync()'); await po.wait_for_timeout(700)
        check(sql(f"select value from player_saves s join players p on p.id = s.player_id where p.login = '{lo}' and key = 'snake_best'") == ['40'], tag + 'сохранение с экрана привязки не потерялось')
        # профиль: смена по коду; настройки; /stop
        await pn.evaluate(ACC); await pn.wait_for_selector('#tg-profile .st.good'); await fits(pn, tag, 'profile'); await pn.evaluate("openSett('tg')"); await pn.wait_for_selector('#tg-notify .sw'); await fits(pn, tag, 'blocks'); await pn.locator('#tg-notify').scroll_into_view_if_needed(); await shot(pn, 'notify')
        await pn.click('[data-t="app:net"]'); await pn.wait_for_function("document.querySelector('[data-t=\"app:net\"]').getAttribute('aria-checked') === 'false'"); await pn.select_option('[data-hour=from]', '22'); await pn.wait_for_timeout(400)
        check(sql(f"select off::text || quiet_from from private.tg_people s join players p on p.id = s.player_id where login = '{ln}'") == ['{net}22'], tag + 'переключатель и часы сохранены'); await pn.click('[data-t="app:net"]'); tg(do='say', chat=new, text='/stop'); await pn.evaluate("openSett('tg')"); await pn.click('[data-t=start]'); await pn.wait_for_timeout(400)
        check(sql("select count(*) from private.tg_people where stopped") == ['0'], tag + 'после /stop можно включить на сайте')
        await pn.evaluate(ACC); await pn.click('[data-t=change]'); await pn.wait_for_selector('#tg-code'); await fits(pn, tag, 'change-code'); await pn.fill('#tg-code', '1'); await pn.click('[data-t=go]'); await pn.wait_for_function("document.querySelector('.tg .err')?.textContent.includes('не подошёл')")
        code = re.search(r'<code>(\d{6})', last(new)['text'])[1]; await pn.fill('#tg-code', code); await pn.click('[data-t=go]'); await confirm(pn, other); check(await title(pn, 'Telegram сменён'), tag + 'смена по коду из прежнего чата'); await pn.click('dialog.tg .btn[data-t=x]')
        sql('delete from private.tg_tries'); await pn.click('[data-t=change]'); await pn.click('dialog.tg [data-t=lost]'); await pn.fill('#tg-pass', T.PASS); await pn.fill('#tg-why', 'Сменился номер'); await fits(pn, tag, 'change-lost'); await pn.click('[data-t=send]'); check(await title(pn, 'Просьба отправлена'), tag + 'просьба ушла'); await fits(pn, tag, 'change-sent'); await pn.click('dialog.tg .btn[data-t=x]')
        await pa.evaluate('renderAdmin()'); await pa.wait_for_selector('[data-t^="yes:"]'); await fits(pa, tag, 'admin-request'); await pa.click('[data-t^="no:"]'); await pa.wait_for_function("!document.querySelector('[data-t^=\"no:\"]')")
        # забыли пароль
        pf = await person(); await pf.evaluate('openLogin()'); await pf.wait_for_timeout(400); await pf.fill('#login-name', ln); await fits(pf, tag, 'login'); await pf.click('#login-forgot'); await pf.wait_for_selector('#tg-login'); check(await pf.input_value('#tg-login') == ln, tag + 'логин перенесён'); await fits(pf, tag, 'forgot')
        n = len(tg(chat=other)['sent']); await pf.click('[data-t=send]'); await pf.wait_for_selector('#tg-code'); await fits(pf, tag, 'forgot-code')
        for _ in range(40):
            if len(tg(chat=other)['sent']) > n: break
            await pf.wait_for_timeout(100)
        code = re.search(r'<code>(\d{6})', last(other)['text'])[1]; await pf.fill('#tg-code', '000000' if code != '000000' else '111111'); await pf.fill('#tg-new', 'пароль-после-1'); await pf.click('[data-t=save]'); await pf.wait_for_function("document.querySelector('.tg .err').textContent.includes('Осталось попыток: 4')")
        await pf.fill('#tg-code', code[:3] + ' ' + code[3:]); await pf.click('[data-t=save]'); check(await title(pf, 'Пароль изменён'), tag + 'новый пароль по коду'); await fits(pf, tag, 'forgot-done'); await pf.click('[data-t=enter]'); await pf.wait_for_function('!!KuCloud.user && !KuCloud.user.gate'); check(True, tag + 'вход новым паролем сразу')
        # приглашение: человека нет на сайте; «ночь» выключена, чтобы проверка не зависела от часов
        sql("insert into private.tg_people (player_id, quiet) select player_id, false from private.tg_links on conflict (player_id) do update set quiet = false; delete from private.online; update private.telegram set ok_at = now()")
        await po.close(); pages.remove(po); await pn.close(); pages.remove(pn); sql('delete from private.online')
        await pf.evaluate("go('online')"); await pf.wait_for_selector('#on-q'); await pf.fill('#on-q', 'айж'); row = pf.locator('#on-found .user-row', has_text='Айжан').first; await row.wait_for(); await fits(pf, tag, 'find'); await row.locator('[data-ask]').click(); check('не в сети' in await pf.inner_text('dialog[open]'), tag + 'сказано, что человек не в сети'); await fits(pf, tag, 'pick')
        await pf.locator('dialog[open] button[value=tictac]').click(); f = None
        for _ in range(80):
            f = next((f for f in pf.frames if '/apps/tictac/' in f.url), None)
            if f: break
            await pf.wait_for_timeout(100)
        await f.wait_for_function("!!document.body?.innerText.includes('Приглашение отправили в Telegram')", timeout=15000); check('10 минут' in await f.evaluate('document.body.innerText') and await f.evaluate('document.documentElement.scrollWidth <= innerWidth'), tag + 'экран «Не в сети»'); await shot(pf, 'invite-sent')
        tg(do='flush'); m = last(old); url = m['keys'][0]['url']; check('Бакыт зовёт в игру' in m['text'], tag + 'приглашение дошло', m['text']); await shot(pf, 'invite-sent')
        # кнопка из сообщения: сначала вход, потом сразу комната
        pg = await (await T.context(b, size)).new_page(); pg.errs = []; pages.append(pg); pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200])); await pg.goto(url); await pg.wait_for_selector('#login[open]', timeout=9000); await pg.fill('#login-name', lo); await pg.fill('#login-pass', T.PASS); await pg.click('#btn-login')
        ok = True
        for p in (pf, pg):
            g = None
            for _ in range(100):
                g = next((x for x in p.frames if '/apps/tictac/' in x.url), None)
                if g: break
                await p.wait_for_timeout(100)
            try: await g.wait_for_function("typeof net !== 'undefined' && !!net", timeout=15000)
            except Exception: ok = False
        check(ok, tag + 'по кнопке из Telegram партия началась у обоих'); await pg.evaluate('Online.ping()'); await pg.wait_for_timeout(500); check(await pg.locator('#invite').is_hidden(), tag + 'приглашение в эту же комнату больше не висит'); await shot(pg, 'invite-joined')
        # хозяин закрыл сайт и вернулся по кнопке «уже в комнате»
        tg(do='flush'); back = next(k['url'] for x in reversed(tg(chat=other)['sent']) for k in x['keys'] if 'уже в комнате' in x['text']); await pf.goto(back); g = None
        for _ in range(100):
            g = next((x for x in pf.frames if '/apps/tictac/' in x.url), None)
            if g: break
            await pf.wait_for_timeout(100)
        try: await g.wait_for_function("typeof net !== 'undefined' && !!net || !!document.body?.innerText.includes('закрыта')", timeout=15000); ok = True
        except Exception: ok = False
        check(ok, tag + 'возврат в свою комнату по ссылке')
        # бот перестал отвечать
        tg(fail=401); sql("update private.telegram set ok_at = now() - interval '5 minutes'"); tg(do='flush'); await pa.evaluate('renderAdmin()'); await pa.wait_for_selector('.st.bad'); check('токен отозван' in (await pa.inner_text('#admin-body')).lower(), tag + 'сбой виден в «Управлении»'); await fits(pa, tag, 'admin-down'); tg(fail=0)
        await pa.click('[data-t=off]'); await T.answer(pa, True); await pa.wait_for_selector('#tg-token'); check(sql('select status from private.telegram') == ['off'], tag + 'бот отключён')
        errs = [e for p in pages for e in p.errs]; check(not errs, tag + 'без ошибок JS', errs[:3])
        for p in pages: await p.context.close()
