'use strict';
/* Облачные сохранения: сохранения игр из localStorage ↔ таблица player_saves.
 *
 * Игры ничего не знают об облаке и работают без сети. Платформа после входа, перед запуском игры, во время неё (не чаще
 * раза в 20 секунд, если прогресс изменился), при выходе из игры и при закрытии вкладки сравнивает три версии ключа — на устройстве, в облаке и последнюю общую (kuapp_sync: версия rev и отпечаток):
 *   изменилось только здесь → отправить; только в облаке → забрать; и там и там → спросить игрока.
 * Новая игра: добавьте её префиксы в SAVE_KEYS, иначе её сохранения останутся только на устройстве. */
const SAVE_KEYS = {
  '2048': ['g2048_', 'theme2048', 'targetValue2048', 'bestScore2048', 'gameState2048', 'tileIdCounter2048'],
  basketball: ['bball_'], billiard: ['billiard_'], blockblast: ['blockblast'], bounce: ['bounce_', 'bounce2_'], breakout: ['breakout_'],
 dictionary: ['wl_progress', 'wl_config'], dino: ['dino_'], farm: ['farm_'], finance: ['finance_'], fifteen: ['fifteen_', '15best', '15stats'],
  flappy: ['flappy_'], kucraft: ['kucraft_settings'], mathcross: ['mathcross'], memory: ['memory_'], minesweeper: ['m_'], pacman: ['pacman_'],
  pong: ['pong_'], reversi: ['reversi_', 'reversi2_'], snake: ['snake_'], snakepuzzle: ['snakepuzzle'],
  sudoku: ['sudoku_', 'sudoku2_settings', 'sudoku2_stats', 'sudoku2_camp', 'sudoku2_sent', 'sudoku2_save'], tetris: ['t_'], tictac: ['tictac_'],
  trainer: ['mcgill_'], wallrush: ['wallrush_'], watersort: ['watersort'], wordle: ['wordle_'], '': [LS.favs]
};
const Saves = (() => {
  const MAX = 900000;                       // знаков в одном значении
  const AUTO_MS = 20000;                    // во время игры прогресс уходит в облако не чаще
  let early = null;                         // приложение уже на экране, но ещё не загружено: сохранения можно менять
  let pulled = 0, pullJob = null;
  /** Игра работает и держит свой прогресс в памяти: подменять сохранения нельзя. */
  const playing = () => appOpen() && !early;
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

  /* Личные записи (деньги) принадлежат одному аккаунту. Если на устройстве вошёл другой человек, чужие записи не уходят в его
   * облако и не показываются ему: они откладываются под ключ с номером владельца и возвращаются, когда он войдёт снова. */
  const PRIVATE = ['finance_'], KEEP = 'kuapp_keep_';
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
    }
    store.set(LS.mine, me); return true;
  }

  async function run(pull) {
    if (!ready()) return;
    if (!ownPrivate(KuCloud.user.playerId)) { setStatus('Синхронизация ждёт: закройте приложение и повторите', 'wait'); return; }
    const st = load();
    setStatus('Синхронизация…', 'busy');
    try {
      let conflicts = [];
      if (pull && !playing()) {
        // сначала только версии: значения нужны лишь у того, что в облаке изменилось
        const heads = await KuCloud.query(db => db.from('player_saves').select('key,rev').limit(3000)), need = heads.filter(r => owner(r.key) !== null && st.keys[r.key]?.rev !== r.rev).map(r => r.key);
        const rows = need.length ? await KuCloud.query(db => { const q = db.from('player_saves').select('key,value,rev'); return (need.length > 60 ? q : q.in('key', need)).limit(3000); }) : [];
        for (const r of rows) {
          if (owner(r.key) === null || playing()) continue;
          const v = store.get(r.key), s = st.keys[r.key], mine = s ? s.h !== hash(v) : v !== null;
          if (v === r.value) st.keys[r.key] = { rev: r.rev, h: hash(v) };
          else if (s?.rev === r.rev) continue;                        // изменилось только здесь — уйдёт ниже
          else if (!mine) take(st, r.key, r.value, r.rev);
          else conflicts.push({ key: r.key, mine: v, cloud: r.value, rev: r.rev });
        }
        save(st); if (!playing()) pulled = Date.now();
      }
      const skip = new Set(conflicts.map(c => c.key));
      conflicts = conflicts.concat(await send(st, changed(st).filter(i => !skip.has(i.key))));
      if (conflicts.length && playing()) { setStatus('Прогресс уточним после выхода из игры', 'wait'); return; }
      if (await resolve(st, conflicts) === 'later') return;
      st.at = Date.now(); save(st);
      setStatus('Сохранено в облаке, ' + formatTs(st.at), 'ok');
      if (pull && PAGES[page].catalog && !appOpen()) renderCatalog();
    } catch (e) { e.code === 'OFFLINE' ? setStatus('Нет связи — отправим позже', 'offline') : setStatus('Не удалось: ' + e.message, 'error'); }
  }
  /** Запуски не накладываются: пока идёт один, следующий ждёт его. */
  function queue(pull) {
    const job = running = (running || Promise.resolve()).then(() => run(pull));
    if (pull) { pullJob = job; job.then(() => { if (pullJob === job) pullJob = null; }); }
    return job;
  }
  /** Перед запуском игры: забрать прогресс с других устройств, пока видна заставка. Ждём недолго — без сети игра откроется с тем, что есть.
   *  null — забирать нечего, можно запускать сразу. */
  function fresh() {
    if (!ready() || !navigator.onLine || !pullJob && Date.now() - pulled < 60000) return null;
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
  const watch = fr => { try { fr.contentWindow.addEventListener('visibilitychange', () => { if (fr.contentDocument?.hidden && ready()) queue(false); }); } catch {} };
  document.addEventListener('visibilitychange', () => {
    if (!ready()) return;
    if (document.hidden) { if (!playing()) queue(false); } else if (Date.now() - load().at > 60000) queue(true);
  });
  window.addEventListener('online', () => { if (ready()) queue(true); });
  return { sync: () => queue(true), push: () => queue(false), soon, fresh, watch, get state() { return state || (load().at ? 'ok' : 'busy'); }, get status() { return status || (load().at ? 'Сохранено в облаке, ' + formatTs(load().at) : 'Ещё не синхронизировано'); } };
})();
