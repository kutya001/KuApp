'use strict';
/* Дэшборд отчётов: сроки, отбор, расстановка. Без экрана и сети, общее для «Моего учёта» и «Учёта компаний» (tests/board.test.mjs).
 * Срок: per — y год, q квартал, m месяц, a всё время, c свои даты; at — «2026», «2026q3», «2026-09», пусто — текущий. Шаг графика u — d, m, q, y.
 * Отбор f: c — вид и статья, p — контрагент (пути «сторона|вид|статья» и «сторона|контрагент»: выбранный путь берёт всё, что под ним), w и pr — номера. */
const BoardCore = (() => {
  const pad = n => String(n).padStart(2, '0'), MON = FinCore.MONTHS.map(n => n.slice(0, 3).toLowerCase()), last = ym => FinCore.addDays(FinCore.addMonths(ym, 1) + '-01', -1);
  const unitKey = (d, u) => u === 'd' ? d : u === 'm' ? d.slice(0, 7) : u === 'q' ? `${d.slice(0, 4)}q${Math.ceil(d.slice(5, 7) / 3)}` : d.slice(0, 4);
  const AT = { y: /^\d{4}$/, q: /^\d{4}q[1-4]$/, m: /^\d{4}-(0[1-9]|1[0-2])$/ };
  /** Дни срока [с, по]. first — первый день записей, now — сегодня, end — последний день записей, если он позже. */
  function range({ per, at, from, to }, now, first, end = now) {
    if (per === 'a') return [first < now ? first : now, end > now ? end : now]; if (per === 'c') return from <= to ? [from, to] : [to, from];
    const k = AT[per].test(at || '') ? at : unitKey(now, per); if (per === 'y') return [k + '-01-01', k + '-12-31'];
    if (per === 'm') return [k + '-01', last(k)]; const [y, q] = k.split('q'); return [`${y}-${pad(q * 3 - 2)}-01`, last(`${y}-${pad(q * 3)}`)];
  }
  function move(per, at, n) {
    if (per === 'y') return String(+at + n); if (per === 'q') { const [y, q] = at.split('q').map(Number), k = y * 4 + q - 1 + n; return Math.floor(k / 4) + 'q' + (k % 4 + 1); } return FinCore.addMonths(at, n);
  }
  /** Отрезки срока подряд; будущих нет, если не просили (far). */
  function keys(u, [a, b], now, far) {
    const z = !far && b > now ? now : b, out = []; if (a > z) return [unitKey(a, u)];
    if (u === 'd') { for (let d = a; d <= z && out.length < 1200; d = FinCore.addDays(d, 1)) out.push(d); return out; }
    for (let m = a.slice(0, 7); m <= z.slice(0, 7) && out.length < 1200; m = FinCore.addMonths(m, 1)) { const k = unitKey(m + '-01', u); if (out.at(-1) !== k) out.push(k); } return out;
  }
  const kName = k => k.length === 10 ? `${+k.slice(8)} ${MON[k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : k.includes('q') ? `${k.slice(5)} квартал ${k.slice(0, 4)}` : k.length === 7 ? `${FinCore.MONTHS[k.slice(5) - 1]} ${k.slice(0, 4)}` : k + ' год';
  /** Подпись под графиком. many — на нём не один год: январь и первый квартал подписываются годом. */
  const kTick = (k, many) => k.length === 10 ? String(+k.slice(8)) : k.includes('q') ? many && k.endsWith('q1') ? k.slice(0, 4) : k.slice(5) + ' кв' : k.length === 7 ? many && k.endsWith('-01') ? k.slice(0, 4) : MON[k.slice(5) - 1] : k;
  const perName = (S, now) => S.per === 'a' ? 'Всё время' : S.per === 'c' ? 'Свои даты' : kName(S.at || unitKey(now, S.per));
  /** Такой же срок раньше; у незаконченного — до того же дня. null — сравнивать не с чем. */
  function before(S, now, first) {
    if (!AT[S.per]) return null; const [a, b] = range(S, now, first), p = range({ ...S, at: move(S.per, S.at || unitKey(now, S.per), -1) }, now, first); if (p[1] < first) return null;
    if (a <= now && b > now) { const d = FinCore.addDays(p[0], Math.round((Date.parse(now) - Date.parse(a)) / 864e5)); if (d < p[1]) p[1] = d; } return p;
  }
  const under = (p, v) => p === v || p.startsWith(v + '|'), part = id => String(id ?? '').replaceAll('|', '¦');
  /** Путь записи. У доходов «Моего учёта» видов нет: k у них пустой, и статья стоит сразу под стороной. */
  const path = (x, d, flat) => d === 'c' ? flat && x.t === 'in' ? `in|${part(x.i)}` : `${x.t}|${part(x.k)}|${part(x.i)}` : d === 'p' ? `${x.t}|${part(x.p)}` : part(x[d]);
  const hit = (x, d, f, flat) => !f[d]?.length || f[d].some(v => under(path(x, d, flat), v));
  /** Сторона, которую показывать: выбрана кнопкой или все срезы — только с одной стороны. */
  const only = (t, f) => { if (t) return t; const q = [...(f.c || []), ...(f.p || [])].map(v => v.split('|')[0]); return q.length && q.every(s => s === q[0]) ? q[0] : ''; };
  const nice = hi => { const p = 10 ** Math.floor(Math.log10(hi || 1)), s = [.2, .25, .5, 1, 2, 2.5, 5].map(k => k * p).find(s => hi / s <= 4) || p * 5; return { hi: Math.ceil((hi || 1) / s) * s, s }; };
  /** Подпись на графике в тысячах: 12500 → «12,5»; мелочь не превращается в ноль. */
  const th = a => { const k = Math.abs(a) / 1e3; return (a < 0 ? '−' : '') + k.toLocaleString('ru-RU', { maximumFractionDigits: k < .1 ? 2 : k < 10 ? 1 : 0 }); };

  /* ── Расстановка: o порядок, w ширина на компьютере, p ширина на телефоне, h высота 1–3, off убрано, on достали из запасных ── */
  const STEPS = [2, 3, 4, 6, 8, 9, 12];
  /** Карточки в порядке хозяина; новые, которых в его списке нет, встают туда, где стоят по умолчанию. */
  function arrange(B, L = {}) {
    const o = (L.o || []).filter((id, i, l) => B.some(b => b.id === id) && l.indexOf(id) === i); B.forEach((b, i) => { if (!o.includes(b.id)) o.splice(i ? o.indexOf(B[i - 1].id) + 1 : 0, 0, b.id); });
    return o.map(id => B.find(b => b.id === id)).map(b => { const min = b.min || (b.num ? 2 : 3); return { ...b, min, mine: STEPS.includes(L.w?.[b.id]), cw: Math.max(min, STEPS.includes(L.w?.[b.id]) ? L.w[b.id] : b.w), pw: b.num ? L.p?.[b.id] === 2 ? 2 : 1 : 2, h: b.num || b.flat ? 2 : [1, 2, 3].includes(L.h?.[b.id]) ? L.h[b.id] : 2, off: b.spare ? !L.on?.includes(b.id) : !!L.off?.includes(b.id) }; });
  }
  return { part, AT, STEPS, unitKey, range, move, keys, kName, kTick, perName, before, under, path, hit, only, nice, th, arrange };
})();
globalThis.BoardCore = BoardCore;
