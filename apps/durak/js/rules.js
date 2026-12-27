'use strict';
/* Дурак, правила без экрана. Те же правила в базе (supabase/migrations/*_durak.sql): тест сверяет их ход за ходом.
 * Карта — число 0…35: масть = c / 9 | 0 (0 ♠, 1 ♣, 2 ♦, 3 ♥), старшинство = c % 9 (0 — шестёрка, 8 — туз).
 * Партия F: { n — мест, tr — переводной, trump — козырная карта (последняя в колоде), stock — колода, берут с начала, hands[место],
 *   tbl: [[карта, чем побита | null]], att, def — кто ходит и кто отбивается, turn — чьего решения ждём, max — сколько карт за раз (первый отбой 5, потом 6), lim — предел сейчас,
 *   take — отбивающийся берёт, ему докидывают, pass[место] — «хватит», out — кто уже вышел, по порядку, fool — дурак (−1 — ничья), ph: 'play' | 'over', bout — который заход, disc — карт в отбое,
 *   bin — сами карты отбоя, kn[место] — карты, которые игрок взял со стола у всех на виду }  (bin и kn нужны компьютеру, в сети их нет)
 * Ход: { a: 'put' — положить или подкинуть, 'beat' — побить (i — которую), 'move' — перевести, 'take' — беру, 'pass' — хватит / бито, c — карта }. */
const Durak = (() => {
  const suit = c => c / 9 | 0, rank = c => c % 9, HAND = 6;
  const isTrump = (F, c) => suit(c) === suit(F.trump);
  const beats = (F, d, a) => suit(d) === suit(a) ? rank(d) > rank(a) : isTrump(F, d);
  const alive = F => Array.from({ length: F.n }, (_, i) => i).filter(i => !F.out.includes(i));
  /** Следующий по кругу, кто ещё в игре. */
  function next(F, s) { for (let k = 1; k <= F.n; k++) { const q = (s + k) % F.n; if (!F.out.includes(q)) return q; } return s; }
  const open = F => F.tbl.findIndex(p => p[1] === null);                 // первая непобитая
  const onTable = (F, c) => F.tbl.some(p => rank(p[0]) === rank(c) || p[1] !== null && rank(p[1]) === rank(c));

  function shuffle(rnd) { const d = Array.from({ length: 36 }, (_, i) => i); for (let i = 35; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; }
  /** Раздать колоду deck на n игроков. Первым ходит тот, у кого младший козырь. */
  function deal(n, tr, deck) {
    const hands = Array.from({ length: n }, (_, i) => deck.slice(i * HAND, i * HAND + HAND)), stock = deck.slice(n * HAND), trump = deck[35], none = () => Array(n).fill(false);
    let att = 0, low = 99; hands.forEach((h, s) => h.forEach(c => { if (suit(c) === suit(trump) && rank(c) < low) { low = rank(c); att = s; } }));
    const def = (att + 1) % n;
    return { n, tr: !!tr, trump, stock, hands, tbl: [], att, def, turn: att, max: 5, lim: 5, take: false, pass: none(), out: [], fool: null, ph: 'play', bout: 1, disc: 0, bin: [], kn: hands.map(() => []) };
  }

  /** Можно ли положить карту: первую — любую, дальше — того же достоинства, что уже на столе, и не больше предела. */
  const canPut = (F, s, c) => F.ph === 'play' && F.turn === s && s !== F.def && F.hands[s].includes(c) && (!F.tbl.length || onTable(F, c) && F.tbl.length < F.lim);
  const canBeat = (F, s, c, i) => F.ph === 'play' && F.turn === s && s === F.def && !F.take && F.hands[s].includes(c) && !!F.tbl[i] && F.tbl[i][1] === null && beats(F, c, F.tbl[i][0]);
  /** Перевод: ещё ничего не побито, карта того же достоинства, и следующему хватит карт отбиться. */
  function canMove(F, s, c) {
    if (!F.tr || F.ph !== 'play' || F.turn !== s || s !== F.def || F.take || !F.tbl.length || F.tbl.some(p => p[1] !== null) || !F.hands[s].includes(c) || rank(c) !== rank(F.tbl[0][0])) return false;
    return F.tbl.length + 1 <= Math.min(F.max, F.hands[next(F, s)].length);
  }
  const canTake = (F, s) => F.ph === 'play' && F.turn === s && s === F.def && !F.take && F.tbl.length > 0;
  const canPass = (F, s) => F.ph === 'play' && F.turn === s && s !== F.def && F.tbl.length > 0;
  function legal(F, s) {
    const out = []; if (F.ph !== 'play' || F.turn !== s) return out;
    for (const c of F.hands[s]) { if (canPut(F, s, c)) out.push({ a: 'put', c }); if (canMove(F, s, c)) out.push({ a: 'move', c }); F.tbl.forEach((p, i) => { if (canBeat(F, s, c, i)) out.push({ a: 'beat', c, i }); }); }
    if (canTake(F, s)) out.push({ a: 'take' }); if (canPass(F, s)) out.push({ a: 'pass' });
    return out;
  }

  /** Сделать ход: меняет F. Нельзя — вернёт false и ничего не изменит. */
  function apply(F, s, m) {
    const c = m.c, drop = () => { F.hands[s].splice(F.hands[s].indexOf(c), 1); const k = F.kn ? F.kn[s].indexOf(c) : -1; if (k >= 0) F.kn[s].splice(k, 1); };
    if (m.a === 'put') { if (!canPut(F, s, c)) return false; drop(); F.tbl.push([c, null]); if (F.take) ask(F); else { F.pass.fill(false); F.turn = F.def; } }
    else if (m.a === 'beat') { if (!canBeat(F, s, c, m.i)) return false; drop(); F.tbl[m.i][1] = c; if (open(F) < 0) ask(F); }
    else if (m.a === 'move') { if (!canMove(F, s, c)) return false; drop(); F.tbl.push([c, null]); F.att = s; F.def = F.turn = next(F, s); F.lim = Math.min(F.max, F.hands[F.def].length); F.pass.fill(false); }
    else if (m.a === 'take') { if (!canTake(F, s)) return false; F.take = true; F.pass.fill(false); ask(F); }
    else if (m.a === 'pass') { if (!canPass(F, s)) return false; F.pass[s] = true; ask(F); }
    else return false;
    return true;
  }
  /** Кто ещё может подкинуть: по кругу от того, кто ходил. Некому — заход окончен. */
  function ask(F) {
    if (F.tbl.length < F.lim) for (let k = 0; k < F.n; k++) {
      const q = (F.att + k) % F.n;
      if (q !== F.def && !F.out.includes(q) && !F.pass[q] && F.hands[q].some(c => onTable(F, c))) { F.turn = q; return; }
    }
    end(F);
  }
  function end(F) {
    const cards = F.tbl.flat().filter(c => c !== null), order = []; for (let k = 0; k < F.n; k++) { const q = (F.att + k) % F.n; if (q !== F.def && !F.out.includes(q)) order.push(q); } order.push(F.def);
    if (F.take) { F.hands[F.def].push(...cards); if (F.kn) F.kn[F.def].push(...cards); } else { F.disc += cards.length; if (F.bin) F.bin.push(...cards); }
    for (const q of order) while (F.hands[q].length < HAND && F.stock.length) F.hands[q].push(F.stock.shift());      // добирают: ходивший, подкидывавшие, отбивавшийся
    F.tbl = []; for (const q of order) if (!F.hands[q].length) F.out.push(q);
    const left = alive(F), took = F.take; F.take = false; F.pass.fill(false);
    if (left.length < 2) { F.ph = 'over'; F.fool = left.length ? left[0] : -1; return; }
    F.att = took || F.out.includes(F.def) ? next(F, F.def) : F.def; F.def = next(F, F.att); F.turn = F.att; F.max = 6; F.lim = Math.min(6, F.hands[F.def].length); F.bout++;
  }

  const worth = (F, c) => rank(c) + (isTrump(F, c) ? 20 : 0), low = (F, a) => a.reduce((m, c) => m === null || worth(F, c) < worth(F, m) ? c : m, null);
  /** Простой разумный ход: так играет компьютер в сети и за отошедшего. Смотрит только в свои карты и на стол. */
  function auto(F, s) {
    const h = F.hands[s], n = F.stock.length;
    if (s !== F.def) {
      if (!F.tbl.length) return { a: 'put', c: low(F, h) };
      const c = low(F, h.filter(q => canPut(F, s, q)));
      return c !== null && (n === 0 || !isTrump(F, c) && (!F.take || rank(c) < 5)) ? { a: 'put', c } : { a: 'pass' };
    }
    const mv = low(F, h.filter(c => canMove(F, s, c))); if (mv !== null && (!isTrump(F, mv) || n === 0)) return { a: 'move', c: mv };
    let first = null; const used = [];                                    // хватает ли карт на всё, что лежит
    for (let i = 0; i < F.tbl.length; i++) if (F.tbl[i][1] === null) {
      const c = low(F, h.filter(q => !used.includes(q) && beats(F, q, F.tbl[i][0])));
      if (c === null || n > 4 && isTrump(F, c) && rank(c) > 5) return { a: 'take' };
      used.push(c); if (!first) first = { a: 'beat', c, i };
    }
    return first || { a: 'take' };
  }
  const copy = F => ({ ...F, stock: F.stock.slice(), hands: F.hands.map(h => h.slice()), tbl: F.tbl.map(p => p.slice()), pass: F.pass.slice(), out: F.out.slice(), bin: (F.bin || []).slice(), kn: (F.kn || F.hands.map(() => [])).map(k => k.slice()) });
  /** Порядок карт в руке: сначала масти, козыри справа. */
  const sorted = (F, h) => h.slice().sort((a, b) => (isTrump(F, a) - isTrump(F, b)) || suit(a) - suit(b) || rank(a) - rank(b));
  return { suit, rank, isTrump, beats, next, open, onTable, shuffle, deal, canPut, canBeat, canMove, canTake, canPass, legal, apply, auto, copy, sorted, worth, alive };
})();
if (typeof module !== 'undefined') module.exports = Durak;
