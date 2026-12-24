'use strict';
// ═══════════════════════════════════════════════════════════════════
//  ИСТОРИЯ
// ═══════════════════════════════════════════════════════════════════
function saveHistory({ done }) {
    try {
        const prog = workoutsData[state.programIdx]; if (!prog) return;
        const hist = JSON.parse(localStorage.getItem('mcgill_history') || '[]');
        hist.unshift({ name: prog.name, date: new Date().toISOString(), done, duration: Math.round(totalTime * (soundCfg.intensity / 100)) });
        if (hist.length > 100) hist.splice(100);
        localStorage.setItem('mcgill_history', JSON.stringify(hist));
    } catch {}
}

function calcStreak(hist) {
    const days = new Set(hist.filter(h => h.done).map(h => h.date.slice(0, 10)));
    let streak = 0, d = new Date();
    while (true) { const k = d.toISOString().slice(0, 10); if (days.has(k)) { streak++; d.setDate(d.getDate() - 1); } else break; }
    return streak;
}

function renderHistory() {
    const body = $('history-body');
    let hist; try { hist = JSON.parse(localStorage.getItem('mcgill_history') || '[]'); } catch { hist = []; }
    const streak = calcStreak(hist);
    let html = `<div class="hist-streak"><div class="hist-streak-num">${streak}</div><div class="hist-streak-lbl">дней подряд 🔥</div></div>`;
    if (!hist.length) { html += `<div class="hist-empty">Тренировок ещё не было. Начните прямо сейчас!</div>`; }
    else {
        html += hist.slice(0, 30).map(h => {
            const dt = new Date(h.date);
            const dts = dt.toLocaleDateString('ru-RU',{day:'numeric',month:'short'}) + ' ' + dt.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
            const dur = h.duration ? `${Math.floor(h.duration/60)}мин ${h.duration%60}с` : '';
            return `<div class="hist-item"><div class="hist-top"><div class="hist-name">${h.name}</div><div class="hist-status ${h.done?'done':'interrupted'}">${h.done?'✓ завершено':'✗ прервано'}</div></div><div class="hist-meta">${dts}${dur?' · '+dur:''}</div></div>`;
        }).join('');
        html += `<button class="btn-action danger" style="margin-top:10px" id="btn-clear-hist">Очистить историю</button>`;
    }
    body.innerHTML = html;
    const clr = $('btn-clear-hist');
    if (clr) clr.addEventListener('click', async () => { if (await KuArcade.confirm('Очистить всю историю?', { ok: 'Очистить', danger: true })) { try { localStorage.removeItem('mcgill_history'); } catch {} renderHistory(); } });
}

function updateDescModal(prog, etStr) {
    let exHtml = '';
    Object.keys(prog.exercisesDetails || {}).forEach(k => {
        if (['Переход','Финиш','Подготовка'].includes(k)) return;
        exHtml += `<div class="desc-ex-item"><div class="desc-ex-name">${k}</div><div class="desc-ex-goal">${prog.exercisesDetails[k].goal}</div></div>`;
    });
    $('desc-body').innerHTML = `<div class="desc-prog-name">${prog.name}</div><div class="desc-time">⏱ ${etStr}</div><div class="desc-body-text">${prog.description||''}</div><div class="desc-ex-title">Упражнения</div>${exHtml}`;
}
