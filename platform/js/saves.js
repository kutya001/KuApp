'use strict';
/* Облачные сохранения: сохранения игр из localStorage ↔ таблица player_saves.
 *
 * Игры ничего не знают об облаке и работают без сети. Платформа после входа, перед запуском игры, во время неё (не чаще
 * раза в 20 секунд, если прогресс изменился), при выходе из игры и при закрытии вкладки сравнивает три версии ключа — на устройстве, в облаке и последнюю общую (kuapp_sync: версия rev и отпечаток):
 *   изменилось только здесь → отправить; только в облаке → забрать; и там и там → спросить игрока.
 * «Мой учёт» меняют с нескольких сторон сразу (телефон, компьютер, Claude), поэтому его правки не спорят, а соединяются по записям: unite().
 * Новая игра: добавьте её префиксы в SAVE_KEYS, иначе её сохранения останутся только на устройстве. */
const SAVE_KEYS = {
  '2048': ['g2048_', 'theme2048', 'targetValue2048', 'bestScore2048', 'gameState2048', 'tileIdCounter2048'],
  basketball: ['bball_'], battleship: ['battleship_'], billiard: ['billiard_'], blockblast: ['blockblast'], bounce: ['bounce_', 'bounce2_'], breakout: ['breakout_'],
 dictionary: ['wl_progress', 'wl_config', 'lang_'], dino: ['dino_'], farm: ['farm_'], finance: ['finance_'], company: ['company_'], fifteen: ['fifteen_', '15best', '15stats'],
  flappy: ['flappy_'], kucraft: ['kucraft_settings'], mathcross: ['mathcross'], memory: ['memory_'], minesweeper: ['m_'], pacman: ['pacman_'],
  pong: ['pong_'], reversi: ['reversi_', 'reversi2_'], snake: ['snake_'], snakepuzzle: ['snakepuzzle'], spider: ['spider_'],
  sudoku: ['sudoku_', 'sudoku2_settings', 'sudoku2_stats', 'sudoku2_camp', 'sudoku2_sent', 'sudoku2_save'], tetris: ['t_'], tictac: ['tictac_'],
  arrows: ['arrows_'], ballrun: ['ballrun_'], checkers: ['checkers_'], chess: ['chess_'], colorfill: ['colorfill_'], dots: ['dots_'], durak: ['durak_'], escape: ['escape_'], flapball: ['flapball_'], helix: ['helix_'], kidschool: ['kidschool_'],
  onefill: ['onefill_'], paintmaze: ['paintmaze_'], sand: ['sand_'], skyhop: ['skyhop_'], toguz: ['toguz_'], tower: ['tower_'], woodblock: ['woodblock_'], rubezh: ['rubezh_'],
  trainer: ['mcgill_'], namaz: ['namaz_'], wallrush: ['wallrush_'], watersort: ['watersort'], wordle: ['wordle_'], '': [LS.favs, 'kuapp_lock', 'kuapp_guides']
};
const Saves = (() => {
  const MAX = 900000;                       // знаков в одном значении
  const AUTO_MS = 20000;                    // во время игры прогресс уходит в облако не чаще
  let early = null;                         // приложение уже на экране, но ещё не загружено: сохранения можно менять
  let pulled = 0, pullJob = null;
  /** Игра работает и держит свой прогресс в памяти: подменять сохранения нельзя. */
  const playing = () => appOpen() && !early;
  /** Открыт «Мой учёт», и он умеет перечитать записи на ходу. */
  const live = () => { try { return appOpen() && session?.appId === 'finance' && !!$('app-iframe').contentWindow.kuSaves; } catch { return false; } };
  const money = key => key.startsWith('finance_'), mayTake = key => !playing() || money(key) && live();
  const tell = () => { if (live()) try { $('app-iframe').contentWindow.kuSaves(); } catch (e) { console.error(e); } };
  const owner = key => { for (const id in SAVE_KEYS) if (SAVE_KEYS[id].some(p => key.startsWith(p))) return id; return null; };
  const load = () => { const s = store.json(LS.sync, null); return s && s.pid === KuCloud.user?.playerId ? s : { pid: KuCloud.user?.playerId, keys: {}, at: 0 }; };
  const save = s => store.set(LS.sync, JSON.stringify(s));
  function hash(v) {
    if (v === null) return '-';
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < v.length; i++) { const c = v.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    return v.length + '.' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  let running = null, status = '', state = '';
  /** state: busy | ok | offline | wait (ждёт выбора игрока) | error. Открытому приложению приходит событие ku-cloud. */
  const setStatus = (t, s) => {
    status = t; state = s; const el = $('sync-status'); if (el) el.textContent = t;
    try { const w = $('app-iframe').contentWindow; w.dispatchEvent(new w.Event('ku-cloud')); } catch {}
    SaveMark.cloud(s);
  };
  const ready = () => KuCloud.configured && !!KuCloud.user;

  /** Ключи, изменившиеся здесь после последней синхронизации. */
  function changed(st) {
    const out = [], seen = new Set();
    for (const k of store.keys()) {
      if (owner(k) === null) continue;
      seen.add(k);
      const v = store.get(k);
      if (v !== null && v.length <= MAX && (!st.keys[k] || st.keys[k].h !== hash(v))) out.push({ key: k, value: v, base: st.keys[k]?.rev || 0 });
    }
    for (const k in st.keys) if (owner(k) !== null && !seen.has(k) && st.keys[k].h !== '-') out.push({ key: k, value: null, base: st.keys[k].rev });
    return out;
  }
  /** Отправить изменения. Возвращает ключи, которые в облаке уже другие. */
  async function send(st, items) {
    const conflicts = [];
    while (items.length) {
      const part = []; let size = 0;
      while (items.length && part.length < 200 && (size += items[0].value?.length || 0) <= MAX + 1) part.push(items.shift());
      const args = { p_items: part };
      for (const r of await (document.hidden && KuCloud.lastRpc('push_saves', args) || KuCloud.rpc('push_saves', args))) {
        const it = part.find(x => x.key === r.key);
        if (r.ok) st.keys[r.key] = { rev: r.rev, h: hash(it.value) };
        else conflicts.push({ key: r.key, mine: it.value, cloud: r.value, rev: r.rev });
      }
      save(st);
    }
    return conflicts;
  }
  function take(st, key, value, rev) {
    if (value === null) store.del(key); else if (!store.set(key, value)) return;
    st.keys[key] = { rev, h: hash(value) };
  }
  async function resolve(st, list) {
    if (!list.length) return;
    // Студия языка: занятия с двух устройств складываются без вопроса
    const lang = list.filter(c => /^lang_(en|ko)$/.test(c.key) && c.mine && c.cloud);
    if (lang.length && !(playing() && session?.appId === 'dictionary')) try {
      if (!window.LangSave) await script('apps/dictionary/js/save.js');
      for (const c of lang) {
        const v = LangSave.merge(store.get(c.key), c.cloud);
        if (v && v.length <= MAX && store.set(c.key, v) && !(await send(st, [{ key: c.key, value: v, base: c.rev }])).length) list = list.filter(x => x !== c);
      }
      if (!list.length) { save(st); return; }
    } catch {}                                                         // не вышло — спросим, как обычно
    if (early) early.ask = true;                                       // игра подождёт ответа
    const names = [...new Set(list.map(c => owner(c.key)).filter(Boolean).map(appName))];
    const res = await ask({
      title: 'Какие сохранения оставить?',
      text: `На этом устройстве и в облаке разный прогресс${names.length ? ': ' + names.slice(0, 6).join(', ') + (names.length > 6 ? ` и ещё ${names.length - 6}` : '') : ''}. Выбранный вариант заменит другой.`,
      ok: 'Из облака', alt: 'С этого устройства', cancel: 'Решить позже'
    });
    if (res === false) { setStatus('Ждёт вашего выбора: прогресс здесь и в облаке разный', 'wait'); return 'later'; }
    if (res === true) for (const c of list) take(st, c.key, c.cloud, c.rev);
    else await send(st, list.map(c => ({ key: c.key, value: store.get(c.key), base: c.rev })));
    save(st);
  }

  /* ── Соединение правок «Моего учёта» ──
   * Нужны три состояния: последнее общее, здешнее и облачное. Последнее общее лежит в IndexedDB «kuapp_base»; годится, только если
   * совпадает с отпечатком в kuapp_sync. Нет его или что-то не читается — как у всех: спросить игрока. */
  const Base = (() => {
    const kept = {};                                                   // что уже записано: ключ → отпечаток
    const open = (mode, fn) => new Promise((res, rej) => {
      const q = indexedDB.open('kuapp_base', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error('blocked'));
      q.onsuccess = () => { const db = q.result, t = db.transaction('s', mode), r = fn(t.objectStore('s')); t.oncomplete = () => { db.close(); res(r?.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; };
    });
    return {
      /** Запомнить всё, что здесь сейчас такое же, как в облаке. */
      async keep(st) {
        const list = Object.keys(st.keys).filter(k => money(k) && st.keys[k].h !== '-' && kept[k] !== st.keys[k].h).map(k => [k, store.get(k), st.keys[k].h]).filter(([, v, h]) => v !== null && hash(v) === h);
        if (list.length) try { await open('readwrite', s => { for (const [k, v] of list) s.put(v, k); }); for (const [k, , h] of list) kept[k] = h; } catch {}
      },
      async all() { const out = {}; try { await open('readonly', s => { const c = s.openCursor(); c.onsuccess = () => { if (c.result) { out[c.result.key] = c.result.value; c.result.continue(); } }; }); } catch {} return out; },
      async clear() { for (const k in kept) delete kept[k]; try { await open('readwrite', s => s.clear()); } catch {} }
    };
  })();
  let lib = null;
  const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(Object.assign(new Error('Нет связи'), { code: 'OFFLINE' })); }; document.head.appendChild(s); });
  const merger = () => lib || (lib = script('apps/finance/js/engine.js').then(() => script('apps/finance/js/changes.js')).then(() => window.FinChanges).catch(e => { lib = null; throw e; }));
  /** Соединить учёт с облаком и отправить итог. false — не вышло, решает игрок. */
  async function unite(st) {
    if (playing() && session?.appId === 'finance' && !live()) return false;
    const F = await merger();
    for (let n = 0; n < 4; n++) {
      const rows = (await KuCloud.query(db => db.from('player_saves').select('key,value,rev').like('key', 'finance%').limit(500))).filter(r => F.own(r.key)), old = await Base.all();
      // дальше до самой записи — без ожиданий: открытый учёт не успеет ничего поменять
      const base = {}, mine = {}, cloud = {}, known = Object.keys(st.keys).filter(k => F.own(k)); if (!known.length) return false;
      for (const k of store.keys()) if (F.own(k)) mine[k] = store.get(k);
      for (const r of rows) if (r.value !== null) cloud[r.key] = r.value;
      for (const k of known) { const h = st.keys[k].h; if (h === '-') continue; const v = [old[k], mine[k], cloud[k]].find(v => typeof v === 'string' && hash(v) === h); if (v === undefined) return false; base[k] = v; }
      const out = F.mergeRaw(base, mine, cloud); if (!out || Object.values(out).some(v => v.length > MAX)) return false;
      const done = [], keys = [...new Set([...Object.keys(mine), ...Object.keys(out)])].filter(k => mine[k] !== out[k]);
      for (const k of keys) { done.push(k); if (out[k] === undefined) store.del(k); else if (!store.set(k, out[k])) { for (const d of done) if (mine[d] === undefined) store.del(d); else store.set(d, mine[d]); return false; } }
      for (const k of known) delete st.keys[k]; for (const r of rows) st.keys[r.key] = { rev: r.rev, h: hash(r.value) };      // общее теперь — облачное, наше сверх него уйдёт ниже
      save(st); if (keys.length) tell();
      if (!(await send(st, changed(st).filter(i => F.own(i.key)))).length) return true;
    }
    return false;
  }

  /* Личные записи (деньги, код на вход) принадлежат одному аккаунту. Если на устройстве вошёл другой человек, чужие записи не уходят в его
   * облако и не показываются ему: они откладываются под ключ с номером владельца и возвращаются, когда он войдёт снова. */
  const PRIVATE = ['finance_', 'company_', 'kuapp_lock'], KEEP = 'kuapp_keep_';
  function move(from, to) {
    const v = store.get(from); store.del(from);                        // сначала освобождаем место: копия может не поместиться
    if (store.set(to, v)) return true;
    store.set(from, v); return false;
  }
  function ownPrivate(me) {
    const was = store.get(LS.mine);
    if (was && was !== me) {
      if (playing()) return false;
      for (const k of store.keys()) if (PRIVATE.some(p => k.startsWith(p)) && !move(k, `${KEEP}${was}:${k}`)) return false;
      const mine = `${KEEP}${me}:`;
      for (const k of store.keys()) if (k.startsWith(mine) && !move(k, k.slice(mine.length))) return false;
      try { indexedDB.deleteDatabase('finance_undo'); } catch {}         // снимок для отмены чужого импорта
      Base.clear();
    }
    store.set(LS.mine, me); return true;
  }

  /** Сервер отдаёт не больше 1000 строк за раз — читаем частями, иначе часть сохранений молча не пришла бы. */
  async function pages(make) {
    for (let out = [], n = 1000; ; ) { const part = await KuCloud.query(db => make(db).order('key').range(out.length, out.length + n - 1)); out = out.concat(part); if (part.length < n) return out; }
  }

  async function run(pull) {
    if (!ready()) return;
    if (!ownPrivate(KuCloud.user.playerId)) { setStatus('Синхронизация ждёт: закройте приложение и повторите', 'wait'); return; }
    const st = load();
    setStatus('Синхронизация…', 'busy');
    try {
      await Base.keep(st);
      let conflicts = [], got = false;
      if (pull && (!playing() || live())) {
        // сначала только версии: значения нужны лишь у того, что в облаке изменилось
        const heads = await pages(db => db.from('player_saves').select('key,rev')), need = heads.filter(r => owner(r.key) !== null && mayTake(r.key) && st.keys[r.key]?.rev !== r.rev).map(r => r.key);
        const rows = need.length ? await pages(db => { const q = db.from('player_saves').select('key,value,rev'); return need.length > 60 ? q : q.in('key', need); }) : [];
        for (const r of rows) {
          if (owner(r.key) === null || !mayTake(r.key)) continue;
          const v = store.get(r.key), s = st.keys[r.key], mine = s ? s.h !== hash(v) : v !== null;
          if (v === r.value) st.keys[r.key] = { rev: r.rev, h: hash(v) };
          else if (s?.rev === r.rev) continue;                        // изменилось только здесь — уйдёт ниже
          else if (!mine) { take(st, r.key, r.value, r.rev); if (money(r.key)) got = true; }
          else if (!joinSeen(st, r)) conflicts.push({ key: r.key, mine: v, cloud: r.value, rev: r.rev });
        }
        save(st); if (got) tell(); if (!playing()) pulled = Date.now();
      }
      const skip = new Set(conflicts.map(c => c.key));
      conflicts = conflicts.concat(await send(st, changed(st).filter(i => !skip.has(i.key))));
      const joined = new Set(conflicts.filter(c => joinSeen(st, { key: c.key, value: c.cloud, rev: c.rev })).map(c => c.key)); if (joined.size) { conflicts = conflicts.filter(c => !joined.has(c.key)); await send(st, changed(st).filter(i => joined.has(i.key))); }
      if (conflicts.some(c => money(c.key)) && await unite(st)) conflicts = conflicts.filter(c => !money(c.key));
      await Base.keep(st);
      if (conflicts.length && playing()) { setStatus('Прогресс уточним после выхода из игры', 'wait'); return; }
      if (await resolve(st, conflicts) === 'later') return;
      st.at = Date.now(); save(st);
      setStatus('Сохранено в облаке, ' + formatTs(st.at), 'ok');
      if (pull && PAGES[page].catalog && !appOpen()) renderCatalog();
    } catch (e) { e.code === 'OFFLINE' ? setStatus('Нет связи — отправим позже', 'offline') : setStatus('Не удалось: ' + e.message, 'error'); }
  }
  /** О чём не спрашиваем: просмотренное обучение с двух устройств складывается, у вида отчётов (finance_board, company_board) остаётся тот, что настраивали позже. Остальное сверх облака уйдёт обычной отправкой. */
  function joinSeen(st, r) {
    if (/^(finance|company)_board$/.test(r.key)) {
      const at = v => { try { return +JSON.parse(v).t || 0; } catch { return 0; } }; if (at(r.value) >= at(store.get(r.key))) take(st, r.key, r.value, r.rev); else st.keys[r.key] = { rev: r.rev, h: hash(r.value) }; save(st);
      return true;
    }
    if (r.key !== LS.guides) return false;
    let cloud = {}; try { cloud = JSON.parse(r.value) || {}; } catch {}
    store.set(r.key, JSON.stringify({ ...cloud, ...Seen.all() })); st.keys[r.key] = { rev: r.rev, h: hash(r.value) }; save(st);
    return true;
  }
  /** Запуски не накладываются: пока идёт один, следующий ждёт его. */
  function queue(pull) {
    const job = running = (running || Promise.resolve()).then(() => run(pull));
    if (pull) { pullJob = job; job.then(() => { if (pullJob === job) pullJob = null; }); }
    return job;
  }
  /** Перед запуском игры: забрать прогресс с других устройств, пока видна заставка. Ждём недолго — без сети игра откроется с тем, что есть.
   *  null — забирать нечего, можно запускать сразу. */
  function fresh(appId) {
    if (!ready() || !navigator.onLine || !pullJob && Date.now() - pulled < (appId === 'finance' ? 3000 : 60000)) return null;      // учёт только что мог дополнить Claude
    const mine = early = { ask: false }, job = pullJob || queue(true);
    return Promise.race([job, new Promise(r => setTimeout(r, pulled ? 1200 : 2500))]).then(() => mine.ask ? job : 0).then(() => { if (early === mine) early = null; });
  }
  /** Приложение записало важное (например, «Мой учёт»): отправить, не дожидаясь закрытия. Частые записи уходят вместе. */
  let soonT = 0;
  const soon = () => { if (!ready()) return; clearTimeout(soonT); soonT = setTimeout(() => queue(false), 1500); };
  /* Игра во фрейме записала прогресс — браузер сообщает об этом событием storage. Отправляем прямо во время игры:
   * после затишья — почти сразу, дальше не чаще раза в AUTO_MS. */
  let autoT = 0, autoAt = 0;
  window.addEventListener('storage', e => {
    if (autoT || e.key === null || !ready() || owner(e.key) === null) return;
    autoT = setTimeout(() => { autoT = 0; autoAt = Date.now(); if (ready()) queue(false); }, Math.max(2000, autoAt + AUTO_MS - Date.now()));
  });
  /** Вкладку сворачивают или закрывают: событие доходит до окна игры, когда она уже дописала своё. */
  const watch = fr => { try { fr.contentWindow.addEventListener('visibilitychange', () => { if (fr.contentDocument?.hidden && ready()) queue(false); }); fr.contentWindow.addEventListener('focus', look); } catch {} };
  /** Вернулись к открытому учёту (например, из Claude): забрать новое. */
  let looked = 0;
  function look() { if (!ready() || document.hidden || !live() || Date.now() - looked < 5000) return; looked = Date.now(); queue(true); }
  window.addEventListener('focus', look);
  document.addEventListener('visibilitychange', () => {
    if (!ready()) return;
    if (document.hidden) { if (!playing()) queue(false); } else if (live()) look(); else if (Date.now() - load().at > 60000) queue(true);
  });
  window.addEventListener('online', () => { if (ready()) queue(true); });
  return { sync: () => queue(true), push: () => queue(false), soon, fresh, watch, get state() { return state || (load().at ? 'ok' : 'busy'); }, get status() { return status || (load().at ? 'Сохранено в облаке, ' + formatTs(load().at) : 'Ещё не синхронизировано'); } };
})();
