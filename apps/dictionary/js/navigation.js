'use strict';
/* ===== NAVIGATION ===== */
function showView(name){
  document.querySelectorAll('.view').forEach(v=>{v.classList.remove('active');v.style.display='';});
  const el=document.getElementById('v-'+name);
  if(el){el.classList.add('active');if(name==='cards')el.style.display='flex';}
  const noNav=['setup'];
  document.getElementById('bnav').style.display=noNav.includes(name)?'none':'flex';
}

function navigate(name,params){
  if(name===ui.view&&!params) return;
  ui.view=name;
  navStack.push(name);
  showView(name);
  // Update header
  const titles={home:'📖 Мои слова',words:'📝 Слова',cards:'🎴 Карточки',quiz:'❓ Тест',settings:'⚙️ Настройки',setup:'📖 Мои слова'};
  document.getElementById('hdr-title').textContent=titles[name]||'Мои слова';
  // Back button
  const backViews=['words','cards','quiz'];
  document.getElementById('btn-back').style.display=backViews.includes(name)?'block':'none';
  // Bottom nav
  document.querySelectorAll('#bnav button').forEach(b=>{
    b.classList.toggle('active',b.dataset.v===name||(name==='words'&&b.dataset.v==='home'));
  });
  // Render
  if(name==='home') renderHome();
  else if(name==='words') renderWords();
  else if(name==='cards'){if(!params?._skipInit) initCards();}
  else if(name==='quiz'){if(!params?._skipInit) initQuiz();}
  else if(name==='rating') renderRating();
  else if(name==='settings') renderSettings();
}

function goBack(){
  // из карточек и теста — туда, откуда их открыли; с остальных экранов — на главный
  const session=v=>v==='cards'||v==='quiz';
  let prev='home';
  if(session(ui.view)){
    while(navStack.length&&session(navStack[navStack.length-1]))navStack.pop();
    prev=navStack.pop()||'home';
  }
  navStack=prev==='home'?[]:['home'];
  ui.view='';                      // иначе navigate решит, что мы уже там, и не обновит экран и шапку
  navigate(prev);
}

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы на главном экране, платформа закроет приложение ═══ */
window.kuBack = () => {
  const search=document.getElementById('search-input');
  if(document.getElementById('modal-bg').classList.contains('show'))closeModal();
  else if(ui.view==='setup')return false;
  else if(ui.view!=='home')goBack();
  else if(search.value){search.value='';filterHome();}
  else return false;
  return true;
};
