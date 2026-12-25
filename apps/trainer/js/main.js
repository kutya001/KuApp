'use strict';
// ═══════════════════════════════════════════════════════════════════
//  ИНИЦИАЛИЗАЦИЯ
// ═══════════════════════════════════════════════════════════════════
loadSoundCfg();
fetchWorkouts();

if (false && 'serviceWorker' in navigator) { // SW handled by platform
    // SW registration disabled in iframe
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => {
                swRegistration = reg;
                console.log('SW:', reg.scope);
                if (reg.waiting) $('btn-update').classList.add('has-update');
                reg.addEventListener('updatefound', () => {
                    const nw = reg.installing;
                    nw.addEventListener('statechange', () => {
                        if (nw.state === 'installed' && navigator.serviceWorker.controller) $('btn-update').classList.add('has-update');
                    });
                });
            })
            .catch(e => console.error('SW error:', e));
    });
}

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы на главном экране, платформа закроет приложение ═══ */
async function askStop() {
    if (!await KuArcade.confirm('Тренировка на паузе. В истории она останется как прерванная.', { title: 'ЗАКОНЧИТЬ ТРЕНИРОВКУ?', ok: 'Закончить', cancel: 'Остаться' }) || state.isRunning) return;
    saveHistory({ done: false }); _hardStop(); resetUI();
}
window.kuBack = () => {
    const modal = [...document.querySelectorAll('.modal-backdrop.open')].pop();
    if (document.body.classList.contains('sidebar-open')) closeSidebar();
    else if (modal && modal.id === 'modal-programs' && programsModalScreen === 'list') {
        programsModalScreen = 'categories'; renderProgramsModal();                 // список → категории
        if (programsModalScreen === 'list') closeModal(modal.id);                  // категорий нет — закрыть окно
    } else if (modal && modal.id === 'modal-cache' && $('cache-editor').classList.contains('open')) closeEditor();
    else if (modal) closeModal(modal.id);
    else if (state.isRunning) pauseTimer();
    else if (state.stepIdx < protocol.length && (state.stepIdx > 0 || state.timeLeft > 0)) askStop();      // тренировка на паузе
    else return false;
    return true;
};
