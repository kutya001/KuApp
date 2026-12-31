'use strict';
/* Выше облаков, правила без рисования. Поле шириной W без стен: вышел за край — появился с другой стороны; y — вверх, 5 единиц = 1 м высоты.
 * S: { seed, t, x, y — копыта, vx, vy, dir, cam — нижний край видимого, top — наибольшая высота, hops, stand — номер последней опоры,
 *   flowers, gust — запас порывов, charm — есть ли тумар, fly — сколько ещё лететь на змее, dizzy — сколько кружится голова, safe — неуязвим,
 *   n — сколько ступеней создано, last — последняя ступень пути, plats, items, foes, dead: '' | 'fall' | 'storm', ev }
 * Опора: { k, x, y, w, t: 'rock' | 'crumb' | 'move' | 'felt' | 'ice', amp, per, ph, hit — когда тронули (−1 — нет), main — ступень пути }
 * Помощники: 'flower' эдельвейс, 'kite' змей, 'charm' тумар. Опасности: 'storm' грозовая туча (бьёт только пока светится), 'whirl' снежный вихрь (сбивает, но не губит). */
const Sky = (() => {
  const W = 100, METER = 5, G = 260, HOP = 125, APEX = HOP * HOP / 2 / G, R = 4, LOOK = 70;                      // притяжение, скорость толчка, высота обычного прыжка (30), половина ширины копыт, запас вида под козлёнком
  const ACC = 430, VMAX = 108, DRAG = ACC / VMAX, FELT = .62, CAP = 215;                                        // разгон вбок и сопротивление воздуха (отсюда предел скорости); упругость войлока; предел отскока
  const MELT = 1.5, FALL = .12, FLY = 1.7, KITE = 165, NEED = 5, GUSTS = 3, CYCLE = 3.2, LIT = 1.1, BACK = 4;    // лёд тает, осыпь держит, полёт на змее и его скорость, цветов на порыв, предел порывов, туча: полный круг и сколько из него светится; через сколько осыпь и лёд снова целы — сорвался назад, путь не пропал
  const ZONES = [[0, 'Предгорья'], [150, 'Ельник'], [350, 'Перевал'], [600, 'Ледники'], [900, 'Облака'], [1300, 'Звёзды']];
  const mix = (a, b, k) => a + (b - a) * k, lim = (v, a, b) => Math.max(a, Math.min(b, v)), mod = x => (x % W + W) % W, gap = (a, b) => mod(a - b + W / 2) - W / 2;      // gap — кратчайшее расстояние с учётом перехода через край
  const zone = m => { let i = ZONES.length - 1; while (m < ZONES[i][0]) i--; return i; }, hard = y => lim(y / METER / 1100, 0, 1);
  const px = (p, t) => p.amp ? mod(p.x + Math.sin(p.ph + t * 6.2832 / p.per) * p.amp) : p.x, wide = (p, t) => p.t === 'ice' && p.hit >= 0 && t - p.hit < BACK ? p.w * (1 - .75 * Math.min(1, (t - p.hit) / MELT)) : p.w;
  const gone = (p, t) => p.hit >= 0 && t - p.hit < BACK && t - p.hit > (p.t === 'crumb' ? FALL : p.t === 'ice' ? MELT : 1e9), lit = (f, t) => (t + f.ph) % CYCLE > CYCLE - LIT;

  /** Ступень номер k: от прежней до неё всегда можно допрыгнуть обычным прыжком. Рядом — запасные опоры, цветы, помощники и опасности. Своя случайность у каждой ступени: продолженная партия видит те же горы. */
  function grow(S, rnd) {
    const k = S.n++, r = rnd(S.seed + k * 7919), a = S.last, h = hard(a.y), z = zone(a.y / METER), any = (l) => l[r.int(l.length)];
    const y = a.y + mix(14, 20, h) + r() * mix(4, 5, h), w = mix(24, 14.5, h) + r() * 4, q = r();
    const kinds = [['rock'], ['rock', 'crumb'], ['rock', 'move', 'crumb'], ['rock', 'ice', 'move', 'ice'], ['move', 'ice', 'crumb', 'rock'], ['move', 'crumb', 'ice', 'rock']][z];
    const make = (x, y, w, t, main) => ({ k, x, y, w, t, amp: t === 'move' ? mix(9, 20, r()) * mix(.7, 1, h) : 0, per: mix(5.2, 3.4, h) + r(), ph: r() * 6.28, hit: -1, main });
    const p = make(0, y, w, k > 3 && q < mix(.35, .8, h) ? any(a.amp ? kinds.filter(t => t !== 'move').concat('rock') : kinds) : k > 5 && q > .93 ? 'felt' : 'rock', true), air = (HOP + Math.sqrt(HOP * HOP - 2 * G * (y - a.y))) / G;
    const far = Math.min(W / 2, VMAX * (air - .3) + w / 2 - p.amp - (a.amp || 0)), dir = r() < .5 ? -1 : 1, x = p.x = mod(a.x + dir * lim(mix(10, 24, r()) * mix(.9, 1.6, h) + (r() - .5) * 8, 4, far)); S.plats.push(p);      // дальше, чем успевает самый нерасторопный прыжок, ступень не ставим; две едущие подряд — тоже
    const side = mod(x + 50 + (r() - .5) * 24), extra = r(); if (extra < mix(.75, .22, h)) S.plats.push(make(side, y + (r() - .5) * 8, w * .9, r() < .12 && k > 5 ? 'felt' : any(kinds), false));
    const it = r(); if (it < .34) S.items.push({ t: 'flower', x: p.x, y: y + 9 }); else if (it < .5) for (let i = 0; i < 3; i++) S.items.push({ t: 'flower', x: mod(a.x + gap(x, a.x) * (.25 + i * .25)), y: mix(a.y, y, .5) + 14 + (i === 1 ? 4 : 0) }); else if (k > 14 && it > .972) S.items.push({ t: 'kite', x: side, y: y + 11 }); else if (k > 8 && it > .952) S.items.push({ t: 'charm', x: side, y: y + 11 });
    if (k > 24 && r() < mix(.08, .3, h)) { const off = mod(a.x + gap(x, a.x) / 2 + 50 + (r() - .5) * 10); if (z >= 4 || r() < .4) S.foes.push({ t: 'storm', x: off, y: y - 4, amp: 0, per: 1, ph: r() * CYCLE, r: 7.5 }); else S.foes.push({ t: 'whirl', x: off, y: y - 2, amp: mix(6, 14, r()), per: 4 + r() * 2, ph: r() * 6.28, r: 5.5 }); }      // опасность — напротив ступеней, а не на пути
    S.last = { x, y, amp: p.amp };
  }
  function fill(S, rnd) { while (S.last.y < S.cam + 330) grow(S, rnd); }
  function make(seed, rnd) {
    const S = { seed, t: 0, x: 50, y: 0, vx: 0, vy: HOP, dir: 1, cam: -12, top: 0, hops: 0, stand: -1, flowers: 0, gust: 1, charm: false, fly: 0, dizzy: 0, safe: 0, n: 0, last: { x: 50, y: 0 }, plats: [], items: [], foes: [], dead: '', ev: [] };
    S.plats.push({ k: -1, x: 50, y: 0, w: W * 2, t: 'rock', amp: 0, per: 1, ph: 0, hit: -1, main: true }); fill(S, rnd); return S;
  }
  const clone = S => ({ ...S, plats: S.plats.map(p => ({ ...p })), items: S.items.slice(), foes: S.foes, ev: [] }), metres = S => Math.floor(S.top / METER);
  /** Порыв: ещё один толчок прямо в воздухе. */
  function gust(S) { if (S.dead || S.gust < 1 || S.fly > 0 || S.vy > HOP * .8) return false; S.gust--; S.vy = HOP; S.dizzy = 0; S.ev.push({ k: 'gust' }); return true; }
  /** Отскок от опоры. Толчок ногами всегда один; войлок добавляет часть скорости падения — упал с большей высоты, взлетел выше. */
  function land(S, p) {
    const v = -S.vy; S.vy = p.t === 'felt' ? Math.min(CAP, HOP + FELT * v) : HOP; if ((p.hit < 0 || S.t - p.hit >= BACK) && (p.t === 'ice' || p.t === 'crumb')) p.hit = S.t; if (p.amp) S.vx += Math.cos(p.ph + S.t * 6.2832 / p.per) * p.amp * 6.2832 / p.per * .35;      // едущая опора увлекает за собой
    S.hops++; S.stand = Math.max(S.stand, p.k); S.y = p.y; S.ev.push({ k: 'hop', p, v });
  }
  /** Падение вниз или гроза: тумар спасает один раз. */
  function lose(S, why) { if (S.charm) { S.charm = false; S.vy = CAP; S.y = Math.max(S.y, S.cam); S.safe = 1.4; S.dizzy = 0; S.ev.push({ k: 'saved' }); } else { S.dead = why; S.ev.push({ k: 'dead' }); } }
  /** Шаг. c — куда ведут козлёнка: −1…1. */
  function step(S, dt, c, rnd) {
    if (S.dead) return; S.t += dt; S.safe = Math.max(0, S.safe - dt); S.dizzy = Math.max(0, S.dizzy - dt); c = lim(c || 0, -1, 1) * (S.dizzy ? .25 : 1); if (Math.abs(c) > .15) S.dir = c > 0 ? 1 : -1;
    S.vx += (c * ACC - S.vx * DRAG) * dt; S.x = mod(S.x + S.vx * dt); const was = S.y;
    if (S.fly > 0) { S.fly -= dt; S.vy += (KITE - S.vy) * Math.min(1, dt * 7); if (S.fly <= 0) { S.fly = 0; S.vy = HOP; S.safe = .6; } } else S.vy -= G * dt; S.y += S.vy * dt;
    if (S.vy < 0) { let best = null; for (const p of S.plats) if (p.y <= was && p.y >= S.y && !gone(p, S.t) && Math.abs(gap(S.x, px(p, S.t))) < wide(p, S.t) / 2 + R * .6 && (!best || p.y > best.y)) best = p; if (best) land(S, best); }
    for (let i = S.items.length - 1; i >= 0; i--) { const q = S.items[i]; if (Math.abs(q.y - S.y - 5) > 9 || Math.abs(gap(S.x, q.x)) > 8) continue; S.items.splice(i, 1); if (q.t === 'flower') { if (++S.flowers % NEED === 0 && S.gust < GUSTS) S.gust++; } else if (q.t === 'kite') { S.fly = FLY; S.dizzy = 0; } else S.charm = true; S.ev.push({ k: 'take', q }); }
    if (!S.fly && !S.safe) for (const f of S.foes) {
      const dx = gap(S.x, px(f, S.t)), dy = S.y + 5 - f.y; if (dx * dx + dy * dy > (f.r + 3) ** 2) continue;
      if (f.t === 'whirl') { S.vx = (dx < 0 ? -1 : 1) * VMAX; S.vy = Math.min(S.vy, 40); S.dizzy = .5; S.safe = .8; S.ev.push({ k: 'whirl', f }); } else if (lit(f, S.t)) { S.ev.push({ k: 'zap', f }); lose(S, 'storm'); if (S.dead) return; } break;
    }
    S.top = Math.max(S.top, S.y); S.cam = Math.max(S.cam, S.y - LOOK);
    if (S.y < S.cam - 9) { lose(S, 'fall'); if (S.dead) return; }
    if (S.last.y < S.cam + 300) { fill(S, rnd); const low = S.cam - 30; S.plats = S.plats.filter(p => p.y > low); S.items = S.items.filter(p => p.y > low); S.foes = S.foes.filter(p => p.y > low); }
  }
  /** Проверка сохранённой партии. */
  function load(s, rnd) {
    const num = (o, l) => o && typeof o === 'object' && l.every(k => Number.isFinite(o[k])), list = (l, types, keys, max) => Array.isArray(l) && l.length <= max && l.every(o => num(o, keys) && types.includes(o.t));
    if (!num(s, ['seed', 't', 'x', 'y', 'vx', 'vy', 'cam', 'top', 'hops', 'stand', 'flowers', 'gust', 'fly', 'n']) || !num(s.last, ['x', 'y']) || !list(s.plats, ['rock', 'crumb', 'move', 'felt', 'ice'], ['k', 'x', 'y', 'w', 'amp', 'per', 'ph', 'hit'], 200) || !s.plats.length || !list(s.items, ['flower', 'kite', 'charm'], ['x', 'y'], 200) || !list(s.foes, ['storm', 'whirl'], ['x', 'y', 'amp', 'per', 'ph', 'r'], 100) || s.y < s.cam - 9 || s.y > s.last.y || s.last.y > s.cam + 600 || s.top > 1e6) throw new Error('Испорченная партия');
    const S = { ...make(0, rnd), ...s, x: mod(s.x), vx: lim(s.vx, -200, 200), vy: lim(s.vy, -400, CAP), gust: lim(s.gust | 0, 0, GUSTS), charm: s.charm === true, fly: lim(s.fly, 0, FLY), dir: s.dir < 0 ? -1 : 1, dizzy: 0, safe: 1, last: { ...s.last }, dead: '', ev: [] }; for (const k of ['plats', 'items', 'foes']) S[k] = s[k].map(o => ({ ...o })); return S;
  }
  return { W, METER, G, HOP, APEX, R, LOOK, VMAX, CAP, FELT, MELT, FALL, FLY, NEED, GUSTS, CYCLE, LIT, BACK, ZONES, zone, hard, gap, mod, px, wide, gone, lit, make, clone, metres, gust, step, fill, load };
})();
