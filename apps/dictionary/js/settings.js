'use strict';
/* ===== SETTINGS VIEW ===== */
function setSettingsTab(tab){
  ui.settingsTab=tab;
  document.querySelectorAll('#settings-tabs .stab').forEach(s=>s.classList.toggle('active',s.textContent.trim()==={general:'Общие',langs:'Языки',cats:'Категории',data:'Данные',impexp:'Импорт/Экспорт'}[tab]));
  renderSettings();
}

function renderSettings(){
  const c=document.getElementById('settings-content');
  if(!c)return;
  const tab=ui.settingsTab||'general';
  if(tab==='general') renderSettingsGeneral(c);
  else if(tab==='langs') renderSettingsLangs(c);
  else if(tab==='cats') renderSettingsCats(c);
  else if(tab==='data') renderSettingsData(c);
  else if(tab==='impexp') renderSettingsImpExp(c);
}

function renderSettingsGeneral(c){
  const role=Platform?.user?.getRole?.() || (currentUser?.role||'user').toLowerCase();
  const roleColor=role==='admin'?'var(--green)':'var(--orange)';
  const roleIcon=role==='admin'?'👑':'👤';
  c.innerHTML=`
    <div class="set-section">
      <h3>👤 Аккаунт</h3>
      <div class="set-row"><span>Пользователь</span><span class="badge">${esc(currentUser?.login||'—')}</span></div>
      <div class="set-row"><span>Роль</span><span class="badge" style="color:${roleColor};border-color:${roleColor}20">${roleIcon} ${role}</span></div>
    </div>
    <div class="set-section">
      <h3>📊 Статистика</h3>
      <div class="set-row"><span>Слов в кэше</span><span class="badge">${data.words.length}</span></div>
      <div class="set-row"><span>Прогресс</span><span class="badge">${Object.keys(progress).length} слов</span></div>
      <div class="set-row"><span>Языки</span><span class="badge">${data.languages.length}</span></div>
      <div class="set-row"><span>Категории</span><span class="badge">${data.categories.length}</span></div>
    </div>
    <button class="btn btn-ghost mt8" onclick="Platform?.ui?.openSettings?.()">⚙️ Настройки платформы</button>
    <button class="btn btn-red mt8" onclick="clearProgress()">🗑 Сбросить прогресс</button>`;
}

function renderSettingsLangs(c){
  if(!isAdmin()){c.innerHTML=adminOnly();return}
  let html='<div class="set-section"><h3>🌍 Языки</h3><div class="tag-list">';
  data.languages.forEach((l,i)=>{
    html+=`<span class="tag">${esc(l.name)} (${esc(l.code)}) <button class="edit" onclick="openEditLang(${i})">✏</button></span>`;
  });
  html+=`</div><button class="btn btn-sm btn-primary mt8" onclick="openAddLang()">+ Добавить язык</button></div>`;
  c.innerHTML=html;
}

function renderSettingsCats(c){
  if(!isAdmin()){c.innerHTML=adminOnly();return}
  let html='<div class="set-section"><h3>📂 Категории</h3><div class="tag-list">';
  data.categories.forEach((cat,i)=>{
    html+=`<span class="tag">${esc(cat.icon)} ${esc(cat.name)} <button class="edit" onclick="openEditCat(${i})">✏</button></span>`;
  });
  html+=`</div><button class="btn btn-sm btn-primary mt8" onclick="openAddCat()">+ Добавить категорию</button></div>`;
  c.innerHTML=html;
}

function renderSettingsData(c){
  if(!isAdmin()){c.innerHTML=adminOnly();return}
  const catsOpts=data.categories.map(cat=>`<option value="${esc(cat.id)}">${esc(cat.icon+' '+cat.name)}</option>`).join('');
  c.innerHTML=`
    <div class="set-section">
      <h3>📝 Массовый импорт</h3>
      <div class="input-group"><label>Категория</label><select id="imp-cat">${catsOpts}</select></div>
      <div class="input-group"><label>Слова (формат: слово|перевод|транскрипция)</label><textarea id="imp-text" rows="6" placeholder="apple|яблоко|ˈæpəl"></textarea></div>
      <button class="btn btn-sm btn-primary" onclick="bulkImport()">Импортировать</button>
      <div class="prompt-box mt8" id="import-prompt">Пример:\napple|яблоко|ˈæpəl\nbanana|банан|bəˈnænə\ncat|кошка</div>
    </div>`;
}

function adminOnly(){
  return `<div class="empty"><div class="em-icon">🔒</div><p style="color:var(--tx2)">Только для администраторов</p><p style="font-size:.72rem;color:var(--tx3)">Текущая роль: ${esc(Platform?.user?.getRole?.() || currentUser?.role || 'user')}</p></div>`;
}

function renderSettingsImpExp(c){
  if(!isAdmin()){c.innerHTML=adminOnly();return}
  const langsOpts=data.languages.map(l=>`<option value="${esc(l.code)}">${esc(l.name)}</option>`).join('');
  const catsOpts='<option value="">Все категории</option>'+data.categories.map(cat=>`<option value="${esc(cat.id)}">${esc(cat.icon+' '+cat.name)}</option>`).join('');
  const promptCatsOpts='<option value="">— выбрать —</option>'+data.categories.map(cat=>`<option value="${esc(cat.id)}">${esc(cat.icon+' '+cat.name)}</option>`).join('');
  c.innerHTML=`
    <div class="set-section">
      <h3>📤 Экспорт JSON</h3>
      <div class="input-group"><label>Язык (от)</label><select id="exp-lf">${langsOpts}</select></div>
      <div class="input-group"><label>Язык (до)</label><select id="exp-lt">${langsOpts}</select></div>
      <div class="input-group"><label>Категория</label><select id="exp-cat">${catsOpts}</select></div>
      <button class="btn btn-sm btn-primary mb8" onclick="exportJSON()">Скачать JSON</button>
      <button class="btn btn-sm btn-ghost" onclick="exportToClipboard()">📋 Копировать в буфер</button>
    </div>
    <div class="set-section">
      <h3>📥 Импорт JSON</h3>
      <p style="font-size:.78rem;color:var(--tx2);margin-bottom:10px">Умный импорт: новые слова добавятся, существующие обновятся, дубликаты пропустятся</p>
      <input type="file" id="imp-file" accept=".json" onchange="onImportFile(event)" style="display:none">
      <div class="flex-c gap8 mb8">
        <button class="btn btn-sm btn-primary" onclick="document.getElementById('imp-file').click()">📂 Выбрать файл .json</button>
        <button class="btn btn-sm btn-ghost" onclick="togglePasteArea()">📋 Вставить текст</button>
      </div>
      <div id="imp-paste-wrap" style="display:none">
        <div class="input-group" style="margin-bottom:8px"><label>Вставьте JSON</label><textarea id="imp-paste-text" rows="7" placeholder='{"langFrom":"ru","langTo":"en","words":[...]}'></textarea></div>
        <div id="imp-check-result" style="margin-bottom:4px"></div>
        <div class="flex-c gap8">
          <button class="btn btn-sm btn-ghost" onclick="checkImport()">🔍 Проверить</button>
          <button class="btn btn-sm btn-primary" onclick="importFromPaste()">📥 Импортировать</button>
        </div>
      </div>
    </div>
    <div class="set-section">
      <h3>🤖 Промт для ИИ</h3>
      <p style="font-size:.78rem;color:var(--tx2);margin-bottom:12px">Скопируйте промт, вставьте в ChatGPT / Claude / Gemini — и загрузите полученный JSON через импорт выше.</p>
      <div class="input-group"><label>Категория</label><select id="ai-prompt-cat" onchange="refreshAiPrompt()">${promptCatsOpts}</select></div>
      <div class="row mb8">
        <div class="input-group"><label>Язык (от)</label><select id="ai-prompt-lf" onchange="refreshAiPrompt()">${langsOpts}</select></div>
        <div class="input-group"><label>Язык (до)</label><select id="ai-prompt-lt" onchange="refreshAiPrompt()">${langsOpts}</select></div>
      </div>
      <div class="input-group"><label>Количество слов</label><input type="number" id="ai-prompt-count" value="30" min="5" max="200" oninput="refreshAiPrompt()"></div>
      <div class="prompt-box" id="ai-prompt-box"></div>
      <button class="btn btn-sm btn-primary" onclick="copyAiPrompt()">📋 Скопировать промт</button>
    </div>`;
  document.getElementById('exp-lf').value=ui.langFrom;
  document.getElementById('exp-lt').value=ui.langTo;
  document.getElementById('ai-prompt-lf').value=ui.langFrom;
  document.getElementById('ai-prompt-lt').value=ui.langTo;
  refreshAiPrompt();
}

function refreshAiPrompt(){
  const box=document.getElementById('ai-prompt-box');
  if(!box)return;
  const lfCode=document.getElementById('ai-prompt-lf')?.value||ui.langFrom;
  const ltCode=document.getElementById('ai-prompt-lt')?.value||ui.langTo;
  const catSel=document.getElementById('ai-prompt-cat')?.value||'';
  const count=parseInt(document.getElementById('ai-prompt-count')?.value)||30;
  const lfName=data.languages.find(l=>l.code===lfCode)?.name||lfCode;
  const ltName=data.languages.find(l=>l.code===ltCode)?.name||ltCode;
  const catObj=data.categories.find(c=>c.id===catSel);
  const catDesc=catObj?`тема/категория: «${catObj.name}»`:'любую одну тему на твой выбор (укажи её в поле category)';
  const existingWords=data.words
    .filter(w=>w.langFrom===lfCode&&w.langTo===ltCode&&(!catSel||w.category===catSel))
    .slice(0,10).map(w=>w.wordFrom).join(', ');
  const avoidLine=existingWords?`\nИсключи уже имеющиеся слова (примеры): ${existingWords}.`:'';
  const prompt=`Сгенерируй ${count} слов для изучения языка.
Язык оригинала: ${lfName} (код: ${lfCode})
Язык перевода: ${ltName} (код: ${ltCode})
Тема: ${catDesc}${avoidLine}

Верни ТОЛЬКО валидный JSON без пояснений, строго в формате:
{
  "langFrom": "${lfCode}",
  "langTo": "${ltCode}",
  "category": "${catSel||'<id_категории>'}",
  "words": [
    { "category": "${catSel||'<id_категории>'}", "wordFrom": "слово на ${lfName}", "wordTo": "перевод на ${ltName}", "transcription": "транскрипция (если есть, иначе пустая строка)" }
  ]
}

Правила:
- wordFrom — слово/фраза на ${lfName}
- wordTo — точный перевод на ${ltName}
- transcription — произношение wordTo в IPA или пустая строка ""
- category — ровно одно значение для всех слов: ${catSel?`"${catSel}"`:'id категории латиницей, например "food"'}
- Никакого текста вне JSON, никаких markdown-блоков`;
  box.textContent=prompt;
}

function copyAiPrompt(){
  const box=document.getElementById('ai-prompt-box');
  if(!box||!box.textContent){toast('Сначала настройте параметры','err');return}
  navigator.clipboard.writeText(box.textContent)
    .then(()=>toast('Промт скопирован в буфер обмена','ok'))
    .catch(()=>toast('Не удалось скопировать','err'));
}

function parseImportRaw(raw){
  let text=raw.trim();
  // Strip markdown code fences (```json ... ``` or ``` ... ```)
  const mdMatch=text.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/i);
  if(mdMatch)text=mdMatch[1].trim();
  let json;
  try{json=JSON.parse(text);}catch(e){
    const msg=String(e.message||e);
    const posMatch=msg.match(/position (\d+)/);
    let detail=msg;
    if(posMatch){
      const i=parseInt(posMatch[1]);
      const from=Math.max(0,i-30),to=Math.min(text.length,i+30);
      const snippet=text.slice(from,to).replace(/\n/g,' ');
      const arrow=' '.repeat(Math.min(i-from,59));
      detail=`${msg}\n\nКонтекст: ...${snippet}...\n           ${arrow}^`;
    }
    return{ok:false,error:detail};
  }
  if(typeof json!=='object'||json===null||Array.isArray(json))
    return{ok:false,error:'Корень JSON должен быть объектом { ... }, а не массивом или примитивом'};
  if(!('words' in json))
    return{ok:false,error:'Отсутствует обязательное поле "words".\nОжидаемый формат:\n{"langFrom":"ru","langTo":"en","words":[...]}'};
  if(!Array.isArray(json.words))
    return{ok:false,error:`Поле "words" должно быть массивом [...], получено: ${typeof json.words}`};
  if(json.words.length===0)
    return{ok:false,error:'Массив "words" пустой — нечего импортировать'};
  return{ok:true,json};
}

function checkImport(){
  const raw=document.getElementById('imp-paste-text')?.value.trim();
  const box=document.getElementById('imp-check-result');
  if(!raw){if(box)box.innerHTML='<div style="color:var(--red);font-size:.78rem;padding:4px 0">Вставьте JSON-текст в поле выше</div>';return;}
  const result=parseImportRaw(raw);
  if(!result.ok){
    _pendingImport=null;
    if(box)box.innerHTML=`<div style="background:rgba(255,68,102,.1);border:1px solid rgba(255,68,102,.3);border-radius:8px;padding:12px;font-family:monospace;font-size:.7rem;color:var(--red);white-space:pre-wrap;word-break:break-word;margin-bottom:4px">${esc(result.error)}</div>`;
    return;
  }
  const json=result.json;
  const lf=json.langFrom||ui.langFrom;
  const lt=json.langTo||ui.langTo;
  let newCount=0,changedCount=0,duplicateCount=0,invalidCount=0;
  const invalidRows=[];
  json.words.forEach((w,i)=>{
    if(!w.wordFrom||!w.wordTo){invalidCount++;invalidRows.push(`#${i+1}: ${JSON.stringify(w).slice(0,80)}`);return;}
    const ex=data.words.find(x=>x.langFrom===lf&&x.langTo===lt&&x.wordFrom.toLowerCase()===w.wordFrom.toLowerCase());
    if(ex){if(ex.wordTo===w.wordTo&&ex.transcription===(w.transcription||''))duplicateCount++;else changedCount++;}
    else newCount++;
  });
  _pendingImport=json;
  const lfName=getLangName(lf),ltName=getLangName(lt);
  let invHtml='';
  if(invalidRows.length)invHtml=`<div style="margin-top:8px"><div style="font-size:.68rem;color:var(--tx2);margin-bottom:4px">Неверные строки (нет wordFrom / wordTo):</div><div style="background:var(--sf3);border-radius:6px;padding:8px;font-family:monospace;font-size:.65rem;color:var(--red);max-height:80px;overflow-y:auto;white-space:pre-wrap">${esc(invalidRows.slice(0,5).join('\n'))}${invalidRows.length>5?`\n...ещё ${invalidRows.length-5}`:''}</div></div>`;
  if(box)box.innerHTML=`<div style="background:var(--sf3);border:1px solid var(--bd);border-radius:8px;padding:12px;margin-bottom:4px"><div style="font-size:.72rem;color:var(--tx2);margin-bottom:8px">${esc(lfName)} → ${esc(ltName)} · В файле: ${json.words.length} слов</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center"><div style="background:rgba(0,229,160,.1);border:1px solid rgba(0,229,160,.3);border-radius:6px;padding:8px"><div style="font-size:1.2rem;font-weight:800;color:var(--green)">${newCount}</div><div style="font-size:.6rem;color:var(--tx2)">Новых</div></div><div style="background:rgba(91,140,255,.1);border:1px solid rgba(91,140,255,.3);border-radius:6px;padding:8px"><div style="font-size:1.2rem;font-weight:800;color:var(--blue)">${changedCount}</div><div style="font-size:.6rem;color:var(--tx2)">Обновятся</div></div><div style="background:rgba(255,255,255,.05);border:1px solid var(--bd);border-radius:6px;padding:8px"><div style="font-size:1.2rem;font-weight:800;color:var(--tx2)">${duplicateCount}</div><div style="font-size:.6rem;color:var(--tx2)">Дубликатов</div></div><div style="background:rgba(255,68,102,.1);border:1px solid rgba(255,68,102,.3);border-radius:6px;padding:8px"><div style="font-size:1.2rem;font-weight:800;color:var(--red)">${invalidCount}</div><div style="font-size:.6rem;color:var(--tx2)">Неверных</div></div></div>${invHtml}</div>`;
}

function togglePasteArea(){
  const w=document.getElementById('imp-paste-wrap');
  if(!w)return;
  const show=w.style.display==='none';
  w.style.display=show?'block':'none';
  if(show)document.getElementById('imp-paste-text').focus();
}

function importFromPaste(){
  const raw=document.getElementById('imp-paste-text')?.value.trim();
  if(!raw){toast('Вставьте JSON-текст','err');return}
  const result=parseImportRaw(raw);
  if(!result.ok){
    const box=document.getElementById('imp-check-result');
    if(box)box.innerHTML=`<div style="background:rgba(255,68,102,.1);border:1px solid rgba(255,68,102,.3);border-radius:8px;padding:12px;font-family:monospace;font-size:.7rem;color:var(--red);white-space:pre-wrap;word-break:break-word;margin-bottom:4px">${esc(result.error)}</div>`;
    toast('Ошибка формата JSON','err');
    return;
  }
  importJSON(result.json);
  _pendingImport=null;
  document.getElementById('imp-paste-text').value='';
  const b=document.getElementById('imp-check-result');if(b)b.innerHTML='';
  document.getElementById('imp-paste-wrap').style.display='none';
}

async function clearProgress(){
  if(!await KuArcade.confirm('Сбросить весь прогресс?',{ok:'Сбросить',danger:true})) return;
  progress={};
  saveProgress();
  toast('Прогресс сброшен','ok');
  renderSettings();
}
