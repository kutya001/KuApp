'use strict';
/* ===== MODALS: ADD LANGUAGE / CATEGORY / WORD ===== */
function showModal(html){
  const m=document.getElementById('modal');
  m.innerHTML=html;
  document.getElementById('modal-bg').classList.add('show');
}
function closeModal(){document.getElementById('modal-bg').classList.remove('show')}
document.getElementById('modal-bg').addEventListener('click',e=>{if(e.target===e.currentTarget)closeModal()});

function openAddLang(){
  if(!editGuard())return;
  showModal(`
    <h3>Добавить язык</h3>
    <div class="input-group"><label>Код (en, ko, fr...)</label><input type="text" id="m-lcode" maxlength="5" placeholder="en"></div>
    <div class="input-group"><label>Название</label><input type="text" id="m-lname" placeholder="English"></div>
    <button class="btn btn-primary" onclick="addLang()">Добавить</button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);
}
async function addLang(){
  const code=document.getElementById('m-lcode').value.trim().toLowerCase();
  const name=document.getElementById('m-lname').value.trim();
  if(!code||!name){toast('Заполните все поля','err');return}
  showLoader(true);
  try{
    await DictApi.add('dict_languages',[{code,name}]);
    data.languages.push({code,name});
    saveCache();initLangSelectors();
    toast('Язык добавлен','ok');closeModal();
    if(ui.view==='settings') renderSettings();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}

function openAddCat(){
  if(!editGuard())return;
  showModal(`
    <h3>Добавить категорию</h3>
    <div class="input-group"><label>ID (латиница)</label><input type="text" id="m-catid" placeholder="food"></div>
    <div class="input-group"><label>Название</label><input type="text" id="m-catname" placeholder="Еда"></div>
    <div class="input-group"><label>Иконка (эмодзи)</label><input type="text" id="m-caticon" maxlength="4" placeholder="🍕"></div>
    <button class="btn btn-primary" onclick="addCat()">Добавить</button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);
}
async function addCat(){
  const id=document.getElementById('m-catid').value.trim().toLowerCase();
  const name=document.getElementById('m-catname').value.trim();
  const icon=document.getElementById('m-caticon').value.trim()||'📁';
  if(!id||!name){toast('Заполните ID и название','err');return}
  showLoader(true);
  try{
    await DictApi.add('dict_categories',[{id,name,icon}]);
    data.categories.push({id,name,icon});
    saveCache();
    toast('Категория добавлена','ok');closeModal();
    if(ui.view==='settings') renderSettings();
    if(ui.view==='home') renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}

function openAddWord(){
  if(!editGuard())return;
  const catsOpts=data.categories.map(c=>`<option value="${esc(c.id)}">${esc(c.icon+' '+c.name)}</option>`).join('');
  const langsOpts=data.languages.map(l=>`<option value="${esc(l.code)}">${esc(l.name)}</option>`).join('');
  showModal(`
    <h3>Добавить слово</h3>
    <div class="input-group"><label>Категория</label><select id="m-wcat">${catsOpts}</select></div>
    <div class="row">
      <div class="input-group"><label>Язык (от)</label><select id="m-wlf">${langsOpts}</select></div>
      <div class="input-group"><label>Язык (до)</label><select id="m-wlt">${langsOpts}</select></div>
    </div>
    <div class="input-group"><label>Слово (оригинал)</label><input type="text" id="m-wfrom" placeholder="Яблоко"></div>
    <div class="input-group"><label>Перевод</label><input type="text" id="m-wto" placeholder="Apple"></div>
    <div class="input-group"><label>Транскрипция (необязательно)</label><input type="text" id="m-wtr" placeholder="ˈæpəl"></div>
    <button class="btn btn-primary" onclick="addWord()">Добавить</button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);
  if(ui.category){document.getElementById('m-wcat').value=ui.category}
  document.getElementById('m-wlf').value=ui.langFrom;
  document.getElementById('m-wlt').value=ui.langTo;
}

async function addWord(){
  const cat=document.getElementById('m-wcat').value;
  const lf=document.getElementById('m-wlf').value;
  const lt=document.getElementById('m-wlt').value;
  const wf=document.getElementById('m-wfrom').value.trim();
  const wt=document.getElementById('m-wto').value.trim();
  const tr=document.getElementById('m-wtr').value.trim();
  if(!wf||!wt){toast('Введите слово и перевод','err');return}
  showLoader(true);
  try{
    const [row]=await DictApi.add('dict_words',[wordToRow({category:cat,langFrom:lf,wordFrom:wf,langTo:lt,wordTo:wt,transcription:tr})]);
    data.words.push(wordFromRow(row));
    saveCache();
    toast('Слово добавлено','ok');
    // Clear inputs for next word
    document.getElementById('m-wfrom').value='';
    document.getElementById('m-wto').value='';
    document.getElementById('m-wtr').value='';
    document.getElementById('m-wfrom').focus();
    if(ui.view==='words') renderWords();
    if(ui.view==='home') renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}

/* ===== EDIT / DELETE LANGUAGE ===== */
function openEditLang(idx){
  if(!editGuard())return;
  const l=data.languages[idx];if(!l)return;
  showModal(`
    <h3>Редактировать язык</h3>
    <div class="input-group"><label>Код</label><input type="text" id="m-el-code" value="${esc(l.code)}" maxlength="5"></div>
    <div class="input-group"><label>Название</label><input type="text" id="m-el-name" value="${esc(l.name)}"></div>
    <button class="btn btn-primary" onclick="saveLang(${idx})">Сохранить</button>
    <button class="btn btn-red mt8" onclick="deleteLang(${idx})">Удалить</button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);
}
async function saveLang(idx){
  const code=document.getElementById('m-el-code').value.trim().toLowerCase();
  const name=document.getElementById('m-el-name').value.trim();
  if(!code||!name){toast('Заполните все поля','err');return}
  showLoader(true);
  try{
    await DictApi.save('dict_languages','code',data.languages[idx].code,{code,name});
    data.languages[idx]={code,name};saveCache();initLangSelectors();
    toast('Язык обновлён','ok');closeModal();if(ui.view==='settings')renderSettings();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}
async function deleteLang(idx){
  if(!await KuArcade.confirm('Удалить язык «'+data.languages[idx].name+'»?',{ok:'Удалить',danger:true}))return;
  showLoader(true);
  try{
    await DictApi.remove('dict_languages','code',data.languages[idx].code);
    data.languages.splice(idx,1);saveCache();initLangSelectors();
    toast('Язык удалён','ok');closeModal();if(ui.view==='settings')renderSettings();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}

/* ===== EDIT / DELETE CATEGORY ===== */
function openEditCat(idx){
  if(!editGuard())return;
  const c=data.categories[idx];if(!c)return;
  showModal(`
    <h3>Редактировать категорию</h3>
    <div class="input-group"><label>ID</label><input type="text" id="m-ec-id" value="${esc(c.id)}"></div>
    <div class="input-group"><label>Название</label><input type="text" id="m-ec-name" value="${esc(c.name)}"></div>
    <div class="input-group"><label>Иконка</label><input type="text" id="m-ec-icon" value="${esc(c.icon)}" maxlength="4"></div>
    <button class="btn btn-primary" onclick="saveCat(${idx})">Сохранить</button>
    <button class="btn btn-red mt8" onclick="deleteCat(${idx})">Удалить</button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);
}
async function saveCat(idx){
  const id=document.getElementById('m-ec-id').value.trim().toLowerCase();
  const name=document.getElementById('m-ec-name').value.trim();
  const icon=document.getElementById('m-ec-icon').value.trim()||'📁';
  if(!id||!name){toast('Заполните ID и название','err');return}
  showLoader(true);
  try{
    await DictApi.save('dict_categories','id',data.categories[idx].id,{id,name,icon});
    data.categories[idx]={id,name,icon};saveCache();
    toast('Категория обновлена','ok');closeModal();
    if(ui.view==='settings')renderSettings();if(ui.view==='home')renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}
async function deleteCat(idx){
  if(!await KuArcade.confirm('Удалить категорию «'+data.categories[idx].name+'»?',{ok:'Удалить',danger:true}))return;
  showLoader(true);
  try{
    await DictApi.remove('dict_categories','id',data.categories[idx].id);
    data.categories.splice(idx,1);saveCache();
    toast('Категория удалена','ok');closeModal();
    if(ui.view==='settings')renderSettings();if(ui.view==='home')renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}

/* ===== EDIT / DELETE WORD ===== */
function openEditWord(idx){
  if(!editGuard())return;
  const w=data.words[idx];if(!w)return;
  const catsOpts=data.categories.map(c=>`<option value="${esc(c.id)}"${c.id===w.category?' selected':''}>${esc(c.icon+' '+c.name)}</option>`).join('');
  const langsOpts=data.languages.map(l=>`<option value="${esc(l.code)}">${esc(l.name)}</option>`).join('');
  showModal(`
    <h3>Редактировать слово</h3>
    <div class="input-group"><label>Категория</label><select id="m-ew-cat">${catsOpts}</select></div>
    <div class="row">
      <div class="input-group"><label>Язык (от)</label><select id="m-ew-lf">${langsOpts}</select></div>
      <div class="input-group"><label>Язык (до)</label><select id="m-ew-lt">${langsOpts}</select></div>
    </div>
    <div class="input-group"><label>Слово (оригинал)</label><input type="text" id="m-ew-from" value="${esc(w.wordFrom)}"></div>
    <div class="input-group"><label>Перевод</label><input type="text" id="m-ew-to" value="${esc(w.wordTo)}"></div>
    <div class="input-group"><label>Транскрипция</label><input type="text" id="m-ew-tr" value="${esc(w.transcription||'')}"></div>
    <button class="btn btn-primary" onclick="saveWord(${idx})">Сохранить</button>
    <button class="btn btn-red mt8" onclick="deleteWord(${idx})">Удалить</button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);
  document.getElementById('m-ew-lf').value=w.langFrom;
  document.getElementById('m-ew-lt').value=w.langTo;
}
async function saveWord(idx){
  const cat=document.getElementById('m-ew-cat').value;
  const lf=document.getElementById('m-ew-lf').value;
  const lt=document.getElementById('m-ew-lt').value;
  const wf=document.getElementById('m-ew-from').value.trim();
  const wt=document.getElementById('m-ew-to').value.trim();
  const tr=document.getElementById('m-ew-tr').value.trim();
  if(!wf||!wt){toast('Введите слово и перевод','err');return}
  showLoader(true);
  try{
    data.words[idx]=wordFromRow(await DictApi.save('dict_words','id',data.words[idx].id,wordToRow({category:cat,langFrom:lf,wordFrom:wf,langTo:lt,wordTo:wt,transcription:tr})));
    saveCache();toast('Слово обновлено','ok');closeModal();
    if(ui.view==='words')renderWords();if(ui.view==='home')renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}
async function deleteWord(idx){
  if(!await KuArcade.confirm('Удалить слово «'+data.words[idx].wordFrom+'»?',{ok:'Удалить',danger:true}))return;
  showLoader(true);
  try{
    await DictApi.remove('dict_words','id',data.words[idx].id);
    data.words.splice(idx,1);saveCache();
    toast('Слово удалено','ok');closeModal();
    if(ui.view==='words')renderWords();if(ui.view==='home')renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}
