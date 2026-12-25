'use strict';
/* Связи между страницами: виды, подписи с обеих сторон и родство, которое выводится из «родитель», «супруг» и «брат или сестра».
 * Общий код приложения и сервера для Claude, поэтому без DOM. Связь: { id, a, b, kind, word, since, note } — кем a приходится b;
 * хранится на странице a в поле links: { to, kind, word, since, note }. */
globalThis.DiaryKin = (() => {
  // Подпись: кем a приходится b → [мужчина, женщина, неизвестно]; back — кем b приходится a. Нет back — связь одинакова с обеих сторон.
  const KINDS = {
    parent: { name: 'Родитель', group: 'kin', a: ['папа', 'мама', 'родитель'], back: ['сын', 'дочь', 'ребёнок'] },
    spouse: { name: 'Муж или жена', group: 'kin', a: ['муж', 'жена', 'супруг'] },
    sibling: { name: 'Брат или сестра', group: 'kin', a: ['брат', 'сестра', 'брат или сестра'] },
    friend: { name: 'Друг', group: 'soc', a: ['друг', 'подруга', 'друг'] },
    colleague: { name: 'Коллега', group: 'soc', a: ['коллега', 'коллега', 'коллега'] },
    boss: { name: 'Начальник', group: 'soc', a: ['начальник', 'начальница', 'начальник'], back: ['подчинённый', 'подчинённая', 'подчинённый'] },
    mentor: { name: 'Наставник', group: 'soc', a: ['наставник', 'наставница', 'наставник'], back: ['ученик', 'ученица', 'ученик'] },
    partner: { name: 'Партнёр', group: 'soc', a: ['партнёр', 'партнёр', 'партнёр'] },
    known: { name: 'Знакомый', group: 'soc', a: ['знакомый', 'знакомая', 'знакомый'] },
    other: { name: 'Своё слово', group: 'soc', a: ['связь', 'связь', 'связь'] },
    place: { name: 'Место', group: 'place', a: ['место', 'место', 'место'] },     // a — человек, b — место
    about: { name: 'Заметка о', group: 'note', a: ['заметка', 'заметка', 'заметка'] }        // a — заметка, b — о ком
  };
  /* Кем приходится: подпись, вид связи, на чьей странице хранится (a — на странице того, о ком речь, b — на другой) и пол, который из этого следует. */
  const ROLES = [['Папа', 'parent', 'a', 'm'], ['Мама', 'parent', 'a', 'f'], ['Сын', 'parent', 'b', 'm'], ['Дочь', 'parent', 'b', 'f'], ['Муж', 'spouse', 'a', 'm'], ['Жена', 'spouse', 'a', 'f'], ['Брат', 'sibling', 'a', 'm'], ['Сестра', 'sibling', 'a', 'f'], ['Друг', 'friend', 'a'], ['Коллега', 'colleague', 'a'], ['Начальник', 'boss', 'a'], ['Подчинённый', 'boss', 'b'], ['Наставник', 'mentor', 'a'], ['Ученик', 'mentor', 'b'], ['Партнёр', 'partner', 'a'], ['Знакомый', 'known', 'a'], ['Место', 'place', 'b'], ['Своё слово', 'other', 'a']];
  /** Все связи между данными страницами. Записанную с обеих сторон показываем один раз. */
  function links(pages) {
    const have = new Set(pages.map(p => p.id)), seen = new Set(), out = [];
    for (const p of pages) for (const l of p.links || []) { if (!have.has(l.to)) continue; const k = l.kind + (KINDS[l.kind]?.back || l.kind === 'place' || l.kind === 'about' ? ':' + p.id + ':' + l.to : ':' + Math.min(p.id, l.to) + ':' + Math.max(p.id, l.to)); if (!KINDS[l.kind] || seen.has(k)) continue; seen.add(k); out.push({ id: `${p.id}-${l.to}-${l.kind}`, a: p.id, b: l.to, kind: l.kind, word: l.word || '', since: l.since || '', note: l.note || '' }); }
    return out;
  }
  /** Та же связь, уже записанная с любой стороны. */
  const same = (all, l) => all.find(x => x.kind === l.kind && (x.a === l.a && x.b === l.b || !KINDS[l.kind].back && !['place', 'about'].includes(l.kind) && x.a === l.b && x.b === l.a));
  const who = p => !p.own && !p.day && (p.section === 'family' || p.section === 'people' || !!p.self);
  /** Почему такую связь записать нельзя; пусто — можно. all — остальные связи. */
  function problem(pages, all, l) {
    const a = pages.find(p => p.id === l.a), b = pages.find(p => p.id === l.b), g = KINDS[l.kind]?.group; if (!g || !a || !b) return 'Такой связи не бывает'; if (a === b) return 'Связать страницу саму с собой нельзя';
    if (g === 'note') return a.section !== 'notes' ? 'Прикрепить можно только заметку' : who(b) || b.section === 'places' ? '' : 'Заметку прикрепляют к человеку или месту';
    if (g === 'place') return !who(a) ? 'С местом связывают человека' : b.section !== 'places' ? `«${b.title}» — не место` : ''; if (!who(a) || !who(b)) return 'Так связывают только людей';
    if (l.kind !== 'parent') return ''; const F = family(pages, all.filter(x => !(x.kind === 'parent' && x.a === l.a && x.b === l.b))); if (F.parents(l.b).length > 1) return `У «${b.title}» уже записаны оба родителя`;
    const up = [l.a], seen = new Set(); while (up.length) { const x = up.pop(); if (x === l.b) return `«${b.title}» уже записан предком: «${a.title}»`; if (!seen.has(x)) { seen.add(x); up.push(...F.parents(x)); } } return '';
  }
  const bySex = (l, p) => l[p?.sex === 'm' ? 0 : p?.sex === 'f' ? 1 : 2];
  /** Кем страница who приходится по связи l другой её стороне. */
  const role = (l, who) => { const k = KINDS[l.kind]; return l.word || bySex(l.a === who.id || !k.back ? k.a : k.back, who); };

  const year = p => +(/\d{4}/.exec(p.years || '') || [9999])[0];
  /** Родня человека одним шагом. */
  function family(pages, links) {
    const by = new Map(pages.map(p => [p.id, p])), box = new Map(), at = id => { if (!box.has(id)) box.set(id, { up: [], down: [], mate: [], sib: [] }); return box.get(id); };
    for (const l of links) { if (!by.has(l.a) || !by.has(l.b)) continue;
      if (l.kind === 'parent') { at(l.b).up.push(l.a); at(l.a).down.push(l.b); } else if (l.kind === 'spouse') { at(l.a).mate.push(l.b); at(l.b).mate.push(l.a); } else if (l.kind === 'sibling') { at(l.a).sib.push(l.b); at(l.b).sib.push(l.a); } }
    const uniq = l => [...new Set(l)], order = l => uniq(l).sort((a, b) => year(by.get(a)) - year(by.get(b)));
    const parents = id => uniq(at(id).up).sort((a, b) => (by.get(a).sex === 'f') - (by.get(b).sex === 'f')), kids = id => order(at(id).down), mates = id => uniq(at(id).mate);
    const sibs = id => { const out = new Set(), go = [id]; while (go.length) { const x = go.pop(); for (const y of [...at(x).sib, ...at(x).up.flatMap(p => at(p).down)]) if (y !== id && !out.has(y)) { out.add(y); go.push(y); } } return order([...out]); };
    return { by, parents, kids, mates, sibs, has: id => box.has(id) && Object.values(box.get(id)).some(x => x.length) };
  }

  const GEN = { папа: 'папы', мама: 'мамы', родитель: 'родителя', муж: 'мужа', жена: 'жены', супруг: 'супруга', брат: 'брата', сестра: 'сестры', сын: 'сына', дочь: 'дочери', ребёнок: 'ребёнка', дедушка: 'дедушки', бабушка: 'бабушки', прадедушка: 'прадедушки', прабабушка: 'прабабушки' };
  const W = { up: ['папа', 'мама', 'родитель'], down: ['сын', 'дочь', 'ребёнок'], mate: ['муж', 'жена', 'супруг'], sib: ['брат', 'сестра', 'брат или сестра'] };
  /** Кем все родные приходятся человеку me: Map id → «отец мамы», «племянник, сын сестры»… */
  function kin(F, me) {
    const path = new Map([[me, []]]), go = [me];
    while (go.length) { const x = go.shift(), p = path.get(x); if (p.length > 8) continue;
      for (const [step, l] of [['up', F.parents(x)], ['sib', F.sibs(x)], ['mate', F.mates(x)], ['down', F.kids(x)]]) for (const y of l) if (!path.has(y)) { path.set(y, [...p, [step, y]]); go.push(y); } }
    const word = ([s, id]) => bySex(W[s], F.by.get(id)), out = new Map();
    for (const [id, p] of path) {
      if (!p.length) continue; const n = p.length, steps = p.map(x => x[0]).join(' '), last = word(p.at(-1)), sex = F.by.get(id).sex, line = () => p[0][0] === 'up' ? ' по ' + (F.by.get(p[0][1]).sex === 'f' ? 'маме' : 'папе') : '';
      const nom = w => w === 'папа' ? 'отец' : w === 'мама' ? 'мать' : w, of = k => GEN[word(p[k])] || word(p[k]);
      let t;
      if (n === 1) t = last;
      else if (/^up( up)+$/.test(steps)) t = n === 2 ? `${nom(last)} ${of(0)}` : n === 3 ? `${nom(last)} ${F.by.get(p[1][1]).sex === 'f' ? 'бабушки' : 'дедушки'}` : `предок, ${n}-е колено`;
      else if (/^down( down)+$/.test(steps)) t = 'пра'.repeat(n - 2) + bySex(['внук', 'внучка', 'внук'], { sex });
      else if (steps === 'up up sib') t = `${last} ${F.by.get(p[1][1]).sex === 'f' ? 'бабушки' : 'дедушки'}${line()}`;
      else if (steps === 'sib down') t = `${bySex(['племянник', 'племянница', 'племянник'], { sex })}, ${last} ${of(0)}`;
      else if (steps === 'up sib down') t = bySex(['двоюродный брат', 'двоюродная сестра', 'двоюродный брат или сестра'], { sex }) + line();
      else t = [nom(last), ...p.slice(0, -1).map((x, k) => of(k)).reverse()].join(' ');
      out.set(id, t);
    }
    return out;
  }
  return { KINDS, ROLES, who, links, same, problem, role, family, kin, year };
})();
