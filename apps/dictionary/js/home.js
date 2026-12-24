'use strict';
/* ===== HELPERS ===== */
function getWords(catId){
  return data.words.filter(w=>w.langFrom===ui.langFrom&&w.langTo===ui.langTo&&(!catId||w.category===catId));
}
function wordKey(w){return `${w.langFrom}_${w.langTo}_${w.category}_${w.wordFrom}`}
function getLevel(w){const p=progress[wordKey(w)];return p?Math.min(p.known||0,3):0}
function getLangName(code){const l=data.languages.find(x=>x.code===code);return l?l.name:code}

/* ===== HOME VIEW ===== */
function renderHome(){
  const all=getWords();
  const learned=all.filter(w=>getLevel(w)>=3).length;
  const learning=all.filter(w=>{const l=getLevel(w);return l>=1&&l<3}).length;

  document.getElementById('home-stats').innerHTML=`
    <div class="stat-card"><div class="st-num">${all.length}</div><div class="st-lbl">Слов</div></div>
    <div class="stat-card"><div class="st-num" style="color:var(--orange)">${learning}</div><div class="st-lbl">Учу</div></div>
    <div class="stat-card"><div class="st-num" style="color:var(--green)">${learned}</div><div class="st-lbl">Выучено</div></div>`;

  const grid=document.getElementById('cat-grid');
  grid.innerHTML='';
  const cats=data.categories.length?data.categories:[{id:'_all',name:'Все слова',icon:'📚'}];
  cats.forEach(c=>{
    const cw=getWords(c.id==='_all'?null:c.id);
    if(cw.length===0&&c.id!=='_all') return;
    const cl=cw.filter(w=>getLevel(w)>=3).length;
    const pct=cw.length?Math.round(cl/cw.length*100):0;
    const d=document.createElement('div');
    d.className='cat-card';
    d.addEventListener('click',()=>{ui.category=c.id==='_all'?null:c.id;navigate('words')});

    const iconEl=document.createElement('div');iconEl.className='cat-icon';iconEl.textContent=c.icon;
    const nameEl=document.createElement('div');nameEl.className='cat-name';nameEl.textContent=c.name;
    const countEl=document.createElement('div');countEl.className='cat-count';countEl.textContent=`${cw.length} слов · ${pct}%`;
    const progWrap=document.createElement('div');progWrap.className='cat-prog';
    const progBar=document.createElement('span');progBar.style.width=pct+'%';
    progWrap.appendChild(progBar);

    d.appendChild(iconEl);d.appendChild(nameEl);d.appendChild(countEl);d.appendChild(progWrap);
    grid.appendChild(d);
  });

  // Add "all" card if there are categories
  if(data.categories.length>0){
    const allW=getWords();
    const allL=allW.filter(w=>getLevel(w)>=3).length;
    const allPct=allW.length?Math.round(allL/allW.length*100):0;
    const d=document.createElement('div');
    d.className='cat-card';
    d.style.borderColor='var(--blue)';d.style.borderStyle='dashed';
    d.addEventListener('click',()=>{ui.category=null;navigate('words')});

    const iconEl=document.createElement('div');iconEl.className='cat-icon';iconEl.textContent='📚';
    const nameEl=document.createElement('div');nameEl.className='cat-name';nameEl.textContent='Все слова';
    const countEl=document.createElement('div');countEl.className='cat-count';countEl.textContent=`${allW.length} слов · ${allPct}%`;
    const progWrap=document.createElement('div');progWrap.className='cat-prog';
    const progBar=document.createElement('span');progBar.style.width=allPct+'%';
    progWrap.appendChild(progBar);

    d.appendChild(iconEl);d.appendChild(nameEl);d.appendChild(countEl);d.appendChild(progWrap);
    grid.appendChild(d);
  }

  document.getElementById('search-results').style.display='none';
  document.getElementById('cat-title').style.display='';
  document.getElementById('cat-grid').style.display='';
  document.getElementById('search-input').value='';
}

function filterHome(){
  const q=document.getElementById('search-input').value.trim().toLowerCase();
  const sr=document.getElementById('search-results');
  const cg=document.getElementById('cat-grid');
  const ct=document.getElementById('cat-title');
  if(!q){sr.style.display='none';cg.style.display='';ct.style.display='';return}
  cg.style.display='none';ct.style.display='none';sr.style.display='block';
  const all=getWords();
  const filtered=all.filter(w=>w.wordFrom.toLowerCase().includes(q)||w.wordTo.toLowerCase().includes(q)||w.transcription.toLowerCase().includes(q));
  sr.innerHTML='';
  if(!filtered.length){sr.innerHTML='<div class="empty"><p>Ничего не найдено</p></div>';return}
  filtered.slice(0,50).forEach(w=>{sr.appendChild(createWordItem(w))});
}
