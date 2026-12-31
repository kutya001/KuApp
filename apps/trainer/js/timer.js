'use strict';
// ═══════════════════════════════════════════════════════════════════
//  RAF-ТАЙМЕР
// ═══════════════════════════════════════════════════════════════════
function _scheduleRaf() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (state.isRunning) rafId = requestAnimationFrame(_rafLoop);
}

function _rafLoop() {
    if (!state.isRunning) { rafId = null; return; }
    const step = protocol[state.stepIdx];
    if (!step) { handleFinish(); return; }
    const newLeft = Math.max(0, step.time - Math.floor((performance.now() - stepStartTs) / 1000));
    if (newLeft !== state.timeLeft) {
        state.timeLeft = newLeft;
        if (state.timeLeft <= 0) {
            // экран гас или вкладка спала: пройденное за это время тоже считается, лишние секунды переходят в следующий шаг
            let over = performance.now() - stepStartTs - step.time * 1000;
            do { state.done++; state.stepIdx++; } while (protocol[state.stepIdx] && over >= protocol[state.stepIdx].time * 1000 && (over -= protocol[state.stepIdx].time * 1000, true));
            rafId = null; loadStep(over > 1000 ? over : 0); return;
        }
        updateUI();
        if (state.timeLeft <= 3 && step.time > 5) playTone('tick');
    } else {
        // Update the global timer continuously even if current step's remaining time is unchanged
        // to show smooth progress or just keep it in sync. The main logic needs to calculate
        // done/left precisely.
        updateGlobalTimerUI();
    }
    rafId = requestAnimationFrame(_rafLoop);
}

function updateGlobalTimerUI() {
    if (!protocol.length || state.stepIdx >= protocol.length) return;
    const step = protocol[state.stepIdx];
    let done = 0;
    for (let i = 0; i < state.stepIdx; i++) done += protocol[i].time;
    // Calculate precise done time based on elapsed time of current step
    const elapsedInStep = Math.max(0, step.time - state.timeLeft);
    done += elapsedInStep;

    const left = Math.max(0, totalTime - done);
    const mmDone = Math.floor(done / 60);
    const ssDone = Math.floor(done % 60).toString().padStart(2, '0');
    const mmLeft = Math.floor(left / 60);
    const ssLeft = Math.floor(left % 60).toString().padStart(2, '0');
    uiTotalTime.textContent = `${mmDone}:${ssDone} / -${mmLeft}:${ssLeft}`;
}

function _hardStop() {
    state.isRunning = false; state.sessionId++;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    releaseWakeLock();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function resetUI() {
    applyIntensity();                                      // «+5 с» и «−5 с» действуют только на одну тренировку
    const sid = state.sessionId, pidx = state.programIdx;
    Object.assign(state, { stepIdx:0, timeLeft:0, isRunning:false, sessionId:sid, programIdx:pidx });
    btnMain.textContent = 'Старт'; btnMain.style.background = ''; btnNext.disabled = true; btnPrev.disabled = true;
    progressFill.style.width = '0%'; ringFg.style.strokeDashoffset = RING_C; ringFg.style.stroke = 'var(--c-prep)';
    document.body.className = '';
    uiTime.textContent = '00'; uiLabel.textContent = 'ГОТОВ'; uiTotalTime.textContent = ''; uiCounter.textContent = ''; uiSet.textContent = '';
    setHeaderRunning(false);
    infoCard.innerHTML = `<div style="color:var(--text-2)">Нажмите «Старт» для начала тренировки.</div>`;
    renderTimeline();
}

function startTimer() {
    if (!protocol.length) return;
    initAudio(); requestWakeLock();
    if (state.stepIdx >= protocol.length) resetUI();      // прошлая тренировка закончена: начинаем новую
    if (state.stepIdx === 0 && state.timeLeft === 0) {
        speak('Инициализация протокола.');
        state.isRunning = true; state.done = 0;
        btnMain.textContent = 'Пауза'; btnMain.style.background = 'var(--c-rest)'; btnNext.disabled = false; btnPrev.disabled = true;
        loadStep(); return;
    }
    stepStartTs = performance.now() - ((protocol[state.stepIdx]?.time - state.timeLeft) * 1000);
    state.isRunning = true;
    btnMain.textContent = 'Пауза'; btnMain.style.background = 'var(--c-rest)'; btnNext.disabled = false; btnPrev.disabled = (state.stepIdx === 0);
    _scheduleRaf();
}

function pauseTimer() { _hardStop(); btnMain.textContent = 'Продолжить'; btnMain.style.background = 'var(--c-work)'; btnNext.disabled = true; btnPrev.disabled = true; }

function loadStep(over = 0) {
    if (state.stepIdx >= protocol.length) { handleFinish(); return; }
    const step = protocol[state.stepIdx];
    stepStartTs = performance.now() - over; state.timeLeft = Math.max(0, step.time - Math.floor(over / 1000));
    if (step.voiceTxt) speak(step.voiceTxt);
    if (step.toneType) playTone(step.toneType);
    vibrate(step.type); updateUI(); _scheduleRaf();
}

function nextStep() { if (state.stepIdx < protocol.length) { state.stepIdx++; loadStep(); } }

function prevStep() {
    if (state.stepIdx > 0) {
        state.stepIdx--;
        loadStep();
    }
}

function handleFinish() {
    saveHistory({ done: true }); _hardStop(); setHeaderRunning(false);
    uiTime.textContent = '✓'; uiLabel.textContent = 'ФИНИШ'; uiTotalTime.textContent = ''; uiCounter.textContent = ''; uiSet.textContent = '';
    document.body.className = 'state-finish'; progressFill.style.width = '100%';
    ringFg.style.strokeDashoffset = '0'; ringFg.style.stroke = 'var(--c-finish)';
    infoCard.innerHTML = buildInfoCard('Финиш', 'Комплекс успешно завершён!');
    renderTimeline(); btnMain.textContent = 'Старт'; btnMain.style.background = ''; btnNext.disabled = true; btnPrev.disabled = true;
    if (state.done * 2 >= protocol.length) KuArcade.finish('done');      // пролистали шаги — тренировки не было
}

function updateUI() {
    if (!protocol.length || state.stepIdx >= protocol.length) return;
    const step = protocol[state.stepIdx];
    setHeaderRunning(true);
    uiExTH.textContent = step.ex; uiTime.textContent = state.timeLeft;
    uiLabel.textContent = LABELS[step.type] || 'РАБОТА'; uiCounter.textContent = `${state.stepIdx + 1} / ${protocol.length}`;
    uiSet.textContent = getSetInfo(state.stepIdx) || '';
    document.body.className = `state-${LABELS[step.type] ? step.type : 'work'}`;
    let done = 0;
    for (let i = 0; i < state.stepIdx; i++) done += protocol[i].time;
    done += (step.time - state.timeLeft);
    progressFill.style.width = `${totalTime ? Math.min(100, (done / totalTime) * 100) : 0}%`;
    const frac = step.time > 0 ? (state.timeLeft / step.time) : 0;
    ringFg.style.strokeDashoffset = RING_C * frac;
    const cmap = { work:'var(--c-work)', rest:'var(--c-rest)', prep:'var(--c-prep)', finish:'var(--c-finish)' };
    ringFg.style.stroke = cmap[step.type] || 'var(--c-prep)';
    infoCard.innerHTML = buildInfoCard(step.ex, step.stepDesc);
    renderTimeline();

    updateGlobalTimerUI();

    btnPrev.disabled = (state.stepIdx === 0);
}

function getSetInfo(idx) {
    const step = protocol[idx];
    if (!step || step.type !== 'work') return '';
    let total = 0, current = 0;
    protocol.forEach((s, i) => { if (s.ex === step.ex && s.type === 'work') { total++; if (i <= idx) current++; } });
    return total > 1 ? `Подход ${current} / ${total}` : '';
}

function buildInfoCard(exName, stepDesc) {
    const d = exDetails[exName] || { goal:'—', start:'—', move:'—' };
    return `<div class="ic-row"><b>Цель:</b> ${esc(d.goal)}</div>
        ${d.start && d.start !== '—' && d.start !== '-' ? `<div class="ic-row"><b>Исходное положение:</b> ${esc(d.start)}</div>` : ''}
        <div class="ic-row"><b>Движение:</b> ${esc(d.move)}</div>
        <div class="ic-step">${esc(stepDesc)}</div>`;
}

function renderTimeline() {
    if (!protocol.length) { timeline.innerHTML = ''; return; }
    const end = Math.min(state.stepIdx + 5, protocol.length);
    let html = '';
    for (let i = state.stepIdx; i < end; i++) {
        const s = protocol[i];
        html += `<div class="tl-item${i === state.stepIdx ? ' active' : ''}"><span class="tl-name"><span class="tl-dot"></span>${esc(s.ex)} — ${esc(s.phase)}</span><span class="tl-time">${s.time}с</span></div>`;
    }
    timeline.innerHTML = html;
}

function setHeaderRunning(running) {
    uiExTH.style.display = running ? 'block' : 'none';
    $('btn-select-program').style.display = running ? 'none' : (workoutsData.length ? 'flex' : 'none');
}
