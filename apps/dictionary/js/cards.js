'use strict';
/* ===== FLASHCARDS ===== */
function openSessionConfig(mode){
  // Build available categories based on current lang pair
  const allWords=getWords();
  const usedCatIds=[...new Set(allWords.map(w=>w.category))];
  const cats=data.categories.filter(c=>usedCatIds.includes(c.id));
  const defaultCat=ui.category||'_all';
  const wordCounts=[10,20,30,50,100,'Все'];
  const modeLabel=mode==='cards'?'🎴 Карточки':'❓ Тест';
  const modeColor=mode==='cards'?'var(--blue)':'var(--orange)';

  const catRows=`
    <div class="sconf-cat-row sel" data-cat="_all" onclick="_scToggleCat(this,'_all')">
      <span class="sci">📚</span>
      <span class="scn">Все категории</span>
      <span class="scc">${allWords.length} слов</span>
      <div class="schk">✓</div>
    </div>`+cats.map(c=>{
      const cnt=getWords(c.id).length;
      const sel=defaultCat===c.id;
      return `<div class="sconf-cat-row${sel?' sel':''}" data-cat="${esc(c.id)}" onclick="_scToggleCat(this,'${esc(c.id)}')"><span class="sci">${c.icon}</span><span class="scn">${esc(c.name)}</span><span class="scc">${cnt} слов</span><div class="schk">${sel?'✓':''}</div></div>`;
    }).join('');

  const getDefault=()=>{
    const pool=allWords;
    const d=Math.min(20,pool.length);
    const opts=[10,20,30,50,100];
    return opts.find(n=>n>=pool.length)||d;
  };

  const chipHtml=wordCounts.map(n=>{
    const label=n==='Все'?'Все':n;
    return `<div class="sconf-chip" data-n="${n}" onclick="_scSelectN(this,${n==='Все'?9999:n})">${label}</div>`;
  }).join('');

  showModal(`
    <h3 style="color:${modeColor}">${modeLabel}</h3>
    <div class="input-group" style="margin-bottom:8px"><label>Категория</label></div>
    <div class="sconf-cats" id="sc-cats">${catRows}</div>
    <div class="input-group" style="margin-top:12px;margin-bottom:8px"><label>Количество слов</label></div>
    <div class="sconf-grid" id="sc-chips">${chipHtml}</div>
    <div style="font-size:.72rem;color:var(--tx2);margin:8px 0 14px" id="sc-avail"></div>
    <button class="btn btn-primary" style="background:${modeColor}" onclick="_scStart('${mode}')">
      ${mode==='cards'?'Начать карточки':'Начать тест'} →
    </button>
    <button class="btn btn-ghost mt8" onclick="closeModal()">Отмена</button>
  `);

  // Pre-select default chip + default cat row
  if(defaultCat!=='_all'){
    const allRow=document.querySelector('.sconf-cat-row[data-cat="_all"]');
    if(allRow){allRow.classList.remove('sel');allRow.querySelector('.schk').textContent='';}
  }
  _scUpdateAvail();
  // Auto-select closest word count chip
  const curPool=_scGetPool();
  const best=[10,20,30,50,100].reduce((a,b)=>Math.abs(b-curPool.length)<Math.abs(a-curPool.length)?b:a,20);
  const chips=document.querySelectorAll('#sc-chips .sconf-chip');
  const selChip=[...chips].find(c=>parseInt(c.dataset.n)===best||(best>=100&&c.dataset.n==='100')||c.dataset.n==='Все'&&curPool.length<10)||chips[1]||chips[0];
  if(selChip)selChip.classList.add('sel');
}

function _scToggleCat(el,catId){
  document.querySelectorAll('#sc-cats .sconf-cat-row').forEach(r=>{r.classList.remove('sel');r.querySelector('.schk').textContent=''});
  el.classList.add('sel');
  el.querySelector('.schk').textContent='✓';
  _scUpdateAvail();
}

function _scSelectN(el,n){
  document.querySelectorAll('#sc-chips .sconf-chip').forEach(c=>c.classList.remove('sel'));
  el.classList.add('sel');
  _scUpdateAvail();
}

function _scGetPool(){
  const selCat=document.querySelector('#sc-cats .sconf-cat-row.sel')?.dataset.cat||'_all';
  const catId=selCat==='_all'?null:selCat;
  return getWords(catId);
}

function _scUpdateAvail(){
  const pool=_scGetPool();
  const selN=document.querySelector('#sc-chips .sconf-chip.sel')?.dataset.n||'20';
  const n=selN==='Все'?pool.length:parseInt(selN);
  const actual=Math.min(n,pool.length);
  const box=document.getElementById('sc-avail');
  if(box) box.textContent=`Будет ${actual} из ${pool.length} доступных слов`;
}

function _scStart(mode){
  const selCat=document.querySelector('#sc-cats .sconf-cat-row.sel')?.dataset.cat||'_all';
  const catId=selCat==='_all'?null:selCat;
  const selN=document.querySelector('#sc-chips .sconf-chip.sel')?.dataset.n||'20';
  const limit=selN==='Все'?99999:parseInt(selN);
  ui.category=catId;
  closeModal();
  if(mode==='cards') initCards(limit);
  else initQuiz(limit);
  navigate(mode,{_skipInit:true});
}

function initCards(limit){
  limit=limit||99999;
  const words=getWords(ui.category);
  if(words.length===0){toast('Нет слов для изучения','err');goBack();return;}
  const newW=words.filter(w=>getLevel(w)===0);
  const learnW=words.filter(w=>{const l=getLevel(w);return l>=1&&l<3});
  const mastW=words.filter(w=>getLevel(w)>=3);
  const ordered=[...shuffle(newW),...shuffle(learnW),...shuffle(mastW)];
  const sliced=ordered.slice(0,limit);
  fc={words:sliced.length?sliced:shuffle([...words]).slice(0,limit),index:0,flipped:false,reverse:document.getElementById('fc-reverse').classList.contains('on'),known:0,learning:0};
  document.getElementById('fc-total').textContent=fc.words.length;
  document.getElementById('fc-done').style.display='none';
  document.getElementById('fc-actions').style.display='flex';
  document.getElementById('fc-wrap').style.display='flex';
  showCard();
}

function startCards(){openSessionConfig('cards')}

function showCard(){
  if(fc.index>=fc.words.length){showCardsDone();return}
  const w=fc.words[fc.index];
  const card=document.getElementById('flashcard');
  card.classList.remove('flipped','swipe-r','swipe-l');
  fc.flipped=false;
  document.getElementById('fc-cur').textContent=fc.index+1;
  document.getElementById('fc-prog').style.width=Math.round((fc.index/fc.words.length)*100)+'%';

  const wFrom=fc.reverse?w.wordTo:w.wordFrom;
  const wTo=fc.reverse?w.wordFrom:w.wordTo;
  const lFrom=fc.reverse?w.langTo:w.langFrom;
  const lTo=fc.reverse?w.langFrom:w.langTo;

  document.getElementById('fc-lang-f').textContent=getLangName(lFrom);
  document.getElementById('fc-word-f').textContent=wFrom;
  document.getElementById('fc-lang-b').textContent=getLangName(lTo);
  document.getElementById('fc-word-b').textContent=wTo;
  document.getElementById('fc-trans-b').textContent=w.transcription||'';
}

function flipCard(){
  const card=document.getElementById('flashcard');
  fc.flipped=!fc.flipped;
  card.classList.toggle('flipped',fc.flipped);
  if(navigator.vibrate) navigator.vibrate(10);
}

function cardAnswer(known){
  const w=fc.words[fc.index];
  const key=wordKey(w);
  if(!progress[key]) progress[key]={known:0,attempts:0,lastSeen:0};
  progress[key].attempts++;
  progress[key].lastSeen=Date.now();
  if(known){progress[key].known=Math.min((progress[key].known||0)+1,5);fc.known++}
  else{progress[key].known=0;fc.learning++}
  saveProgress();

  const card=document.getElementById('flashcard');
  card.classList.add(known?'swipe-r':'swipe-l');
  setTimeout(()=>{fc.index++;showCard()},300);
}

function toggleReverse(){
  const el=document.getElementById('fc-reverse');
  el.classList.toggle('on');
  fc.reverse=el.classList.contains('on');
  showCard();
}

function showCardsDone(){
  document.getElementById('fc-actions').style.display='none';
  document.getElementById('fc-wrap').style.display='none';
  document.getElementById('fc-done').style.display='block';
  document.getElementById('ds-known').textContent=fc.known;
  document.getElementById('ds-learning').textContent=fc.learning;
  document.getElementById('ds-total').textContent=fc.words.length;
  document.getElementById('fc-prog').style.width='100%';
}

function speakWord(isBack){
  const w=fc.words[fc.index];
  if(!w) return;
  if(isBack){speak(fc.reverse?w.wordFrom:w.wordTo,fc.reverse?w.langFrom:w.langTo)}
  else{speak(fc.reverse?w.wordTo:w.wordFrom,fc.reverse?w.langTo:w.langFrom)}
}
