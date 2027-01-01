'use strict';
/* «Рубеж»: надписи и радар в бою, меню, кнопки на экране телефона, обучение. */
const el = (e, t, n = 'div') => {
  let r = document.createElement(n);
  return ((r.className = e), t.appendChild(r), r);
};
const NADE_NAMES = { frag: 'Осколочная', smoke: 'Дымовая', flash: 'Световая' };
const esc = (e) => e.replace(/[&<>"']/g, (e) => `&#${e.charCodeAt(0)};`);
const weaponName = (e) => (e === 'knife' ? 'нож' : e === 'frag' ? 'граната' : e === 'fall' ? 'падение' : weaponInfo(e).name);
const CLASS_NAMES = { rifle: 'Автоматы и винтовки', smg: 'Пистолеты-пулемёты', lmg: 'Пулемёты', shotgun: 'Дробовики', sniper: 'Снайперские', pistol: 'Пистолеты' };
const gallery = new Gallery();
// Картинка оружия; пока не нарисована — пустое место того же размера, потом подставится сама
const gunPic = (id, att = 'none', kind = 'photo') => { const u = gallery.url(id, att, kind); return `<img class="gun-${kind}" alt="" data-pic="${kind}${id}${att}"${u ? ` src="${u}"` : ''}>`; };
gallery.onReady = (id, att, kind) => document.querySelectorAll(`[data-pic="${kind}${id}${att}"]`).forEach((e) => (e.src = gallery.url(id, att, kind)));
const gunIcon = (w, att) => (WEAPON_BY_ID.has(w) ? gunPic(w, att, 'icon') : '');
const Hud = class {
  root;
  settings;
  cross;
  hit;
  scope;
  compass;
  score;
  points;
  radar;
  feed;
  hp;
  hpBar;
  stBar;
  ammo;
  msg;
  prompt;
  progress;
  popup;
  dmg;
  hint;
  board;
  tutorial;
  hitT = 0;
  msgT = 0;
  popT = 0;
  dirs = [];
  feedItems = [];
  blips = new Map();
  radarTimer = 0;
  scoreboardHeld = false;
  last = new Map();
  // Разметку меняем, только когда текст другой: браузер не пересчитывает то, что не изменилось
  html(e, t) {
    this.last.get(e) !== t && (this.last.set(e, t), (e.innerHTML = t));
  }
  constructor(e, t) {
    ((this.root = e), (this.settings = t), (e.innerHTML = ''), (this.scope = el('scope hidden', e)), el('', this.scope, 'span'), (this.cross = el('cross', e)));
    for (let e = 0; e < 4; e++) el('', this.cross, 'i');
    (el('', this.cross, 'b'), (this.hit = el('hitmark', e)), (this.dmg = el('dmg', e)), (this.compass = el('compass', e)));
    for (let e of ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ']) el('', this.compass, 'span').textContent = e;
    ((this.score = el('score', e)), (this.points = el('points', e)), (this.radar = el('radar', e, 'canvas')), (this.radar.width = this.radar.height = 150), (this.feed = el('feed', e)));
    let n = el('vitals', e);
    ((this.hp = el('hp', n)),
      (this.hpBar = el('', el('bar', n), 'i')),
      (this.stBar = el('', el('bar stam', n), 'i')),
      (this.ammo = el('ammo', e)),
      (this.msg = el('center-msg', e)),
      (this.popup = el('popup', e)),
      (this.prompt = el('prompt', e)),
      (this.progress = el('progress hidden', e)),
      el('', this.progress, 'i'),
      (this.hint = el('hint hidden', e)),
      (this.tutorial = el('tutorial hidden', e)),
      (this.board = el('board hidden', e)),
      (this.replay = el('replay hidden', e)));
  }
  /** Повтор убийства: n — что показываем, null — повтор кончился. */
  setReplay(n, touch) {
    (this.root.classList.toggle('replaying', !!n), this.replay.classList.toggle('hidden', !n));
    if (!n) return;
    const how = [n.head && 'в голову', n.wall && 'через стену', n.far >= 1 && `${Math.round(n.far)} м`].filter(Boolean).join(' · ');
    this.replay.innerHTML = `<div class="top"><b>Повтор</b><span>Глазами бойца <em class="foe">${esc(n.name)}</em></span></div>
      <div class="low"><div class="with">${gunIcon(n.weapon)}<span><b>${esc(weaponName(n.weapon))}</b>${how ? `<small>${how}</small>` : ''}</span></div>
      <small class="skip">${touch ? 'Коснитесь экрана' : 'Пробел или щелчок'} — пропустить</small></div>`;
  }
  message(e, t = 3) {
    ((this.msg.textContent = e), (this.msgT = t));
  }
  onEvents(e, t, n) {
    for (let r of e)
      if (r.e === 'hit')
        (r.a === n.id && r.v !== n.id && ((this.hit.className = 'hitmark' + (r.head ? ' head' : '')), (this.hitT = 0.18)),
          r.v === n.id && this.dirs.push({ el: el('', this.dmg, 'i'), from: r.from, t: 1.4 }));
      else if (r.e === 'kill') {
        let e = t.actor(r.a),
          i = t.actor(r.v);
        if (!e || !i) continue;
        let a = (e) => (e.id === n.id ? 'self' : t.teamMode && e.team === n.team ? 'ally' : 'foe'),
          o = el('', this.feed);
        for (
          o.innerHTML =
            e.id === i.id
              ? `<span class="${a(i)}">${esc(i.name)}</span><em>выбыл</em>`
              : `<span class="${a(e)}">${esc(e.name)}</span><em>${gunIcon(r.w)}${esc(weaponName(r.w))}${r.wall ? ' · <b class="wall">через стену</b>' : ''}${r.head ? ' · в голову' : ''}</em><span class="${a(i)}">${esc(i.name)}</span>`,
            this.feedItems.push({ el: o, t: 6 });
          this.feedItems.length > 5;
        )
          this.feedItems.shift().el.remove();
        (r.a === n.id &&
          r.v !== n.id &&
          ((this.hit.className = 'hitmark kill'), (this.hitT = 0.35), (this.popup.textContent = `${r.head ? 'Точно в голову +125' : 'Устранение +100'}${r.wall ? ' · через стену' : ''} · ${i.name}`), (this.popT = 1.8)),
          r.v === n.id && r.a !== n.id && this.message(`Вас устранил ${e.name} (${weaponName(r.w)})`, 3));
      } else if (r.e === 'msg') this.message(r.text);
      else if (r.e === 'shot') {
        let e = t.actor(r.a);
        e && e.team !== n.team && r.att !== 'suppressor' && this.blips.set(e.id, 1.5);
      }
  }
  update(e, t, n, r, a, cam = null) {
    let o = t.weapons[t.cur];
    if (!o) return;
    let s = weaponStats(o.id, o.att),
      q = cam ? weaponStats(cam.weapons[cam.cur].id, cam.weapons[cam.cur].att) : s,
      c = q.zoom >= 2.5 && (cam ? cam.ads > 0.92 : t.ads > 0.92 && t.alive);
    this.scope.classList.toggle('hidden', !c);
    let v0 = cam ?? t,                                                 // чьими глазами смотрим
      l = Math.hypot(v0.vel.x, v0.vel.z),
      u = q.spreadHip * (1 + Math.min(l / 5, 1) * 0.8 + (v0.onGround ? 0 : 2)) + v0.bloom,
      d = 3 + (Math.tan(u) / Math.tan((r * Math.PI) / 360)) * (window.innerHeight / 2),
      f = this.cross.children;
    ((f[0].style.top = `${-d - 9}px`), (f[1].style.top = `${d}px`), (f[2].style.left = `${-d - 9}px`), (f[3].style.left = `${d}px`));
    for (let e = 0; e < 4; e++) f[e].style.opacity = String(v0.ads > 0.4 || v0.sprinting ? 0 : 1);
    ((f[4].style.opacity = v0.ads > 0.4 ? '0' : '1'),
      this.cross.classList.toggle('foe', a && !cam),
      (this.cross.style.display = t.alive || (cam && !c) ? '' : 'none'),
      (this.hitT -= n),
      (this.hit.style.opacity = this.hitT > 0 ? '1' : '0'));
    let p = this.compassWidth ||= this.compass.clientWidth;      // ширину не спрашиваем каждый кадр: это заставляет браузер пересчитывать страницу
    Array.from(this.compass.children).forEach((e, n) => {
      let r = wrapAngle((-n * Math.PI) / 4 - t.yaw),
        i = e;
      ((i.style.left = `${p / 2 - (r / 1.4) * (p / 2)}px`), (i.style.opacity = Math.abs(r) < 1.4 ? '1' : '0'));
    });
    let h = e.cfg.mode,
      _ = Math.max(0, Math.ceil(e.timeLeft)),
      v = `${Math.floor(_ / 60)}:${String(_ % 60).padStart(2, '0')}`;
    if (h === 'ffa') {
      let n = Math.max(0, ...e.actors.filter((e) => e.id !== t.id).map((e) => e.kills));
      this.html(this.score, `<span class="ally">${t.kills}</span><time>${v} · до ${MODES.ffa.limit}</time><span class="foe">${n}</span>`);
    } else {
      let n = e.bomb.state === 'planted' ? `ЗАРЯД ${Math.ceil(e.bomb.timer)}` : v;
      this.html(this.score, `<span class="ally">${Math.floor(e.scores[t.team])}</span><time>${n} · до ${MODES[h].limit}</time><span class="foe">${Math.floor(e.scores[1 - t.team])}</span>`);
    }
    (this.html(this.points, h === 'dom' ? e.points.map((e) => `<i class="${e.owner < 0 ? '' : e.owner === t.team ? 'ally' : 'foe'}"><u style="height:${Math.round(e.progress * 100)}%"></u>${e.name}</i>`).join('') : ''),
      this.html(this.hp, String(Math.max(0, Math.ceil(t.health)))),
      (this.hpBar.style.width = `${Math.max(0, t.health)}%`),
      (this.stBar.style.width = `${(t.stamina / 5) * 100}%`));
    let y = o.mag <= s.mag * 0.25,
      b = NADES[t.nadeSel];
    (this.html(this.ammo, `<div class="wname">${gunIcon(o.id, o.att)}${esc(s.name)}</div><div class="num ${y ? 'low' : ''}">${o.mag}<small>${o.reserve}</small></div><div class="nades">${NADE_NAMES[b]}: <b>${t.nades[b]}</b></div>`),
      (this.msgT -= n),
      this.msgT <= 0 && (this.msg.textContent = ''),
      (this.popT -= n),
      (this.popup.style.opacity = String(Math.min(1, Math.max(0, this.popT * 2)))));
    for (let e of this.dirs) {
      e.t -= n;
      let r = anglesOf(sub(e.from, t.pos)).yaw;
      ((e.el.style.transform = `rotate(${-wrapAngle(r - t.yaw)}rad)`), (e.el.style.opacity = String(Math.min(1, e.t))), e.t <= 0 && e.el.remove());
    }
    this.dirs = this.dirs.filter((e) => e.t > 0);
    for (let e of this.feedItems) (e.t -= n) <= 0 && e.el.remove();
    this.feedItems = this.feedItems.filter((e) => e.t > 0);
    let x = '',
      S = keyLabel(this.settings.keys.use),
      C = false;
    if (h === 'bomb' && t.alive) {
      let n = e.bomb,
        r = e.map.sites.find((e) => Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z) < 3.5);
      (n.carrier === t.id && (x = r ? `Удерживайте [${S}] — заложить заряд` : 'Заряд у вас: несите на точку А или Б'),
        n.state === 'planted' && t.team !== e.attackers && Math.hypot(t.pos.x - n.pos.x, t.pos.z - n.pos.z) < 2 && (x = `Удерживайте [${S}] — обезвредить`),
        (C = n.action > 0 && n.actor === t.id),
        (this.progress.firstChild.style.width = `${n.action * 100}%`));
    }
    (this.progress.classList.toggle('hidden', !C),
      t.alive || (x = h === 'bomb' ? 'Вы выбыли до конца раунда' : `Возрождение через ${Math.max(0, t.respawnIn).toFixed(1)} с`),
      this.html(this.prompt, x));
    let w = '';
    (this.settings.hints &&
      t.alive &&
      (o.mag === 0 && o.reserve === 0
        ? (w = `Патроны кончились — смените оружие [${keyLabel(this.settings.keys.switch)}]`)
        : y && t.reloading <= 0 && o.reserve > 0
          ? (w = `Мало патронов — [${keyLabel(this.settings.keys.reload)}] перезарядка`)
          : t.health < 40 && (w = 'Ранение: уйдите в укрытие, здоровье восстановится')),
      this.html(this.hint, w),
      this.hint.classList.toggle('hidden', !w));
    for (let [e, t] of this.blips) t - n <= 0 ? this.blips.delete(e) : this.blips.set(e, t - n);
    ((this.radarTimer -= n) <= 0 && ((this.radarTimer = 0.05), this.drawRadar(e, t)),
      this.board.classList.toggle('hidden', !this.scoreboardHeld),
      this.scoreboardHeld && (this.board.innerHTML = boardHtml(e, t)));
  }
  // План карты рисуется один раз, радар только поворачивает готовую картинку
  plan(e) {
    if (this.planOf === e) return this.planImage;
    let t = document.createElement('canvas'),
      n = t.getContext('2d'),
      r = 5;
    ((t.width = (e.half.x * 2 + 4) * r), (t.height = (e.half.z * 2 + 4) * r), n.scale(r, r), n.translate(e.half.x + 2, e.half.z + 2), (n.fillStyle = 'rgba(206,216,196,.34)'));
    for (let t of e.boxes) !t.solid || t.max.y < 1 || t.min.y > 2 || n.fillRect(t.min.x, t.min.z, t.max.x - t.min.x, t.max.z - t.min.z);
    return ((this.planOf = e), (this.planImage = t));
  }
  drawRadar(e, t) {
    let n = this.radar.getContext('2d'),
      r = 75 / 26;
    (n.clearRect(0, 0, 150, 150),
      n.save(),
      n.beginPath(),
      n.arc(75, 75, 74, 0, 7),
      n.clip(),
      n.translate(75, 75),
      n.rotate(t.yaw),
      n.scale(r, r),
      n.translate(-t.pos.x, -t.pos.z),
      n.drawImage(this.plan(e.map), -e.map.half.x - 2, -e.map.half.z - 2, e.map.half.x * 2 + 4, e.map.half.z * 2 + 4));
    ((n.font = 'bold 3px sans-serif'), (n.textAlign = 'center'));
    let i = e.cfg.mode === 'dom' ? e.points : e.cfg.mode === 'bomb' ? e.map.sites : [];
    for (let e of i) (n.save(), n.translate(e.pos.x, e.pos.z), n.rotate(-t.yaw), (n.fillStyle = '#ffb23e'), n.fillText(e.name, 0, 1), n.restore());
    for (let r of e.actors) {
      if (!r.alive || r.id === t.id) continue;
      let i = e.teamMode && r.team === t.team;
      (i || this.blips.has(r.id)) && ((n.fillStyle = i ? '#59b4ff' : '#ff6248'), n.beginPath(), n.arc(r.pos.x, r.pos.z, 1, 0, 7), n.fill());
    }
    (n.restore(), (n.fillStyle = '#ffb23e'), n.beginPath(), n.moveTo(75, 68), n.lineTo(80, 80), n.lineTo(70, 80), n.fill());
  }
};
function boardHtml(e, t) {
  return `<table><thead><tr><th>Боец</th><th>Очки</th><th>Устр.</th><th>Гибели</th></tr></thead><tbody>${[...e.actors]
    .sort((e, t) => t.score - e.score || t.kills - e.kills)
    .map(
      (n) =>
        `<tr class="${n.id === t.id ? 'me' : ''}"><td class="${n.id === t.id ? 'self' : e.teamMode && n.team === t.team ? 'ally' : 'foe'}">${esc(n.name)}${n.bot ? ' <small>бот</small>' : ''}</td><td>${n.score}</td><td>${n.kills}</td><td>${n.deaths}</td></tr>`,
    )
    .join('')}</tbody></table>`;
}
const arcade = () => window.KuArcade;                      // платформа: итог боя и окно «Тема»; отдельно от KuApp её нет
const SAVE_KEY = 'rubezh_settings';
const isPhone = () => matchMedia('(pointer: coarse)').matches;
const defaults = () => ({
  name: 'Боец',
  sensitivity: 1,
  invertY: false,
  fov: 78,
  volume: 0.8,
  quality: isPhone() ? 'low' : 'high',
  aimAssist: true,
  autoFire: false,
  touchScale: 1,
  hints: true,
  adsHold: false,                                                     // прицел: false — по нажатию, true — пока держат
  killcam: true,
  keys: { ...BINDINGS },
  loadout: { ...CLASSES[0].loadout },
  tutorialDone: false,
});
function saveSettings(e) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(e));
  } catch {}
}
const keyWarn = (code) => 'Вместе с другой клавишей это команда браузера' + (/^Control/.test(code) ? ': Ctrl + W закроет вкладку' : '');
const Menu = class {
  root;
  s;
  act;
  screen = 'main';
  back = 'main';
  battle = { map: 'quarter', mode: 'tdm', difficulty: 1, bots: 9 };
  resultHtml = '';
  error = '';
  binding = null;
  pauseTools = null;
  constructor(e, t, n) {
    ((this.root = e),
      (this.s = t),
      (this.act = n),
      e.addEventListener('click', (e) => this.click(e)),
      (this.pauseTools = document.createElement('div')),
      (this.pauseTools.id = 'pause-tools'),
      (this.pauseTools.className = 'row'),
      (this.pauseTools.innerHTML = '<button type="button" class="btn" data-ku-theme data-go="theme">Тема</button>'),
      e.addEventListener('input', (e) => this.input(e)),
      window.addEventListener(
        'keydown',
        (e) => {
          this.binding &&
            (e.preventDefault(), e.stopImmediatePropagation(), e.code !== 'Escape' && ((this.s.keys[this.binding] = e.code), saveSettings(this.s)), (this.binding = null), this.render());
        },
        true,
      ));
  }
  show(e) {
    ((this.screen = e), this.root.classList.remove('hidden'), this.render());
  }
  hide() {
    gallery.drop();
    this.root.classList.add('hidden');
  }
  /** Полный экран включили или выключили: надпись на кнопке должна совпадать. */
  /** Крупная модель на экране «Снаряжение»: true — холст игры занят, бой нужно нарисовать заново. */
  showcase(dt) {
    if (this.screen !== 'loadout' || this.root.classList.contains('hidden')) return false;
    const e = this.s.loadout, two = this.slot === 'secondary';
    return gallery.big(this.root.querySelector('#gun-view'), two ? e.secondary : e.primary, two ? e.sAtt : e.pAtt, dt);
  }
  refresh() {
    if (!this.root.classList.contains('hidden') && (this.screen === 'main' || this.screen === 'pause')) this.render();
  }
  fail(e) {
    ((this.error = e), this.show('main'));
  }
  result(e) {
    ((this.resultHtml = e), this.show('result'));
  }
  stepBack() {
    return this.binding
      ? ((this.binding = null), this.render(), true)
      : this.screen !== 'main' &&
          (this.screen === 'pause' || this.screen === 'result' ? this.act.quit() : this.screen === 'play' ? this.go('main') : this.go(this.back), true);
  }
  cards(e, t, n) {
    return `<div class="cards">${t.map((t) => `<button class="card ${t.id === n ? 'on' : ''}" data-set="${e}" data-val="${t.id}"><b>${t.name}</b>${t.desc ? `<span>${t.desc}</span>` : ''}</button>`).join('')}</div>`;
  }
  battleSetup() {
    let e = this.battle;
    return `<h3>Режим</h3>${this.cards(
      'mode',
      Object.entries(MODES).map(([e, t]) => ({ id: e, name: t.name, desc: t.desc })),
      e.mode,
    )}
      <h3>Карта</h3>${this.cards('map', MAPS, e.map)}
      <h3>Сложность ботов</h3>${this.cards(
        'difficulty',
        LEVELS.map((e, t) => ({ id: String(t), name: e })),
        String(e.difficulty),
      )}
      <div class="field"><label for="bots">Количество ботов</label><input id="bots" type="range" min="1" max="11" value="${e.bots}"><output>${e.bots}</output></div>`;
  }
  slot = 'primary';
  weaponStats(e, t) {
    const n = weaponStats(e, t), base = weaponInfo(e), all = WEAPONS.filter((w) => w.slot === base.slot), hit = (w) => w.damage * w.pellets, steady = (w) => 1 / (w.recoilUp + w.spreadAds * 3 + 0.01);
    const most = (f) => Math.max(...all.map(f)), rate = (w) => (w.burst ? (60 * w.burst) / ((60 / w.rpm) * w.burst + w.burstGap) : w.rpm);
    const line = (name, f, text) => `<span>${name}</span><div class="bar"><i style="width:${clamp(Math.round((f(n) / most(f)) * 100), 4, 100)}%"></i></div><b>${text}</b>`;
    return `<div class="stats">${line('Урон', hit, n.pellets > 1 ? `${n.pellets}×${Math.round(n.damage)}` : Math.round(n.damage))}${line('Темп', rate, Math.round(rate(n)))}${line('Устойчивость', steady, Math.round((steady(n) / most(steady)) * 100))}
      ${line('Дальность', (w) => w.velocity / (1 + w.drag * 400), `${Math.round(n.velocity)} м/с`)}${line('Пробитие', (w) => w.penetration, n.penetration >= 40 ? 'кирпич' : n.penetration >= 20 ? 'доски, жесть' : 'слабое')}${line('Подвижность', (w) => w.mobility - 0.7, Math.round(n.mobility * 100))}${line('Магазин', (w) => w.mag, n.mag)}</div>`;
  }
  loadout() {
    const e = this.s.loadout, slot = this.slot === 'secondary' ? 'secondary' : 'primary', att = slot === 'primary' ? 'pAtt' : 'sAtt', w = weaponInfo(e[slot]);
    const tab = (id, name) => `<button class="tab ${this.slot === id ? 'on' : ''}" data-set="slot" data-val="${id}" aria-pressed="${this.slot === id}">${name}</button>`;
    const card = (x) => `<button class="card arm ${x.id === e[slot] ? 'on' : ''}" data-set="${slot}" data-val="${x.id}">${gunPic(x.id)}<b>${x.name}</b><span>${x.desc}</span></button>`;
    const list = this.slot === 'class'
      ? `<div class="cards arms">${CLASSES.map((c, i) => `<button class="card arm ${JSON.stringify(c.loadout) === JSON.stringify(e) ? 'on' : ''}" data-set="class" data-val="${i}">${gunPic(c.loadout.primary, c.loadout.pAtt)}<b>${c.name}</b><span>${weaponInfo(c.loadout.primary).name} и ${weaponInfo(c.loadout.secondary).name}</span></button>`).join('')}</div>`
      : Object.entries(CLASS_NAMES).map(([cls, name]) => { const own = WEAPONS.filter((x) => x.slot === slot && x.cls === cls); return own.length ? `<h3>${name}</h3><div class="cards arms">${own.map(card).join('')}</div>` : ''; }).join('');
    return `<h2>Снаряжение</h2><div class="armory"><section class="show"><canvas id="gun-view" aria-label="${esc(w.name)}: вращается, можно повернуть пальцем или мышью"></canvas>
      <div class="about"><h4>${esc(w.name)}</h4><p>${esc(w.desc)}</p>${this.weaponStats(e[slot], e[att])}
      <div class="atts">${attachFor(w).map((a) => `<button class="tab ${a === e[att] ? 'on' : ''}" data-set="${att}" data-val="${a}" aria-pressed="${a === e[att]}">${ATTACH_NAMES[a]}</button>`).join('')}</div></div></section>
      <section class="racks"><div class="tabs">${tab('primary', 'Основное')}${tab('secondary', 'Пистолет')}${tab('class', 'Готовые наборы')}</div>${list}</section></div>`;
  }
  /* Два независимых переключателя: первыми в настройках и на паузе телефона */
  helpers() {
    const one = (id, name, text) => `<label class="switch" for="${id}"><span><b>${name}</b><small>${text}</small></span><input id="${id}" type="checkbox" role="switch" ${this.s[id] ? 'checked' : ''}></label>`;
    return `<div class="switches">${one('aimAssist', 'Автонаводка', 'Прицел сам доводится до врага. Телефон и геймпад')}${one('autoFire', 'Автострельба', 'Огонь сам, когда враг в прицеле. Только телефон')}</div>`;
  }
  settingsScreen() {
    let e = this.s,
      t = (t, n, r, i, a) =>
        `<div class="field"><label for="${t}">${n}</label><input id="${t}" type="range" min="${r}" max="${i}" step="${a}" value="${e[t]}"><output>${e[t]}</output></div>`,
      n = (t, n) => `<label class="check"><input id="${t}" type="checkbox" ${e[t] ? 'checked' : ''}>${n}</label>`;
    return `<h2>Настройки</h2><h3>Помощь в стрельбе</h3>${this.helpers()}<h3>Позывной</h3><input id="name" type="text" maxlength="16" value="${esc(e.name)}">
      <h3>Графика (применится в следующем бою)</h3>${this.cards(
        'quality',
        [
          { id: 'low', name: 'Низкая', desc: 'Телефоны и слабые компьютеры' },
          { id: 'medium', name: 'Средняя', desc: 'Сглаживание, свечение, густая трава' },
          { id: 'high', name: 'Высокая', desc: 'Тени 4K и полная чёткость' },
        ],
        e.quality,
      )}
      <h3>Управление и звук</h3>${t('sensitivity', 'Чувствительность', 0.2, 3, 0.1)}${t('fov', 'Угол обзора', 60, 100, 1)}
      ${t('volume', 'Громкость', 0, 1, 0.05)}${t('touchScale', 'Размер кнопок на экране', 0.7, 1.4, 0.05)}
      <h3>Прицел</h3>${this.cards('adsHold', [{ id: 'false', name: 'По нажатию', desc: 'Нажали — прицелились, ещё раз — убрали' }, { id: 'true', name: 'Удерживать', desc: 'Прицел, пока держите кнопку' }], String(!!e.adsHold))}
      <h3>Ещё</h3>${n('killcam', 'Повтор убийства глазами противника')}${n('invertY', 'Инвертировать вертикаль')}${n('hints', 'Показывать подсказки')}`;
  }
  controls() {
    return `<h2>Управление</h2><div class="keys">${Object.entries(KEY_NAMES)
      .map(([e, t]) => `<button data-bind="${e}"><span>${t}</span><kbd>${this.binding === e ? 'Нажмите…' : keyLabel(this.s.keys[e])}</kbd>${browserKey(this.s.keys[e]) ? `<small>${keyWarn(this.s.keys[e])}</small>` : ''}</button>`)
      .join('')}</div>
      <p class="note">Мышь: левая кнопка — огонь, правая — прицел (нажать, ещё раз — убрать), колёсико — смена оружия. Tab — таблица счёта, Esc — пауза.</p>
      <p class="note">Ctrl по умолчанию не занят: Ctrl + W закрывает вкладку, и отменить это игра не может.${this.act.full() === null ? '' : ' Во весь экран (кнопка в меню и на паузе) этого не происходит, и там Ctrl — тоже «Присесть».'}</p>
      <p class="note">Геймпад: стики — движение и обзор, RT — огонь, LT — прицел, A — прыжок, B — присесть, X — перезарядка, Y — оружие.</p>
      <p class="note">Телефон: слева стик, справа обзор свайпом и кнопки. Стик до упора вперёд — бег. Автонаводка и автострельба включаются и выключаются в «Настройках» и на паузе.</p>
      <div class="row"><button class="btn" data-go="resetkeys">Вернуть по умолчанию</button></div>`;
  }
  render() {
    let e = (e, t, n = false) => `<button id="btn-${e}" class="btn ${n ? 'primary' : ''}" data-go="${e}">${t}</button>`,
      t = '',
      n = `<div class="row">${e('back', 'Назад')}</div>`,
      wide = this.act.full() === null ? '' : e('full', this.act.full() ? 'Выйти из полного экрана' : 'Во весь экран');
    switch (this.screen) {
      case 'main':
        t = `<div class="main-list">${e('play', 'Бой с ботами', true)}${e('tutorial', this.s.tutorialDone ? 'Обучение ✓' : 'Обучение')}
          ${e('loadout', 'Снаряжение')}${e('settings', 'Настройки')}${e('controls', 'Управление')}${wide}
          <button type="button" class="btn" data-ku-theme data-go="theme">Тема</button></div>
          ${this.error ? `<p class="error">${esc(this.error)}</p>` : ''}`;
        break;
      case 'play':
        t = `<h2>Бой с ботами</h2>${this.battleSetup()}<div class="row">${e('start', 'В бой', true)}${e('back', 'Назад')}</div>`;
        break;
      case 'loadout':
        t = this.loadout() + n;
        break;
      case 'settings':
        t = this.settingsScreen() + n;
        break;
      case 'controls':
        t = this.controls() + n;
        break;
      case 'pause':
        t = `<h2>Пауза</h2><div class="main-list">${e('resume', 'Продолжить', true)}${hasTouch() ? this.helpers() : ''}${e('loadout', 'Снаряжение')}${e('settings', 'Настройки')}${e('controls', 'Управление')}${wide}${e('quit', 'Выйти в меню')}</div>
          <p class="note">Новое снаряжение вы получите после возрождения.</p>`;
        break;
      case 'result':
        t = `${this.resultHtml}<div class="row">${e('again', 'Ещё бой', true)}${e('quit', 'В меню')}</div>`;
    }
    let r = this.root.scrollTop;
    ((this.root.innerHTML = `<div class="brand">Рубеж<small>тактический шутер</small></div><div class="menu-body" id="scr-${this.screen}">${t}</div>`),
      this.pauseTools && (this.pauseTools.classList.toggle('hidden', this.screen !== 'pause'), this.root.appendChild(this.pauseTools)),
      (this.root.scrollTop = r));
    const show = this.root.querySelector('#gun-view');
    show && gallery.drag(show);
  }
  go(e) {
    ((e === 'loadout' || e === 'settings' || e === 'controls') && (this.back = this.screen === 'pause' ? 'pause' : 'main'), (this.root.scrollTop = 0), this.show(e));
  }
  click(e) {
    let t = e.target.closest('[data-go],[data-set],[data-bind]');
    if (!t) return;
    let { go: n, set: r, val: i, bind: a } = t.dataset;
    if (a) ((this.binding = a), this.render());
    else if (r) {
      let e = i,
        t = this.s.loadout;
      (r === 'slot'
        ? (this.slot = e)
        : r === 'adsHold'
          ? (this.s.adsHold = e === 'true')
        : r === 'mode'
        ? (this.battle.mode = e)
        : r === 'map'
          ? (this.battle.map = e)
          : r === 'difficulty'
            ? (this.battle.difficulty = Number(e))
            : r === 'quality'
              ? (this.s.quality = e)
              : r === 'class'
                ? (this.s.loadout = { ...CLASSES[Number(e)].loadout })
                : r === 'primary'
                  ? ((t.primary = e), (t.pAtt = 'none'))
                  : r === 'secondary'
                    ? ((t.secondary = e), (t.sAtt = 'none'))
                    : (r === 'pAtt' || r === 'sAtt') && (t[r] = e),
        saveSettings(this.s),
        this.act.apply(),
        this.render());
    } else
      n === 'theme'
        ? arcade()?.theme()
        : n === 'full'
          ? this.act.full(true)
        : ((this.error = ''),
          n === 'start' || n === 'again'
            ? this.act.play({ ...this.battle })
            : n === 'tutorial'
                ? this.act.tutorial()
                : n === 'resume'
                  ? this.act.resume()
                  : n === 'quit'
                    ? this.act.quit()
                    : n === 'back'
                      ? this.go(this.back === 'pause' && this.screen !== 'play' ? 'pause' : 'main')
                      : n === 'resetkeys'
                        ? ((this.s.keys = { ...BINDINGS }), saveSettings(this.s), this.render())
                        : this.go(n));
  }
  input(e) {
    let t = e.target;
    t.id === 'bots'
      ? (this.battle.bots = Number(t.value))
        : t.id === 'name'
          ? (this.s[t.id] = t.value)
          : t.type === 'checkbox'
            ? (this.s[t.id] = t.checked)
            : (this.s[t.id] = Number(t.value));
    let n = t.nextElementSibling;
    (n?.tagName === 'OUTPUT' && (n.textContent = t.value), saveSettings(this.s), this.act.apply());
  }
};
const TOUCH_BUTTONS = [
  { label: 'ОГОНЬ', btn: BTN.fire, x: 'right:34px', y: 'bottom:104px', big: true, drag: true },
  { label: 'ОГОНЬ', btn: BTN.fire, x: 'left:22px', y: 'top:46%' },
  { label: 'ПРИЦЕЛ', act: 'ads', x: 'right:36px', y: 'bottom:200px', drag: true },
  { label: 'ПРЫЖОК', btn: BTN.jump, x: 'right:130px', y: 'bottom:50px' },
  { label: 'СЕСТЬ', btn: BTN.crouch, x: 'right:40px', y: 'bottom:24px' },
  { label: 'ЛЕЧЬ', btn: BTN.prone, x: 'right:214px', y: 'bottom:40px' },
  { label: 'ЗАРЯД', btn: BTN.reload, x: 'right:136px', y: 'bottom:128px' },
  { label: 'СМЕНА', btn: BTN.switch, x: 'right:128px', y: 'bottom:206px' },
  { label: 'ГРАН.', btn: BTN.grenade, x: 'right:214px', y: 'bottom:116px' },
  { label: 'ТИП', btn: BTN.nextNade, x: 'right:292px', y: 'bottom:100px' },
  { label: 'НОЖ', btn: BTN.melee, x: 'right:214px', y: 'bottom:192px' },
  { label: 'ДЕЙСТ.', btn: BTN.use, x: 'right:300px', y: 'bottom:180px' },
  { label: 'СЧЁТ', act: 'score', x: 'right:88px', y: 'top:10px' },
  { label: 'II', act: 'pause', x: 'right:14px', y: 'top:10px' },
];
const TouchPad = class {
  root;
  input;
  settings;
  onScore;
  move = null;
  looks = new Map();
  adsBtn = null;
  firing = false;
  constructor(e, t, n, r) {
    ((this.root = e), (this.input = t), (this.settings = n), (this.onScore = r), this.build());
  }
  build() {
    let { root: e, input: t, settings: n, onScore: r } = this;
    ((this.move = null), this.looks.clear(), (e.innerHTML = ''));
    let i = n.touchScale * Math.max(0.72, Math.min(1, Math.min(window.innerWidth, window.innerHeight) / 500));
    e.style.setProperty('--s', String(i));
    for (let n of TOUCH_BUTTONS) {
      let a = document.createElement('div');
      ((a.className = 'tbtn' + (n.big ? ' big' : '')), (a.textContent = n.label));
      let o = (e) => e.replace(/(\d+)px/, (e, t) => `${Number(t) * i}px`);
      ((a.style.cssText = `${o(n.x)};${o(n.y)}`),
        e.appendChild(a),
        n.btn === BTN.use && (a.dataset.use = ''),
        n.act === 'ads' && (this.adsBtn = a),
        a.addEventListener('pointerdown', (e) => {
          (e.preventDefault(),
            e.stopPropagation(),
            a.setPointerCapture(e.pointerId),
            a.classList.add('on'),
            n.btn && (t.touchPress(n.btn), n.btn === BTN.fire && (this.firing = true)),
            n.act === 'ads' && a.classList.toggle('on', t.touchToggleAds()),
            n.act === 'pause' && t.onPause(),
            n.act === 'score' && r(),
            n.drag && this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY }));
        }),
        a.addEventListener('pointermove', (e) => {
          n.drag && this.drag(e);
        }));
      let s = (e) => {
        (e.stopPropagation(), n.btn && (t.touchRelease(n.btn), n.btn === BTN.fire && (this.firing = false)), n.act !== 'ads' && a.classList.remove('on'), this.looks.delete(e.pointerId));
      };
      (a.addEventListener('pointerup', s), a.addEventListener('pointercancel', s));
    }
    ((e.onpointerdown = (t) => {
      if ((e.setPointerCapture(t.pointerId), t.clientX < window.innerWidth * 0.42 && !this.move)) {
        let n = document.createElement('div');
        ((n.className = 'stick'),
          (n.innerHTML = '<i></i>'),
          (n.style.left = `${t.clientX}px`),
          (n.style.top = `${t.clientY}px`),
          e.appendChild(n),
          (this.move = { id: t.pointerId, x: t.clientX, y: t.clientY, stick: n }));
      } else this.looks.set(t.pointerId, { x: t.clientX, y: t.clientY });
    }),
      (e.onpointermove = (e) => {
        let n = this.move;
        if (n && e.pointerId === n.id) {
          let r = (e.clientX - n.x) / 56,
            i = (e.clientY - n.y) / 56,
            a = Math.hypot(r, i);
          (a > 1 && ((r /= a), (i /= a)), (n.stick.firstChild.style.transform = `translate(${r * 40}px,${i * 40}px)`), t.setTouchMove(r, -i));
        } else this.drag(e);
      }));
    let a = (e) => {
      (this.move?.id === e.pointerId && (this.move.stick.remove(), (this.move = null), t.setTouchMove(0, 0)), this.looks.delete(e.pointerId));
    };
    ((e.onpointerup = a), (e.onpointercancel = a));
  }
  drag(e) {
    let t = this.looks.get(e.pointerId);
    t && (this.input.look(e.clientX - t.x, e.clientY - t.y, 0.0052 * this.settingsSens), (t.x = e.clientX), (t.y = e.clientY));
  }
  settingsSens = 1;
  reset() {
    (this.move?.stick.remove(),
      (this.move = null),
      this.looks.clear(),
      (this.firing = false),
      this.adsBtn?.classList.remove('on'),
      this.root.querySelectorAll('.on').forEach((e) => e.classList.remove('on')));
  }
};
const LESSONS = [
  {
    title: 'Обзор',
    text: (e, t) => (t ? 'Проведите пальцем по правой части экрана и осмотритесь.' : 'Щёлкните по экрану и поводите мышью, чтобы осмотреться.'),
    done: ({ me: e, mem: t }) => (t.yaw !== null && (t.v += Math.abs(Math.atan2(Math.sin(e.yaw - t.yaw), Math.cos(e.yaw - t.yaw)))), (t.yaw = e.yaw), t.v > 3),
  },
  {
    title: 'Движение',
    text: (e, t) => (t ? 'Левый стик: пройдите несколько метров.' : `Идите: ${e('forward')} ${e('left')} ${e('back')} ${e('right')}.`),
    done: ({ me: e, mem: t, dt: n }) => (t.v += Math.hypot(e.vel.x, e.vel.z) * n) > 8,
  },
  {
    title: 'Бег и подкат',
    text: (e, t) => (t ? 'Отклоните стик вперёд до упора и пробегите. Кнопка СЕСТЬ на бегу даёт подкат.' : `Удерживайте ${e('sprint')} и бегите. ${e('crouch')} на бегу — подкат.`),
    done: ({ me: e, mem: t, dt: n }) => (e.sprinting ? (t.v += n) : t.v) > 1 || e.slide > 0,
  },
  {
    title: 'Прыжок и укрытие',
    text: (e, t) => (t ? 'Прыгните (у ящика — взберётесь), затем нажмите СЕСТЬ.' : `${e('jump')} — прыжок (у ящика — взобраться), затем ${e('crouch')} — присесть.`),
    done: ({ cmd: e, mem: t }) => (e.buttons & BTN.jump && (t.v |= 1), e.buttons & BTN.crouch && (t.v |= 2), t.v === 3),
  },
  {
    title: 'Прицеливание и огонь',
    text: (e, t) => (t ? 'Кнопка ПРИЦЕЛ, затем ОГОНЬ. Целиться точнее, чем стрелять от бедра.' : 'Правая кнопка мыши — прицел, левая — огонь.'),
    done: ({ me: e, events: t, mem: n }) => (e.ads > 0.8 && t.some((t) => t.e === 'shot' && t.a === e.id) && n.v++, n.v >= 3),
  },
  {
    title: 'Перезарядка и пистолет',
    text: (e, t) => (t ? 'ЗАРЯД — перезарядить, СМЕНА — достать пистолет.' : `${e('reload')} — перезарядка, ${e('switch')} или колёсико — смена оружия.`),
    done: ({ me: e, events: t, mem: n }) => (t.some((t) => t.e === 'reload' && t.a === e.id) && (n.v |= 1), e.cur === 1 && (n.v |= 2), n.v === 3),
  },
  {
    title: 'Граната',
    text: (e, t) => (t ? 'Удерживайте ГРАН., отпустите для броска.' : `Удерживайте ${e('grenade')}, отпустите для броска. ${e('nextNade')} меняет тип.`),
    done: ({ me: e, events: t }) => t.some((t) => t.e === 'throw' && t.a === e.id),
  },
  {
    title: 'Боевое задание',
    text: () => 'Устраните двух противников. Бейте в голову, учитывайте падение пули на дальности.',
    done: ({ me: e }) => e.kills >= 2,
  },
];
const Tutorial = class {
  box;
  settings;
  touch;
  index = 0;
  mem = { v: 0, yaw: null };
  shown = -1;
  pause = 0;
  finished = false;
  constructor(e, t, n) {
    ((this.box = e), (this.settings = t), (this.touch = n));
  }
  update(e, t, n, r) {
    if ((this.box.classList.remove('hidden'), this.finished)) return false;
    let i = (e) => keyLabel(this.settings.keys[e]),
      a = LESSONS[this.index];
    return this.pause > 0
      ? (this.pause -= r) <= 0 &&
          (this.index++, (this.mem = { v: 0, yaw: null }), this.index >= LESSONS.length) &&
          ((this.finished = true), (this.box.innerHTML = '<b>Обучение пройдено</b>Вы готовы. Откройте паузу, чтобы выйти в меню.'), true)
      : (this.shown !== this.index && ((this.shown = this.index), (this.box.innerHTML = `<b>Шаг ${this.index + 1} из ${LESSONS.length} · ${a.title}</b>${a.text(i, this.touch)}`)),
        a.done({ me: e, cmd: t, events: n, mem: this.mem, dt: r }) && ((this.box.innerHTML = `<b>Шаг ${this.index + 1} из ${LESSONS.length} · выполнено</b>Отлично.`), (this.pause = 1)),
        false);
  }
  static count = LESSONS.length;
};
