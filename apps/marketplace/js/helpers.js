'use strict';
/* ======================================================================
   UI HELPERS
   ====================================================================== */
function showView(id){
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
function toast(msg,type){
  const t=document.getElementById('toast');
  t.textContent=msg;t.className=type||'';
  t.classList.add('show');
  clearTimeout(t._hide);t._hide=setTimeout(()=>t.classList.remove('show'),2400);
}
function switchTab(tab, addHistory=true){
  if((tab==='chat'||tab==='requests'||tab==='create-request')&&currentUser&&getVerifLevel(currentUser)<2){
    toast('🛡️ Доступно после верификации Уровня 2','err');
    if(currentTab!=='verification') switchTab('verification',addHistory);
    return;
  }
  if(addHistory && currentTab && currentTab!==tab) navHistory.push(currentTab);
  currentTab=tab;
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.remove('active'));
  const panel=document.getElementById('tab-'+tab);
  if(panel) panel.classList.add('active');
  // header
  const titles={catalog:'Каталог',dashboard:'Дашборд',products:'Мои товары',requests:'Заявки',chat:'Чаты',notifications:'Уведомления',profile:'Профиль',subscription:'Подписка',verification:'Верификация','product-form':(editingProductId?'Редактировать':'Новый товар'),'create-request':'Новая заявка','profile-edit':'Редактировать профиль'};
  document.getElementById('hdr-title').textContent=titles[tab]||'СтройМаркет';
  const back=document.getElementById('hdr-back');
  const subTabs=['detail','chat-conv','product-form','req-detail','create-request','profile-edit','verification','subscription'];
  back.style.display=subTabs.includes(tab)?'flex':'none';
  // active nav
  document.querySelectorAll('.side-item').forEach(s=>{s.classList.toggle('active',s.dataset.tab===tab)});
  document.querySelectorAll('.bnav-item').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab)});
  // refresh content
  if(tab==='catalog') renderCatalog();
  else if(tab==='dashboard') renderDashboard();
  else if(tab==='products') renderMyProducts();
  else if(tab==='requests') renderRequests();
  else if(tab==='chat') renderChatList();
  else if(tab==='notifications') renderNotifications();
  else if(tab==='profile') renderProfile();
  else if(tab==='subscription') renderSubscription();
  else if(tab==='verification') renderVerification();
}
function goBack(){
  const prev=navHistory.pop();
  if(prev) switchTab(prev, false);
  else switchTab(currentUser.role==='seller'?'dashboard':'catalog',false);
}
function closeModal(e){ if(e.target.id==='modal-bg'){document.getElementById('modal-bg').classList.remove('show');} }
