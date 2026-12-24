'use strict';
/* ═══════════════════════════════════════════════════════════════
 * БАСКЕТБОЛ — ядро: физика мяча, кольцо, щит, сетка, пол, препятствия.
 * Вид сбоку. Единицы — метры и секунды, ось y — вверх, пол — y = 0,
 * центр кольца — x = 0 (стрелок слева, щит справа).
 * Шаг физики фиксированный (1/240 с) + подшаги по скорости (за подшаг мяч
 * смещается не больше чем на 2,5 см) → результат одинаков на 60/120/144 Гц,
 * мяч не «проскакивает» сквозь дужку и щит на любой скорости.
 * ═════════════════════════════════════════════════════════════ */
const BB = (function () {
  'use strict';
  const TAU = Math.PI * 2;

  /* ── Константы ── (мяч и кольцо в 1,25 раза крупнее настоящих — чтобы читались на телефоне;
     соотношение «кольцо : мяч» как у настоящих, ≈ 1,9) */
  const P = {
    dt: 1 / 240,          // фиксированный шаг физики, с
    maxMove: 0.025,       // наибольшее смещение мяча за подшаг, м
    g: 9.81,
    drag: 0.025,          // сопротивление воздуха k: a = −k·|v−w|·(v−w), w — ветер
    R: 0.15,              // радиус мяча
    rimIn: 0.285,         // внутренний радиус кольца
    rimT: 0.02,           // радиус «трубки» дужки
    A: 0.305,             // от центра кольца до центра дужки (rimIn + rimT)
    rimH: 3.05,           // высота кольца
    boardGap: 0.19,       // от внутреннего края кольца до лицевой стороны щита
    boardT: 0.06,         // толщина щита
    boardBelow: 0.2,      // щит ниже кольца
    boardAbove: 0.95,     // щит выше кольца
    netLen: 0.5,          // длина сетки
    netBot: 0.17,         // полуширина нижнего края сетки (больше R — мяч проходит сквозь)
    netDragX: 7, netDragY: 3,   // «вязкость» сетки, 1/с
    eRim: 0.55, muRim: 0.3,
    eBoard: 0.65, muBoard: 0.2,
    eFloor: 0.78, muFloor: 0.5, rollDrag: 0.6,
    eObs: 0.5, muObs: 0.3,
    eNet: 0.05, muNet: 0.6,
    restV: 0.35,          // медленнее — удар без отскока (мяч успокаивается, а не дрожит)
    releaseH: 2.2,        // высота выпуска мяча
    releaseDX: 0.12,      // мяч чуть впереди стрелка
    vmin: 4.0, vmax: 11.5,      // скорость выпуска при силе 0 и 100 %
    angMin: 5, angMax: 87,      // допустимый угол броска, °
    spin: 12.5,           // обратное вращение при броске, рад/с (≈ 2 об/с)
    stuckT: 1.0,          // мяч почти не движется дольше — «застрял»
    maxT: 10,             // бросок длится не дольше, с
    afterT: 1.4           // после результата мяч ещё летает/катается столько (для красоты)
  };
  P.boardX = P.rimIn + P.boardGap;          // лицевая сторона щита от центра кольца

  // Скорость выпуска по силе p ∈ [0;1]: v² растёт линейно → дальность ~ пропорциональна оттяжке
  const speedOf = p => Math.sqrt(P.vmin * P.vmin + Math.max(0, Math.min(1, p)) * (P.vmax * P.vmax - P.vmin * P.vmin));
  const powerOf = v => Math.max(0, Math.min(1, (v * v - P.vmin * P.vmin) / (P.vmax * P.vmax - P.vmin * P.vmin)));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ── Движение по синусоиде ──
   * m = { kind: 'h' | 'v' | 'orbit', amp, ampY?, period, phase? (доля периода) } */
  function motionAt(m, t, o) {
    if (!m || !m.kind || m.kind === 'none' || !(m.period > 0)) { o.dx = 0; o.dy = 0; o.vx = 0; o.vy = 0; return o; }
    const w = TAU / m.period, a = w * t + (m.phase || 0) * TAU;
    const s = Math.sin(a), c = Math.cos(a);
    if (m.kind === 'h') { o.dx = m.amp * s; o.dy = 0; o.vx = m.amp * w * c; o.vy = 0; }
    else if (m.kind === 'v') { o.dx = 0; o.dy = m.amp * s; o.vx = 0; o.vy = m.amp * w * c; }
    else {
      const ax = m.amp, ay = m.ampY != null ? m.ampY : m.amp;
      o.dx = ax * s; o.dy = ay * c; o.vx = ax * w * c; o.vy = -ay * w * s;
    }
    return o;
  }

  /* ── Сцена ──
   * def = { spot: расстояние от центра кольца до стрелка (м), hoop: { y?, motion? }, wind: м/с (+ к кольцу),
   *         obs: [{ x, y (центр; x — от центра кольца), w, h, motion? }] } */
  function makeScene(def) {
    def = def || {};
    const hoopDef = def.hoop || {};
    const sc = {
      spot: -(def.spot != null ? +def.spot : 4.2),          // x стрелка
      hy0: hoopDef.y != null ? +hoopDef.y : P.rimH,
      hx0: 0,
      hMotion: hoopDef.motion || null,
      wind: +def.wind || 0,
      obs: (def.obs || []).map(o => ({ x0: +o.x, y0: +o.y, w: +o.w, h: +o.h, motion: o.motion || null, x: +o.x, y: +o.y, vx: 0, vy: 0 }))
    };
    // границы: слева — далеко за стрелком, справа — за щитом
    const ampX = sc.hMotion && (sc.hMotion.kind === 'h' || sc.hMotion.kind === 'orbit') ? sc.hMotion.amp : 0;
    sc.left = sc.spot - 3.5;
    sc.right = P.boardX + P.boardT + ampX + 1.5;
    return sc;
  }

  /* ── Мир: мячи в полёте, кольцо, препятствия; один вызов step() = один шаг 1/240 с ── */
  class World {
    constructor(def) {
      this.t = 0; this.steps = 0;
      this.balls = []; this.events = [];
      this.H = { x: 0, y: P.rimH, vx: 0, vy: 0 };     // кольцо сейчас (центр, скорость)
      this._m = { dx: 0, dy: 0, vx: 0, vy: 0 };
      this.setScene(def);
    }
    setScene(def) {
      this.sc = makeScene(def);
      this.def = def;
      this.place(this.t);
    }
    get wind() { return this.sc.wind; }
    set wind(v) { this.sc.wind = +v || 0; }
    // кольцо и препятствия на момент t
    place(t) {
      const sc = this.sc, m = motionAt(sc.hMotion, t, this._m);
      this.H.x = sc.hx0 + m.dx; this.H.y = sc.hy0 + m.dy; this.H.vx = m.vx; this.H.vy = m.vy;
      for (const o of sc.obs) {
        const q = motionAt(o.motion, t, this._m);
        o.x = o.x0 + q.dx; o.y = o.y0 + q.dy; o.vx = q.vx; o.vy = q.vy;
      }
    }
    hoopAt(t, out) {
      const m = motionAt(this.sc.hMotion, t, this._m);
      out = out || {};
      out.x = this.sc.hx0 + m.dx; out.y = this.sc.hy0 + m.dy; out.vx = m.vx; out.vy = m.vy;
      return out;
    }
    releasePoint() { return { x: this.sc.spot + P.releaseDX, y: P.releaseH }; }

    // Бросок из точки стрелка: угол в градусах (0 — вправо, 90 — вверх), сила 0…1
    launch(angleDeg, power, extra) {
      const a = clamp(+angleDeg || 0, P.angMin, P.angMax) * Math.PI / 180;
      const v = speedOf(power), rp = this.releasePoint();
      return this.launchRaw(rp.x, rp.y, v * Math.cos(a), v * Math.sin(a), P.spin, extra);
    }
    // Мяч с произвольными положением и скоростью (для тестов и особых случаев)
    launchRaw(x, y, vx, vy, w, extra) {
      const b = {
        id: ++World.seq, x, y, vx, vy, w: w || 0, a: 0, px: x, py: y,
        t: 0, rim: 0, board: 0, net: 0, obs: 0, floor: 0, scored: false, fromBelow: false,
        result: null, reason: '', clean: false, bank: false, slow: 0, after: 0, done: false,
        ax: x, ay: y, still: 0,
        x0: x, y0: y, wind: this.sc.wind
      };
      if (extra) Object.assign(b, extra);
      this.balls.push(b);
      this.events.push({ type: 'launch', ball: b, x, y });
      return b;
    }

    // Один шаг мира
    step() {
      const t0 = this.t;
      for (const b of this.balls) if (!b.done) stepBall(this, b, t0);
      this.t = (++this.steps) * P.dt;             // время — из счётчика шагов (без накопления ошибки)
      this.place(this.t);
      if (this.balls.length > 12 || this.balls.some(b => b.done)) this.balls = this.balls.filter(b => !b.done);
    }
    takeEvents() { const e = this.events; this.events = []; return e; }

    /* Подсказка траектории: тот же расчёт полёта, что у настоящего мяча, до первого касания чего-либо
     * (дужка, щит, сетка, препятствие, пол) или до пересечения плоскости кольца.
     * Возвращает { pts: [x0,y0,x1,y1,…] (каждый 2-й шаг), end: { x, y, kind, t } } */
    predict(angleDeg, power, maxTime) {
      const a = clamp(+angleDeg || 0, P.angMin, P.angMax) * Math.PI / 180;
      const v = speedOf(power), rp = this.releasePoint();
      const b = { x: rp.x, y: rp.y, vx: v * Math.cos(a), vy: v * Math.sin(a), w: P.spin };
      const pts = [b.x, b.y];
      const H = { x: 0, y: 0, vx: 0, vy: 0 }, Hp = this.hoopAt(this.t, {});
      const obs = this.sc.obs.map(o => Object.assign({}, o)), mm = { dx: 0, dy: 0, vx: 0, vy: 0 };
      const T = Math.min(P.maxT, maxTime || 4);
      let t = this.t, steps = 0, end = null;
      outer:
      while (t - this.t < T) {
        const n = subN(b), h = P.dt / n;
        for (let i = 0; i < n; i++) {
          // время конца подшага — как в stepBall
          this.hoopAt(this.t + steps * P.dt + (i + 1) * h, H);
          for (const o of obs) { const q = motionAt(o.motion, this.t + steps * P.dt + (i + 1) * h, mm); o.x = o.x0 + q.dx; o.y = o.y0 + q.dy; }
          const px = b.x, py = b.y;
          integrate(b, h, this.sc.wind);
          const k = probe(b, H, obs);
          if (k) { end = { x: b.x, y: b.y, kind: k, t: this.t + steps * P.dt + (i + 1) * h }; break outer; }
          // пересечение плоскости кольца сверху вниз между дужками
          const rp0 = py - Hp.y, rp1 = b.y - H.y;
          if (rp0 > 0 && rp1 <= 0) {
            const f = rp0 / (rp0 - rp1), xc = px + (b.x - px) * f - (Hp.x + (H.x - Hp.x) * f);
            if (Math.abs(xc) < P.A) { end = { x: b.x, y: b.y, kind: 'in', t: this.t + steps * P.dt + (i + 1) * h }; break outer; }
          }
          if (b.x < this.sc.left || b.x > this.sc.right) { end = { x: b.x, y: b.y, kind: 'out', t: this.t + steps * P.dt + (i + 1) * h }; break outer; }
          Hp.x = H.x; Hp.y = H.y;
        }
        steps++;
        t = this.t + steps * P.dt;
        if (steps % 2 === 0) pts.push(b.x, b.y);
      }
      if (pts[pts.length - 2] !== b.x || pts[pts.length - 1] !== b.y) pts.push(b.x, b.y);
      return { pts, end: end || { x: b.x, y: b.y, kind: 'time', t } };
    }
  }
  World.seq = 0;

  // число подшагов на шаг: смещение за подшаг ≤ maxMove (запас +3 м/с на ускорение и движение кольца)
  function subN(b) {
    const sp = Math.abs(b.vx) + Math.abs(b.vy) + 3;
    return Math.min(24, Math.max(1, Math.ceil(sp * P.dt / P.maxMove)));
  }

  // тяжесть + сопротивление воздуха относительно ветра (полунеявный Эйлер)
  function integrate(b, h, wind) {
    const rx = b.vx - wind, ry = b.vy, q = P.drag * Math.sqrt(rx * rx + ry * ry);
    b.vx -= q * rx * h;
    b.vy -= (P.g + q * ry) * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
  }

  /* ── Удар: импульс по нормали с отскоком e и трение с вращением (тонкостенный мяч, I = ⅔·m·R²) ──
   * n — нормаль от поверхности к центру мяча, pen — глубина, (ux, uy) — скорость поверхности.
   * Возвращает скорость удара (для звука) или 0, если мяч не налетал на поверхность. */
  function contact(b, nx, ny, pen, ux, uy, e, mu) {
    b.x += nx * pen; b.y += ny * pen;
    const vn = (b.vx - ux) * nx + (b.vy - uy) * ny;
    if (vn >= 0) return 0;
    const jn = -(1 + (-vn < P.restV ? 0 : e)) * vn;
    b.vx += jn * nx; b.vy += jn * ny;
    // проскальзывание точки касания: (v − u)·t − ω·R, t = (−ny, nx)
    const tx = -ny, ty = nx;
    const slip = (b.vx - ux) * tx + (b.vy - uy) * ty - b.w * P.R;
    let jt = -slip / 2.5;                       // 2,5 = 1 + m·R²/I
    const lim = mu * jn;
    if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
    b.vx += jt * tx; b.vy += jt * ty;
    b.w -= 1.5 * jt / P.R;
    return -vn;
  }
  function circleHit(b, cx, cy, r) {
    const dx = b.x - cx, dy = b.y - cy, rr = P.R + r;
    return dx * dx + dy * dy < rr * rr;
  }
  function circleContact(b, cx, cy, r, ux, uy, e, mu) {
    const dx = b.x - cx, dy = b.y - cy, rr = P.R + r, d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return -1;
    const d = Math.sqrt(d2);
    return d > 1e-9 ? contact(b, dx / d, dy / d, rr - d, ux, uy, e, mu) : contact(b, 0, 1, rr, ux, uy, e, mu);
  }
  function segClosest(ax, ay, bx, by, px, py, o) {
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
    let f = l2 > 0 ? ((px - ax) * ex + (py - ay) * ey) / l2 : 0;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    o.x = ax + ex * f; o.y = ay + ey * f;
    return o;
  }
  const _c = { x: 0, y: 0 };
  function segHit(b, ax, ay, bx, by, r) {
    segClosest(ax, ay, bx, by, b.x, b.y, _c);
    const dx = b.x - _c.x, dy = b.y - _c.y, rr = P.R + r;
    return dx * dx + dy * dy < rr * rr;
  }
  function segContact(b, ax, ay, bx, by, r, ux, uy, e, mu) {
    segClosest(ax, ay, bx, by, b.x, b.y, _c);
    return circleContact(b, _c.x, _c.y, r, ux, uy, e, mu);
  }
  function rectHit(b, x0, y0, x1, y1) {
    const cx = b.x < x0 ? x0 : b.x > x1 ? x1 : b.x, cy = b.y < y0 ? y0 : b.y > y1 ? y1 : b.y;
    const dx = b.x - cx, dy = b.y - cy;
    return dx * dx + dy * dy < P.R * P.R;
  }
  function rectContact(b, x0, y0, x1, y1, ux, uy, e, mu) {
    const cx = b.x < x0 ? x0 : b.x > x1 ? x1 : b.x, cy = b.y < y0 ? y0 : b.y > y1 ? y1 : b.y;
    const dx = b.x - cx, dy = b.y - cy, d2 = dx * dx + dy * dy;
    if (d2 >= P.R * P.R) return -1;
    if (d2 > 1e-12) { const d = Math.sqrt(d2); return contact(b, dx / d, dy / d, P.R - d, ux, uy, e, mu); }
    // центр внутри (только если препятствие само «наехало» на мяч) — по ближайшей грани
    const l = b.x - x0, r = x1 - b.x, bo = b.y - y0, tp = y1 - b.y, m = Math.min(l, r, bo, tp);
    if (m === tp) return contact(b, 0, 1, tp + P.R, ux, uy, e, mu);
    if (m === bo) return contact(b, 0, -1, bo + P.R, ux, uy, e, mu);
    if (m === l) return contact(b, -1, 0, l + P.R, ux, uy, e, mu);
    return contact(b, 1, 0, r + P.R, ux, uy, e, mu);
  }

  // Геометрия кольца в момент: дужки, крепление, щит, стенки сетки
  function hoopParts(H) {
    const A = P.A, x = H.x, y = H.y;
    return {
      fx: x - A, bx: x + A, y,
      board: [x + P.boardX, y - P.boardBelow, x + P.boardX + P.boardT, y + P.boardAbove],
      netF: [x - A, y, x - P.netBot, y - P.netLen], netB: [x + A, y, x + P.netBot, y - P.netLen]
    };
  }

  // Подсказка: есть ли касание чего-либо (без отскока)
  function probe(b, H, obs) {
    const A = P.A, x = H.x, y = H.y;
    if (circleHit(b, x - A, y, P.rimT) || circleHit(b, x + A, y, P.rimT)) return 'rim';
    if (segHit(b, x + A, y, x + P.boardX, y, P.rimT)) return 'rim';
    if (rectHit(b, x + P.boardX, y - P.boardBelow, x + P.boardX + P.boardT, y + P.boardAbove)) return 'board';
    if (segHit(b, x - A, y, x - P.netBot, y - P.netLen, 0) || segHit(b, x + A, y, x + P.netBot, y - P.netLen, 0)) return 'net';
    for (const o of obs) if (rectHit(b, o.x - o.w / 2, o.y - o.h / 2, o.x + o.w / 2, o.y + o.h / 2)) return 'obs';
    if (b.y < P.R) return 'floor';
    return null;
  }

  function emit(w, type, b, extra) {
    const e = { type, ball: b, x: b.x, y: b.y };
    if (extra) Object.assign(e, extra);
    w.events.push(e);
  }
  function decide(w, b, result, reason) {
    if (b.result) return;
    b.result = result; b.reason = reason;
    emit(w, result === 'hit' ? 'score' : 'miss', b, { reason });
  }

  /* ── Один шаг одного мяча: подшаги, силы, удары, сетка, засчитывание ── */
  const _H = { x: 0, y: 0, vx: 0, vy: 0 }, _Hp = { x: 0, y: 0, vx: 0, vy: 0 };
  function stepBall(w, b, t0) {
    b.px = b.x; b.py = b.y;
    const n = subN(b), h = P.dt / n, sc = w.sc;
    w.hoopAt(t0, _Hp);
    for (let i = 0; i < n; i++) {
      const t = t0 + (i + 1) * h;
      const H = w.hoopAt(t, _H);
      for (const o of sc.obs) { const q = motionAt(o.motion, t, w._m); o.x = o.x0 + q.dx; o.y = o.y0 + q.dy; o.vx = q.vx; o.vy = q.vy; }
      const px = b.x, py = b.y;
      integrate(b, h, b.wind);
      if (w.trace) w.trace(b, 'pre', H, sc.obs);       // для тестов: положение до разрешения ударов

      // дужки (две окружности), крепление к щиту, щит
      const A = P.A;
      let s;
      if ((s = circleContact(b, H.x - A, H.y, P.rimT, H.vx, H.vy, P.eRim, P.muRim)) >= 0) hitRim(w, b, s);
      if ((s = circleContact(b, H.x + A, H.y, P.rimT, H.vx, H.vy, P.eRim, P.muRim)) >= 0) hitRim(w, b, s);
      if ((s = segContact(b, H.x + A, H.y, H.x + P.boardX, H.y, P.rimT, H.vx, H.vy, P.eRim, P.muRim)) >= 0) hitRim(w, b, s);
      if ((s = rectContact(b, H.x + P.boardX, H.y - P.boardBelow, H.x + P.boardX + P.boardT, H.y + P.boardAbove, H.vx, H.vy, P.eBoard, P.muBoard)) >= 0) {
        b.board++; if (s > 0.6) emit(w, 'board', b, { v: s });
      }
      // препятствия
      for (const o of sc.obs) {
        if ((s = rectContact(b, o.x - o.w / 2, o.y - o.h / 2, o.x + o.w / 2, o.y + o.h / 2, o.vx, o.vy, P.eObs, P.muObs)) >= 0) {
          b.obs++; if (s > 0.6) emit(w, 'obs', b, { v: s });
        }
      }
      // сетка: стенки — вязкие поверхности (почти без отскока), внутри — торможение
      let sn = segContact(b, H.x - A, H.y, H.x - P.netBot, H.y - P.netLen, 0, H.vx, H.vy, P.eNet, P.muNet);
      if (sn < 0) sn = segContact(b, H.x + A, H.y, H.x + P.netBot, H.y - P.netLen, 0, H.vx, H.vy, P.eNet, P.muNet);
      const yr = b.y - H.y;
      let inNet = false;
      if (yr < 0 && yr > -P.netLen) {
        const half = P.A + (P.netBot - P.A) * (-yr / P.netLen);
        if (Math.abs(b.x - H.x) < half) {
          inNet = true;
          const kx = Math.exp(-P.netDragX * h), ky = Math.exp(-P.netDragY * h);
          b.vx = H.vx + (b.vx - H.vx) * kx;
          b.vy = H.vy + (b.vy - H.vy) * ky;
          b.w *= kx;
        }
      }
      if (sn >= 0 || inNet) { if (!b.net) emit(w, 'net', b); b.net++; }
      // пол
      if (b.y < P.R) {
        const v = contact(b, 0, 1, P.R - b.y, 0, 0, P.eFloor, P.muFloor);
        if (v > 0.5) emit(w, 'floor', b, { v });
        b.floor++;
        if (!b.result) decide(w, b, 'miss', 'floor');
      }
      if (b.y <= P.R + 1e-4) {                    // катится по полу — сопротивление качению
        const k = 1 - P.rollDrag * h;
        b.vx *= k; b.w *= k;
      }

      // Засчитывание: центр мяча пересёк плоскость кольца сверху вниз между дужками.
      // Прошёл кольцо снизу вверх — этот бросок уже не засчитать.
      const r0 = py - _Hp.y, r1 = b.y - H.y;
      if ((r0 > 0) !== (r1 > 0)) {
        const f = r0 / (r0 - r1);
        const xc = px + (b.x - px) * f - (_Hp.x + (H.x - _Hp.x) * f);
        if (Math.abs(xc) < A) {
          if (r0 > 0) {
            if (!b.fromBelow && !b.result) {
              b.scored = true; b.clean = b.rim === 0 && b.board === 0; b.bank = b.board > 0;
              decide(w, b, 'hit', b.clean ? 'clean' : b.bank ? 'bank' : 'rim');
            }
          } else if (!b.scored) b.fromBelow = true;
        }
      }
      if (w.trace) w.trace(b, 'post', H, sc.obs);
      _Hp.x = H.x; _Hp.y = H.y;
      b.a += b.w * h;
    }
    b.w *= Math.exp(-0.05 * P.dt);
    b.t += P.dt;

    // застрял (лежит на дужке / между дужкой и щитом / на препятствии), вылетел, слишком долго
    const H = w.H;
    const rv = Math.hypot(b.vx - (b.y > 1 ? H.vx : 0), b.vy - (b.y > 1 ? H.vy : 0));
    if (!b.result) {
      b.slow = rv < 0.25 ? b.slow + P.dt : 0;
      // ещё один признак: мяч 2 с не выходит из квадрата 30 см (катается на движущемся препятствии)
      if (Math.abs(b.x - b.ax) > 0.3 || Math.abs(b.y - b.ay) > 0.3) { b.ax = b.x; b.ay = b.y; b.still = 0; } else b.still += P.dt;
      if (b.slow > P.stuckT || b.still > 2) { decide(w, b, 'miss', 'stuck'); b.done = true; emit(w, 'gone', b); return; }
      if (b.t > P.maxT) { decide(w, b, 'miss', 'time'); b.done = true; emit(w, 'gone', b); return; }
    } else {
      b.after += P.dt;
      if (b.after > P.afterT || (b.y <= P.R + 1e-3 && rv < 0.3)) { b.done = true; emit(w, 'gone', b); return; }
    }
    if (b.x < sc.left || b.x > sc.right) {
      decide(w, b, 'miss', 'out'); b.done = true; emit(w, 'gone', b);
    }
  }
  function hitRim(w, b, s) {
    b.rim++;
    if (s > 0.4) emit(w, 'rim', b, { v: s });
  }

  /* ── Накопитель времени игрового цикла: сколько шагов сделать за кадр длиной dt (с) ──
   * Шаг фиксированный, поэтому результат не зависит от частоты кадров; после долгой паузы
   * (свернули вкладку) не «догоняем» больше maxCatch секунд. */
  class Stepper {
    constructor(maxCatch) { this.acc = 0; this.maxCatch = maxCatch || 0.1; }
    advance(dt) {
      if (!(dt > 0)) return 0;
      if (dt > this.maxCatch) dt = this.maxCatch;
      this.acc += dt;
      let n = 0;
      while (this.acc >= P.dt - 1e-9) { this.acc -= P.dt; n++; }
      return n;
    }
    alpha() { return Math.max(0, Math.min(1, this.acc / P.dt)); }
    reset() { this.acc = 0; }
  }

  // Детерминированный генератор случайных чисел (mulberry32) — для выживания и «На время»
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return { P, World, Stepper, speedOf, powerOf, motionAt, makeScene, hoopParts, rng, clamp };
})();
