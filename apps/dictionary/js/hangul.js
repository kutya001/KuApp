'use strict';
/* ===== ХАНГЫЛЬ: буквы, слоги и чтение =====
 * Слог Юникода раскладывается на буквы и собирается обратно; pron — как слово читается, русскими буквами и с учётом соседних звуков.
 * ŏ — широкое «о» (ㅓ), ң — носовое «н», как в кыргызском «таң» (ㅇ в конце слога). Работает в браузере и в Node. */
const Hangul = (() => {
  const L = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], V = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], T = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
  const PAIR = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
  const syl = c => /[가-힣]/.test(c), isLetter = s => /^[ㄱ-ㅎㅏ-ㅣ]$/.test(s), isVowel = c => V.includes(c);
  function split(c) { const n = c.charCodeAt(0) - 0xac00; return [L[Math.floor(n / 588)], V[Math.floor(n / 28) % 21], T[n % 28]]; }
  const join = (l, v, t = '') => String.fromCharCode(0xac00 + L.indexOf(l) * 588 + V.indexOf(v) * 28 + T.indexOf(t));
  /** Текст → буквы: 나무 → ㄴㅏㅁㅜ. Двойная буква в конце слога остаётся одной. */
  const letters = s => [...s].flatMap(c => syl(c) ? split(c).filter(Boolean) : isLetter(c) ? [c] : []);
  /** То же, но двойные концы слога разобраны: для проверки, знакомы ли буквы. */
  const basic = s => letters(s).flatMap(c => PAIR[c] ? [...PAIR[c]] : [c]);
  /** Буквы → слоги, как набирает клавиатура: согласная уходит в конец слога, если дальше не гласная. */
  function compose(list) {
    let out = ''; for (let i = 0; i < list.length;) {
      const c = list[i]; if (!L.includes(c) || !isVowel(list[i + 1])) { out += c; i++; continue; }
      const t = list[i + 2], end = t && T.includes(t) && !isVowel(list[i + 3]); out += join(c, list[i + 1], end ? t : ''); i += end ? 3 : 2;
    }
    return out;
  }

  /* ── Чтение ── */
  const VOW = { ㅏ: 'а', ㅐ: 'э', ㅑ: 'я', ㅒ: 'йэ', ㅓ: 'ŏ', ㅔ: 'э', ㅕ: 'йŏ', ㅖ: 'йэ', ㅗ: 'о', ㅘ: 'ва', ㅙ: 'вэ', ㅚ: 'вэ', ㅛ: 'ё', ㅜ: 'у', ㅝ: 'вŏ', ㅞ: 'вэ', ㅟ: 'ви', ㅠ: 'ю', ㅡ: 'ы', ㅢ: 'ый', ㅣ: 'и' };
  const CON = { ㄱ: 'к', ㄲ: 'кк', ㄴ: 'н', ㄷ: 'т', ㄸ: 'тт', ㄹ: 'р', ㅁ: 'м', ㅂ: 'п', ㅃ: 'пп', ㅅ: 'с', ㅆ: 'сс', ㅇ: '', ㅈ: 'ч', ㅉ: 'чч', ㅊ: 'чх', ㅋ: 'кх', ㅌ: 'тх', ㅍ: 'пх', ㅎ: 'х' };
  const SOFT = { ㄱ: 'г', ㄷ: 'д', ㅂ: 'б', ㅈ: 'дж' }, END = { ㄱ: 'к', ㄴ: 'н', ㄷ: 'т', ㄹ: 'ль', ㅁ: 'м', ㅂ: 'п', ㅇ: 'ң' };
  const TENSE = { ㄱ: 'ㄲ', ㄷ: 'ㄸ', ㅂ: 'ㅃ', ㅅ: 'ㅆ', ㅈ: 'ㅉ' }, HARD = { ㄱ: 'ㅋ', ㄷ: 'ㅌ', ㅂ: 'ㅍ', ㅈ: 'ㅊ' };
  /** Как звучит конец слога, если дальше не гласная. */
  const base = t => 'ㄱㄲㅋㄳㄺ'.includes(t) ? 'ㄱ' : 'ㄷㅅㅆㅈㅊㅌㅎ'.includes(t) ? 'ㄷ' : 'ㅂㅍㅄㄿ'.includes(t) ? 'ㅂ' : 'ㄼㄽㄾㅀ'.includes(t) ? 'ㄹ' : 'ㄵㄶ'.includes(t) ? 'ㄴ' : t === 'ㄻ' ? 'ㅁ' : t;
  function word(w) {
    const a = [...w].map(split);
    for (let i = 0; i + 1 < a.length; i++) {
      const x = a[i], y = a[i + 1]; let t = x[2]; if (!t) continue; const [p, q] = PAIR[t] || [t, ''], h = (q || p) === 'ㅎ';
      if (y[0] === 'ㅇ') {
        if (t === 'ㅇ') continue;
        if (h) { x[2] = ''; if (q) y[0] = p; continue; }
        const go = q || p; x[2] = q ? p : ''; y[0] = q === 'ㅅ' ? 'ㅆ' : y[1] === 'ㅣ' && go === 'ㄷ' ? 'ㅈ' : y[1] === 'ㅣ' && go === 'ㅌ' ? 'ㅊ' : go; continue;
      }
      if (h && (HARD[y[0]] || y[0] === 'ㅅ')) { x[2] = q ? p : ''; y[0] = HARD[y[0]] || 'ㅆ'; continue; }
      if (y[0] === 'ㅎ') { const c = q || p, z = HARD[c] || ('ㅅㅆㅊㅌ'.includes(c) ? 'ㅌ' : ''); if (z) { x[2] = q ? p : ''; y[0] = z; continue; } }
      if (t === 'ㄺ' && y[0] === 'ㄱ') { x[2] = 'ㄹ'; y[0] = 'ㄲ'; continue; }
      t = base(t); if (h && !q && y[0] === 'ㄴ') t = 'ㄴ';
      if ('ㄱㄷㅂ'.includes(t)) {
        if ('ㄴㅁㄹ'.includes(y[0])) { t = { ㄱ: 'ㅇ', ㄷ: 'ㄴ', ㅂ: 'ㅁ' }[t]; if (y[0] === 'ㄹ') y[0] = 'ㄴ'; } else if (TENSE[y[0]]) y[0] = TENSE[y[0]];
      } else if (y[0] === 'ㄹ') { if (t === 'ㄴ') t = 'ㄹ'; else if ('ㅁㅇ'.includes(t)) y[0] = 'ㄴ'; } else if (t === 'ㄹ' && y[0] === 'ㄴ') y[0] = 'ㄹ';
      x[2] = t;
    }
    if (a.length) { const z = a.at(-1); z[2] = z[2] && base(z[2]); }
    return a.map(([l, v, t], i) => {
      const prev = i ? a[i - 1][2] : null, thin = 'ㅣㅑㅕㅛㅠㅟ'.includes(v); let c = CON[l];
      if (i && SOFT[l] && (!prev || 'ㄴㄹㅁㅇ'.includes(prev))) c = SOFT[l]; if (thin && l === 'ㅅ') c = 'щ'; if (thin && l === 'ㅆ') c = 'щщ'; if (l === 'ㄹ' && prev === 'ㄹ') c = 'л';
      const vow = l !== 'ㅇ' && v === 'ㅢ' ? 'и' : l !== 'ㅇ' && v === 'ㅖ' ? 'э' : VOW[v]; return c + vow + (t === 'ㄹ' && a[i + 1]?.[0] === 'ㄹ' ? 'л' : END[t] || '');
    }).join('').replace(/([кптсч])\1\1/g, '$1$1');
  }
  /** Стык слов учитываем там, где он слышен всегда: 못 먹어요 → «мон мŏгŏё», 할 수 → «халь ссу», 갈 거예요 → «каль ккŏйэё». */
  const seam = s => s.replace(/(^|\s)못(?= )/g, (m, b, i, all) => syl(all[i + m.length + 1] || '') && 'ㄴㅁ'.includes(split(all[i + m.length + 1])[0]) ? b + '몬' : m)
    .replace(/([가-힣]) ([수거])/g, (m, x, y) => split(x)[2] === 'ㄹ' ? x + (y === '수' ? ' 쑤' : ' 꺼') : m);
  const pron = s => seam(s.replace(/·/g, '')).replace(/[가-힣]+/g, word);
  /** Что произнести голосу: отдельная буква звучит в слоге. */
  const voice = s => !isLetter(s) ? s : isVowel(s) ? join('ㅇ', s) : s === 'ㅇ' ? '앙' : L.includes(s) ? join(s, 'ㅏ') : s;

  /* ── Похожие слоги: одна буква заменена другой знакомой, и звучит это иначе ── */
  const NEAR = ['ㅏㅓㅑ', 'ㅓㅗㅏㅕ', 'ㅗㅜㅓㅛ', 'ㅜㅡㅗㅠ', 'ㅡㅣㅜ', 'ㅣㅡㅔㅟ', 'ㅐㅏㅣ', 'ㅔㅣㅓ', 'ㅑㅕㅏ', 'ㅕㅛㅓㅑ', 'ㅛㅠㅗㅕ', 'ㅠㅛㅜ', 'ㅖㅣㅕ', 'ㅒㅑㅣ', 'ㅘㅝㅏㅗ', 'ㅝㅘㅓㅜ', 'ㅙㅘㅐㅟ', 'ㅚㅗㅟㅘ', 'ㅞㅝㅔㅟ', 'ㅟㅢㅜㅣㅚ', 'ㅢㅟㅡㅣ',
    'ㄱㅋㄲㄴ', 'ㅋㄱㄲㅌ', 'ㄲㄱㅋㄸ', 'ㄴㄷㅁㄹ', 'ㄷㅌㄸㄴ', 'ㅌㄷㄸㅋ', 'ㄸㄷㅌㄲ', 'ㄹㄴㄷㅁ', 'ㅁㅂㄴㅇ', 'ㅂㅍㅃㅁ', 'ㅍㅂㅃㅌ', 'ㅃㅂㅍㄸ', 'ㅅㅆㅈㄴ', 'ㅆㅅㅉㅈ', 'ㅈㅊㅉㅅ', 'ㅊㅈㅉㅎ', 'ㅉㅈㅊㅆ', 'ㅇㄴㅁㅎ', 'ㅎㅇㄱㅋㅊ'];
  function near(s, known) {
    const out = new Map(), me = word(s), chars = [...s], all = known ? [L, V].map(g => g.filter(c => known.has(c)).join('')) : null;
    for (const wide of all ? [0, 1] : [0]) if (out.size < 2) chars.forEach((c, i) => split(c).forEach((x, k) => { if (!x) return; for (const z of wide ? all[+isVowel(x)] : (NEAR.find(g => g[0] === x) || x).slice(1)) { if (known && !known.has(z) || z === x || k === 2 && !'ㄱㄴㄷㄹㅁㅂㅇ'.includes(z)) continue; const p = split(c); p[k] = z; const w = chars.map((y, j) => j === i ? join(...p) : y).join(''), q = word(w); if (q !== me && !out.has(q)) out.set(q, w); } }));
    return [...out.values()];
  }
  return { split, join, letters, basic, compose, pron, voice, near, isLetter, isVowel };
})();
if (typeof module !== 'undefined') module.exports = Hangul;
