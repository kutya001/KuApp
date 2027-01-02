/* «Намаз»: распознавание поз, ход по сценарию и запись точек — без камеры и браузера.
 * Человек выдуманный (tests/fixtures/namaz-body.mjs): настоящих записей людей здесь нет. Тексты нейтральные. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { POSE, shoot, film, dice } from './fixtures/namaz-body.mjs';

const js = n => fs.readFileSync(new URL('../apps/namaz/js/' + n + '.js', import.meta.url), 'utf8');
const { P, F, R } = new Function(['pose', 'flow', 'record'].map(js).join('\n') + '; return { P: NamazPose, F: NamazFlow, R: NamazRecord };')();
const FRONT = { turn: 0, d: 2.9, h: 0.7, aspect: 0.75 }, SIDE = { turn: 90, d: 2.9, h: 0.7, aspect: 1.33, side: 0.45 }, CAMS = [['спереди', FRONT], ['сбоку, левый бок', SIDE], ['сбоку, правый бок', { ...SIDE, turn: -90, side: -0.45 }]];
const still = (p, cam, seed = 1, ms = 3000) => film([[p, ms]], cam, { seed }), ready = (cam, view = 'auto', trials = []) => { const e = P.create({ view }); for (const k of ['stand', ...trials]) { const r = e.calibrate(k, still(k, cam, 7), { aspect: cam.aspect }); assert.ok(r.ok, `${k}: ${r.why} ${JSON.stringify(cam)}`); } return e; };
const play = (e, frames, cam, o = {}) => frames.map(f => ({ ...e.push(f, { aspect: cam.aspect, salam: o.salam }), t: f.t, real: f.real })), chain = l => l.map(r => r.pose).filter((p, i, a) => p !== 'none' && p !== a.slice(0, i).findLast(x => x !== 'none'));

/* ── Один кадр ── */
const grid = (view, H = [1.5, 1.72, 1.92], d = [2.6, 3.4]) => { const out = []; for (const turn of view === 'front' ? [0, 20, -25] : [90, -90, 70, -110]) for (const h of H) for (const dd of d) for (const [hh, pitch] of [[0.1, -10], [0.6, 0], [1.3, 10]]) for (const roll of [0, -7]) out.push({ turn, H: h, d: dd, h: hh, pitch, roll, aspect: view === 'front' ? 0.75 : 1.33, side: view === 'side' ? 0.45 * Math.sign(turn) : 0 }); return out; };
for (const view of ['front', 'side']) test(`позы ${view === 'front' ? 'спереди' : 'сбоку'}: разный рост, расстояние, высота и наклон телефона`, () => {
  let n = 0; for (const cam of grid(view)) {
    const e = ready(cam), calib = e.calib(); assert.ok(calib[view] && !calib[view === 'front' ? 'side' : 'front'], 'вид определён сам: ' + JSON.stringify(cam));
    for (const [p, want] of Object.entries({ stand: 'stand', straight: 'stand', bow: 'bow', sujud: 'sujud', sit: 'sit', salamR: 'salamR', salamL: 'salamL', chair: 'none', pick: 'none', squat: 'none', kneel: 'none' })) {
      const r = P.classify(shoot(POSE[p], /salam/.test(p) ? { ...cam, noise: 0.5 } : cam, dice(n++)), { aspect: cam.aspect, calib, view, salam: /salam/.test(p) }), away = view === 'side' && p === (cam.turn > 0 ? 'salamR' : 'salamL'); if (away && r.pose === 'sit') continue;          // от камеры по одному дрожащему кадру не видно; в потоке — проверка ниже
      assert.equal(r.pose, want, `${p} ${JSON.stringify(cam)} ${JSON.stringify(r.scores)}`);
      if (want !== 'none') assert.ok(r.body.ok, 'поза ясна — жаловаться на кадр не нужно');
    }
  }
  assert.ok(n > 700);
});
test('без калибровки: главные позы всё равно узнаются', () => { for (const view of ['front', 'side']) for (const cam of grid(view, [1.6, 1.8], [2.8, 3.4])) if (!cam.roll) for (const p of ['stand', 'bow', 'sujud', 'sit']) assert.equal(P.classify(shoot(POSE[p], cam, dice(3)), { aspect: cam.aspect, view }).pose, p, p + JSON.stringify(cam)); });
test('поклон от 60 до 100 градусов, наклон 20 — ещё не поклон', () => { for (const [, cam] of CAMS) { const calib = ready(cam).calib(), at = trunk => P.classify(shoot({ ...POSE.bow, trunk, head: trunk + 5 }, cam, dice(4)), { aspect: cam.aspect, calib }); for (const a of [60, 70, 80, 90, 100]) assert.equal(at(a).pose, 'bow', `${a} ${cam.turn} ${JSON.stringify(at(a).f)}`); assert.equal(at(20).pose, 'stand'); } });
test('углы для отладки', () => { const r = p => P.classify(shoot(POSE[p], { ...SIDE, noise: 0.2 }, dice(2)), { aspect: 1.33, view: 'side' }).angles, near = (a, b, d) => assert.ok(Math.abs(a - b) < d, `${a} и ${b}`); near(r('bow').trunk, 80, 6); near(r('bow').knee, 176, 8); near(r('stand').hip, 178, 8); near(r('sit').knee, 14, 12); near(r('sujud').trunk, 112, 6); });
test('пустой и испорченный кадр', () => { for (const x of [null, [], [{ x: 1 }], Array(33).fill({ x: NaN, y: 0 })]) { const r = P.classify(x, {}); assert.equal(r.pose, 'none'); assert.equal(r.body.ok, false); assert.ok(r.body.hint); } assert.equal(P.create().push({ t: 0, pts: [] }, {}).pose, 'none'); assert.equal(P.classify(shoot(POSE.stand, FRONT), { aspect: 0.75, calib: { front: { stand: { T: 'x' } } } }).pose, 'stand', 'чужая мерка не мешает'); });

/* ── Салям ── */
test('салям: право и лево — стороны человека, и в зеркальном кадре тоже', () => {
  for (const turn of [0, 25, -25]) { const cam = { ...FRONT, turn }, calib = ready(cam).calib(); for (const yaw of [45, 60, 75]) for (const [s, want] of [[1, 'salamR'], [-1, 'salamL']]) {
    const pts = shoot({ ...POSE.salamR, yaw: yaw * s }, cam, dice(5)), o = { aspect: 0.75, calib, salam: true }; assert.equal(P.classify(pts, o).pose, want, `${turn} ${yaw}`); assert.equal(P.classify(pts, { ...o, salam: false }).pose, 'sit', 'без шага саляма — просто сидя');
    const mirror = P.unmirror(pts); assert.equal(P.classify(mirror, { ...o, mirror: true }).pose, want); if (!turn) assert.equal(P.classify(mirror, { ...o, view: 'front' }).pose, want === 'salamR' ? 'salamL' : 'salamR', 'без пометки зеркальный кадр перепутал бы стороны');
  } }
  const calib = ready(FRONT).calib(); for (const yaw of [-15, 0, 15]) assert.equal(P.classify(shoot({ ...POSE.sit, yaw }, FRONT, dice(6)), { aspect: 0.75, calib, salam: true }).pose, 'sit'); assert.equal(P.classify(shoot({ ...POSE.stand, yaw: 70 }, FRONT, dice(6)), { aspect: 0.75, calib, salam: true }).pose, 'stand', 'стоя салям не ищем');
  const raw = shoot({ ...POSE.salamR, yaw: 70 }, { ...FRONT, noise: 0 }); assert.ok(raw[0].x < (raw[7].x + raw[8].x) / 2, 'в обычном кадре правая сторона человека — слева');
});
test('салям сбоку: к камере — уверенно, от камеры — низкая уверенность', () => {
  for (const [cam, near, far] of [[CAMS[1][1], 'salamL', 'salamR'], [CAMS[2][1], 'salamR', 'salamL']]) for (let seed = 1; seed < 8; seed++) { const go = p => play(ready(cam), film([['sit', 2000], [p, 3000]], cam, { seed }), cam, { salam: true }), a = go(near), b = go(far), A = a.at(-1), B = b.findLast(x => x.pose === far && x.raw === far); assert.deepEqual(chain(a), ['sit', near]); assert.deepEqual(chain(b).slice(0, 2), ['sit', far]); assert.ok(b.every(x => x.pose !== near), 'сторону не путаем, хотя поза может мигать'); assert.ok(A.conf > 0.6 && !A.weak, A.conf); assert.ok(B.conf < 0.5 && B.weak && B.body.ok, B.conf); }
});

/* ── Поток кадров ── */
const RAK = [['stand', 3000], ['bow', 2500], ['stand', 2000], ['sujud', 2500], ['sit', 2000], ['sujud', 2500]];
for (const [name, cam] of CAMS) test(`поток ${name}: ракаат без ложных поз при 8, 15 и 30 кадрах`, () => {
  for (const fps of [8, 15, 30]) for (const seed of [1, 2, 3]) {
    const e = ready(cam), plan = [...RAK, ['stand', 3000], ['bow', 2000]], l = play(e, film(plan, cam, { fps, seed, noise: 1.5, drop: 0.05, spike: 0.03 }), cam), got = chain(l), at = `${fps} к/с, ${seed}: ${got}`;
    const i = got.length - 2; assert.deepEqual(got.slice(0, 6), plan.slice(0, 6).map(x => x[0]), at); assert.deepEqual(got.slice(i), ['stand', 'bow'], at); assert.ok(got.length === 8 || got.length === 9 && got[6] === 'sit', at);          // вставая с саджды, можно задержаться на коленях
    assert.ok(l.every(r => r.view === (cam.turn ? 'side' : 'front')), 'вид не прыгает');
    for (let k = 0, from = 0; k < l.length; k++) { if (!l[k].real) { from = 0; continue; } from ||= l[k].t; if (l[k].t - from > 1500) assert.equal(l[k].pose, l[k].real, at + ' t=' + l[k].t); }
  }
});
test('удержание: короткая поза не засчитывается, переключение через 0,5–0,8 с', () => {
  const e = ready(SIDE), l = play(e, film([['stand', 2000], ['lean', 100], ['stand', 1500], ['bow', 200], ['stand', 2000]], SIDE, { move: 500 }), SIDE); assert.deepEqual(chain(l), ['stand']);
  const s = play(ready(SIDE), still('stand', SIDE), SIDE), k = s.findIndex(r => r.pose === 'stand'); assert.ok(s[k].t >= 500 && s[k].t <= 850, s[k].t); assert.equal(s[k].held, 0); assert.ok(s.at(-1).held > 1800); assert.ok(s[3].ready > 0 && s[3].ready < 1); assert.equal(s[0].raw, 'stand');
  const slow = P.create({ hold: 1000, calib: e.calib() }), t = still('stand', SIDE).map(f => slow.push(f, { aspect: 1.33 }).pose).indexOf('stand'); assert.ok(still('stand', SIDE)[t].t >= 1000);
});
test('человек ушёл и вернулся; нет кадров — поза забывается', () => {
  for (const [, cam] of CAMS) { const l = play(ready(cam), film([['stand', 2000], ['gone', 2500], ['stand', 2000]], cam), cam), g = l.filter(r => r.real === 'gone'); assert.equal(g.at(-1).pose, 'none'); assert.ok(g.at(-1).body.hint); assert.equal(g[2].pose, 'stand', 'мигнувший кадр позу не сбивает'); assert.equal(l.at(-1).pose, 'stand'); assert.equal(g.at(-1).view, cam.turn ? 'side' : 'front'); }
  const e = ready(FRONT), a = still('stand', FRONT); a.forEach(f => e.push(f, { aspect: 0.75 })); assert.equal(e.push({ ...a.at(-1), t: 60000 }, { aspect: 0.75 }).pose, 'none');
});
test('стул, наклон за вещью, присед — не позы намаза', () => { for (const [name, cam] of CAMS) for (const p of ['chair', 'pick', 'squat']) for (const seed of [1, 2]) assert.deepEqual(chain(play(ready(cam), film([['stand', 2000], [p, 3000], ['stand', 2000]], cam, { seed, move: 900 }), cam)), ['stand'], name + ' ' + p); });
test('вид: сам меняется, если человек повернулся стоя; ручной — нет', () => {
  const turned = [...film([['stand', 2000]], FRONT), ...film([['stand', 3500]], { ...FRONT, turn: 90 }, { from: 2050 })], e = ready(FRONT), l = play(e, turned, FRONT); assert.equal(l[10].view, 'front'); assert.equal(l.at(-1).view, 'side'); assert.ok(l.find(r => r.view === 'side').t > 3000, 'не сразу'); assert.ok(play(ready(FRONT, 'front'), turned, FRONT).every(r => r.view === 'front'));
});
test('отступил на шаг после калибровки — позы узнаются', () => { for (const [, cam] of CAMS) for (const d of [-0.35, 0.5]) { const e = ready(cam), l = play(e, film([...RAK, ['stand', 1500]], { ...cam, d: cam.d + d }), cam); assert.deepEqual(chain(l).slice(0, 6), RAK.map(x => x[0]), JSON.stringify([cam.turn, d])); } });

/* ── Калибровка ── */
test('калибровка: стоя и пробные позы, отдельно для двух видов', () => {
  const e = ready(FRONT, 'auto', ['bow', 'sujud', 'sit']), a = e.calib(); assert.ok(a.front.stand && a.front.bow && a.front.sujud && a.front.sit && !a.side); const r = e.calibrate('stand', still('stand', SIDE), { aspect: 1.33 }); assert.equal(r.view, 'side'); assert.deepEqual(r.calib.front, a.front, 'мерка спереди цела'); assert.ok(r.calib.side.stand); assert.deepEqual(JSON.parse(JSON.stringify(r.calib)), r.calib, 'хранится как JSON');
  const again = e.calibrate('stand', still('stand', FRONT, 9), { aspect: 0.75 }); assert.deepEqual(again.calib.front.th, a.front.th, 'то же место — пробные позы в силе'); assert.deepEqual(e.calibrate('stand', still('stand', { ...FRONT, h: 1.3, d: 3.8 }, 9), { aspect: 0.75 }).calib.front.th, {}, 'телефон переставили — пробы сброшены');
});
test('пробный поклон подстраивает порог: неглубокий поклон засчитывается', () => { const low = { ...POSE.bow, trunk: 44, head: 50 }, shots = s => Array.from({ length: 40 }, (_, i) => ({ t: i * 66, pts: shoot(low, SIDE, dice(s + i)) })), o = { aspect: 1.33 }, e = ready(SIDE), one = () => P.classify(shoot(low, SIDE, dice(99)), { ...o, calib: e.calib() }); assert.notEqual(one().pose, 'bow'); assert.ok(e.calibrate('bow', shots(1), o).ok); assert.equal(one().pose, 'bow'); assert.equal(P.classify(shoot(POSE.stand, SIDE, dice(1)), { ...o, calib: e.calib() }).pose, 'stand'); assert.equal(P.classify(shoot(POSE.lean, SIDE, dice(1)), { ...o, calib: e.calib() }).pose, 'stand'); });
test('калибровка отказывает и объясняет', () => {
  const no = (cam, p = 'stand', kind = 'stand', frames) => { const e = P.create(), r = e.calibrate(kind, frames || still(p, cam), { aspect: cam.aspect }); assert.equal(r.ok, false, p); assert.match(r.why, /[а-я]{3}/i); assert.equal(e.calib(), null); return r.code; };
  assert.equal(no(FRONT, 'stand', 'stand', []), 'few'); assert.equal(no(FRONT, 'stand', 'stand', still('stand', FRONT, 1, 300)), 'few'); assert.equal(no(FRONT, 'gone'), 'none'); assert.equal(no(FRONT, 'stand', 'bow'), 'first'); assert.equal(no(FRONT, 'stand', 'прыжок'), 'kind');
  assert.equal(no({ ...SIDE, roll: 22 }), 'tilt'); assert.equal(no({ ...FRONT, d: 8 }), 'far'); assert.ok(['stand', 'pitch'].includes(no(SIDE, 'sit'))); assert.equal(no(SIDE, 'bow'), 'stand'); assert.equal(no({ ...FRONT, d: 1.5, h: 1.5, pitch: 0 }), 'feet'); assert.equal(no({ ...FRONT, d: 1, h: 0.9 }), 'close'); assert.equal(no({ ...FRONT, d: 1.7, h: 0.3 }), 'head');
  const e = ready(SIDE); for (const [k, p] of [['bow', 'stand'], ['sujud', 'sit'], ['sit', 'chair'], ['sit', 'stand']]) assert.equal(e.calibrate(k, still(p, SIDE), { aspect: 1.33 }).code, k);
  const walk = film([['stand', 300], ['sit', 300], ['stand', 300], ['sit', 300], ['stand', 300]], FRONT); assert.equal(no(FRONT, '', 'stand', walk), 'move'); assert.equal(P.create().calibrate('stand', still('stand', { ...SIDE, turn: 90, side: -1.3 }), { aspect: 1.33 }).warn, P.HINT.room);
});
test('саджда за краем кадра: не поза, а подсказка отодвинуть телефон', () => { const cam = { ...FRONT, d: 2, h: 1.1 }, r = P.classify(shoot(POSE.sujud, cam, dice(1)), { aspect: 0.75, view: 'front' }); assert.equal(r.body.hint, P.HINT.low); });
test('телефон повернули: прежняя мерка не применяется', () => { const e = ready(FRONT); assert.equal(e.push(still('stand', FRONT)[0], { aspect: 0.75 }).calibrated, true); assert.equal(e.push({ ...still('stand', { ...FRONT, aspect: 1.33 })[0], t: 50 }, { aspect: 1.33 }).calibrated, false); });

/* ── Сценарий ── */
const T = (...n) => n.map(x => ({ title: 'Текст ' + x, text: 'Слова ' + x })), rakaat = (rak, last, mid) => [{ rak, pose: 'stand', title: 'Стоя', texts: T(1, 2, 3) }, { rak, pose: 'bow', texts: T(4) }, { rak, pose: 'stand', title: 'После поклона', texts: T(5) }, { rak, pose: 'sujud', title: 'Саджда 1', texts: T(6) }, { rak, pose: 'sit', texts: T(7) }, { rak, pose: 'sujud', title: 'Саджда 2', texts: T(8) }, ...(mid || last ? [{ rak, pose: 'sit', title: 'Сидя в конце', texts: last ? T(9, 10) : T(9) }] : []), ...(last ? [{ rak, pose: 'salamR', texts: T(11) }, { rak, pose: 'salamL', texts: T(11) }] : [])];
const prayer = (n, part = 'Часть') => Array.from({ length: n }, (_, i) => rakaat(i + 1, i === n - 1, i === 1)).flat().map(s => ({ ...s, part, raks: n })), poses = s => s.filter((x, i) => !i || x.pose !== s[i - 1].pose || x.pose === 'sujud').map(x => x.pose);
const clock = (s, o = {}) => { let t = 0; const f = F.create(s, { now: () => t, ...o }); return Object.assign(f, { go: ms => { for (const end = t + ms; t < end;) { t += 100; f.tick(); } return f.state(); } }); };

test('сценарий 2, 3 и 4 ракаата: идёт только по ожидаемым позам', () => {
  for (const n of [2, 3, 4]) { const s = prayer(n), f = clock(s, { auto: false }), want = poses(s); assert.equal(f.state().pose, 'stand'); let k = 0; for (const p of want) { const a = f.see(p); assert.equal(a.i, k++, `${n}: ${p}`); f.see(p); f.see('none'); assert.equal(f.see(p).i, k - 1, 'та же поза второй раз не двигает'); } assert.equal(f.state().step.pose, 'salamL'); assert.equal(f.state().done, false); assert.equal(f.see('sit').done, true, 'повернулся обратно — конец'); assert.equal(f.state().progress, 1); }
  const s = prayer(3), f = clock(s, { auto: false }), ids = ['stand', 'bow', 'stand', 'sujud', 'sit', 'sujud', 'stand', 'bow', 'stand', 'sujud', 'sit', 'sujud', 'sit']; ids.forEach(p => f.see(p)); assert.equal(f.state().step.title, 'Сидя в конце'); assert.equal(f.state().rak, 2); assert.equal(f.state().want, 'stand'); assert.equal(f.state().salam, false); const a = f.see('stand'); assert.deepEqual([a.rak, a.raks, a.step.title], [3, 3, 'Стоя'], 'из сидения — сразу в третий ракаат');
});
test('случайные позы и «не видно» — ждём', () => { const f = clock(prayer(2), { auto: false }); assert.equal(f.see('bow').i, 0, 'не встал — рано'); assert.equal(f.state().wait, 'own'); f.see('stand'); for (const p of ['none', 'sit', 'sujud', 'salamR', 'stand', 'none']) assert.equal(f.see(p).i, 0, p); assert.equal(f.state().waiting, true); assert.equal(f.see('bow').i, 1); assert.equal(f.see('sujud').i, 1, 'через шаг не перескакиваем'); });
test('вставая со второй саджды, задержался сидя — не помеха', () => { const f = clock(prayer(2), { auto: false }); ['stand', 'bow', 'stand', 'sujud', 'sit', 'sujud', 'sit'].forEach(p => f.see(p)); assert.equal(f.state().i, 5); assert.deepEqual([f.see('stand').i, f.state().rak], [6, 2]); });
test('тексты листаются сами с темпом, следующая поза переводит с любого', () => {
  const f = clock(prayer(2)); f.see('none'); assert.equal(f.go(20000).j, 0, 'тела нет — время стоит'); f.see('stand'); assert.equal(f.go(3400).j, 0); assert.equal(f.go(200).j, 1); f.see('none'); assert.equal(f.go(9000).j, 1); f.see('stand'); assert.equal(f.state().wait, 'timer'); assert.equal(f.see('bow').i, 1, 'со второго текста из трёх'); const g = clock(prayer(2), { pace: 2 }); g.see('stand'); assert.equal(g.go(1900).j, 1); g.set({ auto: false }); assert.equal(g.go(20000).j, 1); assert.equal(g.state().waiting, true); g.set({ auto: true }); assert.equal(g.go(30000).j, 2); assert.equal(g.state().i, 0, 'последний текст ждёт поклона'); assert.equal(g.state().wait, 'pose');
  assert.ok(F.time({ tr: 'а'.repeat(200), ru: 'б'.repeat(900) }) < 25000); assert.ok(F.time({ text: 'а'.repeat(200) }) > F.time({ text: 'а' })); assert.equal(F.time({ sec: 8 }, 2), 4000);
});
test('витр: ещё один шаг стоя перед поклоном листается таймером или кнопкой', () => {
  const s = prayer(3), k = s.findLastIndex(x => x.title === 'Стоя'); s.splice(k + 1, 0, { rak: 3, pose: 'stand', title: 'Дополнительно', texts: T(20), part: 'Часть', raks: 3 }); const at = () => { const f = clock(s, { auto: false }); while (f.state().i < k) f.next(); f.see('stand'); return f; };
  let f = at(); assert.equal(f.state().want, 'bow'); f.next(); f.next(); assert.equal(f.next().step.title, 'Дополнительно'); assert.equal(f.state().entered, true); assert.equal(f.see('bow').i, k + 2); f = at(); f.set({ auto: true }); assert.equal(f.go(11500).step.title, 'Дополнительно'); assert.equal(f.go(30000).i, k + 1, 'дальше — только поклон'); assert.equal(f.see('bow').step.pose, 'bow'); assert.equal(at().see('bow').i, k + 2, 'поклон раньше времени переводит и отсюда');
});
test('две саджды подряд без сидения в сценарии — разные', () => { const f = clock(['stand', 'sujud', 'sujud', 'stand'].map(pose => ({ rak: 1, pose, texts: T(1) }))); f.see('stand'); f.see('sujud'); assert.equal(f.go(30000).i, 1, 'таймером не листается'); f.see('none'); f.see('sujud'); assert.equal(f.state().i, 1, 'мигание — не подъём'); f.see('sit'); assert.equal(f.state().i, 1); assert.equal(f.see('sujud').i, 2); assert.equal(f.see('sujud').i, 2); assert.equal(f.see('stand').i, 3); });
test('части подряд: после саляма — следующая часть, шаг без позы ждёт кнопки', () => {
  const data = { parts: { a: { name: 'А', raks: 2, steps: prayer(2).map(({ part, raks, ...s }) => s) }, h: { name: 'Слушаем', steps: [{ pose: null, title: 'Слушаем', texts: T(1, 2) }] }, b: { name: 'Б', raks: 2, steps: prayer(2) } }, modes: [{ id: 'all', parts: ['a', 'h', 'b'] }], prayers: [{ id: 'two', parts: ['a', 'b'] }] }; const s = F.steps(data, 'all'), w = poses(prayer(2)); assert.equal(s.length, 31); assert.deepEqual([s[0].part, s[15].part, s[16].part, s[16].raks], ['А', 'Слушаем', 'Б', 2]); assert.deepEqual(F.steps(data, 'нет'), []);
  const f = clock(s); w.forEach(p => f.see(p)); assert.equal(f.state().i, 14); assert.equal(f.state().want, null); f.see('sit'); assert.equal(f.state().done, false); f.see('salamL'); assert.equal(f.go(4000).i, 15, 'салям дочитан — шаг без позы'); for (const p of ['sit', 'stand', 'bow', 'none', 'stand']) assert.equal(f.see(p).i, 15); assert.equal(f.go(60000).j, 1); assert.equal(f.state().wait, 'button'); assert.equal(f.next().i, 16); assert.equal(f.see('stand').entered, true); assert.equal(f.see('bow').part, 'Б');
  const g = clock(F.steps({ parts: data.parts, prayers: data.prayers }, 'two')); w.forEach(p => g.see(p)); for (const p of ['sit', 'none', 'sujud', 'sit']) g.see(p); g.go(90000); assert.equal(g.state().i, 14, 'в промежутке ждём, пока встанет'); const n = g.see('stand'); assert.deepEqual([n.part, n.rak, n.entered], ['Б', 1, true]);
});
test('кнопки: назад не отскакивает вперёд, вперёд, пауза, ракаат сначала', () => {
  const s = prayer(2), f = clock(s, { auto: false }), why = [], off = f.on((st, w) => why.push(w)); ['stand', 'bow', 'stand', 'sujud', 'sit', 'sujud'].forEach(p => f.see(p)); assert.equal(f.prev().step.pose, 'sit'); for (let i = 0; i < 20; i++) f.see('sujud'); assert.equal(f.state().i, 4, 'человек ещё в саджде — стоим'); f.see('sit'); assert.equal(f.see('sujud').i, 5);
  f.see('stand'); assert.equal(f.state().i, 6); f.next(); f.next(); assert.deepEqual([f.state().i, f.state().j], [6, 2]); assert.equal(f.next().i, 7); for (let i = 0; i < 5; i++) assert.equal(f.see('stand').i, 7, 'нажал «вперёд» стоя — поза после поклона не засчитана'); assert.equal(f.see('bow').entered, true); assert.equal(f.see('stand').i, 8); assert.deepEqual([f.prev().i, f.prev().i, f.state().j], [7, 6, 2], 'назад — к последнему тексту'); f.see('stand'); f.see('bow');
  f.pause(true); assert.equal(f.see('stand').i, 7); assert.equal(f.state().paused, true); f.pause(false); assert.equal(f.see('stand').i, 8); const r = f.rakaat(); assert.deepEqual([r.i, r.j, r.rak], [6, 0, 2]); assert.equal(f.see('sujud').i, 6); assert.ok(['step', 'text', 'enter', 'pause'].every(x => why.includes(x))); off(); const n = why.length; f.next(); assert.equal(why.length, n);
  while (!f.state().done) f.next(); assert.equal(f.next().done, true); assert.equal(f.prev().done, false); assert.equal(f.state().step.pose, 'salamL'); while (f.state().i || f.state().j) f.prev(); assert.equal(f.prev().i, 0);
});
test('пауза останавливает время; без камеры листается по времени до конца позы; пустой сценарий', () => { const f = clock(prayer(2)); f.go(3000); f.pause(true); assert.equal(f.go(60000).j, 0); f.pause(false); assert.equal(f.go(400).j, 0); assert.equal(f.go(300).j, 1); assert.equal(f.go(90000).i, 0, 'следующую позу — кнопкой'); const e = F.create([]); assert.equal(e.state().done, true); e.see('stand'); e.next(); e.prev(); e.rakaat(); e.tick(1); });

/* ── Всё вместе ── */
for (const n of [2, 3, 4]) test(`намаз целиком, ${n} ракаата: от кадров до конца сценария`, () => {
  for (const [name, cam] of CAMS) for (const fps of [8, 24]) {
    const s = prayer(n), plan = poses(s).map(p => [p, p === 'stand' ? 3500 : 2800]), f = clock(s), e = ready(cam), log = [], frames = film([['gone', 1000], ...plan, ['sit', 2500]], cam, { fps, seed: n, noise: 1.3, drop: 0.04, spike: 0.02 }); let real = '', last = 0;
    for (const fr of frames) { const st = f.state(), r = e.push(fr, { aspect: cam.aspect, salam: st.salam }), a = f.see(r.pose); f.go(Math.round((fr.t - last) / 100) * 100); last = Math.round(fr.t / 100) * 100; if (a.entered && log.at(-1) !== a.i) log.push(a.i); if (fr.real && fr.real !== 'gone') real = fr.real; }
    assert.equal(f.state().done, true, `${name}, ${fps} к/с: остановился на ${f.state().i} (${f.state().step?.pose}), человек: ${real}`); assert.deepEqual(log, s.map((_, i) => i), name);
  }
});
test('случайные люди и места телефона: никто не уходит вперёд раньше времени, почти все доходят до конца', () => {
  for (const [view, need] of [['front', 14], ['side', 13]]) { let ok = 0; for (let n = 1; n <= 15; n++) {
    const q = dice(n * 77), u = (a, b) => a + (b - a) * q.u(), h = u(0.1, 1.3), cam = { H: u(1.5, 1.92), d: u(2.7, 3.6), h, pitch: (h - 0.7) * 14, roll: u(-6, 6), ...(view === 'front' ? { turn: u(-25, 25), aspect: 0.75 } : { turn: n % 2 ? u(70, 110) : -u(70, 110), aspect: 1.33, side: n % 2 ? 0.45 : -0.45 }), noise: u(1, 2) }, s = prayer(2), e = ready(cam), f = clock(s, { auto: false }); let real = -1, was = '';
    for (const fr of film([...poses(s).map(p => [p, u(1800, 3200)]), ['sit', 2000]], { ...cam, d: cam.d + u(-0.25, 0.25) }, { fps: u(8, 30), seed: n, move: u(900, 1800), drop: 0.05, spike: 0.03 })) { if (fr.real && fr.real !== was) real++; was = fr.real; f.see(e.push(fr, { aspect: cam.aspect, salam: f.state().salam }).pose); assert.ok(f.state().i <= real + 1, `${view} ${n}: раньше времени`); }
    if (f.state().done) ok++;
  } assert.ok(ok >= need, `${view}: дошли ${ok} из 15`); }
});
test('посторонние движения посреди намаза сценарий не сбивают', () => { for (const [name, cam] of CAMS) { const f = clock(prayer(2), { auto: false }), e = ready(cam); for (const fr of film([['stand', 2500], ['pick', 2000], ['stand', 1500], ['chair', 3000], ['stand', 1500], ['gone', 3000], ['stand', 2000]], cam)) f.see(e.push(fr, { aspect: cam.aspect }).pose); assert.equal(f.state().i, 0, name); } });

/* ── Запись точек ── */
test('запись: только точки, туда и обратно, те же позы при проигрывании', async () => {
  const cam = SIDE, frames = film([...RAK, ['gone', 1000]], cam), e = ready(cam), calib = e.calib(), r = R.create(); assert.equal(r.push(frames[0]), false, 'запись не идёт'); r.start({ aspect: 1.33, calib }); frames.forEach((f, i) => { if (i === 5) r.mark('stand'); r.push({ ...f, t: f.t + 5000, video: 'нельзя' }); }); assert.equal(r.stop().frames, frames.length); const text = r.export(); assert.doesNotMatch(text, /video|нельзя|data:/); assert.ok(text.length / frames.length < 900, 'меньше килобайта на кадр');
  const rec = r.import(text); assert.equal(rec.v, 1); assert.deepEqual(rec.calib, JSON.parse(JSON.stringify(calib))); assert.equal(rec.frames[0].t, 0); assert.deepEqual(rec.marks.map(m => m[1]), ['stand']); const a = [], b = [], x = P.create({ calib: rec.calib }); let end = 0, mark = ''; R.play(rec, (f, o) => { a.push(x.push(f, { aspect: o.aspect }).pose); mark = o.mark; }, 0, () => end++); frames.forEach(f => b.push(e.push(f, { aspect: 1.33 }).pose)); assert.deepEqual(a, b); assert.equal(end, 1); assert.equal(mark, 'stand');
  const few = { ...rec, frames: rec.frames.slice(0, 12) }; let n = 0; await new Promise(ok => R.play(few, () => n++, 50, ok)); assert.equal(n, 12); n = 0; const p = R.play(few, () => { if (++n === 3) p.stop(); }, 50); await new Promise(ok => setTimeout(ok, 80)); assert.equal(n, 3); n = 0; const q = R.play(few, () => { if (++n === 3) q.pause(true); }, 50); await new Promise(ok => setTimeout(ok, 60)); assert.equal(n, 3); q.pause(false); await new Promise(ok => setTimeout(ok, 120)); assert.equal(n, 12);
});
test('запись: чужой и испорченный файл — понятная ошибка', () => { const ok = { kind: 'namaz-points', v: 1, aspect: 1, frames: [[0, []]] }; assert.equal(R.read(JSON.stringify(ok)).frames.length, 1); for (const x of ['', '{', 'null', '[]', JSON.stringify({ ...ok, kind: 'x' }), JSON.stringify({ ...ok, v: 2 }), JSON.stringify({ ...ok, aspect: 0 }), JSON.stringify({ ...ok, frames: [[0, [1, 2]]] }), JSON.stringify({ ...ok, frames: [[5, []], [1, []]] }), JSON.stringify({ ...ok, frames: [[0, Array(132).fill('<b>')]] })]) assert.throws(() => R.read(x), /запис|Запис/i, x); const c = R.read(JSON.stringify({ ...ok, calib: { front: { stand: { T: 1, bad: '<img>' } } }, marks: [[0, '<b>'], [0, 'bow']] })); assert.deepEqual(c.calib, { front: { stand: { T: 1 } } }); assert.deepEqual(c.marks, [[0, 'bow']]); });
