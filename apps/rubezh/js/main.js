'use strict';
/* «Рубеж»: запуск, бой, главный цикл. Расчёт — 60 шагов в секунду, картинка — с частотой экрана. */
const byId = (e) => document.getElementById(e);
const canvas = byId('game');
const settings = (function () {
  let e = defaults();
  try {
    let t = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}');
    let s = { ...e, ...t, keys: { ...e.keys, ...t.keys }, loadout: { ...e.loadout, ...t.loadout } };
    dropCtrl(s) && saveSettings(s);
    return s;
  } catch {
    return e;
  }
})();
const sound = new Sound();
const controls = new Controls(canvas, settings);
const hud = new Hud(byId('hud'), settings);
const touchPad = new TouchPad(byId('touch'), controls, settings, () => (hud.scoreboardHeld = !hud.scoreboardHeld));
let view = null;
let session = null;
let tutorial = null;
let state = 'menu';
let demo = false;
let wasAlive = false;
let overFor = 0;
let beepIn = 0;
let ctrlTold = false;
const replay = new Replay();
/* Во весь экран на компьютере. Только в нём браузер (Chrome, Edge, Opera) может отдать игре Ctrl + W, и просить об этом вправе лишь верхнее окно — платформа.
 * Где этого нет (Firefox, Safari), кнопки нет и Ctrl не занят. Esc и Alt + Tab остаются у браузера. */
const Full = {
  root: (() => { try { return window.top.document ? window.top : window; } catch { return window; } })(),
  keys: ['ControlLeft', 'ControlRight', ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c), ...[...'0123456789'].map((c) => 'Digit' + c)],
  locked: false,
  get can() { return !controls.touch && !!this.root.navigator.keyboard?.lock && this.root.document.fullscreenEnabled; },
  get on() { return !!this.root.document.fullscreenElement; },
  async toggle() {
    const d = this.root.document;
    try {
      if (this.on) { this.locked = false; this.root.navigator.keyboard.unlock(); await d.exitFullscreen(); }
      else { await d.documentElement.requestFullscreen({ navigationUI: 'hide' }); await this.root.navigator.keyboard.lock(this.keys); this.locked = true; }
    } catch (e) { console.warn('Полный экран:', e?.message); }
    menu.refresh();
  },
};
function getView() {
  if (view && view.quality === settings.quality) return view;
  if (view) {
    view.destroy();
    let e = canvas.cloneNode();
    view.three.domElement.replaceWith(e);
  }
  view = new View(byId('game'), settings.quality);
  gallery.attach(view);
  return view;
}
function showHud(e) {
  (byId('hud').classList.toggle('hidden', !e), byId('touch').classList.toggle('hidden', !(e && controls.touch)), byId('rotate').classList.toggle('ingame', e));
}
function startDemo() {
  (session?.close(),
    (session = new LocalSession({ map: 'quarter', mode: 'tdm', difficulty: 1, botCount: 8, seed: 3 }, 'Зритель', settings.loadout)).match.removeActor(session.myId),
    (demo = true));
  try {
    getView().load(session.match.map, 'tdm');
  } catch (e) {
    (console.error(e), menu.fail('Не удалось запустить 3D-графику: нужен браузер с WebGL2 и аппаратным ускорением.'));
  }
}
function toMenu(e = '') {
  ((state = 'menu'), (tutorial = null), controls.unlock(), touchPad.reset(), sound.stopAmbient(), showHud(false), startDemo(), e ? menu.fail(e) : menu.show('main'));
}
function enterBattle() {
  let e = session;
  ((demo = false),
    (state = 'play'),
    (overFor = 0),
    (wasAlive = false),
    (ctrlTold = false),
    (hud.compassWidth = 0),
    (hud.scoreboardHeld = false),
    getView().load(e.match.map, e.match.cfg.mode),
    (view.fov = settings.fov),
    hud.setReplay(null),
    hud.tutorial.classList.add('hidden'),
    menu.hide(),
    showHud(true),
    touchPad.build(),
    byId('touch').classList.toggle('bomb', e.match.cfg.mode === 'bomb'),
    document.body.classList.toggle('touch', controls.touch),
    sound.startAmbient(e.match.map.theme.weather),
    (controls.enabled = true),
    controls.lock(),
    hud.message(`${MODES[e.match.cfg.mode].name} · ${e.match.map.name}`, 3.5));
}
function startLocal(e, t = false) {
  (sound.unlock(),
    session?.close(),
    replay.reset(),
    (session = new LocalSession({ map: e.map, mode: e.mode, difficulty: e.difficulty, botCount: e.bots, seed: (Math.random() * 1e9) | 0 }, settings.name, settings.loadout)),
    (tutorial = null),
    enterBattle(),
    t && ((tutorial = new Tutorial(hud.tutorial, settings, controls.touch)), (session.match.timeLeft = 3600)));
}
const menu = new Menu(byId('menu'), settings, {
  play: (e) => startLocal(e),
  tutorial: () => startLocal({ map: 'quarter', mode: 'tdm', difficulty: 0, bots: 5 }, true),
  resume: () => {
    ((state = 'play'), menu.hide(), showHud(true), (controls.enabled = true), controls.lock());
  },
  quit: () => toMenu(),
  full: (go) => (!Full.can ? null : go ? void Full.toggle() : Full.on),      // null — здесь недоступно, иначе — включён ли
  apply: () => {
    (sound.setVolume(settings.volume), (touchPad.settingsSens = settings.sensitivity), touchPad.build(), view && (view.fov = settings.fov));
    let e = session?.me();
    e && !demo && (e.loadout = { ...settings.loadout });
  },
});
((controls.onPause = () => {
  state === 'play' && ((state = 'pause'), controls.unlock(), touchPad.reset(), showHud(false), menu.show('pause'));
}),
  (controls.onScoreboard = (e) => (hud.scoreboardHeld = e)),
  (controls.ctrlSafe = () => Full.locked && Full.on),
  (controls.onCtrl = (code) => {
    if (ctrlTold || controls.ctrlSafe() || Object.values(settings.keys).includes(code)) return;
    ctrlTold = true;
    hud.message(`Присесть — ${keyLabel(settings.keys.crouch)}. Ctrl не занят: Ctrl + W закрывает вкладку`, 4);
  }));
/* Враг рядом с перекрестием: видимый, не дальше 60 м. Сама прицел не трогает. */
function nearFoe(e) {
  let t = session,
    n = eyeOf(e),
    r = dirOf(controls.yaw, controls.pitch),
    a = null;
  for (let s of t.match.actors) {
    if (!s.alive || !t.match.enemies(e, s)) continue;
    let l = vec(s.pos.x, s.pos.y + s.height * 0.68, s.pos.z),
      f = dist(n, l);
    if (f > 60) continue;
    let p = norm(sub(l, n)),
      m = Math.acos(clamp(dot(p, r), -1, 1));
    m < 0.1 && (!a || m < a.ang) && t.match.world.visible(n, l) && !t.match.smoked(n, l) && (a = { ...anglesOf(p), ang: m, d: f });
  }
  return a && { ...a, hit: a.ang < 0.012 + 0.45 / a.d };
}
/* Автонаводка: единственное место, где прицел двигает не игрок */
function pullAim(e, a) {
  const s = touchPad.firing || e.ads > 0.5 ? 0.09 : 0.025;
  controls.yaw += wrapAngle(a.yaw - controls.yaw) * s;
  controls.pitch += (a.pitch - controls.pitch) * s;
}
function aimedAtFoe(e) {
  let t = session,
    n = eyeOf(e),
    r = dirOf(e.yaw + e.recoilYaw, e.pitch + e.recoilPitch),
    i = t.match.world.raycast(n, r, 80),
    a = i ? i.t : 80;
  return t.match.actors.some((i) => i.alive && t.match.enemies(e, i) && hitActor(n, r, i.pos, i.yaw, i.height, a) && !t.match.smoked(n, i.pos));
}
const heard = new Map();
function playEvents(e, t) {
  let n = session,
    r = (e) => !!t && e === t.id,
    i = (e) => (r(e) ? void 0 : n.match.actor(e)?.pos);
  for (let t of e)
    switch (t.e) {
      case 'shot':
        sound.shot(t.w, t.att === 'suppressor', r(t.a) ? void 0 : t.o);
        break;
      case 'impact':
        Math.random() < 0.7 && sound.impact(t.p, t.m);
        break;
      case 'ricochet':
        sound.ricochet(t.p);
        break;
      case 'step':
        sound.step(t.m, t.loud, i(t.a));
        break;
      case 'reload': {
        let e = n.match.actor(t.a);
        e && sound.reload(i(t.a), e.reloading || weaponStats(e.weapons[e.cur].id, e.weapons[e.cur].att).reload);
        break;
      }
      case 'dry':
        r(t.a) && sound.ui('dry');
        break;
      case 'melee':
      case 'throw':
        sound.ui('knife', i(t.a));
        break;
      case 'bounce':
        sound.ui('bounce', t.p);
        break;
      case 'explode':
        sound.explosion(t.p, t.type);
        break;
      case 'hit':
        r(t.a) && !r(t.v) && sound.ui(t.head ? 'head' : 'hit');
        break;
      case 'kill':
        r(t.a) && !r(t.v) && sound.ui('kill');
        break;
      case 'msg':
        sound.ui('capture');
    }
}
function hearBullets(e) {
  let t = eyeOf(e);
  for (let n of session.match.bullets) {
    if (n.owner === e.id || heard.has(n.id)) continue;
    let r = sub(n.pos, n.prev),
      s = dot(r, r) || 1,
      l = dot(sub(t, n.prev), r) / s;
    l > 0 && l < 1 && dist(add(n.prev, mul(r, l)), t) < 2.2 && (sound.whiz(add(n.prev, mul(r, l))), heard.set(n.id, 1));
  }
  heard.size > 500 && heard.clear();
}
function finishBattle() {
  let e = session,
    t = e.match,
    n = e.me();
  ((state = 'result'), controls.unlock(), showHud(false));
  let r = n && (t.cfg.mode === 'ffa' ? t.winner === n.id : t.winner === n.team),
    i = t.winner < 0 ? 'Ничья' : r ? 'Победа' : 'Поражение';
  if (n && !tutorial) {
    let e = t.winner < 0 ? 'draw' : r ? 'win' : 'loss';
    arcade()?.finish(e, { score: n.kills, mode: `${MODES[t.cfg.mode].name} · ${t.map.name}`.slice(0, 40) });
  }
  menu.result(
    `<h2>${i}</h2><p class="note">${esc(MODES[t.cfg.mode].name)} · ${esc(t.map.name)}</p>${n ? `<div class="board" style="position:static;transform:none;margin-top:14px">${boardHtml(t, n)}</div>` : ''}`,
  );
}
/* Идёт повтор — картинка и звук берутся из записи, а не из боя. Дым, пущенный в это время, в бою настоящий: его показываем сразу. */
function showReplay(m, me, events) {
  if (!replay.now) return false;
  const past = replay.step(STEP);
  if (!replay.now || me.alive || m.over) { endReplay(); return false; }
  const s = replay.state();
  if (!s) { endReplay(); return false; }
  view.onEvents(events.filter((x) => x.e === 'explode' && x.type === 'smoke'), null, m.actors);
  const seen = past.filter((x) => !(x.e === 'explode' && x.type === 'smoke'));
  playEvents(seen, s.me);
  view.onEvents(seen, s.me, s.actors);
  return true;
}
function endReplay() {
  replay.stop();
  hud.setReplay(null);
}
/* Пропуск — осознанный: в первые 0,8 с не считается, потому что погибший ещё стреляет */
const skipReplay = () => { if (state === 'play' && replay.now && replay.now.seen > 0.8) endReplay(); };
window.addEventListener('keydown', (e) => { if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) skipReplay(); });
window.addEventListener('pointerdown', skipReplay);
function tick() {
  let e = session;
  if (!e?.match) return;
  if (demo) {
    (e.match.step(new Map()), view?.onEvents(e.match.drain(), null, e.match.actors), e.match.over && startDemo());
    return;
  }
  if (state === 'result' || state === 'pause') return;
  let t = e.me(),
    n = state === 'play' ? controls.command() : { seq: 0, mx: 0, mz: 0, yaw: controls.yaw, pitch: controls.pitch, buttons: 0 };
  const pull = settings.aimAssist && (controls.touch || !!navigator.getGamepads?.()[0]), auto = settings.autoFire && controls.touch;      // автонаводка и автострельба друг от друга не зависят
  if (state === 'play' && t?.alive && (pull || auto)) {
    const a = nearFoe(t);
    if (a && pull) { pullAim(t, a); n = { ...n, yaw: controls.yaw, pitch: controls.pitch }; }
    if (a?.hit && auto && (weaponStats(t.weapons[t.cur].id, t.weapons[t.cur].att).auto || !(t.prevButtons & BTN.fire))) n.buttons |= BTN.fire;
  }
  let r = e.tick(n),
    i = e.me();
  if (!i) return;
  const fell = settings.killcam && !e.match.over && r.find((x) => x.e === 'kill' && x.v === i.id);
  replay.record(e.match, r);
  if (fell && replay.start(e.match, fell, i)) hud.setReplay(replay.now, controls.touch);
  if (wasAlive && !i.alive) controls.setAds(false);
  const cut = showReplay(e.match, i, r);
  if (
    (i.alive && !wasAlive && ((controls.yaw = i.yaw), (controls.pitch = 0)),
    (wasAlive = i.alive),
    cut || (playEvents(r, i), hearBullets(i), view.onEvents(r, i, e.match.actors)),
    hud.onEvents(r, e.match, i),
    tutorial && i.alive)
  ) {
    for (let e of i.weapons) e.reserve = weaponStats(e.id, e.att).reserve;
    ((i.nades.frag = Math.max(i.nades.frag, 1)),
      tutorial.index < Tutorial.count - 1 && (i.protect = 1),
      tutorial.update(i, n, r, 0.016666666666666666) && ((settings.tutorialDone = true), saveSettings(settings)));
  }
  let a = e.match.bomb;
  (a.state === 'planted' && (beepIn -= 0.016666666666666666) <= 0 && ((beepIn = Math.max(0.15, a.timer / 40)), sound.ui('beep', a.pos)),
    e.match.over && (overFor += 0.016666666666666666) > 2.5 && finishBattle());
}
let lastAt = performance.now();
let acc = 0;
let frames = 0;
let still = 0;
const keep = (o) => { const w = (o.was ??= { x: 0, y: 0, z: 0 }), p = o.pos; w.x = p.x; w.y = p.y; w.z = p.z; };
let foe = false;
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - lastAt, dt = Math.min(0.1, ms / 1e3);
  lastAt = now;
  for (acc += dt; acc >= STEP; acc -= STEP) {
    const b = session?.match;
    if (b) { b.actors.forEach(keep); b.grenades.forEach(keep); }      // прежнее место: между шагами расчёта движение показываем плавно
    tick();
  }
  const b = session?.match;
  if (view?.map && !document.hidden && (gallery.work() || menu.showcase(dt))) still = 0;      // холст занимали под картинку оружия: бой рисуем заново
  if (!b || !view || !view.map || (state === 'result' && still > 2) || (state === 'pause' && still > 2) || document.hidden) return;
  still = state === 'pause' || state === 'result' ? still + 1 : 0;                          // на паузе картинка стоит: не греем телефон
  const alpha = state === 'pause' || state === 'result' ? 1 : acc / STEP, a = demo ? null : session.me(), me = a ? { ...a, pos: between(a, alpha), yaw: controls.yaw, pitch: controls.pitch } : null;
  if (me) {
    const w = me.weapons[me.cur];
    controls.zoomFactor = 1 + (weaponStats(w.id, w.att).zoom - 1) * me.ads * 0.8;
    sound.setListener(eyeOf(me), me.yaw, b.world);
  }
  const past = me && replay.now ? replay.state(state === 'play' ? acc : 0) : null;
  if (past) sound.setListener(eyeOf(past.me), past.me.yaw, b.world);
  view.render({ me: past?.me ?? me, actors: past?.actors ?? b.actors, bullets: past?.bullets ?? b.bullets, grenades: b.grenades, points: b.cfg.mode === 'dom' ? b.points : [], sites: b.map.sites, bomb: b.cfg.mode === 'bomb' ? b.bomb : null, myTeam: a?.team ?? 0, teamMode: b.teamMode }, dt, alpha);
  if (state === 'play' || state === 'menu') view.adapt(ms);
  if (me) { if (!(frames & 1)) foe = me.alive && aimedAtFoe(me); hud.update(b, me, dt, view.camera.fov, foe, past?.me); }
  frames++;
}
(window.addEventListener('resize', () => { hud.compassWidth = 0; still = 0; view?.map && view.resize(); menu.refresh(); }),
  /* Бой не теряется от случайного Ctrl + W, Ctrl + R или закрытия окна: браузер переспросит, а бой встанет на паузу */
  window.addEventListener('beforeunload', (e) => {
    if (demo || (state !== 'play' && state !== 'pause')) return;
    controls.onPause();
    e.preventDefault();
    e.returnValue = '';
  }),
  window.addEventListener('pointerdown', () => sound.unlock(), { once: true }),
  document.addEventListener('visibilitychange', () => {
    document.hidden && controls.onPause();
  }),
  (touchPad.settingsSens = settings.sensitivity),
  (controls.onAds = (on) => touchPad.adsBtn?.classList.toggle('on', on)),
  Object.assign(window, {
    __rubezh: {
      get session() {
        return session;
      },
      get state() {
        return state;
      },
      get frames() {
        return frames;
      },
      get renderer() {
        return view;
      },
      input: controls,
      replay,
      gallery,
      menu,
      startLocal: startLocal,
      settings: settings,
    },
  }),
  Object.assign(window, { kuBack: () => (state === 'play' ? (controls.onPause(), true) : menu.stepBack()) }),
  toMenu(),
  requestAnimationFrame(frame));
