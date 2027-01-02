'use strict';
/* Настройки и отметки. namaz_* уходит в облачные сохранения; камера и мерки тела остаются только на этом устройстве. */
const KEY_SET = 'namaz_set', KEY_LEARN = 'namaz_learned', KEY_DEV = 'kuapp_device_namaz';
const PACES = [0.6, 0.8, 1, 1.3, 1.7];      // во сколько раз быстрее обычного листать тексты
const Store = (() => {
  const read = k => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const one = (v, list, def) => list.includes(v) ? v : def, flags = (v, def) => { const o = {}; for (const k of ['ar', 'tr', 'ru']) o[k] = typeof v?.[k] === 'boolean' ? v[k] : def[k]; return Object.values(o).some(Boolean) ? o : { ...def }; };
  const s = read(KEY_SET), d = read(KEY_DEV), learned = read(KEY_LEARN);
  const set = {
    pace: one(s.pace, PACES, 1), auto: s.auto !== false, sound: s.sound !== false, trial: s.trial === true, told: s.told === true, size: one(s.size, [0, 1, 2, 3, 4], 1),
    read: flags(s.read, { ar: true, tr: true, ru: true }), les: flags(s.les, { ar: false, tr: true, ru: false }), suras: Array.isArray(s.suras) ? s.suras.slice(0, 4).map(n => n | 0) : []
  };
  const calib = d.calib && typeof d.calib === 'object' ? d.calib : {};
  const dev = { view: one(d.view, ['auto', 'front', 'side'], 'auto'), model: one(d.model, ['lite', 'full'], 'lite'), cam: one(d.cam, ['user', 'environment'], 'user'), eye: d.eye !== false, debug: d.debug === true, chip: one(d.chip, ['', 'CPU'], ''), calib };
  return {
    set, dev, learned,
    save() { write(KEY_SET, set); }, keep() { write(KEY_DEV, dev); },
    learn(n, on) { if (on) learned[n] = 1; else delete learned[n]; write(KEY_LEARN, learned); }
  };
})();
