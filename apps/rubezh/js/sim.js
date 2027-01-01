'use strict';
/* «Рубеж»: логика боя — математика, оружие, звук, управление, карты, движение, боты, правила. Здесь ничего не рисуется.
 * Код восстановлен из собранной игры: имена верхнего уровня осмысленные, местные переменные остались короткими. */
const vec = (e = 0, t = 0, n = 0) => ({ x: e, y: t, z: n });
const copy = (e) => ({ x: e.x, y: e.y, z: e.z });
const add = (e, t) => vec(e.x + t.x, e.y + t.y, e.z + t.z);
const sub = (e, t) => vec(e.x - t.x, e.y - t.y, e.z - t.z);
const mul = (e, t) => vec(e.x * t, e.y * t, e.z * t);
const dot = (e, t) => e.x * t.x + e.y * t.y + e.z * t.z;
const len = (e) => Math.hypot(e.x, e.y, e.z);
const dist = (e, t) => Math.hypot(e.x - t.x, e.y - t.y, e.z - t.z);
const distFlat = (e, t) => Math.hypot(e.x - t.x, e.z - t.z);
const norm = (e) => {
  let t = len(e) || 1;
  return vec(e.x / t, e.y / t, e.z / t);
};
const clamp = (e, t, n) => (e < t ? t : e > n ? n : e);
const lerp = (e, t, n) => e + (t - e) * n;
const approach = (e, t, n) => (e < t ? Math.min(e + n, t) : Math.max(e - n, t));
const wrapAngle = (e) => Math.atan2(Math.sin(e), Math.cos(e));
const dirOf = (e, t) => {
  let n = Math.cos(t);
  return vec(-Math.sin(e) * n, Math.sin(t), -Math.cos(e) * n);
};
const anglesOf = (e) => ({ yaw: Math.atan2(-e.x, -e.z), pitch: Math.atan2(e.y, Math.hypot(e.x, e.z)) });
const Random = class {
  seed;
  constructor(e = 1) {
    this.seed = e;
  }
  next() {
    let e = (this.seed = (this.seed + 0x6d2b79f5) | 0);
    return ((e = Math.imul(e ^ (e >>> 15), e | 1)), (((e ^= e + Math.imul(e ^ (e >>> 7), e | 61)) ^ (e >>> 14)) >>> 0) / 4294967296);
  }
  range(e, t) {
    return e + (t - e) * this.next();
  }
  int(e) {
    return Math.floor(this.next() * e);
  }
  pick(e) {
    return e[this.int(e.length)];
  }
};
/* Пробитие: сколько силы пуля теряет на сантиметр (resist), но не больше cap — машины, контейнеры и ящики внутри пустые.
 * Стены на картах по 30 см: штукатурку, доски и жесть берут автоматы, кирпич — пулемёты и снайперские, бетон — никто. */
const surf = (e, t, n, cap = 1e9) => ({ surface: e, resist: t, ricochet: n, cap });
const MATERIALS = {
  sand: surf('soil', 4, 0.05),
  dirt: surf('soil', 4, 0.05),
  grass: surf('soil', 4, 0.05),
  snow: surf('soil', 1.5, 0.02),
  asphalt: surf('stone', 7, 0.5),
  concrete: surf('stone', 4, 0.45),
  brick: surf('stone', 1.35, 0.3),
  plaster: surf('stone', 0.55, 0.15),
  sandstone: surf('stone', 1.4, 0.3),
  tile: surf('stone', 1.2, 0.3),
  rock: surf('stone', 9, 0.55),
  wood: surf('wood', 0.5, 0.05, 20),
  planks: surf('wood', 0.4, 0.05, 20),
  bark: surf('wood', 0.6, 0.08),
  metal: surf('metal', 0.55, 0.45, 34),
  rust: surf('metal', 0.5, 0.4, 25),
  tank: surf('metal', 12, 0.65),
  contRed: surf('metal', 0.5, 0.35, 25),
  contBlue: surf('metal', 0.5, 0.35, 25),
  contGreen: surf('metal', 0.5, 0.35, 25),
  sandbag: surf('soft', 6, 0),
  leaves: surf('soft', 0.05, 0),
  fabric: surf('soft', 0.2, 0),
  glass: surf('glass', 0.15, 0.1),
};
const gun = (e) => ({
  slot: 'primary',
  auto: true,
  rpm: 700,
  damage: 33,
  headMul: 1.8,
  limbMul: 0.8,
  velocity: 850,
  drag: 9e-4,
  penetration: 22,
  pellets: 1,
  mag: 30,
  reserve: 150,
  reload: 2.1,
  reloadEmpty: 2.7,
  perShell: false,
  spreadHip: 0.035,
  spreadAds: 0.002,
  recoilUp: 0.011,
  recoilSide: 0.005,
  adsTime: 0.22,
  switchTime: 0.55,
  mobility: 0.95,
  zoom: 1.25,
  desc: '',
  ...e,
});
const WEAPONS = [
  gun({
    id: 'kv74',
    name: 'КВ-74',
    cls: 'rifle',
    rpm: 620,
    damage: 38,
    velocity: 880,
    recoilUp: 0.014,
    recoilSide: 0.007,
    penetration: 28,
    desc: 'Мощный автомат с заметной отдачей',
  }),
  gun({
    id: 'ar15s',
    name: 'Сапсан-5',
    cls: 'rifle',
    rpm: 750,
    damage: 32,
    velocity: 930,
    recoilUp: 0.009,
    recoilSide: 0.004,
    desc: 'Точный и послушный автомат',
  }),
  gun({
    id: 'grom',
    name: 'Гром-3',
    cls: 'rifle',
    rpm: 540,
    damage: 46,
    velocity: 790,
    mag: 20,
    reserve: 100,
    penetration: 36,
    recoilUp: 0.02,
    mobility: 0.91,
    desc: 'Боевая винтовка: два попадания',
  }),
  gun({
    id: 'bulat',
    name: 'Булат-7',
    cls: 'rifle',
    rpm: 830,
    damage: 30,
    velocity: 900,
    mag: 35,
    reserve: 140,
    penetration: 24,
    recoilUp: 0.0095,
    recoilSide: 0.0055,
    adsTime: 0.2,
    mobility: 0.98,
    desc: 'Короткий автомат: магазин за рукояткой',
  }),
  gun({
    id: 'sekach',
    name: 'Секач-12',
    cls: 'rifle',
    rpm: 680,
    damage: 36,
    velocity: 820,
    penetration: 32,
    recoilUp: 0.0115,
    recoilSide: 0.004,
    adsTime: 0.25,
    mobility: 0.93,
    desc: 'Тяжёлый ствол: ровный бой на любой дальности',
  }),
  gun({
    id: 'kaskad',
    name: 'Каскад-3',
    cls: 'rifle',
    auto: false,
    burst: 3,
    rpm: 950,
    burstGap: 0.2,
    damage: 37,
    velocity: 940,
    penetration: 30,
    recoilUp: 0.008,
    recoilSide: 0.003,
    spreadAds: 0.0014,
    desc: 'Очередь из трёх пуль за нажатие',
  }),
  gun({
    id: 'vihr',
    name: 'Вихрь-9',
    cls: 'smg',
    rpm: 900,
    damage: 26,
    velocity: 400,
    drag: 0.0022,
    penetration: 10,
    spreadHip: 0.022,
    recoilUp: 0.008,
    adsTime: 0.16,
    mobility: 1.05,
    desc: 'Скорострельный ПП ближнего боя',
  }),
  gun({
    id: 'shmel',
    name: 'Шмель-45',
    cls: 'smg',
    rpm: 650,
    damage: 34,
    velocity: 290,
    drag: 0.0026,
    penetration: 9,
    mag: 25,
    reserve: 125,
    spreadHip: 0.025,
    adsTime: 0.17,
    mobility: 1.03,
    desc: 'Тяжёлая пуля, умеренный темп',
  }),
  gun({
    id: 'osa',
    name: 'Оса-57',
    cls: 'smg',
    rpm: 880,
    damage: 24,
    velocity: 620,
    drag: 0.0016,
    penetration: 18,
    mag: 50,
    reserve: 150,
    reload: 2.6,
    reloadEmpty: 3.1,
    spreadHip: 0.024,
    recoilUp: 0.0065,
    recoilSide: 0.0035,
    adsTime: 0.18,
    desc: 'Магазин на 50 патронов сверху ствола',
  }),
  gun({
    id: 'strizh',
    name: 'Стриж-10',
    cls: 'smg',
    rpm: 1080,
    damage: 23,
    velocity: 380,
    drag: 0.0023,
    penetration: 9,
    mag: 32,
    reserve: 160,
    reload: 1.8,
    reloadEmpty: 2.3,
    spreadHip: 0.02,
    recoilUp: 0.0095,
    recoilSide: 0.006,
    adsTime: 0.14,
    mobility: 1.09,
    desc: 'Самый быстрый темп, для боя вплотную',
  }),
  gun({
    id: 'bars',
    name: 'Барс-М',
    cls: 'lmg',
    rpm: 720,
    damage: 34,
    velocity: 850,
    mag: 80,
    reserve: 160,
    reload: 4.8,
    reloadEmpty: 5.6,
    penetration: 48,
    spreadHip: 0.06,
    spreadAds: 0.004,
    adsTime: 0.38,
    mobility: 0.84,
    switchTime: 0.85,
    desc: 'Пулемёт для подавления',
  }),
  gun({
    id: 'bastion',
    name: 'Бастион-100',
    cls: 'lmg',
    rpm: 600,
    damage: 42,
    velocity: 840,
    mag: 100,
    reserve: 200,
    reload: 6,
    reloadEmpty: 6.8,
    penetration: 62,
    spreadHip: 0.075,
    spreadAds: 0.0045,
    recoilUp: 0.0135,
    recoilSide: 0.0065,
    adsTime: 0.46,
    mobility: 0.78,
    switchTime: 1,
    desc: 'Тяжёлый пулемёт: бьёт сквозь стены',
  }),
  gun({
    id: 'taran',
    name: 'Таран-12',
    cls: 'shotgun',
    auto: false,
    rpm: 75,
    damage: 17,
    pellets: 9,
    velocity: 400,
    drag: 0.007,
    penetration: 5,
    mag: 7,
    reserve: 35,
    reload: 0.55,
    reloadEmpty: 0.55,
    perShell: true,
    spreadHip: 0.055,
    spreadAds: 0.04,
    recoilUp: 0.05,
    recoilSide: 0.015,
    mobility: 0.97,
    desc: 'Помповое ружьё',
  }),
  gun({
    id: 'molot',
    name: 'Молот-12А',
    cls: 'shotgun',
    rpm: 260,
    damage: 12,
    pellets: 8,
    velocity: 390,
    drag: 0.0075,
    penetration: 5,
    mag: 12,
    reserve: 48,
    reload: 3,
    reloadEmpty: 3.6,
    spreadHip: 0.065,
    spreadAds: 0.05,
    recoilUp: 0.038,
    recoilSide: 0.014,
    adsTime: 0.27,
    mobility: 0.92,
    desc: 'Автоматический дробовик с барабаном',
  }),
  gun({
    id: 'orlan',
    name: 'Орлан-338',
    cls: 'sniper',
    auto: false,
    rpm: 44,
    damage: 98,
    headMul: 2.5,
    limbMul: 0.75,
    velocity: 915,
    drag: 45e-5,
    penetration: 55,
    mag: 5,
    reserve: 30,
    reload: 3,
    reloadEmpty: 3.6,
    spreadHip: 0.09,
    spreadAds: 3e-4,
    recoilUp: 0.07,
    recoilSide: 0.012,
    adsTime: 0.36,
    mobility: 0.9,
    zoom: 5,
    desc: 'Снайперская винтовка с оптикой',
  }),
  gun({
    id: 'krechet',
    name: 'Кречет-М',
    cls: 'sniper',
    auto: false,
    rpm: 230,
    damage: 58,
    headMul: 2.1,
    velocity: 860,
    drag: 6e-4,
    penetration: 44,
    mag: 10,
    reserve: 50,
    reload: 2.5,
    reloadEmpty: 3.1,
    spreadHip: 0.07,
    spreadAds: 6e-4,
    recoilUp: 0.036,
    recoilSide: 0.009,
    adsTime: 0.28,
    mobility: 0.95,
    zoom: 4,
    desc: 'Лёгкая снайперская: стреляет без передёргивания',
  }),
  gun({
    id: 'gromoboy',
    name: 'Громобой-50',
    cls: 'sniper',
    auto: false,
    rpm: 32,
    damage: 150,
    headMul: 2.5,
    limbMul: 0.9,
    velocity: 850,
    drag: 35e-5,
    penetration: 95,
    mag: 5,
    reserve: 20,
    reload: 4,
    reloadEmpty: 4.7,
    spreadHip: 0.12,
    spreadAds: 3e-4,
    recoilUp: 0.1,
    recoilSide: 0.02,
    adsTime: 0.48,
    mobility: 0.82,
    switchTime: 0.9,
    zoom: 6,
    desc: 'Крупный калибр: одно попадание',
  }),
  gun({
    id: 'p9',
    name: 'ПК-9',
    cls: 'pistol',
    slot: 'secondary',
    auto: false,
    rpm: 420,
    damage: 28,
    velocity: 380,
    drag: 0.0024,
    penetration: 8,
    mag: 15,
    reserve: 60,
    reload: 1.4,
    reloadEmpty: 1.8,
    spreadHip: 0.022,
    recoilUp: 0.018,
    adsTime: 0.13,
    switchTime: 0.3,
    mobility: 1.08,
    desc: 'Штатный пистолет',
  }),
  gun({
    id: 'kobra',
    name: 'Кобра-50',
    cls: 'pistol',
    slot: 'secondary',
    auto: false,
    rpm: 210,
    damage: 55,
    velocity: 440,
    drag: 0.0018,
    penetration: 20,
    mag: 7,
    reserve: 35,
    reload: 1.7,
    reloadEmpty: 2.1,
    recoilUp: 0.055,
    adsTime: 0.17,
    switchTime: 0.4,
    mobility: 1.04,
    desc: 'Крупнокалиберный пистолет',
  }),
  gun({
    id: 'iskra',
    name: 'Искра-18',
    cls: 'pistol',
    slot: 'secondary',
    rpm: 980,
    damage: 21,
    velocity: 360,
    drag: 0.0025,
    penetration: 8,
    mag: 20,
    reserve: 80,
    reload: 1.5,
    reloadEmpty: 1.9,
    spreadHip: 0.03,
    recoilUp: 0.017,
    recoilSide: 0.009,
    adsTime: 0.14,
    switchTime: 0.32,
    mobility: 1.07,
    desc: 'Автоматический пистолет',
  }),
];
const WEAPON_BY_ID = new Map(WEAPONS.map((e) => [e.id, e]));
const weaponInfo = (e) => WEAPON_BY_ID.get(e) ?? WEAPONS[0];
const ATTACH_NAMES = { none: 'Без обвеса', reddot: 'Коллиматор', scope: 'Оптика 3×', suppressor: 'Глушитель', extmag: 'Увеличенный магазин' };
function attachFor(e) {
  return e.cls === 'sniper'
    ? ['none', 'suppressor', 'extmag']
    : e.cls === 'shotgun'
      ? ['none', 'reddot', 'extmag']
      : e.cls === 'pistol'
        ? ['none', 'suppressor', 'extmag']
        : ['none', 'reddot', 'scope', 'suppressor', 'extmag'];
}
function weaponStats(e, t) {
  let n = weaponInfo(e);
  if (t === 'none' || !attachFor(n).includes(t)) return n;
  let r = { ...n };
  return (
    t === 'reddot' && ((r.zoom = 1.45), (r.spreadAds *= 0.85)),
    t === 'scope' && ((r.zoom = 3), (r.adsTime *= 1.3), (r.spreadAds *= 0.6)),
    t === 'suppressor' && ((r.velocity *= 0.94), (r.damage *= 0.95), (r.recoilUp *= 0.85)),
    t === 'extmag' && ((r.mag = Math.round(r.mag * 1.5)), (r.reload *= 1.12), (r.reloadEmpty *= 1.12), (r.mobility *= 0.98)),
    r
  );
}
const CLASSES = [
  { name: 'Штурмовик', loadout: { primary: 'ar15s', pAtt: 'reddot', secondary: 'p9', sAtt: 'none' } },
  { name: 'Стрелок', loadout: { primary: 'kv74', pAtt: 'none', secondary: 'p9', sAtt: 'none' } },
  { name: 'Диверсант', loadout: { primary: 'vihr', pAtt: 'suppressor', secondary: 'p9', sAtt: 'suppressor' } },
  { name: 'Пулемётчик', loadout: { primary: 'bars', pAtt: 'none', secondary: 'p9', sAtt: 'none' } },
  { name: 'Снайпер', loadout: { primary: 'orlan', pAtt: 'none', secondary: 'kobra', sAtt: 'none' } },
  { name: 'Разведчик', loadout: { primary: 'strizh', pAtt: 'reddot', secondary: 'iskra', sAtt: 'none' } },
  { name: 'Меткий стрелок', loadout: { primary: 'krechet', pAtt: 'none', secondary: 'iskra', sAtt: 'none' } },
  { name: 'Тяжёлый', loadout: { primary: 'bastion', pAtt: 'none', secondary: 'p9', sAtt: 'none' } },
  { name: 'Подрывник', loadout: { primary: 'taran', pAtt: 'none', secondary: 'kobra', sAtt: 'none' } },
];
const SHOT_SOUND = {
  pistol: { dur: 0.2, cut: 3800, thump: 190, gain: 0.55, crack: 0.5 },
  smg: { dur: 0.16, cut: 3400, thump: 160, gain: 0.5, crack: 0.4 },
  rifle: { dur: 0.28, cut: 5200, thump: 130, gain: 0.75, crack: 0.8 },
  lmg: { dur: 0.3, cut: 3600, thump: 100, gain: 0.8, crack: 0.6 },
  shotgun: { dur: 0.45, cut: 2400, thump: 80, gain: 0.95, crack: 0.5 },
  sniper: { dur: 0.7, cut: 4600, thump: 70, gain: 1, crack: 1 },
  melee: { dur: 0.1, cut: 900, thump: 100, gain: 0.3, crack: 0 },
};
const Sound = class {
  ctx = null;
  master;
  verb;
  verbSend;
  noise;
  ambient = null;
  listener = { x: 0, y: 0, z: 0, yaw: 0 };
  volume = 0.8;
  indoor = 0;
  unlock() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    let e = (this.ctx = new AudioContext());
    ((this.master = e.createGain()), (this.master.gain.value = this.volume));
    let t = e.createDynamicsCompressor();
    ((t.threshold.value = -14), (t.ratio.value = 6), this.master.connect(t).connect(e.destination));
    let n = new Random(9);
    this.noise = e.createBuffer(1, e.sampleRate * 2, e.sampleRate);
    let r = this.noise.getChannelData(0);
    for (let e = 0; e < r.length; e++) r[e] = n.next() * 2 - 1;
    let i = e.createBuffer(2, e.sampleRate * 1.4, e.sampleRate);
    for (let e = 0; e < 2; e++) {
      let t = i.getChannelData(e);
      for (let e = 0; e < t.length; e++) t[e] = (n.next() * 2 - 1) * (1 - e / t.length) ** 3.5;
    }
    ((this.verb = e.createConvolver()), (this.verb.buffer = i), (this.verbSend = e.createGain()), (this.verbSend.gain.value = 0.2), this.verbSend.connect(this.verb).connect(this.master));
  }
  setVolume(e) {
    ((this.volume = e), this.ctx && (this.master.gain.value = e));
  }
  setListener(e, t, n) {
    ((this.listener = { x: e.x, y: e.y, z: e.z, yaw: t }), (this.indoor = +!!n.raycast(e, { x: 0, y: 1, z: 0 }, 8)), this.ctx && (this.verbSend.gain.value = this.indoor ? 0.55 : 0.18));
  }
  out(e, t = 60) {
    let n = this.ctx;
    if (!e) {
      let e = n.createGain();
      return (e.connect(this.master), e.connect(this.verbSend), { node: e, dist: 0 });
    }
    let r = this.listener,
      i = e.x - r.x,
      a = e.z - r.z,
      o = Math.hypot(i, e.y - r.y, a);
    if (o > t * 2.5) return null;
    let s = n.createGain();
    s.gain.value = 1 / (1 + (o / (t * 0.18)) ** 1.5);
    let c = n.createBiquadFilter();
    ((c.type = 'lowpass'), (c.frequency.value = Math.max(500, 16e3 / (1 + o / 14))));
    let l = n.createStereoPanner(),
      u = i * Math.cos(r.yaw) - a * Math.sin(r.yaw);
    return ((l.pan.value = Math.max(-0.9, Math.min(0.9, u / Math.max(o, 1)))), s.connect(c).connect(l).connect(this.master), l.connect(this.verbSend), { node: s, dist: o });
  }
  burst(e, t) {
    let n = this.ctx,
      r = n.currentTime + (t.delay ?? 0),
      i = n.createBufferSource();
    i.buffer = this.noise;
    let a = n.createBiquadFilter();
    ((a.type = t.type ?? 'lowpass'), (a.frequency.value = t.freq), (a.Q.value = t.q ?? 0.7));
    let o = n.createGain();
    (o.gain.setValueAtTime(1e-4, r),
      o.gain.linearRampToValueAtTime(t.gain, r + (t.attack ?? 0.002)),
      o.gain.exponentialRampToValueAtTime(1e-4, r + t.dur),
      i.connect(a).connect(o).connect(e),
      i.start(r, Math.random()),
      i.stop(r + t.dur + 0.02));
  }
  tone(e, t, n, r, i, a = 'sine', o = 0) {
    let s = this.ctx,
      c = s.currentTime + o,
      l = s.createOscillator(),
      u = s.createGain();
    ((l.type = a),
      l.frequency.setValueAtTime(t, c),
      l.frequency.exponentialRampToValueAtTime(Math.max(20, n), c + i),
      u.gain.setValueAtTime(r, c),
      u.gain.exponentialRampToValueAtTime(1e-4, c + i),
      l.connect(u).connect(e),
      l.start(c),
      l.stop(c + i + 0.02));
  }
  shot(e, t, n) {
    if (!this.ctx) return;
    let r = SHOT_SOUND[weaponInfo(e).cls],
      i = this.out(n, t ? 25 : 110);
    if (!i) return;
    let a = 0.94 + Math.random() * 0.12;
    t
      ? (this.burst(i.node, { freq: 1500 * a, gain: r.gain * 0.35, dur: 0.1 }),
        this.tone(i.node, r.thump * 1.5, 60, 0.2, 0.07),
        this.burst(i.node, { type: 'bandpass', freq: 3200, q: 3, gain: 0.12, dur: 0.05, delay: 0.03 }))
      : (this.burst(i.node, { type: 'highpass', freq: 2500 * a, gain: r.gain * r.crack * 0.8, dur: 0.045 }),
        this.burst(i.node, { freq: r.cut * a, gain: r.gain, dur: r.dur }),
        this.tone(i.node, r.thump * 2 * a, r.thump * 0.35, r.gain * 0.85, r.dur * 0.7, 'triangle'),
        i.dist > 15 && this.burst(i.node, { freq: 700, gain: r.gain * 0.45, dur: r.dur * 2.2, delay: 0.06, attack: 0.05 }));
  }
  whiz(e) {
    if (!this.ctx) return;
    let t = this.out(e, 30);
    t &&
      (this.burst(t.node, { type: 'highpass', freq: 4e3, gain: 0.5, dur: 0.03 }),
      this.burst(t.node, { type: 'bandpass', freq: 1800, q: 6, gain: 0.35, dur: 0.16, delay: 0.015, attack: 0.05 }));
  }
  impact(e, t) {
    if (!this.ctx) return;
    let n = this.out(e, 22);
    if (!n) return;
    let r = t === 'flesh' ? 'flesh' : MATERIALS[t].surface;
    if (r === 'metal') (this.tone(n.node, 1700 + Math.random() * 1200, 900, 0.18, 0.18, 'square'), this.burst(n.node, { type: 'highpass', freq: 3e3, gain: 0.3, dur: 0.05 }));
    else if (r === 'wood') (this.tone(n.node, 320, 120, 0.3, 0.07, 'triangle'), this.burst(n.node, { freq: 1600, gain: 0.35, dur: 0.08 }));
    else if (r === 'glass') for (let e = 0; e < 4; e++) this.tone(n.node, 3e3 + Math.random() * 3e3, 2e3, 0.08, 0.2, 'sine', e * 0.02);
    else r === 'flesh' ? this.burst(n.node, { freq: 500, gain: 0.5, dur: 0.1 }) : this.burst(n.node, { freq: r === 'stone' ? 3200 : 900, gain: 0.35, dur: 0.09 });
  }
  ricochet(e) {
    let t = this.ctx && this.out(e, 40);
    t && this.tone(t.node, 2600, 500, 0.2, 0.35, 'sawtooth');
  }
  step(e, t, n) {
    if (!this.ctx) return;
    let r = this.out(n, 18);
    if (!r) return;
    let i = MATERIALS[e].surface,
      a = i === 'metal' ? 2400 : i === 'wood' ? 900 : e === 'snow' ? 3200 : i === 'soil' ? 700 : 1500,
      o = n ? 1.8 : 0.6;
    (this.burst(r.node, { freq: a, gain: 0.18 * t * o, dur: e === 'snow' ? 0.14 : 0.08 }),
      this.tone(r.node, i === 'wood' ? 140 : 90, 50, 0.12 * t * o, 0.06),
      i === 'metal' && this.tone(r.node, 640, 600, 0.03 * t * o, 0.12, 'square'));
  }
  reload(e, t = 2) {
    let n = this.ctx && this.out(e, 12);
    if (!n) return;
    let r = (e, t) => {
      (this.burst(n.node, { type: 'bandpass', freq: t, q: 4, gain: 0.5, dur: 0.05, delay: e }), this.tone(n.node, t / 3, t / 5, 0.08, 0.04, 'square', e));
    };
    t < 0.9 ? (r(0.1, 2200), r(0.3, 1500)) : (r(t * 0.18, 1800), r(t * 0.55, 1300), r(t * 0.62, 2400), r(t * 0.85, 2900));
  }
  explosion(e, t) {
    if (!this.ctx) return;
    let n = this.out(e, 160);
    if (n) {
      if (t === 'smoke') this.burst(n.node, { type: 'bandpass', freq: 2200, gain: 0.35, dur: 2.5, attack: 0.3 });
      else if (t === 'flash') (this.burst(n.node, { type: 'highpass', freq: 1500, gain: 1.4, dur: 0.3 }), this.tone(n.node, 4200, 3900, 0.12, 2));
      else {
        (this.burst(n.node, { freq: 2600, gain: 1.6, dur: 0.5 }), this.burst(n.node, { freq: 420, gain: 1.4, dur: 1.8 }), this.tone(n.node, 110, 25, 1.3, 0.9));
        for (let e = 0; e < 6; e++) this.burst(n.node, { type: 'bandpass', freq: 1200 + Math.random() * 2500, gain: 0.2, dur: 0.06, delay: 0.3 + Math.random() * 0.9 });
      }
    }
  }
  ui(e, t) {
    if (!this.ctx) return;
    let n = this.out(t, 20);
    if (!n) return;
    let r = n.node;
    (e === 'click' && this.tone(r, 900, 700, 0.12, 0.05, 'square'),
      e === 'hit' && this.tone(r, 1500, 1100, 0.18, 0.05, 'square'),
      e === 'head' && (this.tone(r, 2400, 2300, 0.2, 0.16), this.tone(r, 3600, 3500, 0.1, 0.12)),
      e === 'kill' && (this.tone(r, 700, 700, 0.18, 0.08, 'triangle'), this.tone(r, 1050, 1050, 0.18, 0.14, 'triangle', 0.08)),
      e === 'dry' && this.burst(r, { type: 'bandpass', freq: 2500, q: 5, gain: 0.4, dur: 0.04 }),
      e === 'bounce' && this.tone(r, 900, 400, 0.18, 0.06, 'square'),
      e === 'knife' && this.burst(r, { type: 'bandpass', freq: 2e3, q: 2, gain: 0.5, dur: 0.18, attack: 0.08 }),
      e === 'beep' && this.tone(r, 1900, 1900, 0.25, 0.09, 'square'),
      e === 'capture' && (this.tone(r, 520, 520, 0.2, 0.15), this.tone(r, 780, 780, 0.2, 0.25, 'sine', 0.13)));
  }
  startAmbient(e) {
    this.stopAmbient();
    let t = this.ctx;
    if (!t) return;
    let n = t.createBufferSource();
    ((n.buffer = this.noise), (n.loop = true));
    let r = t.createBiquadFilter();
    ((r.type = e === 'rain' ? 'highpass' : 'bandpass'), (r.frequency.value = e === 'rain' ? 1800 : 320), (r.Q.value = 0.5));
    let i = t.createGain();
    i.gain.value = e === 'rain' ? 0.045 : 0.035;
    let a = t.createOscillator(),
      o = t.createGain();
    ((a.frequency.value = 0.13), (o.gain.value = 0.02), a.connect(o).connect(i.gain), n.connect(r).connect(i).connect(this.master), n.start(), a.start());
    let s = setInterval(() => {
      Math.random() < 0.35 && t.state === 'running' && this.burst(this.master, { freq: 160, gain: 0.12 + Math.random() * 0.1, dur: 1.6, attack: 0.03 });
    }, 2500);
    this.ambient = {
      stop: () => {
        (n.stop(), a.stop(), clearInterval(s));
      },
    };
  }
  stopAmbient() {
    (this.ambient?.stop(), (this.ambient = null));
  }
};
const STEP = 1 / 60;
const BTN = {
  fire: 1,
  ads: 2,
  jump: 4,
  crouch: 8,
  prone: 16,
  sprint: 32,
  reload: 64,
  melee: 128,
  grenade: 256,
  use: 512,
  leanL: 1024,
  leanR: 2048,
  switch: 4096,
  nextNade: 8192,
};
const NADES = ['frag', 'smoke', 'flash'];
const KEY_NAMES = {
  forward: 'Вперёд',
  back: 'Назад',
  left: 'Влево',
  right: 'Вправо',
  jump: 'Прыжок / влезть',
  sprint: 'Бег',
  crouch: 'Присесть / подкат',
  prone: 'Лечь',
  reload: 'Перезарядка',
  switch: 'Смена оружия',
  melee: 'Нож',
  grenade: 'Граната (держать)',
  nextNade: 'Тип гранаты',
  use: 'Действие',
  leanL: 'Выглянуть влево',
  leanR: 'Выглянуть вправо',
};
const BINDINGS = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  prone: 'KeyZ',
  reload: 'KeyR',
  switch: 'Digit1',
  melee: 'KeyV',
  grenade: 'KeyG',
  nextNade: 'KeyH',
  use: 'KeyF',
  leanL: 'KeyQ',
  leanR: 'KeyE',
};
const KEY_LABELS = { ShiftLeft: 'Shift', ShiftRight: 'Shift справа', ControlLeft: 'Ctrl', ControlRight: 'Ctrl справа', AltLeft: 'Alt', AltRight: 'Alt справа', MetaLeft: 'Win / ⌘', MetaRight: 'Win / ⌘ справа', Space: 'Пробел' };
const keyLabel = (e) => KEY_LABELS[e] ?? e.replace('Key', '').replace('Digit', '');
const browserKey = (e) => /^(Control|Alt|Meta)/.test(e);               // вместе с другой клавишей это команда браузера, а не игры
/* Раньше присесть можно было и на Ctrl, а Ctrl вместе с W («вперёд») закрывает вкладку — отменить это страница не может. Сохранённые привязки к Ctrl один раз
 * переводим на обычную клавишу; если после этого игрок сам назначит Ctrl, его выбор остаётся. true — привязки поменялись, настройки пора записать. */
function dropCtrl(s) {
  if (s.ctrlMoved) return false;
  s.ctrlMoved = true;
  const mine = Object.keys(s.keys).filter((a) => /^Control/.test(s.keys[a]));
  for (const a of mine) {
    const taken = Object.values(s.keys);
    s.keys[a] = [BINDINGS[a], 'KeyC', 'KeyX', 'KeyB', 'KeyN', 'KeyT', 'KeyY'].find((k) => k && !taken.includes(k)) ?? BINDINGS[a];
  }
  return mine.length > 0;
}
const hasTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const Controls = class {
  canvas;
  settings;
  yaw = 0;
  pitch = 0;
  down = new Set();
  mouse = new Set();
  tapped = new Set();
  touchButtons = 0;
  touchTap = 0;
  toggles = { ads: false };
  move = { x: 0, y: 0 };
  seq = 0;
  padPrev = 0;
  enabled = false;
  touch = hasTouch();
  onPause = () => {};
  onScoreboard = () => {};
  onCtrl = () => {};
  ctrlSafe = () => false;                                            // полный экран, где браузер отдал сочетания с Ctrl игре
  zoomFactor = 1;
  constructor(e, t) {
    ((this.canvas = e),
      (this.settings = t),
      window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape' && this.enabled) this.onPause();
        if (!this.enabled) return;
        if (e.code === 'Tab') this.onScoreboard(true);
        if (!e.repeat) this.tapped.add(e.code);
        this.down.add(e.code);
        if (!e.repeat && /^Control/.test(e.code)) this.onCtrl(e.code);
        // в бою команды браузера не нужны: Ctrl+S, Ctrl+D, Ctrl+R, Alt+←, поиск по «/». Ctrl+W, Ctrl+T и Ctrl+N браузер не отдаёт
        if (e.ctrlKey || e.altKey || e.metaKey || e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow') || Object.values(this.settings.keys).includes(e.code)) e.preventDefault();
      }),
      window.addEventListener('keyup', (e) => {
        (this.down.delete(e.code), e.code === 'Tab' && this.onScoreboard(false));
      }),
      window.addEventListener('blur', () => {
        (this.down.clear(), this.mouse.clear());
      }),
      e.addEventListener('mousedown', (t) => {
        this.enabled && !this.touch && (document.pointerLockElement === e ? (this.mouse.add(t.button), this.tapped.add('Mouse' + t.button), t.button === 2 && !this.settings.adsHold && this.setAds(!this.toggles.ads)) : this.lock());
      }),
      window.addEventListener('mouseup', (e) => {
        this.mouse.delete(e.button);
        if (this.enabled && e.button > 2) e.preventDefault();          // боковая кнопка мыши: «Назад» браузера
      }),
      e.addEventListener('contextmenu', (e) => e.preventDefault()),
      window.addEventListener(
        'wheel',
        (e) => {
          if (!this.enabled) return;
          this.tapped.add('Wheel');
          if (e.ctrlKey) e.preventDefault();                           // иначе колёсико с Ctrl меняет масштаб страницы
        },
        { passive: false },
      ),
      window.addEventListener('mousemove', (t) => {
        this.enabled && document.pointerLockElement === e && this.look(t.movementX, t.movementY, 0.0022 * this.settings.sensitivity);
      }),
      document.addEventListener('pointerlockchange', () => {
        !this.touch && this.enabled && document.pointerLockElement !== e && this.onPause();
      }));
  }
  lock() {
    if (!this.touch)
      try {
        this.canvas.requestPointerLock()?.catch?.(() => {});
      } catch {}
  }
  unlock() {
    ((this.enabled = false),
      this.down.clear(),
      this.mouse.clear(),
      this.tapped.clear(),
      (this.touchButtons = this.touchTap = 0),
      (this.move = { x: 0, y: 0 }),
      this.setAds(false),
      document.pointerLockElement && document.exitPointerLock());
  }
  look(e, t, n) {
    let r = n / this.zoomFactor;
    ((this.yaw -= e * r), (this.pitch = clamp(this.pitch - t * r * (this.settings.invertY ? -1 : 1), -1.5, 1.5)));
  }
  setTouchMove(e, t) {
    this.move = { x: e, y: t };
  }
  touchPress(e) {
    ((this.touchButtons |= e), (this.touchTap |= e));
  }
  touchRelease(e) {
    this.touchButtons &= ~e;
  }
  onAds = () => {};
  /* Прицел по нажатию: включён, пока не нажмут ещё раз. Сбрасывают бег с клавиши, смена оружия, гибель и пауза */
  setAds(on) {
    this.toggles.ads !== on && ((this.toggles.ads = on), this.onAds(on));
  }
  touchToggleAds() {
    return (this.setAds(!this.toggles.ads), this.toggles.ads);
  }
  key(e) {
    let t = this.settings.keys[e];
    return this.down.has(t) || this.tapped.has(t);
  }
  command() {
    let e = 0,
      t = 0,
      n = 0;
    (this.key('forward') && (t += 1), this.key('back') && --t, this.key('left') && --e, this.key('right') && (e += 1));
    for (let e of Object.keys(BTN)) this.settings.keys[e] && this.key(e) && (n |= BTN[e]);
    ((this.mouse.has(0) || this.tapped.has('Mouse0')) && (n |= BTN.fire),
      this.settings.adsHold && (this.mouse.has(2) || this.tapped.has('Mouse2')) && (n |= BTN.ads),
      this.down.has('ControlLeft') && this.ctrlSafe() && !Object.values(this.settings.keys).includes('ControlLeft') && (n |= BTN.crouch),
      (this.tapped.has('Digit2') || this.tapped.has('Wheel')) && (n |= BTN.switch),
      (e += this.move.x),
      (t += this.move.y),
      (n |= this.touchButtons | this.touchTap),
      (n & BTN.switch || this.tapped.has(this.settings.keys.sprint)) && this.setAds(false),
      this.toggles.ads && (n |= BTN.ads),
      this.touch && this.move.y > 0.93 && (n |= BTN.sprint));
    let r = navigator.getGamepads?.()[0];
    if (r) {
      let i = (e) => (Math.abs(r.axes[e] ?? 0) > 0.14 ? r.axes[e] : 0);
      ((e += i(0)), (t -= i(1)), this.look(i(2), i(3), 0.045 * this.settings.sensitivity));
      let a = [BTN.jump, BTN.crouch, BTN.reload, BTN.switch, BTN.leanL, BTN.grenade, BTN.ads, BTN.fire, BTN.nextNade, 0, BTN.sprint, BTN.melee, BTN.use, BTN.prone, BTN.leanL, BTN.leanR],
        o = 0;
      (r.buttons.forEach((e, t) => {
        e.pressed && (o |= a[t] ?? 0);
      }),
        r.buttons[9]?.pressed && !(this.padPrev & (1 << 30)) && this.onPause(),
        (this.padPrev = o | (r.buttons[9]?.pressed ? 1 << 30 : 0)),
        (n |= o));
    }
    return (this.tapped.clear(), (this.touchTap = 0), { seq: ++this.seq, mx: clamp(e, -1, 1), mz: clamp(t, -1, 1), yaw: this.yaw, pitch: this.pitch, buttons: n });
  }
};
const CELL = 4;
let queryCount = 0;
const World = class {
  boxes;
  grid = new Map();
  constructor(e) {
    this.boxes = e;
    for (let t of e)
      if (t.solid)
        for (let e = Math.floor(t.min.x / CELL); e <= Math.floor(t.max.x / CELL); e++)
          for (let n = Math.floor(t.min.z / CELL); n <= Math.floor(t.max.z / CELL); n++) {
            let r = cellKey(e, n),
              i = this.grid.get(r);
            (i || this.grid.set(r, (i = [])), i.push(t));
          }
  }
  query(e, t, n, r) {
    let i = [],
      a = ++queryCount;                                                // отметка прямо на ящике: без словаря обход быстрее в разы
    for (let o = Math.floor(e / CELL); o <= Math.floor(n / CELL); o++)
      for (let e = Math.floor(t / CELL); e <= Math.floor(r / CELL); e++) for (let t of this.grid.get(cellKey(o, e)) ?? []) t.seen !== a && ((t.seen = a), i.push(t));
    return i;
  }
  overlaps(e, t, n, r, i, a) {
    for (let o of this.query(e, n, r, a)) if (o.min.x < r && o.max.x > e && o.min.y < i && o.max.y > t && o.min.z < a && o.max.z > n) return o;
    return null;
  }
  raycast(e, t, n, r) {
    let i = null,
      a = e.x + t.x * n,
      o = e.z + t.z * n,
      s = Math.max(1, Math.ceil(Math.hypot(a - e.x, o - e.z) / 8));
    for (let a = 0; a < s; a++) {
      let o = (n * a) / s,
        c = (n * (a + 1)) / s,
        l = e.x + t.x * o,
        u = e.z + t.z * o,
        d = e.x + t.x * c,
        f = e.z + t.z * c;
      for (let a of this.query(Math.min(l, d), Math.min(u, f), Math.max(l, d), Math.max(u, f))) {
        if (a === r) continue;
        let o = rayBox(e, t, a.min, a.max);
        o && o.t <= (i ? i.t : n) && (i = { t: o.t, tExit: o.tExit, box: a, normal: o.normal });
      }
      if (i && i.t <= c) break;
    }
    return i;
  }
  visible(e, t) {
    let n = t.x - e.x,
      r = t.y - e.y,
      i = t.z - e.z,
      a = Math.hypot(n, r, i);
    if (a < 0.01) return true;
    let o = this.raycast(e, vec(n / a, r / a, i / a), a);
    return !o || o.box.mat === 'glass';
  }
  groundAt(e, t, n) {
    let r = this.raycast(vec(e, n, t), vec(0, -1, 0), n + 10);
    return r ? n - r.t : null;
  }
};
const cellKey = (e, t) => (e + 512) * 4096 + (t + 512);
function rayBox(e, t, n, r) {
  let i = -1 / 0,
    a = 1 / 0,
    o = 0,
    s = 0,
    c = [e.x, e.y, e.z],
    l = [t.x, t.y, t.z],
    u = [n.x, n.y, n.z],
    d = [r.x, r.y, r.z];
  for (let e = 0; e < 3; e++) {
    if (Math.abs(l[e]) < 1e-9) {
      if (c[e] < u[e] || c[e] > d[e]) return null;
      continue;
    }
    let t = (u[e] - c[e]) / l[e],
      n = (d[e] - c[e]) / l[e],
      r = -1;
    if (t > n) {
      let e = t;
      ((t = n), (n = e), (r = 1));
    }
    if ((t > i && ((i = t), (o = e), (s = r)), n < a && (a = n), i > a)) return null;
  }
  if (a < 0) return null;
  let f = vec();
  return (o === 0 ? (f.x = s) : o === 1 ? (f.y = s) : (f.z = s), { t: Math.max(0, i), tExit: a, normal: f });
}
const GRAVITY = 9.81;
function hitBoxes(e) {
  if (e < 0.9)
    return [
      { min: vec(-0.14, 0.2, -0.45), max: vec(0.14, 0.52, -0.15), part: 'head' },
      { min: vec(-0.28, 0.02, -0.15), max: vec(0.28, 0.38, 0.65), part: 'torso' },
      { min: vec(-0.24, 0.02, 0.65), max: vec(0.24, 0.25, 1.45), part: 'limb' },
    ];
  let t = e / 1.8;
  return [
    { min: vec(-0.13, 1.5 * t, -0.14), max: vec(0.13, 1.8 * t, 0.14), part: 'head' },
    { min: vec(-0.24, 0.86 * t, -0.17), max: vec(0.24, 1.5 * t, 0.17), part: 'torso' },
    { min: vec(-0.4, 0.9 * t, -0.14), max: vec(-0.24, 1.48 * t, 0.14), part: 'limb' },
    { min: vec(0.24, 0.9 * t, -0.14), max: vec(0.4, 1.48 * t, 0.14), part: 'limb' },
    { min: vec(-0.24, 0, -0.14), max: vec(0.24, 0.86 * t, 0.14), part: 'limb' },
  ];
}
function hitActor(e, t, n, r, i, a) {
  let o = Math.cos(r),
    s = Math.sin(r),
    c = e.x - n.x,
    l = e.z - n.z,
    u = vec(c * o - l * s, e.y - n.y, c * s + l * o),
    d = vec(t.x * o - t.z * s, t.y, t.x * s + t.z * o),
    f = null;
  for (let e of hitBoxes(i)) {
    let t = rayBox(u, d, e.min, e.max);
    t && t.t <= a && (!f || t.t < f.t) && (f = { t: t.t, part: e.part });
  }
  return f;
}
function stepBullet(e, t, n) {
  e.prev = copy(e.pos);
  let r = len(e.vel),
    c = 1 / (1 + e.drag * r * t);
  ((e.vel = vec(e.vel.x * c, e.vel.y * c - GRAVITY * t, e.vel.z * c)), (e.age += t));
  let l = len(e.vel) * t,
    d = e.pos;
  for (let t = 0; t < 4 && l > 0.001 && !e.dead; t++) {
    let t = norm(e.vel),
      r = n.world.raycast(d, t, l),
      c = r ? r.t : l,
      f = null,
      p = 'torso',
      m = c;
    for (let r of n.targets(e)) {
      let e = hitActor(d, t, r.pos, r.yaw, r.height, m);
      e && ((f = r), (p = e.part), (m = e.t));
    }
    if (f) {
      let r = add(d, mul(t, m));
      (n.events.push({ e: 'impact', p: r, n: mul(t, -1), m: 'flesh' }), n.damage(e, f, p, t), (e.pos = r), (e.travelled += m), (e.dead = true));
      return;
    }
    if (!r) {
      ((e.pos = add(d, mul(t, l))), (e.travelled += l));
      break;
    }
    let h = add(d, mul(t, r.t)),
      g = MATERIALS[r.box.mat];
    if ((n.events.push({ e: 'impact', p: h, n: r.normal, m: r.box.mat }), (e.travelled += r.t), (l -= r.t), Math.abs(dot(t, r.normal)) < 0.28 && n.rng.next() < g.ricochet)) {
      ((e.vel = mul(norm(add(sub(t, mul(r.normal, 2 * dot(t, r.normal))), vec(n.rng.range(-0.06, 0.06), n.rng.range(-0.06, 0.06), n.rng.range(-0.06, 0.06)))), len(e.vel) * 0.55)),
        (e.damage *= 0.5),
        (d = add(h, mul(r.normal, 0.01))),
        n.events.push({ e: 'ricochet', p: h }));
      continue;
    }
    let _ = Math.max(0.01, r.tExit - r.t),
      v = Math.min(g.cap, _ * 100 * g.resist);
    if (v >= e.pen) {
      ((e.pos = h), (e.dead = true));
      return;
    }
    let x = 1 - v / e.pen;
    ((e.pen -= v), (e.vel = mul(e.vel, 0.6 + 0.4 * x)), (e.damage *= 0.55 + 0.45 * x), (e.wall = true));
    let S = add(d, mul(t, r.tExit + 0.005));
    (n.events.push({ e: 'impact', p: S, n: mul(r.normal, -1), m: r.box.mat, out: true }), (d = S), (l -= _), (e.travelled += _), (e.pos = S));
  }
  (e.age > 2.5 || e.travelled > 600 || len(e.vel) < 60 || e.pos.y < -30) && (e.dead = true);
}
function bulletDamage(e) {
  let t = len(e.vel) / e.speed0;
  return e.damage * Math.min(1, 0.35 + 0.65 * t * t + 0.12);
}
const MapBuilder = class {
  hx;
  hz;
  boxes = [];
  props = [];      // что построено: вид рисует level.js, столкновения — boxes
  rng;
  constructor(e, t, n) {
    ((this.hx = e), (this.hz = t), (this.rng = new Random(n)));
  }
  box(e, t, n, r, i, a, o, s = 'box', c = true) {
    this.boxes.push({ min: vec(e - r / 2, t, n - a / 2), max: vec(e + r / 2, t + i, n + a / 2), mat: o, shape: s, solid: c });
  }
  deco(e, t, n, r, i, a, o, s = 'box') {
    this.box(e, t, n, r, i, a, o, s, false);
  }
  ground(e) {
    this.box(0, -1, 0, this.hx * 2 + 8, 1, this.hz * 2 + 8, e);
  }
  border(e, t = 6) {
    let { hx: n, hz: r } = this;
    (this.box(0, 0, -r - 1, n * 2 + 4, t, 2, e), this.box(0, 0, r + 1, n * 2 + 4, t, 2, e), this.box(-n - 1, 0, 0, 2, t, r * 2, e), this.box(n + 1, 0, 0, 2, t, r * 2, e));
    for (let t = 0; t < 46; t++) {
      let i = (t / 46) * Math.PI * 2 + this.rng.range(-0.05, 0.05),
        a = this.rng.range(1.25, 1.75);
      this.deco(Math.cos(i) * n * a * 1.15, 0, Math.sin(i) * r * a * 1.15, this.rng.range(5, 12), this.rng.range(5, 17), this.rng.range(5, 12), e);
    }
  }
  wall(e, t, n, r, i, a, o, s = [], c = 0) {
    let l = (n, i, s, l) => {
        if (i - n < 0.05 || l - s < 0.05) return;
        let u = (n + i) / 2;
        r === 'x' ? this.box(e + u, c + s, t, i - n, l - s, a, o) : this.box(e, c + s, t + u, a, l - s, i - n, o);
      },
      u = 0;
    for (let [e, t, n, r] of [...s].sort((e, t) => e[0] - t[0])) (l(u, e, 0, i), l(e, e + t, 0, n), l(e, e + t, r, i), (u = e + t));
    l(u, n, 0, i);
  }
  house(e, t, n, r, i, a = {}) {
    let { doors: o = ['s'], windows: s = ['n', 'e', 'w'], floors: c = 1, roof: l = true, trim: u = 'concrete' } = a,
      d = e - n / 2,
      f = t - r / 2;
    for (let e = 0; e < c; e++) {
      let t = e * 3.1;
      for (let a of ['n', 's', 'w', 'e']) {
        let c = a === 'n' || a === 's',
          l = c ? n : r,
          u = [],
          p = e === 0 && o.includes(a);
        (p && u.push([l / 2 - 0.75, 1.5, 0, 2.35]),
          (s.includes(a) || (e === 1 && o.includes(a))) && (l >= 5 ? (u.push([0.9, 1.3, 1.05, 2.25]), u.push([l - 2.2, 1.3, 1.05, 2.25])) : p || u.push([l / 2 - 0.65, 1.3, 1.05, 2.25])),
          c
            ? this.wall(d, a === 'n' ? f + 0.15 : f + r - 0.15, n, 'x', 3.1, 0.3, i, u, t)
            : this.wall(
                a === 'w' ? d + 0.15 : d + n - 0.15,
                f + 0.3,
                r - 0.6,
                'z',
                3.1,
                0.3,
                i,
                u.map(([e, t, n, r]) => [Math.max(0, e - 0.3), t, n, r]),
                t,
              ));
      }
    }
    if (c === 2) {
      let i = Math.min(r - 0.6 - 1.2, 4.4);
      (this.box(e + 0.65, 2.9, t, n - 1.3 - 0.6, 0.2, r - 0.6, 'planks'), this.box(d + 0.3 + 0.65, 2.9, f + 0.3 + i + (r - 0.6 - i) / 2, 1.3, 0.2, r - 0.6 - i, 'planks'));
      for (let e = 0; e < 9; e++) this.box(d + 0.3 + 0.65, 0, f + 0.3 + (i / 9) * (9 - e - 0.5), 1.3, (3.1 / 9) * (e + 1), i / 9, 'planks');
    }
    let p = c * 3.1;
    (l && (this.box(e, p - 0.05, t, n + 0.3, 0.25, r + 0.3, u), this.deco(e - n * 0.2, p + 0.2, t - r * 0.15, 1.1, 0.6, 0.9, 'metal')),
      this.deco(e, 0.001, t, n - 0.5, 0.02, r - 0.5, 'planks'));
  }
  stairs(e, t, n, r, i, a, o) {
    let s = Math.ceil(i / 0.34);
    for (let c = 0; c < s; c++) {
      let l = (a / s) * (c + 0.5),
        u = (i / s) * (c + 1);
      (n === 'n' && this.box(e, 0, t - l, r, u, a / s, o),
        n === 's' && this.box(e, 0, t + l, r, u, a / s, o),
        n === 'w' && this.box(e - l, 0, t, a / s, u, r, o),
        n === 'e' && this.box(e + l, 0, t, a / s, u, r, o));
    }
  }
  container(e, t, n, r, i = 0, a = false) {
    let o = n === 'x' ? 6 : 2.4,
      s = n === 'x' ? 2.4 : 6;
    a
      ? (this.box(e, i + 2.6 - 0.1, t, o, 0.1, s, r),
        n === 'x'
          ? (this.box(e, i, t - 1.2 + 0.05, 6, 2.5, 0.1, r), this.box(e, i, t + 1.2 - 0.05, 6, 2.5, 0.1, r))
          : (this.box(e - 1.2 + 0.05, i, t, 0.1, 2.5, 6, r), this.box(e + 1.2 - 0.05, i, t, 0.1, 2.5, 6, r)))
      : this.box(e, i, t, o, 2.6, s, r);
  }
  crate(e, t, n = 1.1, r = 0) {
    this.box(e, r, t, n, n, n, 'wood');
  }
  crates(e, t) {
    (this.crate(e, t), this.crate(e + 1.15, t + 0.1), this.crate(e + 0.5, t + 0.05, 0.9, 1.1));
  }
  barrel(e, t, n = 'rust', r = 0) {
    this.box(e, r, t, 0.7, 1.05, 0.7, n, 'barrel');
  }
  sandbags(e, t, n, r, i = 1) {
    this.box(e, 0, t, r === 'x' ? n : 0.7, i, r === 'x' ? 0.7 : n, 'sandbag');
  }
  barrier(e, t, n, r = 2.4) {
    this.box(e, 0, t, n === 'x' ? r : 0.5, 1.05, n === 'x' ? 0.5 : r, 'concrete');
  }
  car(e, t, n, r = 'rust') {
    let i = n === 'x';
    (this.box(e, 0.35, t, i ? 4.2 : 1.8, 0.65, i ? 1.8 : 4.2, r),
      this.box(e + (i ? -0.3 : 0), 1, t + (i ? 0 : -0.3), i ? 2.2 : 1.66, 0.65, i ? 1.66 : 2.2, r),
      this.deco(e + (i ? -0.3 : 0), 1.1, t + (i ? 0 : -0.3), i ? 2.24 : 1.7, 0.45, i ? 1.7 : 2.24, 'glass'));
    for (let n of [-1.35, 1.35]) for (let r of [-0.85, 0.85]) this.box(e + (i ? n : r), 0, t + (i ? r : n), i ? 0.7 : 0.3, 0.7, i ? 0.3 : 0.7, 'asphalt', 'barrel');
  }
  truck(e, t, n, r = 'contGreen') {
    let i = n === 'x',
      a = (n, r, a, o, s, c) => this.box(e + (i ? n : 0), r, t + (i ? 0 : n), i ? a : s, o, i ? s : a, c);
    (a(-0.8, 0.8, 4.4, 0.3, 2.4, 'metal'), a(-0.8, 1.1, 4.4, 1.7, 2.4, 'fabric'), a(2.4, 0.6, 1.8, 2, 2.4, r));
    for (let n of [-2.3, -0.9, 2.3]) for (let r of [-1.1, 1.1]) this.box(e + (i ? n : r), 0, t + (i ? r : n), i ? 0.95 : 0.4, 0.95, i ? 0.4 : 0.95, 'asphalt', 'barrel');
  }
  tree(e, t, n = 'pine') {
    let r = this.rng.range(4.5, 7);
    if ((this.box(e, 0, t, 0.45, r * (n === 'palm' ? 0.95 : 0.55), 0.45, 'bark', 'cylinder'), n === 'pine'))
      for (let n = 0; n < 4; n++) {
        let i = 3.2 - n * 0.6;
        this.deco(e, r * 0.3 + n * r * 0.17, t, i, r * 0.28, i, 'leaves', 'cone');
      }
    else if (n === 'leaf')
      for (let n = 0; n < 5; n++)
        this.deco(
          e + this.rng.range(-0.9, 0.9),
          r * 0.5 + this.rng.range(0, 1.2),
          t + this.rng.range(-0.9, 0.9),
          this.rng.range(1.6, 2.6),
          this.rng.range(1.3, 2),
          this.rng.range(1.6, 2.6),
          'leaves',
          'rock',
        );
    else
      for (let n = 0; n < 6; n++) {
        let i = (n / 6) * Math.PI * 2;
        (this.deco(e + Math.cos(i) * 1.2, r * 0.93, t + Math.sin(i) * 1.2, 2.4, 0.1, 0.7, 'leaves'), (this.boxes[this.boxes.length - 1].yawHint = i));
      }
  }
  rock(e, t, n) {
    this.box(e, 0, t, n, n * 0.7, n * 0.85, 'rock', 'rock');
  }
  tower(e, t, n = 'planks') {
    for (let r of [-1.3, 1.3]) for (let i of [-1.3, 1.3]) this.box(e + r, 0, t + i, 0.25, 3.3, 0.25, n);
    (this.box(e, 3.1, t, 3.1, 0.2, 3.1, n),
      this.wall(e - 1.55, t - 1.5, 3.1, 'x', 1, 0.12, n, [], 3.3),
      this.wall(e - 1.5, t - 1.55, 3.1, 'z', 1, 0.12, n, [], 3.3),
      this.wall(e + 1.5, t - 1.55, 3.1, 'z', 1, 0.12, n, [], 3.3));
    for (let r of [-1.5, 1.5]) for (let i of [-1.5, 1.5]) this.box(e + r, 4.3, t + i, 0.14, 1.1, 0.14, n);
    (this.deco(e, 5.4, t, 3.4, 0.15, 3.4, 'rust'), this.stairs(e, t + 5.55, 'n', 1.1, 3.3, 4, n));
  }
  silo(e, t, n, r) {
    (this.box(e, 0, t, n * 2, r, n * 2, 'tank', 'cylinder'), this.deco(e, r, t, n * 2.05, 0.2, n * 2.05, 'rust', 'cylinder'));
  }
  spawns(e = this.hz - 4) {
    let t = (t) => {
      let n = [];
      for (let r = -3; r <= 3; r++) for (let i of [0, -2.2]) n.push(vec(r * (this.hx / 4.2), 0.01, t * (e + i)));
      return n;
    };
    return [t(1), t(-1)];
  }
};
// Предметы карты записываются в props; их коробки нужны для столкновений, а рисует предмет level.js. У house и tower коробки видны сами
for (const kind of ['container', 'crate', 'barrel', 'sandbags', 'barrier', 'car', 'truck', 'tree', 'rock', 'silo', 'house', 'tower', 'border']) {
  const build = MapBuilder.prototype[kind];
  MapBuilder.prototype[kind] = function (...args) {
    const from = this.boxes.length;
    build.apply(this, args);
    const own = this.boxes.slice(from);
    this.props.push({ kind, args, boxes: own });
    for (const b of own) if (kind === 'border' ? !b.solid : kind !== 'house' && kind !== 'tower') b.shape = 'none';
  };
}
function freeSpawns(e, t) {
  let n = (t) => e.some((e) => e.solid && e.min.x < t.x + 0.45 && e.max.x > t.x - 0.45 && e.min.z < t.z + 0.45 && e.max.z > t.z - 0.45 && e.min.y < t.y + 1.85 && e.max.y > t.y + 0.05);
  return t.filter((e) => !n(e));
}
const place = (e, t, n) => ({ name: e, pos: vec(t, 0.01, n) });
function finishMap(e, t, n, r, i, a, o) {
  let [s, c] = e.spawns();
  return {
    id: t,
    name: n,
    desc: r,
    theme: i,
    half: { x: e.hx, z: e.hz },
    boxes: e.boxes,
    props: e.props,
    spawns: [freeSpawns(e.boxes, s), freeSpawns(e.boxes, c)],
    points: a.map((e, t) => place('АБВ'[t], e[0], e[1])),
    sites: o.map((e, t) => place('АБ'[t], e[0], e[1])),
  };
}
const MAPS = [
  {
    id: 'quarter',
    name: 'Глиняный квартал',
    make: function () {
      let e = new MapBuilder(38, 44, 11);
      (e.ground('sand'),
        e.border('sandstone'),
        e.house(-24, -22, 10, 9, 'sandstone', { floors: 2, doors: ['s', 'e'], windows: ['s', 'e', 'w'] }),
        e.house(24, 22, 10, 9, 'sandstone', { floors: 2, doors: ['n', 'w'], windows: ['n', 'e', 'w'] }),
        e.house(-22, 14, 9, 8, 'plaster', { doors: ['n', 'e'], windows: ['s', 'w', 'e'] }),
        e.house(22, -14, 9, 8, 'plaster', { doors: ['s', 'w'], windows: ['n', 'w', 'e'] }),
        e.house(-8, -8, 7, 7, 'brick', { doors: ['w', 'e'], windows: ['n', 's'] }),
        e.house(9, 9, 7, 7, 'brick', { doors: ['w', 'e'], windows: ['n', 's'] }),
        e.house(20, -30, 12, 7, 'sandstone', { doors: ['s', 'w'], windows: ['s', 'e'] }),
        e.house(-20, 30, 12, 7, 'sandstone', { doors: ['n', 'e'], windows: ['n', 'w'] }),
        e.car(2, -20, 'x'),
        e.car(-3, 22, 'x', 'contBlue'),
        e.car(30, 2, 'z'),
        e.truck(-31, -2, 'z'),
        e.wall(-16, 0, 12, 'x', 1.2, 0.4, 'sandstone'),
        e.wall(6, -1, 12, 'x', 1.2, 0.4, 'sandstone'),
        e.crates(8, -10),
        e.crates(-12, 9),
        e.crates(28, -22),
        e.crates(-30, 22),
        e.sandbags(0, -30, 4, 'x'),
        e.sandbags(0, 30, 4, 'x'),
        e.sandbags(-15, -14, 3, 'z'),
        e.sandbags(15, 14, 3, 'z'));
      for (let [t, n] of [
        [-33, -36],
        [33, 36],
        [-12, 24],
        [13, -25],
        [33, -8],
        [-33, 8],
      ])
        e.tree(t, n, 'palm');
      for (let [t, n] of [
        [1, 2],
        [-1.2, 2.6],
        [17, 1],
        [-19, -5],
        [14, -6],
      ])
        e.barrel(t, n);
      return finishMap(
        e,
        'quarter',
        'Глиняный квартал',
        'Пустынный городок: узкие дворы, двухэтажные дома и рыночная улица.',
        {
          skyTop: 4161476,
          skyHorizon: 0xe7d3ad,
          fog: 0xd9c49e,
          fogDensity: 0.0075,
          sun: 0xffe2b0,
          sunIntensity: 3.4,
          sunDir: [0.5, 0.75, 0.35],
          ambient: 0.75,
          clouds: 0.25,
          weather: 'dust',
          ground: 'sand',
        },
        [
          [-24, 0],
          [0, 0],
          [24, 0],
        ],
        [
          [-24, -10],
          [24, -4],
        ],
      );
    },
  },
  {
    id: 'port',
    name: 'Грузовой порт',
    make: function () {
      let e = new MapBuilder(38, 44, 23);
      (e.ground('concrete'), e.border('metal', 5));
      let t = ['contRed', 'contBlue', 'contGreen'],
        n = e.rng;
      for (let [r, i, a] of [
        [-24, -18, 'z'],
        [-16, -24, 'x'],
        [-8, -14, 'z'],
        [6, -22, 'z'],
        [20, -18, 'x'],
        [28, -26, 'z'],
        [24, 18, 'z'],
        [16, 24, 'x'],
        [8, 14, 'z'],
        [-6, 22, 'z'],
        [-20, 18, 'x'],
        [-28, 26, 'z'],
        [-26, 2, 'z'],
        [26, -2, 'z'],
        [-12, 2, 'x'],
        [12, -2, 'x'],
      ])
        (e.container(r, i, a, n.pick([...t])), n.next() < 0.35 && e.container(r, i, a, n.pick([...t]), 2.6));
      (e.container(0, -7, 'x', 'contBlue', 0, true),
        e.container(0, 7, 'x', 'contRed', 0, true),
        e.container(-32, -10, 'z', 'contGreen', 0, true),
        e.container(32, 10, 'z', 'contGreen', 0, true));
      for (let t of [-4, 4]) for (let n of [-2.5, 2.5]) e.box(t, 0, n, 0.6, 11, 0.6, 'rust');
      (e.box(0, 11, 0, 12, 0.8, 6, 'rust'),
        e.deco(0, 11.8, 0, 2, 2, 24, 'rust'),
        e.house(30, -38, 9, 7, 'metal', { doors: ['w', 's'], windows: ['s', 'w'] }),
        e.house(-30, 38, 9, 7, 'metal', { doors: ['e', 'n'], windows: ['n', 'e'] }),
        e.stairs(-21, -18, 'e', 1.4, 1.3, 1.6, 'planks'),
        e.crate(-20.1, -18, 1.3),
        e.crates(14, 8),
        e.crates(-16, -8),
        e.crates(2, 30),
        e.crates(-3, -31));
      for (let [t, n] of [
        [-2, 0],
        [-1, 1],
        [18, 4],
        [-18, -3],
        [30, 30],
        [-30, -30],
      ])
        e.barrel(t, n, 'contBlue');
      return (
        e.barrier(-10, 32, 'x'),
        e.barrier(10, -32, 'x'),
        e.barrier(19, 8, 'z'),
        e.barrier(-19, -8, 'z'),
        finishMap(
          e,
          'port',
          'Грузовой порт',
          'Лабиринт контейнеров под портовым краном. Пасмурно и дождливо.',
          {
            skyTop: 4872294,
            skyHorizon: 0x9aa6ad,
            fog: 9148061,
            fogDensity: 0.011,
            sun: 0xcfdcec,
            sunIntensity: 1.7,
            sunDir: [-0.4, 0.7, 0.45],
            ambient: 1.15,
            clouds: 0.85,
            weather: 'rain',
            ground: 'concrete',
          },
          [
            [-20, -6],
            [0, 0],
            [20, 6],
          ],
          [
            [-18, -30],
            [16, -12],
          ],
        )
      );
    },
  },
  {
    id: 'village',
    name: 'Лесная деревня',
    make: function () {
      let e = new MapBuilder(40, 46, 37);
      (e.ground('grass'),
        e.border('rock', 7),
        e.deco(0, 0.002, 0, 7, 0.02, 92, 'dirt'),
        e.deco(0, 0.004, -3, 80, 0.02, 5, 'dirt'),
        e.house(-14, -20, 8, 7, 'wood', { doors: ['e', 's'], windows: ['n', 'w'], trim: 'rust' }),
        e.house(14, 20, 8, 7, 'wood', { doors: ['w', 'n'], windows: ['s', 'e'], trim: 'rust' }),
        e.house(14, -16, 9, 8, 'brick', { floors: 2, doors: ['w', 's'], windows: ['n', 'e', 'w'], trim: 'rust' }),
        e.house(-14, 16, 9, 8, 'brick', { floors: 2, doors: ['e', 'n'], windows: ['s', 'e', 'w'], trim: 'rust' }),
        e.house(-26, -4, 7, 9, 'planks', { doors: ['e', 'n'], windows: ['s', 'w'], trim: 'rust' }),
        e.house(26, 6, 7, 9, 'planks', { doors: ['w', 's'], windows: ['n', 'e'], trim: 'rust' }),
        e.tower(27, -28),
        e.tower(-27, 26),
        e.car(1.5, -12, 'z', 'contGreen'),
        e.truck(-8, 1, 'x', 'rust'));
      for (let t = 0; t < 90; t++) {
        let t = e.rng.range(-38, 38),
          n = e.rng.range(-37, 37);
        (Math.abs(t) < 33 && Math.abs(n) < 30) || e.tree(t, n, e.rng.next() < 0.7 ? 'pine' : 'leaf');
      }
      for (let [t, n] of [
        [-7, -30],
        [8, 31],
        [-20, -28],
        [21, 29],
        [8, 3],
        [-6, 26],
        [6, -27],
        [-32, 12],
        [32, -10],
      ])
        e.tree(t, n, 'leaf');
      for (let [t, n, r] of [
        [-9, -9, 1.8],
        [9, 11, 1.8],
        [20, -3, 2.4],
        [-20, 6, 2.4],
        [4, -36, 3],
        [-4, 36, 3],
      ])
        e.rock(t, n, r);
      return (
        e.wall(-22, -13, 10, 'x', 1.1, 0.25, 'planks'),
        e.wall(12, 13, 10, 'x', 1.1, 0.25, 'planks'),
        e.crates(6, -20),
        e.crates(-8, 20),
        e.sandbags(0, -24, 4, 'x'),
        e.sandbags(0, 24, 4, 'x'),
        finishMap(
          e,
          'village',
          'Лесная деревня',
          'Деревянные дома, смотровые вышки и густой лес по краям.',
          {
            skyTop: 6131655,
            skyHorizon: 0xcfd9d2,
            fog: 0xb4c3bb,
            fogDensity: 0.01,
            sun: 0xfff0d0,
            sunIntensity: 2.7,
            sunDir: [-0.55, 0.6, -0.3],
            ambient: 0.85,
            clouds: 0.5,
            weather: 'none',
            ground: 'grass',
          },
          [
            [-20, -12],
            [0, 4],
            [20, 12],
          ],
          [
            [-20, -12],
            [14, -5],
          ],
        )
      );
    },
  },
  {
    id: 'base',
    name: 'База «Север»',
    make: function () {
      let e = new MapBuilder(40, 44, 51);
      (e.ground('snow'),
        e.border('concrete', 5),
        e.house(-22, -18, 14, 9, 'concrete', { doors: ['s', 'e', 'n'], windows: ['s', 'e', 'w', 'n'], trim: 'metal' }),
        e.house(22, 18, 14, 9, 'concrete', { doors: ['n', 'w', 's'], windows: ['s', 'e', 'w', 'n'], trim: 'metal' }),
        e.house(22, -18, 9, 12, 'metal', { floors: 2, doors: ['w', 's'], windows: ['n', 'e', 'w', 's'] }),
        e.house(-22, 18, 9, 12, 'metal', { floors: 2, doors: ['e', 'n'], windows: ['n', 'e', 'w', 's'] }),
        e.house(0, 0, 10, 10, 'concrete', { doors: ['n', 's', 'e', 'w'], windows: ['n', 's', 'e', 'w'], trim: 'metal' }),
        e.truck(-12, -4, 'z'),
        e.truck(12, 4, 'z'),
        e.truck(2, -24, 'x', 'contGreen'),
        e.tower(-32, -30),
        e.tower(32, 30),
        e.silo(-33, 0, 2.5, 6),
        e.silo(33, 0, 2.5, 6));
      for (let [t, n, r] of [
        [-8, -14, 'x'],
        [8, 14, 'x'],
        [-14, 9, 'z'],
        [14, -9, 'z'],
        [0, -34, 'x'],
        [0, 34, 'x'],
        [30, -6, 'x'],
        [-30, 6, 'x'],
      ])
        e.sandbags(t, n, 4, r);
      (e.crates(-4, 18),
        e.crates(4, -16),
        e.crates(-28, -8),
        e.crates(27, 8),
        e.crates(16, -32),
        e.crates(-17, 31),
        e.container(-4, 27, 'x', 'contGreen', 0, true),
        e.container(6, -32, 'x', 'contGreen'));
      for (let t = 0; t < 26; t++) {
        let t = e.rng.range(-38, 38),
          n = e.rng.range(-36, 36);
        Math.abs(t) > 34 && e.tree(t, n, 'pine');
      }
      return finishMap(
        e,
        'base',
        'База «Север»',
        'Заснеженная военная база: бараки, склад и вышки.',
        {
          skyTop: 7307673,
          skyHorizon: 0xd3dbe4,
          fog: 0xc4ced8,
          fogDensity: 0.012,
          sun: 0xdfe8ff,
          sunIntensity: 2,
          sunDir: [0.3, 0.45, -0.6],
          ambient: 1,
          clouds: 0.7,
          weather: 'snow',
          ground: 'snow',
        },
        [
          [-22, -8],
          [0, 0],
          [22, 8],
        ],
        [
          [-22, -18],
          [22, -18],
        ],
      );
    },
  },
  {
    id: 'terminal',
    name: 'Нефтяной терминал',
    make: function () {
      let e = new MapBuilder(40, 46, 73);
      (e.ground('asphalt'), e.border('metal', 5));
      for (let [t, n] of [
        [-24, -20],
        [24, 20],
        [-26, 14],
        [26, -14],
      ])
        e.silo(t, n, 4.5, 8);
      (e.silo(-9, -22, 2.5, 6), e.silo(9, 22, 2.5, 6));
      for (let t of [-10, 10]) {
        for (let n = -30; n <= 30; n += 10) e.box(n, 0, t, 0.3, 2.6, 0.3, 'metal');
        (e.box(0, 2.6, t, 62, 0.6, 0.6, 'rust'), e.box(t < 0 ? -18 : 18, 0.7, t + 2, 14, 0.5, 0.5, 'rust'));
      }
      (e.house(0, 0, 11, 8, 'brick', { floors: 2, doors: ['n', 's', 'e'], windows: ['n', 's', 'e', 'w'], trim: 'metal' }),
        e.house(14, -30, 8, 7, 'metal', { doors: ['s', 'w'], windows: ['e', 's'] }),
        e.house(-14, 30, 8, 7, 'metal', { doors: ['n', 'e'], windows: ['w', 'n'] }),
        e.truck(-16, 0, 'z', 'contRed'),
        e.truck(17, 2, 'z', 'contBlue'),
        e.car(2, -28, 'x'),
        e.car(-2, 28, 'x'));
      for (let [t, n] of [
        [-18, -30],
        [20, 32],
        [33, 6],
        [-33, -6],
        [8, -15],
        [-8, 15],
      ])
        (e.barrel(t, n, 'contRed'), e.barrel(t + 0.8, n + 0.2, 'rust'), e.barrel(t + 0.3, n + 0.85, 'rust'));
      return (
        e.crates(-30, 30),
        e.crates(29, -32),
        e.crates(24, 2),
        e.crates(-25, -3),
        e.barrier(-5, -34, 'x', 4),
        e.barrier(5, 34, 'x', 4),
        e.barrier(10, -5, 'z', 3),
        e.barrier(-10, 5, 'z', 3),
        finishMap(
          e,
          'terminal',
          'Нефтяной терминал',
          'Резервуары и трубопроводы на закате.',
          {
            skyTop: 3031664,
            skyHorizon: 0xf29a57,
            fog: 0xb0775a,
            fogDensity: 0.0095,
            sun: 0xffa35c,
            sunIntensity: 3,
            sunDir: [-0.75, 0.28, 0.25],
            ambient: 0.75,
            clouds: 0.45,
            weather: 'none',
            ground: 'asphalt',
          },
          [
            [-24, -4],
            [0, 8],
            [24, 4],
          ],
          [
            [-17, -20],
            [17, -20],
          ],
        )
      );
    },
  },
  {
    id: 'city',
    name: 'Разбитый центр',
    make: function () {
      let e = new MapBuilder(38, 46, 97);
      (e.ground('asphalt'), e.border('brick', 9));
      let t = (t, n, r, i, a) => {
        let o = t - r / 2,
          s = n - i / 2,
          c = e.rng;
        for (let t = 0; t < r - 0.1; t += r / 4)
          (c.next() < 0.8 && e.box(o + t + r / 8, 0, s, r / 4, c.range(1, 5.5), 0.35, a), c.next() < 0.8 && e.box(o + t + r / 8, 0, s + i, r / 4, c.range(1, 5.5), 0.35, a));
        for (let t = 0; t < i - 0.1; t += i / 3)
          (c.next() < 0.75 && e.box(o, 0, s + t + i / 6, 0.35, c.range(1, 5), i / 3, a), c.next() < 0.75 && e.box(o + r, 0, s + t + i / 6, 0.35, c.range(1, 5), i / 3, a));
        for (let a = 0; a < 6; a++) {
          let a = c.range(0.3, 0.9);
          e.box(t + c.range(-r / 2, r / 2), 0, n + c.range(-i / 2, i / 2), a, a * 0.5, a, 'concrete', 'rock');
        }
      };
      (t(-24, -24, 12, 10, 'brick'),
        t(24, 24, 12, 10, 'brick'),
        t(23, -20, 11, 12, 'concrete'),
        t(-23, 20, 11, 12, 'concrete'),
        t(-24, -2, 9, 9, 'plaster'),
        t(24, 2, 9, 9, 'plaster'),
        e.house(-7, -16, 9, 8, 'brick', { floors: 2, doors: ['e', 's', 'n'], windows: ['n', 'e', 'w', 's'] }),
        e.house(7, 16, 9, 8, 'brick', { floors: 2, doors: ['w', 's', 'n'], windows: ['n', 'e', 'w', 's'] }),
        e.house(9, -34, 10, 7, 'concrete', { doors: ['s', 'w'], windows: ['s', 'e', 'w'] }),
        e.house(-9, 34, 10, 7, 'concrete', { doors: ['n', 'e'], windows: ['n', 'e', 'w'] }),
        e.car(-2, -3, 'z'),
        e.car(3, 5, 'x', 'contRed'),
        e.truck(12, -6, 'x'),
        e.truck(-13, 7, 'x', 'rust'),
        e.car(14, 32, 'z', 'contBlue'),
        e.car(-14, -32, 'z'));
      for (let [t, n, r] of [
        [0, -26, 'x'],
        [0, 26, 'x'],
        [-14, -8, 'z'],
        [14, 8, 'z'],
        [-32, 11, 'x'],
        [32, -10, 'x'],
      ])
        e.barrier(t, n, r, 3.5);
      return (
        e.sandbags(5, -2, 3, 'z'),
        e.sandbags(-5, 2, 3, 'z'),
        e.crates(16, -30),
        e.crates(-18, 30),
        finishMap(
          e,
          'city',
          'Разбитый центр',
          'Руины городского центра: проломы, баррикады и сгоревшая техника.',
          {
            skyTop: 5595243,
            skyHorizon: 0xb9a28b,
            fog: 9733495,
            fogDensity: 0.013,
            sun: 0xffd2a0,
            sunIntensity: 2.3,
            sunDir: [0.6, 0.5, -0.35],
            ambient: 0.95,
            clouds: 0.75,
            weather: 'dust',
            ground: 'asphalt',
          },
          [
            [-17, -14],
            [0, 0],
            [17, 14],
          ],
          [
            [-16, -20],
            [16, -16],
          ],
        )
      );
    },
  },
];
const makeMap = (e) => (MAPS.find((t) => t.id === e) ?? MAPS[0]).make();
const BODY_R = 0.34;
const HEIGHTS = { stand: 1.8, crouch: 1.25, prone: 0.6 };
const SPEEDS = { stand: 4.6, crouch: 2.4, prone: 1 };
const RUN_SPEED = 7;
const FALL_ACC = 17;
const JUMP_SPEED = 5.6;
const STEP_UP = 0.46;
const eyeOf = (e) => {
  let t = e.height - 0.16,
    n = Math.cos(e.yaw) * e.lean * 0.42,
    r = -Math.sin(e.yaw) * e.lean * 0.42;
  return vec(e.pos.x + n, e.pos.y + t - Math.abs(e.lean) * 0.06, e.pos.z + r);
};
const blockedAt = (e, t, n, r, i) => e.overlaps(t - BODY_R, n + 0.02, r - BODY_R, t + BODY_R, n + i, r + BODY_R);
function canStand(e, t, n) {
  return !blockedAt(e, t.pos.x, t.pos.y, t.pos.z, HEIGHTS[n]);
}
function slideAxis(e, t, n, r) {
  if (!r) return;
  let i = copy(t.pos);
  i[n] += r;
  let a = blockedAt(e, i.x, i.y, i.z, t.height);
  if (!a) {
    t.pos[n] = i[n];
    return;
  }
  let o = a.max.y - t.pos.y;
  t.onGround && o > 0 && o <= STEP_UP && !blockedAt(e, i.x, a.max.y + 0.001, i.z, t.height)
    ? ((t.pos[n] = i[n]), (t.pos.y = a.max.y + 0.001))
    : ((t.pos[n] = r > 0 ? a.min[n] - BODY_R - 0.001 : a.max[n] + BODY_R + 0.001), blockedAt(e, t.pos.x, t.pos.y, t.pos.z, t.height) && (t.pos[n] = i[n] - r), (t.vel[n] = 0));
}
function ledgeAhead(e, t) {
  let n = -Math.sin(t.yaw),
    r = -Math.cos(t.yaw),
    i = t.pos.x + n * 0.69,
    a = t.pos.z + r * 0.69,
    o = blockedAt(e, i, t.pos.y + STEP_UP, a, 1.2);
  if (!o) return null;
  let s = o.max.y,
    c = s - t.pos.y;
  return c <= STEP_UP || c > 2.1 || blockedAt(e, i, s + 0.001, a, HEIGHTS.crouch) || blockedAt(e, t.pos.x, t.pos.y + c, t.pos.z, HEIGHTS.crouch) ? null : vec(i, s + 0.002, a);
}
function moveActor(e, t, n, r) {
  let i = { landed: 0, jumped: false, step: false },
    a = n.buttons & ~t.prevButtons;
  if (((t.yaw = n.yaw), (t.pitch = clamp(n.pitch, -1.5, 1.5)), t.mantle)) {
    let e = t.mantle;
    e.t += r;
    let n = clamp(e.t / e.dur, 0, 1),
      a = Math.min(1, n * 1.6),
      o = clamp((n - 0.4) / 0.6, 0, 1);
    return (
      (t.pos = vec(lerp(e.from.x, e.to.x, o), lerp(e.from.y, e.to.y, a), lerp(e.from.z, e.to.z, o))),
      (t.vel = vec()),
      n >= 1 && ((t.mantle = null), (t.onGround = true), (t.fallFrom = t.pos.y)),
      i
    );
  }
  let o = t.stance,
    s = Math.hypot(t.vel.x, t.vel.z);
  (a & BTN.crouch && (t.sprinting && t.onGround && s > 5.5 ? ((t.slide = 0.75), (o = 'crouch')) : (o = t.stance === 'crouch' ? 'stand' : 'crouch')),
    a & BTN.prone && (o = t.stance === 'prone' ? 'stand' : 'prone'));
  let c = !!(n.buttons & BTN.sprint) && n.mz > 0.5;
  (c && o !== 'stand' && t.slide <= 0 && a & BTN.sprint && (o = 'stand'),
    a & BTN.jump && t.stance !== 'stand' && ((o = 'stand'), (t.slide = 0)),
    o !== t.stance && (HEIGHTS[o] < HEIGHTS[t.stance] || canStand(e, t, o)) && (t.stance = o),
    (t.height = approach(t.height, HEIGHTS[t.stance], r * 4.5)));
  let l = (n.buttons & BTN.leanL ? -1 : 0) + (n.buttons & BTN.leanR ? 1 : 0);
  ((t.lean = approach(t.lean, t.sprinting ? 0 : l, r * 5)),
    (t.sprinting = c && t.stance === 'stand' && t.stamina > 0.05 && !(n.buttons & (BTN.ads | BTN.fire)) && (t.sprinting || t.stamina > 0.6)),
    (t.stamina = clamp(t.stamina + (t.sprinting ? -r : r * 0.8), 0, 5)));
  let u = t.weapons[t.cur],
    m = u ? weaponStats(u.id, u.att).mobility : 1,
    h = (t.sprinting ? RUN_SPEED : SPEEDS[t.stance]) * m;
  (t.ads > 0.5 && (h *= 0.55), n.mz < -0.1 && (h *= 0.8));
  let g = clamp(n.mx, -1, 1),
    _ = clamp(n.mz, -1, 1),
    v = Math.hypot(g, _);
  v > 1 && ((g /= v), (_ /= v));
  let y = Math.sin(t.yaw),
    x = Math.cos(t.yaw),
    S = (g * x - _ * y) * h,
    C = (-g * y - _ * x) * h;
  if (t.slide > 0) {
    t.slide -= r;
    let e = 4 + t.slide * 7,
      n = Math.hypot(t.vel.x, t.vel.z) || 1;
    ((t.vel.x = (t.vel.x / n) * e), (t.vel.z = (t.vel.z / n) * e));
  } else {
    let e = t.onGround ? 45 : 6;
    ((t.vel.x = approach(t.vel.x, S, e * r)), (t.vel.z = approach(t.vel.z, C, e * r)));
  }
  if (a & BTN.jump && t.stance === 'stand') {
    let n = ledgeAhead(e, t);
    if (n) return ((t.mantle = { from: copy(t.pos), to: n, t: 0, dur: 0.35 + (n.y - t.pos.y) * 0.18 }), i);
    t.onGround && t.stamina > 0.3 && ((t.vel.y = JUMP_SPEED), (t.onGround = false), (t.stamina -= 0.5), (i.jumped = true));
  }
  t.vel.y -= FALL_ACC * r;
  let w = copy(t.pos);
  (slideAxis(e, t, 'x', t.vel.x * r), slideAxis(e, t, 'z', t.vel.z * r));
  let T = t.pos.y + t.vel.y * r,
    D = blockedAt(e, t.pos.x, T, t.pos.z, t.height),
    O = t.onGround;
  if (((t.onGround = false), D)) (t.vel.y <= 0 && ((t.pos.y = D.max.y + 0.001), (t.onGround = true)), (t.vel.y = 0));
  else if (((t.pos.y = T), O && t.vel.y <= 0)) {
    let n = e.overlaps(t.pos.x - BODY_R, t.pos.y - STEP_UP, t.pos.z - BODY_R, t.pos.x + BODY_R, t.pos.y + 0.02, t.pos.z + BODY_R);
    n && n.max.y <= t.pos.y + 0.03 && ((t.pos.y = n.max.y + 0.001), (t.onGround = true), (t.vel.y = 0));
  }
  if (t.onGround) {
    if (!O) {
      let e = t.fallFrom - t.pos.y;
      e > 0.5 && (i.landed = e);
    }
    ((t.fallFrom = t.pos.y), (t.stepDist += Math.hypot(t.pos.x - w.x, t.pos.z - w.z)), t.stepDist > (t.sprinting ? 2.3 : 1.9) && ((t.stepDist = 0), (i.step = true)));
  } else t.fallFrom = Math.max(t.fallFrom, t.pos.y);
  return (t.pos.y < -20 && (t.health = 0), i);
}
function floorMat(e, t) {
  let n = e.overlaps(t.pos.x - 0.1, t.pos.y - 0.15, t.pos.z - 0.1, t.pos.x + 0.1, t.pos.y, t.pos.z + 0.1);
  return n ? n.mat : 'concrete';
}
const MELEE_R = 0.75;
const NavGrid = class {
  hx;
  hz;
  cell;
  w;
  h;
  y;
  constructor(e, t, n, r, i = 0.65) {
    ((this.hx = t), (this.hz = n), (this.cell = i), (this.w = Math.ceil((t * 2) / i)), (this.h = Math.ceil((n * 2) / i)), (this.y = new Float32Array(this.w * this.h).fill(NaN)));
    let a = [],
      o = (t, n, r) => !e.overlaps(t - 0.36, r + 0.5, n - 0.36, t + 0.36, r + 1.75, n + 0.36);
    for (let e of r) {
      let t = this.index(e.x, e.z);
      t >= 0 && Number.isNaN(this.y[t]) && ((this.y[t] = e.y), a.push(t));
    }
    for (let t = 0; t < a.length; t++) {
      let n = a[t],
        r = n % this.w,
        i = (n / this.w) | 0;
      for (let [t, s] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        let c = r + t,
          l = i + s;
        if (c < 0 || l < 0 || c >= this.w || l >= this.h) continue;
        let u = l * this.w + c;
        if (!Number.isNaN(this.y[u])) continue;
        let d = this.pos(u),
          f = this.y[n] + MELEE_R,
          p = e.groundAt(d.x, d.z, f);
        p === null || p < this.y[n] - 1.2 || p > f - 0.01 || !o(d.x, d.z, p) || ((this.y[u] = p), a.push(u));
      }
    }
  }
  index(e, t) {
    let n = Math.floor((e + this.hx) / this.cell),
      r = Math.floor((t + this.hz) / this.cell);
    return n < 0 || r < 0 || n >= this.w || r >= this.h ? -1 : r * this.w + n;
  }
  pos(e) {
    return vec(((e % this.w) + 0.5) * this.cell - this.hx, this.y[e] || 0, (((e / this.w) | 0) + 0.5) * this.cell - this.hz);
  }
  walkable(e) {
    return e >= 0 && !Number.isNaN(this.y[e]);
  }
  nearest(e, t = 8) {
    let n = this.index(e.x, e.z);
    if (this.walkable(n)) return n;
    for (let n = 1; n <= t; n++)
      for (let t = -n; t <= n; t++)
        for (let r = -n; r <= n; r++) {
          let n = this.index(e.x + t * this.cell, e.z + r * this.cell);
          if (this.walkable(n)) return n;
        }
    return -1;
  }
  /* Кратчайший путь (A*). Рабочие массивы одни на всю карту: новый поиск не выделяет память, а меняет номер поиска в stamp. */
  path(from, to) {
    const start = this.nearest(from), goal = this.nearest(to), W = this.w, H = this.h, Y = this.y;
    if (start < 0 || goal < 0) return [];
    const M = (this.memo ??= { from: new Int32Array(W * H), cost: new Float32Array(W * H), stamp: new Uint32Array(W * H), shut: new Uint32Array(W * H), heap: new Int32Array(W * H * 4), key: new Float32Array(W * H * 4), run: 0 });
    const { from: back, cost, stamp, shut, heap, key } = M, run = ++M.run, gx = goal % W, gz = (goal / W) | 0;
    const guess = (c) => { const dx = Math.abs((c % W) - gx), dz = Math.abs(((c / W) | 0) - gz); return dx > dz ? dx + dz * 0.414 : dz + dx * 0.414; };
    let n = 0;
    const push = (c, k) => { if (n >= heap.length) return; let i = n++; while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = c; key[i] = k; };
    const pop = () => { const top = heap[0], c = heap[--n], k = key[n]; let i = 0; for (;;) { let q = i * 2 + 1; if (q >= n) break; if (q + 1 < n && key[q + 1] < key[q]) q++; if (key[q] >= k) break; heap[i] = heap[q]; key[i] = key[q]; i = q; } heap[i] = c; key[i] = k; return top; };
    cost[start] = 0; back[start] = start; stamp[start] = run; push(start, guess(start));
    while (n) {
      const e = pop(); if (e === goal) break; if (shut[e] === run) continue; shut[e] = run;
      const x = e % W, z = (e / W) | 0;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const nx = x + dx, nz = z + dz; if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const d = nz * W + nx; if (shut[d] === run) continue; const up = Y[d] - Y[e];      // клетка непроходима — Y равен NaN, оба сравнения ложны
        if (!(up <= MELEE_R && up >= -1.2) || (dx && dz && (Number.isNaN(Y[z * W + nx]) || Number.isNaN(Y[nz * W + x])))) continue;
        const c = cost[e] + (dx && dz ? 1.414 : 1); if (stamp[d] === run && c >= cost[d]) continue;
        cost[d] = c; back[d] = e; stamp[d] = run; push(d, c + guess(d));
      }
    }
    if (stamp[goal] !== run) return [];
    const out = []; for (let e = goal; e !== start; e = back[e]) out.push(this.pos(e));
    return out.reverse();
  }
};
const LEVELS = ['Новичок', 'Боец', 'Ветеран', 'Элита'];
const LEVEL_STATS = [
  { react: 0.75, err: 0.11, turn: 3.2, fov: 0.35, view: 45, head: 0, nade: 0.01 },
  { react: 0.45, err: 0.065, turn: 5, fov: 0.2, view: 60, head: 0.1, nade: 0.04 },
  { react: 0.3, err: 0.038, turn: 7.5, fov: 0.05, view: 75, head: 0.25, nade: 0.08 },
  { react: 0.19, err: 0.02, turn: 11, fov: -0.1, view: 90, head: 0.45, nade: 0.12 },
];
const BotBrain = class {
  level;
  rng;
  path = [];
  goal = null;
  repath = 0;
  pathWait = 0;
  scan = 0;
  targetId = -1;
  seenFor = 0;
  lastSeen = null;
  lastSeenT = -10;
  errYaw = 0;
  errPitch = 0;
  burst = 0;
  pause = 0;
  strafe = 1;
  strafeT = 0;
  stuck = 0;
  lastPos = vec();
  yaw = 0;
  pitch = 0;
  cooking = 0;
  cover = null;
  aimHead = false;
  visible = false;
  self = -1;
  constructor(e, t) {
    ((this.level = e), (this.rng = new Random(t)));
  }
  reset() {
    ((this.path = []), (this.goal = null), (this.targetId = -1), (this.lastSeen = null), (this.cover = null), (this.seenFor = 0), (this.cooking = 0), (this.visible = false));
  }
  hurtBy(e, t) {
    this.visible || ((this.lastSeen = copy(e.pos)), (this.lastSeenT = t));
  }
  hear(e) {
    let t = e.actor(this.self);
    if (t && t.alive && !this.visible)
      for (let n of e.events) {
        if (n.e !== 'shot' && !(n.e === 'step' && n.loud >= 1)) continue;
        let r = e.actor(n.a);
        if (!r || !e.enemies(t, r)) continue;
        let i = n.e === 'step' ? 9 : n.att === 'suppressor' ? 10 : 42;
        dist(t.pos, r.pos) < i && e.time - this.lastSeenT > 1 && ((this.lastSeen = copy(r.pos)), (this.lastSeenT = e.time));
      }
  }
  look(e, t) {
    let n = LEVEL_STATS[this.level],
      r = eyeOf(t),
      a = dirOf(t.yaw, 0),
      s = null,
      l = 1 / 0;
    for (let d of e.actors) {
      if (!d.alive || !e.enemies(t, d)) continue;
      let f = vec(d.pos.x, d.pos.y + d.height * 0.75, d.pos.z),
        p = dist(r, f);
      if (p > n.view * (d.stance === 'prone' ? 0.5 : 1) || (dot(norm(sub(f, r)), a) < n.fov && p > 4) || (!e.world.visible(r, f) && !e.world.visible(r, eyeOf(d))) || e.smoked(r, f))
        continue;
      let m = p - (d.id === this.targetId ? 8 : 0);
      m < l && ((l = m), (s = d));
    }
    s && t.flashed < 0.8
      ? ((s.id === this.targetId && this.visible) ||
          ((this.seenFor = 0), (this.aimHead = this.rng.next() < n.head), (this.errYaw = this.rng.range(-1, 1) * n.err * 3), (this.errPitch = this.rng.range(-1, 1) * n.err * 2)),
        (this.targetId = s.id),
        (this.visible = true),
        (this.lastSeen = copy(s.pos)),
        (this.lastSeenT = e.time))
      : (this.visible = false);
  }
  objective(e, t) {
    let n = e.cfg.mode;
    if (n === 'dom') {
      let n = e.points.filter((e) => e.owner !== t.team),
        r = [...(n.length ? n : e.points)].sort((e, n) => distFlat(t.pos, e.pos) - distFlat(t.pos, n.pos)),
        i = r[t.id % 3 == 0 ? r.length - 1 : 0];
      return vec(i.pos.x + this.rng.range(-2, 2), 0, i.pos.z + this.rng.range(-2, 2));
    }
    if (n === 'bomb') {
      let n = e.bomb,
        r = e.map.sites,
        i = (e, t) => vec(e.x + this.rng.range(-t, t), 0, e.z + this.rng.range(-t, t));
      return n.state === 'planted'
        ? i(n.pos, t.team === e.attackers ? 7 : 0.8)
        : t.team === e.attackers
          ? n.state === 'dropped'
            ? copy(n.pos)
            : i(r[e.round % r.length].pos, n.carrier === t.id ? 1 : 6)
          : i(r[t.id % r.length].pos, 6);
    }
    let r = e.actors.filter((n) => n.alive && e.enemies(t, n));
    if (r.length && this.rng.next() < 0.6) {
      let e = this.rng.pick(r);
      return vec(e.pos.x + this.rng.range(-9, 9), 0, e.pos.z + this.rng.range(-9, 9));
    }
    return vec(this.rng.range(-e.map.half.x, e.map.half.x) * 0.9, 0, this.rng.range(-e.map.half.z, e.map.half.z) * 0.9);
  }
  findCover(e, t, n) {
    let r = vec(n.x, n.y + 1.5, n.z);
    for (let n = 0; n < 14; n++) {
      let n = vec(t.pos.x + this.rng.range(-7, 7), t.pos.y, t.pos.z + this.rng.range(-7, 7)),
        i = e.nav.index(n.x, n.z);
      if (!e.nav.walkable(i)) continue;
      let a = e.nav.pos(i);
      if (!e.world.visible(vec(a.x, a.y + 1.1, a.z), r)) return a;
    }
    return null;
  }
  think(e, t, n) {
    let r = LEVEL_STATS[this.level];
    ((this.self = t.id), (this.scan -= n) <= 0 && ((this.scan = 0.1 + this.rng.next() * 0.05), this.look(e, t)));
    let a = this.visible ? e.actor(this.targetId) : void 0,
      o = t.weapons[t.cur],
      s = weaponStats(o.id, o.att),
      u = 0,
      f = this.yaw,
      p = 0,
      h = 0,
      _ = 0,
      v = null,
      y =
        e.cfg.mode === 'bomb' &&
        !a &&
        ((e.bomb.state === 'carried' && e.bomb.carrier === t.id && e.map.sites.some((e) => distFlat(t.pos, e.pos) < 2.8)) ||
          (e.bomb.state === 'planted' && t.team !== e.attackers && dist(t.pos, e.bomb.pos) < 1.7));
    if (a && a.alive) {
      this.seenFor += n;
      let o = eyeOf(t),
        l = dist(t.pos, a.pos),
        d = vec(a.pos.x, a.pos.y + a.height * (this.aimHead ? 0.92 : 0.66), a.pos.z),
        v = (l / s.velocity) * 1.1;
      ((d.x += a.vel.x * v), (d.z += a.vel.z * v), (d.y += 4.9 * v * v));
      let y = anglesOf(sub(d, o)),
        x = Math.exp(-n * 2.2);
      ((this.errYaw = this.errYaw * x + this.rng.range(-1, 1) * r.err * n * 3),
        (this.errPitch = this.errPitch * x + this.rng.range(-1, 1) * r.err * n * 2),
        (f = y.yaw + this.errYaw - t.recoilYaw * (this.level / 3)),
        (p = y.pitch + this.errPitch - t.recoilPitch * (this.level / 3)),
        (this.strafeT -= n) <= 0 && ((this.strafeT = this.rng.range(0.4, 1.4)), (this.strafe = this.rng.next() < 0.5 ? -1 : 1)));
      let S = s.cls === 'sniper';
      ((h = S ? 0 : this.strafe * 0.8),
        (_ = s.cls === 'shotgun' || (l > 30 && s.cls === 'smg') ? 1 : l < 5 ? -0.5 : 0),
        l > 12 && s.cls !== 'shotgun' && (u |= BTN.ads),
        S && (u |= BTN.ads));
      let C = Math.abs(wrapAngle(f - this.yaw)) < 0.12 + 0.5 / Math.max(l, 1) && Math.abs(p - this.pitch) < 0.2,
        w = s.cls === 'shotgun' ? 18 : 120;
      if (this.seenFor > r.react && C && l < w && (!S || t.ads > 0.95)) {
        if (this.pause > 0) this.pause -= n;
        else {
          ((s.auto || !(t.prevButtons & BTN.fire)) && (u |= BTN.fire), (this.burst += n));
          let e = l < 10 ? 1.2 : l < 25 ? 0.4 : 0.18;
          s.auto && this.burst > e && ((this.burst = 0), (this.pause = this.rng.range(0.1, 0.35)));
        }
      }
      (l < 2 && (u |= BTN.melee), t.health < 45 && !this.cover && this.level > 0 && (this.cover = this.findCover(e, t, a.pos)));
    } else {
      this.seenFor = 0;
      let i = this.lastSeen && e.time - this.lastSeenT < 6 && e.cfg.mode !== 'bomb' && (e.cfg.mode !== 'dom' || dist(t.pos, this.lastSeen) < 12);
      if (y) u |= BTN.use;
      else if (i) {
        v = this.lastSeen;
        let e = dist(t.pos, this.lastSeen);
        (!this.cooking && e > 8 && e < 24 && t.nades.frag > 0 && this.rng.next() < r.nade * n && NADES[t.nadeSel] === 'frag' && (this.cooking = 0.7), e < 2.5 && (this.lastSeen = null));
      } else ((!this.goal || distFlat(t.pos, this.goal) < 1.5 || (this.repath -= n) <= 0) && ((this.goal = this.objective(e, t)), (this.path = []), (this.repath = 12)), (v = this.goal));
      o.mag < s.mag * 0.4 && o.reserve > 0 && (u |= BTN.reload);
    }
    if (
      (this.cover && ((v = this.cover), distFlat(t.pos, this.cover) < 0.8 && ((v = null), (u |= BTN.reload), t.health > 80 || e.time - t.lastHurt > 5) && (this.cover = null)),
      this.cooking > 0 &&
        this.lastSeen &&
        ((this.cooking -= n), (f = anglesOf(sub(this.lastSeen, t.pos)).yaw), (p = 0.25), this.cooking > 0 ? (u |= BTN.grenade) : (this.cooking = 0), (v = null)),
      v)
    ) {
      for (
        this.pathWait -= n, this.pathWait <= 0 && e.nav.turn !== e.time && (!this.path.length || distFlat(this.path[this.path.length - 1], v) > 4) && ((e.nav.turn = e.time), (this.path = e.nav.path(t.pos, v)), (this.pathWait = 0.5));
        this.path.length && distFlat(t.pos, this.path[0]) < 0.4;
      )
        this.path.shift();
      let r = this.path[0] ?? v,
        i = Math.atan2(-(r.x - t.pos.x), -(r.z - t.pos.z));
      if (distFlat(t.pos, r) > 0.2) {
        a || (f = i);
        let e = wrapAngle(i - this.yaw);
        ((_ = Math.cos(e)), (h = -Math.sin(e)), !a && !this.cooking && Math.abs(e) < 0.4 && this.path.length > 12 && (u |= BTN.sprint));
      } else this.goal = null;
      (distFlat(t.pos, this.lastPos) < 0.6 * n ? (this.stuck += n) : (this.stuck = 0),
        this.stuck > 0.7 && ((u |= BTN.jump), (h = this.rng.range(-1, 1))),
        this.stuck > 2 && ((this.stuck = 0), (this.goal = null), (this.path = []), (this.cover = null), (this.lastSeen = null)));
    }
    ((this.lastPos = copy(t.pos)), t.flashed > 0.8 && ((u &= ~BTN.fire), (f += this.rng.range(-1, 1))));
    let x = r.turn * n;
    return (
      (this.yaw += clamp(wrapAngle(f - this.yaw), -x, x)),
      (this.pitch += clamp(p - this.pitch, -x, x)),
      o.mag === 0 && o.reserve === 0 && t.cur === 0 && !(t.prevButtons & BTN.switch) && (u |= BTN.switch),
      { seq: 0, mx: h, mz: _, yaw: this.yaw, pitch: this.pitch, buttons: u }
    );
  }
};
const MODES = {
  tdm: { name: 'Командный бой', desc: 'Две команды. Побеждает та, что первой наберёт 50 устранений.', limit: 50, time: 600 },
  ffa: { name: 'Каждый за себя', desc: 'Все против всех до 25 устранений.', limit: 25, time: 600 },
  dom: { name: 'Захват точек', desc: 'Удерживайте точки А, Б, В. Очки идут за каждую.', limit: 200, time: 600 },
  bomb: { name: 'Подрыв', desc: 'Раунды без возрождения: заложить или обезвредить заряд. До 4 побед.', limit: 4, time: 120 },
};
const BOT_NAMES = [
  'Беркут',
  'Тайга',
  'Кедр',
  'Ветер',
  'Скала',
  'Рысь',
  'Сокол',
  'Шторм',
  'Гранит',
  'Филин',
  'Барс',
  'Полынь',
  'Иней',
  'Курай',
  'Тулпар',
  'Ястреб',
  'Корд',
  'Дым',
  'Север',
  'Арча',
];
const Match = class {
  cfg;
  map;
  world;
  nav;
  actors = [];
  bullets = [];
  grenades = [];
  smokes = [];
  events = [];
  brains = new Map();
  rng;
  time = 0;
  timeLeft;
  scores = [0, 0];
  points;
  bomb = { state: 'none', carrier: -1, pos: vec(), timer: 0, action: 0, actor: -1, site: '' };
  round = 1;
  roundEnd = 0;
  attackers = 0;
  over = false;
  winner = -1;
  authority;
  nextId = 1;
  nextBullet = 1;
  history = new Map();
  constructor(e) {
    if (
      ((this.cfg = e),
      (this.map = makeMap(e.map)),
      (this.world = new World(this.map.boxes)),
      (this.authority = e.authority ?? true),
      (this.rng = new Random(e.seed ?? 12345)),
      (this.timeLeft = MODES[e.mode].time),
      (this.points = this.map.points.map((e) => ({ name: e.name, pos: e.pos, owner: -1, progress: 0, capturer: -1 }))),
      this.authority)
    ) {
      this.nav = new NavGrid(this.world, this.map.half.x, this.map.half.z, [...this.map.spawns[0], ...this.map.spawns[1]]);
      for (let t = 0; t < e.botCount; t++) this.addBot();
    }
  }
  get teamMode() {
    return this.cfg.mode !== 'ffa';
  }
  enemies(e, t) {
    return e.id !== t.id && (!this.teamMode || e.team !== t.team);
  }
  actor(e) {
    return this.actors.find((t) => t.id === e);
  }
  teamForNew() {
    let e = [0, 0];
    for (let t of this.actors) e[t.team]++;
    return e[0] <= e[1] ? 0 : 1;
  }
  addActor(e, t, n, r = this.teamForNew()) {
    let i = {
      id: this.nextId++,
      name: e,
      team: r,
      bot: t,
      pos: vec(0, 0.01, 0),
      vel: vec(),
      yaw: 0,
      pitch: 0,
      stance: 'stand',
      height: HEIGHTS.stand,
      onGround: true,
      health: 100,
      alive: false,
      respawnIn: 0,
      lastHurt: -10,
      protect: 0,
      stamina: 5,
      sprinting: false,
      slide: 0,
      mantle: null,
      lean: 0,
      fallFrom: 0,
      weapons: [],
      cur: 0,
      loadout: n,
      cooldown: 0,
      reloading: 0,
      switching: 0,
      ads: 0,
      melee: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      bloom: 0,
      nades: { frag: 2, smoke: 1, flash: 1 },
      nadeSel: 0,
      cooking: -1,
      prevButtons: 0,
      stepDist: 0,
      flashed: 0,
      kills: 0,
      deaths: 0,
      score: 0,
      streak: 0,
      lag: 0,
    };
    return (this.actors.push(i), this.spawn(i), i);
  }
  addBot() {
    let e = new Set(this.actors.map((e) => e.name)),
      t = BOT_NAMES.find((t) => !e.has(t)) ?? `Бот ${this.nextId}`,
      n = this.rng.int(CLASSES.length),
      r = this.addActor(t, true, CLASSES[n].loadout);
    return (this.brains.set(r.id, new BotBrain(this.cfg.difficulty, this.rng.int(1e6))), r);
  }
  removeActor(e) {
    let t = this.actor(e);
    (t && this.bomb.carrier === e && ((this.bomb.state = 'dropped'), (this.bomb.pos = copy(t.pos)), (this.bomb.carrier = -1)),
      (this.actors = this.actors.filter((t) => t.id !== e)),
      this.brains.delete(e),
      this.history.delete(e));
  }
  spawnPoint(e) {
    let { spawns: t } = this.map,
      n;
    if (this.cfg.mode === 'ffa') {
      if (((n = [...t[0], ...t[1]]), this.nav))
        for (let e = 0; e < 24; e++) {
          let e = this.rng.int(this.nav.w * this.nav.h);
          this.nav.walkable(e) && n.push(this.nav.pos(e));
        }
    } else n = t[this.cfg.mode === 'bomb' && this.attackers === 1 ? 1 - e.team : e.team];
    let r = n[0],
      i = -1 / 0;
    for (let t of n) {
      let n = 60;
      for (let r of this.actors)
        if (r.alive && r.id !== e.id) {
          let i = dist(r.pos, t);
          i < 1 ? (n = -100) : this.enemies(e, r) && (n = Math.min(n, i));
        }
      let a = Math.min(n, 30) + this.rng.range(0, 12);
      a > i && ((i = a), (r = t));
    }
    return copy(r);
  }
  spawn(e) {
    ((e.pos = this.spawnPoint(e)),
      (e.pos.y += 0.02),
      (e.vel = vec()),
      (e.yaw = Math.atan2(e.pos.x * 0.15, e.pos.z)),
      (e.pitch = 0),
      (e.stance = 'stand'),
      (e.height = HEIGHTS.stand),
      (e.health = 100),
      (e.alive = true),
      (e.protect = 1.5),
      (e.stamina = 5),
      (e.slide = 0),
      (e.mantle = null),
      (e.fallFrom = e.pos.y),
      (e.weapons = [
        { id: e.loadout.primary, att: e.loadout.pAtt },
        { id: e.loadout.secondary, att: e.loadout.sAtt },
      ].map((e) => {
        let t = weaponStats(e.id, e.att);
        return { id: e.id, att: e.att, mag: t.mag, reserve: t.reserve };
      })),
      (e.cur = 0),
      (e.cooldown = e.switching = e.ads = e.melee = e.recoilPitch = e.recoilYaw = e.bloom = e.flashed = 0),
      (e.reloading = e.burst = 0),
      (e.cooking = -1),
      (e.nades = { frag: 2, smoke: 1, flash: 1 }),
      this.history.delete(e.id),
      this.brains.get(e.id)?.reset(),
      this.events.push({ e: 'spawn', a: e.id }));
  }
  step(e) {
    let t = STEP;
    if (((this.time += t), !this.over)) {
      this.timeLeft -= t;
      for (let n of this.actors) {
        if (n.bot) {
          let r = this.brains.get(n.id);
          r && n.alive && e.set(n.id, r.think(this, n, t));
        }
        if (!n.alive) {
          this.cfg.mode !== 'bomb' && (n.respawnIn -= t) <= 0 && this.spawn(n);
          continue;
        }
        let r = e.get(n.id) ?? { seq: 0, mx: 0, mz: 0, yaw: n.yaw, pitch: n.pitch, buttons: 0 };
        this.stepActor(n, r, t);
      }
      (this.recordHistory(), this.stepBullets(t), this.stepGrenades(t), this.stepSmokes(t), this.stepMode(e, t));
      for (let e of this.brains.values()) e.hear(this);
    }
  }
  stepActor(e, t, n) {
    let r = t.buttons & ~e.prevButtons,
      i = moveActor(this.world, e, t, n);
    (i.step && e.stance !== 'prone' && this.events.push({ e: 'step', a: e.id, m: floorMat(this.world, e), loud: e.sprinting ? 1 : e.stance === 'crouch' ? 0.25 : 0.6 }),
      i.landed > 0.5 &&
        (this.events.push({ e: 'step', a: e.id, m: floorMat(this.world, e), loud: 1 }), i.landed > 3.2 && this.authority && this.hurt(e, null, (i.landed - 3.2) * 28, 'fall', false, e.pos)),
      this.authority && ((e.protect = Math.max(0, e.protect - n)), e.health < 100 && this.time - e.lastHurt > 5 && (e.health = Math.min(100, e.health + 30 * n))),
      (e.flashed = Math.max(0, e.flashed - n)),
      e.alive && this.stepWeapon(e, t, r, n),
      (e.prevButtons = t.buttons));
  }
  stepWeapon(e, t, n, r) {
    let i = e.weapons[e.cur],
      a = weaponStats(i.id, i.att);
    ((e.cooldown = Math.max(0, e.cooldown - r)), (e.switching = Math.max(0, e.switching - r)), (e.melee = Math.max(0, e.melee - r)));
    let o = e.switching > 0 || e.melee > 0 || !!e.mantle,
      s = !!(t.buttons & BTN.ads) && !o && !e.sprinting && e.reloading <= 0;
    e.ads = approach(e.ads, +!!s, r / a.adsTime);
    let c = Math.exp(-r * 7);
    if (((e.recoilPitch *= c), (e.recoilYaw *= c), (e.bloom = Math.max(0, e.bloom - r * 0.09)), n & BTN.switch && !e.mantle)) {
      ((e.cur = (e.cur + 1) % e.weapons.length), (e.burst = 0), (e.switching = weaponInfo(e.weapons[e.cur].id).switchTime), (e.reloading = 0));
      return;
    }
    if ((n & BTN.nextNade && (e.nadeSel = (e.nadeSel + 1) % NADES.length), n & BTN.melee && !o)) {
      ((e.melee = 0.55), (e.reloading = 0), this.events.push({ e: 'melee', a: e.id }), this.authority && this.meleeHit(e));
      return;
    }
    let l = NADES[e.nadeSel];
    if ((n & BTN.grenade && e.cooking < 0 && e.nades[l] > 0 && !o && ((e.cooking = 0), (e.reloading = 0)), e.cooking >= 0)) {
      e.cooking += r;
      let n = l === 'frag' && e.cooking >= 3.4;
      (!(t.buttons & BTN.grenade) || n) && (this.throwNade(e, l, n ? 0.05 : Math.max(0.1, 3.5 - e.cooking)), (e.cooking = -1), (e.switching = 0.45));
      return;
    }
    if (e.reloading > 0) {
      if (((e.reloading -= r), a.perShell && n & BTN.fire && i.mag > 0)) e.reloading = 0;
      else if (e.reloading <= 0) {
        let t = a.perShell ? Math.min(1, i.reserve) : Math.min(a.mag - i.mag, i.reserve);
        ((i.mag += t), (i.reserve -= t), a.perShell && i.mag < a.mag && i.reserve > 0 && ((e.reloading = a.reload), this.events.push({ e: 'reload', a: e.id })));
      }
    }
    let u = () => {
      e.reloading > 0 || i.mag >= a.mag || i.reserve <= 0 || o || ((e.reloading = i.mag === 0 ? a.reloadEmpty : a.reload), this.events.push({ e: 'reload', a: e.id }));
    };
    (n & BTN.reload && u(),
      !(e.burst > 0 || (a.auto ? t.buttons & BTN.fire : n & BTN.fire)) || o || e.sprinting || e.cooldown > 0 || e.reloading > 0
        ? i.mag === 0 && e.reloading <= 0 && !(t.buttons & BTN.fire) && u()
        : i.mag <= 0
          ? (n & BTN.fire && this.events.push({ e: 'dry', a: e.id }), u())
          : this.fire(e));
  }
  fire(e) {
    let t = e.weapons[e.cur],
      n = weaponStats(t.id, t.att);
    (t.mag--, (e.cooldown = 60 / n.rpm), (e.protect = 0));
    if (n.burst) { e.burst = (e.burst > 0 ? e.burst : n.burst) - 1; if (!e.burst || !t.mag) { e.burst = 0; e.cooldown += n.burstGap; } }
    let r = Math.hypot(e.vel.x, e.vel.z),
      i = e.stance === 'crouch' ? 0.7 : e.stance === 'prone' ? 0.45 : 1,
      o = 1 + Math.min(r / 5, 1) * 0.8 + (e.onGround ? 0 : 2),
      s = n.spreadHip + (n.spreadAds - n.spreadHip) * e.ads;
    s = (s + e.bloom * (1 - e.ads * 0.8)) * i * (e.ads > 0.9 && e.onGround ? 1 + (o - 1) * 0.4 : o);
    let c = eyeOf(e),
      l = dirOf(e.yaw + e.recoilYaw, e.pitch + e.recoilPitch),
      d = norm(vec(-l.z, 0, l.x)),
      f = vec(d.y * l.z - d.z * l.y, d.z * l.x - d.x * l.z, d.x * l.y - d.y * l.x),
      p = [],
      m = () => {
        let e = Math.sqrt(this.rng.next()),
          t = this.rng.next() * Math.PI * 2;
        return { x: e * Math.cos(t), y: e * Math.sin(t) };
      },
      g = n.pellets > 1 ? m() : null;
    for (let e = 0; e < n.pellets; e++) {
      let e = m(),
        t = g ? g.x * s * 0.3 + e.x * n.spreadHip * 0.75 : e.x * s,
        r = g ? g.y * s * 0.3 + e.y * n.spreadHip * 0.75 : e.y * s,
        i = norm(add(l, add(mul(d, t), mul(f, r))));
      p.push(mul(i, n.velocity));
    }
    (this.events.push({ e: 'shot', a: e.id, w: t.id, att: t.att, o: c, v: p }), this.spawnBullets(e.id, t.id, t.att, c, p, e.lag, !this.authority));
    let _ = (1 - e.ads * 0.25) * i;
    ((e.recoilPitch += n.recoilUp * _ * this.rng.range(0.85, 1.15)), (e.recoilYaw += n.recoilSide * _ * this.rng.range(-1, 1)), (e.bloom = Math.min(0.06, e.bloom + n.recoilUp * 0.35)));
  }
  spawnBullets(e, t, n, r, i, a, o) {
    let s = weaponStats(t, n);
    for (let c of i) {
      let i = this.nextBullet++;
      this.bullets.push({
        id: i,
        owner: e,
        weapon: t,
        att: n,
        pos: copy(r),
        prev: copy(r),
        vel: copy(c),
        age: 0,
        travelled: 0,
        damage: s.damage,
        speed0: s.velocity,
        pen: s.penetration,
        drag: s.drag,
        tracer: n !== 'suppressor' && (s.pellets > 1 || i % 2 == 0),
        lag: a,
        dead: false,
        cosmetic: o,
      });
    }
  }
  recordHistory() {
    for (let e of this.actors) {
      let t = this.history.get(e.id);
      for (t || this.history.set(e.id, (t = [])), t.push({ t: this.time, pos: copy(e.pos), yaw: e.yaw, height: e.height }); t.length > 40; ) t.shift();
    }
  }
  targetsFor(e) {
    let t = this.actor(e.owner),
      n = [];
    for (let r of this.actors) {
      if (!r.alive || r.id === e.owner || (t && !this.enemies(t, r))) continue;
      let i = r;
      if (e.lag > 0) {
        let t = this.history.get(r.id),
          n = this.time - e.lag;
        if (t) for (let e = t.length - 1; e >= 0 && ((i = t[e]), !(t[e].t <= n)); e--);
      }
      n.push({ actor: r, pos: i.pos, yaw: i.yaw, height: i.height });
    }
    return n;
  }
  bulletCtx = null;
  stepBullets(e) {
    ((this.bulletCtx ??= {
      world: this.world,
      rng: this.rng,
      events: this.events,
      targets: (e) => this.targetsFor(e),
      damage: (e, t, n) => {
        if (e.cosmetic || !this.authority) return;
        let r = weaponInfo(e.weapon),
          i = n === 'head' ? r.headMul : n === 'limb' ? r.limbMul : 1,
          a = this.actor(e.owner) ?? null;
        this.hurt(t.actor, a, bulletDamage(e) * i, e.weapon, n === 'head', a?.pos ?? e.pos, !!e.wall);
      },
    }),
      (this.bulletCtx.events = this.events));
    for (let t of this.bullets) stepBullet(t, e, this.bulletCtx);
    this.bullets = this.bullets.filter((e) => !e.dead);
  }
  meleeHit(e) {
    let t = dirOf(e.yaw, e.pitch),
      n = eyeOf(e);
    for (let r of this.actors) {
      if (!r.alive || !this.enemies(e, r)) continue;
      let a = sub(vec(r.pos.x, r.pos.y + r.height * 0.6, r.pos.z), n);
      if (len(a) < 2.1 && dot(norm(a), t) > 0.6 && this.world.visible(n, add(n, a))) {
        this.hurt(r, e, 120, 'knife', false, e.pos);
        break;
      }
    }
  }
  hurt(e, t, n, r, i, a, wall = false) {
    !e.alive ||
      this.over ||
      e.protect > 0 ||
      ((e.health -= n),
      (e.lastHurt = this.time),
      t && t.id !== e.id
        ? (this.events.push({ e: 'hit', a: t.id, v: e.id, d: Math.round(n), head: i, from: copy(a) }), this.brains.get(e.id)?.hurtBy(t, this.time))
        : this.events.push({ e: 'hit', a: -1, v: e.id, d: Math.round(n), head: i, from: copy(a) }),
      e.health <= 0 && this.kill(e, t, r, i, wall));
  }
  kill(e, t, n, r, wall = false) {
    ((e.health = 0), (e.alive = false), (e.respawnIn = 4), e.deaths++, (e.streak = 0), (e.cooking = -1));
    let i = !t || t.id === e.id;
    if ((this.events.push({ e: 'kill', a: i ? e.id : t.id, v: e.id, w: n, head: r, wall }), !i)) {
      if ((t.kills++, t.streak++, (t.score += r ? 125 : 100), [3, 5, 10].includes(t.streak))) {
        let e = t.streak === 3 ? 'пополнил гранаты' : t.streak === 5 ? 'получил боезапас' : 'неудержим';
        if ((this.events.push({ e: 'msg', text: `${t.name}: серия ${t.streak}, ${e}` }), t.streak === 3 && ((t.nades.frag = 3), (t.nades.flash = 2)), t.streak === 5))
          for (let e of t.weapons) e.reserve = weaponStats(e.id, e.att).reserve;
      }
      this.cfg.mode === 'tdm' && this.scores[t.team]++;
    }
    this.bomb.carrier === e.id &&
      ((this.bomb.state = 'dropped'), (this.bomb.pos = copy(e.pos)), (this.bomb.carrier = -1), this.events.push({ e: 'msg', text: 'Заряд потерян', team: e.team }));
  }
  throwNade(e, t, n) {
    if (e.nades[t] <= 0 || (e.nades[t]--, this.events.push({ e: 'throw', a: e.id }), !this.authority)) return;
    let r = dirOf(e.yaw, e.pitch + 0.12),
      i = eyeOf(e),
      o = this.world.raycast(i, r, 0.6),
      s = add(i, mul(r, o ? Math.max(0, o.t - 0.15) : 0.5));
    this.grenades.push({
      id: this.nextBullet++,
      owner: e.id,
      type: t,
      pos: s,
      vel: add(mul(r, 17), mul(e.vel, 0.5)),
      fuse: t === 'frag' ? n : t === 'flash' ? 1.6 : 2,
    });
  }
  stepGrenades(e) {
    for (let t of this.grenades) {
      ((t.fuse -= e), (t.vel.y -= GRAVITY * e));
      let n = len(t.vel);
      if (n > 0.05) {
        let r = mul(t.vel, 1 / n),
          s = this.world.raycast(t.pos, r, n * e + 0.06);
        if (s) {
          let e = s.normal;
          t.pos = add(t.pos, mul(r, Math.max(0, s.t - 0.07)));
          let c = dot(t.vel, e);
          ((t.vel = mul(sub(t.vel, mul(e, 2 * c)), MATERIALS[s.box.mat].surface === 'soil' ? 0.3 : 0.45)), n > 2.5 && this.events.push({ e: 'bounce', p: copy(t.pos) }));
        } else t.pos = add(t.pos, mul(t.vel, e));
      }
      t.fuse <= 0 && this.explode(t);
    }
    this.grenades = this.grenades.filter((e) => e.fuse > 0);
  }
  explode(e) {
    if ((this.events.push({ e: 'explode', p: copy(e.pos), type: e.type }), e.type === 'smoke')) {
      this.smokes.push({ pos: copy(e.pos), age: 0, dur: 15, radius: 4 });
      return;
    }
    let t = this.actor(e.owner) ?? null,
      n = vec(e.pos.x, e.pos.y + 0.25, e.pos.z);
    for (let r of this.actors) {
      if (!r.alive) continue;
      let a = vec(r.pos.x, r.pos.y + r.height * 0.6, r.pos.z),
        s = eyeOf(r),
        l = dist(n, a),
        f = this.world.visible(n, a) || this.world.visible(n, s);
      if (e.type === 'frag') {
        if (l > 8 || !f || (t && t.id !== r.id && !this.enemies(t, r))) continue;
        let e = l < 2 ? 140 : 140 * (1 - (l - 2) / 6);
        this.hurt(r, t, e * (r.stance === 'prone' ? 0.65 : 1), 'frag', false, n);
      } else if (l < 18 && f) {
        let e = dot(dirOf(r.yaw, r.pitch), norm(sub(n, s)));
        r.flashed = Math.max(r.flashed, clamp((1 - l / 18) * (e > 0.3 ? 4.5 : 1.4), 0, 4));
      }
    }
  }
  stepSmokes(e) {
    for (let t of this.smokes) t.age += e;
    this.smokes = this.smokes.filter((e) => e.age < e.dur);
  }
  smoked(e, t) {
    let n = sub(t, e),
      r = dot(n, n) || 1;
    for (let t of this.smokes) if (!(t.age < 1.2) && dist(add(e, mul(n, clamp(dot(sub(t.pos, e), n) / r, 0, 1))), t.pos) < t.radius * 0.85) return true;
    return false;
  }
  stepMode(e, t) {
    let n = this.cfg.mode,
      r = MODES[n].limit;
    if (n === 'ffa') {
      let e = [...this.actors].sort((e, t) => t.kills - e.kills)[0];
      e && (e.kills >= r || this.timeLeft <= 0) && this.finish(e.id);
    } else
      (n === 'dom' && this.stepPoints(t),
        n === 'bomb'
          ? this.stepBomb(e, t)
          : (this.scores[0] >= r || this.scores[1] >= r || this.timeLeft <= 0) && this.finish(this.scores[0] === this.scores[1] ? -1 : this.scores[0] > this.scores[1] ? 0 : 1));
  }
  finish(e) {
    ((this.over = true), (this.winner = e));
  }
  stepPoints(e) {
    for (let t of this.points) {
      let n = [0, 0];
      for (let e of this.actors) e.alive && Math.hypot(e.pos.x - t.pos.x, e.pos.z - t.pos.z) < 3.5 && e.pos.y < 2.5 && n[e.team]++;
      let r = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : -1;
      if (r >= 0 && r !== t.owner) {
        if ((t.capturer !== r && ((t.capturer = r), (t.progress = 0)), (t.progress += (e / 6) * Math.min(n[r], 3)), t.progress >= 1)) {
          ((t.owner = r), (t.progress = 0), (t.capturer = -1), this.events.push({ e: 'msg', text: `Точка ${t.name} захвачена`, team: r }));
          for (let e of this.actors) e.alive && e.team === r && dist(e.pos, t.pos) < 4 && (e.score += 150);
        }
      } else !n[0] && !n[1] && (t.progress = Math.max(0, t.progress - e / 8));
      t.owner >= 0 && (this.scores[t.owner] += e * 0.34);
    }
  }
  newRound() {
    (this.round++,
      (this.roundEnd = 0),
      this.round === 4 && (this.attackers = 1 - this.attackers),
      (this.bomb = { state: 'none', carrier: -1, pos: vec(), timer: 0, action: 0, actor: -1, site: '' }),
      (this.timeLeft = MODES.bomb.time),
      (this.grenades = []),
      (this.smokes = []),
      (this.bullets = []));
    for (let e of this.actors) e.alive = false;
    for (let e of this.actors) this.spawn(e);
  }
  endRound(e, t) {
    (this.scores[e]++, (this.roundEnd = 4), this.events.push({ e: 'msg', text: `${t}. Раунд за ${e === 0 ? 'Альфой' : 'Браво'}` }), this.scores[e] >= MODES.bomb.limit && this.finish(e));
  }
  stepBomb(e, t) {
    if (this.roundEnd > 0) {
      (this.roundEnd -= t) <= 0 && this.newRound();
      return;
    }
    let n = this.bomb,
      r = this.attackers,
      i = 1 - r,
      a = (e) => this.actors.filter((t) => t.alive && t.team === e),
      o = (e) => this.actors.some((t) => t.team === e);
    if (n.state === 'none') {
      let e = a(r);
      e.length && ((n.carrier = (e.find((e) => !e.bot) ?? this.rng.pick(e)).id), (n.state = 'carried'));
    }
    if (n.state === 'dropped') {
      for (let e of a(r))
        if (dist(e.pos, n.pos) < 1.4) {
          ((n.state = 'carried'), (n.carrier = e.id), this.events.push({ e: 'msg', text: 'Заряд подобран', team: r }));
          break;
        }
    }
    if (n.state === 'carried') {
      let r = this.actor(n.carrier);
      r && (n.pos = copy(r.pos));
      let i = r && this.map.sites.find((e) => Math.hypot(r.pos.x - e.pos.x, r.pos.z - e.pos.z) < 3.5);
      r && r.alive && i && (e.get(r.id)?.buttons ?? 0) & BTN.use
        ? ((n.actor = r.id),
          (n.action += t / 4),
          n.action >= 1 &&
            ((n.state = 'planted'),
            (n.site = i.name),
            (n.timer = 40),
            (n.action = 0),
            (n.carrier = -1),
            (r.score += 200),
            this.events.push({ e: 'msg', text: `Заряд заложен на точке ${i.name}` })))
        : (n.action = 0);
    } else if (n.state === 'planted') {
      n.timer -= t;
      let s = a(i).find((t) => dist(t.pos, n.pos) < 2 && (e.get(t.id)?.buttons ?? 0) & BTN.use);
      if (s) {
        if (((n.actor = s.id), (n.action += t / 5), n.action >= 1)) {
          ((s.score += 200), this.endRound(i, 'Заряд обезврежен'));
          return;
        }
      } else n.action = 0;
      if (n.timer <= 0) {
        this.events.push({ e: 'explode', p: copy(n.pos), type: 'frag' });
        for (let e of this.actors) e.alive && dist(e.pos, n.pos) < 12 && ((e.protect = 0), this.hurt(e, null, 200, 'frag', false, n.pos));
        this.endRound(r, 'Заряд взорван');
        return;
      }
      o(i) && !a(i).length && this.endRound(r, 'Защитники уничтожены');
      return;
    }
    o(r) && !a(r).length ? this.endRound(i, 'Атакующие уничтожены') : o(i) && !a(i).length ? this.endRound(r, 'Защитники уничтожены') : this.timeLeft <= 0 && this.endRound(i, 'Время вышло');
  }
  drain() {
    let e = this.events;
    return ((this.events = []), e);
  }
};
const LocalSession = class {
  online = false;
  ping = 0;
  match;
  myId;
  constructor(e, t, n) {
    ((this.match = new Match({ ...e, botCount: 0 })), (this.myId = this.match.addActor(t, false, n, 0).id));
    for (let t = 0; t < e.botCount; t++) this.match.addBot();
  }
  me() {
    return this.match.actor(this.myId) ?? null;
  }
  tick(e) {
    return (this.match.step(new Map([[this.myId, e]])), this.match.drain());
  }
  close() {}
};
