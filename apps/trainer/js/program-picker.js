'use strict';
// ═══════════════════════════════════════════════════════════════════
//  МОДАЛ ВЫБОРА ПРОГРАММЫ — КАТЕГОРИИ
// ═══════════════════════════════════════════════════════════════════
let programsModalScreen = 'categories'; // 'categories' | 'list'
let programsActiveCat = null;

function renderProgramsModal() {
    const body   = $('programs-body');
    const titleEl = $('programs-modal-title');

    if (programsModalScreen === 'categories') {
        titleEl.textContent = 'Выбрать программу';

        // Собираем категории + программы без категории
        const indexed = workoutsIndex
            .filter(e => typeof e === 'object' && e.file)
            .map(entry => ({ ...entry }));

        // Определяем категории которые реально используются
        const usedCats = new Set(indexed.map(e => e.category).filter(Boolean));

        // Программы без категории
        const uncategorized = indexed.filter(e => !e.category);

        // Если всё без категорий или одна категория — показываем сразу список
        if (usedCats.size === 0) {
            programsModalScreen = 'list';
            programsActiveCat   = null;
            renderProgramsModal();
            return;
        }

        let html = '<div class="wcat-grid">';
        categoriesData.filter(c => usedCats.has(c.id)).forEach(cat => {
            const count = indexed.filter(e => e.category === cat.id).length;
            html += `<div class="wcat-card" data-cat="${esc(cat.id)}" style="--_c:${esc(cat.color||'#5b8cff')};">
                <div class="wcat-icon">${esc(cat.icon || '📋')}</div>
                <div class="wcat-title">${esc(cat.title)}</div>
                <div class="wcat-desc">${esc(cat.description)}</div>
                <div class="wcat-count" style="color:${esc(cat.color||'#5b8cff')};border-color:${esc(cat.color||'#5b8cff')}40;">${count} прогр.</div>
            </div>`;
        });
        html += '</div>';

        // Добавляем кнопку "Все программы" если есть некатегоризованные или хочется видеть всё
        html += `<button class="btn-action outline" style="margin-top:12px;" data-cat="__all">Все программы (${workoutsData.length})</button>`;

        body.innerHTML = html;

        body.querySelectorAll('[data-cat]').forEach(el => {
            el.addEventListener('click', () => {
                programsActiveCat   = el.dataset.cat === '__all' ? null : el.dataset.cat;
                programsModalScreen = 'list';
                renderProgramsModal();
            });
        });

    } else {
        // СПИСОК ПРОГРАММ в категории
        const cat = categoriesData.find(c => c.id === programsActiveCat);
        titleEl.textContent = cat ? cat.title : 'Все программы';

        const filtered = programsActiveCat
            ? workoutsData.filter(p => p._category === programsActiveCat)
            : workoutsData;

        let html = `<button class="modal-back-btn" id="programs-back-btn">← Назад</button>
            <div class="wprog-list">`;

        filtered.forEach(prog => {
            const idx = workoutsData.indexOf(prog);
            const isCurrent = idx === state.programIdx;
            // Найти мета из index
            const meta = workoutsIndex.find(e => typeof e === 'object' && e.file === prog._file) || {};
            html += `<div class="wprog-item ${isCurrent ? 'wprog-item-active' : ''}" data-idx="${idx}" style="${isCurrent ? 'border-color:var(--c-prep);' : ''}">
                <div class="wprog-item-title">${esc(prog.name)}${isCurrent ? ' ✓' : ''}</div>
                <div class="wprog-item-desc">${esc(meta.description || prog.description)}</div>
                <div class="wprog-item-meta">
                    ${prog.estimatedTime ? `<span class="wprog-tag">⏱ ${esc(prog.estimatedTime)}</span>` : ''}
                    ${meta.category ? `<span class="wprog-tag">${esc(categoriesData.find(c => c.id === meta.category)?.title || meta.category)}</span>` : ''}
                    ${prog._own ? '<button type="button" class="wprog-tag wprog-del">Убрать</button>' : ''}
                </div>
            </div>`;
        });

        html += '</div>';

        if (!filtered.length) {
            html += '<div style="color:var(--text-3);font-size:0.82rem;text-align:center;padding:24px 0">Нет программ</div>';
        }

        body.innerHTML = html;

        $('programs-back-btn').addEventListener('click', () => {
            programsModalScreen = 'categories';
            renderProgramsModal();
        });

        body.querySelectorAll('.wprog-item[data-idx]').forEach(el => {
            el.querySelector('.wprog-del')?.addEventListener('click', async e => { e.stopPropagation(); dropOwn(+el.dataset.idx); });
            el.addEventListener('click', async () => {
                const idx = parseInt(el.dataset.idx);
                if ((state.isRunning || state.stepIdx > 0) && !await KuArcade.confirm('Сменить программу? Прогресс сбросится.', { ok: 'Сменить' })) return;
                if (state.stepIdx > 0 && !state.isRunning) saveHistory({ done: false });
                closeModal('modal-programs');
                loadProgram(idx);
            });
        });
    }
}

/** Убрать программу, добавленную файлом. */
async function dropOwn(idx) {
    const prog = workoutsData[idx], busy = idx === state.programIdx && (state.isRunning || state.stepIdx > 0);
    if (busy) return showToast('Сначала закончите тренировку');
    if (!await KuArcade.confirm(`Программа «${prog.name}» исчезнет из списка.`, { title: 'УБРАТЬ ПРОГРАММУ?', ok: 'Убрать', danger: true })) return;
    const at = workoutsData.slice(0, idx).filter(p => p._own).length, was = state.programIdx;
    try { localStorage.setItem(OWN_KEY, JSON.stringify(ownPrograms().filter((p, i) => i !== at))); } catch {}
    workoutsData.splice(idx, 1); populateSelect();
    if (was === idx) loadProgram(0); else { if (was > idx) state.programIdx--; wSelect.value = state.programIdx; }
    renderProgramsModal();
}

// Открытие модала программ — сбрасываем на экран категорий
function openProgramsModal() {
    programsModalScreen = 'categories';
    programsActiveCat   = null;
    renderProgramsModal();
    openModal('modal-programs');
}

$('btn-select-program').addEventListener('click', openProgramsModal);
