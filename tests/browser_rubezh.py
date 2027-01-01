"""«Рубеж» внутри платформы: меню без сети, бой с клавиатуры и пальцами, автонаводка и автострельба, Ctrl, «←» не накрыта, настройки под префиксом игры."""
import os
import __main__ as T

# Враг неподвижно стоит в 8 м, чуть в стороне от перекрестия; n шагов расчёта подряд пальцы экрана не касаются.
# Ответ: на сколько игра сама повернула прицел и сколько шагов нажимала «огонь».
AIM = """async n => { const S = __rubezh, C = S.input, s = S.session, me = s.me(), foe = s.match.actors.find(x => s.match.enemies(me, x)), eye = { x: me.pos.x, y: me.pos.y + 1.6, z: me.pos.z }; let spot = null;
    for (let y = 0; y < 6.28 && !spot; y += 0.1) { const p = { x: me.pos.x - Math.sin(y) * 8, y: me.pos.y, z: me.pos.z - Math.cos(y) * 8 }; if (s.match.world.visible(eye, { ...p, y: p.y + 1.2 })) spot = { y, p }; }
    if (!spot) return 'врага некуда поставить';
    const home = { ...me.pos }, real = s.tick; let ticks = 0, fire = 0, from = 0, seen = 0;
    const sees = () => me.alive && foe.alive && s.match.world.visible(eye, { ...foe.pos, y: foe.pos.y + 1.2 }) && !s.match.smoked(eye, foe.pos);
    const pin = () => { foe.pos = { ...spot.p }; foe.vel = { x: 0, y: 0, z: 0 }; foe.hp = me.hp = 100; foe.protect = me.protect = 1e6; me.pos = { ...home }; me.weapons[me.cur].mag = Math.max(me.weapons[me.cur].mag, 9); };
    return await new Promise(ok => { s.tick = function (c) { if (!me.alive || !foe.alive) return real.call(s, c); ticks++; if (ticks === 10) { C.yaw = from = spot.y + 0.05; C.pitch = -0.04; } if (ticks > 12 && c.buttons & 1) fire++; if (ticks > 10 && sees()) seen++; pin(); const r = real.call(s, c); pin();
        if (ticks === 10 + n) { s.tick = real; ok({ seen: seen / n, moved: +Math.abs(C.yaw - from).toFixed(5), up: +Math.abs(C.pitch + 0.04).toFixed(5), fire, on: [S.settings.aimAssist, S.settings.autoFire] }); } return r; }; }); }"""
STORED = "(JSON.parse(localStorage.getItem('rubezh_settings') || '{}'))"

GUNS = """() => { const out = { bad: [], tri: 0, far: 0, ms: [], kinds: 0, sets: 0 }, seen = new Map(), Q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const finite = g => { const a = g.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; const n = g.attributes.normal?.array || []; for (let i = 0; i < n.length; i++) if (!Number.isFinite(n[i])) return false; return a.length > 0; };
    const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
    // пересекает ли луч вдоль ствола через (x, y) хотя бы один треугольник
    const hit = (meshes, x, y) => meshes.some(m => { const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count; m.updateMatrixWorld(true);
        for (let i = 0; i < n; i += 3) { for (let j = 0; j < 3; j++) Q[j].fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j).applyMatrix4(m.matrixWorld); let s = 0;
            for (let j = 0; j < 3; j++) { const a = Q[j], b = Q[(j + 1) % 3]; s += Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)); } if (Math.abs(s) === 3) return true; } return false; });
    for (const w of WEAPONS) { out.kinds++; for (const att of ['none', ...attachFor(w).filter(a => a !== 'none')]) { const id = w.id + '/' + att, no = (t, v) => out.bad.push([id, t, v]); out.sets++;
        const t0 = performance.now(), g = Guns.gun(w.id, att); out.ms.push(performance.now() - t0); g.group.updateMatrixWorld(true); const ms = []; g.group.traverse(o => o.isMesh && ms.push(o));
        const n = ms.reduce((s, m) => s + tris(m.geometry), 0), far = Guns.gunFar(w.id, att), nf = tris(far.geo); out.tri = Math.max(out.tri, n); out.far = Math.max(out.far, nf);
        if (n > 45000) no('треугольников', n); if (ms.length > 4) no('мешей', ms.length); if (nf > 2500) no('треугольников у дальней', nf);
        if (!ms.every(m => finite(m.geometry)) || !finite(far.geo)) no('не число в модели'); if (![g.sight, ...g.muzzle.toArray()].every(Number.isFinite) || g.muzzle.z >= 0) no('дуло или прицел');
        // у каждого вида и каждого обвеса своя модель, а не запасная
        let h = 0; for (const m of ms) { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 7) h = (h * 31 + Math.round(a[i] * 1e5)) | 0; } h = n + ':' + h; if (seen.has(h)) no('копия', seen.get(h)); seen.set(h, id);
        // линия прицела: на ней мушка или точка, а рядом цель ничем не закрыта; в оптике стекло закрывает центр нарочно
        const solid = ms.filter(m => !m.material.transparent); if (w.cls === 'sniper' || att === 'scope') { if (!hit(solid, 0.0004, g.sight + 0.0003)) no('оптика не на линии'); }
        else if (att === 'reddot') { if (!hit(solid, 0.0002, g.sight + 0.0001)) no('нет точки'); for (const [x, y] of [[0.004, 0.0003], [-0.004, 0.0003], [0.0003, 0.004], [0.0003, -0.004]]) if (hit(solid, x, g.sight + y)) no('точка закрыта', [x, y]); }
        else { if (hit(solid, 0.0002, g.sight + 0.0007)) no('цель закрыта'); if (!hit(solid, 0.0002, g.sight - 0.0015)) no('нет мушки'); }
        // руки и все стадии перезарядки и затвора: ни одного «не числа»
        for (const empty of [false, true]) for (let t = 0; t <= 1; t += 0.05) { Guns.act(g, { reload: t, empty, cycle: -1, kick: 0, held: 1 }); if (![...g.L.p.toArray(), ...g.R.p.toArray(), ...g.L.q.toArray(), ...g.R.q.toArray(), ...g.mag.position.toArray(), ...g.bolt.position.toArray()].every(Number.isFinite)) { no('перезарядка', t); break; } }
        for (let t = 0; t <= 1; t += 0.1) { Guns.act(g, { reload: -1, empty: false, cycle: t, kick: 1 - t, held: 0 }); if (![...g.L.p.toArray(), ...g.R.p.toArray(), ...g.bolt.position.toArray()].every(Number.isFinite)) { no('затвор', t); break; } } g.dispose(); } }
    out.ms.sort((a, b) => a - b); out.mid = +out.ms[out.ms.length >> 1].toFixed(1); out.max = +out.ms.at(-1).toFixed(1); delete out.ms; return out; }"""


async def helpers(pg, f, tag):
    """Автонаводка и автострельба: выключаются пальцем на паузе посреди боя, действуют сразу, друг от друга не зависят."""
    # остаются игрок и один неподвижный враг: чужая пуля или дым не должны решать исход проверки
    await f.evaluate("""() => { __rubezh.startLocal({ map: 'quarter', mode: 'tdm', difficulty: 0, bots: 3 }); const m = __rubezh.session.match, me = __rubezh.session.me(), foe = m.actors.find(x => m.enemies(me, x));
        for (const a of [...m.actors]) if (a !== me && a !== foe) m.removeActor(a.id); foe.bot = null; }""")
    r = await f.evaluate(AIM, 60); T.check(r['seen'] == 1 and r['moved'] > 0.01 and not r['fire'], tag + 'автонаводка включена — прицел доводится, сам не стреляет', r)

    async def flip(*ids):
        await f.evaluate('kuBack()')
        for i in ids:
            box = await f.evaluate("i => { const r = document.getElementById(i).closest('label').getBoundingClientRect(); return [r.top, r.bottom, innerHeight, r.height] }", i)
            T.check(box[0] >= 0 and box[1] <= box[2] and box[3] >= 44, tag + f'переключатель {i} виден на паузе без прокрутки', box)
            await f.tap(f'label[for={i}]')
        if os.environ.get('SHOTS'): await pg.wait_for_timeout(300); await pg.screenshot(path=os.environ['SHOTS'] + f"/rubezh-{pg.viewport_size['width']}-pause.png")
        await f.evaluate("document.getElementById('btn-resume').click()")
    await flip('aimAssist')
    r = await f.evaluate(AIM, 90); T.check(r['seen'] == 1 and r['moved'] == 0 and r['up'] == 0 and not r['fire'], tag + 'автонаводка выключена — прицел стоит рядом с врагом', r)
    T.check(await f.evaluate(STORED + '.aimAssist') is False, tag + 'выключение сохранено')
    await flip('autoFire')
    r = await f.evaluate(AIM, 90); T.check(r['seen'] == 1 and r['moved'] == 0 and r['up'] == 0 and r['fire'] > 5, tag + 'автострельба работает без автонаводки', r)
    await flip('aimAssist', 'autoFire')
    r = await f.evaluate(AIM, 60); T.check(r['seen'] == 1 and r['moved'] > 0.01 and not r['fire'], tag + 'автонаводка без автострельбы', r)
    await flip('aimAssist')
    # закрыли игру и открыли снова: выбор на месте, в настройках переключатели первые
    await pg.evaluate('closeApp()'); await pg.wait_for_function("!document.querySelector('#app-iframe').src"); f = await T.launch(pg, 'rubezh'); await f.wait_for_function('!!window.__rubezh', timeout=30000); await pg.locator('#app-splash').wait_for(state='hidden', timeout=30000)
    T.check(await f.evaluate('[__rubezh.settings.aimAssist, __rubezh.settings.autoFire]') == [False, False], tag + 'после нового запуска обе помощи выключены')
    await f.tap('#btn-settings'); b = await f.evaluate("[...document.querySelectorAll('.switch')].map(e => e.getBoundingClientRect()).map(r => [r.top, r.bottom, innerHeight])")
    T.check(len(b) == 2 and all(t >= 0 and low <= h for t, low, h in b) and not await f.locator('.switch input:checked').count(), tag + 'переключатели — первые в «Настройках», видны без прокрутки', b)
    if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f"/rubezh-{pg.viewport_size['width']}-settings.png")
    return f


async def ctrl(pg, f, tag):
    """Ctrl: старая привязка переведена, команды браузера в бою отменяются, закрытие переспрашивает, во весь экран Ctrl снова приседает."""
    T.check(await f.evaluate(f'[__rubezh.settings.keys.crouch, {STORED}.keys.crouch, {STORED}.ctrlMoved]') == ['KeyC', 'KeyC', True], tag + 'сохранённый Ctrl переведён на C')
    press = """list => list.filter(([code, mod]) => { const e = new KeyboardEvent('keydown', { code, [mod]: true, cancelable: true, bubbles: true }); window.dispatchEvent(e); window.dispatchEvent(new KeyboardEvent('keyup', { code })); return !e.defaultPrevented }).map(x => x[0])"""
    combos = [[c, 'ctrlKey'] for c in ('KeyS', 'KeyD', 'KeyR', 'KeyF', 'KeyP', 'KeyH', 'Digit1', 'Minus')] + [['KeyS', 'metaKey'], ['ArrowLeft', 'altKey'], ['KeyD', 'altKey']]
    T.check(len(await f.evaluate(press, combos)) == len(combos), tag + 'в меню сочетания браузера не тронуты')
    await f.evaluate("__rubezh.startLocal({ map: 'quarter', mode: 'tdm', difficulty: 0, bots: 3 })"); await f.wait_for_function('__rubezh.session.me()?.alive && __rubezh.session.me().onGround')
    left = await f.evaluate(press, combos); T.check(not left, tag + 'в бою Ctrl+S, Ctrl+D, Ctrl+R, Alt+← отменяются', left)
    zoom = await f.evaluate("(() => { const e = new WheelEvent('wheel', { ctrlKey: true, cancelable: true, bubbles: true }); window.dispatchEvent(e); return e.defaultPrevented })()"); T.check(zoom, tag + 'Ctrl + колёсико не меняет масштаб')
    stance = '__rubezh.session.me().stance'
    await pg.keyboard.down('Control'); await pg.wait_for_timeout(500)
    T.check(await f.evaluate(f'[{stance}, __rubezh.state]') == ['stand', 'play'] and 'Присесть — C' in await f.inner_text('#hud'), tag + 'Ctrl: бой идёт, подсказана клавиша C'); await pg.keyboard.up('Control')
    await pg.keyboard.down('KeyC'); await f.wait_for_function(stance + " === 'crouch'", timeout=8000); await pg.keyboard.up('KeyC'); T.check(True, tag + 'C — присесть')
    await pg.keyboard.press('KeyC', delay=300); await f.wait_for_function(stance + " === 'stand'", timeout=8000)               # присесть и встать — одна клавиша
    leave = "(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return [e.defaultPrevented, __rubezh.state] })()"
    T.check(await f.evaluate(leave) == [True, 'pause'], tag + 'закрытие вкладки в бою: браузер переспросит, бой на паузе')
    # во весь экран Ctrl снова приседает
    await f.click('#btn-full'); await pg.wait_for_function('!!document.fullscreenElement'); await f.wait_for_function("document.getElementById('btn-full')?.textContent === 'Выйти из полного экрана'")
    await f.click('#btn-resume'); await pg.keyboard.down('Control'); await f.wait_for_function(stance + " === 'crouch'", timeout=8000); await pg.keyboard.up('Control'); T.check(True, tag + 'во весь экран Ctrl — присесть')
    await f.evaluate('kuBack()'); await f.click('#btn-full'); await pg.wait_for_function('!document.fullscreenElement'); await f.wait_for_function("document.getElementById('btn-full')?.textContent === 'Во весь экран'"); T.check(True, tag + 'выход из полного экрана')
    await f.click('#btn-controls'); T.check(not await f.locator('.keys small').count(), tag + 'по умолчанию предупреждений о клавишах нет')
    await f.click('[data-bind=crouch]'); await pg.keyboard.press('Control'); T.check('закроет вкладку' in await f.inner_text('[data-bind=crouch]'), tag + 'сам назначил Ctrl — рядом предупреждение')
    if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + '/rubezh-1280-controls.png')
    await f.click('#btn-back'); await f.click('#btn-quit'); T.check((await f.evaluate(leave))[0] is False, tag + 'в меню закрытие не переспрашивает')
    await pg.evaluate('closeApp()'); await pg.wait_for_function("!document.querySelector('#app-iframe').src"); f = await T.launch(pg, 'rubezh'); await f.wait_for_function('!!window.__rubezh', timeout=30000); await pg.locator('#app-splash').wait_for(state='hidden', timeout=30000)
    T.check(await f.evaluate('__rubezh.settings.keys.crouch') == 'ControlLeft', tag + 'свой выбор Ctrl второй раз не меняется')
    return f


async def combat(f, tag):
    """Повтор убийства, витрина оружия, освещённость оружия во втором бою подряд, прицел по нажатию."""
    await f.evaluate("__rubezh.settings.quality = 'low'")
    bad = []
    for n in range(2):                                            # белое оружие появлялось со второго боя
        await f.evaluate("m => __rubezh.startLocal({ map: m, mode: 'tdm', difficulty: 1, bots: 9 })", ['quarter', 'base'][n]); await f.wait_for_function('__rubezh.session.match.time > 0.5 && __rubezh.session.me().alive', timeout=30000)
        v = await f.evaluate('(R => [R.here, R.sunHere, R.viewSun.intensity, R.viewHemi.intensity, R.viewScene.environmentIntensity])(__rubezh.renderer)')
        if not all(isinstance(x, (int, float)) and 0 <= x < 12 for x in v): bad.append(v)
    T.check(not bad, tag + 'второй бой подряд: свет на оружии на месте, оно не белеет', bad)
    await f.evaluate('__rubezh.session.me().protect = 1e6'); await f.wait_for_function('__rubezh.session.match.time > 3.5', timeout=40000)
    die = """() => { const s = __rubezh.session, m = s.match, me = s.me(), foe = m.actors.find(x => x.alive && m.enemies(me, x)); me.protect = 0; me.ads = 0; m.hurt(me, foe, 500, 'orlan', true, foe.pos, true); return [foe.id, foe.name]; }"""
    foe = await f.evaluate(die); await f.wait_for_function('__rubezh.replay.now?.seen > 0.9', timeout=20000)
    text = await f.inner_text('.replay'); T.check(foe[1] in text and 'Орлан-338' in text and 'через стену' in text and 'в голову' in text, tag + 'повтор: чьими глазами и чем убит', text)
    cam = await f.evaluate("(() => { const s = __rubezh.replay.state(), C = __rubezh.renderer.camera.position; return [s.me.id, Math.hypot(C.x - s.me.pos.x, C.z - s.me.pos.z), document.querySelector('.ammo').checkVisibility({ visibilityProperty: true })] })()")
    T.check(cam[0] == foe[0] and cam[1] < 1.5 and not cam[2], tag + 'камера — у того, кто убил, свои показатели спрятаны', cam)
    await f.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))"); T.check(await f.evaluate('!__rubezh.replay.now') and not await f.locator('.replay').is_visible(), tag + 'пробел пропускает повтор')
    await f.wait_for_function('__rubezh.session.me().alive', timeout=20000); T.check(True, tag + 'возрождение после повтора')
    await f.evaluate('__rubezh.settings.killcam = false'); await f.evaluate(die); await f.wait_for_function('!__rubezh.session.me().alive', timeout=8000); T.check(await f.evaluate('!__rubezh.replay.now'), tag + 'повтор можно выключить'); await f.evaluate('__rubezh.settings.killcam = true')
    await f.wait_for_function('__rubezh.session.me().alive', timeout=20000); await f.evaluate('__rubezh.input.setAds(true)'); await f.wait_for_function('__rubezh.session.me().ads > 0.95', timeout=8000); await f.evaluate('__rubezh.input.setAds(false)'); await f.wait_for_function('__rubezh.session.me().ads < 0.05', timeout=8000); T.check(True, tag + 'прицел держится до второго нажатия')
    # витрина: у каждого оружия своя картинка, крупная модель нарисована и не одноцветна
    await f.evaluate('kuBack()'); await f.click('#btn-loadout'); pics = []
    for slot in ('primary', 'secondary'):
        await f.click(f'.tabs [data-val={slot}]'); await f.wait_for_function("[...document.querySelectorAll('.racks .gun-photo')].every(e => e.src)", timeout=40000); pics += await f.evaluate("[...document.querySelectorAll('.racks .gun-photo')].map(e => e.src)")
    T.check(len(pics) == 20 and len(set(pics)) == 20 and min(map(len, pics)) > 2000, tag + 'на полках 20 разных картинок', [len(pics), len(set(pics)), min(map(len, pics))])
    await f.click('.tabs [data-val=primary]'); await f.click('.racks [data-val=orlan]'); await f.wait_for_function("document.querySelector('#gun-view').dataset.shown === 'orlannone'", timeout=15000)
    seen = await f.evaluate("(() => { const c = document.querySelector('#gun-view'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 404) s.add(d[i] >> 3 | (d[i + 1] >> 3) << 5); return s.size; })()"); T.check(seen > 12, tag + 'крупная модель видна', seen)
    T.check(await f.evaluate('__rubezh.settings.loadout.primary') == 'orlan', tag + 'выбор записан'); await f.evaluate("document.getElementById('btn-back').click()")
    await f.evaluate("document.getElementById('btn-quit').click()")


async def soldiers(f, tag):
    """Бойцы: все варианты собираются и укладываются в пределы, ни одно положение не даёт «не чисел», голова там, где её считает расчёт попаданий, повтор с прыжком времени не ломает."""
    r = await f.evaluate("""() => { __rubezh.settings.quality = 'low'; __rubezh.startLocal({ map: 'quarter', mode: 'tdm', difficulty: 0, bots: 1 }); const R = __rubezh.renderer, real = R.render; R.render = () => {};
        const out = { near: 0, far: 0, kinds: 0, bad: [], head: [], slip: 0, low: 9, calls: 0 }, V = new THREE.Vector3(), W = new THREE.Vector3();
        for (let t = 0; t < 2; t++) for (let k = 0; k < Models.KINDS; k++) { const s = Models.soldier(t, k), n = (m) => m.geometry.index.count / 3; out.kinds++; out.near = Math.max(out.near, n(s.skin)); out.far = Math.max(out.far, n(s.far)); s.dispose(); }
        const base = { name: 'x', team: 1, alive: true, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0.7, pitch: 0.1, height: 1.8, lean: 0, ads: 0, onGround: true, sprinting: false, health: 100, reloading: 0, cooking: -1, melee: 0, cur: 0 };
        const poses = { стоит: {}, бежит: { vel: { x: 3, y: 0, z: -3 } }, рывок: { vel: { x: -4.5, y: 0, z: -5.3 }, sprinting: true }, боком: { vel: { x: 3, y: 0, z: 3 }, ads: 1 }, пятится: { vel: { x: 2, y: 0, z: 2.5 } }, присед: { height: 1.25 }, лёжа: { height: 0.6 }, прыжок: { onGround: false, vel: { x: 1, y: 3, z: 0 } }, наклон: { lean: 1 }, вверх: { pitch: 1.5, ads: 1 }, вниз: { pitch: -1.5 }, перезарядка: { reloading: 1 }, граната: { cooking: 1 }, нож: { melee: 0.3 }, ранен: { health: 20 } };
        const sane = (s, n) => { s.root.updateMatrixWorld(true); for (const b of [...s.bones, s.gun]) if (!b.matrixWorld.elements.every(Number.isFinite)) { out.bad.push(n); break; } }, ids = WEAPONS.map((w) => w.id), names = Object.keys(poses);
        const run = (A, n, each) => { for (let i = 0; i < n; i++) { for (const a of A) if (a.alive) { a.pos.x += a.vel.x / 60; a.pos.z += a.vel.z / 60; } R.time += 1 / 60; R.camera.position.set(A[0].pos.x, 1.6, A[0].pos.z + 5); R.updateSoldiers({ me: null, actors: A, myTeam: 0, teamMode: true }, 1 / 60, 1); if (each) each(i); } };
        const A = names.map((n, i) => ({ ...base, pos: { x: 0, y: 0, z: 0 }, ...poses[n], id: 1000 + i, weapons: [{ id: ids[i % ids.length], att: 'none', mag: 1 }] }));
        run(A, 60); names.forEach((n, i) => { const a = A[i], s = R.soldiers.get(a.id), k = a.height / 1.8; sane(s, n); V.set(0, 0.145, 0).applyMatrix4(s.bones[3].matrixWorld).sub(a.pos); const x = V.x * Math.cos(a.yaw) - V.z * Math.sin(a.yaw), z = V.x * Math.sin(a.yaw) + V.z * Math.cos(a.yaw); if (Math.abs(x) > 0.13 || Math.abs(z) > 0.14 || V.y < 1.5 * k || V.y > 1.8 * k) out.head.push([n, x, V.y / k, z].map((q) => (q.toFixed ? +q.toFixed(3) : q))); });
        for (const id of ids) { const a = A[0]; a.weapons = [{ id, att: 'suppressor', mag: 1 }]; run(A, 1); sane(R.soldiers.get(a.id), id); }      // каждое оружие в руках
        // стопа на земле стоит: носок не едет, пока боец бежит
        const a = A[1], s = R.soldiers.get(a.id), was = [null, null]; let sum = 0, n = 0; run([a], 120, (i) => { s.root.updateMatrixWorld(true); [6, 9].forEach((b, k) => { W.set(0, -0.09, -0.12).applyMatrix4(s.bones[b].matrixWorld); if (W.y < 0.006 && i > 30) { if (was[k]) { sum += Math.hypot(W.x - was[k][0], W.z - was[k][1]); n++; } was[k] = [W.x, W.z]; } else was[k] = null; }); }); out.slip = +((sum / n) * 1000).toFixed(1);
        // падение, затем время прыгает назад: снимок без части полей, мёртвый снова жив и стоит в другом месте
        for (let i = 0; i < 7; i++) { a.alive = false; run([a], 70, () => { sane(s, 'падение'); for (const b of s.bones) out.low = Math.min(out.low, b.matrixWorld.elements[13]); }); const q = { id: a.id, name: 'x', team: 1, alive: true, pos: { x: 9, y: 0, z: i }, yaw: 1, pitch: 0, height: 1.8, weapons: a.weapons, cur: 0 }; R.time -= 5; R.updateSoldiers({ me: null, actors: [q], myTeam: 0, teamMode: true }, 1 / 60, 1); sane(s, 'повтор'); if (s.dead || !s.root.visible || R.soldiers.get(a.id) !== s) out.bad.push('не ожил'); V.setFromMatrixPosition(s.bones[3].matrixWorld); if (V.y < 1.3) out.bad.push('ожил лёжа'); a.alive = true; run([a], 20); }
        const draw = (actors) => { for (let i = 0; i < 2; i++) real.call(R, { me: null, actors, bullets: [], grenades: [], points: [], sites: [], bomb: null, myTeam: 0, teamMode: true, eye: { from: { x: 0, y: 1.6, z: 6 }, to: { x: 0, y: 1, z: 0 } } }, 0.016, 1); return R.three.info.render.calls; }, none = draw([]); out.calls = draw([A[0]]) - none;
        R.render = real; return out }""")
    T.check(r['kinds'] == 8 and 9000 < r['near'] <= 17000 and 1500 < r['far'] <= 3500, tag + 'бойцы: 4 варианта на команду, подробная и дальняя сетки в пределах', r)
    T.check(not r['bad'] and r['low'] > 0, tag + 'бойцы: все положения, оружие, падение и повтор — без сбоев и не сквозь пол', r)
    T.check(not r['head'], tag + 'бойцы: голова там, где её ждёт расчёт попаданий', r['head'])
    T.check(r['slip'] < 4 and r['calls'] <= 4, tag + 'бойцы: стопы не скользят, вызовов отрисовки мало', r)


async def guns(f, tag):
    """Оружие: все виды со всеми обвесами собираются, у каждого своя модель, пределы треугольников, линия прицела свободна, в движениях рук нет «не чисел»."""
    r = await f.evaluate(GUNS)
    T.check(r['kinds'] >= 20 and not r['bad'], tag + f"модели оружия: {r['kinds']} видов, {r['sets']} сборок", r)


async def world(f, tag):
    """Карты и эффекты: шесть карт на двух качествах в пределах вызовов и треугольников, пробитие и взрывы без ошибок, в тёмной половине кадра видны детали."""
    for q, top in (('low', 250000), ('high', 420000)):
        for m in ('quarter', 'port', 'base', 'city', 'terminal', 'village'):
            r = await f.evaluate('''async ([q, m]) => { __rubezh.settings.quality = q; __rubezh.startLocal({ map: m, mode: 'tdm', difficulty: 1, bots: 7 });
                const R = __rubezh.renderer, F = R.effects, M = __rubezh.session.match, me = __rubezh.session.me(), k = M.map.half, real = R.render; R.autoScale = false; R.render = () => {};
                const v = { me, actors: M.actors, bullets: [], grenades: [], points: [], sites: [], bomb: null, myTeam: 0, teamMode: true }, at = { x: me.pos.x + 1, y: 1, z: me.pos.z }, before = F.list.length;
                for (const s of ['brick', 'concrete', 'planks', 'metal', 'sandbag', 'sand', 'glass', 'flesh']) { F.impact(at, { x: 1, y: 0, z: 0 }, s); F.pierce(at, { x: -1, y: 0, z: 0 }, s); }
                const born = F.list.length - before; F.explosion(at, 'frag'); F.casing(at, { x: 1, y: 0, z: 0 }); for (let i = 0; i < 40; i++) F.update(0.03, [], R.camera, 1);
                real.call(R, v, 0.02, 1); let calls = 0, tri = 0; const g = R.three.getContext(), px = new Uint8Array(4), dots = [];
                for (const [x, z] of [[0, -0.85], [-0.6, 0], [0.7, 0.5]]) { v.eye = { from: { x: x * k.x, y: 1.9, z: z * k.z }, to: { x: 0, y: 1.5, z: 0 }, fov: 70 }; real.call(R, v, 0.02, 1); calls = Math.max(calls, R.three.info.render.calls); tri = Math.max(tri, R.three.info.render.triangles);
                    for (let i = 1; i < 24; i++) for (let j = 1; j < 16; j++) { g.readPixels(g.drawingBufferWidth * i / 24 | 0, g.drawingBufferHeight * j / 16 | 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); dots.push([px[0], px[1], px[2]]); } }
                const sum = c => c[0] + c[1] + c[2], dark = dots.sort((a, b) => sum(a) - sum(b)).slice(0, dots.length >> 1);
                const out = { calls, tri, born, colors: new Set(dark.map(c => c.map(x => x >> 3).join())).size, light: Math.round(dark.reduce((s, c) => s + sum(c) / 3, 0) / dark.length), err: g.getError(), bad: R.three.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable).length }; R.render = real; return out }''', [q, m])
            T.check(r['calls'] < 130 and r['tri'] < top and not r['err'] and not r['bad'] and r['born'] > 30 and r['colors'] > 60 and r['light'] > 24, tag + f'мир {m}, качество {q}: в пределах, тени с деталями', r)
            if os.environ.get('SHOTS'): print('   ', q, m, r)


async def t_rubezh(b):
    T.open_new()
    for size in T.SIZES4:
        c = await T.context(b, size); pg = await T.home(c); tag = f'Рубеж {size[0]}×{size[1]}: '
        if size == (1280, 800): await pg.evaluate("localStorage.setItem('rubezh_settings', JSON.stringify({ name: 'Боец', keys: { crouch: 'ControlLeft' } }))")
        f = await T.launch(pg, 'rubezh'); await pg.locator('#app-splash').wait_for(state='hidden', timeout=30000); await f.wait_for_function('!!window.__rubezh', timeout=30000)
        T.check(await f.locator('#btn-play').is_visible() and not await f.locator('#btn-online').count(), tag + 'меню без игры по сети')
        brand = await f.evaluate("document.querySelector('.brand').getBoundingClientRect().top")
        T.check(brand >= 60, tag + 'название ниже кнопки «←»', brand)
        await f.click('#btn-play'); await f.click('#btn-start'); await f.wait_for_function("__rubezh.state === 'play' && __rubezh.session.me()", timeout=30000)
        await pg.wait_for_timeout(1500)
        over = await f.evaluate("""() => [...document.querySelectorAll('.radar, .tbtn, .tutorial, .vitals, .ammo')].filter(e => e.checkVisibility()).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < 60 && r.top < 60; }).map(e => e.className)""")
        T.check(not over, tag + 'в бою под «←» ничего нет', over)
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/rubezh-{size[0]}-game.png')
        if size == (1280, 800):
            p = lambda: f.evaluate('(() => { const a = __rubezh.session.me(); return [a.pos.x, a.pos.z] })()')
            a = await p(); await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(1200); await pg.keyboard.up('KeyW')
            T.check(await p() != a, tag + 'W — идём')
        if size == (1280, 800):
            # Каждая карта на каждом качестве: собирается, шейдеры без ошибок, картинка не пустая, вызовов отрисовки немного
            for q, maps in (('low', ('port', 'base', 'city')), ('medium', ('terminal',)), ('high', ('village',))):
                for m in maps:
                    r = await f.evaluate('''async ([q, m]) => { __rubezh.settings.quality = q; __rubezh.startLocal({ map: m, mode: m === 'port' ? 'dom' : 'tdm', difficulty: 1, bots: 7 });
                        const R = __rubezh.renderer, M = __rubezh.session.match, me = __rubezh.session.me(), at = { x: me.pos.x + 2, y: 0.1, z: me.pos.z }; R.autoScale = false; const real = R.render; R.render = () => {};
                        R.effects.impact(at, { x: 0, y: 1, z: 0 }, 'metal'); R.effects.explosion(at, 'frag'); R.effects.explosion(at, 'smoke'); R.effects.casing(at, { x: 1, y: 0, z: 0 });
                        const v = { me, actors: M.actors, bullets: [], grenades: [], points: M.points || [], sites: [], bomb: null, myTeam: 0, teamMode: true }; real.call(R, v, 0.02, 1); real.call(R, v, 0.02, 1);
                        const g = R.three.getContext(), px = new Uint8Array(4), seen = new Set(); for (let i = 1; i < 9; i++) for (let j = 1; j < 9; j++) { g.readPixels(g.drawingBufferWidth * i / 9 | 0, g.drawingBufferHeight * j / 9 | 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); seen.add([px[0] >> 3, px[1] >> 3, px[2] >> 3].join()); }
                        const out = { q: R.quality, calls: R.three.info.render.calls, tri: R.three.info.render.triangles, colors: seen.size, lost: g.isContextLost(), err: g.getError(), bad: R.three.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable).length }; R.render = real; return out }''', [q, m])
                    T.check(r['q'] == q and not r['lost'] and not r['err'] and not r['bad'] and r['colors'] > 12 and r['calls'] < 130 and r['tri'] < 420000, tag + f'карта {m}, качество {q}: рисуется', r)
            await soldiers(f, tag)
            await world(f, tag)
            # Качество падает, когда кадры долгие, и возвращается, когда запас есть
            r = await f.evaluate('''() => { const R = __rubezh.renderer, a = []; R.autoScale = true; R.scale = 1; R.slow = R.fast = R.seen = R.seenTime = R.lockUp = 0; for (let i = 0; i < 200; i++) R.adapt(40); a.push(R.scale); for (let i = 0; i < 6000; i++) R.adapt(16); a.push(R.scale); return a }''')
            T.check(r[0] < 0.8 and r[1] > r[0], tag + 'чёткость подстраивается под устройство', r)
            await guns(f, tag)
        if size == (1280, 800): await combat(f, tag); await f.evaluate("__rubezh.startLocal({ map: 'quarter', mode: 'tdm', difficulty: 1, bots: 3 })")
        await f.evaluate('kuBack()'); T.check(await f.evaluate('__rubezh.state') == 'pause', tag + '«Назад» — пауза')
        T.check(await f.locator('#pause-tools [data-ku-theme]').is_visible(), tag + 'на паузе есть «Тема»')
        await f.click('#btn-settings'); await f.fill('#name', 'Азамат')
        T.check('Азамат' in (await f.evaluate("localStorage.getItem('rubezh_settings')") or ''), tag + 'настройки сохраняются под префиксом игры')
        await f.evaluate("document.getElementById('btn-back').click(); document.getElementById('btn-quit').click()")
        await (helpers if size[0] < 1000 else ctrl)(pg, f, tag)
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
