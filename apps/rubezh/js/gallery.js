'use strict';
/* Картинки оружия для меню и боя. Рисует та же видеокарта, что и бой: кадр оружия снимается с холста игры и сразу закрашивается боем,
 * поэтому второго 3D-холста нет. photo — подробная картинка для меню, icon — белый силуэт для надписей в бою. */
const Gallery = class {
  constructor() {
    this.done = new Map(); this.queue = []; this.view = null; this.scene = null; this.turn = 0; this.spin = 0; this.held = null; this.model = null; this.key = ''; this.onReady = () => {};
  }
  attach(view) {
    if (this.view === view) return;
    this.view = view; this.model = null; this.key = '';
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(24, 2, 0.05, 20);
    this.sun = new THREE.DirectionalLight(0xfff2e0, 3.4); this.sun.position.set(2, 4, 3);
    this.rim = new THREE.HemisphereLight(0xdfe8ff, 0x6a6058, 2.6);
    this.scene.add(this.sun, this.rim); this.stand = new THREE.Group(); this.stand.position.y = 30; this.scene.add(this.stand);      // выше крыш: рассеянный свет карты там полный
  }
  url(id, att = 'none', kind = 'photo') {
    const key = kind + id + att;
    if (!this.done.has(key)) { this.done.set(key, ''); this.queue.push([key, id, att, kind]); }
    return this.done.get(key);
  }
  /* Размеры модели по вершинам; у одной и той же модели считаются один раз */
  box(group) {
    if (group.userData.box) return group.userData.box;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    group.traverse((m) => { const P = m.geometry?.attributes.position; if (P) for (let i = 0; i < P.count; i++) for (let k = 0; k < 3; k++) { const v = k ? (k > 1 ? P.getZ(i) : P.getY(i)) : P.getX(i); if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } });
    return (group.userData.box = { c: new THREE.Vector3(...lo.map((v, k) => (v + hi[k]) / 2)), s: new THREE.Vector3(...lo.map((v, k) => hi[k] - v)) });
  }
  /* Один кадр оружия в левый нижний угол холста */
  shoot(w, h, back) {
    const T = this.view.three, r = T.getPixelRatio(), old = Light.U.uEye.value.clone(), mapping = T.toneMappingExposure;
    this.scene.environment = this.view.sky?.env ?? null; this.scene.environmentIntensity = 0.75;
    Light.U.uEye.value.copy(this.camera.position); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    T.setRenderTarget(null); T.toneMappingExposure = 1.05; T.setViewport(0, 0, w / r, h / r); T.setScissor(0, 0, w / r, h / r); T.setScissorTest(true); T.autoClear = true; T.setClearColor(back, 1); T.render(this.scene, this.camera);
    T.setScissorTest(false); T.setClearColor(0, 1); T.toneMappingExposure = mapping; Light.U.uEye.value.copy(old);
    const s = T.domElement; T.setViewport(0, 0, s.width / r, s.height / r);
  }
  grab(w, h) {
    const c = document.createElement('canvas'), s = this.view.three.domElement; c.width = w; c.height = h;
    c.getContext('2d', { willReadFrequently: true }).drawImage(s, 0, s.height - h, w, h, 0, 0, w, h);
    return c;
  }
  frameAt(group, angle, tilt, w, h, fill = 0.92) {
    const { c, s } = this.box(group), half = Math.tan((this.camera.fov * Math.PI) / 360), far = Math.max((Math.max(s.z, 0.34) / 2 + s.x / 2) / (half * (w / h)), s.y / 2 / half) / fill + s.x / 2;
    group.position.copy(c).negate();
    this.stand.rotation.set(0, 0, 0); this.camera.position.set(Math.cos(tilt) * Math.cos(angle) * far, 30 + Math.sin(tilt) * far, Math.cos(tilt) * Math.sin(angle) * far); this.camera.lookAt(0, 30, 0); this.camera.updateMatrixWorld();
  }
  /* Фон прозрачный: снимаем на чёрном и на белом, разница и есть прозрачность */
  picture(id, att, kind) {
    const s = this.view.three.domElement, w = Math.min(kind === 'icon' ? 192 : 384, s.width), h = Math.min(kind === 'icon' ? 64 : 150, s.height);
    const far = kind === 'icon' ? Guns.gunFar(id, att) : null, g = far ? null : Guns.gun(id, att), group = far ? new THREE.Group().add(new THREE.Mesh(far.geo, Guns.material())) : g.group;
    this.stand.add(group); this.frameAt(group, 0, 0.05, w, h); this.stand.updateMatrixWorld(true);
    const shot = (back) => { this.shoot(w, h, back); return this.grab(w, h); }, dark = shot(0x000000), light = shot(0xffffff);
    const A = dark.getContext('2d'), a = A.getImageData(0, 0, w, h), b = light.getContext('2d').getImageData(0, 0, w, h).data, d = a.data;
    for (let i = 0; i < d.length; i += 4) {
      const k = clamp(1 - (b[i + 1] - d[i + 1]) / 255, 0, 1);
      for (let j = 0; j < 3; j++) d[i + j] = kind === 'icon' ? 255 : k > 0.02 ? Math.min(255, d[i + j] / k) : 0;
      d[i + 3] = k * 255;
    }
    A.putImageData(a, 0, 0); this.stand.remove(group); g?.dispose();
    return dark.toDataURL('image/png');
  }
  /** Одна картинка за кадр: меню и бой не дёргаются. Сразу после вызова нужно нарисовать бой заново. */
  work() {
    if (!this.view?.map || !this.queue.length) return false;
    const [key, id, att, kind] = this.queue.shift();
    this.done.set(key, this.picture(id, att, kind)); this.onReady(id, att, kind);
    return true;
  }
  /** Крупная модель на экране снаряжения: вращается сама, пальцем или мышью. */
  big(canvas, id, att, dt) {
    if (!this.view?.map || !canvas) return false;
    const key = id + att, s = this.view.three.domElement, k = Math.min(2, devicePixelRatio || 1), w = Math.min(s.width, Math.round(canvas.clientWidth * k)), h = Math.min(s.height, Math.round(canvas.clientHeight * k));
    if (w < 8 || h < 8) return false;
    if (this.key !== key) { this.drop(); this.key = key; this.model = Guns.gun(id, att); }
    const g = this.model.group; this.stand.add(g);
    if (!this.held) this.turn += dt * 0.35;
    this.frameAt(g, Math.sin(this.turn) * 0.75 + this.spin, 0.14, w, h, 0.86); this.stand.updateMatrixWorld(true);
    this.shoot(w, h, 0x191c20); this.stand.remove(g);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    canvas.getContext('2d').drawImage(s, 0, s.height - h, w, h, 0, 0, w, h); canvas.dataset.shown = key;
    return true;
  }
  drop() { this.model?.dispose(); this.model = null; this.key = ''; }
  drag(canvas) {
    canvas.onpointerdown = (e) => { this.held = e.clientX; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = (e) => { if (this.held === null) return; this.spin += (e.clientX - this.held) * 0.012; this.held = e.clientX; };
    canvas.onpointerup = canvas.onpointercancel = () => { this.held = null; };
  }
};
