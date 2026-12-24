'use strict';
/* ===== WORDS LIST VIEW ===== */
function renderWords(){
  const words=getWords(ui.category);
  const catName=ui.category?data.categories.find(c=>c.id===ui.category)?.name:'Все слова';
  document.getElementById('hdr-title').textContent=catName||'Слова';
  document.getElementById('words-subtitle').textContent=`${words.length} слов · ${getLangName(ui.langFrom)} → ${getLangName(ui.langTo)}`;

  const list=document.getElementById('words-list');
  list.innerHTML='';
  if(!words.length){
    list.innerHTML='<div class="empty"><div class="em-icon">📭</div><p>Нет слов в этой категории</p><button class="btn btn-primary btn-sm" onclick="openAddWord()">Добавить слова</button></div>';
    return;
  }
  words.forEach(w=>list.appendChild(createWordItem(w)));
}

function esc(s){const d=document.createElement('div');d.textContent=s;return d.innerHTML}

function createWordItem(w){
  const idx=data.words.indexOf(w);
  const d=document.createElement('div');
  d.className='word-item';
  const lvl=getLevel(w);
  const dot=document.createElement('div');
  dot.className='w-level l'+lvl;
  const main=document.createElement('div');
  main.className='w-main';
  const from=document.createElement('div');from.className='w-from';from.textContent=w.wordFrom;
  const to=document.createElement('div');to.className='w-to';to.textContent=w.wordTo;
  main.appendChild(from);main.appendChild(to);
  if(w.transcription){const tr=document.createElement('div');tr.className='w-tr';tr.textContent=w.transcription;main.appendChild(tr)}
  const editBtn=document.createElement('button');
  editBtn.className='w-edit';editBtn.textContent='✏';
  editBtn.addEventListener('click',e=>{e.stopPropagation();openEditWord(idx)});
  const spk=document.createElement('button');
  spk.className='w-speak';spk.textContent='🔊';
  spk.addEventListener('click',e=>{e.stopPropagation();speak(w.wordTo,w.langTo)});
  d.appendChild(dot);d.appendChild(main);d.appendChild(editBtn);d.appendChild(spk);
  return d;
}
