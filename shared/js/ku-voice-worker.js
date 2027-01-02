/* ===== ГОЛОС: РАСЧЁТ РЕЧИ =====
 * Supertonic 3 считает звук прямо на устройстве, в отдельном потоке: экран не замирает, текст никуда не уходит.
 * Считает видеочип (WebGPU), где его нет — процессор. Файлы голоса кладёт в хранилище браузера ku-voice.js.
 * Порядок расчёта — по примеру авторов (supertone-inc/supertonic, web/helper.js, MIT). */
import * as ort from '../vendor/ort-1.31.1.webgpu.min.js';

const RATE = 44100, CHUNK = 3072, DIM = 144;      // частота звука, отсчётов на шаг, размер шага
let M = null;

/** Файл из сжатых частей. Каждую часть отпускаем сразу: памяти на телефоне мало. */
async function read(cache, base, f) {
  const out = new Uint8Array(f.size); let at = 0;
  for (const [name] of f.parts) {
    const r = await cache.match(base + name); if (!r) throw new Error('NO_FILE');
    const s = r.body.pipeThrough(new DecompressionStream('gzip')).getReader();
    for (let x; !(x = await s.read()).done;) { out.set(x.value, at); at += x.value.length; }
  }
  if (at !== f.size) throw new Error('NO_FILE'); return out;
}
async function load({ cache: name, base, files, gpu }) {
  const cache = await caches.open(name), get = k => read(cache, base, files[k]); let chip = false;
  if (gpu) try { chip = !!await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); } catch {}
  ort.env.logLevel = 'error'; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.wasm.wasmBinary = (await get('wasm')).buffer;
  const open = async (k, ep) => ort.InferenceSession.create(await get(k), { executionProviders: ep, graphOptimizationLevel: 'all' }), heavy = chip ? ['webgpu', 'wasm'] : ['wasm'];
  const m = { chip, dur: await open('dur', ['wasm']), text: await open('text', ['wasm']), vec: await open('vec', heavy), voc: await open('voc', heavy) };
  m.abc = new Int32Array((await get('abc')).buffer);
  const st = (await get('styles')).buffer, n = 10 * 50 * 256; m.ttl = new Float32Array(st, 48, n); m.dp = new Float32Array(st, 48 + n * 4, 10 * 8 * 16);
  M = m;
}
const T = (data, dims) => new ort.Tensor('float32', data, dims);

async function say({ text, lang, voice, speed }) {
  const steps = M.chip ? 8 : 5, s = `<${lang}>${text}</${lang}>`, id = [...s].map(c => M.abc[c.codePointAt(0)] ?? -1).filter(i => i >= 0), n = id.length;      // незнакомый знак пропускаем
  const tx = new ort.Tensor('int64', BigInt64Array.from(id, BigInt), [1, n]), mask = T(new Float32Array(n).fill(1), [1, 1, n]);
  const ttl = T(M.ttl.slice(voice * 12800, (voice + 1) * 12800), [1, 50, 256]), dp = T(M.dp.slice(voice * 128, (voice + 1) * 128), [1, 8, 16]);
  const sec = (await M.dur.run({ text_ids: tx, style_dp: dp, text_mask: mask })).duration.data[0] / speed, emb = (await M.text.run({ text_ids: tx, style_ttl: ttl, text_mask: mask })).text_emb;
  const size = Math.floor(sec * RATE), len = Math.max(1, Math.ceil(size / CHUNK)), lm = T(new Float32Array(len).fill(1), [1, 1, len]); let x = new Float32Array(DIM * len);
  for (let i = 0; i < x.length; i++) x[i] = Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random());
  for (let i = 0; i < steps; i++) x = (await M.vec.run({ noisy_latent: T(x, [1, DIM, len]), text_emb: emb, style_ttl: ttl, latent_mask: lm, text_mask: mask, current_step: T(new Float32Array([i]), [1]), total_step: T(new Float32Array([steps]), [1]) })).denoised_latent.data;
  return wav((await M.voc.run({ latent: T(x, [1, DIM, len]) })).wav_tts.data.subarray(0, size));
}
/** Отсчёты → файл WAV, который умеет играть любой браузер. */
function wav(x) {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b), w = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); }; let top = 0;
  for (const y of x) { if (!(y === y)) throw new Error('BAD_SOUND'); top = Math.max(top, Math.abs(y)); } if (top < 1e-3) throw new Error('BAD_SOUND');      // видеочип изредка отдаёт пустоту: тогда считаем на процессоре
  w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true);
  const a = new Int16Array(b, 44); for (let i = 0; i < x.length; i++) a[i] = Math.max(-1, Math.min(1, x[i])) * 32767; return b;
}
/* Просьбы идут строго по очереди; отменённые пропускаем */
let queue = Promise.resolve(); const dropped = new Set();
self.onmessage = ({ data: d }) => {
  if (d.t === 'drop') { dropped.add(d.id); return; }
  queue = queue.then(async () => {
    if (dropped.delete(d.id)) return postMessage({ id: d.id, error: 'DROPPED' });
    try {
      if (d.t === 'load') { await load(d); return postMessage({ id: d.id, chip: M.chip }); }
      const t = performance.now(), b = await say(d); postMessage({ id: d.id, wav: b, sec: (b.byteLength - 44) / 2 / RATE, ms: performance.now() - t }, [b]);
    } catch (e) { postMessage({ id: d.id, error: String(e?.message || e) }); }
  });
};
