"""Группа browser_test.py: kids — детский вид оболочки и новое «Управление»: карточка игрока, детский режим, наборы, отмена, действия для нескольких.
   SCREEN=390 — один размер экрана; SHOTS=папка — снимки; THEMES=1 — снимки в четырёх темах."""
import os, sys

T = sys.modules['__main__']
FIT = """() => { const w = innerWidth, out = [], ds = [...document.querySelectorAll('dialog[open]')], box = ds.at(-1) || (KuKids.on ? document.querySelector('#kids') : document.querySelector('#tab-admin'));
  if (document.documentElement.scrollWidth > w) out.push('страница шире экрана: ' + document.documentElement.scrollWidth); if (box.scrollWidth > box.clientWidth + 1) out.push('окно шире себя');
  for (const e of box.querySelectorAll('button,input,h1,h2,h3,p,b,small')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.acc,.adm-chips,#admin-tabs')) continue;
    if (r.right > w + 1 || r.left < -1) out.push('за краем: ' + (e.innerText || e.className).slice(0, 40)); if (e.tagName === 'BUTTON' && w < 1000 && r.height < 35.5) out.push('мелкая кнопка ' + Math.round(r.height) + ': ' + (e.innerText || e.className).slice(0, 40)); }
  return [...new Set(out)].slice(0, 6); }"""


async def t_kids(b):
    check, sql = T.check, T.sql; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS'); themes = os.environ.get('THEMES')
    for label, size in T.SCREENS.items():
        if only and str(size[0]) != only: continue
        tag = f'Дети {label}: '; wide = size[0] >= 960
        ca = await T.context(b, size); pa = await T.home(ca); await T.login_admin(pa); ea = pa.evaluate
        ck = await T.context(b, size); pk = await T.home(ck); login = await T.register(pk, f'Алия {size[0]}'); ek = pk.evaluate; kid = await ek('KuCloud.user.playerId')
        cd = await T.context(b, size); pd = await T.home(cd); dad = await T.register(pd, f'Папа {size[0]}'); did = await pd.evaluate('KuCloud.user.playerId')
        async def shot(pg, name):
            r = await pg.evaluate(FIT); check(not r, f'{tag}{name}: всё помещается', r)
            if not shots: return
            await pg.wait_for_timeout(250)
            for th in (('neon', 'light', 'dark', 'warm') if themes else ('neon',)):
                await pg.evaluate("t => KuTheme.set(t)", th); await pg.wait_for_timeout(120); await pg.screenshot(path=f'{shots}/{name}-{size[0]}{"-" + th if themes else ""}.png')
            await pg.evaluate("KuTheme.set('neon')")
        async def until(q, want):
            for _ in range(80):
                got = (sql(q) or [''])[0]
                if got == want: return True
                await pa.wait_for_timeout(50)
            print('   ждали', want, 'в базе', got); return False
        k = lambda f: f"select {f} from private.kids where player_id = '{kid}'"

        # обзор
        await ea("go('admin')"); await pa.wait_for_selector('.totals'); check('Ждёт внимания' in await pa.inner_text('#admin-body'), tag + 'обзор: что ждёт внимания')
        check(await pa.locator('#admin-tabs button').count() == (8 if wide else 3) and await pa.locator('[data-adm=log]').count() == 1, tag + 'все разделы доступны из обзора'); await shot(pa, 'overview')
        # карточка и детский режим
        await pa.click('[data-adm=players]'); await pa.fill('#adm-find', login); await pa.wait_for_function("l => document.querySelectorAll('#adm-list .user-row').length === 1 && document.querySelector('#adm-list').innerText.includes(l)", arg=login); await pa.click('#adm-list .user-row'); await pa.wait_for_selector('.adm-d.card')
        await shot(pa, 'card'); await pa.click('.card [data-sw=on]'); await pa.wait_for_selector('.adm-kid'); check(await until(k('active'), 't') and 'детский режим включён' in await pa.inner_text('.card .adm-undo'), tag + 'детский режим — одним переключателем')
        await pa.click('.card [data-min="60"]'); check(await until(k('minutes'), '60'), tag + 'время в день'); await pa.click('.card [data-undo]'); check(await until(k("coalesce(minutes, 0)"), '0'), tag + '«Отменить» вернуло время'); await pa.wait_for_selector('.card [data-min=""][aria-pressed=true]'); await pa.click('.card [data-min="60"]'); await until(k('minutes'), '60')
        await pa.fill('.card [data-h=from]', '00:00'); await pa.fill('.card [data-h=to]', '23:59'); check(await until(k("from_min || '-' || to_min"), '0-1439'), tag + 'часы'); await pa.wait_for_selector('.card [data-act=anytime]'); await pa.click('.card [data-act=anytime]'); check(await until(k("coalesce(from_min, -1)"), '-1'), tag + 'в любое время')
        await pa.fill('.card [data-friend-find]', dad); await pa.click(f'.card [data-friend="{did}"]'); check(await until(k('friends[1]'), did), tag + 'с кем можно играть'); await pa.wait_for_selector('.card [data-unfriend]'); await shot(pa, 'kidcard')
        # доступ ребёнка: по одному, взрослое — с вопросом
        await pa.click('.card [data-act=apps]'); await pa.wait_for_selector('.acc-d'); has = lambda a: f"select count(*) from private.kid_apps where player_id = '{kid}' and app_id = '{a}'"
        await pa.click('.acc-d [data-a=snake][data-s=true]'); check(await until(has('snake'), '1'), tag + 'открыто одно'); await pa.click('.acc-d [data-a=finance][data-s=true]'); await T.answer(pa, False); check(sql(has('finance')) == ['0'], tag + 'взрослое без подтверждения не открывается')
        await pa.click('.acc-d [data-all=true][data-g="0"]'); await pa.wait_for_timeout(500); check(sql(f"select count(*) from private.kid_apps where player_id = '{kid}' and private.kid_adult(app_id)") == ['0'], tag + '«Открыть все» взрослого не касается')
        await shot(pa, 'kidapps'); await pa.click('.acc-d [data-set=kid]'); check(await until(has('snake'), '0') and await until(has('chess'), '1'), tag + 'детский набор'); await pa.click('.acc-d [data-x]'); await pa.wait_for_function("document.querySelectorAll('dialog[open]').length === 1"); await pa.click('.card [data-x]')

        # детский вид включается у ребёнка сам, без повторного входа
        await ek('Access.load()'); await pk.wait_for_selector('#kids .kid-c'); check(await ek("KuKids.on && $('shell').inert && !document.querySelector('.kid-c[data-kid=finance]') && !document.querySelector('.kid-c[data-kid=snake]')"), tag + 'детский вид: только разрешённое')
        check('Осталось' in await pk.inner_text('.kid-t') and not await pk.locator('[data-kid-act=chat]').count(), tag + 'остаток времени виден, чата нет'); await pk.wait_for_selector('.kid-f button'); await shot(pk, 'kid')
        await pk.click('[data-kid-friend]'); await pk.wait_for_selector('.kid-d .kid-c'); await shot(pk, 'kidfriend'); await pk.click('.kid-d [data-x]'); await pk.click('[data-kid-act=more]'); check(await pk.locator('.kid-d [data-out]').count() == 1, tag + 'тема и выход'); await shot(pk, 'kidmore'); await pk.click('.kid-d [data-x]')
        r = await ek("(async () => { launchApp('snake'); await new Promise(r => setTimeout(r, 400)); const o = appOpen(); if (o) closeApp(); return o; })()"); check(not r, tag + 'закрытая игра не запускается и командой')
        r = await ek("KuCloud.rpc('submit_score', { p_app_id: 'snake', p_raw_score: 1, p_xp: 1 }).catch(e => e.code)"); check(r == 'NO_ACCESS', tag + 'и сервер её не принимает', r)
        # игра, предупреждение, мягкое окончание
        await pk.click('.kid-c[data-kid=memory]'); await pk.wait_for_function('appOpen()'); await pk.wait_for_timeout(1600)
        await until(f"select running::text from private.kid_days where player_id = '{kid}'", 'true'); sql(f"update private.kid_days set seconds = 3600 - 40, seen_at = now() where player_id = '{kid}'"); await ek('KuKids.beat()')
        await pk.wait_for_selector('#kid-bar:not([hidden])', timeout=5000); check('минута' in await pk.inner_text('#kid-bar') and await ek('appOpen()'), tag + 'предупреждение за минуту', await pk.inner_text('#kid-bar')); await shot(pk, 'kidwarn')
        await ek("KuKids.set({ ...KuKids.state, left: 0, stop: 'time' })"); await pk.wait_for_function("$('kid-bar').textContent.includes('закроется через')", timeout=4000); check(await ek('appOpen()'), tag + 'игра не обрывается сразу')
        sql(f"update private.kid_days set seconds = 3600, out_at = now() - interval '6 minutes', running = false where player_id = '{kid}'")
        await pk.wait_for_function('!appOpen()', timeout=36000); await pk.wait_for_selector('.kid-end'); check('На сегодня всё' in await pk.inner_text('#kids') and not await pk.locator('.kid-c').count(), tag + 'мягкое окончание'); await shot(pk, 'kidend')
        await pk.reload(); await pk.wait_for_selector('.kid-end'); check(True, tag + 'после перезагрузки время не начинается заново')
        # обзор: дети сегодня, +15 минут, отмена
        await pa.click('[data-adm=home]'); await pa.wait_for_selector(f'[data-extra="{kid}"]'); check('время вышло' in await pa.inner_text('#admin-body'), tag + 'обзор: у кого вышло время'); await pa.click(f'[data-extra="{kid}"]')
        check(await until(f"select extra from private.kid_days where player_id = '{kid}'", '15'), tag + '+15 минут'); await ek('KuKids.beat()'); await pk.wait_for_selector('#kids .kid-c'); check(True, tag + 'ребёнок снова может играть')
        await pa.click('#tab-admin > .adm-undo [data-undo]'); check(await until(f"select extra from private.kid_days where player_id = '{kid}'", '0'), tag + 'и это отменяется')

        # доступ «по приложению»
        await pa.click('[data-adm=access]'); await pa.click('[data-view=apps]'); await pa.wait_for_selector('.apl-r'); rule = lambda a, f: f"select coalesce((select {f} from private.access_rules where app_id = '{a}')::text, 'нет')"
        await pa.click('[data-rule=guest][data-a=farm]'); check(await until(rule('farm', 'guest'), 'false'), tag + 'переключатель правила'); await pa.click('#tab-admin > .adm-undo [data-undo]'); check(await until(rule('farm', 'guest'), 'true'), tag + 'отмена правила'); await shot(pa, 'byapp')
        await pa.click('.apl [data-app=tetris]'); await pa.fill('.acc-d [data-who]', dad); await pa.wait_for_selector(f'.acc-d .who [data-k="{did}"]'); await pa.click(f'.acc-d .who [data-k="{did}"][data-s=false]'); check(await until(f"select open::text from private.access_own where player_id = '{did}' and app_id = 'tetris'", 'false'), tag + 'закрыто одному из окна приложения'); await shot(pa, 'appsheet'); await pa.click('.acc-d [data-x]')
        before = sql('select app_id, guest, member from private.access_rules order by 1'); await pa.click('#acc-sets'); await shot(pa, 'sets'); await pa.click('.sets [data-set=games]'); check(await until(rule('finance', 'member'), 'false') and sql(rule('snake', 'guest')) == ['true'], tag + 'набор «Только игры»')
        await pa.click('#tab-admin > .adm-undo [data-undo]'); await until(rule('finance', 'member'), 'true'); after = [x for x in sql('select app_id, guest, member from private.access_rules order by 1')]; check(set(before) <= set(after), tag + 'набор отменяется целиком')
        await pa.click('[data-view=table]'); await pa.wait_for_selector('.acc .cell'); check(await pa.locator('.acc .cell').count() > 50, tag + 'таблица на месте'); await shot(pa, 'table')
        # несколько сразу
        await pa.click('[data-adm=players]'); await pa.fill('#adm-find', str(size[0])); await pa.wait_for_function("document.querySelectorAll('#adm-list .user-row').length === 2"); await pa.click('[data-pick]'); await pa.click('[data-page-all]'); check('Выбрано: 2' in await pa.inner_text('.adm-pick'), tag + 'выбрана страница'); await shot(pa, 'pick')
        await pa.click('[data-bulk]'); await pa.wait_for_selector('.bulk'); await shot(pa, 'bulk'); own = f"select count(*) from private.access_own where player_id = '{did}' and not open"
        await pa.click('.bulk [data-set=none]'); await pa.wait_for_selector('.bulk', state='detached'); n = int(sql(own)[0]); check(n == await ea('fullCatalog.flatMap(c => c.games).length') and sql(f"select count(*) from private.kid_apps where player_id = '{kid}' and app_id <> 'kidschool'") == ['0'], tag + 'набор — сразу нескольким', n)
        await pa.click('#tab-admin > .adm-undo [data-undo]'); check(await until(own, '1') and await until(has('chess'), '1'), tag + 'и отменяется: у каждого прежнее')
        # выключили: обычное меню возвращается
        await pa.fill('#adm-find', login); await pa.wait_for_function("document.querySelectorAll('#adm-list .user-row').length === 1"); await pa.click('#adm-list .user-row'); await pa.click('.card [data-sw=on]'); await until(k('active'), 'f'); await ek('KuKids.beat()'); await pk.wait_for_function("!KuKids.on && !$('shell').inert", timeout=5000); check(not await pk.locator('#kids:visible').count(), tag + 'режим выключен — обычное меню')
        for q in (pa, pk, pd): check(not q.errs, tag + 'без ошибок', q.errs[:3])
        for c in (ca, ck, cd): await c.close()
