'use strict';
/* ======================================================================
   ХРАНИЛИЩЕ
   Вошедший в KuApp работает с общим рынком в Supabase: функции market_* проверяют права и возвращают
   свежий снимок { me, users, products, requests, chats, notifications } — он целиком заменяет DB.
   Гость видит демо, которое живёт только на его устройстве.
   ====================================================================== */
const POLL_MS=15000;
let cloudMode=false, snapshot='', openChatId=null;

function applySnapshot(snap){
  snapshot=JSON.stringify(snap);
  DB=snap;
  currentUser=getUser(snap.me);
}
/** Действие с данными: fn на сервере или local в демо. Возвращает false, если сервер отказал. */
async function commit(fn,args,local){
  const tell=s=>{ try{ window.parent.PlatformAPI?.system.progress?.('marketplace',s); }catch(e){} };
  if(!cloudMode){ local(); saveDB(); tell('device'); return true; }
  try{ applySnapshot(await KuCloud.rpc(fn,args)); tell('saved'); return true; }
  catch(e){ toast(e.message,'err'); return false; }
}

async function openCloudMarket(){
  document.getElementById('auth-card').innerHTML='<div class="empty"><div class="ico">🏗️</div><p>Открываем рынок…</p></div>';
  try{
    cloudMode=true;
    applySnapshot(await KuCloud.rpc('market_open'));
    enterPlatform();
    setInterval(refreshMarket,POLL_MS);
    document.addEventListener('visibilitychange',refreshMarket);
  }catch(e){
    document.getElementById('auth-card').innerHTML=`<div class="empty"><div class="ico">📡</div><p>${esc(e.message)}</p><button class="btn btn-blue" style="margin-top:14px" onclick="openCloudMarket()">Повторить</button></div>`;
  }
}
/** Новые заявки, сообщения и товары других людей. Формы не перерисовываем, чтобы не сбить ввод. */
async function refreshMarket(){
  if(document.hidden) return;
  let snap;
  const before=snapshot;
  try{ snap=await KuCloud.rpc('market_open'); }catch(e){ return; }
  if(snapshot!==before||JSON.stringify(snap)===snapshot) return;      // своё действие успело раньше или нового нет
  applySnapshot(snap);
  buildNavigation();
  if(currentTab==='chat-conv'&&openChatId){
    const inp=document.getElementById('chat-inp-'+openChatId), text=inp?.value||'', focused=document.activeElement===inp;
    openChat(openChatId);
    const next=document.getElementById('chat-inp-'+openChatId);
    if(next){ next.value=text; if(focused) next.focus(); }
  }else if(['dashboard','products','requests','chat','notifications'].includes(currentTab)) switchTab(currentTab,false);
}
