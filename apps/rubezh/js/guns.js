'use strict';
/* Оружие и руки игрока. Всё собирается из деталей в один меш.
 * Ствол смотрит в −z, рукоятка — около начала координат. Материал детали: [шероховатость, металл, камуфляж, свечение]. */
const Guns = (() => {
  const STEEL = [0.45, 0.7], DARK = [0.44, 0.45], POLY = [0.58, 0.02], WOOD = [0.38, 0.02], RUB = [0.9, 0], GLASS = [0.05, 0.9], BRASS = [0.28, 0.95], GLOW = [0.5, 0, 0, 1];
  const K = { black: 0x50535a, steel: 0x8a8d94, poly: 0x46494e, wood: 0x8a5430, tan: 0xa8946e, olive: 0x707456, lens: 0x4a6a9a };
  const DESIGN = {
    kv74: { kind: 'ak', body: K.black, grip: K.wood, mag: 0x7c4630, curve: 1 },
    ar15s: { kind: 'ar', body: K.poly, grip: K.poly, mag: 0x45474a, curve: 0.35 },
    grom: { kind: 'ar', body: K.tan, grip: K.poly, mag: 0x45474a, curve: 0, heavy: true },
    vihr: { kind: 'smg', body: K.black, grip: K.poly, mag: 0x45474a, curve: 0.7 },
    shmel: { kind: 'smg', body: K.olive, grip: K.poly, mag: 0x3c3e40, curve: 0, boxy: true },
    bars: { kind: 'lmg', body: K.black, grip: K.poly, mag: K.olive },
    taran: { kind: 'shotgun', body: K.black, grip: K.wood }, orlan: { kind: 'sniper', body: K.olive, grip: K.olive, mag: 0x45474a },
    p9: { kind: 'pistol', body: K.black, grip: K.poly, size: 1 }, kobra: { kind: 'pistol', body: 0xa8acb0, grip: 0x3c342c, size: 1.18 },
  };

  // fine — подробная модель для рук игрока; у бойцов вдали мелочей не видно
  function gunParts(id, att, fine) {
    const D = DESIGN[id] || DESIGN.ar15s, g = new Mesher(), mag = new Mesher(), b = fine ? 0.0035 : 0, seg = fine ? 18 : 8;
    const box = (x, y, z, w, h, d, m, c, o = {}) => g.box(x, y - h / 2, z, w, h, d, m, c, { bevel: fine ? Math.min(0.004, w * 0.25, h * 0.25) : 0, ...o });
    const plate = (p, t, x, m, c, o = {}) => (o.to || g).plate(p, t, o.b ?? b, x, 0, 0, m, c, { round: fine ? 2 : 1 });
    const rod = (z0, z1, y, r, m, c, x = 0, r1 = r) => g.tube([[x, y, z0, 0.0005], [x, y, z0, r], [x, y, z1, r1], [x, y, z1, 0.0005]], seg, m, c);
    const ring = (z, y, r, len, m, c, hole = r * 0.72) => g.tube([[0, y, z - len / 2, hole], [0, y, z - len / 2, r], [0, y, z + len / 2, r], [0, y, z + len / 2, hole], [0, y, z - len / 2, hole]], seg, m, c);
    const rail = (z0, z1, y, w = 0.021) => { box(0, y, (z0 + z1) / 2, w * 0.72, 0.006, z1 - z0, DARK, K.black); if (fine) for (let z = z0 + 0.005; z < z1; z += 0.0102) box(0, y + 0.0045, z, w, 0.005, 0.0055, DARK, K.black, { bevel: 0.001 }); else box(0, y + 0.0045, (z0 + z1) / 2, w, 0.005, z1 - z0, DARK, K.black); };
    const screws = (...a) => { if (fine) for (const [z, y, x] of a) for (const s of [-1, 1]) g.tube([[s * x, y, z, 0.0042], [s * (x + 0.0015), y, z, 0.0038], [s * (x + 0.0015), y, z, 0.0005]], 8, STEEL, K.steel); };
    const guard = (z0, z1, y0, y1) => { const P = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * (i / 8); P.push([0, y0 - Math.sin(a) * (y0 - y1), z0 + ((1 - Math.cos(a)) / 2) * (z1 - z0), 0.0028, 0.006]); } g.tube(P, 6, DARK, K.black); g.tube([[0, y0 + 0.003, (z0 + z1) / 2 - 0.004, 0.003], [0, (y0 + y1) / 2 + 0.004, (z0 + z1) / 2 + 0.004, 0.0026], [0, y1 + 0.012, (z0 + z1) / 2 - 0.004, 0.0024]], 6, STEEL, K.steel); };
    const grip = (z, c, m = POLY, k = 1) => { plate([[z - 0.02, 0.012], [z + 0.022, 0.012], [z + 0.032, -0.02], [z + 0.046 * k, -0.082 * k], [z + 0.012 * k, -0.094 * k], [z - 0.002, -0.05], [z - 0.012, -0.018]], 0.031, 0, m, c, { b: fine ? 0.007 : 0 }); if (fine) for (let i = 0; i < 6; i++) box(0, -0.022 - i * 0.0095, z + 0.013 + i * 0.0042, 0.0335, 0.003, 0.026, RUB, c, { pitch: 0.2, bevel: 0.001 }); };
    const magazine = (z, len, wide, deep, curve, c) => { const n = curve > 0.2 ? (fine ? 7 : 4) : 1, L = [], R = []; for (let i = 0; i <= n; i++) { const t = i / n, f = -curve * 0.085 * t * t - 0.008 * t, y = 0.012 - t * len; L.push([z - deep / 2 + f, y + curve * 0.012 * t]); R.push([z + deep / 2 + f, y - curve * 0.02 * t]); } plate([...L, ...R.reverse()], wide, 0, [0.5, 0.25], c, { to: mag, b: fine ? 0.003 : 0 });
      if (fine) for (let i = 1; i < 5; i++) { const t = i / 5; mag.box(0, 0.012 - t * len - 0.002, z - curve * 0.085 * t * t - 0.008 * t, wide + 0.0024, 0.004, deep * 0.8, [0.5, 0.25], c, { bevel: 0.001, pitch: curve * 0.5 * t }); } mag.box(0, 0.006 - len, z - curve * 0.085 - 0.008, wide + 0.006, 0.01, deep + 0.006, DARK, K.black, { bevel: fine ? 0.002 : 0, pitch: curve * 0.5 }); };
    const ext = att === 'extmag' ? 1.4 : 1;
    let muzzle = -0.69, bore = 0.055, sight = 0.12;

    const irons = (front, rear, top, h) => {                                                         // мушка с кольцом и целик; прицельная линия — top + h
      box(0, top + h * 0.45, front, 0.008, h * 0.9, 0.012, DARK, K.black); box(0, top + h * 0.72, front, 0.0042, h * 0.56, 0.003, STEEL, K.steel);
      for (const s of [-1, 1]) (box(s * 0.0085, top + h * 0.62, front, 0.003, h * 0.85, 0.01, DARK, K.black, { roll: -s * 0.18 }), box(s * 0.0062, top + h * 0.82, rear, 0.0062, h * 0.5, 0.006, DARK, K.black)); box(0, top + h * 0.35, rear, 0.02, h * 0.55, 0.014, DARK, K.black);
      box(0, top + h * 0.985, front, 0.0036, 0.0036, 0.0026, GLOW, 0x60c060);
      sight = top + h;
    };
    const brake = (z, y, r, c = K.black) => { ring(z, y, r, 0.06, DARK, c, r * 0.5); if (fine) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) box(s * r * 0.82, y, z - 0.02 + i * 0.0125, 0.006, r * 0.9, 0.006, [0.9, 0], 0x0a0a0a, { bevel: 0 }); };

    if (D.kind === 'pistol') {
      const q = D.size, F = -0.155 * q;
      plate([[F, 0.028], [F, 0.056], [F + 0.01, 0.063], [0.03, 0.063], [0.038, 0.056], [0.038, 0.03]], 0.028 * q, 0, STEEL, D.body, { b: fine ? 0.004 : 0 });                         // затвор
      if (fine) { for (let i = 0; i < 7; i++) for (const s of [-1, 1]) box(s * 0.0142 * q, 0.046, 0.03 - i * 0.0052, 0.0016, 0.026, 0.0024, DARK, 0x222326, { bevel: 0, pitch: 0.12 }); box(0.0125 * q, 0.053, -0.045, 0.006, 0.014, 0.046, BRASS, 0xb8a070); }
      plate([[F + 0.012, 0.012], [F + 0.012, 0.029], [0.034, 0.029], [0.04, 0.012], [0.02, 0.004], [-0.06, 0.004]], 0.026, 0, POLY, D.size > 1 ? D.body : K.poly); rod(F - 0.008, F + 0.02, 0.046, 0.0066 * q, STEEL, K.steel); ring(F - 0.006, 0.046, 0.0066 * q, 0.006, [0.9, 0], 0x0c0c0c, 0.003);
      grip(0.006, D.grip, D.size > 1 ? WOOD : POLY, 1.12); guard(-0.058, -0.008, 0.008, -0.024);
      for (const s of [-1, 1]) (box(s * 0.0145, 0.022, -0.01, 0.003, 0.006, 0.03, STEEL, K.steel), box(s * 0.0052, 0.0685, 0.028, 0.0045, 0.009, 0.005, DARK, K.black)); box(0, 0.068, F + 0.014, 0.003, 0.009, 0.005, DARK, K.black); box(0, 0.0712, F + 0.0165, 0.002, 0.002, 0.001, GLOW, 0x60ff60, { bevel: 0 });
      mag.plate([[0.0, 0.0], [0.022, 0.0], [0.046, -0.1 * ext - 0.004], [0.014, -0.11 * ext - 0.004]], 0.022, fine ? 0.003 : 0, 0, 0, 0, STEEL, 0x55585c); mag.box(0, -0.115 * ext - 0.006, 0.03 + (ext - 1) * 0.03, 0.03, 0.01, 0.044, DARK, K.black, { bevel: fine ? 0.003 : 0, pitch: 0.2 });
      muzzle = F - 0.012; bore = 0.046; sight = 0.0725;
    } else if (D.kind === 'sniper') {
      plate([[0.34, 0.05], [0.34, -0.075], [0.325, -0.085], [0.2, -0.05], [0.1, -0.02], [0.03, -0.01], [-0.12, 0.0], [-0.4, 0.016], [-0.42, 0.03], [-0.4, 0.045], [0.06, 0.05], [0.11, 0.03], [0.16, 0.046]], 0.046, 0, POLY, D.body, { b: fine ? 0.01 : 0 });
      plate([[0.15, 0.05], [0.17, 0.084], [0.28, 0.084], [0.3, 0.05]], 0.034, 0, POLY, 0x50543e, { b: fine ? 0.008 : 0 }); box(0, -0.012, 0.347, 0.044, 0.126, 0.018, RUB, 0x26272a); grip(0.05, D.grip, POLY, 1.05); guard(-0.045, 0.02, 0.004, -0.032);
      rod(-0.19, 0.1, 0.062, 0.0175, STEEL, D.body === K.olive ? 0x5a5d62 : K.steel); rod(-0.9, -0.18, 0.062, 0.0095, STEEL, K.steel, 0, 0.014); if (fine) for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; g.tube([[Math.cos(a) * 0.0125, 0.062 + Math.sin(a) * 0.0125, -0.24, 0.0022], [Math.cos(a) * 0.01, 0.062 + Math.sin(a) * 0.01, -0.7, 0.0018]], 5, DARK, 0x1c1d20); } ring(-0.935, 0.062, 0.021, 0.085, DARK, K.black, 0.008); if (fine) for (let i = 0; i < 3; i++) box(0, 0.062, -0.912 - i * 0.021, 0.044, 0.018, 0.007, [0.9, 0], 0x0a0a0a, { bevel: 0 });
      g.tube([[0.014, 0.064, 0.055, 0.006], [0.046, 0.05, 0.062, 0.0045], [0.058, 0.03, 0.066, 0.0045]], 8, STEEL, K.steel); g.tube([[0.058, 0.034, 0.066, 0.002], [0.061, 0.026, 0.067, 0.0105], [0.064, 0.016, 0.068, 0.0105], [0.066, 0.01, 0.0685, 0.002]], 10, STEEL, 0x222326);
      for (const s of [-1, 1]) (g.tube([[s * 0.016, 0.016, -0.37, 0.006], [s * 0.022, 0.008, -0.34, 0.006], [s * 0.026, 0.0, -0.13, 0.0045]], 7, DARK, K.black), box(s * 0.0265, 0, -0.125, 0.012, 0.012, 0.02, RUB, 0x26272a));
      rail(-0.14, 0.05, 0.082); const y = 0.128; rod(-0.14, 0.09, y, 0.0135, DARK, K.black); g.tube([[0, y, -0.14, 0.0135], [0, y, -0.18, 0.026], [0, y, -0.245, 0.026], [0, y, -0.245, 0.022], [0, y, -0.235, 0.022]], seg, DARK, K.black); g.tube([[0, y, 0.06, 0.0135], [0, y, 0.085, 0.021], [0, y, 0.14, 0.021], [0, y, 0.14, 0.017], [0, y, 0.13, 0.017]], seg, DARK, K.black);
      g.tube([[0, y, -0.236, 0.022], [0, y, -0.236, 0.0005]], seg, GLASS, K.lens); g.tube([[0, y, 0.131, 0.0005], [0, y, 0.131, 0.017]], seg, GLASS, 0x20242c); for (const z of [-0.085, 0.03]) (ring(z, y, 0.018, 0.022, DARK, K.black, 0.013), box(0, 0.103, z, 0.02, 0.026, 0.022, DARK, K.black)); g.tube([[0, y + 0.012, -0.03, 0.011], [0, y + 0.03, -0.03, 0.011], [0, y + 0.03, -0.03, 0.001]], 12, DARK, K.black); g.tube([[0.012, y, -0.03, 0.011], [0.03, y, -0.03, 0.011], [0.03, y, -0.03, 0.001]], 12, DARK, K.black);
      magazine(-0.075, 0.075 * ext, 0.032, 0.085, 0, D.mag); muzzle = -0.98; bore = 0.062; sight = y;
    } else if (D.kind === 'shotgun') {
      plate([[0.1, 0.008], [0.1, 0.05], [0.085, 0.074], [-0.13, 0.074], [-0.14, 0.066], [-0.14, 0.006], [-0.05, 0.0], [0.04, 0.0]], 0.042, 0, STEEL, D.body, { b: fine ? 0.005 : 0 }); if (fine) box(0.0195, 0.048, -0.055, 0.005, 0.024, 0.075, STEEL, 0x8a8d92); screws([0.06, 0.03, 0.021], [-0.11, 0.024, 0.021]);
      plate([[0.085, 0.068], [0.14, 0.045], [0.34, 0.03], [0.345, -0.09], [0.33, -0.096], [0.2, -0.045], [0.12, -0.03], [0.085, -0.055], [0.05, -0.055], [0.07, 0.004]], 0.036, 0, WOOD, D.grip, { b: fine ? 0.01 : 0 }); box(0, -0.03, 0.353, 0.036, 0.122, 0.016, RUB, 0x222326); guard(-0.05, 0.03, 0.002, -0.034);
      rod(-0.6, -0.13, 0.06, 0.0125, STEEL, K.black); ring(-0.6, 0.06, 0.0125, 0.01, [0.9, 0], 0x0a0a0a, 0.0085); rod(-0.52, -0.13, 0.03, 0.0125, STEEL, K.black); rod(-0.535, -0.515, 0.03, 0.0138, DARK, K.steel); ring(-0.5, 0.045, 0.026, 0.014, DARK, K.black, 0.02); if (fine) for (let i = 0; i < 16; i++) box(0, 0.0765, -0.15 - i * 0.026, 0.009, 0.004, 0.02, STEEL, K.black, { bevel: 0.001 });
      plate([[-0.24, 0.008], [-0.24, 0.05], [-0.25, 0.054], [-0.41, 0.054], [-0.42, 0.044], [-0.42, 0.012], [-0.4, 0.004], [-0.26, 0.002]], 0.05, 0, WOOD, D.grip, { b: fine ? 0.01 : 0 }); if (fine) for (let i = 0; i < 9; i++) box(0, 0.028, -0.265 - i * 0.0165, 0.0525, 0.04, 0.005, WOOD, 0x6c3f22, { bevel: 0.002 });
      if (fine) for (let i = 0; i < 4; i++) { g.tube([[0.024, 0.02, 0.02 - i * 0.03, 0.0005], [0.024, 0.02, 0.02 - i * 0.03, 0.0095], [0.024, 0.032, 0.02 - i * 0.03, 0.0095]], 10, BRASS, 0xc8a050); g.tube([[0.024, 0.032, 0.02 - i * 0.03, 0.0092], [0.024, 0.066, 0.02 - i * 0.03, 0.0092], [0.024, 0.066, 0.02 - i * 0.03, 0.0005]], 10, [0.5, 0], 0xb83a2c); }
      irons(-0.57, 0.02, 0.074, 0.024); muzzle = -0.61; bore = 0.06;
    } else if (D.kind === 'smg') {
      const q = D.boxy;
      plate(q ? [[0.09, 0.004], [0.09, 0.076], [-0.2, 0.076], [-0.21, 0.066], [-0.21, 0.02], [-0.17, 0.004]] : [[0.1, 0.012], [0.1, 0.066], [0.09, 0.076], [-0.19, 0.076], [-0.2, 0.066], [-0.2, 0.03], [-0.12, 0.012], [-0.06, 0.002], [0.05, 0.002]], q ? 0.046 : 0.04, 0, q ? POLY : DARK, D.body, { b: fine ? 0.006 : 0 });
      plate([[-0.19, 0.01], [-0.19, 0.062], [-0.2, 0.068], [-0.31, 0.066], [-0.33, 0.058], [-0.33, 0.022], [-0.3, 0.008]], 0.046, 0, POLY, D.grip, { b: fine ? 0.01 : 0 }); if (fine) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box(s * 0.0232, 0.036, -0.215 - i * 0.016, 0.003, 0.03, 0.007, [0.9, 0], 0x161719, { bevel: 0.001 });
      if (fine) { box(q ? 0.022 : 0.019, 0.054, -0.06, 0.005, 0.018, 0.05, STEEL, 0x8a8d92); box(-0.026, 0.066, -0.16, 0.022, 0.009, 0.011, STEEL, K.steel); } screws([0.06, 0.026, q ? 0.023 : 0.02], [-0.03, 0.022, q ? 0.023 : 0.02]);
      rod(-0.36, -0.3, 0.052, 0.0095, STEEL, K.black); ring(-0.352, 0.052, 0.014, 0.026, DARK, K.black, 0.006); grip(0.045, D.grip); guard(-0.042, 0.022, 0.0, -0.034); rail(-0.18, 0.08, 0.079);
      for (const s of [-1, 1]) g.tube([[s * 0.017, 0.05, 0.08, 0.0052], [s * 0.017, 0.05, 0.27, 0.0052]], 8, STEEL, K.black); plate([[0.262, 0.07], [0.285, 0.072], [0.29, -0.05], [0.276, -0.058], [0.262, -0.03]], 0.034, 0, RUB, 0x2a2b2e, { b: fine ? 0.006 : 0 });
      magazine(-0.1, (q ? 0.19 : 0.175) * ext, q ? 0.03 : 0.025, q ? 0.046 : 0.036, D.curve, D.mag); plate([[-0.13, 0.02], [-0.13, -0.022], [-0.07, -0.026], [-0.066, 0.02]], q ? 0.04 : 0.035, 0, POLY, D.body);
      if (att !== 'reddot' && att !== 'scope') irons(-0.17, 0.06, 0.084, 0.024); else sight = 0.085; muzzle = -0.37; bore = 0.052;
    } else {
      const ak = D.kind === 'ak', lmg = D.kind === 'lmg', F = lmg ? -0.72 : D.heavy ? -0.68 : -0.64;
      if (ak) {
        plate([[0.11, 0.004], [0.11, 0.044], [-0.17, 0.05], [-0.175, 0.01], [-0.15, 0.0]], 0.036, 0, DARK, D.body); plate([[0.1, 0.044], [0.095, 0.066], [0.075, 0.078], [-0.1, 0.082], [-0.112, 0.07], [-0.112, 0.046]], 0.033, 0, STEEL, D.body, { b: fine ? 0.009 : 0 }); if (fine) for (const z of [-0.06, -0.02, 0.02, 0.06]) box(0, 0.077, z, 0.03, 0.006, 0.006, STEEL, D.body);
        plate([[-0.17, 0.006], [-0.17, 0.048], [-0.37, 0.05], [-0.38, 0.044], [-0.385, 0.016], [-0.3, 0.002]], 0.046, 0, WOOD, D.grip, { b: fine ? 0.01 : 0 }); g.tube([[0, 0.086, -0.125, 0.004], [0, 0.084, -0.14, 0.0165], [0, 0.084, -0.33, 0.0165], [0, 0.084, -0.345, 0.008]], seg, WOOD, D.grip); rod(-0.42, -0.34, 0.084, 0.009, STEEL, K.black);
        if (fine) for (const z of [-0.2, -0.235, -0.27]) for (const s of [-1, 1]) box(s * 0.0225, 0.046, z, 0.004, 0.008, 0.022, [0.9, 0], 0x140e0a, { bevel: 0.002 }); plate([[-0.37, 0.004], [-0.37, 0.094], [-0.39, 0.094], [-0.4, 0.05], [-0.395, 0.012]], 0.03, 0, DARK, K.black); plate([[-0.42, 0.045], [-0.43, 0.094], [-0.45, 0.094], [-0.47, 0.06], [-0.47, 0.045]], 0.026, 0, DARK, K.black);
        plate([[0.1, 0.044], [0.14, 0.036], [0.35, 0.02], [0.355, -0.092], [0.345, -0.1], [0.2, -0.04], [0.1, 0.0]], 0.034, 0, WOOD, D.grip, { b: fine ? 0.009 : 0 }); box(0, -0.036, 0.358, 0.034, 0.118, 0.01, DARK, K.black); grip(0.055, 0x4a2c1c, [0.5, 0], 0.95); guard(-0.06, 0.03, 0.0, -0.036);
        if (fine) { box(0.022, 0.06, -0.045, 0.02, 0.007, 0.008, STEEL, K.steel); g.tube([[0.03, 0.058, -0.045, 0.004], [0.036, 0.066, -0.05, 0.0045], [0.038, 0.073, -0.053, 0.001]], 7, STEEL, K.steel); box(0.0195, 0.03, 0.03, 0.003, 0.008, 0.095, STEEL, 0x4a4c50, { pitch: -0.1 }); box(0.0165, 0.057, -0.03, 0.004, 0.012, 0.06, STEEL, 0x8a8d92); } screws([0.08, 0.024, 0.018], [-0.02, 0.016, 0.018], [0.03, 0.014, 0.018], [-0.155, 0.024, 0.018]);
        magazine(-0.108, 0.2 * ext, 0.026, 0.066, D.curve, D.mag);
      } else {
        const wide = D.heavy || lmg ? 0.044 : 0.038, top = 0.084;
        plate([[0.115, 0.04], [0.115, 0.074], [0.105, top], [-0.175, top], [-0.18, 0.076], [-0.18, 0.036]], wide * 0.92, 0, DARK, D.heavy ? D.body : 0x565960, { b: fine ? 0.005 : 0 }); plate([[0.115, 0.01], [0.115, 0.04], [-0.18, 0.04], [-0.18, -0.012], [-0.165, -0.022], [-0.085, -0.022], [-0.075, 0.0], [0.06, 0.0]], wide, 0, DARK, D.body, { b: fine ? 0.005 : 0 });
        const hz = lmg ? -0.44 : -0.44; plate([[-0.18, 0.02], [-0.18, 0.078], [hz + 0.01, 0.078], [hz, 0.07], [hz, 0.03], [hz + 0.02, 0.018]], wide + 0.006, 0, POLY, D.body, { b: fine ? 0.011 : 0 });
        if (fine) for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { box(s * (wide / 2 + 0.0022), 0.049, -0.212 - i * 0.033, 0.005, 0.012, 0.021, [0.95, 0], 0x0e0f11, { bevel: 0.002 }); if (i < 6) box(0, 0.017, -0.212 - i * 0.033, 0.02, 0.006, 0.018, DARK, K.black); }
        rail(hz + 0.01, 0.1, top + 0.001); rod(F, hz + 0.005, 0.055, lmg || D.heavy ? 0.0125 : 0.0095, STEEL, K.black); box(0, 0.066, hz - 0.045, 0.02, 0.028, 0.02, DARK, K.black); rod(hz - 0.045, hz + 0.01, 0.078, 0.0045, STEEL, K.steel);
        rod(0.11, 0.24, 0.056, 0.0145, DARK, K.black); plate(lmg || D.heavy ? [[0.16, 0.074], [0.34, 0.07], [0.35, -0.07], [0.335, -0.076], [0.27, -0.03], [0.16, 0.016]] : [[0.19, 0.072], [0.32, 0.07], [0.33, -0.062], [0.315, -0.068], [0.27, -0.02], [0.2, 0.02], [0.185, 0.03]], 0.038, 0, POLY, D.body, { b: fine ? 0.009 : 0 }); box(0, 0.002, lmg || D.heavy ? 0.352 : 0.332, 0.038, 0.136, 0.014, RUB, 0x232427); if (fine && !D.heavy) box(0, 0.03, 0.255, 0.04, 0.012, 0.05, RUB, 0x18191b);
        grip(0.05, D.grip); guard(-0.058, 0.022, 0.002, -0.032); if (fine) { box(wide / 2 - 0.0005, 0.06, -0.05, 0.004, 0.02, 0.056, STEEL, 0x8a8d92); box(0, 0.078, 0.108, 0.034, 0.008, 0.016, STEEL, K.steel); g.tube([[wide / 2 - 0.004, 0.064, 0.055, 0.006], [wide / 2 + 0.008, 0.066, 0.06, 0.006], [wide / 2 + 0.008, 0.066, 0.06, 0.001]], 10, STEEL, K.steel); box(-wide / 2 - 0.001, 0.02, 0.05, 0.005, 0.007, 0.022, STEEL, K.steel, { pitch: 0.5 }); } screws([0.09, 0.022, wide / 2], [-0.16, 0.026, wide / 2], [-0.02, 0.016, wide / 2]);
        if (lmg) { mag.box(-0.012, -0.135, -0.12, 0.092, 0.125, 0.15, POLY, D.mag, { bevel: fine ? 0.008 : 0 }); mag.box(-0.012, -0.02, -0.12, 0.096, 0.012, 0.154, POLY, D.mag, { bevel: fine ? 0.004 : 0 }); for (let i = 0; i < (fine ? 8 : 0); i++) g.tube([[-0.052 + i * 0.005, 0.0 + i * 0.0068, -0.15, 0.0045], [-0.052 + i * 0.005, 0.0 + i * 0.0068, -0.1, 0.0045], [-0.052 + i * 0.005, 0.0 + i * 0.0068, -0.085, 0.002]], 7, BRASS, 0xc8a050);
          for (const s of [-1, 1]) (g.tube([[s * 0.012, 0.03, -0.55, 0.006], [s * 0.03, 0.01, -0.5, 0.0055], [s * 0.035, 0.002, -0.3, 0.005]], 7, DARK, K.black), box(s * 0.036, 0.0, -0.295, 0.016, 0.012, 0.024, RUB, 0x26272a)); g.tube([[0.0, 0.086, -0.24, 0.005], [0, 0.125, -0.235, 0.006], [0, 0.125, -0.15, 0.008], [0, 0.088, -0.14, 0.005]], 8, DARK, K.black); if (fine) for (let i = 0; i < 6; i++) ring(-0.48 - i * 0.03, 0.055, 0.0165, 0.008, DARK, K.black, 0.01); }
        else { magazine(-0.125, 0.175 * ext, D.heavy ? 0.03 : 0.025, D.heavy ? 0.075 : 0.062, D.curve, D.mag); }
      }
      brake(F - 0.02, 0.055, ak ? 0.0145 : 0.0135); muzzle = F - 0.055;
      const base = ak ? 0.094 : 0.0915; if (att !== 'reddot' && att !== 'scope') irons(ak ? -0.44 : -0.4, ak ? -0.135 : 0.07, base, 0.026); else sight = ak ? 0.088 : 0.0915;
      if (ak && att !== 'none' && att !== 'suppressor' && att !== 'extmag') rail(-0.1, 0.07, 0.086);
    }
    if (att === 'reddot') {
      const y = sight + 0.026, z = -0.03; box(0, sight + 0.006, z, 0.026, 0.012, 0.055, DARK, K.black); for (const s of [-1, 1]) box(s * 0.0185, y, z, 0.0045, 0.036, 0.034, DARK, K.black); box(0, y + 0.0185, z, 0.0415, 0.0045, 0.034, DARK, K.black); box(0, y - 0.0165, z, 0.0415, 0.0045, 0.034, DARK, K.black); g.tube([[0.021, y - 0.008, z, 0.006], [0.027, y - 0.008, z, 0.006], [0.027, y - 0.008, z, 0.0005]], 10, DARK, K.black);
      if (fine) g.add(new THREE.SphereGeometry(0.00085, 6, 5), new THREE.Matrix4().setPosition(0, y, z - 0.01), GLOW, 0xff2010); sight = y;
    } else if (att === 'scope') {
      const y = sight + 0.03, z = -0.04; rod(z - 0.05, z + 0.06, y, 0.015, DARK, K.black); g.tube([[0, y, z - 0.05, 0.015], [0, y, z - 0.07, 0.023], [0, y, z - 0.1, 0.023], [0, y, z - 0.1, 0.019], [0, y, z - 0.092, 0.019]], seg, DARK, K.black); g.tube([[0, y, z - 0.092, 0.019], [0, y, z - 0.092, 0.0005]], seg, GLASS, K.lens); g.tube([[0, y, z + 0.06, 0.015], [0, y, z + 0.066, 0.019], [0, y, z + 0.09, 0.019], [0, y, z + 0.09, 0.015], [0, y, z + 0.084, 0.015]], seg, DARK, K.black); g.tube([[0, y, z + 0.084, 0.0005], [0, y, z + 0.084, 0.015]], seg, GLASS, 0x20242c);
      box(0, sight + 0.01, z, 0.024, 0.02, 0.06, DARK, K.black); g.tube([[0, y + 0.012, z, 0.01], [0, y + 0.026, z, 0.01], [0, y + 0.026, z, 0.0005]], 12, DARK, K.black); sight = y;
    }
    if (att === 'suppressor') { g.tube([[0, bore, muzzle + 0.03, 0.012], [0, bore, muzzle + 0.025, 0.02], [0, bore, muzzle - 0.15, 0.02], [0, bore, muzzle - 0.155, 0.016], [0, bore, muzzle - 0.155, 0.006], [0, bore, muzzle - 0.14, 0.006]], seg, [0.6, 0.4], K.black); muzzle -= 0.155; }
    return { body: g, mag, muzzle, bore, sight };
  }

  let mat = null;
  const material = () => (mat ??= Level.plain());
  const mesh = (m, shadow = false) => { const q = new THREE.Mesh(m.build()[0], material()); q.castShadow = shadow; q.receiveShadow = shadow; return q; };
  function gun(id, att) {                                                   // в руках игрока: магазин отдельно, он снимается при перезарядке
    const p = gunParts(id, att, true), group = new THREE.Group(), body = mesh(p.body), hasMag = p.mag.cells.size > 0, mag = hasMag ? mesh(p.mag) : new THREE.Group();
    group.add(body, mag);
    return { group, mag, muzzle: new THREE.Vector3(0, p.bore, p.muzzle), sight: p.sight, dispose() { body.geometry.dispose(); mag.geometry?.dispose(); } };
  }
  const carried = new Map();
  function gunFar(id, att) {                                                // в руках бойца: один меш на всех
    const key = id + att;
    if (!carried.has(key)) { const p = gunParts(id, att, false), all = p.body, c = p.mag.cells.get(''), d = all.cells.get(''); if (c) { const b = d.p.length / 3; for (const k of ['p', 'n', 'u', 't', 'k']) for (const v of c[k]) d[k].push(v); for (const v of c.i) d.i.push(v + b); } carried.set(key, { geo: all.build()[0], muzzle: new THREE.Vector3(0, p.bore, p.muzzle) }); }
    return carried.get(key);
  }

  const TEAM = [
    { cloth: 0x8e9268, vest: 0x5c6046, helmet: 0x6f7450, band: 0x3a8ae8, pack: 0x666a4a },
    { cloth: 0x6c6a72, vest: 0x35363c, helmet: 0x46474e, band: 0xff5a34, pack: 0x404148 },
  ];
  // Кисть в перчатке, сжимающая цилиндр вдоль −z; side: 1 — правая, −1 — левая
  function hand(m, at, side, o) {
    const T = (x, y, z) => { const v = new THREE.Vector3(x * side, y, z).applyMatrix4(at); return [v.x, v.y, v.z]; }, G = [0.85, 0], c = 0x4a4438, seg = o.seg;
    const bone = o.bone === undefined ? [] : [o.bone, 1];
    const tube = (pts) => m.tube(pts.map(([x, y, z, a, b]) => [...T(x, y, z), a, b ?? a, ...bone]), seg, G, c);
    tube([[0, 0, 0.062, 0.004], [0, 0, 0.06, 0.031, 0.027], [0.001, 0.002, 0.03, 0.031, 0.022], [0.002, 0.004, 0, 0.041, 0.021], [0.002, 0.003, -0.03, 0.043, 0.019], [0.002, 0, -0.046, 0.036, 0.014], [0.002, 0, -0.05, 0.004]]);   // ладонь
    for (let i = 0; i < 4; i++) { const x = -0.031 + i * 0.021, l = [0.9, 1.05, 1, 0.8][i], r = 0.0102 - (i === 3 ? 0.0012 : 0); tube([[x, 0.0, -0.036, r], [x, 0.002, -0.056 * l - 0.008, r], [x, -0.016, -0.078 * l, r * 0.97], [x, -0.042, -0.072 * l, r * 0.9], [x, -0.054, -0.05 * l, r * 0.84], [x, -0.055, -0.042 * l, 0.002]]); }
    tube([[-0.034, -0.004, 0.02, 0.013], [-0.05, -0.018, -0.004, 0.0125], [-0.046, -0.036, -0.03, 0.0112], [-0.034, -0.044, -0.046, 0.0095], [-0.03, -0.045, -0.052, 0.002]]);
    if (seg > 8) for (let i = 0; i < 4; i++) { const q = T(-0.031 + i * 0.021, 0.008, -0.036); m.add(new THREE.SphereGeometry(0.0108, 8, 6), new THREE.Matrix4().compose(new THREE.Vector3(...q), new THREE.Quaternion(), new THREE.Vector3(0.9, 0.55, 1.2)), [0.6, 0], 0x2c2a26); } // накладки на костяшках
  }
  /* Положение кисти: back — куда от ладони смотрит тыльная сторона, arm — куда уходит предплечье, at — середина того, что держит рука */
  function grasp(at, back, arm, deep) {
    const y = new THREE.Vector3(...back).normalize(), z = new THREE.Vector3(...arm); z.addScaledVector(y, -z.dot(y)).normalize(); const x = y.clone().cross(z), M = new THREE.Matrix4().makeBasis(x, y, z);
    return M.setPosition(new THREE.Vector3(0, -(deep ?? 0.046), -0.034).applyMatrix4(M).negate().add(new THREE.Vector3(...at)));
  }
  const HOLD = {
    grip: (k = 0) => grasp([0, -0.05, 0.036 + k], [1, 0.05, 0.25], [0.42, -0.5, 0.9], 0.036),                   // правая на рукоятке
    fore: (x, y, z, deep) => grasp([x, y, z], [-0.45, -0.7, -0.5], [-0.42, -0.68, 0.75], deep),                    // левая под цевьём
    both: () => grasp([0.006, -0.062, 0.03], [-1, -0.1, 0.1], [-0.55, -0.45, 0.8], 0.05),                      // левая поверх правой на пистолете
  };
  // Рука игрока: рукав со складками и кисть; начало — в ладони, рукав уходит в +z
  function arm(team, side) {
    const m = new Mesher(), t = TEAM[team];
    hand(m, new THREE.Matrix4(), side, { seg: 10 });
    const P = [[0, 0, 0.05, 0.034]]; for (let i = 0; i < 12; i++) { const k = i / 11; P.push([0.004 * Math.sin(i * 2.1), -0.004 - k * 0.012, 0.075 + k * 0.36, 0.04 + k * 0.02 + Math.sin(i * 2.6) * 0.0028, 0.037 + k * 0.02 + Math.cos(i * 2.2) * 0.0028]); } m.tube(P, 18, [0.95, 0, 1], t.cloth);
    m.tube([[0, 0, 0.056, 0.036], [0, 0, 0.06, 0.0425], [0, 0, 0.092, 0.044], [0, 0, 0.096, 0.04]], 18, [0.85, 0], 0x38342c);
    if (side < 0) { m.tube([[0, 0.0, 0.1, 0.0435], [0, 0, 0.104, 0.0455], [0, 0, 0.122, 0.046], [0, 0, 0.126, 0.0445]], 18, [0.7, 0], 0x1c1d1f); m.box(0, 0.042, 0.113, 0.034, 0.01, 0.036, [0.4, 0.3], 0x2a2c30, { bevel: 0.003 }); m.box(0, 0.052, 0.113, 0.025, 0.001, 0.026, [0.1, 0, 0, 0.12], 0x80c0a0); }
    return mesh(m);
  }
  function knife() {
    const g = new THREE.Group(), m = new Mesher(); m.plate([[0.04, -0.012], [0.04, 0.014], [-0.06, 0.014], [-0.06, -0.012]], 0.024, 0.006, 0, 0, -0.02, RUB, 0x2a2b2e); m.box(0, -0.02, -0.088, 0.03, 0.044, 0.01, STEEL, K.steel, { bevel: 0.003 }); m.plate([[0, -0.014], [0, 0.014], [-0.13, 0.013], [-0.17, 0.0], [-0.14, -0.012]], 0.005, 0.0018, 0, 0, -0.092, [0.22, 0.95], 0xd0d4d8);
    g.add(mesh(m), arm(0, 1)); return g;
  }
  function forget() { mat?.dispose(); mat = null; for (const c of carried.values()) c.geo.dispose(); carried.clear(); }
  return { gun, gunFar, gunParts, arm, hand, grasp, HOLD, knife, TEAM, material, mesh, forget, DARK, STEEL, RUB, K };
})();
