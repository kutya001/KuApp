'use strict';
/* Намаз-тренажёр: по 33 точкам тела (MediaPipe Pose) — какая сейчас поза. Без экрана и камеры, поэтому проверяется в Node.
 * Кадр: { t — мс, pts: 33 × { x, y, z, v } }, x и y — доли НЕзеркального кадра, aspect = ширина / высота.
 * Позы: stand | bow | sujud | sit | salamR | salamL | none. Право и лево — стороны самого человека.
 * Внутри все длины — в высотах кадра: x и z умножены на aspect, иначе углы в вертикальном кадре врут. */
globalThis.NamazPose = (() => {
  const RAD = 180 / Math.PI, N = 33, VIEWS = ['front', 'side'], POSES = ['stand', 'bow', 'sujud', 'sit'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), fin = x => typeof x === 'number' && Number.isFinite(x), wrap = a => ((a + 540) % 360 + 360) % 360 - 180;
  /** Плавный порог: 0 ниже c−w, 1 выше c+w, посередине 0,5. dn — наоборот. */
  const up = (x, c, w) => clamp((x - c + w) / (2 * w), 0, 1), dn = (x, c, w) => 1 - up(x, c, w);
  const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 : 0; };
  const PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
  /** Пропорции обычного тела в длинах туловища (плечо — таз): пока нет калибровки. */
  const BODY = { legs: 1.7, wide: 0.76, neck: 0.36 };
  /** Середины порогов. Пробные поклон, саджда и сидя сдвигают их под человека и место телефона. */
  const TH = {
    front: { bow: 40, tr: 0.7, sit: 0.41, head: 0.2, lean: 45 },          // наклон по глубине, видимая длина корпуса, высота таза сидя, высота головы в саджде
    side: { bow: 46, bowMax: 122, sit: 0.41, knee: 90, head: 0.5, lean: 34 }          // наклон корпуса в поклоне от и до, высота таза и угол колена сидя, голова над коленом
  };
  const HINT = {
    none: 'Вас не видно. Встаньте перед камерой в полный рост.', close: 'Слишком близко. Отодвиньте телефон или отойдите на шаг.', far: 'Слишком далеко. Поставьте телефон ближе.',
    head: 'Голова не попадает в кадр. Отодвиньте телефон или наклоните его вверх.', feet: 'Не видно ног. Отодвиньте телефон или наклоните его вниз.', edge: 'Вы у края кадра. Встаньте ближе к середине.',
    tilt: 'Телефон стоит криво. Поставьте его ровно.', pitch: 'Телефон сильно наклонён вперёд или назад. Поставьте его прямее.', dark: 'Плохо видно. Добавьте света и уберите лишнее из кадра.',
    room: 'Впереди мало места для саджды. Отодвиньте телефон или отступите назад.', low: 'Голова уходит за край кадра. Отодвиньте телефон подальше.'
  };

  /* ── Точки ── */
  const good = pts => Array.isArray(pts) && pts.length >= N && pts.slice(0, N).every(p => p && fin(p.x) && fin(p.y));
  /** Зеркальный кадр → обычный: меняем стороны и у координат, и у названий точек. */
  function unmirror(pts) { const out = pts.slice(0, N).map(p => ({ ...p, x: 1 - p.x })); for (const [a, b] of PAIRS) [out[a], out[b]] = [out[b], out[a]]; return out; }
  /** Насколько точке можно верить: за краем кадра модель только догадывается. */
  const trust = p => { const v = fin(p.v) ? clamp(p.v, 0, 1) : 1, o = Math.max(0, -p.x, p.x - 1, -p.y, p.y - 1); return o > 0 ? v * clamp(1 - o * 8, 0.05, 1) * 0.6 : v; };
  /** Длины в высотах кадра, наклон телефона (roll) убран поворотом вокруг середины. */
  function space(pts, aspect, roll = 0) {
    const c = Math.cos(roll / RAD), s = Math.sin(roll / RAD);
    return pts.slice(0, N).map(p => { const x = (p.x - 0.5) * aspect, y = p.y - 0.5; return { x: x * c + y * s, y: y * c - x * s, z: (fin(p.z) ? p.z : 0) * aspect, q: trust(p) }; });
  }
  function joint(P, a, b) { const A = P[a], B = P[b], wa = A.q * A.q + 1e-4, wb = B.q * B.q + 1e-4, s = wa + wb, m = k => (A[k] * wa + B[k] * wb) / s; return { x: m('x'), y: m('y'), z: m('z'), q: Math.max(A.q, B.q) }; }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), corner = (a, b, c) => { const u = Math.atan2(a.y - b.y, a.x - b.x), w = Math.atan2(c.y - b.y, c.x - b.x); return Math.abs(wrap((u - w) * RAD)); };
  function skeleton(P) {
    const J = { sh: joint(P, 11, 12), hip: joint(P, 23, 24), knee: joint(P, 25, 26), ank: joint(P, 27, 28), wr: joint(P, 15, 16) }, ears = joint(P, 7, 8), nose = P[0], wn = nose.q + 0.01, we = ears.q + 0.01;
    J.head = { x: (nose.x * wn + ears.x * we) / (wn + we), y: (nose.y * wn + ears.y * we) / (wn + we), z: nose.z, q: Math.max(nose.q, ears.q) };
    J.T = Math.max(1e-3, dist(J.sh, J.hip)); J.W = Math.abs(P[11].x - P[12].x); J.H = Math.abs(P[23].x - P[24].x);
    return J;
  }
  /** Поворот головы к камере: 0 — лицом, + к правому плечу человека, ±90 — в профиль, больше 90 — от камеры. Нос впереди ушей на 0,11 м, между ушами 0,15 м. */
  const headVec = P => [((P[7].x + P[8].x) / 2 - P[0].x) / 0.11, (P[7].x - P[8].x) / 0.15], headYaw = P => { const [a, b] = headVec(P); return Math.atan2(a, b) * RAD; };
  /** Ширина плеч и таза к длине корпуса: около 0,7 — спереди, около нуля — сбоку. */
  const width = J => (J.W + J.H * 1.6) / 2 / J.T;

  /* ── Мерка: как человек стоит ── */
  function refOf(P, J, view) {
    return { T: J.T, L: Math.max(1e-3, J.ank.y - J.hip.y), W: Math.max(1e-3, J.W), N: J.sh.y - J.head.y, sh: J.sh.y, hip: J.hip.y, head: J.head.y, floor: J.ank.y, lean: clamp(Math.atan2(J.hip.z - J.sh.z, J.T) * RAD, -30, 30), yaw: headYaw(P), view };
  }
  /** Мерки нет — прикидываем по самому кадру: спереди по ширине плеч, сбоку по длине корпуса. */
  function guess(J, view) {
    const T = view === 'front' ? Math.max(J.W / BODY.wide, 1e-3) : J.T, floor = J.ank.y, hip = floor - T * BODY.legs, sh = hip - T;
    return { T, L: T * BODY.legs, W: T * BODY.wide, N: T * BODY.neck, sh, hip, head: sh - T * BODY.neck, floor, lean: 0, yaw: null, view, rough: true };
  }

  /* ── Признаки ── */
  function measure(P, J, R, view) {
    const S = view === 'side' ? Math.max(J.T, R.rough ? 0 : R.T * 0.75) : R.T, floor = J.ank.q >= 0.5 || R.rough ? J.ank.y : R.floor;
    const s = clamp(J.W / R.W, 0.8, 2), tr = (J.hip.y - J.sh.y) / (R.T * s), deep = (J.hip.z - J.sh.z) / (R.T * s);
    const f = {
      hh: (floor - J.hip.y) / R.L,          // высота таза: стоя 1, на стуле 0,5, сидя 0,1–0,3
      kh: (J.ank.y - J.knee.y) / R.L,          // колено над стопой: на полу около нуля
      th: (J.knee.y - J.hip.y) / Math.max(0.02, J.ank.y - J.knee.y),          // бедро к голени по высоте: стоя 1, на стуле около нуля
      wh: (floor - J.wr.y) / R.L, wq: J.wr.q,          // кисти: в поклоне у колен, у пола — что-то поднимает
      knee: corner(J.hip, J.knee, J.ank), hip: corner(J.sh, J.hip, J.knee),
      hk: (J.knee.y - J.head.y) / S,          // голова над коленом
      hp: (J.hip.y - J.head.y) / R.T,          // голова над тазом
      hd: (R.floor - J.head.y) / Math.max(1e-3, R.floor - R.head),          // высота головы: стоя 1, у пола 0
      tr, yaw: headYaw(P), rough: R.rough ? 1 : 0
    };
    f.trunk = view === 'side' ? Math.atan2(Math.abs(J.sh.x - J.hip.x), J.hip.y - J.sh.y) * RAD : clamp(Math.atan2(deep, tr) * RAD - R.lean, -60, 180);
    return f;
  }

  /* ── Оценка поз: наименьшее из условий, от 0 до 1 ── */
  function scores(f, t, view, J) {
    const legs = J.knee.q >= 0.3 && J.ank.q >= 0.3, folded = legs ? dn(f.kh, 0.3, 0.08) : 1, hands = f.wq >= 0.5 ? up(f.wh, 0.16, 0.08) : 1, high = up(f.hh, 0.7, 0.1);
    if (view === 'side') return {
      stand: Math.min(dn(f.trunk, 25, 7), legs ? up(f.knee, 149, 9) : 0.7, high),
      bow: Math.min(up(f.trunk, t.bow, 9), dn(f.trunk, t.bowMax, 8), legs ? up(f.knee, 141, 9) : 0.7, high, hands),
      sujud: Math.min(up(f.trunk, 82, 9), dn(f.hk, t.head, 0.15), legs ? dn(f.knee, 135, 10) : 0.8, dn(f.hh, 0.8, 0.1)),
      sit: Math.min(dn(f.trunk, t.lean, 9), legs ? dn(f.knee, t.knee, 13) : 0.7, dn(f.hh, t.sit, 0.07), folded)
    };
    const bent = Math.max(dn(f.tr, t.tr, 0.1), Math.min(up(f.trunk, t.bow, 8), dn(f.tr, 1.05, 0.1)));
    const tall = legs ? up(f.th, 0.55, 0.12) : 1;
    return {
      stand: Math.min(1 - bent, tall, up(f.tr, 0.66, 0.1), high, up(f.hp, 0.85, 0.15)),
      bow: Math.min(bent, tall, high, up(f.hd, t.head + 0.06, 0.06), hands),
      sujud: Math.min(dn(f.hd, t.head, 0.08), dn(f.hp, 0.2, 0.18), dn(f.tr, 0.58, 0.13), dn(f.hh, 0.88, 0.1), folded),
      sit: Math.min(dn(f.hh, t.sit, 0.07), up(f.tr, 0.62, 0.12), up(f.hp, 0.75, 0.15), dn(f.trunk, t.lean, 10), f.rough ? 1 : dn(f.hd, 0.62, 0.06), folded)
    };
  }
  /** Каким точкам нужно верить, чтобы назвать позу: в саджде и сидя ноги законно не видны. */
  const NEED = { stand: ['sh', 'hip', 'knee'], bow: ['sh', 'hip'], sujud: ['sh', 'head'], sit: ['sh', 'head', 'hip'] };

  /** Куда повёрнута голова относительно тела; + вправо. Сбоку перёд тела показывают колени (сидя они впереди таза), стоя — нос. */
  function turn(f, P, J, R, view) {
    const ahead = Math.abs(J.knee.x - J.hip.x) > J.T * 0.3 ? J.knee.x - J.hip.x : P[0].x - (P[7].x + P[8].x) / 2, own = fin(R.yaw) ? R.yaw : null, prof = ahead < 0 ? 90 : -90;
    const base = view === 'side' ? own !== null && Math.abs(wrap(own - prof)) < 35 ? own : prof : own !== null && Math.abs(own) < 60 ? own : 0;          // в мерке человек смотрел прямо: от этого и считаем
    return wrap(f.yaw - base);
  }
  /** Салям: насколько голова повёрнута. Отвернулся от камеры — нос и ухо модель дорисовывает наугад, поэтому уверенность низкая (away). */
  function salam(rel, f, P, view, prev) {
    const a = Math.abs(rel), side = rel > 0 ? 'salamR' : 'salamL', away = Math.abs(f.yaw) > 100, face = Math.max(P[0].q, Math.min(P[7].q, P[8].q));
    return { pose: side, away, score: a > 150 ? 0 : Math.min(1, up(a, view === 'side' ? 38 : 36, 8) + (prev === side ? 0.25 : 0)), sure: away ? 0.45 : clamp(0.4 + face * 0.6, 0.4, 1) };
  }

  /* ── Всё ли тело в кадре ── */
  function look(pts, J, res) {
    const out = ids => ids.every(i => { const p = pts[i]; return p.x < 0.005 || p.x > 0.995 || p.y < 0.005 || p.y > 0.995; }), bad = ids => out(ids) || Math.max(...ids.map(i => trust(pts[i]))) < 0.3;
    const miss = Object.entries({ head: [0, 7, 8], shoulders: [11, 12], hips: [23, 24], knees: [25, 26], feet: [27, 28] }).filter(([, ids]) => bad(ids)).map(([k]) => k), ids = [0, 11, 12, 23, 24, 25, 26, 27, 28], X = ids.map(i => pts[i].x), Y = ids.map(i => pts[i].y), top = Math.min(...Y), low = Math.max(...Y), known = res && res.pose !== 'none' && res.conf >= 0.5;
    let code = '';
    if (known) { if (/sujud|bow/.test(res.pose) && out([0, 7, 8])) code = 'low'; else if (res.pose === 'stand' && low - top < 0.3) code = 'far'; }
    else if (miss.length >= 5) code = 'none';
    else if (top < 0.005 && low > 0.995 || miss.includes('head') && miss.includes('feet')) code = 'close';
    else if (Math.min(...X) < 0 || Math.max(...X) > 1) code = 'edge'; else if (miss.includes('feet')) code = 'feet'; else if (miss.includes('head')) code = 'head'; else if (miss.length) code = 'dark';
    else if (low - top < 0.3 && J.hip.y - J.sh.y > J.T * 0.8 && J.ank.y - J.hip.y > J.T) code = 'far';
    return { ok: known || !miss.length && !code, miss, hint: HINT[code] || '', code };
  }
  const empty = view => ({ pose: 'none', conf: 0, view: view === 'side' ? 'side' : 'front', angles: { trunk: null, hip: null, knee: null, yaw: null }, scores: { stand: 0, bow: 0, sujud: 0, sit: 0 }, body: { ok: false, miss: ['head', 'shoulders', 'hips', 'knees', 'feet'], hint: HINT.none, code: 'none' }, weak: false, f: null });

  const calOf = (calib, view, aspect) => { const c = calib?.[view]; return c?.stand && ['T', 'L', 'W', 'N', 'sh', 'hip', 'head', 'floor', 'lean'].every(k => fin(c.stand[k])) && c.stand.T > 0 && c.stand.L > 0 && c.stand.W > 0 && Math.abs(Math.log(aspect / (c.aspect || aspect))) < 0.1 ? c : null; };      // телефон повернули — прежняя мерка не годится
  function viewOf(J, calib, aspect) { const F = calOf(calib, 'front', aspect), S = calOf(calib, 'side', aspect); return width(J) > (F && !S ? 0.36 : S && !F ? 0.45 : 0.4) ? 'front' : 'side'; }

  /** Один кадр без памяти. opts: aspect, view, calib, salam, mirror, prev — прежняя поза (ей небольшая поблажка), ref — живая мерка, yaw — сглаженный поворот головы. */
  function classify(raw, opts = {}) {
    const { calib = null, prev = 'none' } = opts, aspect = opts.aspect > 0 ? +opts.aspect : 1, asked = VIEWS.includes(opts.view) ? opts.view : '';
    if (!good(raw)) return empty(asked);
    const pts = opts.mirror ? unmirror(raw) : raw;
    let P = space(pts, aspect), J = skeleton(P); const view = asked || viewOf(J, calib, aspect), cal = calOf(calib, view, aspect);
    if (cal?.roll) { P = space(pts, aspect, cal.roll); J = skeleton(P); }
    const R = opts.ref || cal?.stand || guess(J, view), f = Object.assign(measure(P, J, R, view), fin(opts.yaw) ? { yaw: opts.yaw } : null), t = { ...TH[view], ...Object.fromEntries(Object.entries(cal?.th || {}).filter(([, v]) => fin(v))) }, sc = scores(f, t, view, J), base = /^salam/.test(prev) ? 'sit' : prev, rel = turn(f, P, J, R, view);
    const rank = POSES.map(p => [p, sc[p] + (p === base && sc[p] > 0 ? 0.14 : 0)]).sort((a, b) => b[1] - a[1]), [best, top] = rank[0], q = Math.min(...NEED[best].map(k => J[k].q));
    let pose = 'none', conf = 0, weak = false;
    if (top >= 0.5 && J.sh.q >= 0.2 && q >= 0.12) {
      pose = best; conf = clamp(sc[best] * (0.7 + 0.3 * clamp((sc[best] - rank[1][1]) / 0.4, 0, 1)) * (0.55 + 0.45 * clamp(q / 0.5, 0, 1)), 0.05, 1);
      if (pose === 'sit' && opts.salam) { const s = salam(rel, f, P, view, prev); if (s.score >= 0.5) { pose = s.pose; weak = s.away; conf = Math.min(conf, s.score) * s.sure; } }
    }
    const res = { pose, conf, view, angles: { trunk: f.trunk, hip: f.hip, knee: f.knee, yaw: rel }, scores: sc, weak, f, ref: refOf(P, J, view), width: width(J) };
    res.body = look(pts, J, weak ? { pose, conf: 1 } : res); if (pose === 'none' && best === 'sujud' && top >= 0.5) Object.assign(res.body, { code: 'low', hint: HINT.low }); return res;
  }

  /* ── Сглаживание по времени: чем быстрее движение, тем меньше запаздывание ── */
  function smoother() {
    let last = null, at = 0;
    return {
      reset() { last = null; },
      push(pts, t, aspect) {
        const dt = t - at, val = (p, k) => fin(p[k]) ? p[k] : k === 'v' ? 1 : 0; at = t;
        if (!last || dt > 600 || dt < 0) return last = pts.slice(0, N).map(p => ({ x: p.x, y: p.y, z: val(p, 'z'), v: val(p, 'v') }));
        return last = last.map((o, i) => {
          const p = pts[i], v = val(p, 'v'), far = Math.hypot((p.x - o.x) * aspect, p.y - o.y), speed = far / Math.max(dt, 30) * 1000; if (far > 0.08 + dt * 0.0015 && !o.jump) return { ...o, jump: true };          // одиночный скачок точки пропускаем, второй подряд — уже движение
          const a = 1 - Math.exp(-dt / (clamp(150 / (1 + speed * 1.5), 45, 150) * (v < 0.3 ? 2 : 1))), b = 1 - Math.exp(-dt / 200);
          return { x: o.x + (p.x - o.x) * a, y: o.y + (p.y - o.y) * a, z: o.z + (val(p, 'z') - o.z) * b, v: o.v + (v - o.v) * a };
        });
      }
    };
  }

  /* ── Калибровка ── */
  const WHY = {
    few: 'Мало кадров. Постойте на месте ещё несколько секунд.', move: 'Вы двигались. Замрите на три секунды.', first: 'Сначала откалибруйте положение стоя.', stand: 'Не похоже, что вы стоите прямо. Встаньте в полный рост, ноги прямые.',
    bow: 'Поклон не распознан. Наклонитесь ниже, ноги прямые, руки на коленях.', sujud: 'Саджда не распознана. Опустите голову к полу и проверьте, что она в кадре.', sit: 'Положение сидя не распознано. Сядьте на пятки, спина прямая.', kind: 'Неизвестное положение.'
  };
  /** Серединный кадр: выбросы отдельных кадров не мешают. */
  const middle = list => Array.from({ length: N }, (_, i) => Object.fromEntries(['x', 'y', 'z', 'v'].map(k => [k, median(list.map(p => fin(p[i][k]) ? p[i][k] : k === 'v' ? 1 : 0))])));
  /** kind: stand — основа, bow | sujud | sit — пробные позы. opts: aspect, view, mirror, now — какой вид идёт сейчас. */
  function calibration(calib, kind, frames, opts = {}) {
    const aspect = opts.aspect > 0 ? opts.aspect : 1, no = code => ({ ok: false, why: WHY[code] || HINT[code], code, calib }); if (!POSES.includes(kind)) return no('kind');
    const all = Array.isArray(frames) ? frames : [], seen = all.filter(f => good(f?.pts)), list = seen.map(f => opts.mirror ? unmirror(f.pts) : f.pts); if (all.length && seen.length < all.length / 2) return no('none'); if (list.length < 6 || seen.at(-1).t - seen[0].t < 700) return no('few');
    const pts = middle(list), J = skeleton(space(pts, aspect)), sway = list.map(p => (p[11].y + p[12].y) / 2), mid = median(sway); if (median(sway.map(y => Math.abs(y - mid))) > Math.max(J.T, 0.2) * 0.1) return no('move');
    const view = VIEWS.includes(opts.view) ? opts.view : kind === 'stand' ? width(J) > 0.4 ? 'front' : 'side' : calib?.[opts.now] ? opts.now : viewOf(J, calib, aspect), next = v => ({ v: 1, front: null, side: null, ...calib, [view]: v });
    if (kind === 'stand') {
      const body = look(pts, J, null); if (!body.ok) return no(body.code || 'dark');
      const lean = (a, b) => Math.atan2(b.x - a.x, a.y - b.y) * RAD, roll = lean(J.ank, J.sh); if (Math.abs(roll) > 14) return no(Math.abs(lean(J.ank, J.hip) - roll) < 12 ? 'tilt' : 'stand');
      const P = space(pts, aspect, roll), K = skeleton(P), R = refOf(P, K, view), ratio = R.L / R.T; if (corner(K.hip, K.knee, K.ank) < 148 || ratio < 0.9) return no('stand'); if (ratio < 1.15 || ratio > 2.9) return no('pitch');
      const space0 = pts[0].x < (pts[7].x + pts[8].x) / 2 ? J.ank.x + aspect / 2 : aspect / 2 - J.ank.x;          // сколько места впереди человека, если он стоит боком
      /* пробные позы прежней мерки годятся, если телефон и человек почти на том же месте */
      const old = calOf(calib, view, aspect), near = (a, b, d) => Math.abs(Math.log(a / b)) < d, keep = old && near(old.stand.T, R.T, 0.15) && near(old.stand.L / old.stand.T, ratio, 0.1) && Math.abs(old.stand.floor - R.floor) < R.T * 0.4 ? old : { th: {} };
      return { ok: true, why: '', warn: view === 'side' && space0 < (R.floor - R.head) * 0.72 ? HINT.room : '', view, calib: next({ ...keep, aspect, roll, stand: R }) };
    }
    const cal = calOf(calib, view, aspect); if (!cal) return no('first');
    const r = classify(pts, { aspect, view, calib: { ...calib, [view]: { ...cal, th: {} } } }), f = r.f, th = { ...cal.th }, side = view === 'side';
    /* проба принимается шире обычного порога: она и нужна, чтобы порог сдвинуть */
    const fits = { bow: f.hh > 0.65 && (side ? f.trunk > 33 && f.trunk < 125 && f.knee > 130 : f.hd > 0.2 && (f.trunk > 24 || f.tr < 0.8)), sujud: r.body.code !== 'low' && (side ? f.trunk > 70 && f.hk < 0.75 && f.knee < 145 : f.hd < 0.38 && f.hp < 0.45), sit: f.hh < 0.5 && (side ? f.trunk < 42 && f.knee < 110 : f.hp > 0.6 && f.tr > 0.5) };
    if (!fits[kind]) return no(/^(?:none|low)$/.test(r.body.code) ? r.body.code : kind);
    if (kind === 'bow') { if (side) { th.bow = clamp(f.trunk * 0.6, 28, 50); th.bowMax = clamp(f.trunk + 25, 118, 130); } else { th.bow = clamp(f.trunk * 0.55, 20, 46); th.tr = clamp((1 + f.tr) / 2, 0.55, 0.82); } }
    if (kind === 'sit') { th.sit = clamp((f.hh + 0.53) / 2, 0.32, 0.45); if (side) { th.knee = clamp((f.knee + 120) / 2, 75, 100); th.lean = clamp(f.trunk + 20, 30, 45); } }
    if (kind === 'sujud') th.head = side ? clamp((f.hk + 1) / 2, 0.3, 0.65) : clamp((f.hd + (cal.bow?.hd ?? 0.5)) / 2, 0.08, 0.28);
    return { ok: true, why: '', warn: '', view, calib: next({ ...cal, th, [kind]: { trunk: f.trunk, knee: f.knee, hh: f.hh, hd: f.hd, hk: f.hk, tr: f.tr } }) };
  }

  /* ── Поток кадров ── */
  function create(o = {}) {
    let calib = o.calib || null, want = VIEWS.includes(o.view) ? o.view : 'auto', hold = clamp(o.hold || 650, 300, 1500), view = '', turnAt = 0, pose = 'none', since = 0, cand = 'none', candAt = 0, hits = 0, alt = '', altAt = 0, altN = 0, lastHit = 0, head = null, prevT = null, aspect = 1, mirror = !!o.mirror, out = null, live = {};
    const sm = smoother(), reset = () => { sm.reset(); view = ''; turnAt = 0; pose = cand = 'none'; hits = 0; alt = ''; head = null; prevT = null; live = {}; out = null; };
    /** Вид меняем, только когда человек прямо стоит или сидит, и не сразу: в поклоне и саджде ширина обманчива. */
    function pickView(r, t) {
      if (want !== 'auto') return view = want; if (!view) return view = r.view;
      const turned = view === 'front' ? r.width < 0.3 : r.width > 0.5, straight = /^(?:stand|sit|none)$/.test(pose) && Math.abs(r.f.tr) > 0.5 && r.ref.sh < r.ref.hip && (view === 'front' ? true : r.f.trunk < 35) && r.pose !== 'bow' && r.pose !== 'sujud';
      if (!straight || !turned) { turnAt = 0; return view; }
      if (!turnAt) turnAt = t; else if (t - turnAt >= 1000) { view = view === 'front' ? 'side' : 'front'; turnAt = 0; live = {}; } return view;
    }
    /** Живая мерка: человек отступил на шаг или калибровки не было — медленно подстраиваемся, пока он точно стоит. */
    function adapt(r, dt) {
      if (pose !== 'stand' || r.pose !== 'stand' || r.conf < 0.7 || r.body.miss.length || r.f.tr < 0.85 || r.f.trunk > 20) return;
      const now = r.ref, was = live[r.view] || calOf(calib, r.view, aspect)?.stand; if (!was) { live[r.view] = now; return; }
      const a = 1 - Math.exp(-dt / 2500), next = { ...was }; for (const k of ['T', 'L', 'W', 'N', 'sh', 'hip', 'head', 'floor']) next[k] = was[k] + (now[k] - was[k]) * a; live[r.view] = next;
    }
    /** → pose — поза после удержания, raw и conf — что в этом кадре и насколько уверенно, held — сколько мс держится pose, cand и ready 0..1 — какая поза набирает время, weak — салям от камеры, сторона надёжна, а сам поворот — нет. */
    function push(frame, opt = {}) {
      const t = fin(frame?.t) ? frame.t : 0, was = prevT; if (out && t === was) return out;
      const asp = opt.aspect > 0 ? +opt.aspect : aspect; if (Math.abs(Math.log(asp / aspect)) > 0.05) { sm.reset(); live = {}; } aspect = asp; if (opt.mirror !== undefined) mirror = !!opt.mirror;
      const gap = was === null ? 0 : t - was; if (gap < 0 || gap > 1200) { sm.reset(); cand = 'none'; hits = 0; alt = ''; pose = 'none'; since = candAt = lastHit = t; } prevT = t;          // долгий разрыв — что было между кадрами, неизвестно
      const ok = good(frame?.pts);
      const pts = ok ? sm.push(mirror ? unmirror(frame.pts) : frame.pts, t, aspect) : null;
      if (pts) { const h = headVec(pts), a = head && gap < 600 ? 1 - Math.exp(-gap / 250) : 1; head = head ? head.map((x, i) => x + (h[i] - x) * a) : h; }          // лицо мелкое и дрожит сильнее тела — голову сглаживаем отдельно
      const base = { aspect, calib, salam: !!opt.salam, prev: pose, yaw: pts ? Math.atan2(...head) * RAD : null }, now = want !== 'auto' ? want : view;
      let r = classify(pts, { ...base, view: now, ref: live[now] });
      if (ok) { const v = pickView(r, t); if (v !== r.view) r = classify(pts, { ...base, view: v, ref: live[v] }); } else if (now) r.view = now;
      adapt(r, Math.max(0, gap));
      /* удержание: поза должна продержаться hold мс. Кандидата сменяет другая поза, увиденная дважды подряд, или «не видно» дольше 250 мс: сбойные кадры отсчёт не сбрасывают */
      const raw = r.pose; if (raw === cand) { hits++; alt = ''; lastHit = t; }
      else { if (raw !== alt) { alt = raw; altAt = t; altN = 0; } if (++altN > 1 && raw !== 'none' || cand === 'none' || cand === pose || t - lastHit > 250) { cand = raw; candAt = altAt; hits = altN; alt = ''; lastHit = t; } }
      const need = (cand === 'none' ? 700 : hold) * (r.weak ? 1.2 : 1); if (cand !== pose && raw === cand && hits >= 3 && t - candAt >= need) { pose = cand; since = t; }
      return out = { pose, raw, conf: r.conf, view: r.view, angles: r.angles, body: r.body, held: Math.max(0, t - since), cand, ready: cand === pose ? 1 : clamp((t - candAt) / need, 0, 1), weak: r.weak, scores: r.scores, f: r.f, pts, calibrated: !!calOf(calib, r.view, aspect) };
    }
    return {
      push, reset,
      calibrate(kind, frames, opt = {}) { const r = calibration(calib, kind, frames, { aspect: opt.aspect || frames?.find?.(f => f?.aspect)?.aspect || aspect, view: opt.view || (want === 'auto' ? '' : want), mirror, now: view }); if (r.ok) { calib = r.calib; live = {}; if (want === 'auto') { view = r.view; turnAt = 0; } } return r; },
      setView(v) { want = VIEWS.includes(v) ? v : 'auto'; view = ''; turnAt = 0; }, setHold(ms) { hold = clamp(+ms || 650, 300, 1500); }, setCalib(c) { calib = c || null; live = {}; }, calib: () => calib
    };
  }
  return { create, classify, unmirror, HINT, WHY, POSES };
})();
if (typeof module !== 'undefined') module.exports = globalThis.NamazPose;
