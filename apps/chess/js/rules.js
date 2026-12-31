'use strict';
/* Правила шахмат без экрана: ходы, шах и мат, ничьи, запись FEN, SAN и PGN. Проверяет Node (tests/chess.test.mjs), берут и экран, и фоновый поток.
 * Доска — 128 клеток (0x88): клетка = ряд * 16 + вертикаль, a1 = 0, h8 = 119; чужая половина ловится как i & 0x88. Белые 1…6 (пешка, конь, слон, ладья, ферзь, король), чёрные — с минусом.
 * Ход — число: откуда | куда << 7 | во что превратилась << 14 | вид << 17 (1 взятие на проходе, 2 рокировка, 3 пешка на две клетки). */
const makeChess = function () {
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', LET = ' PNBRQK', RU = ['', '', 'К', 'С', 'Л', 'Ф', 'Кр'];
  const DIR = [[], [], [33, 31, 18, 14, -33, -31, -18, -14], [17, 15, -17, -15], [16, 1, -16, -1], [17, 15, -17, -15, 16, 1, -16, -1], [17, 15, -17, -15, 16, 1, -16, -1]];
  const from = m => m & 127, to = m => m >> 7 & 127, promo = m => m >> 14 & 7, kind = m => m >> 17 & 3, name = i => 'abcdefgh'[i & 7] + ((i >> 4) + 1), sq = s => /^[a-h][1-8]$/.test(s) ? s.charCodeAt(0) - 97 + (s.charCodeAt(1) - 49) * 16 : -1;
  const CR = new Uint8Array(128).fill(15); CR[0] = 13; CR[4] = 12; CR[7] = 14; CR[112] = 7; CR[116] = 3; CR[119] = 11;      // что остаётся от рокировок, когда клетку тронули
  /* Числа Зобриста: ключ позиции из двух половин. */
  let q = 88172645; const rnd = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return q; }, Z1 = new Int32Array(13 * 128 + 160), Z2 = new Int32Array(13 * 128 + 160); for (let i = 0; i < Z1.length; i++) { Z1[i] = rnd(); Z2[i] = rnd(); }
  const ZC = 13 * 128, ZE = ZC + 16, ZS = ZE + 128, flip = (S, v, i) => { const k = (v + 6) * 128 + i; S.z1 ^= Z1[k]; S.z2 ^= Z2[k]; }, mix = (S, k) => { S.z1 ^= Z1[k]; S.z2 ^= Z2[k]; };

  /** Позиция из записи FEN; непонятная или невозможная — null. */
  function load(fen) {
    const f = String(fen || START).trim().split(/\s+/), rows = f[0].split('/'), S = { b: new Int8Array(128), s: f[1] === 'b' ? -1 : 1, c: 0, ep: -1, h: 0, n: 1, k: [-1, -1], z1: 0, z2: 0, u: [] }; if (rows.length !== 8 || f[1] && !/^[wb]$/.test(f[1])) return null;
    for (let r = 0; r < 8; r++) { let x = 0; for (const ch of rows[r]) { if (/[1-8]/.test(ch)) { x += +ch; continue; } const v = LET.indexOf(ch.toUpperCase()); if (v < 1 || x > 7) return null; const i = (7 - r) * 16 + x++, p = ch === ch.toUpperCase() ? v : -v; if (v === P && (r === 0 || r === 7)) return null; if (v === K) { if (S.k[p > 0 ? 0 : 1] >= 0) return null; S.k[p > 0 ? 0 : 1] = i; } S.b[i] = p; flip(S, p, i); } if (x !== 8) return null; }
    if (S.k[0] < 0 || S.k[1] < 0) return null;
    const c = f[2] || '-', b = S.b; if (c.includes('K') && b[4] === K && b[7] === R) S.c |= 1; if (c.includes('Q') && b[4] === K && b[0] === R) S.c |= 2; if (c.includes('k') && b[116] === -K && b[119] === -R) S.c |= 4; if (c.includes('q') && b[116] === -K && b[112] === -R) S.c |= 8;
    const e = sq(f[3] || '-'); if (e >= 0 && (e >> 4) === (S.s > 0 ? 5 : 2) && !b[e] && b[e - 16 * S.s] === -S.s && near(b, e, S.s)) S.ep = e;
    S.h = Math.max(0, parseInt(f[4], 10) || 0); S.n = Math.max(1, parseInt(f[5], 10) || 1); mix(S, ZC + S.c); if (S.ep >= 0) mix(S, ZE + S.ep); if (S.s < 0) mix(S, ZS);
    return attacked(S, S.k[S.s > 0 ? 1 : 0], S.s) ? null : S;
  }
  /** Есть ли пешка стороны s, которая бьёт клетку e. */
  const near = (b, e, s) => { const l = e - 17 * s, r = e - 15 * s; return !(l & 0x88) && b[l] === s || !(r & 0x88) && b[r] === s; };
  function save(S) {
    let o = ''; for (let r = 7; r >= 0; r--) { let e = 0; for (let x = 0; x < 8; x++) { const v = S.b[r * 16 + x]; if (!v) { e++; continue; } if (e) o += e; e = 0; o += v > 0 ? LET[v] : LET[-v].toLowerCase(); } if (e) o += e; if (r) o += '/'; }
    return `${o} ${S.s > 0 ? 'w' : 'b'} ${(S.c & 1 ? 'K' : '') + (S.c & 2 ? 'Q' : '') + (S.c & 4 ? 'k' : '') + (S.c & 8 ? 'q' : '') || '-'} ${S.ep >= 0 ? name(S.ep) : '-'} ${S.h} ${S.n}`;
  }
  /** Бьёт ли сторона s клетку i. */
  function attacked(S, i, s) {
    const b = S.b; if (near(b, i, s)) return true; let d, j, v; const n = DIR[N], a = DIR[Q];
    for (d = 0; d < 8; d++) { j = i + n[d]; if (!(j & 0x88) && b[j] === s * N) return true; }
    for (d = 0; d < 8; d++) { const g = a[d]; j = i + g; if (j & 0x88) continue; if (b[j] === s * K) return true; while (!(j & 0x88) && !b[j]) j += g; if (!(j & 0x88)) { v = b[j] * s; if (v === Q || v === (d < 4 ? B : R)) return true; } }
    return false;
  }
  const check = S => attacked(S, S.k[S.s > 0 ? 0 : 1], -S.s);
  /** Ходы без проверки на шах; caps — только взятия и превращения в ферзя. */
  function pseudo(S, caps) {
    const b = S.b, s = S.s, out = []; let i, j, d;
    for (i = 0; i < 120; i++) {
      if (i & 8) { i += 7; continue; } const v = b[i] * s; if (v <= 0) continue;
      if (v === P) {
        const last = (i >> 4) === (s > 0 ? 6 : 1), put = t => { if (last) { out.push(i | t << 7 | Q << 14); if (!caps) out.push(i | t << 7 | N << 14, i | t << 7 | R << 14, i | t << 7 | B << 14); } else out.push(i | t << 7); };
        j = i + 16 * s; if (!b[j]) { if (!caps || last) put(j); if (!caps && (i >> 4) === (s > 0 ? 1 : 6) && !b[j + 16 * s]) out.push(i | j + 16 * s << 7 | 3 << 17); }
        for (d = -1; d < 2; d += 2) { j = i + 16 * s + d; if (j & 0x88) continue; if (b[j] * s < 0) put(j); else if (j === S.ep) out.push(i | j << 7 | 1 << 17); }
        continue;
      }
      const D = DIR[v], slide = v > N && v < K;
      for (d = 0; d < D.length; d++) { j = i + D[d]; while (!(j & 0x88)) { const w = b[j] * s; if (w > 0) break; if (w < 0) { out.push(i | j << 7); break; } if (!caps) out.push(i | j << 7); if (!slide) break; j += D[d]; } }
      if (v === K && !caps) { const c = s > 0 ? S.c : S.c >> 2; if (c && !attacked(S, i, -s)) { if (c & 1 && !b[i + 1] && !b[i + 2] && !attacked(S, i + 1, -s)) out.push(i | i + 2 << 7 | 2 << 17); if (c & 2 && !b[i - 1] && !b[i - 2] && !b[i - 3] && !attacked(S, i - 1, -s)) out.push(i | i - 2 << 7 | 2 << 17); } }
    }
    return out;
  }
  function make(S, m) {
    const b = S.b, f = m & 127, t = m >> 7 & 127, w = m >> 17 & 3, s = S.s, v = b[f]; let x = b[t], y = t; if (w === 1) { y = t - 16 * s; x = b[y]; }
    S.u.push([m, x, S.c, S.ep, S.h, S.z1, S.z2]);
    flip(S, v, f); b[f] = 0; if (x) { flip(S, x, y); b[y] = 0; } const p = m >> 14 & 7 ? s * (m >> 14 & 7) : v; b[t] = p; flip(S, p, t);
    if (v === s * K) { S.k[s > 0 ? 0 : 1] = t; if (w === 2) { const a = t > f ? t + 1 : t - 2, c = t > f ? t - 1 : t + 1; b[a] = 0; b[c] = s * R; flip(S, s * R, a); flip(S, s * R, c); } }
    if (S.ep >= 0) mix(S, ZE + S.ep); S.ep = -1; if (w === 3 && near(b, t - 16 * s, -s)) { S.ep = t - 16 * s; mix(S, ZE + S.ep); }
    const c = S.c & CR[f] & CR[t]; if (c !== S.c) { mix(S, ZC + S.c); S.c = c; mix(S, ZC + c); }
    S.h = x || v === s * P ? 0 : S.h + 1; if (s < 0) S.n++; S.s = -s; mix(S, ZS);
  }
  function undo(S) {
    const [m, x, c, ep, h, z1, z2] = S.u.pop(), b = S.b, f = m & 127, t = m >> 7 & 127, w = m >> 17 & 3, s = -S.s; S.s = s; if (s < 0) S.n--; const v = m >> 14 & 7 ? s * P : b[t]; b[t] = 0; b[f] = v;
    if (x) b[w === 1 ? t - 16 * s : t] = x; if (v === s * K) { S.k[s > 0 ? 0 : 1] = f; if (w === 2) { b[t > f ? t - 1 : t + 1] = 0; b[t > f ? t + 1 : t - 2] = s * R; } }
    S.c = c; S.ep = ep; S.h = h; S.z1 = z1; S.z2 = z2; return m;
  }
  /** Пустой ход — для перебора: проверить, есть ли угроза. */
  function pass(S) { S.u.push([0, 0, S.c, S.ep, S.h, S.z1, S.z2]); if (S.ep >= 0) mix(S, ZE + S.ep); S.ep = -1; S.s = -S.s; S.h++; mix(S, ZS); }
  function unpass(S) { const [, , c, ep, h, z1, z2] = S.u.pop(); S.s = -S.s; S.c = c; S.ep = ep; S.h = h; S.z1 = z1; S.z2 = z2; }
  const safe = (S, m) => { make(S, m); const ok = !attacked(S, S.k[S.s > 0 ? 1 : 0], S.s); undo(S); return ok; }, moves = S => pseudo(S).filter(m => safe(S, m)), any = S => pseudo(S).some(m => safe(S, m));
  /** Поставить партию заново: повторения считаются по настоящим возможностям — взятие на проходе важно, только если оно законно. */
  const key = S => { if (S.ep >= 0 && !moves(S).some(m => kind(m) === 1)) { const e = S.ep; mix(S, ZE + e); const k = S.z1 + ',' + S.z2; mix(S, ZE + e); return k; } return S.z1 + ',' + S.z2; };
  /** Фигур не хватит для мата ни у кого: короли одни, с одним конём или слоном, либо слоны только одного цвета. */
  function dry(S) { let n = 0, c = [0, 0]; for (let i = 0; i < 120; i++) { if (i & 0x88) continue; const v = Math.abs(S.b[i]); if (!v || v === K) continue; if (v === N) n++; else if (v === B) c[(i >> 4) + (i & 7) & 1]++; else return false; } return n + c[0] + c[1] <= 1 || !n && (!c[0] || !c[1]); }
  /** Чем кончилась партия: '' — идёт; mate, stale, dry, fifty, triple. keys — ключи всех позиций, последняя — текущая. */
  function over(S, keys) { if (!any(S)) return check(S) ? 'mate' : 'stale'; if (dry(S)) return 'dry'; if (S.h >= 100) return 'fifty'; if (keys) { const k = keys[keys.length - 1]; if (keys.filter(x => x === k).length >= 3) return 'triple'; } return ''; }

  /* ── Запись ходов ── */
  const uci = m => name(from(m)) + name(to(m)) + (promo(m) ? LET[promo(m)].toLowerCase() : ''), byUci = (S, u) => moves(S).find(m => uci(m) === u) || 0;
  /** SAN: латинские буквы — для файлов, ru — для экрана (Кf3, Лad1, е8Ф не пишем: вертикали всегда латинские). */
  function san(S, m, ru) {
    const f = from(m), t = to(m), v = Math.abs(S.b[f]), L = ru ? RU : LET, hit = S.b[t] || kind(m) === 1; let o;
    if (kind(m) === 2) o = t > f ? 'O-O' : 'O-O-O';
    else if (v === P) o = (hit ? name(f)[0] + 'x' : '') + name(t) + (promo(m) ? '=' + L[promo(m)] : '');
    else { let add = ''; const same = moves(S).filter(x => to(x) === t && from(x) !== f && S.b[from(x)] === S.b[f]); if (same.length) add = !same.some(x => (from(x) & 7) === (f & 7)) ? name(f)[0] : !same.some(x => from(x) >> 4 === f >> 4) ? name(f)[1] : name(f); o = L[v] + add + (hit ? 'x' : '') + name(t); }
    make(S, m); if (check(S)) o += any(S) ? '+' : '#'; undo(S); return ru ? o.replace(/O/g, '0') : o;
  }
  /** Ход из записи: понимает латинские и русские буквы, 0-0, лишние и пропущенные + # ! ?. */
  function parse(S, text) {
    let t = String(text).trim().replace(/[+#!?]+$/g, '').replace(/[–—]/g, '-').replace(/^Кр/, 'K').replace(/^К/, 'N').replace(/^С/, 'B').replace(/^Л/, 'R').replace(/^Ф/, 'Q').replace(/=?Ф$/, '=Q').replace(/=?Л$/, '=R').replace(/=?С$/, '=B').replace(/=?К$/, '=N').replace(/х|:/g, 'x'); const all = moves(S);
    if (/^[0OО]-[0OО](-[0OО])?$/.test(t)) return all.find(m => kind(m) === 2 && (to(m) & 7) === (t.length > 3 ? 2 : 6)) || 0;
    const x = /^([KQRBN]?)([a-h]?)([1-8]?)x?-?([a-h][1-8])(?:=?([QRBN]))?$/.exec(t); if (!x) return 0; const v = LET.indexOf(x[1] || 'P'), p = x[5] ? LET.indexOf(x[5]) : 0;
    const l = all.filter(m => Math.abs(S.b[from(m)]) === v && name(to(m)) === x[4] && promo(m) === p && (!x[2] || name(from(m))[0] === x[2]) && (!x[3] || name(from(m))[1] === x[3])); return l.length === 1 ? l[0] : 0;
  }
  /** Партия в PGN. g: { tags, start (FEN или ''), moves — ходы числами, res }. */
  function toPgn(g) {
    const S = load(g.start), T = { Event: 'KuApp', Site: 'KuApp', Date: '????.??.??', Round: '-', White: '?', Black: '?', ...g.tags, Result: g.res || '*' }; if (g.start && g.start !== START) { T.SetUp = '1'; T.FEN = g.start; } const w = [];
    g.moves.forEach((m, i) => { if (S.s > 0) w.push(S.n + '.'); else if (!i) w.push(S.n + '...'); w.push(san(S, m)); make(S, m); }); w.push(T.Result); const rows = ['']; for (const x of w) if ((rows[rows.length - 1] + ' ' + x).length > 78) rows.push(x); else rows[rows.length - 1] = (rows[rows.length - 1] + ' ' + x).trim();
    return Object.entries(T).map(([k, v]) => `[${k} "${String(v).replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ')}"]`).join('\n') + '\n\n' + rows.join('\n') + '\n';
  }
  /** Первая партия из текста PGN: { tags, start, moves, res } или { err } с тем, на чём споткнулись. */
  function ofPgn(text) {
    const src = String(text || '').replace(/^\ufeff/, ''), tags = {}, body = []; let inside = false, done = false; for (const l of src.split(/\r?\n/)) { const t = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/.exec(l); if (t && !done) { if (inside) { done = true; break; } tags[t[1]] = t[2].replace(/\\(.)/g, '$1'); } else if (l.trim() && !/^%/.test(l)) { inside = true; body.push(l.replace(/;.*$/, '')); } }
    let s = body.join(' ').replace(/\{[^}]*\}/g, ' '), was; do { was = s; s = s.replace(/\([^()]*\)/g, ' '); } while (s !== was); const start = tags.FEN || '', S = load(start); if (!S) return { err: 'Начальная позиция не читается' }; const l = []; let res = '';
    for (const w of s.replace(/\$\d+/g, ' ').replace(/(\d+)\.+/g, ' ').split(/\s+/)) { if (!w) continue; if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)) { res = w; break; } const m = parse(S, w); if (!m) return { err: `Ход ${S.n}${S.s > 0 ? '' : '…'} «${w.slice(0, 12)}» не читается` }; l.push(m); make(S, m); if (l.length > 1200) return { err: 'Партия слишком длинная' }; }
    return l.length || tags.FEN ? { tags, start, moves: l, res: res || (/^(1-0|0-1|1\/2-1\/2)$/.test(tags.Result) ? tags.Result : '*') } : { err: 'Ходов в тексте нет' };
  }
  const perft = (S, d) => { const l = moves(S); if (d < 2) return d ? l.length : 1; let n = 0; for (const m of l) { make(S, m); n += perft(S, d - 1); undo(S); } return n; };
  return { START, LET, RU, P, N, B, R, Q, K, DIR, load, save, moves, any, pseudo, make, undo, pass, unpass, attacked, check, over, dry, key, from, to, promo, kind, name, sq, uci, byUci, san, parse, toPgn, ofPgn, perft };
};
if (typeof module !== 'undefined') module.exports = { makeChess };
