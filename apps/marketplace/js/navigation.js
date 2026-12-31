'use strict';
/* ======================================================================
   PLATFORM INIT
   ====================================================================== */
function enterPlatform(){
  showView('v-platform');
  buildNavigation();
  const start = currentUser.role==='seller'?'dashboard':'catalog';
  switchTab(start, false);
}

function buildNavigation(){
  const sb=document.getElementById('sidebar');
  const bn=document.getElementById('bnav');
  const isSeller = currentUser.role==='seller';
  const unreadNotifs = DB.notifications.filter(n=>n.userId===currentUser.id&&!n.read).length;
  const unreadChats = getUnreadChatCount();

  let sideItems, bnavItems;
  if(isSeller){
    sideItems=[
      {tab:'dashboard',ico:'📊',label:'Дашборд'},
      {tab:'products',ico:'📦',label:'Мои товары'},
      {tab:'requests',ico:'📋',label:'Заявки'},
      {tab:'chat',ico:'💬',label:'Чаты',badge:unreadChats},
      {sep:true},
      {tab:'subscription',ico:'⭐',label:'Подписка'},
      {tab:'profile',ico:'👤',label:'Профиль'}
    ];
    bnavItems=[
      {tab:'dashboard',ico:'📊',label:'Главная'},
      {tab:'products',ico:'📦',label:'Товары'},
      {tab:'requests',ico:'📋',label:'Заявки'},
      {tab:'chat',ico:'💬',label:'Чаты'},
      {tab:'profile',ico:'👤',label:'Профиль'}
    ];
  } else {
    sideItems=[
      {tab:'catalog',ico:'🏪',label:'Каталог'},
      {tab:'requests',ico:'📋',label:'Мои заявки'},
      {tab:'chat',ico:'💬',label:'Чаты',badge:unreadChats},
      {sep:true},
      {tab:'profile',ico:'👤',label:'Профиль'}
    ];
    bnavItems=[
      {tab:'catalog',ico:'🏪',label:'Каталог'},
      {tab:'requests',ico:'📋',label:'Заявки'},
      {tab:'chat',ico:'💬',label:'Чаты'},
      {tab:'profile',ico:'👤',label:'Профиль'}
    ];
  }

  sb.innerHTML=`
    <div class="side-brand"><span class="ico">🏗️</span>СтройМаркет</div>
    <div class="side-nav">${sideItems.map(s=>s.sep?'<div class="side-sep"></div>':`<button class="side-item${s.tab===currentTab?' active':''}" data-tab="${s.tab}" onclick="switchTab('${s.tab}')"><span class="ico">${s.ico}</span>${s.label}${s.badge?`<span class="badge">${s.badge}</span>`:''}</button>`).join('')}</div>
    <div class="side-footer">
      <div class="side-user">${esc(currentUser.name)}</div>
      <div class="side-role">${isSeller?'Продавец':'Покупатель'} · Ур.${getVerifLevel(currentUser)}</div>
    </div>`;

  bn.innerHTML=bnavItems.map(b=>`<button class="bnav-item${b.tab===currentTab?' active':''}" data-tab="${b.tab}" onclick="switchTab('${b.tab}')"><span class="ico">${b.ico}</span>${b.label}</button>`).join('');

  // notif dot
  const dot=document.getElementById('notif-dot');
  if(dot) dot.style.display=unreadNotifs>0?'block':'none';
}

function getUnreadChatCount(){
  let count=0;
  DB.chats.forEach(c=>{
    if(!c.participants.includes(currentUser.id)) return;
    const lastMsg=c.messages[c.messages.length-1];
    if(lastMsg&&lastMsg.from!==currentUser.id) count++;
  });
  return count;
}

function esc(s){return s||s===0?String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'):''}

function getVerifLevel(u){
  if(!u) return 0;
  if(!u.phoneVerified||!u.emailVerified) return 0;
  if(u.verified>=3) return 3;
  if(u.verified>=2) return 2;
  return 1;
}

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы на главном экране, платформа закроет приложение ═══ */
window.kuBack = () => {
  const modal=document.getElementById('modal-bg');
  if(modal.classList.contains('show')){ modal.classList.remove('show'); return true; }
  if(document.getElementById('v-otp').classList.contains('active')){ showView('v-login'); return true; }
  if(!currentUser||!document.getElementById('v-platform').classList.contains('active')) return false;
  const root=currentUser.role==='seller'?'dashboard':'catalog';
  if(document.getElementById('hdr-back').style.display!=='none'){ goBack(); return true; }      // карточка, форма, переписка
  navHistory=[];
  if(currentTab===root) return false;
  switchTab(root,false);           // вкладка → главная вкладка
  return true;
};
