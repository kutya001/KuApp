'use strict';
/* ===== МОИ СЛОВА: общий словарь прямо в «Студии» =====
 * Данные прежние: таблицы dict_* (js/api.js), wl_config — пара языков, wl_cache — копия для работы без сети, wl_progress — {ключ: {known 0…5, attempts, lastSeen}}.
 * Читают все, меняют вошедшие. Повторять можно теми же заданиями, что и наборы: слово превращается в item(). */
const Own = (() => {
  const KEYS = { cfg: 'wl_config', cache: 'wl_cache', prog: 'wl_progress' }, LANG = { ru: 'Русский', en: 'English', ko: '한국어' };
  const json = (k, d) => { try { const v = JSON.parse(store.get(k)); return v && typeof v === 'object' ? v : d; } catch { return d; } }, keep = (k, v) => store.set(k, JSON.stringify(v));
  let data = null, prog = {}, pair = null, cat = '', q = '', state = '', tabs = '', loaded = 0, job = null;
  const list = x => Array.isArray(x) ? x : [];
  function read() { if (data) return; const c = json(KEYS.cache, {}); data = { languages: list(c.languages), categories: list(c.categories), words: list(c.words).filter(w => w && w.wordFrom && w.wordTo), ratings: list(c.ratings) }; prog = json(KEYS.prog, {}); if (Array.isArray(prog)) prog = {}; const g = json(KEYS.cfg, {}); pair = g.langFrom && g.langTo ? [String(g.langFrom), String(g.langTo)] : ['ru', COURSE.code]; }
  const id = w => `${w.langFrom}_${w.langTo}_${w.category}_${w.wordFrom}`, known = w => Math.min(5, prog[id(w)]?.known || 0), lang = c => data.languages.find(l => l.code === c)?.name || LANG[c] || c;
  const mine = (c = cat) => data.words.filter(w => w.langFrom === pair[0] && w.langTo === pair[1] && (!c || w.category === c));
  const setPair = p => { pair = p; cat = ''; keep(KEYS.cfg, { ...json(KEYS.cfg, {}), langFrom: p[0], langTo: p[1] }); };
  const cache = () => keep(KEYS.cache, data);
  /** Слово словаря → слово для заданий: en — на изучаемом языке, ru — на родном. */
  const item = w => { const back = w.langTo === 'ru' && w.langFrom !== 'ru'; return { key: 'own:' + id(w), en: back ? w.wordFrom : w.wordTo, ru: back ? w.wordTo : w.wordFrom, lang: back ? w.langFrom : w.langTo, pron: w.transcription || '', own: w }; };
  /** Ответ на своё слово: известность растёт на шаг; «ещё учу» на карточке обнуляет, как и раньше. */
  function grade(x, ok, card) { const k = id(x.own), p = prog[k] || { known: 0, attempts: 0, lastSeen: 0 }; p.attempts = (p.attempts || 0) + 1; p.lastSeen = Date.now(); p.known = ok ? Math.min(5, (p.known || 0) + 1) : card ? 0 : Math.max(0, (p.known || 0) - 1); prog[k] = p; keep(KEYS.prog, prog); }
  const plain = s => s.toLowerCase().normalize('NFKC').replace(/[’`]/g, "'").replace(/[.,!?;:()«»"]/g, ' ').replace(/\s+/g, ' ').trim();
  const same = (said, right) => { const a = plain(said); if (!a) return 'no'; let typo = false; for (const r of [right, ...right.split(/[,;/]/)]) { const b = plain(r); if (a === b) return 'ok'; if (b.length > 4 && Course.dist(a, b) === 1) typo = true; } return typo ? 'typo' : 'no'; };

  async function sync(quiet) {
    if (job) return job; job = (async () => {
      const parts = ['languages', 'categories', 'words', 'ratings'], r = await Promise.allSettled(parts.map(async p => DictApi[p]())); r.forEach((x, i) => { if (x.status === 'fulfilled' && Array.isArray(x.value)) data[parts[i]] = x.value; });
      const bad = r.slice(0, 3).find(x => x.status === 'rejected'); state = bad ? 'off' : 'ok'; if (!bad) { loaded = Date.now(); cache(); } if (!quiet) note(bad ? 'Нет связи: показан сохранённый словарь' : 'Словарь обновлён'); if (open()) draw();
    })(); try { await job; } finally { job = null; }
  }
  const open = () => tab === 'words' && wordTab === 'own' && !sub && $('play').hidden && $('arena').hidden;
  function view(t) { read(); tabs = t; draw(); if (Date.now() - loaded > 60000) sync(true); }
  function draw() {
    const all = mine(''), learned = all.filter(w => known(w) >= 3).length, going = all.filter(w => known(w) > 0 && known(w) < 3).length, cats = data.categories.filter(c => all.some(w => w.category === c.id)), pairs = new Map(); data.words.forEach(w => { const k = w.langFrom + '|' + w.langTo; pairs.set(k, (pairs.get(k) || 0) + 1); }); const me = pair.join('|'); if (!pairs.has(me)) pairs.set(me, 0); if (cat && !cats.some(c => c.id === cat)) cat = '';
    const sel = mine();
    $('view').innerHTML = `<div class="page"><h1>Слова</h1>${tabs}
      <label class="field">Языки<select id="o-pair">${[...pairs].map(([k, n]) => { const [a, b] = k.split('|'); return `<option value="${esc(k)}"${k === me ? ' selected' : ''}>${esc(lang(a))} → ${esc(lang(b))} (${n})</option>`; }).join('')}</select></label>
      <div class="nums"><div><b>${learned}</b><small>знаю</small></div><div><b>${going}</b><small>учу</small></div><div><b>${all.length}</b><small>всего</small></div></div>
      <div class="two"><button class="btn2" id="o-add">＋ Добавить</button><button class="btn2" id="o-more">Списком, файл, темы</button></div>
      ${cats.length > 1 ? `<div class="chips"><button data-cat="" aria-pressed="${!cat}">Все</button>${cats.map(c => `<button data-cat="${esc(c.id)}" aria-pressed="${c.id === cat}">${esc((c.icon ? c.icon + ' ' : '') + c.name)}</button>`).join('')}</div>` : ''}
      ${sel.length > 1 ? `<div class="modes"><button data-mode="flip"><i>🃏</i>Карточки</button><button data-mode="choose"><i>☑️</i>Тест</button><button data-mode="type"><i>⌨️</i>Ввод</button></div>` : ''}${sel.length > 7 ? '<div class="games" id="o-games"></div>' : ''}
      ${all.length ? `<input id="o-q" type="search" placeholder="Найти слово" value="${esc(q)}" aria-label="Найти в моих словах"><div class="list own" id="o-list"></div>` : `<p class="soft">${job ? 'Загружаю словарь…' : state === 'off' ? 'Словарь не загрузился: нужна сеть.' : 'Здесь пока пусто. Добавьте слово, которое хотите запомнить.'}</p>`}</div>`;
    $('view').querySelectorAll('[data-wt]').forEach(b => b.onclick = () => { wordTab = b.dataset.wt; viewWords(); });
    $('o-pair').onchange = e => { setPair(e.target.value.split('|')); draw(); }; $('o-add').onclick = () => edit(); $('o-more').onclick = manage; $('view').querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; draw(); }); $('view').querySelectorAll('[data-mode]').forEach(b => b.onclick = () => study(b.dataset.mode)); if ($('o-games')) Arena.buttons($('o-games'), { id: 'own', title: 'Мои слова', items: sel.map(item) }, () => go('words'));
    if (!all.length) return; const fill = () => { const t = q.trim().toLowerCase(), l = sel.filter(w => !t || [w.wordFrom, w.wordTo, w.transcription || ''].some(x => x.toLowerCase().includes(t))); $('o-list').innerHTML = l.slice(0, 300).map(w => `<div><button data-hear="${w.id}"><i class="s${Math.min(4, known(w) + (known(w) > 2 ? 1 : 0))}"></i><b>${esc(w.wordFrom)}</b><span>${esc(w.wordTo)}</span></button><button class="pen" data-edit="${w.id}" aria-label="Изменить ${esc(w.wordFrom)}">✏️</button></div>`).join('') || '<p class="soft">Ничего не нашлось.</p>'; }; fill();
    $('o-q').oninput = e => { q = e.target.value; fill(); }; $('o-list').onclick = e => { const p = e.target.closest('[data-edit]'), h = e.target.closest('[data-hear]'), w = data.words.find(x => String(x.id) === (p?.dataset.edit || h?.dataset.hear)); if (!w) return; if (p) edit(w); else { const x = item(w); Voice.say(x.en, false, x.lang); } };
  }
  function study(mode) {
    const ws = mine().map(item); ws.forEach(w => { w.sibs = ws; B.extra.set(w.key, w); }); const fresh = Study.mix(ws, Math.random).sort((a, b) => known(a.own) - known(b.own)).slice(0, 20), l = Packs.drill(B, S, fresh, mode, Math.random).filter(e => !e.o || e.o.length > 1).map(({ tiles, ...e }) => e);
    Play.drill(l, { title: 'Мои слова', back: () => go('words'), own: mode === 'choose' ? rate : null });
  }
  /** Тест идёт в общий рейтинг словаря, как и раньше. */
  function rate(p) { if (!canEdit()) return; KuCloud.rpc('dict_submit_quiz', { p_words_learned: Object.values(prog).filter(x => x.known >= 3).length, p_quiz_score: Math.round(100 * p.ok / Math.max(1, p.ok + p.bad)) }).then(() => DictApi.ratings()).then(r => { data.ratings = r; cache(); }).catch(() => {}); }

  /* ── Правка ── */
  const guard = () => { if (canEdit()) return true; note('Чтобы менять словарь, войдите в аккаунт KuApp'); return false; };
  const langOpts = v => [...new Set([...data.languages.map(l => l.code), 'ru', 'en', 'ko', v])].map(c => `<option value="${esc(c)}"${c === v ? ' selected' : ''}>${esc(lang(c))}</option>`).join(''), catOpts = v => { const l = data.categories.length ? data.categories : [{ id: 'general', name: 'Общее', icon: '' }]; return [...l, ...(v && !l.some(c => c.id === v) ? [{ id: v, name: v, icon: '' }] : [])].map(c => `<option value="${esc(c.id)}"${c.id === v ? ' selected' : ''}>${esc((c.icon ? c.icon + ' ' : '') + c.name)}</option>`).join(''); };
  const inp = (n, name, v, max = 300, ph = '') => `<label class="fld"><span>${name}</span><input class="inp" id="${n}" value="${esc(v)}" maxlength="${max}" placeholder="${esc(ph)}" autocomplete="off"></label>`, sel = (n, name, html) => `<label class="fld"><span>${name}</span><select class="inp" id="${n}">${html}</select></label>`;
  async function act(f, ok) { const b = $('sheet-box').querySelectorAll('button'); b.forEach(x => { x.disabled = true; }); try { await f(); cache(); if (ok) note(ok); return true; } catch (e) { note('Не сохранилось: ' + (e.message || 'нет связи')); return false; } finally { b.forEach(x => { x.disabled = false; }); } }
  function edit(w) {
    if (!guard()) return; const v = w || { langFrom: pair[0], langTo: pair[1], category: cat || data.categories[0]?.id || 'general', wordFrom: '', wordTo: '', transcription: '' };
    openSheet(`<h2>${w ? 'Изменить слово' : 'Новое слово'}</h2>${inp('oe-from', 'Слово', v.wordFrom)}${inp('oe-to', 'Перевод', v.wordTo)}${inp('oe-tr', 'Чтение, если нужно', v.transcription || '')}${sel('oe-cat', 'Тема', catOpts(v.category))}<div class="two">${sel('oe-lf', 'С языка', langOpts(v.langFrom))}${sel('oe-lt', 'На язык', langOpts(v.langTo))}</div><button class="big" id="oe-ok">${w ? 'Сохранить' : 'Добавить'}</button>${w ? '<button class="btn2 bad" id="oe-del">Удалить слово</button>' : ''}`, box => {
      if (!w) box.querySelector('#oe-from').focus();
      box.querySelector('#oe-ok').onclick = async () => {
        const n = { wordFrom: $('oe-from').value.trim(), wordTo: $('oe-to').value.trim(), transcription: $('oe-tr').value.trim(), category: $('oe-cat').value, langFrom: $('oe-lf').value, langTo: $('oe-lt').value }; if (!n.wordFrom || !n.wordTo) { note('Нужны слово и перевод'); return; }
        if (!await act(async () => { if (w) { const old = id(w), i = data.words.indexOf(w), row = wordFromRow(await DictApi.save('dict_words', 'id', w.id, wordToRow(n))); data.words[i < 0 ? data.words.findIndex(x => x.id === w.id) : i] = row; if (prog[old] && old !== id(row)) { prog[id(row)] = prog[old]; delete prog[old]; keep(KEYS.prog, prog); } } else data.words.push(wordFromRow((await DictApi.add('dict_words', [wordToRow(n)]))[0])); }, w ? 'Слово изменено' : 'Слово добавлено')) return;
        if (!w) { setPair([n.langFrom, n.langTo]); $('oe-from').value = $('oe-to').value = $('oe-tr').value = ''; $('oe-from').focus(); } else closeSheet(); draw();
      };
      if (w) box.querySelector('#oe-del').onclick = async () => { if (!await KuArcade.confirm(`Слово «${w.wordFrom}» исчезнет из общего словаря у всех.`, { title: 'Удалить слово?', ok: 'Удалить', cancel: 'Отмена', danger: true })) return; if (await act(async () => { await DictApi.remove('dict_words', 'id', w.id); data.words = data.words.filter(x => x.id !== w.id); }, 'Слово удалено')) { closeSheet(); draw(); } };
    });
  }
  function manage() {
    openSheet(`<h2>Словарь</h2><button class="row" id="om-bulk"><i>📋</i><span><b>Добавить списком</b><small>Каждая строка: слово | перевод</small></span></button><button class="row" id="om-out"><i>💾</i><span><b>Сохранить в файл</b><small>Слова выбранной пары языков</small></span></button><label class="row"><i>📂</i><span><b>Загрузить из файла</b><small>Новые добавятся, изменённые обновятся</small></span><input type="file" id="om-in" accept=".json,application/json"></label><button class="row" id="om-cats"><i>🏷️</i><span><b>Темы и языки</b><small>Добавить, переименовать, удалить</small></span></button><button class="row" id="om-top"><i>🏆</i><span><b>Рейтинг</b><small>По выученным словам и тестам</small></span></button><button class="row" id="om-sync"><i>🔄</i><span><b>Обновить</b><small>${state === 'off' ? 'Сейчас показана сохранённая копия' : 'Забрать свежие слова'}</small></span></button>`, box => {
      const on = (i, f) => { box.querySelector('#' + i).onclick = f; }; on('om-bulk', bulk); on('om-cats', groups); on('om-top', top); on('om-sync', () => { closeSheet(); sync(); });
      on('om-out', () => { const l = mine(''); if (!l.length) { note('В этой паре языков слов нет'); return; } const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify({ langFrom: pair[0], langTo: pair[1], category: 'all', exported: new Date().toISOString(), words: l.map(w => ({ category: w.category, wordFrom: w.wordFrom, wordTo: w.wordTo, transcription: w.transcription || '' })) }, null, 2)], { type: 'application/json' })); a.href = url; a.download = `words_${pair.join('_')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000); });
      box.querySelector('#om-in').onchange = async e => { const f = e.target.files[0]; if (!f || !guard()) return; let j; try { j = JSON.parse(await f.text()); } catch { note('Это не файл словаря'); return; } take(j); };
    });
  }
  function bulk() {
    if (!guard()) return; openSheet(`<h2>Добавить списком</h2><p class="soft">${esc(lang(pair[0]))} → ${esc(lang(pair[1]))}. Каждая строка: слово | перевод | чтение.</p>${sel('ob-cat', 'Тема', catOpts(cat))}<textarea id="ob-text" rows="8" placeholder="яблоко | apple" aria-label="Слова"></textarea><button class="big" id="ob-ok">Добавить</button>`, box => { box.querySelector('#ob-ok').onclick = () => take({ words: $('ob-text').value.split('\n').map(l => l.split(l.includes('\t') ? '\t' : '|').map(x => x.trim())).filter(p => p[0] && p[1]).map(p => ({ wordFrom: p[0], wordTo: p[1], transcription: p[2] || '', category: $('ob-cat').value })) }); });
  }
  /** Загрузить слова: новые добавить, изменённые обновить, повторы пропустить. */
  async function take(j) {
    const lf = String(j.langFrom || pair[0]), lt = String(j.langTo || pair[1]), src = list(j.words).filter(w => w && typeof w.wordFrom === 'string' && typeof w.wordTo === 'string' && w.wordFrom.trim() && w.wordTo.trim()); if (!src.length) { note('Слов не нашлось. Нужна черта между словом и переводом'); return; } if (!guard()) return; let add = 0, upd = 0;
    if (!await act(async () => {
      data.words = await DictApi.words(); const rows = [], ups = [], seen = new Set();
      for (const w of src) { const n = { category: w.category || j.category || 'general', langFrom: lf, langTo: lt, wordFrom: w.wordFrom.trim(), wordTo: w.wordTo.trim(), transcription: w.transcription || '' }, k = n.wordFrom.toLowerCase(); if (seen.has(k)) continue; seen.add(k); const i = data.words.findIndex(x => x.langFrom === lf && x.langTo === lt && x.wordFrom.toLowerCase() === k); if (i < 0) rows.push(wordToRow(n)); else if (data.words[i].wordTo !== n.wordTo || (data.words[i].transcription || '') !== n.transcription) ups.push([data.words[i].id, wordToRow(n)]); }
      if (rows.length) { data.words.push(...(await DictApi.add('dict_words', rows)).map(wordFromRow)); add = rows.length; }
      for (let i = 0; i < ups.length; i += 8) await Promise.all(ups.slice(i, i + 8).map(async ([wid, row]) => { const w = wordFromRow(await DictApi.save('dict_words', 'id', wid, row)); data.words[data.words.findIndex(x => x.id === wid)] = w; upd++; }));
    })) return; setPair([lf, lt]); closeSheet(); draw(); note(add || upd ? `Добавлено ${add}, обновлено ${upd}` : 'Все эти слова уже есть');
  }
  function groups() {
    openSheet(`<h2>Темы и языки</h2><p class="ask">Темы</p>${data.categories.map((c, i) => `<button class="row" data-c="${i}"><i>${esc(c.icon || '🏷️')}</i><span><b>${esc(c.name)}</b><small>${many(data.words.filter(w => w.category === c.id).length, 'слово', 'слова', 'слов')}</small></span></button>`).join('')}<button class="btn2" id="og-c">＋ Новая тема</button><p class="ask">Языки</p>${data.languages.map((l, i) => `<button class="row" data-l="${i}"><i>🌐</i><span><b>${esc(l.name)}</b><small>${esc(l.code)}</small></span></button>`).join('')}<button class="btn2" id="og-l">＋ Новый язык</button>`, box => {
      box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => one('dict_categories', data.categories[+b.dataset.c])); box.querySelectorAll('[data-l]').forEach(b => b.onclick = () => one('dict_languages', data.languages[+b.dataset.l])); box.querySelector('#og-c').onclick = () => one('dict_categories'); box.querySelector('#og-l').onclick = () => one('dict_languages');
    });
  }
  /** Окно одной темы или одного языка. */
  function one(table, x) {
    if (!guard()) return; const c = table === 'dict_categories', key = c ? 'id' : 'code', bag = c ? 'categories' : 'languages';
    openSheet(`<h2>${x ? 'Изменить' : 'Добавить'} ${c ? 'тему' : 'язык'}</h2>${inp('oo-name', 'Название', x?.name || '', 80)}${c ? inp('oo-icon', 'Значок', x?.icon || '', 8, '🍎') : inp('oo-code', 'Код из двух букв', x?.code || '', 5, 'fr')}<button class="big" id="oo-ok">Сохранить</button>${x ? '<button class="btn2 bad" id="oo-del">Удалить</button>' : ''}`, box => {
      box.querySelector('#oo-ok').onclick = async () => {
        const name = $('oo-name').value.trim(), code = c ? '' : $('oo-code').value.trim().toLowerCase(); if (!name || !c && !/^[a-z]{2,5}$/.test(code)) { note(c ? 'Нужно название' : 'Нужны название и код латиницей'); return; } const row = c ? { name, icon: $('oo-icon').value.trim() } : { name, code };
        if (await act(async () => { if (x) Object.assign(x, await DictApi.save(table, key, x[key], row)); else data[bag].push((await DictApi.add(table, [c ? { id: 'c' + Date.now().toString(36), ...row } : row]))[0]); }, 'Сохранено')) { groups(); draw(); }
      };
      if (x) box.querySelector('#oo-del').onclick = async () => { if (await KuArcade.confirm(`${c ? 'Тема' : 'Язык'} «${x.name}» пропадёт из списка, слова останутся.`, { title: 'Удалить?', ok: 'Удалить', cancel: 'Отмена', danger: true }) && await act(async () => { await DictApi.remove(table, key, x[key]); data[bag] = data[bag].filter(y => y !== x); }, 'Удалено')) { groups(); draw(); } };
    });
  }
  const top = () => { const l = [...data.ratings].sort((a, b) => (b.words_learned || 0) - (a.words_learned || 0) || (b.quiz_score || 0) - (a.quiz_score || 0)); openSheet(`<h2>Рейтинг</h2>${l.length ? `<div class="recs">${l.slice(0, 50).map((r, i) => `<p><span>${i + 1}. ${esc(r.login)}${r.is_me ? ' (вы)' : ''}<small>Тестов ${+r.quizzes_done || 0}, последний на ${+r.quiz_score || 0} %</small></span><b>${+r.words_learned || 0}</b></p>`).join('')}</div>` : '<p class="soft">Пока пусто. Пройдите тест по своим словам, чтобы появиться здесь.</p>'}`); };
  return { view, grade, same, sync, take, item, edit, get data() { read(); return data; }, get prog() { read(); return prog; } };
})();
