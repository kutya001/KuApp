'use strict';
/* Поверхности «Рубежа». Каждая рисуется кодом: цвет, высота, шероховатость и металл в каждой точке; из высоты получаются рельеф и тени в щелях.
 * Все поверхности карты лежат в одной стопке текстур (texture array), поэтому вся карта рисуется одним материалом и почти без смены состояний. */
const Surfaces = (() => {
  const N = 512, MASK = N - 1, rnd = new Random(77);
  const smooth = (t) => t * t * (3 - 2 * t), sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), step = (a, b, v) => smooth(sat((v - a) / (b - a)));
  // Бесшовный шум: freq узлов на плитку, octaves слоёв
  function noise(freq, octaves) {
    const out = new Float32Array(N * N);
    let amp = 0.5, sum = 0;
    for (let o = 0; o < octaves; o++, freq *= 2, amp *= 0.5) {
      const g = new Float32Array(freq * freq), k = freq / N;
      for (let i = 0; i < g.length; i++) g[i] = rnd.next();
      for (let y = 0; y < N; y++) {
        const fy = y * k, y0 = fy | 0, ty = smooth(fy - y0), r0 = y0 * freq, r1 = ((y0 + 1) % freq) * freq;
        for (let x = 0; x < N; x++) {
          const fx = x * k, x0 = fx | 0, tx = smooth(fx - x0), x1 = (x0 + 1) % freq;
          const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * tx, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * tx;
          out[y * N + x] += (a + (b - a) * ty) * amp;
        }
      }
      sum += amp;
    }
    for (let i = 0; i < out.length; i++) out[i] = sat((out[i] / sum - 0.5) * 1.7 + 0.5);
    return out;
  }
  // Ячейки: near — близость к центру ближайшей, edge — расстояние до границы, id — число ячейки
  function cells(freq) {
    const near = new Float32Array(N * N), edge = new Float32Array(N * N), id = new Float32Array(N * N), px = [], py = [], v = [];
    for (let i = 0; i < freq * freq; i++) px.push(rnd.next()), py.push(rnd.next()), v.push(rnd.next());
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = (x * freq) / N, fy = (y * freq) / N, cx = fx | 0, cy = fy | 0;
        let a = 9, b = 9, best = 0;
        for (let j = -1; j < 2; j++)
          for (let i = -1; i < 2; i++) {
            const c = ((cy + j + freq) % freq) * freq + ((cx + i + freq) % freq), d = Math.hypot(cx + i + px[c] - fx, cy + j + py[c] - fy);
            if (d < a) (b = a), (a = d), (best = c);
            else if (d < b) b = d;
          }
        const k = y * N + x;
        (near[k] = a), (edge[k] = b - a), (id[k] = v[best]);
      }
    return { near, edge, id };
  }
  let F = null;
  const fields = () => (F ??= { soft: noise(4, 6), mid: noise(16, 4), fine: noise(128, 2), pebble: cells(22), crack: cells(5) });
  const at = (f, x, y) => f[((y & MASK) << 9) | (x & MASK)];
  const long = (f, x, y, k) => { const q = y / k, i = Math.floor(q), t = smooth(q - i), a = at(f, x, i); return a + (at(f, x, i + 1) - a) * t; };      // шум, вытянутый по y в k раз, без ступенек: волокна дерева
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  // Кладка: ряды, штук в ряду, шов. Возвращает номер камня, его середину и расстояние до шва
  function courses(x, y, rows, cols, joint, wobble) {
    x += (at(F.mid, x, y) - 0.5) * wobble; y += (at(F.mid, x + 200, y + 90) - 0.5) * wobble;
    const rh = N / rows, cw = N / cols, r = Math.floor(y / rh), sx = x + (r & 1 ? cw / 2 : 0), c = Math.floor(sx / cw);
    const dx = Math.min(sx - c * cw, cw - (sx - c * cw)), dy = Math.min(y - r * rh, rh - (y - r * rh));
    const n = (((r + rows) % rows) * 37 + ((c + cols) % cols) * 101) * 7919;
    return { id: ((n ^ (n >> 7)) & 255) / 255, d: sat(Math.min(dx, dy) / joint) };
  }
  // Точка поверхности: [цвет], высота 0…1, шероховатость, металл
  const S = {
    sand: (x, y) => { const s = at(F.soft, x, y), g = at(F.fine, x * 3, y * 3), m = at(F.mid, x, y), r = Math.sin((y + s * 110 + m * 14) * Math.PI * 2 * 14 / N) * 0.5 + 0.5, grain = step(0.74, 0.92, at(F.fine, x * 2 + 7, y * 2 + 3)), foot = step(0.55, 0.8, at(F.mid, x + 140, y + 60)) * step(0.5, 0.7, at(F.soft, x + 30, y + 200));
      return [shade(mix([206, 186, 152], [176, 153, 120], s * 0.7 + m * 0.3), 0.9 + g * 0.16 + r * 0.06 - grain * 0.16 - foot * 0.1), s * 0.45 + r * 0.14 + g * 0.05 + grain * 0.05 - foot * 0.16, 0.95, 0]; },
    dirt: (x, y) => { const s = at(F.soft, x, y), p = at(F.pebble.near, x, y), id = at(F.pebble.id, x, y), stone = id > 0.8 && p < (id - 0.8) * 0.9 + at(F.mid, x, y) * 0.08;
      return stone ? [shade([126, 114, 98], 0.65 + id * 0.45), 0.75 - p * 0.9, 0.85, 0] : [shade(mix([112, 86, 60], [74, 56, 40], s), 0.8 + at(F.fine, x, y) * 0.4), s * 0.5 + at(F.mid, x, y) * 0.16, 0.97, 0]; },
    grass: (x, y) => { const s = at(F.soft, x, y), b = at(F.fine, x * 2 + (at(F.mid, x, y) * 30 | 0), (y >> 1) + x), c = mix(mix([70, 90, 44], [104, 114, 60], s), [128, 116, 78], step(0.6, 0.9, at(F.soft, x + 99, y + 210)) * 0.85), m = at(F.mid, x + 50, y);
      return [shade(c, 0.48 + b * 0.55 + m * 0.3), b * 0.45 + s * 0.3 + m * 0.15, 0.95, 0]; },
    snow: (x, y) => { const s = at(F.soft, x, y), m = at(F.mid, x, y); return [mix([236, 241, 248], [204, 217, 234], s * 0.7 + m * 0.15), s * 0.5 + m * 0.1 + at(F.fine, x, y) * 0.03, 0.62 + m * 0.2, 0]; },
    // Асфальт: мелкий щебень, трещины, заплаты с битумным швом
    asphalt: (x, y) => { const s = at(F.soft, x, y), g = at(F.fine, x * 3, y * 3), g2 = at(F.fine, x * 2 + 40, y * 2 + 9), m = at(F.mid, x, y), e = at(F.crack.edge, x + m * 40, y + at(F.mid, x + 70, y) * 40), crack = s > 0.47 ? 1 - step(0.0, 0.03, e) : 0;
      const px = Math.abs(((x + 60) & MASK) - 150) - 92 + m * 8, py = Math.abs(((y + 90) & MASK) - 190) - 62 + m * 8, d = Math.max(px, py), patch = d < 0 ? 1 : 0, seam = Math.abs(d) < 3.4 ? 1 : 0, chip = g2 > 0.82 ? 0.3 : 0;
      return [shade(mix([118, 117, 115], [90, 91, 94], s), (0.84 + g * 0.24 + chip) * (1 - crack * 0.62) * (patch ? 0.9 : 1) * (seam ? 0.72 : 1)), g * 0.1 + g2 * 0.08 + s * 0.12 - crack * 0.4 + (patch ? 0.47 : 0.42), seam ? 0.55 : 0.9 - s * 0.1, 0]; },
    // Щебень с пылью: обочины и ямы в асфальте
    gravel: (x, y) => { const s = at(F.soft, x, y), n = at(F.pebble.near, x * 2, y * 2), id = at(F.pebble.id, x * 2, y * 2), st = id > 0.35 ? step(0.5, 0.25, n + (1 - id) * 0.2) : 0;
      return [mix(shade([122, 112, 98], 0.72 + at(F.fine, x, y) * 0.3 + s * 0.15), shade([150, 145, 136], 0.6 + id * 0.45), st), 0.25 + st * 0.5 * id + s * 0.15, 0.95, 0]; },
    concrete: (x, y) => { const s = at(F.soft, x, y), m = at(F.mid, x, y), pore = at(F.pebble.id, x, y) > 0.8 && at(F.pebble.near, x, y) < 0.13, line = Math.min(y % 256, 256 - (y % 256)) < 3 || Math.min(x % 512, 512 - (x % 512)) < 3, e = at(F.crack.edge, x + m * 30, y), crack = s > 0.6 ? 1 - step(0, 0.022, e) : 0;
      return [shade(mix([160, 157, 148], [122, 119, 112], s * 0.75 + m * 0.25), (0.92 + at(F.fine, x, y) * 0.14) * (pore || line ? 0.66 : 1) * (1 - crack * 0.6)), 0.6 + m * 0.1 - (pore ? 0.35 : 0) - (line ? 0.3 : 0) - crack * 0.4, 0.85, 0]; },
    brick: (x, y) => { const b = courses(x, y, 12, 4, 7, 4), m = at(F.mid, x, y), e = step(0.25, 0.8, b.d + m * 0.25), soot = step(0.55, 0.85, at(F.soft, x + 77, y + 31)) * 0.3, chip = b.d > 0.3 && m > 0.78 ? 1 : 0;
      return [mix(shade([172, 163, 148], 0.75 + at(F.fine, x, y) * 0.35), shade(mix(mix([158, 98, 78], [128, 82, 68], b.id), [150, 126, 110], chip * 0.7), (0.82 + m * 0.3 + (b.id > 0.88 ? -0.24 : b.id < 0.1 ? 0.14 : 0)) * (1 - soot)), e), e * (0.7 + b.id * 0.14) + m * 0.14 - chip * 0.2, 0.9, 0]; },
    plaster: (x, y) => { const s = at(F.soft, x, y), off = step(0.755, 0.775, s + at(F.mid, x, y) * 0.07), m = at(F.mid, x, y), b = off > 0 ? S.brick(x, y) : null, e = 1 - step(0, 0.018, at(F.crack.edge, x + m * 50, y + m * 30));
      const c = shade(mix([224, 208, 176], [196, 174, 138], m * 0.6 + s * 0.4), 0.95 + at(F.fine, x, y) * 0.08 - e * 0.3);
      return b ? [mix(c, b[0], off), 0.85 * (1 - off) + b[1] * 0.5 * off, 0.92, 0] : [c, 0.85 + m * 0.1 - e * 0.2, 0.9, 0]; },
    sandstone: (x, y) => { const b = courses(x, y, 8, 4, 7, 7), m = at(F.mid, x, y), e = step(0.15, 0.85, b.d + m * 0.35);
      return [shade(mix([158, 136, 104], mix([206, 180, 142], [178, 148, 110], b.id), e), 0.82 + m * 0.28 + at(F.fine, x, y) * 0.08), e * (0.55 + b.id * 0.2) + m * 0.28, 0.93, 0]; },
    tile: (x, y) => { const w = 64, r = Math.floor(y / w), sx = x + (r & 1) * 32, u = (sx % w) / w, v = (y % w) / w, arc = Math.sin(u * Math.PI), id = at(F.pebble.id, (Math.floor(sx / w) * 53) & MASK, (r * 91) & MASK);
      return [shade(mix([176, 88, 54], [132, 62, 42], id), (0.5 + arc * 0.5) * (0.65 + v * 0.45) * (0.85 + at(F.mid, x, y) * 0.3)), arc * 0.5 + v * 0.45, 0.8, 0]; },
    wood: (x, y) => { const h = 74, r = Math.floor(y / (N / 7)), v = (y % (N / 7)) / (N / 7), arc = Math.sin(v * Math.PI), g = long(F.mid, y * 3 + r * 77, x, 8) * 0.55 + long(F.fine, y * 2 + r * 77, x, 8) * 0.45, s = at(F.soft, (x >> 1) + r * 133, y + h * r);
      return [shade(mix([176, 138, 96], [126, 94, 64], s), (0.5 + Math.pow(arc, 0.4) * 0.5) * (0.75 + g * 0.45)), Math.pow(arc, 0.5) * 0.8 + g * 0.12, 0.85, 0]; },
    planks: (x, y) => { const w = N / 6, c = Math.floor(x / w), u = (x % w), gap = Math.min(u, w - u), g = long(F.fine, x * 2 + c * 31, y, 8), s = long(F.soft, x + c * 91, y, 2), nail = Math.hypot(Math.abs(u - w / 2) - w * 0.3, (y % 256) - 20) < 4, e = step(0, 5, gap);
      return [shade(mix([176, 148, 112], [132, 106, 78], s), (0.25 + e * 0.75) * (0.76 + g * 0.5) * (nail ? 0.4 : 1)), e * 0.7 + g * 0.18, 0.86, 0]; },
    metal: (x, y) => { const w = Math.sin((x * Math.PI * 2 * 8) / N) * 0.5 + 0.5, s = at(F.soft, x, y), run = at(F.mid, x, y >> 3), rust = step(0.76, 0.98, run * 0.55 + s * 0.5) * 0.85;
      return [mix(shade([150, 157, 160], 0.85 + at(F.mid, x, y) * 0.25), shade([116, 80, 56], 0.7 + at(F.fine, x, y) * 0.5), rust), w, 0.42 + rust * 0.45 + s * 0.12, 0.75 * (1 - rust)]; },
    rust: (x, y) => { const s = at(F.soft, x, y), m = at(F.mid, x, y), t = step(0.35, 0.7, s * 0.6 + m * 0.5), f = at(F.fine, x * 2, y * 2), ash = step(0.55, 0.85, at(F.soft, x + 160, y + 20)); return [shade(mix(mix([122, 106, 96], [132, 98, 78], t), [136, 133, 128], ash * 0.6), 0.66 + f * 0.22 + m * 0.32), 0.5 + m * 0.3 + t * 0.12 + f * 0.05, 0.62 + t * 0.3, 0.5 * (1 - t) * (1 - ash)]; },
    // Крашеная сталь: белая, цвет даёт предмет; на сколах ржавчина
    paint: (x, y) => { const s = at(F.soft, x, y), m = at(F.mid, x, y), run = at(F.mid, x, y >> 3), chip = step(0.86, 0.9, m * 0.7 + s * 0.38), dirt = step(0.5, 0.95, run * 0.6 + s * 0.45);
      return [mix(mix([236, 236, 232], [176, 160, 142], dirt * 0.6), shade([126, 92, 70], 0.6 + at(F.fine, x, y) * 0.6), chip), 0.7 - chip * 0.25 + m * 0.03, 0.42 + dirt * 0.25 + chip * 0.35, 0.25 * (1 - chip)]; },
    sandbag: (x, y) => { const w = (Math.sin((x * Math.PI * 2 * 64) / N) + Math.sin((y * Math.PI * 2 * 64) / N)) * 0.25 + 0.5, s = at(F.soft, x, y); return [shade(mix([178, 156, 112], [136, 116, 80], s), 0.72 + w * 0.35), w * 0.4 + s * 0.5, 0.96, 0]; },
    rock: (x, y) => { const m = at(F.mid, x, y), s = at(F.soft, x, y), e = step(0, 0.16, at(F.crack.edge, x + m * 90, y + s * 90)) * 0.5 + 0.5, lichen = step(0.66, 0.8, at(F.soft, x + 180, y + 60)) * 0.5;
      return [mix(shade(mix([138, 134, 126], [98, 96, 92], s), (0.5 + e * 0.5) * (0.72 + m * 0.5)), [124, 126, 84], lichen), e * 0.5 + m * 0.3 + s * 0.35, 0.92, 0]; },
    bark: (x, y) => { const r = Math.abs(Math.sin((x + at(F.mid, x, y >> 1) * 70) * Math.PI * 2 * 7 / N)), m = at(F.mid, x, y); return [shade(mix([66, 50, 38], [124, 98, 74], r), 0.75 + m * 0.4), r * 0.9 + m * 0.2, 0.95, 0]; },
    leaves: (x, y) => { const e = at(F.pebble.edge, x, y), id = at(F.pebble.id, x, y); return [shade(mix([44, 74, 28], [92, 122, 48], id), 0.5 + sat(e * 3) * 0.5), sat(e * 2), 0.9, 0]; },
    tank: (x, y) => { const sx = Math.min(x % 256, 256 - (x % 256)), sy = Math.min(y % 170, 170 - (y % 170)), seam = Math.min(sx, sy) < 3, s = at(F.soft, x, y), run = step(0.55, 0.9, at(F.mid, x, y >> 3) * 0.6 + s * 0.45), rivet = Math.hypot(Math.min(sx, sy) - 11, (sx < sy ? y : x) % 32 - 16) < 3.5;
      return [mix(shade([206, 202, 190], 0.9 + at(F.mid, x, y) * 0.14), [136, 82, 50], run * 0.7), 0.6 + (seam ? 0.25 : 0) + (rivet ? 0.3 : 0), 0.45 + run * 0.4, 0.3]; },
    fabric: (x, y) => { const s = at(F.soft, x, y), w = ((x + y) & 7) / 7; return [shade(mix([112, 116, 82], [78, 82, 58], s), 0.8 + w * 0.14 + at(F.fine, x, y) * 0.1), s * 0.8 + w * 0.05, 0.95, 0]; },
    // Дальние дома: окна рисунком. Высота 0 — в окне горит свет (см. шейдер карты)
    facade: (x, y) => { const cx = x >> 7, cy = Math.floor(y / 170), u = (x & 127) / 128, v = (y % 170) / 170, n = at(F.pebble.id, (cx * 97 + 13) & MASK, (cy * 211 + 40) & MASK), s = at(F.soft, x, y), m = at(F.mid, x, y >> 2), wall = mix([222, 216, 206], [176, 168, 156], s);
      const win = u > 0.27 && u < 0.73 && v > 0.3 && v < 0.8, rim = !win && u > 0.21 && u < 0.79 && v > 0.24 && v < 0.85, bar = win && (Math.abs(u - 0.5) < 0.018 || Math.abs(v - 0.62) < 0.012), slab = v < 0.06, run = u > 0.25 && u < 0.75 && v < 0.24 ? step(0.45, 0.8, m) * 0.3 : 0;
      if (bar) return [[120, 116, 108], 0.5, 0.7, 0];
      if (win) return n > 0.74 ? [[236, 190, 120], 0, 0.4, 0] : n < 0.3 && v > 0.5 ? [shade([150, 146, 136], 0.8 + m * 0.2), 0.3, 0.8, 0] : [mix([38, 46, 56], [86, 100, 114], (v - 0.3) * 1.6), 0.2, 0.16, 0];
      return [shade(wall, (rim ? 1.1 : slab ? 0.72 : 0.88 + at(F.fine, x, y) * 0.12) * (1 - run)), rim ? 0.95 : slab ? 0.85 : 0.6, 0.9, 0]; },
    // Тёмное стекло машин и окон: гладкое, с пылью в углах
    glaze: (x, y) => { const s = at(F.soft, x, y), d = step(0.5, 0.9, s * 0.7 + at(F.mid, x, y) * 0.4); return [mix([30, 37, 43], [112, 110, 102], d * 0.55), 0.5, 0.06 + d * 0.5, 0]; },
  };
  const RELIEF = { snow: 2.6, asphalt: 3, gravel: 5, glaze: 0.5, facade: 3, concrete: 2.2, plaster: 2.5, metal: 7, tile: 7, sandstone: 4.2, rock: 8, bark: 7, wood: 6, grass: 4.5, paint: 2, tank: 3 };

  // Слой: цвет в сжатой шкале sRGB и [наклон x, наклон y, шероховатость, металл]
  const ready = new Map();
  function paint(name, size) {
    const key = name + size;
    if (ready.has(key)) return ready.get(key);
    fields();
    const fn = S[name], k = N / size, color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4), h = new Float32Array(size * size);
    for (let y = 0, i = 0; y < size; y++)
      for (let x = 0; x < size; x++, i++) {
        const p = fn(x * k, y * k), c = p[0], j = i * 4;
        color[j] = Math.min(255, c[0]); color[j + 1] = Math.min(255, c[1]); color[j + 2] = Math.min(255, c[2]); color[j + 3] = sat(p[1]) * 255;
        normal[j + 2] = p[2] * 255; normal[j + 3] = p[3] * 255; h[i] = p[1];
      }
    const rel = (RELIEF[name] ?? 4.5) * (size / 512), m = size - 1, get = (x, y) => h[(y & m) * size + (x & m)];
    for (let y = 0, i = 0; y < size; y++)
      for (let x = 0; x < size; x++, i += 4) {
        const dx = (get(x - 1, y) - get(x + 1, y)) * rel, dy = (get(x, y - 1) - get(x, y + 1)) * rel, l = Math.hypot(dx, dy, 1);
        normal[i] = (dx / l) * 127 + 128; normal[i + 1] = (dy / l) * 127 + 128;
        const hollow = get(x, y) * 4 - get(x - 3, y) - get(x + 3, y) - get(x, y - 3) - get(x, y + 3), ao = clamp(1 + hollow * 0.35, 0.6, 1.12);      // щели темнее, выступы светлее
        for (let c = 0; c < 3; c++) color[i + c] = Math.min(255, color[i + c] * ao);
      }
    const out = { color, normal };
    ready.set(key, out);
    return out;
  }
  function stack(names, size, anisotropy) {
    const one = size * size * 4, color = new Uint8Array(one * names.length), normal = new Uint8Array(one * names.length);
    names.forEach((n, i) => { const p = paint(n, size); color.set(p.color, i * one); normal.set(p.normal, i * one); });
    return [color, normal].map((data, i) => {
      const t = new THREE.DataArrayTexture(data, size, size, names.length);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true; t.anisotropy = anisotropy; t.colorSpace = i ? '' : THREE.SRGBColorSpace; t.needsUpdate = true;
      return t;
    });
  }
  // Общий шум для шейдеров: крупные пятна, средние, мелкие, трещины
  let shared = null;
  function noiseTexture() {
    if (shared) return shared;
    fields();
    const d = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) (d[i * 4] = F.soft[i] * 255), (d[i * 4 + 1] = F.mid[i] * 255), (d[i * 4 + 2] = F.fine[i] * 255), (d[i * 4 + 3] = sat(F.crack.edge[i] * 2) * 255);
    shared = new THREE.DataTexture(d, N, N);
    shared.wrapS = shared.wrapT = THREE.RepeatWrapping; shared.minFilter = THREE.LinearMipmapLinearFilter; shared.magFilter = THREE.LinearFilter; shared.generateMipmaps = true; shared.needsUpdate = true;
    return shared;
  }
  // Сколько метров занимает плитка
  const TILE = { sand: 4.5, dirt: 4, grass: 3.5, snow: 7, asphalt: 5, concrete: 4, brick: 2.4, plaster: 4, sandstone: 3, tile: 2.2, wood: 1.9, planks: 1.8, metal: 2.2, rust: 2.5, paint: 3, sandbag: 1, rock: 3.5, gravel: 2.6, glaze: 3, bark: 1.4, leaves: 1.2, tank: 6, fabric: 2, facade: 13 };
  return { stack, noiseTexture, TILE, has: (n) => n in S };
})();
