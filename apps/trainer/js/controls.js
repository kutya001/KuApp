'use strict';
// ═══════════════════════════════════════════════════════════════════
//  УПРАВЛЕНИЕ ТРЕНИРОВКОЙ
// ═══════════════════════════════════════════════════════════════════
btnMain.addEventListener('click', () => state.isRunning ? pauseTimer() : startTimer());
btnNext.addEventListener('click', () => { if (!btnNext.disabled) nextStep(); });
btnPrev.addEventListener('click', () => { if (!btnPrev.disabled) prevStep(); });
btnReset.addEventListener('click', async () => {
    const inProgress = state.isRunning || (state.stepIdx > 0 || state.timeLeft > 0) && !(protocol.length && state.stepIdx >= protocol.length);
    if (inProgress && !await KuArcade.confirm('Начать тренировку заново?', { ok: 'Заново' })) return;
    if (state.stepIdx < protocol.length && (state.stepIdx > 0 || state.timeLeft > 0)) saveHistory({done:false});
    _hardStop(); resetUI();
});
wSelect.addEventListener('change', async e => {
    const idx = parseInt(e.target.value);
    if ((state.isRunning || state.stepIdx > 0) && !await KuArcade.confirm('Сменить программу? Прогресс сбросится.', { ok: 'Сменить' })) { wSelect.value = state.programIdx; return; }
    if (state.stepIdx > 0 && !state.isRunning) saveHistory({done:false});
    loadProgram(idx);
});

// Свайп (долгое нажатие и двойное касание)
(() => {
    const w = $('timer-wrap');
    let sy = 0, pt = null, lt = 0, didLongPress = false;
    w.addEventListener('touchstart', e => { sy = e.touches[0].clientY; didLongPress = false; pt = setTimeout(() => { if (state.isRunning && state.stepIdx < protocol.length) { didLongPress = true; protocol[state.stepIdx].time += 5; totalTime += 5; stepStartTs -= 5000; showToast('+5с'); } }, 600); }, {passive:true});
    w.addEventListener('touchend', e => {
        clearTimeout(pt);
        if (didLongPress) { lt = 0; return; }
        const now = Date.now();
        if (now - lt < 300 && state.isRunning && state.stepIdx < protocol.length && state.timeLeft > 6) { protocol[state.stepIdx].time = Math.max(1, protocol[state.stepIdx].time - 5); totalTime = Math.max(0, totalTime - 5); stepStartTs += 5000; showToast('-5с'); }
        lt = now;
    }, {passive:true});
})();

function showToast(msg) { const t = $('adj-toast'); t.textContent = msg; t.style.opacity = '1'; clearTimeout(t._to); t._to = setTimeout(() => { t.style.opacity = '0'; }, 900); }

// ═══════════════════════════════════════════════════════════════════
//  ЗВУК
// ═══════════════════════════════════════════════════════════════════
function bindSlider(id, lbl, key, fmt) { const sl=$(id),lb=$(lbl); sl.value=soundCfg[key]; lb.textContent=fmt(soundCfg[key]); sl.addEventListener('input',()=>{ soundCfg[key]=parseFloat(sl.value); lb.textContent=fmt(soundCfg[key]); saveSoundCfg(); }); }
function bindToggle(id, key) { const cb=$(id); cb.checked=soundCfg[key]; cb.addEventListener('change',()=>{ soundCfg[key]=cb.checked; saveSoundCfg(); }); }
const pct = v => Math.round(v*100)+'%', numFmt = v => parseFloat(v).toFixed(1);
bindSlider('vol-tts','lbl-tts','volTTS',pct); bindSlider('vol-tts-rate','lbl-tts-rate','rateTTS',numFmt);
bindSlider('vol-work','lbl-work','volWork',pct); bindSlider('vol-rest','lbl-rest','volRest',pct);
bindSlider('vol-prep','lbl-prep','volPrep',pct); bindSlider('vol-tick','lbl-tick','volTick',pct);
bindToggle('tts-enabled','ttsEnabled'); bindToggle('tone-enabled','toneEnabled'); bindToggle('haptic-enabled','hapticEnabled');

const intSl=$('intensity-slider'), intV=$('intensity-val');
intSl.value=soundCfg.intensity; intV.textContent=soundCfg.intensity+'%';
intSl.addEventListener('input', () => { soundCfg.intensity=parseInt(intSl.value); intV.textContent=soundCfg.intensity+'%'; saveSoundCfg(); if (!state.isRunning) { applyIntensity(); renderTimeline(); } });

// ═══════════════════════════════════════════════════════════════════
//  ЭКСПОРТ / ИМПОРТ
// ═══════════════════════════════════════════════════════════════════
function exportProgram() {
    const prog = workoutsData[state.programIdx]; if (!prog) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({programs:[prog]},null,2)],{type:'application/json'}));
    a.download = `${prog.id||'workout'}.json`; a.click(); URL.revokeObjectURL(a.href);
}

$('btn-export-prog').addEventListener('click', exportProgram);
$('import-file').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    const sEl = $('import-status');
    try {
        const text = await file.text(), data = JSON.parse(text);
        if (!data.programs?.length) throw new Error('Нет массива programs');
        const bad = data.programs.find(p => !p || !p.name || !Array.isArray(p.protocol) || !p.protocol.length || p.protocol.some(s => !s || !(Number(s.time) > 0)));
        if (bad !== undefined) throw new Error(`у программы «${bad?.name || 'без названия'}» нет шагов или времени в них`);
        data.programs.forEach(p => { p._category = ''; p._file = ''; p._own = 1; });
        const own = [...ownPrograms(), ...data.programs]; let kept = true;
        try { localStorage.setItem(OWN_KEY, JSON.stringify(own)); } catch { kept = false; }
        workoutsData = workoutsData.concat(data.programs); populateSelect(); wSelect.value = state.programIdx;
        sEl.textContent = `✓ Добавлено: ${data.programs.map(p => p.name).join(', ')}${kept ? '. Лежит в «Выбрать программу» → «Все программы»' : '. Память браузера заполнена: после закрытия программа пропадёт'}`;
    } catch(err) { sEl.textContent = 'Ошибка: ' + err.message; }
    e.target.value = '';
});

$('btn-cache-refresh').addEventListener('click', refreshCacheList);
$('btn-save-cache').addEventListener('click', saveCacheEdit);
$('btn-delete-cache').addEventListener('click', deleteCacheEntry);
$('btn-cancel-edit').addEventListener('click', closeEditor);

$('btn-copy-prompt').addEventListener('click', async () => {
    const text = $('ai-prompt-text').textContent;
    try { await navigator.clipboard.writeText(text); } catch { const ta=document.createElement('textarea'); ta.value=text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    $('btn-copy-prompt').textContent = '✓ Скопировано'; setTimeout(() => { $('btn-copy-prompt').textContent = 'Скопировать промпт'; }, 2000);
});

document.addEventListener('visibilitychange', resumeAudioOnVisible);
