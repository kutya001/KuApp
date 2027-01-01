'use strict';
/* Повтор убийства: последние секунды боя пишутся по кругу 30 раз в секунду, после гибели показываются глазами того, кто убил.
 * Бой при этом идёт дальше, возрождение не задерживается. Ячейки памяти одни и те же: в бою ничего не выделяется. */
const Replay = class {
  static SIZE = 150;                                                   // 5 секунд по 30 снимков
  static BEFORE = 3.2;
  static AFTER = 0.45;
  frames = Array.from({ length: Replay.SIZE }, () => ({ t: -1, n: 0, list: [], bullets: [] }));
  head = 0;
  odd = 0;
  log = [];
  now = null;                                                          // идущий повтор: { killer, name, weapon, head, wall, from, to, at }
  wait = null;
  reset() {
    for (const f of this.frames) f.t = -1;
    this.log.length = 0;
    this.now = this.wait = null;
  }
  static copy(a, s) {
    s.pos ??= { x: 0, y: 0, z: 0 }; s.vel ??= { x: 0, y: 0, z: 0 }; s.weapons ??= [];
    s.pos.x = a.pos.x; s.pos.y = a.pos.y; s.pos.z = a.pos.z; s.vel.x = a.vel.x; s.vel.y = a.vel.y; s.vel.z = a.vel.z;
    for (const k of Replay.FIELDS) s[k] = a[k];
    s.weapons.length = a.weapons.length;
    for (let i = 0; i < a.weapons.length; i++) { const w = a.weapons[i], q = (s.weapons[i] ??= {}); q.id = w.id; q.att = w.att; q.mag = w.mag; q.reserve = w.reserve; }
    return s;
  }
  static FIELDS = ['id', 'name', 'team', 'bot', 'alive', 'yaw', 'pitch', 'stance', 'height', 'onGround', 'health', 'sprinting', 'slide', 'mantle', 'lean', 'cur', 'reloading', 'switching', 'ads', 'melee', 'recoilPitch', 'recoilYaw', 'bloom', 'cooking', 'nadeSel', 'flashed'];
  /** Каждый шаг расчёта: события всегда, снимок — через шаг. */
  record(m, events) {
    for (const e of events) if (e.e === 'shot' || e.e === 'impact' || e.e === 'explode' || e.e === 'ricochet' || e.e === 'reload') this.log.push({ t: m.time, e });
    while (this.log.length && this.log[0].t < m.time - 5.5) this.log.shift();
    if ((this.odd ^= 1)) return;
    const f = this.frames[this.head];
    this.head = (this.head + 1) % Replay.SIZE;
    f.t = m.time; f.n = m.actors.length;
    for (let i = 0; i < f.n; i++) f.list[i] = Replay.copy(m.actors[i], f.list[i] ?? {});
    f.bullets = m.bullets.length ? m.bullets.map((b) => ({ pos: { ...b.pos }, vel: { ...b.vel }, tracer: b.tracer, travelled: b.travelled })) : [];
  }
  ordered() {
    return [...this.frames.slice(this.head), ...this.frames.slice(0, this.head)].filter((f) => f.t >= 0);
  }
  /** Гибель игрока. Начало — не раньше, чем убийца появился на карте; конец — не позже его собственной гибели. */
  start(m, kill, victim) {
    this.now = null;
    if (kill.a === kill.v) return false;                               // упал, подорвался сам
    const live = (f) => f.list.slice(0, f.n).find((s) => s.id === kill.a)?.alive;
    const all = this.ordered().filter((f) => f.t >= m.time - Replay.BEFORE);
    let end = all.length - 1;
    while (end >= 0 && !live(all[end])) end--;
    let from = end;
    while (from > 0 && live(all[from - 1])) from--;
    if (end < 0 || all[end].t - all[from].t < 0.5) return false;
    const a = m.actor(kill.a);
    this.now = { killer: kill.a, victim: victim.id, name: a?.name ?? '', team: a?.team ?? -1, weapon: kill.w, head: kill.head, wall: kill.wall, at: all[from].t, to: end < all.length - 1 ? all[end].t : m.time + Replay.AFTER, seen: 0, next: all[from].t, far: a ? dist(a.pos, victim.pos) : 0 };
    return true;
  }
  stop() {
    this.now = null;
  }
  /** Двигает повтор на шаг; возвращает события этого отрезка — для картинки и звука. */
  step(dt) {
    const n = this.now;
    if (!n) return [];
    const was = n.at;
    n.at += dt; n.seen += dt;
    if (n.at >= n.to) { this.now = null; return []; }
    return this.log.filter((x) => x.t > was && x.t <= n.at).map((x) => x.e);
  }
  /** Состояние боя на момент повтора, сглаженное между двумя снимками. */
  state(ahead = 0) {
    const n = this.now;
    if (!n) return null;
    const t = n.at + ahead;
    let a = null, b = null;
    for (const f of this.frames) { if (f.t < 0) continue; if (f.t <= t && (!a || f.t > a.t)) a = f; if (f.t > t && (!b || f.t < b.t)) b = f; }
    a ??= b;
    if (!a) return null;
    b ??= a;
    const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0, mix = (x, y) => x + (y - x) * k;
    const actors = a.list.slice(0, a.n).map((s) => {
      const q = b.list.slice(0, b.n).find((z) => z.id === s.id);
      if (!q || q.alive !== s.alive || dist(q.pos, s.pos) > 2) return s;
      const o = { ...s, pos: { x: mix(s.pos.x, q.pos.x), y: mix(s.pos.y, q.pos.y), z: mix(s.pos.z, q.pos.z) } };
      for (const f of ['pitch', 'height', 'lean', 'ads', 'recoilPitch', 'recoilYaw', 'bloom']) o[f] = mix(s[f], q[f]);
      o.yaw = s.yaw + wrapAngle(q.yaw - s.yaw) * k;
      return o;
    });
    const me = actors.find((s) => s.id === n.killer);
    return me?.alive ? { me: { ...me, health: 100, flashed: 0 }, actors, bullets: a.bullets } : null;
  }
};
