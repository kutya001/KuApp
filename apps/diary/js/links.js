'use strict';
/* Люди и связи: списки «Я», «Семья», «Люди», «Места», страница человека, окно связи. */
const self = () => Store.all().find(p => p.self), isWho = DiaryKin.who, nameOf = p => p.self ? 'Я' : p.day ? titleOf(p) : p.title;
const linksOf = p => Store.links().filter(l => l.a === p.id || l.b === p.id), other = (l, p) => Store.get(l.a === p.id ? l.b : l.a), wordOf = (l, who) => DiaryKin.role(l, who);
let famMemo = null; const fam = () => famMemo?.v === Store.ver ? famMemo.f : (famMemo = { v: Store.ver, f: DiaryKin.family(Store.all(), Store.links()) }).f;
const kinOf = id => { const m = DiaryKin.kin(fam(), id); m.self = self()?.id; return m; };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '', ava = p => p.section === 'places' ? `<span class="ava sq" aria-hidden="true">${ic('pin')}</span>` : p.section === 'notes' ? `<span class="ava sq" aria-hidden="true">${ic('note')}</span>` : p.section === 'work' ? Work.ava(p) : `<span class="ava" aria-hidden="true">${esc(nameOf(p).split(' ').map(w => [...w][0]).join('').slice(0, 2).toUpperCase())}</span>`;
const line = (p, sub, end = ic('next'), a = `data-go="${p.id}"`) => `<button type="button" class="ln" ${a}>${ava(p)}<span class="txt"><b>${esc(nameOf(p))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${end}</button>`;
const group = (h, body) => body ? `<section class="grp"><h2>${h}</h2><div class="isle">${body}</div></section>` : '';
const chapters = p => Store.all().filter(x => x.own === p.id).sort((a, b) => DiaryKin.year(a) - DiaryKin.year(b)), notesOf = p => linksOf(p).filter(l => l.kind === 'about' && l.b === p.id).map(l => Store.get(l.a)).filter(Boolean);
const time = list => list.map(c => `<button type="button" class="chap" data-go="${c.id}"><i></i><small>${esc(c.years || 'без года')}</small><b>${esc(c.title)}</b><span>${esc(lead(c))}</span></button>`).join('');

/* ── Списки ── */
function seg() {
  const T = sec === 'family' ? [['list', 'Список'], ['tree', 'Древо'], ['ata', 'Жети ата']] : sec === 'people' || sec === 'places' ? [['people', 'Люди'], ['places', 'Места']] : sec === 'notes' ? [['all', 'Все'], ['plain', 'Обычные'], ['tags', 'Теги']] : null; if (!T) return '';
  const on = tab[sec] || sec; return `<div class="seg" role="group" aria-label="Вид">${T.map(t => `<button type="button" data-act="tab" data-t="${t[0]}" aria-pressed="${t[0] === on}">${t[1]}</button>`).join('')}</div>`;
}
const addBtn = (s, t) => `<button type="button" class="add" data-act="edit" data-sec-new="${s}">${ic('plus')}${t}</button>`;
const Lists = {
  me() {
    const me = self(); if (!me) return Store.of('me').map(p => row(p)).join('') + addBtn('self', 'Рассказать о себе'); const c = chapters(me), rest = Store.of('me').filter(p => p !== me && !p.own), n = notesOf(me);
    return `${group('', `<button type="button" class="ln" data-go="${me.id}">${ava(me)}<span class="txt"><b>${esc(me.title)}</b><small>${esc(me.note)}</small></span>${ic('next')}</button>`)}${group('Биография', time(c) + `<button type="button" class="add" data-act="chapter" data-own="${me.id}">${ic('plus')}Глава</button>`)}${group('Другое', rest.map(p => line(p, p.note || lead(p))).join(''))}${group('Заметки обо мне', n.map(p => line(p, lead(p))).join(''))}`;
  },
  family() {
    if (tab.family === 'ata') return ata(); const me = self(), F = fam(), K = me ? kinOf(me.id) : new Map(), G = { near: [], up0: [], up1: [], mate: [], rest: [] };
    const step = me ? (() => { const s = new Map(), mark = (ids, k) => { const go = [...ids]; while (go.length) { const x = go.pop(); if (s.has(x) || x === me.id) continue; s.set(x, k); go.push(...F.parents(x), ...F.kids(x), ...F.sibs(x), ...F.mates(x)); } }; [...F.parents(me.id), ...F.mates(me.id), ...F.kids(me.id), ...F.sibs(me.id)].forEach(x => s.set(x, 'near')); F.sibs(me.id).forEach(x => mark([...F.kids(x), ...F.mates(x)], 'near')); for (const p of F.parents(me.id)) mark([...F.parents(p), ...F.sibs(p)], F.by.get(p).sex === 'f' ? 'up1' : 'up0'); for (const m of F.mates(me.id)) mark([...F.parents(m), ...F.sibs(m)], 'mate'); return s; })() : new Map();
    for (const p of Store.of('family')) G[step.get(p.id) || 'rest'].push(p);
    if (me) { const near = [...F.parents(me.id), ...F.mates(me.id), ...F.kids(me.id), ...F.sibs(me.id)], rank = p => { const i = near.indexOf(p.id); return i < 0 ? 99 : i; }; G.near.sort((a, b) => rank(a) - rank(b)); for (const k of ['up0', 'up1', 'mate']) G[k].sort((a, b) => DiaryKin.year(a) - DiaryKin.year(b)); } const show = l => l.map(p => line(p, cap(K.get(p.id) && DiaryText.norm(K.get(p.id)) !== DiaryText.norm(p.title) ? K.get(p.id) : p.note))).join('');
    return group('Близкие', show(G.near)) + group('По папе', show(G.up0)) + group('По маме', show(G.up1)) + group(self()?.sex === 'f' ? 'Родня мужа' : 'Родня жены', show(G.mate)) + group('Связь не указана', show(G.rest)) + addBtn('family', NEW.family);
  },
  people() {
    const by = new Map(), none = [], me = self(); for (const p of Store.of('people')) { const at = linksOf(p).filter(l => l.kind === 'place'); if (at.length) for (const l of at) (by.get(l.b) || by.set(l.b, []).get(l.b)).push([p, l]); else none.push(p); }
    const tie = p => { const l = me && linksOf(p).find(l => other(l, p)?.id === me.id && l.kind !== 'about'); return l ? cap(wordOf(l, p)) : ''; };
    return [...by].sort((a, b) => b[1].length - a[1].length).map(([id, l]) => group(esc(Store.get(id).title), l.map(([p, k]) => line(p, [tie(p), k.word || p.note].filter(Boolean).join(', '))).join(''))).join('') + group('Без места', none.map(p => line(p, [tie(p), p.note].filter(Boolean).join(', '))).join('')) + addBtn('people', NEW.people);
  },
  places() { return group('', Store.of('places').map(p => { const n = linksOf(p).filter(l => l.kind === 'place').length; return line(p, [p.note, n && `людей: ${n}`].filter(Boolean).join(', ')); }).join('')) + addBtn('places', 'Добавить место'); },
  notes() { return Store.of('notes').map(p => { const w = linksOf(p).filter(l => l.kind === 'about').map(l => other(l, p)).filter(Boolean); return `<button type="button" class="day note isle ${chosen(p) ? 'sel' : ''}" data-go="${p.id}"><span class="txt"><h3>${esc(p.title)}</h3><p>${esc(p.note || lead(p))}</p>${w.length + Tags.of(p.body).length ? `<span class="who">${w.map(x => `<span class="tag">${esc(nameOf(x))}</span>`).join('')}${Tags.of(p.body).slice(0, 5).map(t => `<span class="tag hash">#${esc(t)}</span>`).join('')}</span>` : ''}</span></button>`; }).join('') + addBtn('notes', NEW.notes); }
};
/** Жети ата: семь предков по отцу. */
function ata() {
  const F = fam(), N = ['Ата', 'Чоң ата', 'Баба', 'Буба', 'Кубар', 'Жото', 'Жете'], out = []; let x = self()?.id; const w = Store.get(x);
  for (let i = 0; i < 7; i++) { const child = x; x = x && F.parents(x).find(p => F.by.get(p).sex !== 'f'); const p = x && Store.get(x); out.unshift(p ? `<li><span>${i + 1}</span>${line(p, `${N[i]}${p.years ? ', ' + p.years : ''}`)}</li>` : `<li class="no"><span>${i + 1}</span><button type="button" class="ln" ${child ? `data-act="link" data-page="${child}" data-kind="Папа"` : 'disabled'}><span class="txt"><b>${N[i]}</b><small>${child ? 'Добавить' : 'Пока неизвестен'}</small></span>${child ? ic('plus') : ''}</button></li>`); }
  return `<p class="lead">Семь предков по отцовской линии, от вас вверх.</p><ol class="ata">${out.join('')}<li class="you"><span>0</span>${w ? line(w, 'Вы') : ''}</li></ol>`;
}

/* ── Страница ── */
function ties(p) {
  const L = linksOf(p).filter(l => l.kind !== 'about' && other(l, p)), kin = [], soc = [], at = [];
  for (const l of L) { const o = other(l, p), g = DiaryKin.KINDS[l.kind].group, more = [l.since && 'с ' + l.since, l.note].filter(Boolean).join(', '); (g === 'kin' ? kin : g === 'place' ? at : soc).push([o, cap(g === 'place' ? (l.word || (p.section === 'places' ? '' : 'Место')) : wordOf(l, o)) + (more ? ': ' + more : ''), l]); }
  const F = fam(), have = new Set(kin.map(k => k[0].id)); if (isWho(p)) for (const s of F.sibs(p.id)) if (!have.has(s)) kin.push([Store.get(s), cap(DiaryKin.role({ kind: 'sibling', a: s, b: p.id }, F.by.get(s))), null]);
  const order = k => { const r = F; return r.parents(p.id).includes(k[0].id) ? 0 : r.mates(p.id).includes(k[0].id) ? 1 : r.kids(p.id).includes(k[0].id) ? 2 : 3; }; kin.sort((a, b) => order(a) - order(b));
  const rows = l => l.map(([o, t, k]) => `<div class="tie">${line(o, t, '')}${k ? `<button type="button" class="ib" data-act="link" data-page="${p.id}" data-link="${k.id}" aria-label="Править связь: ${esc(nameOf(o))}">${ic('edit')}</button>` : ''}</div>`).join('');
  return { n: kin.length + soc.length + at.length, html: rows(kin) + rows(soc) + rows(at) };
}
function pageView(p) {
  const who = isWho(p), me = self(), k = who && me && p !== me ? kinOf(me.id).get(p.id) : '', up = p.own && Store.get(p.own), t = who || p.section === 'places' ? ties(p) : null, ch = who ? chapters(p) : [], notes = who || p.section === 'places' ? notesOf(p) : [], ab = p.section === 'notes' ? linksOf(p).filter(l => l.kind === 'about') : [];
  const job = p.section === 'places' && Store.of('work').find(j => DiaryText.norm(j.title) === DiaryText.norm(p.title)), back = Store.all().filter(x => x.id !== p.id && x.own !== p.id && p.own !== x.id && !notes.includes(x) && DiaryText.links(x.body).some(n => Store.named(n)?.id === p.id)).sort((a, b) => (b.day || '') < (a.day || '') ? -1 : 1);
  const sub = [(k && DiaryText.norm(k) === DiaryText.norm(p.title) ? '' : cap(k)) || (who ? '' : p.section === 'places' ? 'Место' : ''), p.years, p.note].filter((x, i, a) => x && a.findIndex(y => y && y.toLowerCase() === x.toLowerCase()) === i).join(' · ').replaceAll(' · ', ', '), part = (h, n, body, add) => `<section class="part"><header><h3>${h}</h3>${n ? `<span class="soft">${n}</span>` : ''}${add || ''}</header>${body}</section>`, plus = (a, l) => `<button type="button" class="mini" data-act="${a}" data-page="${p.id}" data-own="${p.id}">${ic('plus')}${l}</button>`;
  return `<article class="paper isle"><header class="${who || p.section === 'places' ? 'id' : ''}">${who || p.section === 'places' ? ava(p) : ''}<div>${up ? `<button type="button" class="crumb" data-go="${up.id}">Биография: ${esc(nameOf(up))}</button>` : ''}<h2>${esc(p.title)}</h2>${sub ? `<small>${esc(sub)}</small>` : ''}</div></header>
  ${ab.length || p.section === 'notes' ? `<div class="chips abt">${ab.map(l => { const o = other(l, p); return o ? `<button type="button" data-go="${o.id}">${esc(nameOf(o))}</button>` : ''; }).join('')}<button type="button" data-act="about" data-page="${p.id}">${ic('plus')}О ком</button></div>` : ''}
  ${hearBtn(p)}<div class="md">${md(p.body, true) || (who ? '' : '<p class="soft">Страница пустая</p>')}</div>
  ${t ? part(p.section === 'places' ? 'Кто здесь' : 'Связи', t.n, (t.n ? `<div class="two">${t.html}</div>` : '<p class="soft">Пока никого. Добавьте связь, и она появится с обеих сторон.</p>') + (t.n && !graphOn ? `<div class="net"><canvas id="mini" aria-hidden="true"></canvas><button type="button" class="btn" data-act="net" data-page="${p.id}">${ic('graph')}На графе</button>${p.section === 'family' || p.self ? `<button type="button" class="btn t" data-act="tree" data-page="${p.id}">${ic('tree')}На древе</button>` : ''}</div>` : ''), plus('link', 'Связь')) : ''}
  ${who ? part('Биография', ch.length, ch.length ? `<div class="time">${time(ch)}</div>` : '<p class="soft">Глав пока нет. Например: детство, учёба, работа.</p>', plus('chapter', 'Глава')) : ''}
  ${who || p.section === 'places' ? `<button type="button" class="btn chr" data-act="twho" data-id="${p.id}" data-from="${p.id}">${ic('cal')}Хронология${p.self ? '' : ': ' + esc(nameOf(p))}</button>` : ''}
  ${job ? `<button type="button" class="btn chr" data-go="${job.id}">${ic('work')}Записи и задачи по работе</button>` : ''}
  ${part('Задачи', '', Work.about(p) || '<p class="soft">Задач пока нет.</p>', plus('taskFor', 'Задача'))}
  ${who || notes.length ? part('Заметки', notes.length, notes.map(n => line(n, lead(n))).join('') || '<p class="soft">Заметок пока нет.</p>', plus('noteTo', 'Заметка')) : ''}
  ${back.length ? `<details open><summary>${ic('cal')}Где упоминается<span class="soft">${back.length}</span>${ic('down')}</summary>${back.slice(0, 100).map(d => `<button type="button" class="ment" data-go="${d.id}"><b>${d.day ? short(d.day) : secName(d.section)}</b><span>${esc(titleOf(d))}</span></button>`).join('')}</details>` : ''}
  ${wordsOf(p)}${actsOf(p)}</article>`;
}

/* ── Окно связи ── */
const ROLES = DiaryKin.ROLES;
/** Со страницы места: кто здесь. Дальше — обычное окно связи этого человека. */
function atPlace(place) {
  const el = sheet('Кто здесь', '<label class="fld">Найти<input class="inp" id="w-find" type="search" placeholder="Имя" autocomplete="off"></label><div class="isle hits" id="w-list"></div>'), f = el.querySelector('#w-find'), box = el.querySelector('#w-list');
  const show = () => { const s = DiaryText.norm(f.value); box.innerHTML = Store.all().filter(x => isWho(x) && (!s || DiaryText.norm([nameOf(x), x.title, x.note, ...x.names].join(' ')).includes(s))).slice(0, 8).map(x => line(x, x.note, '', `data-who="${x.id}"`)).join('') || '<p class="none">Никого не нашлось. Человека добавляют в разделе «Люди».</p>'; };
  f.oninput = show; box.onclick = e => { const b = e.target.closest('[data-who]'); if (b) Acts.link({ page: b.dataset.who, kind: 'Место', to: place.id }); }; show();
}
/** Место связывают с человеком с той же кнопки: сначала выбираем человека. */
Acts.link = d => {
  if (Store.get(d.page)?.section === 'places' && !d.link) return atPlace(Store.get(d.page));
  let p = Store.get(d.page); const old = d.link && Store.links().find(l => l.id === d.link); if (old?.kind === 'place') p = Store.get(old.a); const o0 = old && other(old, p), side = old && (old.a === p.id ? 'b' : 'a');
  let r = ROLES.find(x => old ? x[1] === old.kind && (!DiaryKin.KINDS[old.kind].back || x[2] === side) && (!x[3] || x[3] === (o0.sex || 'm')) : x[0] === d.kind) || null, to = o0 || Store.get(d.to) || null, find = '';
  const kinds = ROLES, bt = x => `<button type="button" data-r="${x[0]}" aria-pressed="${x === r}">${x[0]}</button>`;
  const el = sheet(old ? 'Связь' : 'Новая связь', '<div id="lk"></div>'), box = el.querySelector('#lk');
  function show() {
    const pool = Store.all().filter(x => x !== p && (r?.[1] === 'place' ? x.section === 'places' : isWho(x))), s = DiaryText.norm(find), hit = (s ? pool.filter(x => DiaryText.norm([nameOf(x), x.title, x.note, ...x.names].join(' ')).includes(s)) : pool.slice(0, 5)).slice(0, 6);
    box.innerHTML = `<p class="who-l">Кто для «${esc(nameOf(p))}»</p><div class="chips tight"><small>Семья</small>${kinds.slice(0, 8).map(bt).join('')}<small>Люди и места</small>${kinds.slice(8).map(bt).join('')}</div>
      ${r?.[1] === 'other' ? `<label class="fld">Как назвать связь<input class="inp" id="l-word" value="${esc(old?.word || '')}" placeholder="Например: сосед, тренер"></label>` : ''}
      ${to ? `<div class="fld">С кем<div class="isle picked">${line(to, to.note, ic('close'), 'data-un="1"')}</div></div>` : `<label class="fld">${r?.[1] === 'place' ? 'Какое место' : 'С кем'}<input class="inp" id="l-find" type="search" placeholder="Начните писать имя" value="${esc(find)}" autocomplete="off"></label><div class="isle hits" ${r ? '' : 'hidden'}>${hit.map(x => line(x, x.note, '', `data-to="${x.id}"`)).join('')}${find.trim() && !hit.some(x => DiaryText.norm(x.title) === s) ? `<button type="button" class="add" data-new="1">${ic('plus')}Создать «${esc(find.trim())}»</button>` : ''}</div>`}
      ${r?.[1] === 'place' ? `<label class="fld">Кем там<input class="inp" id="l-word" value="${esc(old?.word || '')}" placeholder="Например: разработчик, учился, владелец"></label>` : ''}
      ${r && !['parent', 'sibling'].includes(r[1]) ? `<div class="pair"><label class="fld">С какого года<input class="inp" id="l-since" inputmode="numeric" maxlength="9" value="${esc(old?.since || '')}" placeholder="2021"></label><label class="fld">Откуда знакомы<input class="inp" id="l-note" maxlength="200" value="${esc(old?.note || '')}" placeholder="Вместе учились"></label></div>` : ''}
      <div class="acts"><button type="button" class="btn p" id="l-ok" ${r && to ? '' : 'disabled'}>${old ? 'Сохранить' : 'Связать'}</button>${old ? '<button type="button" class="btn bad" id="l-del">Убрать связь</button>' : ''}</div>`;
    const f = box.querySelector('#l-find'); if (f) f.oninput = () => { find = f.value; show(); const g = box.querySelector('#l-find'); g.focus(); g.setSelectionRange(9e3, 9e3); };
    const val = s => box.querySelector(s)?.value.trim() || '';
    const ok = box.querySelector('#l-ok'); ok.onclick = () => busy(ok, async () => { const L = { kind: r[1], a: r[2] === 'a' ? to.id : p.id, b: r[2] === 'a' ? p.id : to.id, word: val('#l-word'), since: val('#l-since'), note: val('#l-note') }; if (r[1] === 'place') { L.a = p.id; L.b = to.id; } const text = (old ? 'Связь изменена' : 'Новая связь') + ' на сайте: ' + nameOf(p) + ' и ' + nameOf(to);
      const s = await Store.tie(old || null, L, text, r[3] && !to.sex ? { [to.id]: r[3] } : {}, to.id === -1 ? to : null); if (!s.ok) throw new Error(s.taken ? `Страница «${to.title}» уже есть, найдите её в списке.` : 'Страницу прямо сейчас меняют на другом устройстве. Попробуйте ещё раз.'); shut(); draw(); toast(old ? 'Сохранено' : 'Связь видна с обеих сторон'); });
    const x = box.querySelector('#l-del'); if (x) x.onclick = async () => { if (await KuArcade.confirm('Страницы останутся, пропадёт только связь между ними.', { title: 'Убрать связь?', ok: 'Убрать', cancel: 'Отмена', danger: true })) busy(x, async () => { const s = await Store.tie(old, null, 'Связь убрана на сайте: ' + nameOf(p) + ' и ' + nameOf(o0)); if (!s.ok) throw new Error('Попробуйте ещё раз.'); shut(); draw(); toast('Связь убрана'); }); };
  }
  box.onclick = e => { const b = e.target.closest('[data-r],[data-to],[data-un],[data-new]'); if (!b) return; if (b.dataset.r) { r = ROLES.find(x => x[0] === b.dataset.r); if (to && (r[1] === 'place') !== (to.section === 'places')) to = null; } else if (b.dataset.un) to = null; else if (b.dataset.to) to = Store.get(b.dataset.to); else to = { id: -1, day: null, own: null, note: 'новая страница', names: [], sex: '', section: r[1] === 'place' ? 'places' : ['parent', 'spouse', 'sibling'].includes(r[1]) ? 'family' : 'people', title: find.trim().slice(0, 120) }; show(); };
  show();
};
Object.assign(Acts, {
  tab: d => { if (tab[sec]) tab[sec] = d.t; else sec = d.t; q = null; Tags.open(''); view('list'); }, chapter: d => Acts.edit({ secNew: Store.get(d.own).section, own: +d.own }), noteTo: d => Acts.edit({ secNew: 'notes', about: +d.page }), about: d => {
    const p = Store.get(d.page), el = sheet('О ком заметка', '<label class="fld">Найти<input class="inp" id="a-find" type="search" placeholder="Имя или место" autocomplete="off"></label><div class="isle hits" id="a-list"></div>'), f = el.querySelector('#a-find'), box = el.querySelector('#a-list'), has = x => linksOf(p).find(l => l.kind === 'about' && l.b === x.id);
    const show = () => { const s = DiaryText.norm(f.value), all = Store.all().filter(x => isWho(x) || x.section === 'places'), l = s ? all.filter(x => DiaryText.norm([nameOf(x), x.title, x.note, ...x.names].join(' ')).includes(s)) : [...all.filter(has), ...all.filter(x => !has(x))]; box.innerHTML = l.slice(0, 8).map(x => line(x, x.note, has(x) ? ic('check') : '', `data-to="${x.id}" aria-pressed="${!!has(x)}"`)).join('') || '<p class="none">Никого не нашлось</p>'; };
    f.oninput = show; box.onclick = e => { const b = e.target.closest('[data-to]'); if (!b) return; const x = Store.get(b.dataset.to), l = has(x); busy(b, async () => { const r = await Store.tie(l || null, l ? null : { kind: 'about', a: p.id, b: x.id }, 'О ком заметка, на сайте: ' + p.title); if (!r.ok) throw new Error('Попробуйте ещё раз.'); draw(); if (sheetEl === el) show(); }); }; show();
  },
  net: d => { shut(); q = null; graphOn = true; kept = cur; trail = []; leafBig = forceOn = false; pick = d?.page ? +d.page : 0; if (pick) cur = pick; boardKey = ''; $('#board').innerHTML = ''; draw(); }, tree: d => { graphOn = false; sec = 'family'; tab.family = 'tree'; root = +d.page || 0; pick = 0; boardKey = ''; view('list'); }
});
