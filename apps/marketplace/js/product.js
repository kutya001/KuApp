'use strict';
/* ======================================================================
   PRODUCT DETAIL
   ====================================================================== */
function openProduct(pid){
  const p=getProduct(pid); if(!p) return;
  const seller=getUser(p.sellerId);
  p.views=(p.views||0)+1; saveDB();
  if(cloudMode&&p.sellerId!==currentUser.id) KuCloud.rpc('market_view_product',{p_id:pid}).catch(()=>{});
  const catLabel=(NOMENCLATURE[p.category]?.types[p.type]?.label||'')+'  ›  '+(NOMENCLATURE[p.category]?.types[p.type]?.groups[p.group]||'');
  let chars='';
  if(p.chars){
    chars='<div class="detail-chars"><h3>Характеристики</h3>'+Object.entries(p.chars).map(([k,v])=>`<div class="char-row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('')+'</div>';
  }
  document.getElementById('detail-content').innerHTML=`
    <div class="detail-img">${{materials:'🧱',tools:'🔧',equipment:'⚙️',architectural:'📐',construction:'👷',finishing:'🎨',rental:'🚜'}[p.type]||'📦'}</div>
    <div class="detail-cat">${esc(catLabel)}</div>
    <div class="detail-name">${esc(p.name)}</div>
    <div class="detail-price">${fmtPrice(p.price)} сом <span class="unit">/ ${esc(p.unit)}</span></div>
    <div class="detail-seller" onclick="openSellerChat('${p.sellerId}')">
      <div class="av">🏪</div>
      <div class="info">
        <div class="name">${esc(seller?.name||'')}</div>
        <div class="meta">${getVerifLevel(seller)>=2?'✅ Верифицирован':''}  ·  ${DB.products.filter(x=>x.sellerId===p.sellerId&&x.published).length} товаров</div>
      </div>
    </div>
    ${chars}
    <div class="detail-desc">${esc(p.desc)}</div>
    <div class="detail-actions">
      <button class="btn btn-blue" onclick="openCreateRequest('${p.id}')">📋 Оставить заявку</button>
      <button class="btn btn-ghost" onclick="openSellerChat('${p.sellerId}')" style="width:auto;flex-shrink:0">💬</button>
    </div>`;
  switchTab('detail');
}

/* ======================================================================
   CREATE REQUEST (buyer)
   ====================================================================== */
function openCreateRequest(pid){
  const p=getProduct(pid); if(!p) return;
  document.getElementById('cr-form').innerHTML=`
    <div style="padding-bottom:4px;margin-bottom:12px;border-bottom:1px solid var(--bd)">
      <div style="font-size:.72rem;color:var(--tx2)">Товар/Услуга</div>
      <div style="font-size:.95rem;font-weight:700;margin-top:4px">${esc(p.name)}</div>
      <div style="font-size:.82rem;color:var(--green);margin-top:2px">${fmtPrice(p.price)} сом / ${esc(p.unit)}</div>
    </div>
    <div class="form-group">
      <label>Количество</label>
      <input class="inp-field" type="number" id="cr-qty" value="1" min="1" oninput="crCalc('${p.id}')">
    </div>
    <div class="form-group">
      <label>Итого</label>
      <div style="font-size:1.2rem;font-weight:800;color:var(--green)" id="cr-total">${fmtPrice(p.price)} сом</div>
    </div>
    <div class="form-group">
      <label>Комментарий</label>
      <textarea class="inp-field" id="cr-comment" placeholder="Адрес доставки, пожелания..." style="min-height:80px"></textarea>
    </div>
    <button class="btn btn-blue" onclick="submitRequest('${p.id}')">✅ Отправить заявку</button>`;
  switchTab('create-request');
}
function crCalc(pid){
  const p=getProduct(pid);if(!p)return;
  const qty=Math.max(1,parseInt(document.getElementById('cr-qty').value)||1);
  document.getElementById('cr-total').textContent=fmtPrice(p.price*qty)+' сом';
}
async function submitRequest(pid){
  const p=getProduct(pid);if(!p)return;
  const qty=Math.max(1,parseInt(document.getElementById('cr-qty').value)||1);
  const comment=document.getElementById('cr-comment').value.trim();
  const ok=await commit('market_create_request',{p_product:pid,p_quantity:qty,p_comment:comment},()=>{
  const req={id:'r'+uid(),buyerId:currentUser.id,sellerId:p.sellerId,productId:pid,status:'open',quantity:qty,totalPrice:p.price*qty,comment,createdAt:now()};
  DB.requests.push(req);
  DB.notifications.push({id:'n'+uid(),userId:p.sellerId,text:`Новая заявка от ${currentUser.name}`,ico:'📋',read:false,ts:now()});
  });
  if(!ok) return;
  toast('✅ Заявка отправлена','ok');
  goBack();
}
