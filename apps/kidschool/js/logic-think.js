'use strict';
/* Счёт, весы, фигуры, отличия и загадки «Кто где живёт» — без экрана: разбор заданий и решатели. Верных ответов в курсах нет, их находит этот файл.
 * Проверяет tests/kidthink.test.mjs: решение есть и единственное там, где это важно. */
const Think = (() => {
  const sum = l => l.reduce((a, b) => a + b, 0), uniq = l => [...new Set(l)], perms = l => l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [x, ...p])), ints = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  /** Постоянный «случайный» порядок: одно задание всегда выглядит одинаково. */
  function mix(l, seed) { let n = 7; for (const c of String(seed)) n = (n * 31 + c.charCodeAt(0)) % 2147483647; l = l.slice(); for (let i = l.length - 1; i > 0; i--) { n = n * 48271 % 2147483647; const j = n % (i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }

  /* ── Счёт ── */
  /** Значение выражения: + − * / и скобки. */
  function val(s) {
    let i = 0; const t = String(s).match(/\d+|[-+*/()]/g), one = () => { const x = t[i++]; if (x !== '(') return +x; const v = add(); i++; return v; }, mul = () => { let v = one(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * one() : v / one(); return v; }, add = () => { let v = mul(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + mul() : v - mul(); return v; };
    return add();
  }
  /** Предметы на картинке: 'apple:5 pear:3' → список. */
  const things = q => mix(q.q.split(' ').flatMap(x => { const [k, n] = x.split(':'); return Array(+n).fill(k); }), q.q), tally = q => things(q).filter(x => !q.find || q.find.split(' ').includes(x)).length;
  /** Четыре числа рядом с верным. */
  const near = n => { const a = Math.max(0, n - 1 - n % 3); return ints(a, a + 3); };
  /** Какая тарелка: больше всех, меньше всех или поровну с образцом q.as. */
  const more = q => { const n = q.l.map(x => +x.split(':')[1]), v = q.ask === 'max' ? Math.max(...n) : q.ask === 'min' ? Math.min(...n) : +q.as.split(':')[1]; return n.filter(x => x === v).length === 1 ? n.indexOf(v) : -1; };
  const sign = q => { const d = val(q.l) - val(q.r); return d < 0 ? '<' : d > 0 ? '>' : '='; };
  /** Клетки числового ряда, домика, пирамиды или квадрата: [[число или null]] по строкам. */
  const cellsOf = q => q.b.split('/').map(r => r.trim().split(/\s+/).map(x => x === '?' ? null : +x));
  const MAGIC = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  /** Ряд по правилу: '+3', '*2', '+5-2' (по очереди), 'sum' (сумма двух прошлых), 'up' (прибавляем 1, 2, 3…), 'sq' (квадраты). */
  function series(a, n, rule, b) { const l = [a], ops = rule.match(/[-+*]\d+/g); if (rule === 'sq') return ints(a, a + n - 1).map(x => x * x); if (rule === 'sum') l.push(b); while (l.length < n) { const x = l[l.length - 1], k = l.length - 1; if (rule === 'sum') l.push(x + l[l.length - 2]); else if (rule === 'up') l.push(x + k + 1); else { const o = ops[k % ops.length], v = +o.slice(1); l.push(o[0] === '+' ? x + v : o[0] === '-' ? x - v : x * v); } } return l; }
  /** Все решения задания с пустыми клетками — списки чисел подряд по строкам. */
  function fill(q) {
    const rows = cellsOf(q), f = rows.flat(), fits = l => l.every((x, i) => f[i] === null || f[i] === x);
    if (q.k === 'row') { const out = []; for (let a = 0; a <= 120; a++) for (const b of q.rule === 'sum' ? ints(0, 60) : [0]) { const l = series(a, f.length, q.rule, b); if (fits(l)) out.push(l); } return out; }
    if (q.k === 'magic') { const hole = f.flatMap((x, i) => x === null ? [i] : []), rest = ints(1, 9).filter(x => !f.includes(x)); return perms(rest).map(p => { const l = f.slice(); hole.forEach((i, k) => { l[i] = p[k]; }); return l; }).filter(l => MAGIC.every(m => sum(m.map(i => l[i])) === 15)); }
    let l = f.slice(), go = true; if (q.k === 'house') { l = rows.flatMap(([a, b]) => q.op === '*' ? [a ?? q.to / b, b ?? q.to / a] : [a ?? q.to - b, b ?? q.to - a]); return l.every(x => Number.isInteger(x) && x >= 0) && fits(l) ? [l] : []; }
    const at = (r, c) => r * (r + 1) / 2 + c; while (go) { go = false; for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c <= r; c++) { const t = at(r, c), a = at(r + 1, c), b = a + 1, n = [t, a, b].filter(i => l[i] === null).length; if (n === 1) { go = true; if (l[t] === null) l[t] = l[a] + l[b]; else if (l[a] === null) l[a] = l[t] - l[b]; else l[b] = l[t] - l[a]; } else if (!n && l[t] !== l[a] + l[b]) return []; } }
    return l.some(x => x === null || x < 0) ? [] : [l];
  }
  /** Наборы из q.n карточек с нужной суммой или произведением — номера карточек. */
  function pick(q) { const out = []; const go = (i, l) => { if (l.length === q.n) { const v = l.map(k => q.c[k]); if ((q.op === '*' ? v.reduce((a, b) => a * b, 1) : sum(v)) === q.to) out.push(l); return; } for (let k = i; k < q.c.length; k++) go(k + 1, [...l, k]); }; go(0, []); return out; }

  /* ── Весы: 'pear*2+3' — две груши и гиря 3; 'a|b' — чаши ── */
  const side = s => s.split('+').filter(Boolean).map(x => { const [k, n] = x.split('*'); return /^\d+$/.test(k) ? { num: +k, n: 1 } : { k, n: +(n || 1) }; }), weigh = (s, w) => sum(side(s).map(x => x.num ?? x.n * w[x.k])), names = l => uniq(l.join('|').split(/[|+]/).map(x => x.split('*')[0]).filter(x => /^[a-z]/.test(x)));
  const tilt = (s, w) => { const [a, b] = s.split('|'); return Math.sign(weigh(a, w) - weigh(b, w)); };
  /** Все веса от 1 до m, при которых весы стоят именно так. */
  function worlds(s, want, m) { const k = names(s), out = [], w = {}; const go = i => { if (i === k.length) { if (s.every((x, j) => tilt(x, w) === want[j])) out.push({ ...w }); return; } for (let v = 1; v <= m; v++) { w[k[i]] = v; go(i + 1); } }; go(0); return out; }
  /** Кто тяжелее всех (ask max) или легче всех (min) — по одним только наклонам; не следует из весов — ''. */
  function heavy(q) { const k = names(q.s), l = uniq(worlds(q.s, q.s.map(x => tilt(x, q.w)), k.length + 2).map(w => { const v = k.map(x => w[x]), m = q.ask === 'min' ? Math.min(...v) : Math.max(...v); return k.filter(x => w[x] === m).join(); })); return l.length === 1 && !l[0].includes(',') ? l[0] : ''; }
  /** Порядок от лёгкого к тяжёлому, если он один. */
  function rank(q) { const k = names(q.s), l = uniq(worlds(q.s, q.s.map(x => tilt(x, q.w)), k.length + 1).map(w => uniq(k.map(x => w[x])).length < k.length ? '=' : k.slice().sort((a, b) => w[a] - w[b]).join())); return l.length === 1 && l[0] !== '=' ? l[0].split(',') : null; }
  /** Гири q.g к грузу q.to слева: для каждой 1 — направо, −1 — к грузу, 0 — в стороне. */
  function balance(q) { const out = []; const go = (i, l, s) => { if (i === q.g.length) { if (s === q.to) out.push(l); return; } for (const x of q.both ? [0, 1, -1] : [0, 1]) go(i + 1, [...l, x], s + x * q.g[i]); }; go(0, [], 0); return out; }
  /** Весы в равновесии: чему равно ask. 'melon:apple' — сколько яблок в арбузе, 'cube' — сколько весит. Список возможных ответов. */
  function swap(q) { const [a, b] = q.ask.split(':'); return uniq(worlds(q.s, q.s.map(() => 0), q.m || 24).map(w => weigh(a, w) / (b ? w[b] : 1))); }

  /* ── Фальшивая монета. Состояние: u — неясно какая, h — может быть тяжелее, l — может быть легче, g — точно настоящие ── */
  const memo = {};
  /** Лучшее взвешивание: [uЛ, uП, hЛ, hП, lЛ, lП, gЛ, gП] или null, если за w раз наверняка не найти. */
  function plan(u, h, l, g, w) {
    if (u + h + l <= 1) return []; if (!w || u * 2 + h + l > 3 ** w + 1) return null; const id = [u, h, l, g, w].join(); if (id in memo) return memo[id]; const ok = (...a) => plan(...a, w - 1) !== null, n = u + h + l + g; memo[id] = null;
    for (let ul = 0; ul <= u; ul++) for (let ur = 0; ur <= Math.min(u - ul, ul); ur++) for (let hl = 0; hl <= h; hl++) for (let hr = 0; hr <= h - hl; hr++) for (let ll = 0; ll <= l; ll++) for (let lr = 0; lr <= l - ll; lr++) {
      const d = ul + hl + ll - ur - hr - lr, x = ul + ur + hl + hr + ll + lr; if (!x || Math.abs(d) > g) continue; const a = u - ul - ur, b = h - hl - hr, c = l - ll - lr;
      if (ok(a, b, c, n - a - b - c) && ok(0, ul + hl, ur + lr, n - ul - hl - ur - lr) && ok(0, ur + hr, ul + ll, n - ur - hr - ul - ll)) return memo[id] = [ul, ur, hl, hr, ll, lr, Math.max(0, -d), Math.max(0, d)];
    }
    return null;
  }
  const coins = q => Array.from({ length: q.n }, () => q.sign === 'light' ? 'l' : q.sign === 'heavy' ? 'h' : 'u'), count = s => ['u', 'h', 'l', 'g'].map(k => s.filter(x => x === k).length), left = s => s.filter(x => x !== 'g').length;
  /** Что станет известно после взвешивания: r = 1 — левая чаша ниже, −1 — правая, 0 — поровну. */
  const after = (s, L, R, r) => s.map((x, i) => { const on = L.includes(i) ? 1 : R.includes(i) ? -1 : 0; if (x === 'g') return x; if (!r) return on ? 'g' : x; if (!on) return 'g'; const k = on === r ? 'h' : 'l'; return x === 'u' || x === k ? k : 'g'; });
  /** Весы отвечают так, чтобы угадать было нельзя: берём самый трудный из возможных ответов. */
  function answer(s, L, R, w) { let best = null; for (const r of [0, 1, -1]) { const t = after(s, L, R, r), n = left(t); if (!n) continue; const v = (plan(...count(t), w) ? 0 : 100) + n; if (!best || v > best.v) best = { v, r, s: t }; } return best; }
  /** Куда положить монеты по лучшему плану: { L, R }. */
  function place(s, w) { const p = plan(...count(s), w); if (!p || !p.length) return null; const L = [], R = [], by = k => s.flatMap((x, i) => x === k ? [i] : []); ['u', 'h', 'l', 'g'].forEach((k, j) => { const l = by(k); L.push(...l.slice(0, p[j * 2])); R.push(...l.slice(p[j * 2], p[j * 2] + p[j * 2 + 1])); }); return { L, R }; }

  /* ── Танграм. Клетка поделена диагоналями на четыре уголка — из них состоит любая фигура ── */
  const PIECES = { A: '0,0 4,0 2,2', B: '0,0 2,0 0,2', C: '0,0 2,0 1,1', S: '1,0 2,1 1,2 0,1', P: '0,0 2,0 3,1 1,1', Q: '0,0 1,0 1,1 0,1', T: '0,0 1,0 0,1', D: '0,0 2,0 2,1 0,1', M: '0,0 2,0 2,2 0,2', G: '0,0 4,0 0,4', L: '0,0 1,0 1,2 2,2 2,3 0,3', I: '0,0 1,0 1,3 0,3', V: '0,0 1,0 1,2 3,2 3,3 0,3', W: '0,0 1,0 1,1 2,1 2,2 3,2 3,3 1,3 1,2 0,2', U: '0,0 1,0 1,1 2,1 2,0 3,0 3,2 0,2', Y: '0,0 2,0 2,1 3,1 3,2 0,2', N: '0,0 1,0 1,2 2,2 2,4 1,4 1,3 0,3', E: '0,0 1,0 1,3 2,3 2,4 0,4', O: '0,0 1,0 1,1 2,1 2,2 1,2 1,4 0,4', Z: '0,0 1,0 1,1 3,1 3,2 2,2 2,3 0,3' };
  const poly = s => s.split(' ').map(p => p.split(',').map(Number)), norm = l => { const x = Math.min(...l.map(p => p[0])), y = Math.min(...l.map(p => p[1])); return l.map(p => [p[0] - x, p[1] - y]); };
  /** Фигура после r поворотов по 90° и переворота f. */
  const turned = (k, r = 0, f = 0) => { let l = poly(PIECES[k]); if (f) l = l.map(([x, y]) => [-x, y]); for (let i = 0; i < r; i++) l = l.map(([x, y]) => [-y, x]); return norm(l); };
  const inside = (l, x, y) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [a, b] = l[i], [d, e] = l[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; }, SPAN = 12, QUART = [[.5, .17], [.83, .5], [.5, .83], [.17, .5]];
  /** Уголки фигуры: набор чисел (ряд * 12 + столбец) * 4 + уголок. */
  const quarts = l => { const out = [], X = Math.max(...l.map(p => p[0])), Y = Math.max(...l.map(p => p[1])); for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) QUART.forEach(([a, b], k) => { if (inside(l, x + a, y + b)) out.push((y * SPAN + x) * 4 + k); }); return out; };
  const shift = (l, x, y) => l.map(c => c + (y * SPAN + x) * 4), size = l => [Math.max(...l.map(p => p[0])), Math.max(...l.map(p => p[1]))];
  /** Силуэт: один или несколько многоугольников через ';'. */
  const region = q => new Set(q.b.split(';').flatMap(s => quarts(poly(s.trim())))), span = q => size(q.b.split(';').flatMap(s => poly(s.trim())));
  /** Все места, где фигура целиком ложится на свободную часть силуэта: [{ x, y, c }]. */
  function spots(k, r, f, free, [W, H]) { const l = turned(k, r, f), c = quarts(l), [w, h] = size(l), out = []; for (let y = 0; y + h <= H; y++) for (let x = 0; x + w <= W; x++) { const s = shift(c, x, y); if (s.every(i => free.has(i))) out.push({ x, y, c: s }); } return out; }
  /** q.turn — фигуры уже повёрнуты как надо ('02'), и крутить их не нужно. Сложить силуэт: [{ i — номер фигуры, k, r, f, x, y }] или null. on — что уже лежит (его не трогаем). */
  function tangram(q, on = []) {
    const box = span(q), full = region(q), list = [...q.set].map((k, i) => k + (q.turn?.[i] ?? '')), all = {}; for (const id0 of new Set(list)) { const seen = new Set(), k = id0[0]; all[id0] = []; for (const f of q.flip ? [0, 1] : [0]) for (const r of q.turn ? [+id0[1]] : [0, 1, 2, 3]) { const id = quarts(turned(k, r, f)).join(); if (!seen.has(id)) { seen.add(id); all[id0].push(...spots(k, r, f, full, box).map(s => ({ k, r, f, ...s }))); } } }
    const free = new Set(full); for (const p of on) for (const c of p.c) free.delete(c); let steps = 0; const big = k => -quarts(turned(k[0])).length;
    const go = (rest, acc) => { if (!free.size) return acc; if (++steps > 400000) return null; const c = Math.min(...free), tried = new Set(); for (const i of rest) { const k = list[i]; if (tried.has(k)) continue; tried.add(k); for (const s of all[k]) { if (!s.c.includes(c) || !s.c.every(x => free.has(x))) continue; s.c.forEach(x => free.delete(x)); const ok = go(rest.filter(j => j !== i), [...acc, { i, ...s }]); if (ok) return ok; s.c.forEach(x => free.add(x)); } } return null; };
    return go(list.map((_, i) => i).filter(i => !on.some(p => p.i === i)).sort((a, b) => big(list[a]) - big(list[b])), []);
  }

  /* ── Повороты, развёртки, кубики ── */
  /** Рисунок по клеткам 'rb./..r' после поворотов и отражений: 'r90', 'r180', 'r270', 'mx' — слева направо, 'my' — сверху вниз; можно несколько через запятую. */
  function spin(s, ops) { let g = s.split('/').map(r => [...r]); for (const o of ops.split(',').filter(Boolean)) { if (o === 'mx') g = g.map(r => r.slice().reverse()); else if (o === 'my') g = g.slice().reverse(); else for (let i = 0; i < +o.slice(1) / 90; i++) g = g[0].map((_, x) => g.map(r => r[x]).reverse()); } return g.map(r => r.join('')).join('/'); }
  /** Развёртка куба: для каждой клетки — куда смотрит грань после складывания. Клетки — буквы, пусто — точка. */
  function fold(net) {
    const g = net.split('/'), at = (x, y) => g[y]?.[x] && g[y][x] !== '.' ? g[y][x] : '', cells = g.flatMap((r, y) => [...r].flatMap((c, x) => c === '.' ? [] : [[x, y]])), neg = v => v.map(a => -a || 0), out = {}, dirs = new Set(), [x0, y0] = cells[0], todo = [[x0, y0, [0, 0, 1], [1, 0, 0], [0, 1, 0]]], seen = new Set([x0 + ',' + y0]);
    while (todo.length) { const [x, y, n, u, v] = todo.pop(); out[at(x, y)] = n; dirs.add(n.join()); for (const [a, b, N, U, V] of [[x + 1, y, u, neg(n), v], [x - 1, y, neg(u), n, v], [x, y + 1, v, u, neg(n)], [x, y - 1, neg(v), u, n]]) if (at(a, b) && !seen.has(a + ',' + b)) { seen.add(a + ',' + b); todo.push([a, b, N, U, V]); } }
    return { cells, face: out, cube: cells.length === 6 && seen.size === 6 && dirs.size === 6 };
  }
  const against = (net, c) => { const f = fold(net).face, n = f[c].map(a => -a || 0).join(); return Object.keys(f).find(k => f[k].join() === n); };
  /** Может ли куб из этой развёртки быть виден так: грани сверху, спереди и справа. */
  const seen3 = (net, t) => { const f = fold(net).face, [a, b, c] = [...t].map(k => f[k]); return a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]) === -1; };
  /** Постройка из кубиков '321/210': ряды от дальнего к ближнему, цифра — высота столбика. */
  const heap = s => s.split('/').map(r => [...r].map(Number)), view = (s, from) => { const g = heap(s); return from === 'front' ? g[0].map((_, x) => Math.max(...g.map(r => r[x]))) : from === 'side' ? g.map(r => Math.max(...r)).reverse() : g.map(r => r.map(v => v ? 1 : 0)); };
  /** Сколько кубиков: всего, или больше всего / меньше всего, если известны только виды спереди f и сбоку s. */
  function cubes(q) {
    if (q.m) return sum(heap(q.m).flat()); const f = [...q.f].map(Number), s = [...q.s].map(Number); if (q.ask === 'max') return sum(s.flatMap(a => f.map(b => Math.min(a, b))));
    let best = 1e9; const go = (i, g, n) => { if (n >= best) return; if (i === f.length * s.length) { if (f.every((h, x) => Math.max(...s.map((_, y) => g[y * f.length + x])) === h) && s.every((h, y) => Math.max(...f.map((_, x) => g[y * f.length + x])) === h)) best = n; return; } const m = Math.min(f[i % f.length], s[Math.floor(i / f.length)]); for (const v of uniq([0, m])) go(i + 1, [...g, v], n + v); }; go(0, [], 0); return best;
  }
  /** Совсем не видный сверху столбик в задаче «сколько кубиков» — нечестно. */
  const hidden = s => { const g = heap(s); return g.some((r, y) => r.some((h, x) => h && ints(1, 4).some(k => (g[y + k]?.[x + k] || 0) >= h + k))); };
  /** Варианты ответа заданий о фигурах: { o: [вид варианта], ok: номер верного или −1 }. */
  function shape(q) {
    let o = q.o, good; if (q.t === 'shShade') good = x => x === q.q; else if (q.t === 'shLack') { o = [q.at, ...q.o]; good = x => x === q.at; } else if (q.t === 'shTurn') { o = uniq([q.op, ...q.o].map(x => spin(q.q, x))); good = x => x === spin(q.q, q.op); } else if (q.t === 'shNet') good = q.ask === 'cube' ? x => fold(x).cube : q.ask === 'flat' ? x => !fold(x).cube : x => seen3(q.net, x);
    else { const v = s => Array.isArray(s) ? s.map(r => Array.isArray(r) ? r.join('') : r).join(Array.isArray(s[0]) ? '/' : '') : s, a = v(view(q.m, q.ask)); o = [a, ...q.o]; good = x => x === a; }
    o = mix(o, q.id + q.p); const l = o.flatMap((x, i) => good(x) ? [i] : []); return { o, ok: l.length === 1 ? l[0] : -1 };
  }

  /* ── Внимание: отличия, лишний, близнецы, закономерность ── */
  /** 'sun:c -cat' → [{ id, op, side }]. Меняем то одну картинку, то другую, чтобы ни одна не была «правильной». */
  const diffs = q => q.d.split(' ').map((x, i) => x[0] === '-' ? { id: x.slice(1), op: '-', side: i % 2 } : { id: x.split(':')[0], op: x.split(':')[1], side: i % 2 });
  const spot = q => Array.from({ length: q.n * (q.rows || q.n) }, (_, i) => i === q.at ? q.alt : q.cell), lone = l => { const k = uniq(l).filter(x => l.filter(y => y === x).length === 1); return k.length === 1 ? l.indexOf(k[0]) : -1; };
  /** Единственная пара одинаковых: два номера. */
  const twins = l => { const out = []; l.forEach((x, i) => l.forEach((y, j) => { if (j > i && x === y) out.push([i, j]); })); return out.length === 1 ? out[0] : null; };
  /** Закономерность 3×3. Клетка — цифры признаков («2103») или 'x13' — набор чёрточек. Что следует из первых двух рядов для третьего; неоднозначно — ''. */
  function law(q) {
    const g = q.b.split(' '), R = [0, 1].map(r => g.slice(r * 3, r * 3 + 3)), [a, b] = g.slice(6);
    if (a[0] === 'x') { const n = s => +s.slice(1), F = [(x, y) => x ^ y, (x, y) => x | y, (x, y) => x & y].filter(f => R.every(r => f(n(r[0]), n(r[1])) === n(r[2]))), l = uniq(F.map(f => f(n(a), n(b)))); return l.length === 1 ? 'x' + l[0] : ''; }
    let out = ''; for (let k = 0; k < a.length; k++) {
      const T = R.map(r => r.map(s => +s[k])), x = +a[k], y = +b[k], p = []; if (T.every(r => r[0] === r[1] && r[1] === r[2]) && x === y) p.push(x); const d = T[0][1] - T[0][0]; if (d && T.every(r => r[1] - r[0] === d && r[2] - r[1] === d) && y - x === d) p.push(y + d);
      const s = T.map(r => uniq(r).sort().join()); if (s[0] === s[1] && uniq(T[0]).length === 3 && x !== y && T[0].includes(x) && T[0].includes(y)) p.push(T[0].find(v => v !== x && v !== y)); if (T.every(r => r[0] + r[1] === r[2] && r[0] && r[1])) p.push(x + y); if (T.every(r => r[0] - r[1] === r[2] && r[1])) p.push(x - y);
      const l = uniq(p); if (l.length !== 1) return ''; out += l[0];
    }
    return out;
  }

  /* ── Кто где живёт. q.r — ряды признаков (['cat dog fox']), q.c — подсказки [код, текст], q.fix — что уже стоит ('red@1') ──
   * Код: a=b — в одном домике, a!=b — в разных, a@1 — домик 1 (a@e — с краю, a@m — посередине), a!@1, a<b — левее, a<<b — сразу слева, a~b — рядом, a!~b — не рядом. */
  const rowsOf = q => q.r.map(s => s.split(' ')), clue = s => { const m = /^([a-z]+)(!=|=|<<|<|!~|~|!@|@)(\w+)$/.exec(s); return { a: m[1], op: m[2], b: m[3] }; };
  function holds(s, at, n) { const { a, op, b } = clue(s), x = at[a], e = op.includes('@') ? b === 'e' ? x === 0 || x === n - 1 : b === 'm' ? x * 2 === n - 1 : x === +b - 1 : 0, y = at[b]; return { '=': x === y, '!=': x !== y, '<': x < y, '<<': x + 1 === y, '~': Math.abs(x - y) === 1, '!~': Math.abs(x - y) !== 1, '@': e, '!@': !e }[op]; }
  const need = (q, s) => { const { a, op, b } = clue(s), R = rowsOf(q); return uniq([a, ...(op.includes('@') ? [] : [b])].map(x => R.findIndex(r => r.includes(x)))); }, rules = q => [...q.c.map(c => c[0]), ...(q.fix ? q.fix.split(' ') : [])];
  /** Расстановки, где верны подсказки list: не больше max. grid — что уже известно: [ряд][домик] = имя или ''. Ряды, о которых подсказки молчат, не перебираем. */
  function homes(q, { list = rules(q), grid = null, max = 2 } = {}) { const out = []; each(q, list, grid, g => { out.push(g); return out.length >= max; }); return out; }
  /** Перебор расстановок: f(сетка) вернула true — хватит. Сетка: [ряд][домик], в рядах без сведений — пусто. */
  function each(q, list, grid, f) {
    const R = rowsOf(q), n = R[0].length, N = list.map(s => need(q, s)), use = R.map((_, r) => r).filter(r => N.some(l => l.includes(r)) || grid?.[r].some(Boolean)), at = {}, P = use.map(r => perms(R[r]).filter(p => !grid || p.every((v, i) => !grid[r][i] || grid[r][i] === v))), now = use.map((r, k) => list.filter((_, i) => N[i].includes(r) && N[i].every(x => use.slice(0, k + 1).includes(x)))), g = R.map(() => Array(n).fill(''));
    const go = k => { if (k === use.length) return f(g.map(r => r.slice())); for (const p of P[k]) { p.forEach((v, i) => { at[v] = i; }); if (!now[k].every(s => holds(s, at, n))) continue; g[use[k]] = p; if (go(k + 1)) return true; } return false; }; go(0);
  }
  const empty = q => { const R = rowsOf(q), g = R.map(r => r.map(() => '')); (q.fix || '').split(' ').filter(Boolean).forEach(s => { const { a, b } = clue(s); g[R.findIndex(r => r.includes(a))][+b - 1] = a; }); return g; };
  /** Какие подсказки нарушены в заполненной расстановке: номера. */
  const broken = (q, g) => { const at = {}; g.forEach(r => r.forEach((v, i) => { at[v] = i; })); return q.c.flatMap((c, i) => holds(c[0], at, g[0].length) ? [] : [i]); };
  /** Следующий верный шаг: { r, c, v, by — из каких подсказок следует }. Сначала ищем вывод из одной подсказки, потом из двух, потом из всех. */
  function deduce(q, g) {
    const all = q.c.map((c, i) => i), R = rowsOf(q), sets = [...all.map(i => [i]), ...all.flatMap(i => all.slice(i + 1).map(j => [i, j])).filter(l => uniq(l.flatMap(i => need(q, q.c[i][0]))).length < 3 || R[0].length < 5)];
    for (const by of [[], ...sets]) { let sure = null; each(q, by.map(i => q.c[i][0]), g, x => { sure = sure ? sure.map((r, y) => r.map((v, c) => v === x[y][c] ? v : '')) : x.map((r, y) => r.map((v, c) => g[y][c] ? '' : v)); return !sure.some(r => r.some(Boolean)); }); for (let r = 0; sure && r < R.length; r++) for (let c = 0; c < R[0].length; c++) if (sure[r][c]) return { r, c, v: sure[r][c], by }; }
    const s = homes(q)[0]; for (let r = 0; r < R.length; r++) for (let c = 0; c < R[0].length; c++) if (!g[r][c]) return { r, c, v: s[r][c], by: all }; return null;
  }

  /* ── Правда и ложь. Выражение: 'A' — A рыцарь, '!A' — лжец, 'A=B' — одинаковые, 'A#B' — разные, 'n=1', 'n>1', 'n<2' — сколько лжецов, '&' — и, '|' — или, '>>' — если, то ── */
  function truth(s, v, n) { if (s.includes('>>')) { const [a, b] = s.split('>>'); return !truth(a, v, n) || truth(b, v, n); } if (s.includes('|')) return s.split('|').some(x => truth(x, v, n)); if (s.includes('&')) return s.split('&').every(x => truth(x, v, n)); const m = /^n([=<>])(\d)$/.exec(s); if (m) return m[1] === '=' ? n === +m[2] : m[1] === '<' ? n < +m[2] : n > +m[2]; if (s[1] === '=') return v[s[0]] === v[s[2]]; if (s[1] === '#') return v[s[0]] !== v[s[2]]; return s[0] === '!' ? !v[s[1]] : v[s[0]]; }
  /** Рыцари всегда говорят правду, лжецы всегда лгут. Все возможные расклады: [{ A: true, … }]. who: [[имя, код, слова]]. */
  const liars = q => Array.from({ length: 2 ** q.who.length }, (_, m) => Object.fromEntries(q.who.map((_, i) => ['ABCDE'[i], !(m >> i & 1)]))).filter(v => { const n = Object.values(v).filter(x => !x).length; return q.who.every((w, i) => !w[1] || truth(w[1], v, n) === v['ABCDE'[i]]); });
  /** Сундуки: сокровище в одном, правдивых надписей ровно q.true. Номера подходящих сундуков. */
  const honest = (q, i) => q.box.filter(b => truth(b[0], Object.fromEntries(q.box.map((_, k) => ['ABCDE'[k], k === i])), 0)).length, chest = q => q.box.flatMap((_, i) => honest(q, i) === q.true ? [i] : []);
  return { mix, val, things, tally, near, more, sign, cellsOf, fill, pick, side, names, tilt, worlds, heavy, rank, balance, swap, plan, coins, count, left, after, answer, place, PIECES, turned, quarts, shift, size, poly, region, span, spots, tangram, spin, fold, against, seen3, heap, view, cubes, hidden, shape, diffs, spot, lone, twins, law, rowsOf, clue, homes, empty, broken, deduce, rules, truth, liars, honest, chest };
})();
if (typeof module !== 'undefined') module.exports = { Think };
