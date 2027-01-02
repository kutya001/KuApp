'use strict';
/* ===== ОЗВУЧКА =====
 * Общая для приложений. Хороший голос (Supertonic 3) один раз скачивает сама платформа (platform/js/voice.js) и дальше он работает без сети; пока его нет, читает голос устройства.
 *   KuVoice.say(текст, { lang, speed })        одна фраза; обещание исполняется, когда она дочитана
 *   KuVoice.soon(текст, { lang, speed })       приготовить заранее
 *   KuVoice.read(() => блок, { key, parts })   читать страницу вслух: полоса управления, подсветка предложения
 *   KuVoice.talk(текст, { lang, speed })       одна фраза хорошим голосом, а если его нет — голосом устройства
 *   KuVoice.sheet()                            в приложении: выбор голоса. Загрузка, удаление и скорость — в настройках платформы: KuVoice.panel(блок)
 * Нужны ku-say.js (что произносить) и ku-voice.css. Выбор голоса помнит устройство. */
window.KuVoice = (() => {
  const HERE = document.currentScript.src, BASE = new URL('../voice/', HERE).href, CACHE = 'ku-voice-supertonic-3', KEY = 'kuapp_device_voice', TRY = 'ku_voice_try', LIST = BASE + 'manifest.json', LANGS = ['ru', 'en', 'ko'];
  const NAMES = ['Женский 1', 'Женский 2', 'Женский 3', 'Женский 4', 'Женский 5', 'Мужской 1', 'Мужской 2', 'Мужской 3', 'Мужской 4', 'Мужской 5'], RATES = [.8, 1, 1.2, 1.5, 1.8];
  const ses = { get: () => { try { return sessionStorage.getItem(TRY); } catch { return ''; } }, set: v => { try { v ? sessionStorage.setItem(TRY, v) : sessionStorage.removeItem(TRY); } catch {} } };
  let set = { voice: 4, rate: 1, use: '', has: '', off: '' };                      // off — человек остановил загрузку или удалил голос: сами больше не качаем
  const pull = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object') Object.assign(set, { voice: v.voice >= 0 && v.voice < 10 ? v.voice | 0 : 4, rate: RATES.includes(v.rate) ? v.rate : 1, use: v.use === 'device' ? 'device' : '', has: v.has ? 1 : '', off: v.off ? 1 : '' }); } catch {} }; pull();
  const HOME = !/\/apps\//.test(location.pathname), host = () => { try { return !HOME && window.parent !== window && window.parent.KuVoice || null; } catch { return null; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch {} };
  const able = typeof DecompressionStream === 'function' && typeof Worker === 'function' && 'caches' in window && typeof WebAssembly === 'object';
  let broken = false;                                                            // голос на этом устройстве не завёлся — до перезапуска читает устройство
  /** Хороший голос скачан, выбран и работает. */
  const good = (lang = 'ru') => able && !!set.has && !broken && set.use !== 'device' && LANGS.includes(lang);
  const mb = b => Math.round(b / 1e6);
  const P = { play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14', prev: 'M19 6l-9 6 9 6zM6 6v12', next: 'M5 6l9 6-9 6zM18 6v12', close: 'M6 6l12 12M18 6 6 18', set: 'M4 8h9M17 8h3M15 10.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM4 16h3M11 16h9M9 18.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z' }, ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;

  /* ── Файлы голоса ── */
  const BIT = 4e6; let loading = null;                                                            // { done, all, stop }
  const tell = () => { dispatchEvent(new Event('ku-voice')); };
  const checked = (async () => { if (!able) return; let has; try { has = await caches.has(CACHE) && await (await caches.open(CACHE)).match(LIST) ? 1 : ''; } catch { return; } if (has === set.has) return; set.has = has; save(); tell(); })();      // хранилище браузер мог очистить сам
  async function download() {
    if (loading) return loading.job; const ctl = new AbortController(), L = loading = { done: 0, all: 0, stop: () => ctl.abort() };
    return L.job = (navigator.locks ? f => navigator.locks.request('ku-voice-load', { ifAvailable: true }, k => k ? f() : Promise.reject(new Error('BUSY'))) : f => f())(async () => {
        const r = await fetch(LIST, { cache: 'no-cache', signal: ctl.signal }); if (!r.ok) throw new Error('NET'); const text = await r.text(), man = JSON.parse(text); L.all = man.bytes; tell();
        const parts = Object.values(man.files).flatMap(f => f.parts), cache = await caches.open(CACHE), room = await navigator.storage?.estimate?.().catch(() => null), have = new Set((await cache.keys()).map(q => q.url)); navigator.storage?.persist?.().catch(() => {});
        const bit = (name, k) => `${BASE}${name}~${k}`, got = p => have.has(BASE + p[0]) ? p[1] : Array.from({ length: Math.ceil(p[1] / BIT) }, (_, k) => have.has(bit(p[0], k)) ? Math.min(BIT, p[1] - k * BIT) : 0).reduce((a, b) => a + b, 0);
        if (room?.quota && room.quota - room.usage < (man.bytes - parts.reduce((a, p) => a + got(p), 0)) * 1.1 + 2e7) throw new Error('ROOM');
        for (const u of have) if (u !== LIST && !parts.some(p => BASE + p[0] === u.split('~')[0])) await cache.delete(u);      // части прежнего голоса
        for (const [name, size] of parts) {
          if (have.has(BASE + name)) { L.done += size; tell(); continue; }
          const n = Math.ceil(size / BIT), was = L.done; let full = false;                                                // большие части берём кусками: оборвалось — продолжим с последнего куска
          for (let k = 0; k < n && !full; k++) {
            if (n > 1 && have.has(bit(name, k))) { L.done += Math.min(BIT, size - k * BIT); tell(); continue; } const from = k * BIT, want = Math.min(BIT, size - from), d0 = L.done;
            for (let tries = 0; ; tries++) try {
              const q = await fetch(BASE + name, { cache: 'no-store', signal: ctl.signal, headers: n > 1 ? { Range: `bytes=${from}-${from + want - 1}` } : {} }); if (!q.ok) throw new Error('NET'); const all = n > 1 && q.status === 200; if (all) L.done = was;      // сервер кусков не даёт — берём часть целиком
              const start = L.done, rd = q.body.getReader(), bits = []; let sum = 0, seen = 0; for (let x; !(x = await rd.read()).done;) { bits.push(x.value); sum += x.value.length; L.done = start + sum; if (sum - seen > 4e5) { seen = sum; tell(); } }
              if (sum !== (all ? size : want)) throw new Error('NET'); full = all || n === 1; await cache.put(full ? BASE + name : bit(name, k), new Response(new Blob(bits))); break;
            } catch (e) { L.done = d0; if (ctl.signal.aborted || e.name === 'QuotaExceededError' || tries > 1) throw e; await new Promise(z => setTimeout(z, 1200 * (tries + 1))); }
          }
          if (!full) { const l = []; for (let k = 0; k < n; k++) { const q = await cache.match(bit(name, k)); if (!q) throw new Error('NET'); l.push(await q.blob()); } await cache.put(BASE + name, new Response(new Blob(l))); }
          for (let k = 0; k < n; k++) await cache.delete(bit(name, k));
        }
        await cache.put(LIST, new Response(text)); pull(); set.has = 1; set.use = set.off = ''; broken = false; ses.set(''); save(); return true;
    }).catch(e => { L.error = ctl.signal.aborted ? '' : e.message === 'BUSY' ? 'Голос уже скачивается в другом окне KuApp' : e.message === 'ROOM' || e.name === 'QuotaExceededError' ? 'На устройстве не хватает места. Освободите около 200 МБ и нажмите ещё раз' : 'Связь прервалась. Загрузка продолжится с того же места'; why = L.error; fail = ctl.signal.aborted ? 'STOP' : /BUSY|ROOM/.test(e.message) ? e.message : e.name === 'QuotaExceededError' ? 'ROOM' : 'NET'; return false; }).finally(() => { loading = null; tell(); });
  }
  let fail = '';
  let why = '';
  async function remove() { stop(); off(); clips.clear(); set.has = ''; set.off = 1; save(); try { await caches.delete(CACHE); } catch {} tell(); }

  /* ── Расчёт: отдельный поток живёт, пока нужен ── */
  let W = null, ready = null, n = 0, idle = 0, chip = null; const wait = new Map();
  function off(why = 'DROPPED') { clearTimeout(idle); W?.terminate(); W = ready = null; const l = [...wait.values()]; wait.clear(); for (const k of l) k.no(new Error(why)); }
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => wait.size || now || R ? rest() : off(), 120000); };
  const ask = d => { const id = ++n, p = new Promise((ok, no) => wait.set(id, { ok, no })); p.id = id; W.postMessage({ ...d, id }); return p; };
  function engine() {
    if (ready) return ready;
    return ready = (async () => {
      await checked; if (!good()) throw new Error('OFF');
      const was = ses.get(); if (was === 'cpu') { broken = true; throw new Error('BROKEN'); }      // прошлая попытка уронила страницу: видеочип → процессор → голос устройства
      const gpu = was !== 'gpu' && was !== 'nogpu', man = await (await (await caches.open(CACHE)).match(LIST))?.json(); if (!man) throw new Error('NO_FILE');
      W = new Worker(new URL('ku-voice-worker.js', HERE), { type: 'module' }); const mine = W;
      W.onmessage = ({ data: d }) => { const k = wait.get(d.id); if (!k) return; wait.delete(d.id); d.error ? k.no(new Error(d.error)) : k.ok(d); }; W.onerror = e => { e.preventDefault?.(); if (W === mine) off('CRASH'); };
      ses.set(gpu ? 'gpu' : 'cpu'); rest();
      try { chip = (await ask({ t: 'load', cache: CACHE, base: BASE, files: man.files, gpu })).chip; if (gpu && !chip) ses.set(''); }
      catch (e) { const dropped = e.message === 'DROPPED'; if (!dropped) off(); if (dropped) ses.set(''); else if (/NO_FILE/.test(e.message)) { set.has = ''; save(); tell(); ses.set(''); } else if (gpu) { ses.set('gpu'); return engine(); } else { ses.set(''); broken = true; tell(); } throw e; }
    })().catch(e => { ready = null; throw e; });
  }
  const clips = new Map();                                                       // готовые фразы: ключ → { job, url }; только в памяти, на диск не пишем
  const put = clips.clear.bind(clips); clips.clear = () => { for (const c of clips.values()) if (c.url) URL.revokeObjectURL(c.url); put(); };
  function clip(text, lang = 'ru', speed = 1) {
    const t = KuSay.speech(text, lang); if (!t) return Promise.resolve(null); const key = [set.voice, lang, speed, t].join('|'), had = clips.get(key); if (had) { clips.delete(key); clips.set(key, had); return had.job; }
    const c = {}; clips.set(key, c); const make = async () => { await engine(); rest(); const p = ask({ t: 'say', text: t, lang, voice: set.voice, speed }); c.id = p.id; return p; };
    c.job = make().catch(e => { if (/DROPPED|OFF|NO_FILE|BROKEN/.test(e.message) || !chip) throw e; off(); ses.set('nogpu'); return make(); })      // видеочип подвёл — досчитает процессор
      .then(d => { ses.set(ses.get() === 'gpu' ? '' : ses.get() === 'cpu' ? 'nogpu' : ses.get()); c.url = URL.createObjectURL(new Blob([d.wav], { type: 'audio/wav' })); c.sec = d.sec; c.ms = d.ms; if (!clips.has(key)) return c; while (clips.size > 60) { const [k, x] = [...clips].find(([, y]) => y.url && y !== c && y !== now) || []; if (!k) break; clips.delete(k); URL.revokeObjectURL(x.url); } return c; });
    c.job.catch(() => { if (clips.get(key) === c) clips.delete(key); }); return c.job;
  }
  /** Забыть то, что ещё не посчитано: человек ушёл со страницы. */
  const drop = () => { for (const [k, c] of clips) if (!c.url) { clips.delete(k); if (c.id) W?.postMessage({ t: 'drop', id: c.id }); } };

  /* ── Звук: один проигрыватель на всё. Браузер разрешает звук только после касания, поэтому будим его сразу, пока фраза готовится ── */
  const au = new Audio(), HUSH = 'data:audio/wav;base64,UklGRogAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YWQAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA'; au.preservesPitch = true; let awake = false, now = null, turn = 0;
  const wake = () => { if (awake || now) return; awake = true; au.src = HUSH; au.play().catch(e => { if (e.name !== 'AbortError') awake = false; }); };
  function sound(c, rate = 1) {
    return new Promise((ok, no) => { now = c; au.onended = () => { end(); ok(true); }; au.onerror = () => { end(); no(new Error('SOUND')); }; const end = () => { now = null; au.onended = au.onerror = cut = null; }; cut = () => { end(); au.pause(); ok(false); };
      au.src = c.url; au.playbackRate = au.defaultPlaybackRate = rate; au.play().catch(e => { if (e.name === 'AbortError') return; if (now !== c) return; end(); no(e); }); });
  }
  let cut = null;
  /* Голос устройства */
  const sy = window.speechSynthesis;
  function device(text, lang, rate = 1) {
    if (!sy) return Promise.reject(new Error('NO_VOICE')); try { sy.cancel(); } catch {}
    return new Promise(ok => { const u = new SpeechSynthesisUtterance(text), l = sy.getVoices().filter(v => v.lang.toLowerCase().startsWith(lang)), v = l.find(x => /natural|neural|premium|enhanced|google/i.test(x.name)) || l[0]; u.lang = v ? v.lang.replace('_', '-') : lang; if (v) u.voice = v; u.rate = rate;
      const t = setTimeout(() => end(true), 3000 + text.length * 140 / rate), end = x => { clearTimeout(t); cut = null; ok(x); }; cut = () => { u.onend = u.onerror = null; try { sy.cancel(); } catch {} end(false); }; u.onend = () => end(true); u.onerror = () => end(true); sy.speak(u); });
  }
  const silence = () => { turn++; cut?.(); };
  async function say(text, { lang = 'ru', speed = 1 } = {}) { close(); silence(); const my = turn; wake(); const c = await clip(text, lang, speed); if (!c || my !== turn) return false; return sound(c); }
  /** Одна фраза: хорошим голосом, а если он не скачан или не завёлся — голосом устройства. */
  async function talk(text, { lang = 'ru', speed = 1 } = {}) {
    if (good(lang)) { const my = turn + 1; try { return await say(text, { lang, speed }); } catch (e) { if (my !== turn || /NotAllowedError/.test(e.name) || e.message === 'DROPPED') return false; } }
    close(); silence(); return device(KuSay.speech(text, lang).normalize('NFC') || '.', lang, speed);
  }
  const soon = (text, { lang = 'ru', speed = 1 } = {}) => { if (good(lang) && text) clip(text, lang, speed).catch(() => {}); };
  const stop = () => { close(); silence(); };

  /* ── Чтение страницы ── */
  let R = null;
  /** Текст блока без кнопок и значков; для подсветки помним, в каком узле какой кусок. */
  function scan(root, parts) {
    const out = []; for (const el of root?.querySelectorAll(parts) || []) {
      const nodes = []; let t = ''; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: x => x.nodeType === 1 && x !== el && (x.matches('button,svg,input,[aria-hidden=true]') || x.matches(parts)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      for (let x = w.nextNode(); x; x = w.nextNode()) if (x.nodeType === 3) { nodes.push([x, t.length]); t += x.data; } else if (x.tagName === 'BR') t += '\n'; else if (/^T[DH]$/.test(x.tagName) && t) t += ', ';
      if (t.trim()) out.push({ el, text: t, nodes });
    } return out;
  }
  const marks = typeof Highlight === 'function' && CSS.highlights;
  function mark() {
    document.querySelectorAll('.kv-now').forEach(e => e.classList.remove('kv-now')); marks?.delete('ku-voice'); if (!R) return; const x = R.list[R.i]; if (!x) return;
    if (!R.blocks[x.b]?.el.isConnected) { const b = scan(R.root(), R.parts); if (b[x.b]?.text !== R.blocks[x.b].text) return; R.blocks = b; }      // страница перерисовалась
    const { el, nodes, text } = R.blocks[x.b], at = k => { const [nd, a] = nodes.findLast(y => y[1] <= k); return [nd, Math.min(k - a, nd.length)]; }; el.classList.add('kv-now');
    if (marks && text) { const r = document.createRange(); r.setStart(...at(x.at)); r.setEnd(...at(x.end)); marks.set('ku-voice', new Highlight(r)); const q = r.getBoundingClientRect(); if (q.top < 70 || q.bottom > innerHeight - 190) scroll(el, q); } else { const q = el.getBoundingClientRect(); if (q.top < 70 || q.bottom > innerHeight - 190) scroll(el, q); }
  }
  let touched = 0; for (const e of ['wheel', 'touchmove']) addEventListener(e, () => { touched = Date.now(); }, { passive: true });
  function scroll(el, q) { if (Date.now() - touched < 6000) return; let s = el.parentElement; while (s && !(s.scrollHeight > s.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; (s || document.scrollingElement).scrollBy({ top: q.top - innerHeight * .3, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  function bar() {
    let b = document.getElementById('kv-bar'); if (!R) { b?.remove(); document.body.classList.remove('kv-on'); return; }
    if (!b) { b = document.createElement('div'); b.id = 'kv-bar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Чтение вслух'); document.body.append(b); document.body.classList.add('kv-on');
      const k = (a, t, i) => `<button type="button" data-kv="${a}" aria-label="${t}" title="${t}">${i}</button>`; b.innerHTML = k('prev', 'Предыдущее предложение', ic('prev')) + k('play', 'Пауза', ic('pause')) + k('next', 'Следующее предложение', ic('next')) + '<span role="status"></span>' + k('rate', 'Скорость', '') + k('set', 'Выбрать голос', ic('set')) + k('close', 'Закончить', ic('close'));
      b.onclick = e => { const d = e.target.closest('[data-kv]')?.dataset.kv; if (!d || !R) return; if (d === 'prev') jump(-1); if (d === 'next') jump(1); if (d === 'play') R.on ? pause() : resume(); if (d === 'rate') { set.rate = RATES[(RATES.indexOf(set.rate) + 1) % RATES.length]; save(); if (now) au.playbackRate = au.defaultPlaybackRate = set.rate; else if (!good() && R.on) jump(0); bar(); } if (d === 'set') sheet(); if (d === 'close') close(); }; }
    const p = b.querySelector('[data-kv=play]'), t = R.on ? 'Пауза' : 'Читать дальше'; if (p.title !== t) { p.title = t; p.setAttribute('aria-label', t); p.innerHTML = ic(R.on ? 'pause' : 'play'); }
    const s = b.querySelector('span'), x = R.note || (R.busy ? 'Готовлю голос…' : `${Math.min(R.i + 1, R.list.length)} из ${R.list.length}`); if (s.textContent !== x) s.textContent = x; b.querySelector('[data-kv=rate]').textContent = `${String(set.rate).replace('.', ',')}×`; b.classList.toggle('busy', !!R.busy);
    if (navigator.mediaSession) navigator.mediaSession.playbackState = R.on ? 'playing' : 'paused';
  }
  function read(root, { key = '', parts = 'p,li,h1,h2,h3,blockquote,tr' } = {}) {
    wake(); if (!able && !sy) return false; stop(); const blocks = scan(root(), parts), list = blocks.flatMap((b, i) => KuSay.split(b.text).map(x => ({ ...x, b: i, lang: KuSay.langOf(x.text) }))); if (!list.length) return false;
    R = { root, parts, key, blocks, list, i: 0, on: true }; bar();
    const ms = navigator.mediaSession; if (ms) { try { ms.metadata = new MediaMetadata({ title: 'Чтение вслух', artist: 'KuApp' }); for (const [a, f] of [['play', resume], ['pause', pause], ['previoustrack', () => jump(-1)], ['nexttrack', () => jump(1)], ['stop', close]]) ms.setActionHandler(a, f); } catch {} }
    run(); return true;
  }
  async function run() {
    const r = R; silence(); const my = turn, same = () => R === r && my === turn && r.on;
    while (same() && r.i < r.list.length) {
      const x = r.list[r.i]; mark(); r.note = ''; let done;
      try {
        if (good(x.lang)) {
          const job = clip(x.text, x.lang), slow = setTimeout(() => { if (same()) { r.busy = true; bar(); } }, 250); bar(); let c; try { c = await job; } finally { clearTimeout(slow); r.busy = false; } if (!same()) return; bar();
          for (const y of r.list.slice(r.i + 1, r.i + 4)) if (good(y.lang)) clip(y.text, y.lang).catch(() => {}); done = c ? await sound(c, set.rate) : true; if (done && same()) await new Promise(k => setTimeout(k, (r.list[r.i + 1]?.b === x.b ? 180 : 420) / set.rate));
        } else { bar(); done = await device(KuSay.speech(x.text, x.lang).normalize('NFC') || '.', x.lang, set.rate); }
      } catch (e) {
        r.busy = false; if (!same()) return; if (e.message === 'DROPPED') continue; if (e.name === 'NotAllowedError') { r.on = false; awake = false; r.note = 'Нажмите ▶'; bar(); return; }
        if (good(x.lang)) { if ((r.bad = (r.bad || 0) + 1) > 2) { broken = true; tell(); } continue; } if (!sy) { r.on = false; r.note = 'Голос не работает'; bar(); return; } continue;      // голос не завёлся — дальше читает устройство
      }
      if (!same()) return; if (done) r.i++;
    }
    if (same()) { close(); }
  }
  function pause() { if (!R?.on) return; R.on = false; if (now) { au.pause(); R.held = true; } else silence(); bar(); }
  function resume() { if (!R || R.on) return; R.on = true; R.note = ''; bar(); if (R.held && now) { R.held = false; wake(); au.playbackRate = set.rate; au.play().catch(() => run()); } else { R.held = false; wake(); run(); } }
  function jump(d) { if (!R) return; R.i = Math.max(0, Math.min(R.list.length - 1, R.i + d)); R.held = false; if (R.on) run(); else { silence(); mark(); bar(); } }
  function close() { if (!R) return; R = null; silence(); drop(); mark(); bar(); dispatchEvent(new Event('ku-voice-end')); }

  /* ── Голос: окно в приложении (только выбор) и раздел в настройках платформы (ещё загрузка, скорость, удаление) ── */
  let box = null, done = null; const TRYOUT = { ru: 'Здравствуйте! Так я буду читать вам вслух.', en: 'Hello! This is how I will read to you.', ko: '안녕하세요! 제가 읽어 드릴게요.' };
  const over = () => loading || host()?.load || null, pct = L => L?.all ? Math.floor(L.done / L.all * 100) : 0, say2 = L => `Скачиваю: ${mb(L.done)} из ${mb(L.all) || 131} МБ`;
  function html() {
    const L = over(), voices = (a, b) => NAMES.slice(a, b).map((x, i) => `<button type="button" data-a="v${a + i}" aria-pressed="${set.voice === a + i}">${x}</button>`).join('');
    return (L ? `<p>${HOME ? 'KuApp можно пользоваться как обычно, только не закрывайте его.' : 'Можно заниматься своим.'} Пока читает голос устройства, хороший включится сам.</p><div class="kv-load"><b role="status">${say2(L)}</b><div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(L)}" aria-label="Загрузка голоса"><i style="width:${pct(L)}%"></i></div></div>${HOME ? '<button type="button" data-a="stop">Остановить</button>' : ''}`
      : !able ? '<p>Этот браузер не умеет считать хороший голос. Читать будет голос устройства. Обновите браузер, чтобы попробовать снова.</p>'
      : !set.has ? HOME ? `<p>Хороший голос читает по-русски, по-английски и по-корейски во всех приложениях. Он скачивается один раз, около 131 МБ, и дальше работает без интернета. Текст остаётся на вашем устройстве.</p>${why ? `<p class="kv-bad" role="alert">${why}</p>` : ''}<button type="button" class="kv-main" data-a="get">Скачать голос</button>` : '<p>Сейчас читает голос устройства. Хороший голос один на все приложения, его скачивает сам KuApp: Настройки, раздел «Голос».</p>'
      : `${broken ? '<p class="kv-bad">На этом устройстве хороший голос не завёлся, сейчас читает голос устройства. После перезапуска приложения попробуем снова.</p>' : ''}<button type="button" class="kv-sw" role="switch" aria-checked="${set.use !== 'device'}" data-a="use"><span>Хороший голос<small>Выключите, если на этом устройстве он готовится слишком долго</small></span><em></em></button><div class="kv-list${set.use === 'device' ? ' dim' : ''}"><div>${voices(0, 5)}</div><div>${voices(5, 10)}</div></div>${HOME ? `<div class="kv-rates" role="group" aria-label="Скорость чтения страниц"><span>Скорость чтения</span>${RATES.map(r => `<button type="button" data-a="r${r}" aria-pressed="${set.rate === r}">${String(r).replace('.', ',')}×</button>`).join('')}</div><button type="button" class="kv-del" data-a="del">Удалить голос с устройства</button>` : ''}`)
      + '<details><summary>Об этом голосе</summary><p>Речь создаёт программа Supertonic 3 компании Supertone. Это искусственный голос, а не запись человека. Им нельзя выдавать себя за других и вредить людям.</p><button type="button" data-a="lic">Условия использования</button><pre hidden tabindex="0"></pre></details>';
  }
  /** Загрузка идёт — двигаем полосу, не перерисовывая. */
  function move(s) { const L = over(), line = s.querySelector('.kv-load i'); if (!L || !line) return false; line.style.width = pct(L) + '%'; s.querySelector('.kv-load b').textContent = say2(L); line.parentElement.setAttribute('aria-valuenow', pct(L)); return true; }
  async function act(a, s, lang = 'ru') {
    if (a === 'stop') { loading?.stop(); set.off = 1; save(); } if (a === 'lic') { const t = s.querySelector('pre'); t.hidden = !t.hidden; if (!t.textContent) t.textContent = await fetch(BASE + 'LICENSE.txt').then(r => r.ok ? r.text() : Promise.reject()).catch(() => 'Не загрузилось. Нужна сеть.'); }
    if (a === 'get') { why = ''; set.off = ''; save(); download(); } if (a === 'use') { set.use = set.use === 'device' ? '' : 'device'; save(); tell(); } if (/^r\d/.test(a)) { set.rate = +a.slice(1); save(); tell(); }
    if (a === 'del') { const text = 'Освободится около 131 МБ. Читать будет голос устройства, хороший можно скачать снова.', o = { title: 'Удалить голос?', ok: 'Удалить', cancel: 'Оставить', danger: true }; if (await window.ask({ ...o, text })) await remove(); }
    if (/^v\d/.test(a)) { set.voice = +a.slice(1); set.use = ''; drop(); save(); tell(); const was = R; silence(); if (was) was.held = false; const my = turn; wake(); s.classList.add('busy'); clip(TRYOUT[lang] || TRYOUT.ru, TRYOUT[lang] ? lang : 'ru').then(c => my === turn && s.isConnected && sound(c)).catch(() => {}).finally(() => s.classList.remove('busy')); }
  }
  function fill(s, head) { const had = s.contains(document.activeElement) ? document.activeElement.dataset.a : null; s.innerHTML = head + html(); if (had !== null) (s.querySelector(`[data-a="${had}"]`) || s.querySelector('.kv-main,.kv-x,button'))?.focus({ preventScroll: true }); }
  /** Раздел настроек платформы: сам обновляется, пока блок на странице. */
  function panel(el) {
    el.classList.add('kv-pane'); fill(el, ''); el.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) { e.stopPropagation(); act(a, el); } };
    const on = () => { if (!el.isConnected) return removeEventListener('ku-voice', on); if (!move(el)) fill(el, ''); }; addEventListener('ku-voice', on);
  }
  function sheet({ lang = 'ru' } = {}) {
    if (box) return Promise.resolve(); const back = document.activeElement; why = ''; pull();
    box = document.createElement('div'); box.id = 'kv-sheet'; box.innerHTML = '<section class="kv-pane" role="dialog" aria-modal="true" aria-label="Голос"></section>'; document.body.append(box); const s = box.firstChild, up = host() ? window.parent : null; if (R?.on) pause();
    const draw = () => { if (box && !move(s)) fill(s, `<header><h2>Голос</h2><button type="button" class="kv-x" data-a="x" aria-label="Закрыть">${ic('close')}</button></header>`); };
    const shut = () => { if (!box) return; removeEventListener('ku-voice', draw); up?.removeEventListener('ku-voice', draw); box.remove(); box = null; back?.isConnected && back.focus({ preventScroll: true }); const f = done; done = null; f?.(); }; sheet.shut = shut;
    box.onclick = e => { if (e.target === box) return shut(); const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'x') shut(); else if (a) act(a, s, lang); };
    box.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } if (e.key === 'Tab') { const l = [...s.querySelectorAll('button,summary,pre')].filter(x => x.checkVisibility()), a = l[0], z = l.at(-1); if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } } };
    addEventListener('ku-voice', draw); up?.addEventListener('ku-voice', draw); draw(); s.querySelector('.kv-x').focus({ preventScroll: true }); return new Promise(k => { done = k; });
  }
  addEventListener('storage', e => { if (e.key === KEY) { pull(); tell(); } });      // голос скачан или выбран в другом окне — узнаём сразу
  const back = () => { if (!box) return false; sheet.shut(); return true; };

  new MutationObserver(() => { if (document.documentElement.hasAttribute('data-locked')) { sheet.shut?.(); stop(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-locked'] });      // закрыли кодом — молчим
  addEventListener('pagehide', e => { stop(); off(); if (!e.persisted) loading?.stop(); const t = ses.get(); ses.set(t === 'gpu' ? '' : t === 'cpu' ? 'nogpu' : t); });      // ушли сами — это не сбой
  return { say, talk, soon, stop, read, sheet, panel, back, close, download, remove, checked, good, pause, resume, able, names: NAMES, warm: () => { if (good()) engine().catch(() => {}); }, get set() { return set; }, get load() { return loading; }, get fail() { return fail; }, quiet: () => { set.off = 1; save(); }, get reading() { return R ? R.key : null; }, get state() { return { has: !!set.has, broken, chip, loading: !!loading, i: R?.i, on: !!R?.on, clips: clips.size }; } };
})();
