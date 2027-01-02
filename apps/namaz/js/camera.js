'use strict';
/* ===== КАМЕРА И РАСПОЗНАВАНИЕ =====
 * Всё считается на устройстве: кадр камеры превращается в 33 точки тела и тут же забывается. Видео не записывается и никуда не уходит.
 * Библиотека и модель (shared/vendor/mediapipe) скачиваются только тем, кто начал занятие с камерой, и лежат в своём кэше: он не зависит от версии сайта. */
const PoseFiles = (() => {
  const BASE = new URL('../../shared/vendor/mediapipe/', location.href).href, LIST = BASE + 'manifest.json', CACHE = 'ku-pose-1';
  const able = () => 'caches' in window && typeof DecompressionStream === 'function' && typeof WebAssembly === 'object' && !!window.crypto?.subtle;
  const need = model => ['api', 'loader', 'wasm', model];
  const fail = (code, e) => Object.assign(new Error(code), { code, cause: e });
  const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
  async function list(cache) {
    const had = await cache.match(LIST); if (had) return had.json();
    const r = await fetch(LIST, { cache: 'no-cache' }).catch(e => { throw fail('NET', e); }); if (!r.ok) throw fail('NET');
    return r.json();
  }
  /** Сколько осталось скачать для этой модели, в байтах; -1 — узнать не удалось. */
  async function left(model) {
    if (!able()) return -1;
    try { const cache = await caches.open(CACHE), man = await list(cache); let n = 0; for (const k of need(model)) if (!await cache.match(BASE + man.files[k].name)) n += man.files[k].size; return n; } catch { return -1; }
  }
  /** Скачать недостающее и проверить отпечатки. tell(скачано, всего) — для полосы. Возвращает { api, loader, wasm, model } — распакованные данные. */
  async function get(model, tell, signal) {
    if (!able()) throw fail('OLD');
    const cache = await caches.open(CACHE).catch(e => { throw fail('ROOM', e); });
    const fresh = navigator.onLine === false ? null : await fetch(LIST, { cache: 'no-cache', signal }).then(r => r.ok ? r.json() : null).catch(() => null);      // вышла новая версия — возьмём её
    const man = fresh || await list(cache), names = Object.values(man.files).map(f => BASE + f.name), out = {}; let done = 0;
    const all = need(model).reduce((a, k) => a + man.files[k].size, 0);
    for (const k of need(model)) {
      const f = man.files[k], url = BASE + f.name, had = await cache.match(url); let body = had && await had.blob();
      if (body && body.size !== f.size) body = null;
      if (!body) {
        const r = await fetch(url, { cache: 'no-store', signal }).catch(e => { throw fail(signal?.aborted ? 'STOP' : 'NET', e); }); if (!r.ok || !r.body) throw fail('NET');
        const rd = r.body.getReader(), bits = []; let sum = 0;
        try { for (let x; !(x = await rd.read()).done;) { bits.push(x.value); sum += x.value.length; tell?.(done + sum, all); } } catch (e) { throw fail(signal?.aborted ? 'STOP' : 'NET', e); }
        if (sum !== f.size) throw fail('NET');
        body = new Blob(bits);
      }
      const data = await (f.gz ? new Response(body.stream().pipeThrough(new DecompressionStream('gzip'))) : new Response(body)).arrayBuffer().catch(e => { throw fail('BAD', e); });
      if (data.byteLength !== f.full || await hex(data) !== f.sha256) { await cache.delete(url); throw fail('BAD'); }
      if (!had) await cache.put(url, new Response(body)).catch(e => { if (e.name !== 'QuotaExceededError') throw e; });      // места нет — поработаем без сохранения
      out[names.indexOf(url) >= 0 && k === model ? 'model' : k] = data; done += f.size; tell?.(done, all);
    }
    await cache.put(LIST, new Response(JSON.stringify(man))).catch(() => {});
    for (const q of await cache.keys()) if (q.url !== LIST && !names.includes(q.url)) await cache.delete(q);      // файлы прежней версии
    navigator.storage?.persist?.().catch(() => {});
    return out;
  }
  return { get, left, able };
})();

/** Модель: сначала видеочип, не вышло — процессор. detect(video, t) → 33 точки { x, y, z, v } или []. */
const Detector = (() => {
  let task = null, api = null, set = null, model = null, kind = '', chip = '', bad = 0, last = 0, made = null;
  const TRY = 'namaz_chip_try', ses = { get: () => { try { return sessionStorage.getItem(TRY); } catch { return ''; } }, put: v => { try { v ? sessionStorage.setItem(TRY, v) : sessionStorage.removeItem(TRY); } catch {} } };
  const blob = (data, type) => URL.createObjectURL(new Blob([data], { type }));
  async function build(c) {
    task?.close(); task = null; chip = c;
    task = await api.PoseLandmarker.createFromOptions(set, { baseOptions: { modelAssetBuffer: new Uint8Array(model.slice(0)), delegate: c }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
    bad = 0; last = 0;
  }
  async function open(which, tell, signal) {
    if (task && kind === which) return chip;
    if (made) await made.catch(() => {});
    return made = (async () => {
      const f = await PoseFiles.get(which, tell, signal);
      try {
        if (!api) { const u = blob(f.api, 'text/javascript'); api = await import(u); URL.revokeObjectURL(u); set = { wasmLoaderPath: blob(f.loader, 'text/javascript'), wasmBinaryPath: blob(f.wasm, 'application/wasm') }; }
        model = f.model; kind = which;
        const cpu = Store.dev.chip === 'CPU' || ses.get() === 'gpu';      // прошлая попытка на видеочипе уронила страницу
        if (!cpu) { ses.put('gpu'); try { await build('GPU'); } catch (e) { console.warn('Видеочип не подошёл:', e?.message); await build('CPU'); } } else await build('CPU');
      } catch (e) { close(); throw Object.assign(new Error('MODEL'), { code: 'MODEL', cause: e }); }
      return chip;
    })().finally(() => { made = null; });
  }
  const pts = l => l ? l.map(p => ({ x: p.x, y: p.y, z: p.z, v: p.visibility ?? 1 })) : [];
  /** null — этот кадр не посчитан (переходим на процессор). */
  function detect(video, t) {
    if (!task) return null;
    const at = last = Math.max(last + 1, Math.round(t));      // время обязано расти
    try { const r = task.detectForVideo(video, at), out = { pts: pts(r.landmarks[0]), world: pts(r.worldLandmarks[0]) }; bad = 0; ses.put(''); return out; }
    catch (e) { if (++bad === 3) { if (chip === 'GPU') build('CPU').catch(() => { task = null; Detector.onfail?.(); }); else { task = null; Detector.onfail?.(); } } return null; }
  }
  function close() { try { task?.close(); } catch {} task = null; kind = ''; ses.put(''); }
  return { open, detect, close, onfail: null, get chip() { return task ? chip : ''; }, get ready() { return !!task; } };
})();

/** Камера. start() → video; кадры приходят в onframe(video, t) не чаще, чем успевает телефон: экран не подвисает. */
const Camera = (() => {
  let stream = null, video = null, run = 0, cost = 40, seen = 0, fps = 0;
  const WHY = { NotAllowedError: 'DENIED', SecurityError: 'DENIED', NotFoundError: 'NOCAM', OverconstrainedError: 'NOCAM', NotReadableError: 'BUSY', AbortError: 'BUSY' };
  async function start(face) {
    stop(); const my = ++run;
    if (!window.isSecureContext) throw Object.assign(new Error('HTTP'), { code: 'HTTP' });
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('NOCAM'), { code: 'NOCAM' });
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: face, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } }).catch(e => { throw Object.assign(new Error(e.message), { code: WHY[e.name] || 'BUSY' }); });
    if (my !== run) { s.getTracks().forEach(t => t.stop()); throw Object.assign(new Error('STOP'), { code: 'STOP' }); }
    stream = s; video = $('cam'); video.srcObject = s;
    s.getVideoTracks()[0].addEventListener('ended', () => { if (stream === s) { stop(); Camera.onlost?.(); } });
    await video.play().catch(() => {});
    if (my === run) loop(my);
    return video;
  }
  function loop(my) {
    let next = 0, lastT = -1;
    const turn = () => {
      if (my !== run) return;
      const now = performance.now();
      if (now >= next && video.readyState >= 2 && video.currentTime !== lastT) {
        lastT = video.currentTime; Camera.onframe?.(video, now);
        cost = cost * .8 + (performance.now() - now) * .2; next = now + Math.max(66, cost * 2);      // не больше половины времени страницы и 15 кадров в секунду
        fps = seen ? fps * .85 + 1000 / (now - seen) * .15 : 0; seen = now;
      }
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(turn); else setTimeout(turn, 40);
    };
    turn();
  }
  function stop() { run++; seen = 0; stream?.getTracks().forEach(t => t.stop()); stream = null; if (video) video.srcObject = null; }
  return { start, stop, onframe: null, onlost: null, get on() { return !!stream; }, get ms() { return cost; }, get fps() { return fps; }, get aspect() { return video?.videoWidth ? video.videoWidth / video.videoHeight : 4 / 3; } };
})();

/** Экран не гаснет, пока включено; после возврата на вкладку просим снова. */
const Awake = (() => {
  let want = false, lock = null, busy = false;
  async function ask() {
    if (!want || lock || busy || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    busy = true;
    try { const l = await navigator.wakeLock.request('screen'); if (!want) l.release(); else { lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); } } catch {}
    busy = false;
  }
  document.addEventListener('visibilitychange', ask); window.addEventListener('pointerdown', ask, { passive: true });
  return { on() { want = true; ask(); }, off() { want = false; lock?.release().catch(() => {}); lock = null; }, get held() { return !!lock; } };
})();

/** Негромкие сигналы. Браузер разрешает звук только после касания — будим его кнопкой «Начать». */
const Sound = (() => {
  let cx = null;
  const wake = () => { try { cx ||= new (window.AudioContext || window.webkitAudioContext)(); if (cx.state === 'suspended') cx.resume().catch(() => {}); } catch {} };
  function tone(hz, sec, vol, at = 0) {
    if (!Store.set.sound || !cx || cx.state !== 'running') return;
    const o = cx.createOscillator(), g = cx.createGain(), t = cx.currentTime + at;
    o.type = 'sine'; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + sec);
    o.connect(g).connect(cx.destination); o.start(t); o.stop(t + sec + .05);
  }
  return {
    wake, sleep() { cx?.suspend().catch(() => {}); },
    step: () => tone(620, .22, .07), tick: () => tone(440, .16, .22), good: () => { tone(620, .2, .25); tone(830, .3, .25, .18); }, bad: () => { tone(330, .25, .25); tone(260, .35, .25, .22); }
  };
})();
