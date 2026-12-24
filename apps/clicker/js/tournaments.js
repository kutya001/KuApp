'use strict';
/* ═══ Турниры ═══ */
function openComps() { renderComps(); openOv('ov-comps'); }
const placeIcon = p => ['', '🥇', '🥈', '🥉', '4️⃣'][p] || '—';
function renderComps() {
  refresh();
  const full = D.perTap * (1 + D.emax * D.ebonus);
  $('comps-info').innerHTML = `Наберите тапами за отведённое время больше очков, чем соперники. Ваш тап сейчас — <b>${F(CE.tapValue(S, D))}</b>, с полной энергией — <b>${F(full)}</b>.` +
    (S.comp.cd > 0 ? `<br>Следующий турнир — через <b>${CE.dur(S.comp.cd)}</b>.` : '');
  let html = '';
  CE.TIERS.forEach((t, i) => {
    const op = CE.tierOpen(S, i), rec = S.comp.rec[i + 1];
    const best = rec && rec.best ? `Рекорд: ${F(rec.best)} · лучшее место ${placeIcon(rec.place)}` : 'Ещё не участвовали';
    const medal = rec && rec.g ? '🥇 золото взято' : `первое золото: +${t.medals} 🏅`;
    // сколько тапов в секунду нужно для золота при нынешней силе тапа (с полной энергией)
    const need = t.K / Math.max(1e-9, full) / t.dur;
    const hint = !op ? `Откроется на звании «${CE.RANKS[t.rank].name}»`
      : need <= 6 ? `Для 🥇 хватит ≈ ${Math.max(1, Math.ceil(need))} тап/с — по силам!`
      : need <= CE.TAP_MAX ? `Для 🥇 нужно ≈ ${Math.ceil(need)} тап/с с полной энергией`
      : 'Пока не по силам — прокачайте силу тапа';
    let btn;
    if (!op) btn = `<div class="side">🔒</div>`;
    else if (S.comp.cd > 0) btn = `<button class="ku-btn sm" disabled>${CE.dur(S.comp.cd)}</button>`;
    else btn = `<button class="ku-btn sm primary" data-tier="${i}">▶ Старт</button>`;
    html += `<div class="item${op ? (rec && rec.g ? ' done' : '') : ' lock'}"><div class="ii">${t.icon}</div><div class="it"><h4>${t.name}</h4>` +
      `<p>${t.dur} с · 🥇 больше <b>${F(t.K)}</b> · 🥈 ${F(t.K * 0.78)} · 🥉 ${F(t.K * 0.58)}</p><p>${hint}</p><p>${best} · ${medal}</p></div>${btn}</div>`;
  });
  $('comps-list').innerHTML = html;
  $$('#comps-list [data-tier]').forEach(b => b.addEventListener('click', () => { sfx.click(); startComp(+b.dataset.tier); }));
}

let C = null;     // текущий турнир
function startComp(i) {
  if (!CE.tierOpen(S, i) || S.comp.cd > 0) return;
  OVERLAYS.forEach(id => $(id).classList.remove('open'));
  returnTo = null;
  C = CE.compSetup(S, i, Math.random);
  C.phase = 'count'; C.cdLeft = CE.COMP_COUNT; C.paused = false; C.lastNum = 0;
  const T = CE.TIERS[i];
  $('c-title').textContent = T.name.toUpperCase();
  $('c-athlete').textContent = CE.RANKS[S.season.rank].icon;
  let lanes = `<div class="lane me" id="lane-me"><div class="pl" id="pl-me">1</div><div class="who"><span>Вы <em>· ${CE.RANKS[S.season.rank].name}</em></span><div class="ku-pbar"><i id="bar-me"></i></div></div><div class="sc" id="sc-me">0</div></div>`;
  C.rivals.forEach((r, j) => {
    lanes += `<div class="lane"><div class="pl" id="pl-${j}">${j + 2}</div><div class="who"><span>${r.name} <em>· ур. ${r.lvl}</em></span><div class="ku-pbar"><i id="bar-${j}"></i></div></div><div class="sc" id="sc-${j}">0</div></div>`;
  });
  $('lanes').innerHTML = lanes;
  const top = Math.max(...C.rivals.map(r => r.final));
  $('c-goal').innerHTML = `Для 🥇 нужно больше <b>${F(top)}</b> · 🥈 ${F(C.rivals[1].final)} · 🥉 ${F(C.rivals[2].final)}`;
  $('countdown').hidden = false; $('cd-num').textContent = '3'; $('cd-num').className = '';
  limiter.reset();
  showScreen('comp');
  sfx.beep(false);
  renderComp();
}
function compTick(dt) {
  // время турнира идёт, только пока открыт экран соревнования без окон (пауза, подтверждение «Сдаться» и т. п.)
  if (!C || C.paused || C.phase === 'done' || screen !== 'comp' || anyOverlay()) return;
  if (C.phase === 'count') {
    C.cdLeft -= dt;
    const num = Math.ceil(C.cdLeft);
    if (C.cdLeft <= 0) {
      C.phase = 'run';
      $('cd-num').textContent = 'СТАРТ!'; $('cd-num').className = 'go';
      sfx.beep(true); vib(40);
      setTimeout(() => { if (C && C.phase === 'run') $('countdown').hidden = true; }, 600);
    } else if (num !== C.lastNum) { C.lastNum = num; $('cd-num').textContent = num; if (num < 3) sfx.beep(false); }
    return;
  }
  C.t += dt;
  if (C.t >= C.dur - 1e-9) { C.t = C.dur; finishComp(); }
}
function compTap(x, y) {
  if (!C || screen !== 'comp' || C.paused || C.phase !== 'run' || anyOverlay()) return;
  const g = doTap(x, y, $('ctap'));
  if (g > 0) { C.score += g; C.taps++; }
}
function renderComp() {
  if (!C) return;
  const left = Math.max(0, C.dur - C.t);
  setText('c-time', `0:${String(Math.ceil(left)).padStart(2, '0')}`);
  $('c-time').style.color = left <= 5 && C.phase === 'run' ? 'var(--bad)' : '';
  const scores = C.rivals.map(r => CE.rivalAt(r, C.t, C.dur));
  const top = Math.max(C.score, ...C.rivals.map(r => r.final)) * 1.04;
  const all = [C.score, ...scores].map((v, j) => [v, j]).sort((a, b) => b[0] - a[0]);
  const place = j => all.findIndex(a => a[1] === j) + 1;
  setText('sc-me', F(C.score)); setW('bar-me', pct(C.score, top).toFixed(1) + '%'); setText('pl-me', String(place(0)));
  C.rivals.forEach((r, j) => { setText('sc-' + j, F(scores[j])); setW('bar-' + j, pct(scores[j], top).toFixed(1) + '%'); setText('pl-' + j, String(place(j + 1))); });
  setW('c-energy', pct(S.energy, D.emax).toFixed(1) + '%');
  const t = nowMs(), rate = limiter.rate(t);
  const capped = t - capShownAt < 700;
  setText('c-tps', capped ? 'МАКС. ТЕМП — 18 ТАП/С' : `ТЕМП: ${rate} ТАП/С · ТАПОВ: ${C.taps}`);
  $('c-tps').classList.toggle('cap', capped);
}
function pauseComp(auto) {
  if (!C || C.phase === 'done') return;
  C.paused = true;
  if (!isOpen('ov-cpause')) openOv('ov-cpause');
  if (!auto) sfx.click();
}
$('btn-c-pause').addEventListener('click', () => pauseComp(false));
$('cp-resume').addEventListener('click', () => { sfx.click(); closeOv('ov-cpause'); if (C) { C.paused = false; lastFrame = nowMs(); acc = 0; } });
$('cp-quit').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Без места и приза; перерыв перед следующим турниром всё равно начнётся.', { title: 'СДАТЬСЯ?', ok: '🏳 Сдаться', cancel: 'Продолжить', danger: true });
  if (!ok || !C) return;
  CE.compAbandon(S, C);
  C = null;
  closeOv('ov-cpause');
  saveNow();
  showScreen('game');
});
function finishComp() {
  refresh();
  C.phase = 'done';
  $('countdown').hidden = true;
  const r = CE.compFinish(S, D, C), T = CE.TIERS[C.tier];
  const h = $('res-h');
  $('res-emoji').textContent = ['', '🥇', '🥈', '🥉', '🏃'][r.place];
  h.textContent = ['', 'ПОБЕДА!', '2-Е МЕСТО', '3-Е МЕСТО', '4-Е МЕСТО'][r.place];
  h.className = r.place <= 3 ? 'win' : 'lose';
  $('res-score').textContent = F(r.score);
  $('res-best').hidden = !r.record;
  // при равенстве соперник выше (чтобы обойти, нужно больше) — как и в подсчёте места
  const rows = [[r.score, 'Вы', true], ...C.rivals.map(x => [x.final, x.name, false])].sort((a, b) => (b[0] - a[0]) || (a[2] ? 1 : b[2] ? -1 : 0));
  $('res-table').innerHTML = rows.map((x, i) => `<div class="${x[2] ? 'me' : ''}"><span>${placeIcon(i + 1)}</span><span>${x[1]}</span><b>${F(x[0])}</b></div>`).join('');
  let rw = '';
  if (r.prize > 0) rw += `<div>🎁 Приз: <b>+${F(r.prize)}</b> очков</div>`;
  if (r.medals) rw += `<div>🏅 Первое золото «${T.name}»: <b>+${r.medals} 🏅</b> навсегда</div>`;
  rw += `<div>🎯 Тапов: <b>${C.taps}</b> · средний темп ${(C.taps / C.dur).toFixed(1).replace('.', ',')} тап/с</div>`;
  $('res-rewards').innerHTML = rw;
  if (r.place === 1) { sfx.win(); vib([40, 50, 90]); } else if (r.place <= 3) { sfx.win(); vib(40); } else { sfx.lose(); vib(60); }
  openOv('ov-result');
  renderResultBtn();
  afterGain();
  checkAch();
  saveNow();
}
function renderResultBtn() {
  if (!isOpen('ov-result') || !C) return;
  const b = $('res-again');
  b.disabled = S.comp.cd > 0;
  b.textContent = S.comp.cd > 0 ? `↻ Ещё раз через ${CE.dur(S.comp.cd)}` : '↻ Ещё раз';
}
setInterval(() => { renderResultBtn(); if (isOpen('ov-comps') && S.comp.cd > 0) renderComps(); }, 1000);
$('res-again').addEventListener('click', () => { if (fresh('ov-result') || !C) return; const i = C.tier; closeOv('ov-result'); C = null; startComp(i); });
$('res-list').addEventListener('click', () => { if (fresh('ov-result')) return; closeOv('ov-result'); C = null; showScreen('game'); returnTo = null; openComps(); });
$('res-back').addEventListener('click', () => { if (fresh('ov-result')) return; closeOv('ov-result'); C = null; showScreen('game'); });
