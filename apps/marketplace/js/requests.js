'use strict';
/* ======================================================================
   REQUESTS
   ====================================================================== */
let reqFilter='all';
function renderRequests(){
  const isSeller=currentUser.role==='seller';
  const statuses=['all','open','assigned','processing','completed','rejected'];
  document.getElementById('req-filters').innerHTML=statuses.map(s=>
    `<div class="filter-chip${reqFilter===s?' active':''}" onclick="reqFilter='${s}';renderRequests()">${s==='all'?'Все':STATUS_MAP[s]}</div>`
  ).join('');

  let reqs=DB.requests.filter(r=>isSeller?r.sellerId===currentUser.id:r.buyerId===currentUser.id);
  if(reqFilter!=='all') reqs=reqs.filter(r=>r.status===reqFilter);
  reqs.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));

  document.getElementById('req-list').innerHTML=reqs.length?reqs.map(r=>{
    const p=getProduct(r.productId);
    const other=getUser(isSeller?r.buyerId:r.sellerId);
    let actions='';
    if(isSeller){
      if(r.status==='open') actions=`<button class="btn btn-blue btn-xs" onclick="event.stopPropagation();changeReqStatus('${r.id}','assigned')">Принять</button><button class="btn btn-red btn-xs" onclick="event.stopPropagation();changeReqStatus('${r.id}','rejected')">Отказать</button>`;
      else if(r.status==='assigned') actions=`<button class="btn btn-orange btn-xs" onclick="event.stopPropagation();changeReqStatus('${r.id}','processing')">В обработку</button>`;
      else if(r.status==='processing') actions=`<button class="btn btn-green btn-xs" onclick="event.stopPropagation();changeReqStatus('${r.id}','completed')">Выполнено</button>`;
    } else {
      if(r.status!=='completed'&&r.status!=='rejected') actions=`<button class="btn btn-red btn-xs" onclick="event.stopPropagation();changeReqStatus('${r.id}','rejected')">Отменить</button>`;
    }
    return `<div class="req-card" onclick="openReqDetail('${r.id}')">
      <div class="req-top">
        <span class="req-id">#${r.id.slice(0,8)}</span>
        <span class="req-status ${STATUS_CLASS[r.status]}">${STATUS_MAP[r.status]}</span>
      </div>
      <div class="req-product">${esc(p?.name||'Товар')}</div>
      <div class="req-meta">
        <span>${esc(other?.name||'')}</span>
        <span>${r.quantity} ${esc(p?.unit||'шт')} · ${fmtPrice(r.totalPrice)} сом</span>
      </div>
      <div class="req-meta"><span>${fmtDate(r.createdAt)}</span></div>
      ${actions?`<div class="req-actions">${actions}</div>`:''}
    </div>`;
  }).join(''):'<div class="empty"><div class="ico">📋</div><p>Нет заявок</p></div>';
}

async function changeReqStatus(rid,status){
  const r=DB.requests.find(x=>x.id===rid); if(!r) return;
  const ok=await commit('market_set_request_status',{p_id:rid,p_status:status},()=>{
  r.status=status;
  const target=currentUser.role==='seller'?r.buyerId:r.sellerId;
  DB.notifications.push({id:'n'+uid(),userId:target,text:`Заявка #${rid.slice(0,8)} — ${STATUS_MAP[status]}`,ico:status==='completed'?'✅':status==='rejected'?'❌':'📋',read:false,ts:now()});
  });
  if(ok) toast(STATUS_MAP[status],'ok');
  renderRequests();
  buildNavigation();
}

function openReqDetail(rid){
  const r=DB.requests.find(x=>x.id===rid); if(!r)return;
  const p=getProduct(r.productId);
  const buyer=getUser(r.buyerId);
  const seller=getUser(r.sellerId);
  const isSeller=currentUser.role==='seller';

  let actions='';
  if(isSeller){
    if(r.status==='open') actions=`<div style="display:flex;gap:8px;margin-top:16px"><button class="btn btn-blue" onclick="changeReqStatus('${r.id}','assigned');goBack()">Принять</button><button class="btn btn-red" onclick="changeReqStatus('${r.id}','rejected');goBack()">Отказать</button></div>`;
    else if(r.status==='assigned') actions=`<button class="btn btn-orange" style="margin-top:16px" onclick="changeReqStatus('${r.id}','processing');goBack()">Взять в обработку</button>`;
    else if(r.status==='processing') actions=`<button class="btn btn-green" style="margin-top:16px" onclick="changeReqStatus('${r.id}','completed');goBack()">Отметить выполненным</button>`;
  } else {
    if(r.status!=='completed'&&r.status!=='rejected') actions=`<button class="btn btn-red" style="margin-top:16px" onclick="changeReqStatus('${r.id}','rejected');goBack()">Отменить заявку</button>`;
  }

  document.getElementById('req-detail-content').innerHTML=`
    <div class="section">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
        <span style="font-size:.78rem;font-family:ui-monospace,Consolas,Menlo,monospace;color:var(--tx2)">#${esc(r.id)}</span>
        <span class="req-status ${STATUS_CLASS[r.status]}">${STATUS_MAP[r.status]}</span>
      </div>
      <div style="font-size:1.05rem;font-weight:700;margin-bottom:4px">${esc(p?.name||'Товар')}</div>
      <div style="font-size:.82rem;color:var(--tx2);margin-bottom:12px">${fmtDate(r.createdAt)}</div>
    </div>
    <div class="section">
      <h3>Детали</h3>
      <div class="profile-row"><span class="lbl">Количество</span><span class="val">${r.quantity} ${esc(p?.unit||'шт')}</span></div>
      <div class="profile-row"><span class="lbl">Цена за ед.</span><span class="val">${fmtPrice(p?.price||0)} сом</span></div>
      <div class="profile-row"><span class="lbl">Итого</span><span class="val" style="color:var(--green);font-size:.95rem">${fmtPrice(r.totalPrice)} сом</span></div>
    </div>
    <div class="section">
      <h3>${isSeller?'Покупатель':'Продавец'}</h3>
      <div class="detail-seller" onclick="openSellerChat('${isSeller?r.buyerId:r.sellerId}')">
        <div class="av">${isSeller?'🛒':'🏪'}</div>
        <div class="info">
          <div class="name">${esc(isSeller?buyer?.name:seller?.name)}</div>
          <div class="meta">${esc(isSeller?buyer?.phone:seller?.phone)}</div>
        </div>
      </div>
    </div>
    ${r.comment?`<div class="section"><h3>Комментарий</h3><div style="font-size:.84rem;color:var(--tx2);line-height:1.5">${esc(r.comment)}</div></div>`:''}
    <div class="section" style="border-bottom:none">${actions}</div>`;
  switchTab('req-detail');
}
