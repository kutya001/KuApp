'use strict';
/* ======================================================================
   CHAT
   ====================================================================== */
function renderChatList(){
  const myChats=DB.chats.filter(c=>c.participants.includes(currentUser.id));
  const q=(document.getElementById('chat-search')?.value||'').toLowerCase();
  document.getElementById('chat-list').innerHTML=myChats.length?(myChats.map(c=>{
    const otherId=c.participants.find(id=>id!==currentUser.id);
    const other=getUser(otherId);
    if(q&&other&&!other.name.toLowerCase().includes(q)) return '';
    const last=c.messages[c.messages.length-1];
    const unread=last&&last.from!==currentUser.id;
    return `<div class="chat-item${unread?' unread':''}" onclick="openChat('${c.id}')">
      <div class="av">${other?.role==='seller'?'🏪':'🛒'}</div>
      <div class="info">
        <div class="name">${esc(other?.name||'Пользователь')}</div>
        <div class="last-msg">${esc(last?.text||'')}</div>
      </div>
      <div class="time">${last?fmtDate(last.ts):''}</div>
      ${unread?'<div class="unread">1</div>':''}
    </div>`;
  }).filter(Boolean).join('')||'<div class="empty"><div class="ico">🔎</div><p>Никого не нашлось</p></div>'):'<div class="empty"><div class="ico">💬</div><p>Нет чатов</p><div class="sub">Начните общение с продавцом или покупателем</div></div>';
}
function filterChats(){ renderChatList(); }

function openChat(cid){
  const c=DB.chats.find(x=>x.id===cid);if(!c)return;
  openChatId=cid;
  const otherId=c.participants.find(id=>id!==currentUser.id);
  const other=getUser(otherId);
  document.getElementById('chat-conv').innerHTML=`
    <div class="chat-hdr">
      <button class="btn-back" onclick="goBack()">←</button>
      <div class="av">${other?.role==='seller'?'🏪':'🛒'}</div>
      <div class="name">${esc(other?.name||'')}</div>
    </div>
    <div class="chat-messages" id="chat-msgs-${cid}">
      ${c.messages.map(m=>`<div class="msg ${m.from===currentUser.id?'out':'in'}"><div>${esc(m.text)}</div><div class="msg-time">${fmtDate(m.ts)}</div></div>`).join('')}
    </div>
    <div class="chat-input-bar">
      <input class="chat-inp" id="chat-inp-${cid}" placeholder="Сообщение..." onkeydown="if(event.key==='Enter')sendMsg('${cid}')">
      <button class="chat-send-btn" onclick="sendMsg('${cid}')">➤</button>
    </div>`;
  switchTab('chat-conv');
  setTimeout(()=>{
    const box=document.getElementById('chat-msgs-'+cid);
    if(box) box.scrollTop=box.scrollHeight;
  },50);
}

async function sendMsg(cid){
  const inp=document.getElementById('chat-inp-'+cid);if(!inp)return;
  const text=inp.value.trim();if(!text)return;
  const c=DB.chats.find(x=>x.id===cid);if(!c)return;
  inp.value='';
  const ok=await commit('market_send_message',{p_chat:cid,p_text:text},()=>c.messages.push({from:currentUser.id,text,ts:now()}));
  if(!ok){ inp.value=text; return; }
  openChat(cid);
  document.getElementById('chat-inp-'+cid)?.focus();
}

async function openSellerChat(sellerId){
  if(sellerId===currentUser.id){ toast('Это ваш магазин',''); return; }
  if(getVerifLevel(currentUser)<2){
    toast('🛡️ Чат доступен после верификации Уровня 2','err');
    switchTab('verification');
    return;
  }
  // find or create chat
  const find=()=>DB.chats.find(c=>c.participants.includes(currentUser.id)&&c.participants.includes(sellerId));
  if(!find()&&!await commit('market_open_chat',{p_with:sellerId},()=>DB.chats.push({id:'c'+uid(),participants:[currentUser.id,sellerId],messages:[]}))) return;
  openChat(find().id);
}

/* ======================================================================
   NOTIFICATIONS
   ====================================================================== */
function openNotifications(){
  switchTab('notifications');
  // mark all read
  if(DB.notifications.some(n=>n.userId===currentUser.id&&!n.read))
    commit('market_read_notifications',{},()=>DB.notifications.filter(n=>n.userId===currentUser.id).forEach(n=>n.read=true));
  buildNavigation();
  document.getElementById('notif-dot').style.display='none';
}
function renderNotifications(){
  const notifs=DB.notifications.filter(n=>n.userId===currentUser.id).sort((a,b)=>new Date(b.ts)-new Date(a.ts));
  document.getElementById('notif-list').innerHTML=notifs.length?notifs.map(n=>
    `<div class="notif-item${n.read?'':' unread'}">
      <div class="notif-ico">${n.ico||'🔔'}</div>
      <div class="notif-body">
        <div class="notif-text">${esc(n.text)}</div>
        <div class="notif-time">${fmtDate(n.ts)}</div>
      </div>
    </div>`
  ).join(''):'<div class="empty"><div class="ico">🔔</div><p>Нет уведомлений</p></div>';
}
