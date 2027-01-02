'use strict';
/* Намаз-тренажёр: запись точек тела и проигрывание — чтобы подбирать пороги. Видео и снимков здесь нет и не бывает: только 33 точки.
 * Файл: { kind: 'namaz-points', v: 1, aspect, calib — мерка тела, marks: [[мс, поза]], frames: [[мс, [x, y, z ×10000, v ×100] × 33]] }; пустой список точек — человека не видно. */
globalThis.NamazRecord = (() => {
  const KIND = 'namaz-points', V = 1, N = 33, MAX = 12000, POSES = ['stand', 'bow', 'sujud', 'sit', 'salamR', 'salamL', 'none'], num = x => typeof x === 'number' && Number.isFinite(x), lim = x => Math.max(-99999, Math.min(99999, Math.round(num(x) ? x * 10000 : 0)));
  const pack = pts => Array.isArray(pts) && pts.length >= N ? pts.slice(0, N).flatMap(p => [lim(p.x), lim(p.y), lim(p.z), Math.round(Math.max(0, Math.min(1, num(p.v) ? p.v : 1)) * 100)]) : [];
  const open = a => a.length ? Array.from({ length: N }, (_, i) => ({ x: a[i * 4] / 10000, y: a[i * 4 + 1] / 10000, z: a[i * 4 + 2] / 10000, v: a[i * 4 + 3] / 100 })) : [];
  /** Мерка из файла: только числа и названия видов, остальное отбрасываем. */
  const clean = (o, deep = 0) => { const out = {}; if (o && typeof o === 'object' && deep < 4) for (const [k, v] of Object.entries(o).slice(0, 20)) { if (!/^[a-z]{1,8}$/i.test(k)) continue; if (num(v) || v === null || v === true || v === 'front' || v === 'side') out[k] = v; else if (typeof v === 'object') out[k] = clean(v, deep + 1); } return out; };
  /** Текст файла → запись { v, aspect, calib, marks, frames: [{ t, pts }] }. Чужой или испорченный файл — понятная ошибка. */
  function read(text) {
    const bad = () => { throw new Error('Это не запись точек или файл повреждён.'); }; let d; try { d = JSON.parse(text); } catch { bad(); }
    if (d?.kind !== KIND) bad(); if (d.v !== V) throw new Error('Запись сделана в другой версии приложения.'); if (!Array.isArray(d.frames) || d.frames.length > MAX || !(num(d.aspect) && d.aspect > 0.1 && d.aspect < 10)) bad();
    let last = 0; const frames = d.frames.map(f => { if (!Array.isArray(f) || !num(f[0]) || f[0] < last || !Array.isArray(f[1]) || f[1].length && f[1].length !== N * 4 || !f[1].every(num)) bad(); last = f[0]; return { t: f[0], pts: open(f[1]) }; });
    return { v: V, aspect: d.aspect, calib: d.calib ? clean(d.calib) : null, marks: (Array.isArray(d.marks) ? d.marks : []).filter(m => Array.isArray(m) && num(m[0]) && POSES.includes(m[1])).map(m => [m[0], m[1]]), frames };
  }
  /** Проигрывание: onFrame({ t, pts }, { aspect, i, n, mark }). speed 0 — сразу всё. Возвращает { stop, pause }; end — по окончании. */
  function play(rec, onFrame, speed = 1, end) {
    const F = rec?.frames || [], M = rec?.marks || [], n = F.length; let i = 0, timer = 0, off = false, held = false, m = 0, mark = '';
    const one = () => { while (m < M.length && M[m][0] <= F[i].t) mark = M[m++][1]; const f = F[i]; onFrame(f, { aspect: rec.aspect, i: i++, n, mark }); };
    if (!(speed > 0) || speed === Infinity) { while (i < n) one(); end?.(); return { stop() {}, pause() {} }; }
    const run = () => { if (off || held) return; if (i >= n) { off = true; end?.(); return; } one(); if (!off && !held) timer = setTimeout(run, i < n ? (F[i].t - F[i - 1].t) / speed : 0); };
    timer = setTimeout(run, 0);
    return { stop() { off = true; clearTimeout(timer); }, pause(on = !held) { if (off || held === !!on) return; held = !!on; clearTimeout(timer); if (!held) timer = setTimeout(run, 0); } };
  }
  function create() {
    let on = false, aspect = 1, calib = null, zero = null, frames = [], marks = [], last = 0;
    return {
      start(x = {}) { on = true; aspect = x.aspect > 0 ? x.aspect : 1; calib = x.calib || null; zero = null; frames = []; marks = []; last = 0; },
      /** false — не записано: запись не идёт или место кончилось (около 13 минут при 15 кадрах в секунду). */
      push(frame, x = {}) { if (!on || !num(frame?.t)) return false; if (frames.length >= MAX) { on = false; return false; } if (x.aspect > 0) aspect = x.aspect; zero ??= frame.t; const t = Math.round(frame.t - zero); if (t < last) return false; last = t; frames.push([t, pack(frame.pts)]); return true; },
      /** Пометка «сейчас на самом деле эта поза» — для сверки при проигрывании. */
      mark(pose) { if (on && POSES.includes(pose)) marks.push([last, pose]); },
      stop() { on = false; return { frames: frames.length, ms: last }; }, state: () => ({ on, frames: frames.length, ms: last }),
      export: () => JSON.stringify({ kind: KIND, v: V, aspect, calib, marks, frames }), import: read, play
    };
  }
  return { create, read, play };
})();
if (typeof module !== 'undefined') module.exports = globalThis.NamazRecord;
