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
  const titles={home:'📖 Словарь',words:'📝 Слова',cards:'🎴 Карточки',quiz:'❓ Тест',settings:'⚙️ Настройки',setup:'📖 Словарь'};
  document.getElementById('hdr-title').textContent=titles[name]||'Словарь';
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
  navStack.pop();
  const prev=navStack[navStack.length-1]||'home';
  ui.view=prev;
  showView(prev);
  navigate(prev);
}
