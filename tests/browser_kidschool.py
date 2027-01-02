"""«Школа логики» в настоящем Chromium: каждый шаг каждого курса помещается и проходится нажатиями, партии, грамота, альбом, раздел взрослых, темы.
   Запуск — через tests/browser_test.py kidschool. Картинки: SHOTS=папка, один размер: SCREEN=390."""
import asyncio
import json
import os
from pathlib import Path
import __main__ as T
from browser_battle import sizes, shot
from browser_durak import CONTRAST as BASE

CONTRAST = BASE.replace("e.classList.contains('ku-card')", "e.matches('.ku-card')").replace("e.id === 'durak'", "e.id === 'school'").replace("'--felt'", "'--bg2'").replace("'button, small, b, p, h2, .fan'", "'button, small, b, p, h1, h2, h3, span, .fan'")
# что не помещается, что мельче 44 точек, что под стрелкой платформы, что на что налезло
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, vis = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), ov = [...document.querySelectorAll('.ku-overlay.open')].pop(), root = ov || document.querySelector('.s.on'), roll = !ov && root.classList.contains('roll');
  for (const e of root.querySelectorAll('button, .grid, .bubble, .box, .desk, .line i, h1, h2, h3, p, b, small, input, canvas')) { if (!vis(e) || e.closest('.hero')) continue; const r = e.getBoundingClientRect(), id = (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 24); if (!r.width) continue;
    if (r.left < -1 || r.right > W + 1) out.push('за краем ' + id); if (!roll && !ov && (r.top < -1 || r.bottom > H + 1)) out.push(`ниже экрана ${id} ${r.bottom | 0}`);
    if (e.tagName === 'BUTTON' && !e.matches('.grid .c') && (r.width < 43.5 || r.height < 43.5)) out.push(`мелко ${id} ${r.width | 0}×${r.height | 0}`); if (e.matches('button.c') && r.width < 36) out.push('мелкая клетка ' + (r.width | 0));
    if (r.left < 60 && r.top < 60 && r.right > 4 && r.bottom > 4 && !ov && !(roll && root.scrollTop)) out.push('под стрелкой ' + id); if (e.tagName === 'BUTTON' && !e.matches('.c, .card') && e.scrollWidth > e.clientWidth + 2) out.push('обрезано ' + id); }
  const hit = (a, b) => { a = a.getBoundingClientRect(); b = b.getBoundingClientRect(); return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2; };
  if (!ov && root.id === 's-step') { const P = [...root.querySelectorAll('.bar h2, .bar .ku-btn, .bubble, #st-hero, .grid, .desk, .pad, .opts, .line, .cards2, .foot .ku-btn')].filter(vis); P.forEach((a, i) => P.slice(i + 1).forEach(b => { if (hit(a, b)) out.push(`налезло ${a.id || a.className} на ${b.id || b.className}`); })); }
  return [...new Set(out)].slice(0, 6); }"""
# решить открытый шаг нажатиями на те же кнопки, что нажимает ребёнок
SOLVE = """async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), q = cur.q, st = $('stage'), at = i => st.querySelector(`.grid [data-i="${i}"]`).click(), opt = x => [...st.querySelectorAll('.opt')].find(b => b.dataset.q === x && !b.classList.contains('yes')).click(), until = async f => { for (let i = 0; i < 300 && !f(); i++) await wait(40); };
  if (q.t === 'ttt') at(Kid.tttOk(q.b, 'X', q.goal)[0]);
  if (q.t === 'hunt') for (const i of Kid.huntPath(Kid.hunt({ ...q, p: q.piece, foes: (q.foes || '').replace(/([a-h]\\d)[a-z]/g, '$1') }))) { at(i); await wait(20); }
  if (q.t === 'chess') { const m = Kid.chessOk(q.b, q.goal)[0]; at(Steps.to8(Chess.from(m))); at(Steps.to8(Chess.to(m))); }
  if (q.t === 'men') { if (q.goal.startsWith('far')) for (const s of ['b2', 'c3', 'c3', 'd4']) at(menKey(Checkers.at(8 - +s[1], s.charCodeAt(0) - 97))); else { const m = Kid.menOk(Kid.men(q.b), q.goal)[0]; for (const i of [m.f, ...m.p]) at(menKey(i)); } }
  if (q.t === 'sud') { const g = Kid.sudoku(q.b)[0]; [...q.b].forEach((v, i) => { if (v === '0') { at(i); st.querySelector(`.pad [data-v="${g[i]}"]`).click(); } }); }
  if (q.t === 'next') opt(Kid.nextOf(q.q, q.rule)); if (q.t === 'odd') st.querySelectorAll('.opt')[Kid.oddBy(q.q, q.by)].click();
  if (q.t === 'pairs') { const c = [...st.querySelectorAll('.card')], seen = {}; for (const b of c) { if (b.classList.contains('yes')) continue; b.click(); const k = b.querySelector('.fr').innerHTML; const mate = c.find(x => x !== b && !x.classList.contains('yes') && seen[x.dataset.i] === k); seen[b.dataset.i] = k; if (mate) mate.click(); else { const o = c.find(x => x !== b && !(x.dataset.i in seen)); if (o) { o.click(); seen[o.dataset.i] = o.querySelector('.fr').innerHTML; } } await until(() => !c.some(x => x.classList.contains('up') && !x.classList.contains('yes'))); }
    for (const b of c) if (!b.classList.contains('yes')) { b.click(); c.find(x => x !== b && !x.classList.contains('yes') && seen[x.dataset.i] === seen[b.dataset.i]).click(); await wait(20); } }
  if (q.t === 'order') { await until(() => !st.querySelector('.under').classList.contains('wait') && st.querySelectorAll('.ask').length === q.q.length && /Теперь ты/.test($('st-text').textContent)); for (const x of q.q) [...st.querySelectorAll('.opt')].find(b => b.dataset.q === x).click(); }
  if (q.t === 'gone') { await until(() => st.querySelector('.ask')); opt(q.miss); }
  if (q.t === 'road') { for (const [d, n] of Kid.solve(q)) { st.querySelector(`[data-d=${d}]`).click(); for (let k = 1; k < n; k++) [...st.querySelectorAll('.slot.full')].pop().click(); } st.querySelector('.go').click(); }
  if (window.KID_SOLVE?.[q.t]) await KID_SOLVE[q.t]({ q, st, at, opt, until, wait, ctl: cur.ctl });
  await until(() => cur.done); return cur.done && cur.miss === 0; }"""
# решатели новых видов: tests/kidsolve/*.js дописывают window.KID_SOLVE = { вид: async ({ q, st, at, opt, until, wait, ctl }) => нажатия }
SOLVERS = '\n;'.join(['window.KID_SOLVE = {}'] + [p.read_text(encoding='utf-8') for p in sorted((Path(__file__).parent / 'kidsolve').glob('*.js'))])


async def fit(f, tag):
    await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity || a.effect.target.closest?.('.hero'))", timeout=8000); bad = await f.evaluate(FIT); T.check(not bad, tag + 'всё помещается', bad)


async def t_kidschool(b):
    T.open_new()
    for label, size in sizes().items():
        w = size[0]; tag = f'Школа логики {label}: '; c = await T.context(b, size); pg = await T.home(c)
        await pg.evaluate("localStorage.setItem('kidschool_data', '{\"v\":1,\"asked\":true,\"st\":{\"ttt\":5},\"age\":77}')")                  # испорченное сохранение не мешает
        await pg.emulate_media(reduced_motion='reduce'); f = await T.launch(pg, 'kidschool'); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000)
        ev = lambda s: f.evaluate('s => __ev(s)', s); await ev(SOLVERS + '; 1'); until = lambda s, ms=9000: f.wait_for_function(f'__ev({json.dumps(s)})', timeout=ms)
        await ev("window.__said = []; if (window.speechSynthesis) speechSynthesis.speak = u => { __said.push(u.text); }; 1")
        await fit(f, tag + 'главная — '); await shot(pg, f'kid-home-{w}'); T.check(await ev("[S.age, Object.keys(S.st).length].join()") == '1,0', tag + 'испорченное сохранение заменено')
        # курс: открыт только первый шаг, голос читает, «Назад» по одному
        await f.click('[data-c=ttt]'); await fit(f, tag + 'курс — '); T.check(await f.locator('.stepb:not([disabled])').count() == 1, tag + 'сначала открыт первый шаг'); await f.click('.stepb.now'); T.check('девять клеток' in (await ev('__said.join()')), tag + 'задание прочитано вслух', await ev('__said'))
        await f.click('#btn-mute'); n = await ev('__said.length'); await f.click('#btn-next'); T.check(await ev('__said.length') == n and await ev('S.voice === false && cur.i === 1'), tag + 'голос выключается'); await f.click('#btn-say'); T.check(await ev('__said.length') == n + 1, tag + 'кнопка читает и при выключенном голосе')
        await f.click('#btn-next'); await f.click('#stage .c >> nth=8'); T.check(await ev('cur.miss === 1 && !cur.done') and 'Почти' in await f.inner_text('#st-text'), tag + 'ошибка — мягкая подсказка'); await f.click('#btn-hint'); T.check(await f.locator('#stage .key').count() == 1, tag + 'подсказка показывает клетку')
        await f.evaluate(SOLVE.replace('=== 0', '>= 0')); T.check(await ev("S.st.ttt.b1.s === 2 && S.st.ttt.b1.e === 1 && S.st.ttt.b1.h === 1"), tag + 'две звезды после ошибки, трудность записана'); await fit(f, tag + 'шаг пройден — ')
        await ev('kuBack()'); T.check(await ev("page === 'course'"), tag + '«Назад» из шага — к дорожке'); await ev('kuBack()'); T.check(await ev("page === 'home' && kuBack() === false"), tag + 'дальше — главная')
        await ev('S.sound = false; S.age = 1; 1')
        # дорожка: стена, исправление
        await ev("openStep(course('road'), 0)"); await f.click('[data-d=u]'); await f.click('[data-d=u]'); await f.click('.go'); await until('cur.miss === 1'); T.check('дороги нет' in await f.inner_text('#st-text') and await f.locator('.slot.now').count() == 1, tag + 'программа с ошибкой: карточка отмечена'); await f.click('[data-s="0"]'); T.check(await f.locator('.slot.full').count() == 1, tag + 'карточку можно убрать')
        # «Сначала», пока соперник думает: его ход отменяется, а дальше игра живая
        i = await ev("openStep(course('chplay'), course('chplay').steps.findIndex(s => s.t === 'chgame')), cur.i"); start = await ev("[...document.querySelectorAll('#stage .c')].map(b => b.getAttribute('aria-label')).join()"); await ev("cur.ctl.next().forEach(b => b.click()); $('btn-again').click()"); await pg.wait_for_timeout(1300)
        T.check(i >= 0 and await ev("[...document.querySelectorAll('#stage .c')].map(b => b.getAttribute('aria-label')).join()") == start, tag + '«Сначала» отменяет ход соперника'); await ev("cur.ctl.next().forEach(b => b.click())"); await pg.wait_for_timeout(1300); T.check(await ev("cur.done || cur.ctl.next().length > 0"), tag + 'после «Сначала» соперник отвечает')
        # партии нажатиями: ход, ответ, отмена, закрыли и продолжили
        for g, moves in (('ttt', [4]), ('men', [42, 33]), ('pawns', [12, 28]), ('chess', [12, 28])):
            await ev("show('games')"); await f.click(f'[data-g={g}][data-l="1"]'); await fit(f, f'{tag}партия {g} — '); before = await ev('cur.ctl.moves.length')
            for i in moves: await f.click(f'#stage [data-i="{i}"]')
            await until('cur.ctl.moves.length === 2'); T.check(before == 0 and await ev(f"Store.party().g === '{g}'"), f'{tag}{g}: ход сделан, Кнопик ответил'); await shot(pg, f'kid-game-{g}-{w}'); await f.click('#btn-hint'); T.check(await f.locator('#stage .key').count() >= 1, f'{tag}{g}: подсказка в партии')
            await ev('kuBack()'); await fit(f, f'{tag}{g}: пауза — '); await ev('kuBack()'); T.check(await ev("page === 'home'"), f'{tag}{g}: «Назад» — пауза, потом выход'); await f.click('#btn-play'); await f.click('#btn-resume'); T.check(await ev('cur.ctl.moves.length === 2'), f'{tag}{g}: партия продолжается'); await f.click('#btn-again'); T.check(await ev('cur.ctl.moves.length === 0'), f'{tag}{g}: ход вернулся')
        # партия до конца сама
        await ev("startParty('ttt', 0)"); await ev("(async () => { while (cur && !cur.done) { const b = document.querySelectorAll('#stage .c'), s = [...b].map(x => x.querySelector('.x') ? 'X' : x.querySelector('.o') ? 'O' : '.').join(''), w = Kid.wins(s, 'X')[0] ?? Kid.free(s)[0]; b[w]?.click(); await new Promise(r => setTimeout(r, 120)); } })()")
        await until("$('over').classList.contains('open')", 15000); await fit(f, tag + 'итог партии — '); await shot(pg, f'kid-over-{w}'); T.check(await ev("S.games.ttt.n === 1 && Store.party() === null"), tag + 'партия записана и больше не продолжается'); await f.click('#ov-ok')
        # грамота и наклейки: курс закрыт последним обязательным шагом
        await ev("S.name = 'Айжан <b>'; COURSES[5].steps.forEach(s => Store.pass(COURSES[5], s, 3)); delete S.st.memory.c1; delete S.gifts.fish; openStep(COURSES[5], 3)"); await f.evaluate(SOLVE); await f.click('#btn-next'); T.check(await f.locator('#ov-gift .gift').count() == 1, tag + 'новая наклейка показана'); await fit(f, tag + 'наклейка — '); await f.click('#ov-ok')
        await until("$('cert').classList.contains('open') && $('cert-cv').dataset.c === 'memory'"); await fit(f, tag + 'грамота — '); await shot(pg, f'kid-cert-{w}')
        T.check(await ev("(() => { const d = $('cert-cv').getContext('2d').getImageData(465, 455, 270, 280).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return n > 8000; })()"), tag + 'на грамоте нарисован Кнопик')
        async with pg.expect_download(timeout=8000) as dl: await f.click('#cert-save')
        T.check((await dl.value).suggested_filename == 'gramota-memory.png', tag + 'грамота сохраняется картинкой'); await f.click('#cert-ok')
        await ev("show('album')"); await fit(f, tag + 'альбом — '); await shot(pg, f'kid-album-{w}'); T.check(await f.locator('.slotg.have').count() >= 3, tag + 'наклейки в альбоме')
        # взрослым: замок, трудные шаги, возраст, имя
        await ev("show('home')"); T.check('Айжан <b>' in await f.inner_text('#s-home .bubble'), tag + 'имя показано как текст'); await f.click('#btn-parents'); await fit(f, tag + 'замок — '); q = [int(x) for x in (await f.inner_text('#gate-q')).replace('Сколько будет ', '').rstrip('?').split(' × ')]; await f.locator('#gate-a button', has_text=str(q[0] * q[1] + 10)).first.click(); T.check(await ev("page === 'home'"), tag + 'неверный ответ не пускает')
        await f.click('#btn-parents'); q = [int(x) for x in (await f.inner_text('#gate-q')).replace('Сколько будет ', '').rstrip('?').split(' × ')]; await f.click(f'#gate-a [data-v="{q[0] * q[1]}"]'); T.check(await ev("page === 'parents'"), tag + 'верный ответ пускает'); await fit(f, tag + 'взрослым — '); await shot(pg, f'kid-parents-{w}')
        T.check(await f.locator('.hard').count() >= 1 and 'Крестики-нолики, шаг 3' in await f.inner_text('.hard >> nth=0'), tag + 'трудный шаг виден'); await f.click('#kid-age [data-v="0"]'); T.check(await ev('S.age === 0 && S.rate === 0'), tag + 'возраст меняет скорость речи'); await f.fill('#kid-name', 'Тимур'); await f.click('#kid-all'); await ev("openCourse(course('chess'))"); T.check(await f.locator('.stepb[disabled]').count() == 0, tag + 'все шаги открыты по желанию')
        # закрыли и открыли снова
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300); f = await T.launch(pg, 'kidschool'); T.check(await f.evaluate("s => __ev(s)", "S.name + Store.stars(COURSES[0], COURSES[0].steps[2])") == 'Тимур2', tag + 'прогресс сохранился')
        # темы и графика
        for art in ('original', 'neon'):
            for t in ('light', 'dark', 'warm', 'neon'):
                await f.evaluate('([a, t]) => { KuTheme.setArt(a); KuTheme.set(t); }', [art, t]); bad = []
                for n, go in (('home', "show('home')"), ('course', "openCourse(COURSES[0])"), ('games', "show('games')"), ('album', "show('album')"), ('parents', "show('parents')"), ('chess', "openStep(course('chess'), 1)"), ('road', "openStep(course('road'), 1)"), ('sud', "openStep(course('sudoku'), 2)")):
                    await f.evaluate('s => { __ev(s); }', go); await pg.wait_for_timeout(120); bad += await f.evaluate(CONTRAST)
                    if w == 390 and n in ('home', 'chess', 'road', 'sud'): await shot(pg, f'kid-look-{art}-{t}-{n}')
                T.check(not bad, f'{tag}{art}, {t}: текст читается', bad[:5])
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_kidages(b):
    """Первый экран с возрастом, своя дорожка у каждой ступени, несколько детей на одном устройстве."""
    T.open_new()
    for label, size in sizes().items():
        w = size[0]; tag = f'Возраст {label}: '; c = await T.context(b, size); pg = await T.home(c); pg.set_default_timeout(9000); await pg.emulate_media(reduced_motion='reduce'); f = await T.launch(pg, 'kidschool'); await pg.locator('#app-splash').wait_for(state='hidden', timeout=20000); ev = lambda s: f.evaluate('s => __ev(s)', s)
        mine = lambda: ev("[...document.querySelectorAll('#s-home section.kind [data-c]')].map(b => b.dataset.c).sort().join()"); want = lambda a: ev(f"COURSES.filter(c => c.ages.includes('{a}')).map(c => c.id).sort().join()")
        T.check(await ev("page === 'age'") and await f.locator('.agec').count() == 4, tag + 'сначала спрашиваем возраст'); await fit(f, tag + 'выбор — '); await shot(pg, f'kid-age-{w}')
        seen = {}
        for a in range(4):
            if a: await f.click('#btn-who'); await fit(f, tag + 'кто занимается — '); await f.click('#kid-new'); T.check(await f.locator('#s-age .agec').count() == 4, tag + 'новому ребёнку тоже нужен возраст')
            await f.fill('#age-name', f'Ребёнок{a}'); await f.click(f'[data-age="{a}"]'); T.check(await ev(f"page === 'home' && S.age === {a} && S.asked"), f'{tag}ступень {a} выбрана'); got = await mine(); seen[a] = got
            T.check(got == await want(a), f'{tag}ступень {a}: свои курсы', got); await fit(f, f'{tag}главная {a} — '); await shot(pg, f'kid-stage{a}-{w}')
            T.check(await ev("document.getElementById('school').dataset.stage") == str(a) and await ev(f"teen() === {'true' if a == 3 else 'false'}"), f'{tag}ступень {a}: свой вид'); k = await ev("(() => { const c = COURSES.find(c => c.ages.includes(S.age)); openCourse(c); return [c.id, document.querySelectorAll('.stepb:not([disabled])').length, Store.track(c).length]; })()")
            T.check(k[1] >= k[2] if a == 3 else k[1] == 1, f'{tag}ступень {a}: ' + ('все шаги открыты' if a == 3 else 'шаги открываются по порядку'), k); await ev("Store.pass(COURSES.find(c => c.ages.includes(S.age)), Store.track(COURSES.find(c => c.ages.includes(S.age)))[0], 3); show('home')")
        T.check(len(set(seen.values())) == 4, tag + 'дорожки у всех разные'); await f.click('#btn-who'); T.check(await f.locator('[data-kid]').count() == 4 and not await f.locator('#kid-new').count(), tag + 'детей не больше четырёх'); await fit(f, tag + 'четверо — '); await shot(pg, f'kid-who-{w}')
        # успехи отдельные; возраст меняется, успехи остаются
        await f.click('[data-kid="1"]'); T.check(await ev("S.name === 'Ребёнок0' && Object.keys(S.st).length === 1"), tag + 'у каждого свои успехи'); n = await ev("JSON.stringify(S.st)"); await ev("S.age = 2; Store.save(); show('home')"); T.check(await ev("JSON.stringify(S.st)") == n and await mine() == seen[2], tag + 'сменили возраст — успехи на месте')
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(300); f = await T.launch(pg, 'kidschool'); T.check(await f.evaluate("s => __ev(s)", "page === 'who' && S.name") == 'Ребёнок0', tag + 'возраст второй раз не спрашиваем, только кто занимается'); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_kidsteps(b):
    """Каждый шаг каждого курса: помещается, а на 390 и 1280 ещё и проходится нажатиями. Курсы идут в четыре окна сразу. Один или несколько курсов: APPS=kidchess,toguz."""
    T.open_new()
    for label, size in sizes().items():
        w = size[0]; full = w in (390, 1280); c = await T.context(b, size); pg = await T.home(c); await pg.evaluate("localStorage.setItem('kidschool_data', '{\"v\":1,\"asked\":true,\"sound\":false,\"voice\":false,\"all\":true}')")
        ids = await pg.evaluate("fetch('apps/kidschool/index.html').then(r => r.text()).then(async h => { const l = [...h.matchAll(/src=\"(js\\/courses[\\w-]*\\.js)/g)].map(m => m[1]), t = (await Promise.all(l.map(f => fetch('apps/kidschool/' + f).then(r => r.text())))).join('\\n;'); return new Function(t + '\\n;return COURSES')().map(c => [c.id, c.steps.length]); })")
        only = [x for x in (os.environ.get('APPS') or '').split(',') if x and x != 'kidschool']; ids = [x for x in ids if not only or x[0] in only]; T.check(bool(ids), f'Шаги {label}: курсы найдены', only); lanes = [[] for _ in range(4)]
        for cid, n in sorted(ids, key=lambda x: -x[1]): min(lanes, key=lambda l: sum(x[1] for x in l)).append((cid, n))

        async def lane(courses):
            if not courses: return
            p = await T.home(c); await p.emulate_media(reduced_motion='reduce'); f = await T.launch(p, 'kidschool'); await p.locator('#app-splash').wait_for(state='hidden', timeout=20000); ev = lambda s: f.evaluate('s => __ev(s)', s); await ev(SOLVERS + '; 1')
            for cid, _ in courses:
                for i, (sid, kind) in enumerate(await ev(f"course('{cid}').steps.map(s => [s.id, s.t])")):
                    name = f'Шаги {label}: {cid}/{sid} — '; await ev(f"S.age = +(course('{cid}').steps[{i}].a || course('{cid}').ages).at(-1); dress(); openStep(course('{cid}'), {i})"); await fit(f, name); await shot(p, f'kid-{cid}-{sid}-{w}')
                    if not full or kind in ('say', 'play'): continue
                    try: ok = await f.evaluate(SOLVE)
                    except Exception as e: ok = False; print(name, str(e)[:300])
                    T.check(ok, name + 'проходится нажатиями без ошибок', await f.inner_text('#st-text')); await fit(f, name + 'решено — ')
            T.check(not p.errs, f'Шаги {label}: {courses[0][0]} и другие — без ошибок', p.errs[:3])
        await asyncio.gather(*[lane(l) for l in lanes]); await c.close()
