'use strict';
/* Рисунок карт: свои SVG, без чужих картинок. Валет — в калпаке, дама — в элечеке, король — в короне, рубашка — с узором «рога».
 * Card.face(c) и Card.back() возвращают разметку; цвета — из css (.card), поэтому тёмная тема и неон перекрашивают карты сами. */
const Card = (() => {
  const R = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'], NAME = ['шестёрка', 'семёрка', 'восьмёрка', 'девятка', 'десятка', 'валет', 'дама', 'король', 'туз'], OF = ['пик', 'треф', 'бубен', 'червей'], SIGN = ['♠', '♣', '♦', '♥'];
  const S = [
    'M0-13C3-7 12-2 12 5c0 6-7 8-10.5 3.500C2 11 3 13 4.5 14h-9C-3 13-2 11-1.5 8.5-5 13-12 11-12 5-12-2-3-7 0-13z',
    'M0-13a6.2 6.2 0 0 1 5 9.800A6.2 6.2 0 1 1 1.5 6C2 10 3 12.5 4.5 14h-9C-3 12.5-2 10-1.5 6A6.2 6.2 0 1 1-5-3.2 6.2 6.2 0 0 1 0-13z',
    'M0-14C3-8 6-4 10 0 6 4 3 8 0 14-3 8-6 4-10 0-6-4-3-8 0-14z',
    'M0 13C-4 7-12 2-12-5c0-7 9-9 12-2 3-7 12-5 12 2C12 2 4 7 0 13z'];
  const pip = (s, x, y, k, up) => `<path d="${S[s]}" transform="translate(${x} ${y}) scale(${k}${up ? '' : ' -' + k})"/>`;
  const A = 36, B = 50, C = 64, PIPS = [
    [[A, 34], [C, 34], [A, 70], [C, 70], [A, 106], [C, 106]], [[A, 34], [C, 34], [B, 52], [A, 70], [C, 70], [A, 106], [C, 106]], [[A, 34], [C, 34], [B, 52], [A, 70], [C, 70], [B, 88], [A, 106], [C, 106]],
    [[A, 30], [C, 30], [A, 56], [C, 56], [B, 70], [A, 84], [C, 84], [A, 110], [C, 110]], [[A, 30], [C, 30], [B, 43], [A, 56], [C, 56], [A, 84], [C, 84], [B, 97], [A, 110], [C, 110]]];
  const head = '<path class="sk" d="M40 34c0-9 20-9 20 0v7c0 8-5 13-10 13s-10-5-10-13z"/><path class="ln" d="M44 38h3.500M52.5 38H56M46 47q4 2.5 8 0M50 39.500v4"/>';
  const body = '<path class="rb" d="M24 70c1-13 10-17 19-18l7 8 7-8c9 1 18 5 19 18z"/><path class="gd" d="M43 52l7 18 7-18 4 1.500L53 70h-6L39 53.500z"/><path class="ln" d="M29 70q2-7 6-10M71 70q-2-7-6-10"/>';
  const FIG = [
    `${body}${head}<path class="hr" d="M40 35c-1.5 3-1 7 0 9l1.5-8zM60 35c1.5 3 1 7 0 9l-1.5-8zM45 45q5-3 10 0-5 1.5-10 0z"/><path class="wh" d="M36 33c6-4 22-4 28 0l-5-17c-4-5-14-5-18 0z"/><path class="ac" d="M36 33c6-4 22-4 28 0l-1 2.500c-7-3.5-19-3.5-26 0zM49 13h2v17h-2z"/>`,
    `${body}${head}<path class="ch" d="M43.5 44.500a2 1.3 0 1 0 .1 0zM56.5 44.500a2 1.3 0 1 0 .1 0z"/><path class="wh" d="M37 34c-3-20 29-20 26 0-3-5-23-5-26 0zM38 36c-2 9 1 17 6 19l-2-8zM62 36c2 9-1 17-6 19l2-8z"/><path class="ac" d="M37.5 29c6-5 19-5 25 0v3c-6-5-19-5-25 0z"/><path class="ln" d="M41 22q9-5 18 0"/>`,
    `${body}${head}<path class="hr" d="M40 40c0 14 4 20 10 20s10-6 10-20c-1 5-4 6-6 5.5-3-1-5-1-8 0-2 .5-5-.5-6-5.500z"/><path class="ln" d="M47 48.500q3 1.5 6 0"/><path class="gd" d="M37 33l-3-17 8 7 8-11 8 11 8-7-3 17c-7-3-19-3-26 0z"/><path class="ac" d="M37 33c7-3 19-3 26 0l-.5 3c-7-3-18-3-25 0zM50 20l2.5 4-2.5 4-2.5-4z"/>`];
  function face(c) {
    const s = c / 9 | 0, r = c % 9, ix = `<text x="13" y="26" class="${r === 4 ? 'ten' : ''}">${R[r]}</text>${pip(s, 13, 40, .62, true)}`; let mid;
    if (r < 5) mid = PIPS[r].map(([x, y]) => pip(s, x + 3, y, .72, y <= 70)).join('');
    else if (r === 8) mid = `<g class="orn"><path d="M53 24c-9 0-15 7-15 15 0 6 9 7 9 1 0-4-5-4-5-1M53 24c9 0 15 7 15 15 0 6-9 7-9 1 0-4 5-4 5-1M53 116c-9 0-15-7-15-15 0-6 9-7 9-1 0 4-5 4-5 1M53 116c9 0 15-7 15-15 0-6-9-7-9-1 0 4 5 4 5 1"/></g>${pip(s, 53, 70, 1.7, true)}`;
    else { const f = `<g transform="translate(3 0)"><g transform="translate(50 70) scale(1.12) translate(-50 -70)">${FIG[r - 5]}</g></g>`; mid = `<rect class="fr" x="26" y="11" width="54" height="118" rx="4"/>${f}<g transform="rotate(180 53 70)">${f}</g><path class="ln" d="M26 70h54"/>${pip(s, 34, 22, .42, true)}${pip(s, 72, 118, .42, false)}`; }
    return `<svg viewBox="0 0 100 140" class="${s > 1 ? 'red' : 'blk'}" aria-hidden="true"><rect class="pp" x=".8" y=".8" width="98.4" height="138.4" rx="9"/>${mid}${ix}<g transform="rotate(180 50 70)">${r > 4 && r < 8 ? '' : ix}</g></svg>`;
  }
  const horn = 'M0 0v-9M0-4c-5 0-9-2-9-7 0-4 6-5 6-1M0-4c5 0 9-2 9-7 0-4-6-5-6-1';
  const back = () => `<svg viewBox="0 0 100 140" aria-hidden="true"><rect class="bk" x=".8" y=".8" width="98.4" height="138.4" rx="9"/><rect class="bo" x="7" y="7" width="86" height="126" rx="5"/><g class="bo"><path d="M50 26 82 70 50 114 18 70z"/>${[0, 90, 180, 270].map(a => `<path d="${horn}" transform="translate(50 70) rotate(${a}) translate(0 -5) scale(1.25)"/>`).join('')}${[[20, 24, 135], [80, 24, 225], [20, 116, 45], [80, 116, 315]].map(([x, y, a]) => `<path d="${horn}" transform="translate(${x} ${y}) rotate(${a}) translate(0 6)"/>`).join('')}</g></svg>`;
  return { face, back, name: c => `${NAME[c % 9]} ${OF[c / 9 | 0]}`, short: c => R[c % 9] + SIGN[c / 9 | 0], suitName: c => ['пики', 'трефы', 'бубны', 'черви'][c / 9 | 0], sign: s => `<svg viewBox="-15 -16 30 32" class="${s > 1 ? 'red' : 'blk'}" aria-hidden="true"><path d="${S[s]}"/></svg>` };
})();
