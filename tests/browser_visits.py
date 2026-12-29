"""Группа browser_test.py: visits — «Просмотры» и «Заявки» в «Моём учёте»: прежний журнал вместе с новыми визитами, отбор, карточки, заявки, права, без сети.
   Визиты и заявки приходят через настоящую функцию visits на стенде. SCREEN=390 — один размер экрана; SHOTS=папка — сохранить снимки."""
import json, os, sys, urllib.error, urllib.request, uuid

T = sys.modules['__main__']
PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
BAD = '<img src=x onerror="window.hacked=1">'
# прежний журнал: выдуманные строки
OLD = {'cols': ['Дата записи', 'IP-адрес', 'Страна', 'Город', 'Источник (Ref)', 'URL', 'Тип устройства', 'Бренд', 'ОС', 'Время на странице (с)', 'Кликнул', 'Свой столбец'],
       'rows': [['2025-11-0%d 10:00:00' % (i % 9 + 1), '192.0.2.%d' % (i % 5 + 1), 'Kyrgyzstan', 'Osh' if i % 2 else 'Bishkek', 'src=hh · https://hh.example/x' if i % 7 == 0 else 'https://www.instagram.com/a', 'https://kutya001.github.io/' + ('My-Services/' if i % 3 == 0 else 'resume/'), 'Mobile', 'Samsung', 'Android', i, True, 'x%d' % i] for i in range(70)]}
FIT = """() => { const w = innerWidth, out = [], box = document.querySelector('.sheet-bg:last-of-type .sheet') || document.querySelector('main'); if (document.documentElement.scrollWidth > w) out.push('страница шире экрана');
  for (const e of box.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('svg,.g-scroll,.chart,.g-pages')) continue; if (r.right > w + 1 || r.left < -1) out.push('за краем: ' + (e.className || e.tagName));
    if (/^(BUTTON|A|SELECT)$/.test(e.tagName) && !Desk.on && r.height < 39.5) out.push('мелкая кнопка ' + Math.round(r.height) + ': ' + (e.innerText || e.className)); } return [...new Set(out)].slice(0, 5); }"""
N = [0]


def send(body, ua=PHONE, ip=None):
    N[0] += 1; r = urllib.request.Request(T.URL + 'functions/v1/visits', json.dumps(body).encode(), {'content-type': 'text/plain', 'origin': 'https://kutya001.github.io', 'user-agent': ua, 'x-test-ip': ip or f'198.51.100.{N[0] % 250 + 1}'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return json.loads(e.read())


def visit(site='resume', ua=PHONE, who=None, ip=None, **kw):
    i = str(uuid.uuid4()); r = send({'t': 'open', 'id': i, 'who': who or str(uuid.uuid4()), 'site': site, 'screen': '390x844', 'locale': 'ru-RU', 'tz': 'Asia/Bishkek', 'lang': 'ru', **kw}, ua, ip); assert r == {'ok': True}, r; return i


async def t_visits(b):
    check, sql = T.check, T.sql; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for label, size in T.SCREENS.items():
        if only and str(size[0]) != only: continue
        tag = f'Просмотры {label}: '; sql('delete from private.leads where true; delete from private.visits where true; delete from private.visit_limits where true'); sql("delete from public.player_saves where key like 'finance%'"); desk = size[0] >= 1000
        who = str(uuid.uuid4()); first = visit(who=who, src='ivanov-bank', ref='https://l.instagram.com/x'); send({'t': 'leave', 'id': first, 'sec': 95, 'scroll': 80, 'sections': ['about', 'skills'], 'acts': ['pdf', 'whatsapp'], 'lang': 'en'})
        visit('services', PC, who); visit('services', PC, src=BAD[:40]); visit(ua='Googlebot/2.1'); lead = str(uuid.uuid4())
        assert send({'t': 'lead', 'id': lead, 'visit': first, 'site': 'resume', 'name': BAD, 'contact': '0555 000 111', 'message': 'Первая строка\n' + BAD, 'src': 'ivanov-bank'}) == {'ok': True}
        send({'t': 'lead', 'id': str(uuid.uuid4()), 'site': 'services', 'name': 'Тест', 'contact': '@test_user_1', 'message': ''})
        c = await T.context(b, size); pg = await T.home(c); await T.login_admin(pg); f = await T.launch(pg, 'finance'); ev = f.evaluate
        async def shot(name):
            r = await ev(FIT); check(not r, f'{tag}{name}: всё помещается', r)
            if shots: await pg.wait_for_timeout(250); await pg.screenshot(path=f'{shots}/{name}-{size[0]}.png')
        async def ready(): await f.wait_for_function("Visits.done && !Visits.st", timeout=9000)
        check(await ev("$('nav-views').hidden") is False, tag + 'раздел виден и без прежнего журнала'); await ev("go('views')"); await ready(); check(await ev('viewPass().length') == 3, tag + 'пустой учёт: новые визиты уже видны')
        await ev("v => { const s = JSON.stringify(Store.data.tx); Store.change(D => { D.views = v; }); refresh(); }", OLD); await f.wait_for_function('viewPass().length === 73')
        top = await ev("viewPass().slice(0, 4).map(v => [!!v.v, v.site, v.src, v.n])"); check([x[0] for x in top] == [True, True, True, False] and top[2] == [True, 'resume', 'ivanov-bank', 2], tag + 'новые сверху, прежние ниже, повторный посетитель узнан', top)
        text = await f.locator('main').inner_text(); check(('73 просмотра' in text or '73' in text) and 'По месяцам' in text and 'Города' in text, tag + 'сводка по всем просмотрам'); await shot('seen')
        # отбор
        async def count(js, want, name): await ev(js); n = await ev('viewPass().length'); check(n == want, tag + name, n)
        await f.select_option('#vf-site', 'services'); await count('0', 2 + 24, 'отбор по сайту'); await f.select_option('#vf-site', 'resume'); await count('0', 1 + 46, 'отбор: резюме'); await f.select_option('#vf-site', '')
        await f.select_option('#vf-src', 'ivanov-bank'); await count('0', 1, 'отбор по метке'); await f.select_option('#vf-src', 'hh'); await count('0', 10, 'метка из прежнего журнала'); await f.select_option('#vf-src', '')
        await f.select_option('#vf-period', 'week'); await count('0', 3, 'отбор по периоду'); await f.select_option('#vf-period', 'own'); await f.fill('#vf-from', '2025-11-02'); await f.fill('#vf-to', '2025-11-02'); await f.locator('#vf-to').dispatch_event('change'); await count('0', 8, 'свой период'); await shot('own')
        await ev("Object.assign(Visits.f, { period: '', from: '', to: '' }); refresh()"); await f.click('[data-k=again]'); await count('0', 72, 'повторные посетители'); await f.click('[data-k=again]'); await f.click('[data-k=bots]'); await count('0', 74, 'роботы скрыты, пока не попросят'); await f.click('[data-k=bots]')
        # карточки
        if desk: check(await f.locator('#g-views tbody tr[data-i]').count() > 10, tag + 'на компьютере — таблица'); await f.locator('#g-views tbody tr[data-i="2"] td').first.click()
        else: check(await f.locator('#v-list .tx').count() == 60, tag + 'список порцией'); await f.click('#v-more'); check(await f.locator('#v-list .tx').count() == 73, tag + '«Показать ещё»'); await f.locator('#v-list .tx').nth(2).click()
        s = await f.locator('.sheet').inner_text(); check(all(w in s for w in ('Test Telecom', 'ivanov-bank', '1 мин 35 с', '80%', 'Навыки', 'скачал PDF', 'Английский', 'iPhone', 'Asia/Bishkek', 'Другие визиты этого посетителя: 1', 'Заявка с этого визита')), tag + 'карточка визита со всеми данными', s[:900]); await shot('card')
        await f.locator('[data-act=swapView]').first.click(); s = await f.locator('.sheet').inner_text(); check('Визитка' in s and 'Windows' in s and await f.locator('.sheet').count() == 1, tag + 'переход к другому визиту'); await ev('kuBack()'); check(await f.locator('.sheet').count() == 0, tag + '«Назад» закрывает карточку')
        await ev("Acts.openView({ id: viewPass().at(-1).id })"); s = await f.locator('.sheet').inner_text(); check('192.0.2.' in s and 'Остальное: 1' in s, tag + 'карточка прежнего просмотра как была'); await ev('kuBack()')
        # заявки
        check('2' in await f.locator('.seg [data-v=leads]').inner_text(), tag + 'число новых заявок'); await f.click('.seg [data-v=leads]'); s = await f.locator('main').inner_text(); check(BAD in s and 'Новая' in s, tag + 'заявки списком, чужой код показан буквами', s[:300]); await shot('leads')
        await (f.locator('#g-leads tbody tr', has_text='0555').locator('td').first if desk else f.locator('.tx', has_text='0555')).click(); check(await f.get_attribute('.lead-go a', 'href') == 'https://wa.me/996555000111' and 'Первая строка\n' in await f.locator('.lead-text').inner_text(), tag + 'карточка заявки: ответить и прочитать'); await shot('lead')
        await f.click('[data-act=leadSet][data-v=work]'); await f.wait_for_function("$('toast').textContent.includes('в работе')"); check(sql(f"select status from private.leads where id = '{lead}'") == ['work'] and await ev('Visits.fresh') == 1, tag + 'состояние записано')
        # заявку читали дольше 20 секунд: загрузка идёт одновременно с правкой и не должна вернуть старое
        await ev(f"(() => {{ const p = Visits.load(true); Acts.leadSet({{ id: '{lead}', v: 'done' }}); return p; }})()"); await pg.wait_for_timeout(300); await ready(); check(await ev(f"Visits.leads.find(l => l.id === '{lead}').status") == 'done' and sql(f"select status from private.leads where id = '{lead}'") == ['done'], tag + 'загрузка не откатывает состояние')
        await f.click('.sheet [data-act=openView]'); check('Просмотр' in await f.locator('.sheet h2').last.inner_text(), tag + 'из заявки — к визиту'); await ev('kuBack()')
        await f.click('[data-act=dropLead]'); await f.locator('.ku-dialog .ku-btn:not(.red)').first.click(); check(sql('select count(*) from private.leads') == ['2'], tag + 'удаление спрашивает'); await f.click('[data-act=dropLead]'); await f.locator('.ku-dialog .ku-btn.red').click(); await f.wait_for_function("$('toast').textContent.includes('удалена')"); check(sql('select count(*) from private.leads') == ['1'] and await f.locator('.sheet').count() == 0, tag + 'заявка удалена')
        check(not await ev('window.hacked') and not await pg.evaluate('window.hacked'), tag + 'чужой код не выполнился')
        await ev('kuBack()'); check(await ev('page') == ('home' if desk else 'more'), tag + '«Назад» — раздел выше')
        # новое появляется без перезагрузки; без сети прежнее на месте
        send({'t': 'leave', 'id': first, 'sec': 300}); visit(src='новая'); await ev("go('views')"); await ev('Visits.load(true)'); await ready(); r = await ev(f"[viewPass().length, viewPass()[0].src, Visits.rows.get('{first}').sec]"); check(r == [74, 'новая', 300], tag + 'догружено только новое и дополненное', r)
        await pg.route('**/rest/v1/rpc/*_pull', lambda r: r.abort()); await ev('Visits.load(true)'); await f.wait_for_selector('.v-note.bad'); check(await ev('viewPass().length') == 74, tag + 'без сети: понятно, список на месте'); await shot('offline'); await pg.unroute('**/rest/v1/rpc/*_pull'); await f.click('[data-act=visitsAgain]'); await ready(); check(await f.locator('.v-note').count() == 0, tag + '«Повторить» помогает')
        keys = await pg.evaluate("JSON.stringify(localStorage)"); check('ivanov-bank' not in keys and 'Test Telecom' not in keys, tag + 'новые визиты не попадают в сохранения')
        # настройка сообщений и обычный игрок
        check(not [e for e in pg.errs if 'Failed to load' not in e], tag + 'без ошибок', pg.errs[:3]); await c.close()
        c = await T.context(b, size); pg = await T.home(c); await T.register(pg, 'Обычный'); f = await T.launch(pg, 'finance'); check(await f.evaluate("$('nav-views').hidden") and not await f.evaluate('Visits.mine'), tag + 'обычному игроку раздела нет')
        await f.evaluate("v => { Store.change(D => { D.views = v; }); go('views', 'leads'); }", OLD); await pg.wait_for_timeout(300); check(await f.evaluate('viewPass().length') == 70 and await f.locator('.seg [data-v=leads]').count() == 0, tag + 'обычный игрок видит только свой журнал'); await f.evaluate("Store.change(D => { D.views = { cols: [], rows: [] }; })"); await c.close()
