"""Проверка версии 9.0: Учёт, Тренер, Конструктор и Маркетплейс. Каждая строка — ошибка, которая уже была. Данные выдуманные."""
import json, os
import __main__ as T

PROG = {'programs': [{'id': 'x', 'name': 'Своя <img src=x onerror="window.hacked=1">', 'description': '<b id="bad">описание</b>', 'estimatedTime': '1 минута', 'exercisesDetails': {'Планка': {'goal': '<img src=x onerror="window.hacked=1">', 'start': '-', 'move': '-'}},
                      'protocol': [{'ex': 'Планка', 'phase': '<i id="bad2">1</i>', 'type': 'work', 'time': 20, 'stepDesc': '<img src=x onerror="window.hacked=1">'}, {'ex': 'Финиш', 'phase': 'Финиш', 'type': 'finish', 'time': 10}]}]}


async def t_audit3(b):
    if T.want('finance'): await finance(b)
    if T.want('company'): await company(b)
    if T.want('diary'): await diary(b)
    if T.want('trainer'): await trainer(b)
    if T.want('tpb'): await tpb(b)
    if T.want('marketplace'): await market(b)


async def finance(b):
    c = await T.context(b, (1280, 800)); p1 = await T.home(c); await T.register(p1, 'Хозяин'); f1 = await T.launch(p1, 'finance'); await f1.evaluate("Store.save(FinCore.starter())"); await p1.wait_for_timeout(300)
    p2 = await T.home(c); f2 = await T.launch(p2, 'finance'); await p2.wait_for_timeout(400)
    add = "([n, a]) => Store.change(D => D.tx.push({ id: n, t: 'e', d: FinCore.today(), a, w: D.ref.wallets[0].id, w2: '', k: '', i: '', p: '', n, m: '' }))"
    # вкладка 2 «заснула»: о чужой записи ещё не узнала
    await f2.evaluate("addEventListener('storage', e => e.stopImmediatePropagation(), true)"); await f2.evaluate("Store.load()"); await f1.evaluate(add, ['one', 1000]); r = await f2.evaluate(add, ['two', 500]); await p1.wait_for_timeout(500)
    ids = await f2.evaluate("(Store.load(), Store.data.tx.map(x => x.id).sort())"); T.check(r and ids == ['one', 'two'], 'Проверка 9.0: Учёт — запись во второй вкладке не стирает запись первой', ids)
    await f2.evaluate("(localStorage.setItem('finance_ref', '{'), 0)"); r = await f2.evaluate(add, ['three', 700]); raw = await f2.evaluate("localStorage.finance_ref"); T.check(not r and raw == '{', 'Проверка 9.0: Учёт — поверх нечитаемого не пишем и говорим об этом', [r, raw])
    await c.close()
    # 10 000 операций: открыть и пройти экраны быстро
    c = await T.context(b, (390, 844)); pg = await T.home(c); await T.register(pg, 'Много'); f = await T.launch(pg, 'finance'); await f.evaluate("""() => { const D = FinCore.starter(); for (let n = 0; n < 10000; n++) D.tx.push({ id: 'T' + n, t: n % 7 ? 'e' : 'i', d: FinCore.addDays('2023-01-01', n % 1400), a: 100 + n, w: D.ref.wallets[0].id, w2: '', k: '', i: '', p: '', n: 'запись ' + n, m: '' }); FinCore.sortTx(D.tx); Store.save(D); refresh(); }""")
    ms = await f.evaluate("""async () => { const r = {}; for (const p of ['home', 'ops', 'plans', 'reports', 'data', 'home']) { const t = performance.now(); go(p); await new Promise(q => requestAnimationFrame(() => setTimeout(q))); r[p] = Math.round(performance.now() - t); } const t = performance.now(); Store.change(D => D.tx[0].n = 'x'); r.save = Math.round(performance.now() - t); return r; }""")
    print('  Учёт, 10 000 операций, мс:', ms); T.check(max(ms.values()) < 2500, 'Проверка 9.0: Учёт — 10 000 операций открываются без задержек', ms); T.check(not pg.errs, 'Проверка 9.0: Учёт — без ошибок', pg.errs); await c.close()


async def company(b):
    """10 000 операций, отказ сети и её возврат, полночь: суммы сверяются простым сложением."""
    n = 'Проверка 9.0: Компании — '; T.open_new(); c = await T.context(b, (1280, 800)); pg = await T.home(c); await T.register(pg, 'Бухгалтер'); f = await T.launch(pg, 'company'); ev = f.evaluate; await f.wait_for_function("Store.state === 'ok'")
    await ev("""async () => { const id = crypto.randomUUID(); await KuCloud.rpc('company_create', { p_name: 'Пример', p_items: CoCore.seed(), p_id: id }); await Store.lists(id); }"""); await f.wait_for_function("Store.id && Store.D.wallet.size > 0", timeout=15000)
    await ev("""async () => { const w = [...Store.D.wallet.keys()][0], a = [...Store.D.art.values()].find(x => x.t === 'out' && !x.np).id; for (let k = 0; k < 4; k++) await Store.save(Array.from({ length: 2500 }, (_, i) => { const d = FinCore.addDays('2024-01-01', (k * 2500 + i) % 1000); return { k: 'op', i: FinCore.newId(), d: { t: i % 4 ? 'out' : 'in', d, m: d.slice(0, 7), a: 100 + i, w, ...(i % 4 ? { art: a } : {}) } }; }), 'Проверка'); }""")
    r = await ev("""() => { let s = 0; for (const w of Store.D.wallet.values()) s += w.open || 0; for (const x of Store.rows.values()) if (x.k === 'op' && x.d) s += x.d.t === 'in' ? x.d.a : -x.d.a; return [Store.D.ops.length, s, [...CoCore.balances(Store.D).values()].reduce((a, b) => a + b, 0)]; }"""); T.check(r[0] == 10000 and r[1] == r[2], n + '10 000 операций записаны, остаток сходится', r)
    ms = await ev("""async () => { const r = {}; for (const [p, a] of [['home'], ['ops'], ['reports', 'profit'], ['reports', 'flow'], ['reports', 'dash'], ['calendar'], ['assets'], ['home']]) { const t = performance.now(); go(p, a); await new Promise(q => requestAnimationFrame(() => setTimeout(q))); r[p + (a || '')] = Math.round(performance.now() - t); } return r; }"""); print('  Компании, 10 000 операций, мс:', ms); T.check(max(ms.values()) < 3000, n + 'экраны с 10 000 операций открываются без задержек', ms)
    await c.set_offline(True); bad = await ev("put([{ k: 'party', i: FinCore.newId(), d: { n: 'Без сети' } }], 'Записано')"); T.check(not bad and not await ev("[...Store.D.party.values()].some(p => p.n === 'Без сети')"), n + 'без сети запись не принимается и не показывается записанной', bad)
    await c.set_offline(False); await ev("document.querySelector('.ku-dialog .ku-btn')?.click()"); ok = await ev("put([{ k: 'party', i: FinCore.newId(), d: { n: 'Со связью' } }], 'Записано')"); T.check(ok and await ev("[...Store.D.party.values()].some(p => p.n === 'Со связью')"), n + 'связь вернулась — запись проходит'); await shots(pg, 'company'); T.check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def diary(b):
    """Ночь по Бишкеку, смена дня в открытом приложении, задача без сети."""
    n = 'Проверка 9.0: Дневник — '; c = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Bishkek'); await c.add_init_script('window.__ev = c => (0, eval)(c)'); await c.clock.install(time='2027-02-28T17:59:30Z')
    pg = await T.home(c); await T.register(pg, 'Автор'); f = await T.launch(pg, 'diary'); await T.until(pg, f.evaluate, "Store.state === 'ok'"); T.check(await f.evaluate('today()') == '2027-02-28', n + 'день — по местному времени', await f.evaluate('today()'))
    await c.set_offline(True); await f.evaluate("void Store.quick({ title: 'Позвонить', day: '2027-03-01', time: '', remind: 'none', refs: [], page: null, list: null, home: '' })"); await pg.wait_for_timeout(300); T.check(await f.evaluate("Store.tasks.some(t => t.title === 'Позвонить' && t.wait)"), n + 'задача без сети видна и ждёт')
    await c.set_offline(False); await c.clock.fast_forward(90000); await pg.wait_for_timeout(300); r = await f.evaluate('[today(), date]'); T.check(r == ['2027-03-01'] * 2, n + 'после полуночи экран переходит на новый день', r)
    T.check(await T.until(pg, f.evaluate, "Store.tasks.some(t => t.title === 'Позвонить' && !t.wait)"), n + 'связь вернулась — задача записалась'); T.check(T.sql("select count(*) from private.diary_tasks where title = 'Позвонить'") == ['1'], n + 'записалась один раз', T.sql("select count(*) from private.diary_tasks")); await shots(pg, 'diary'); T.check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def shots(pg, name):
    if d := os.environ.get('SHOTS'): os.makedirs(d, exist_ok=True); await pg.wait_for_timeout(300); await pg.screenshot(path=f'{d}/{name}.png')


async def trainer(b):
    c = await T.context(b, (390, 844)); await c.add_init_script("if (location.pathname.includes('/apps/trainer/')) localStorage.setItem('mcgill_sound', JSON.stringify({ ttsEnabled: false, intensity: 50 }))")
    pg = await T.home(c); f = await T.launch(pg, 'trainer'); await f.wait_for_function('workoutsData.length > 0'); ev = f.evaluate; hist = "JSON.parse(localStorage.mcgill_history || '[]')"; n = 'Проверка 9.0: Тренер — '
    await f.click('#btn-reset'); await pg.wait_for_timeout(150); T.check(await ev(hist + '.length') == 0, n + 'сброс до начала тренировки не пишет «прервано» в историю', await ev(hist))
    await ev("rawProtocol = [{ ex: 'А', phase: '', type: 'work', time: 40 }, { ex: 'Б', phase: '', type: 'finish', time: 20 }]; applyIntensity(); startTimer()"); await ev("nextStep(); nextStep()"); await pg.wait_for_timeout(100)
    T.check(await ev(hist + '.length') == 1 and await ev(hist + '[0].duration') == 30, n + 'в истории настоящая длительность', await ev(hist)); await f.click('#btn-main'); await pg.wait_for_timeout(200)
    T.check(await ev(hist + '.length') == 1 and await ev('state.isRunning && state.stepIdx === 0'), n + '«Старт» после финиша начинает заново, а не пишет тренировку ещё раз', [await ev(hist + '.length'), await ev('state.stepIdx')])
    # телефон заснул посреди шага на 25 секунд: первый шаг (20 с) прошёл, от второго осталось около 5
    await ev("cancelAnimationFrame(rafId); stepStartTs -= 25000; _rafLoop()"); r = await ev('[state.stepIdx, state.timeLeft]'); T.check(r[0] == 1 and 3 <= r[1] <= 6, n + 'после погасшего экрана время не отстаёт', r)
    await shots(pg, 'trainer'); await ev("loadProgram(0)"); t0 = await ev('totalTime'); await ev("startTimer(); protocol[0].time += 5; totalTime += 5; _hardStop(); resetUI()"); T.check(await ev('totalTime') == t0, n + '«+5 с» действует на одну тренировку', [t0, await ev('totalTime')])
    # тренировка в половине второго ночи по Бишкеку — это сегодня, а не вчера
    T.check(await ev("(() => { const d = new Date(); d.setHours(1, 30, 0, 0); const y = new Date(d); y.setDate(y.getDate() - 1); return calcStreak([{ done: true, date: d.toISOString() }, { done: true, date: y.toISOString() }]); })()") == 2, n + 'дни подряд считаются по местному времени')
    async with pg.expect_file_chooser() as fc: await ev("$('import-file').click()")
    await ev("caches.open('kuapp-shell')"); await (await fc.value).set_files([{'name': 'my.json', 'mimeType': 'application/json', 'buffer': json.dumps(PROG).encode()}]); await pg.wait_for_timeout(400)
    await ev("loadProgram(workoutsData.length - 1); startTimer(); renderHistory(); renderProgramsModal(); saveHistory({ done: true }); renderHistory()"); await pg.wait_for_timeout(300)
    T.check(not await ev("!!window.hacked || !!document.querySelector('#bad, #bad2')"), n + 'текст чужой программы показывается как текст, а не выполняется'); await ev("_hardStop(); resetUI()")
    k = await ev("workoutsData.length"); async_bad = json.dumps({'programs': [{'name': 'Без шагов'}]}).encode()
    await f.set_input_files('#import-file', {'name': 'bad.json', 'mimeType': 'application/json', 'buffer': async_bad}); await pg.wait_for_timeout(300); T.check(await ev('workoutsData.length') == k and 'Ошибка' in await ev("$('import-status').textContent"), n + 'программа без шагов не добавляется', await ev("$('import-status').textContent"))
    await ev("openProgramsModal(); programsModalScreen = 'list'; renderProgramsModal(); document.querySelector('.wprog-del').scrollIntoView()"); await shots(pg, 'trainer-list'); await ev("document.querySelector('.wprog-del').click()"); await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(200); T.check(await ev("workoutsData.length") == k - 1 and await ev("ownPrograms().length") == 0, n + 'свою программу можно убрать')
    await ev("closeModal('modal-programs'); openModal('modal-history')"); await f.locator('#btn-clear-hist').click(); await f.locator('.ku-dialog .ku-btn').first.click(timeout=4000); await pg.wait_for_timeout(200); T.check(await ev(hist + '.length') == 0, n + 'вопрос об очистке истории — поверх окна, нажимается')
    await ev("updateApp()"); await pg.wait_for_timeout(300); T.check(await pg.evaluate("caches.keys().then(k => k.includes('kuapp-shell'))"), n + '«Обновить» не стирает офлайн-копию всей платформы')
    T.check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def tpb(b):
    n = 'Проверка 9.0: Конструктор — '; c = await T.context(b, (1280, 800)); pg = await T.home(c); await T.login_admin(pg); f = await T.launch(pg, 'tpb'); await f.locator('[title="Загрузить список программ"]').first.click(); await f.wait_for_function("JSON.parse(localStorage.cms_programs || '[]').length > 1")
    names = await f.evaluate("JSON.parse(localStorage.cms_programs).map(p => p.title)")
    # программа не дочиталась (нет сети) — «Сохранить» не должно записать пустую поверх настоящей
    await f.evaluate("void (window.__read = CloudDocs.read); CloudDocs.read = async p => { if (p.includes('index')) return window.__read(p); throw new Error('Нет сети'); }; 0"); await f.locator(f'text={names[0]}').first.click(); await pg.wait_for_timeout(400)
    r = await f.evaluate("[...document.querySelectorAll('button')].filter(b => /Свернуть|Добавить (?:блок|упр)|^Сохранить/.test(b.innerText)).map(b => [b.innerText, b.disabled])"); T.check(r and all(x[1] for x in r) and await f.locator('text=Программа не загрузилась').count() == 1, n + 'в непрочитанную программу нельзя добавить блок и сохранить её пустой', r)
    await f.evaluate("CloudDocs.read = window.__read; 0"); await f.locator('text=Программа не загрузилась').click(); await f.wait_for_function("(JSON.parse(localStorage.cms_programs)[0].exercises || []).length > 0")
    await f.evaluate("CloudDocs.read = window.__read; 0"); await f.locator(f'text={names[1]}').first.click(); await f.wait_for_function("(JSON.parse(localStorage.cms_programs)[1].exercises || []).length > 0")
    k = await f.evaluate("JSON.parse(localStorage.cms_programs)[1].exercises.length"); await f.locator('[title="JSON Preview"]').click(); await f.locator('button:has-text("Изменить")').first.click()
    if await f.locator('.json-ta').count():
        await f.locator('.json-ta').first.fill('{"a":1}'); await f.locator('button:has-text("Применить")').first.click(); await pg.wait_for_timeout(300)
        T.check(await f.evaluate("JSON.parse(localStorage.cms_programs)[1].exercises.length") == k, n + 'чужой JSON не стирает программу')
    else: T.check(False, n + 'панель JSON не найдена')
    await pg.evaluate('closeApp()'); await pg.evaluate("""localStorage.setItem('cms_programs', JSON.stringify([{ id: 'z', title: 'Последняя', filename: 'z.json', description: '', exercises: [], fileSha: null }]))"""); f = await T.launch(pg, 'tpb'); await f.locator('text=Последняя').first.click(); await pg.wait_for_timeout(300)
    await f.locator('[title="Удалить программу"]').first.click(); await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(900)
    T.check(await f.evaluate("JSON.parse(localStorage.cms_programs || '[]').length") == 0, n + 'удалённая последняя программа не возвращается', await f.evaluate("localStorage.cms_programs"))
    await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.evaluate('closeApp()'); await pg.evaluate("localStorage.setItem('cms_programs', JSON.stringify([{ id: 'z', title: 'Своя', filename: 'z.json', description: '', exercises: [] }]))"); f = await T.launch(pg, 'tpb'); await pg.wait_for_timeout(300)
    if not await f.locator('[title="Загрузить список программ"]:visible').count(): await f.locator('.mobile-nav-btn').first.click()
    await f.locator('[title="Загрузить список программ"]:visible').first.click(); await f.locator('.ku-dialog .ku-btn').first.click(timeout=4000); await pg.wait_for_timeout(600); T.check(await f.evaluate("JSON.parse(localStorage.cms_programs).length") > 1, n + 'на телефоне вопрос о загрузке списка нажимается'); await shots(pg, 'tpb')
    await pg.evaluate('closeApp()'); await pg.evaluate("localStorage.setItem('cms_programs', '{\"a\":1}')"); f = await T.launch(pg, 'tpb'); await pg.wait_for_timeout(400); T.check(await f.evaluate("document.querySelectorAll('#root button').length") > 2, n + 'испорченный список не ломает экран'); T.check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()


async def market(b):
    n = 'Проверка 9.0: Маркет — '; c = await T.context(b, (390, 844)); pg = await T.home(c); f = await T.launch(pg, 'marketplace'); ev = f.evaluate
    await ev("loadDB(); currentUser = getUser('s1'); enterPlatform()"); T.check(await ev("esc('A&lt;b') === 'A&amp;lt;b' && esc(0) === '0'"), n + 'знак «&» и ноль в тексте не портятся', await ev("[esc('A&lt;b'), esc(0)]"))
    r = await ev("""() => { const d = new Date(); d.setHours(1, 30, 0, 0); DB.requests = [{ id: 'r-night-1', buyerId: 'b1', sellerId: 's1', productId: 'p1', status: 'completed', quantity: 1, totalPrice: 100, comment: '', createdAt: d.toISOString() }]; renderDashboard(); return [...document.querySelectorAll('#dash-chart .bar-val')].map(e => e.textContent); }"""); T.check(r == ['0'] * 6 + ['1'], n + 'ночная заявка — в сегодняшнем столбике', r)
    await ev("switchTab('requests')"); await ev("changeReqStatus('r-night-1', 'completed')"); await pg.wait_for_timeout(100); T.check(await ev("document.querySelector('.bnav-item.active')?.dataset.tab") == 'requests', n + 'после действия вкладка внизу остаётся подсвеченной')
    await ev("toast('Первое')"); await pg.wait_for_timeout(1500); await ev("toast('Второе')"); await pg.wait_for_timeout(1300); T.check(await ev("document.getElementById('toast').classList.contains('show')"), n + 'новое сообщение не гаснет раньше времени')
    await ev("currentUser = getUser('b2'); enterPlatform(); openCreateRequest('p1')"); await f.fill('#cr-qty', '-3'); r = await ev("document.getElementById('cr-total').textContent"); T.check('-' not in r and '−' not in r, n + 'итог не бывает отрицательным', r)
    await ev("DB.chats = [{ id: 'c1', participants: ['b2', 's1'], messages: [] }]; switchTab('chat'); document.getElementById('chat-search').value = 'нет такого'; filterChats()"); T.check((await f.inner_text('#chat-list')).strip() != '', n + 'поиск без результатов говорит об этом')
    T.check(not pg.errs, n + 'без ошибок', pg.errs); await c.close()
