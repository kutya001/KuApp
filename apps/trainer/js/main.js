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
