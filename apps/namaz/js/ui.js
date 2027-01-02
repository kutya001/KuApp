'use strict';
/* Общее для экранов: помощники, значки, раскрытие текстов, переходы и окна. */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const many = (n, a, b, c) => { const x = n % 100, y = n % 10; return x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c; };
const raks = n => `${n} ${many(n, 'ракаат', 'ракаата', 'ракаатов')}`;
const LANG = { ar: 'Арабский', tr: 'Транскрипция', ru: 'Смысл' };
const KIND = { fard: 'Фарз', sunna: 'Сунна', vajib: 'Ваджиб' };
const POSE = { stand: 'Стоя', bow: 'Поклон', sujud: 'Саджда', sit: 'Сидя', salamR: 'Салям вправо', salamL: 'Салям влево', none: 'Не видно' };
const svg = (d, c = 'ic') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'), pause: svg('<path d="M8 5v14M16 5v14"/>'), play: svg('<path d="M8 5l11 7-11 7z"/>'), again: svg('<path d="M4 12a8 8 0 1 0 2.600-5.900M4 4v5h5"/>'),
  set: svg('<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2.200"/><circle cx="9" cy="16" r="2.200"/>'), close: svg('<path d="M6 6l12 12M18 6 6 18"/>'), check: svg('<path d="M5 13l4 4L19 7"/>'), cam: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),
  list: svg('<path d="M8 6h12M8 12h12M8 18h12M4 6h.010M4 12h.010M4 18h.010"/>'), book: svg('<path d="M12 6c-2-1.500-5-2-8-2v14c3 0 6 .500 8 2 2-1.500 5-2 8-2V4c-3 0-6 .500-8 2zM12 6v14"/>'), eye: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')
};
/* Фигурки поз: человек сбоку, салям — спереди */
const FIG = {
  stand: '<circle cx="24" cy="8" r="4"/><path d="M24 13v17M24 30l-3 14M24 30l3 14M24 16l-5 6h10l-5-6"/>', bow: '<circle cx="8" cy="20" r="4"/><path d="M13 21h19l1 12v11M17 21l5 10 10 2"/>',
  sujud: '<circle cx="9" cy="39" r="4"/><path d="M13 35l17-9 2 17h12M15 34l1 9h-6"/>', sit: '<circle cx="23" cy="10" r="4"/><path d="M23 15l-2 19 16 2M21 34l-5 9h20l1-7M23 19l10 14"/>',
  salamR: '<circle cx="24" cy="18" r="9"/><path d="M10 44c1-9 6-13 14-13s13 4 14 13M12 10 6 16l6 6M6 16h10"/>', salamL: '<circle cx="24" cy="18" r="9"/><path d="M10 44c1-9 6-13 14-13s13 4 14 13M36 10l6 6-6 6M42 16H32"/>'
};
const fig = p => FIG[p] ? `<svg class="fig" viewBox="0 0 48 48" aria-hidden="true">${FIG[p]}</svg>` : "<span class=\"fig\"></span>";

/* ── Тексты ── */
const Texts = {
  /** Не вся сура, а отрывок (Аят аль-Курси). */
  piece: s => s.ayat[0]?.n > 1,
  sura: n => BOOK.suras.find(s => s.n === n),
  /** Сура, выбранная для ракаата; пока не выбирали — последние четыре суры списка по порядку. */
  pick(rak) { const own = this.sura(Store.set.suras[rak - 1]); if (own) return own; const l = BOOK.suras.filter(s => s.n !== 1).sort((a, b) => a.n - b.n).slice(-4); return l[(Math.max(1, rak) - 1) % l.length]; },
  /** Запись шага → { title, note, units: [{ ar, tr, ru, text }] }; units — неделимые куски: аяты или строки. */
  open(t, rak) {
    if (typeof t === 'string') { const x = BOOK.texts[t]; return x ? { title: x.title, units: this.lines(x), note: x.note || x.fn || '', count: x.count || 1, src: x.src } : null; }
    if (t?.sura !== undefined) { const s = t.sura === 'choice' ? this.pick(rak) : this.sura(t.sura); return s ? { title: this.piece(s) ? s.title : 'Сура ' + s.title, units: s.ayat.map(a => ({ ar: a.ar, tr: a.tr, ru: a.ru })), sura: s.n } : null; }
    return t ? { title: t.title, units: this.lines(t), note: t.note || '', count: t.count || 1 } : null;
  },
  /** Строки арабского, транскрипции и смысла идут вместе, только когда их поровну. */
  lines(x) {
    const k = ['ar', 'tr', 'ru', 'text'].filter(a => x[a]), l = k.map(a => String(x[a]).split(/\n+/).filter(s => s.trim())), n = l[0]?.length || 0;
    if (!n) return []; if (l.some(a => a.length !== n)) return [Object.fromEntries(k.map(a => [a, x[a]]))];
    return l[0].map((_, i) => Object.fromEntries(k.map((a, j) => [a, l[j][i]])));
  },
  /** Что показать из куска: выбранное, а если такого в источнике нет — что есть. */
  seen(u, show) { const k = ['ar', 'tr', 'ru'].filter(a => show[a] && u[a]); return k.length ? k : ['text', 'tr', 'ar', 'ru'].filter(a => u[a]).slice(0, 1); },
  html(u, show) { return this.seen(u, show).map(k => `<p class="t-${k}"${k === 'ar' ? ' lang="ar" dir="rtl"' : ''}>${esc(u[k]).replace(/\[\d+\]/g, '<sup>$&</sup>')}</p>`).join(''); }
};
/** Текст целиком: строки и примечание к нему. */
const wholeText = (x, title) => `<div class="dua">${title ? `<h3>${esc(x.title)}</h3>` : ''}${x.units.map(u => Texts.html(u, Store.set.read)).join('')}${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}</div>`;
const times = n => n > 1 ? ` · ${n} ${many(n, 'раз', 'раза', 'раз')}` : '';
const showRow = (at, of = null) => `<div class="chips" role="group" aria-label="Что показывать">${Object.keys(LANG).filter(k => !of || of.some(u => u[k])).map(k => `<button type="button" class="chip" data-a="show" data-at="${at}" data-v="${k}" aria-pressed="${Store.set[at][k]}">${LANG[k]}</button>`).join('')}</div>`;

/* ── Источники внизу разделов ── */
function sources(ids) {
  const l = BOOK.sources.filter(s => !ids || ids.includes(s.id)); if (!l.length && !BOOK.madhhab) return '';
  return `<footer class="src">${BOOK.madhhab ? `<p>${esc(BOOK.madhhab)}</p>` : ''}${BOOK.warn ? `<p>${esc(BOOK.warn)}</p>` : ''}${l.length ? `<details><summary>Источники</summary><ul>${l.map(s => `<li>${/^https:\/\//.test(s.url || '') ? `<button type="button" class="link" data-a="url" data-v="${esc(s.url)}">${esc(s.name)}</button>` : esc(s.name)}${s.license ? `<small>${esc(s.license)}</small>` : ''}</li>`).join('')}</ul></details>` : ''}</footer>`;
}
const srcOf = (...l) => [...new Set(l.flat(3).filter(Boolean))];

/* ── Переходы: стопка экранов, у каждого своя прокрутка ── */
const SCREEN = {};      // имя → { title, html(a), ready?(a), leave?() }
const Nav = {
  stack: [{ s: 'home' }],
  get top() { return this.stack.at(-1); },
  go(s, a = {}) { this.top.y = $('view').scrollTop; SCREEN[this.top.s].leave?.(); this.stack.push({ s, a }); this.draw(); },
  back() { if (this.stack.length < 2) return false; SCREEN[this.top.s].leave?.(); this.stack.pop(); this.draw(this.top.y); return true; },
  draw(y = 0) {
    const t = this.top, d = SCREEN[t.s], a = t.a || {}, title = typeof d.title === 'function' ? d.title(a) : d.title, v = $('view');
    v.className = 's-' + t.s; v.innerHTML = `<header class="bar">${this.stack.length > 1 ? `<button type="button" class="ib own" data-a="back" aria-label="Назад">${IC.back}</button>` : ''}<h1>${esc(title)}</h1>${d.tools?.(a) || ''}</header><div class="page">${d.html(a)}</div>`;
    v.scrollTop = y; d.ready?.(a);
  },
  /** Перерисовать, не сдвигая страницу. */
  again() { this.draw($('view').scrollTop); }
};

/* ── Окно снизу ── */
const Sheet = {
  was: null,
  open(html, label) { this.was ||= document.activeElement; const b = $('sheet-box'); b.setAttribute('aria-label', label); b.innerHTML = `<header><h2>${esc(label)}</h2><button type="button" class="ib" data-a="shut" aria-label="Закрыть">${IC.close}</button></header>${html}`; $('sheet').hidden = false; b.querySelector('button').focus({ preventScroll: true }); },
  close() { if ($('sheet').hidden) return false; $('sheet').hidden = true; $('sheet-box').innerHTML = ''; try { this.was?.focus?.({ preventScroll: true }); } catch {} this.was = null; return true; }
};
const ACT = {
  back() { Nav.back(); }, shut() { Sheet.close(); },
  go(e) { Nav.go(e.dataset.s, e.dataset.p ? JSON.parse(e.dataset.p) : {}); },
  url(e) { try { window.parent.open(e.dataset.v, '_blank', 'noopener'); } catch { window.open(e.dataset.v, '_blank', 'noopener'); } },      // ссылки из фрейма платформы сами не открываются
  show(e) { const f = Store.set[e.dataset.at], k = e.dataset.v; f[k] = !f[k]; if (!Object.values(f).some(Boolean)) { f[k] = true; KuArcade.toast('Хотя бы один вид текста нужен'); return; } Store.save(); e.setAttribute('aria-pressed', f[k]); if (e.dataset.at === 'les') Train.texts(); else Nav.again(); }
};
const link = (s, p) => `data-a="go" data-s="${s}" data-p="${esc(JSON.stringify(p || {}))}"`;
const seg = (act, list, now, label) => `<div class="seg" role="group" aria-label="${label}">${list.map(([v, n]) => `<button type="button" data-a="${act}" data-v="${v}" aria-pressed="${String(v) === String(now)}">${n}</button>`).join('')}</div>`;
const flip = (act, on, name, sub = '') => `<button type="button" class="flip" role="switch" aria-checked="${!!on}" data-a="${act}"><span>${name}${sub ? `<small>${sub}</small>` : ''}</span><i></i></button>`;
