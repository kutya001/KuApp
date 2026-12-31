'use strict';
// ═══════════════════════════════════════════════════════════════════
//  ЗАГРУЗКА
// ═══════════════════════════════════════════════════════════════════
// Программы: правки администратора из базы (таблица content_docs) важнее файлов сайта. Без сети — последняя копия с сервера.
const DOCS_KEY = 'trainer_docs', OWN_KEY = 'mcgill_programs';      // OWN_KEY — программы, добавленные файлом на этом устройстве
const ownPrograms = () => { try { const l = JSON.parse(localStorage.getItem(OWN_KEY)); return Array.isArray(l) ? l.filter(p => p?.name && Array.isArray(p.protocol)) : []; } catch { return []; } };
let cloudDocs = {};
async function loadCloudDocs() {
    try { cloudDocs = JSON.parse(localStorage.getItem(DOCS_KEY)) || {}; } catch(e) { cloudDocs = {}; }
    if (!KuCloud.configured) return;
    const load = KuCloud.query(db => db.from('content_docs').select('path,content').like('path', 'workouts/%')).then(rows => {
        cloudDocs = Object.fromEntries(rows.map(r => [r.path, r.content]));
        try { localStorage.setItem(DOCS_KEY, JSON.stringify(cloudDocs)); } catch(e) {}
    }).catch(() => {});
    await Promise.race([load, new Promise(r => setTimeout(r, navigator.onLine === false ? 0 : 2500))]);
}
async function readDoc(name) {
    const path = 'workouts/' + name;
    if (cloudDocs[path] !== undefined) return cloudDocs[path];
    const r = await fetch('../../' + path);
    if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
    return r.json();
}

async function fetchWorkouts() {
    try {
        await loadCloudDocs();
        const raw = await readDoc('index.json');
        workoutsIndex = Array.isArray(raw) ? raw : [];
        workoutsData  = [];

        // Нормализуем: строка → {file:...}, объект остаётся как есть
        const normalized = workoutsIndex.map(e => typeof e === 'string' ? { file: e, title: e.replace('.json','').replace(/_/g,' ') } : e);

        // Уникальные файлы без дублей
        const seen  = new Set();
        const files = normalized.filter(e => { if (!e.file || seen.has(e.file)) return false; seen.add(e.file); return true; });

        const results = await Promise.allSettled(
            files.map(entry => readDoc(entry.file))
        );

        results.forEach((res, i) => {
            if (res.status === 'fulfilled' && res.value?.programs) {
                // Прикрепляем мета-данные из index (category и т.д.) к программе
                res.value.programs.forEach(prog => {
                    prog._category = files[i].category || '';
                    prog._file     = files[i].file || '';
                    workoutsData.push(prog);
                });
            } else {
                console.warn(`Не загружен ${files[i].file}:`, res.reason);
            }
        });

        workoutsData.push(...ownPrograms());
        if (!workoutsData.length) throw new Error('Нет программ');
        populateSelect();
        loadProgram(0);

        // Показываем кнопку выбора программы
        $('btn-select-program').style.display = 'flex';

        // Загружаем категории для модала
        fetchCategories();

    } catch(e) {
        console.error(e);
        wSelect.innerHTML = '<option value="">Ошибка загрузки</option>';
        uiPhTitle.textContent = 'Нет данных';
        infoCard.innerHTML = `<div style="color:var(--c-danger)">Не удалось загрузить workouts/index.json</div>`;
    }
}

async function fetchCategories() {
    try {
        categoriesData = await readDoc('categories.json');
    } catch(e) {
        // categories.json не обязателен — строим из данных
    }
    // Если файла нет — собираем уникальные категории из workoutsIndex
    if (!categoriesData.length) {
        const catSet = new Set(workoutsIndex.map(e => typeof e === 'object' ? (e.category || '') : '').filter(Boolean));
        categoriesData = [...catSet].map(id => ({ id, title: id, icon: '📋', color: '#5b8cff', description: '' }));
    }
}

function populateSelect() {
    wSelect.innerHTML = '';
    workoutsData.forEach((p, i) => {
        const o = document.createElement('option');
        o.value = i; o.textContent = p.name;
        wSelect.appendChild(o);
    });
}

function updateProgramNameDisplay(idx) {
    const name = workoutsData[idx]?.name || '';
    const el = $('workout-name-display');
    if (el) el.textContent = name;
}

function loadProgram(idx) {
    _hardStop();
    state.programIdx = idx; wSelect.value = idx;
    updateProgramNameDisplay(idx);
    const prog = workoutsData[idx];
    exDetails   = prog.exercisesDetails || {};
    rawProtocol = prog.protocol || [];
    applyIntensity();
    const etStr = typeof prog.estimatedTime === 'number' ? `${prog.estimatedTime} минут` : (prog.estimatedTime || '');
    uiPhTitle.textContent = etStr ? `⏱ ${etStr}` : '';
    updateDescModal(prog, etStr);
    resetUI();
}

function applyIntensity() {
    const f = soundCfg.intensity / 100;
    protocol  = rawProtocol.map(s => ({...s, time: Math.max(1, Math.round(s.time * f))}));
    totalTime = protocol.reduce((a, s) => a + s.time, 0);
}
