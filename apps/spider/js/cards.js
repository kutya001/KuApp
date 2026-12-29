'use strict';
/* Рисунок карт: свои SVG в духе «Дурака». Значение и масть стоят рядом вверху, поэтому видны и на перекрытой карте.
 * Card.face(старшинство, масть, small): small — крупное значение и один большой знак, для узких карт телефона. Цвета — в css (.card). */
const Card = (() => {
  const R = ['Т', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'В', 'Д', 'К'], NAME = ['туз', 'двойка', 'тройка', 'четвёрка', 'пятёрка', 'шестёрка', 'семёрка', 'восьмёрка', 'девятка', 'десятка', 'валет', 'дама', 'король'], OF = ['пик', 'треф', 'бубен', 'червей'];
  const S = [
    'M0-13C3-7 12-2 12 5c0 6-7 8-10.5 3.500C2 11 3 13 4.500 14h-9C-3 13-2 11-1.500 8.500-5 13-12 11-12 5-12-2-3-7 0-13z',
    'M0-13a6.200 6.200 0 0 1 5 9.800A6.200 6.200 0 1 1 1.500 6C2 10 3 12.500 4.500 14h-9C-3 12.500-2 10-1.500 6A6.200 6.200 0 1 1-5-3.200 6.200 6.200 0 0 1 0-13z',
    'M0-14C3-8 6-4 10 0 6 4 3 8 0 14-3 8-6 4-10 0-6-4-3-8 0-14z',
    'M0 13C-4 7-12 2-12-5c0-7 9-9 12-2 3-7 12-5 12 2C12 2 4 7 0 13z'];
  const pip = (s, x, y, k, up = true) => `<path d="${S[s]}" transform="translate(${x} ${y}) scale(${k}${up ? '' : ' -' + k})"/>`;
  const A = 27, B = 50, C = 73, two = (...ys) => ys.flatMap(y => [[A, y], [C, y]]), one = (...ys) => ys.map(y => [B, y]);
  const PIPS = { 2: one(52, 120), 3: one(52, 86, 120), 4: two(52, 120), 5: [...two(52, 120), [B, 86]], 6: two(52, 86, 120), 7: [...two(52, 86, 120), [B, 69]], 8: [...two(52, 86, 120), [B, 69], [B, 103]], 9: [...two(49, 74, 98, 123), [B, 86]], 10: [...two(49, 74, 98, 123), [B, 61], [B, 111]] };
  const head = '<path class="sk" d="M40 34c0-9 20-9 20 0v7c0 8-5 13-10 13s-10-5-10-13z"/><path class="ln" d="M44 38h3.500M52.500 38H56M46 47q4 2.500 8 0M50 39.500v4"/>';
  const body = '<path class="rb" d="M24 70c1-13 10-17 19-18l7 8 7-8c9 1 18 5 19 18z"/><path class="gd" d="M43 52l7 18 7-18 4 1.500L53 70h-6L39 53.500z"/><path class="ln" d="M29 70q2-7 6-10M71 70q-2-7-6-10"/>';
  const FIG = [
    `${body}${head}<path class="hr" d="M40 35c-1.500 3-1 7 0 9l1.500-8zM60 35c1.500 3 1 7 0 9l-1.500-8zM45 45q5-3 10 0-5 1.500-10 0z"/><path class="wh" d="M36 33c6-4 22-4 28 0l-5-17c-4-5-14-5-18 0z"/><path class="ac" d="M36 33c6-4 22-4 28 0l-1 2.500c-7-3.500-19-3.500-26 0zM49 13h2v17h-2z"/>`,
    `${body}${head}<path class="ch" d="M43.500 44.500a2 1.300 0 1 0 .1 0zM56.500 44.500a2 1.300 0 1 0 .1 0z"/><path class="wh" d="M37 34c-3-20 29-20 26 0-3-5-23-5-26 0zM38 36c-2 9 1 17 6 19l-2-8zM62 36c2 9-1 17-6 19l2-8z"/><path class="ac" d="M37.500 29c6-5 19-5 25 0v3c-6-5-19-5-25 0z"/><path class="ln" d="M41 22q9-5 18 0"/>`,
    `${body}${head}<path class="hr" d="M40 40c0 14 4 20 10 20s10-6 10-20c-1 5-4 6-6 5.500-3-1-5-1-8 0-2 .5-5-.5-6-5.500z"/><path class="ln" d="M47 48.500q3 1.500 6 0"/><path class="gd" d="M37 33l-3-17 8 7 8-11 8 11 8-7-3 17c-7-3-19-3-26 0z"/><path class="ac" d="M37 33c7-3 19-3 26 0l-.5 3c-7-3-18-3-25 0zM50 20l2.500 4-2.500 4-2.500-4z"/>`];
  const box = (cls, inner) => `<svg viewBox="0 0 100 140" class="${cls}" aria-hidden="true">${inner}</svg>`;
  const color = s => (s > 1 ? 'red' : 'blk') + ' s' + s;
  function face(r, s, small) {
    const ten = r === 9;
    if (small) {
      const ix = `<g class="ix"><text class="big" x="${ten ? 31 : 27}" y="38"${ten ? ' textLength="50" lengthAdjust="spacingAndGlyphs"' : ''}>${R[r]}</text>${pip(s, 76, 22.500, 1.250)}</g>`;
      return box(color(s), ix + (r > 9 ? `<g transform="translate(50 94) scale(1.300) translate(-50 -41)">${FIG[r - 10]}</g>` : pip(s, 50, 94, r ? 2.300 : 3)));
    }
    const ix = `<g class="ix"><text x="${ten ? 20 : 15}" y="28">${R[r]}</text>${pip(s, ten ? 48 : 38, 18, .75)}</g>`; let mid;
    if (!r) mid = `<g class="orn"><path d="M50 44c-9 0-15 7-15 15 0 6 9 7 9 1 0-4-5-4-5-1M50 44c9 0 15 7 15 15 0 6-9 7-9 1 0-4 5-4 5-1M50 132c-9 0-15-7-15-15 0-6 9-7 9-1 0 4-5 4-5 1M50 132c9 0 15-7 15-15 0-6-9-7-9-1 0 4 5 4 5 1"/></g>${pip(s, 50, 88, 1.700)}`;
    else if (r < 10) mid = PIPS[r + 1].map(([x, y]) => pip(s, x, y, .8, y <= 90)).join('');
    else { const f = FIG[r - 10]; mid = `<rect class="fr" x="15" y="37" width="70" height="96" rx="4"/><g transform="translate(50 85) scale(.8) translate(-50 -70)">${f}<g transform="rotate(180 50 70)">${f}</g></g><path class="ln" d="M15 85h70"/>${pip(s, 24, 48, .5)}${pip(s, 76, 122, .5, false)}`; }
    return box(color(s), mid + ix);
  }
  const horn = 'M0 0v-9M0-4c-5 0-9-2-9-7 0-4 6-5 6-1M0-4c5 0 9-2 9-7 0-4-6-5-6-1';
  const back = () => box('bs', `<rect class="bo" x="9" y="9" width="82" height="122" rx="6"/><g class="bo"><path d="M50 24 82 70 50 116 18 70z"/>${[0, 90, 180, 270].map(a => `<path d="${horn}" transform="translate(50 70) rotate(${a}) translate(0 -5) scale(1.300)"/>`).join('')}</g>`);
  return { face, back, name: (r, s) => `${NAME[r]} ${OF[s]}` };
})();
