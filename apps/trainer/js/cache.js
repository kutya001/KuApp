'use strict';
// ═══════════════════════════════════════════════════════════════════
//  КЭШ
// ═══════════════════════════════════════════════════════════════════
let editingUrl = null;
async function getCacheName() { if (!('caches' in window)) return null; const keys = await caches.keys(); return keys.length ? keys[keys.length - 1] : null; }

async function refreshCacheList() {
    const sEl=$('cache-status'), lEl=$('cache-file-list'), cc=$('cs-count'), cs=$('cs-size');
    sEl.textContent='Загрузка…'; lEl.innerHTML=''; closeEditor();
    if (!('caches' in window)) { sEl.textContent='Cache API недоступен.'; cc.textContent=cs.textContent='—'; return; }
    const cn = await getCacheName();
    if (!cn) { sEl.textContent='Кэш пуст.'; cc.textContent='0'; cs.textContent='0 B'; return; }
    const cache = await caches.open(cn), keys = await cache.keys(); let bytes = 0;
    const items = await Promise.all(keys.map(async req => { const res=await cache.match(req),blob=res?await res.clone().blob():null; bytes+=blob?.size||0; return {url:req.url,size:blob?.size||0,type:blob?.type||''}; }));
    cc.textContent=items.length; cs.textContent=formatBytes(bytes); sEl.textContent=`Кэш: ${cn}`;
    items.forEach(item => {
        const div=document.createElement('div'); div.className='cache-file-item';
        const name=item.url.split('/').pop()||item.url, isJson=item.url.endsWith('.json');
        div.innerHTML=`<span class="cache-file-name" title="${item.url}">${name}</span><span class="cache-file-type">${isJson?'JSON':item.type.split('/')[1]||'file'}</span><span style="font-size:0.65rem;color:var(--text-3)">${formatBytes(item.size)}</span>${isJson?`<span class="cache-file-edit" data-url="${item.url}">✏ Ред.</span>`:''}`;
        if (isJson) div.querySelector('.cache-file-edit').addEventListener('click', e => { e.stopPropagation(); openCacheEditor(item.url); });
        lEl.appendChild(div);
    });
}

async function openCacheEditor(url) {
    editingUrl = url;
    const cn = await getCacheName(); if (!cn) return;
    const cache = await caches.open(cn), res = await cache.match(url); if (!res) return;
    $('cache-editor-label').textContent = '✏ ' + url.split('/').pop();
    $('cache-editor-ta').value = await res.text(); $('cache-editor-err').textContent = '';
    $('cache-editor').classList.add('open'); $('cache-editor').scrollIntoView({behavior:'smooth',block:'start'});
}

function closeEditor() { editingUrl = null; $('cache-editor').classList.remove('open'); $('cache-editor-ta').value = ''; $('cache-editor-err').textContent = ''; }

async function saveCacheEdit() {
    if (!editingUrl) return;
    const raw = $('cache-editor-ta').value;
    try { JSON.parse(raw); } catch(e) { $('cache-editor-err').textContent = 'Невалидный JSON: ' + e.message; return; }
    const cn = await getCacheName(); if (!cn) return;
    await (await caches.open(cn)).put(editingUrl, new Response(raw, {headers:{'Content-Type':'application/json'}}));
    $('cache-status').textContent = `✓ Сохранено: ${editingUrl.split('/').pop()}`; closeEditor(); refreshCacheList();
}

async function deleteCacheEntry() {
    if (!editingUrl) return;
    const cn = await getCacheName(); if (!cn) return;
    const url = editingUrl;
    if (!await KuArcade.confirm(`Удалить из кэша: ${url.split('/').pop()}?`, { ok: 'Удалить', danger: true })) return;
    await (await caches.open(cn)).delete(url);
    $('cache-status').textContent = '✓ Удалено'; closeEditor(); refreshCacheList();
}

const formatBytes = b => b < 1024 ? `${b} B` : b < 1048576 ? `${(b/1024).toFixed(1)} KB` : `${(b/1048576).toFixed(2)} MB`;

// ═══════════════════════════════════════════════════════════════════
//  ОБНОВЛЕНИЕ ПРИЛОЖЕНИЯ
// ═══════════════════════════════════════════════════════════════════
let swRegistration = null;

async function updateApp() {
    const btn = $('btn-update');
    btn.classList.add('spinning'); btn.title = 'Обновление…';
    try {
        if ('serviceWorker' in navigator) {
            const reg = swRegistration || await navigator.serviceWorker.getRegistration();
            if (reg) await reg.unregister();
        }
        await Promise.all((await caches.keys()).map(k => caches.delete(k)));
        showToast('✓ Обновлено! Перезагрузка…');
        btn.classList.remove('spinning', 'has-update');
        setTimeout(() => location.reload(true), 600);
    } catch(e) { btn.classList.remove('spinning'); btn.title = 'Ошибка'; showToast('Ошибка обновления'); }
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => { $('btn-update').classList.add('has-update'); });
}
$('btn-update').addEventListener('click', updateApp);
if ($('sb-update-app')) $('sb-update-app').addEventListener('click', updateApp);
if ($('dn-update-app')) $('dn-update-app').addEventListener('click', updateApp);

// ═══════════════════════════════════════════════════════════════════
//  ИГРЫ — удалены (trainer — самостоятельное приложение тренировок)
// ═══════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════
//  НАВИГАЦИЯ
// ═══════════════════════════════════════════════════════════════════
// tab navigation removed — only workout tab remains

function openSidebar()  { document.body.classList.add('sidebar-open'); }
function closeSidebar() { document.body.classList.remove('sidebar-open'); }

$('btn-menu').addEventListener('click', () => document.body.classList.contains('sidebar-open') ? closeSidebar() : openSidebar());
$('btn-sb-close').addEventListener('click', closeSidebar);
$('sidebar-backdrop').addEventListener('click', closeSidebar);

// ═══════════════════════════════════════════════════════════════════
//  МОДАЛЫ
// ═══════════════════════════════════════════════════════════════════
function openModal(id) {
    $(id).classList.add('open');
    if (id === 'modal-cache') refreshCacheList();
    if (id === 'modal-history') renderHistory();
}
function closeModal(id) { $(id).classList.remove('open'); }

document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
document.querySelectorAll('.modal-backdrop').forEach(m => m.addEventListener('click', e => { if (e.target === m) closeModal(m.id); }));

document.querySelectorAll('[data-modal]').forEach(item => {
    item.addEventListener('click', () => {
        closeSidebar();
        if (item.dataset.modal === 'modal-programs') { openProgramsModal(); }
        else { openModal(item.dataset.modal); }
    });
});
