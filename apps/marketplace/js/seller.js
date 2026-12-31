'use strict';
/* ======================================================================
   DASHBOARD (Seller)
   ====================================================================== */
function renderDashboard(){
  const myReqs=DB.requests.filter(r=>r.sellerId===currentUser.id);
  const completed=myReqs.filter(r=>r.status==='completed');
  const revenue=completed.reduce((s,r)=>s+r.totalPrice,0);
  const totalViews=DB.products.filter(p=>p.sellerId===currentUser.id).reduce((s,p)=>s+(p.views||0),0);
  const chatCount=DB.chats.filter(c=>c.participants.includes(currentUser.id)).length;

  document.getElementById('dash-stats').innerHTML=`
    <div class="stat-box"><div class="stat-val blue">${totalViews}</div><div class="stat-lbl">👁️ Просмотры</div></div>
    <div class="stat-box"><div class="stat-val orange">${chatCount}</div><div class="stat-lbl">💬 Обращения</div></div>
    <div class="stat-box"><div class="stat-val green">${completed.length}</div><div class="stat-lbl">✅ Выполнено</div></div>
    <div class="stat-box"><div class="stat-val gold">${fmtPrice(revenue)}</div><div class="stat-lbl">💰 Выручка (сом)</div></div>`;

  // Chart: last 7 days
  const days=[];
  for(let i=6;i>=0;i--){
    const d=new Date();d.setDate(d.getDate()-i);
    const key=d.toDateString();      // день по местному времени, как и подпись под столбиком
    const dayReqs=completed.filter(r=>r.createdAt&&new Date(r.createdAt).toDateString()===key);
    days.push({label:d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'}),count:dayReqs.length,rev:dayReqs.reduce((s,r)=>s+r.totalPrice,0)});
  }
  const maxCount=Math.max(...days.map(d=>d.count),1);
  const maxRev=Math.max(...days.map(d=>d.rev),1);
  document.getElementById('dash-chart').innerHTML=days.map(d=>
    `<div class="bar-col">
      <div class="bar-val">${d.count}</div>
      <div class="bar-fill green" style="height:${Math.max(d.count/maxCount*100,3)}%"></div>
      <div class="bar-lbl">${d.label}</div>
    </div>`
  ).join('');

  // Recent requests
  const recent=myReqs.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,5);
  document.getElementById('dash-recent-reqs').innerHTML=recent.length?`<div class="req-list">${recent.map(r=>{
    const p=getProduct(r.productId);
    const buyer=getUser(r.buyerId);
    return `<div class="req-card" onclick="openReqDetail('${r.id}')">
      <div class="req-top"><span class="req-id">#${r.id.slice(0,8)}</span><span class="req-status ${STATUS_CLASS[r.status]}">${STATUS_MAP[r.status]}</span></div>
      <div class="req-product">${esc(p?.name||'')}</div>
      <div class="req-meta"><span>${esc(buyer?.name||'')}</span><span>${fmtPrice(r.totalPrice)} сом</span></div>
    </div>`;
  }).join('')}</div>`:'<div class="empty"><div class="ico">📋</div><p>Пока нет заявок</p></div>';
}

/* ======================================================================
   SELLER PRODUCTS
   ====================================================================== */
function renderMyProducts(){
  let items=DB.products.filter(p=>p.sellerId===currentUser.id);
  const q=document.getElementById('pm-search')?.value?.toLowerCase()||'';
  if(q) items=items.filter(p=>p.name.toLowerCase().includes(q));
  const icons={materials:'🧱',tools:'🔧',equipment:'⚙️',architectural:'📐',construction:'👷',finishing:'🎨',rental:'🚜'};
  document.getElementById('pm-list').innerHTML=items.length?items.map(p=>
    `<div class="pm-card">
      <div class="pm-img">${icons[p.type]||'📦'}</div>
      <div class="pm-info">
        <div class="pm-name">${esc(p.name)}</div>
        <div class="pm-cat">${NOMENCLATURE[p.category]?.types[p.type]?.label||''} › ${NOMENCLATURE[p.category]?.types[p.type]?.groups[p.group]||''}</div>
        <div class="pm-price">${fmtPrice(p.price)} сом/${esc(p.unit)}${p.promoted?' ⭐':''}</div>
      </div>
      <div class="pm-actions">
        <span class="pm-pub ${p.published?'on':'off'}" title="${p.published?'Опубликован':'Скрыт'}"></span>
        <button class="btn btn-ghost btn-xs" onclick="editProduct('${p.id}')">✏️</button>
        <button class="btn btn-red btn-xs" onclick="deleteProduct('${p.id}')">🗑</button>
      </div>
    </div>`
  ).join(''):'<div class="empty"><div class="ico">📦</div><p>Нет товаров</p><div class="sub">Добавьте свой первый товар</div></div>';
}
function filterMyProducts(){ renderMyProducts(); }
async function deleteProduct(pid){
  if(!await KuArcade.confirm('Удалить товар?',{ok:'Удалить',danger:true})) return;
  if(!await commit('market_delete_product',{p_id:pid},()=>{DB.products=DB.products.filter(p=>p.id!==pid)})) return;
  renderMyProducts();toast('Товар удалён','');
}

/* ======================================================================
   PRODUCT FORM
   ====================================================================== */
function openProductForm(pid){
  editingProductId=pid||null;
  const p=pid?getProduct(pid):null;
  document.getElementById('pf-category').value=p?.category||'goods';
  onCategoryChange(p?.type);
  setTimeout(()=>{
    if(p?.type) document.getElementById('pf-type').value=p.type;
    onTypeChange(p?.group);
    setTimeout(()=>{
      if(p?.group) document.getElementById('pf-group').value=p.group;
      document.getElementById('pf-name').value=p?.name||'';
      document.getElementById('pf-desc').value=p?.desc||'';
      document.getElementById('pf-price').value=p?.price||'';
      document.getElementById('pf-unit').value=p?.unit||'шт';
      document.getElementById('pf-published').checked=p?p.published:true;
      document.getElementById('pf-promo').checked=p?.promoted||false;
      togglePromo();
      if(p?.promoBudget) document.getElementById('pf-budget-range').value=p.promoBudget;
      renderCharFields(p);
    },10);
  },10);
  switchTab('product-form');
}
function editProduct(pid){ openProductForm(pid); }
function onCategoryChange(preselect){
  const cat=document.getElementById('pf-category').value;
  const types=NOMENCLATURE[cat].types;
  const sel=document.getElementById('pf-type');
  sel.innerHTML=Object.entries(types).map(([k,v])=>`<option value="${k}">${v.label}</option>`).join('');
  if(preselect) sel.value=preselect;
  onTypeChange();
}
function onTypeChange(preselect){
  const cat=document.getElementById('pf-category').value;
  const type=document.getElementById('pf-type').value;
  const groups=NOMENCLATURE[cat]?.types[type]?.groups||{};
  const sel=document.getElementById('pf-group');
  sel.innerHTML=Object.entries(groups).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  if(preselect) sel.value=preselect;
  renderCharFields();
}
function renderCharFields(p){
  // dynamic characteristic fields based on group
  const chars=p?.chars||{};
  document.getElementById('pf-chars').innerHTML=`
    <div class="form-group"><label>Характеристики (ключ:значение)</label>
    <div id="pf-char-list">${Object.entries(chars).map(([k,v],i)=>`<div class="form-row" style="margin-bottom:6px"><div class="form-group" style="margin-bottom:0"><input class="inp-field pf-ck" value="${esc(k)}" placeholder="Название"></div><div class="form-group" style="margin-bottom:0"><input class="inp-field pf-cv" value="${esc(v)}" placeholder="Значение"></div></div>`).join('')}</div>
    <button class="btn btn-ghost btn-xs" style="margin-top:6px" onclick="addCharField()">+ Добавить характеристику</button></div>`;
}
function addCharField(){
  const list=document.getElementById('pf-char-list');
  list.insertAdjacentHTML('beforeend',`<div class="form-row" style="margin-bottom:6px"><div class="form-group" style="margin-bottom:0"><input class="inp-field pf-ck" placeholder="Название"></div><div class="form-group" style="margin-bottom:0"><input class="inp-field pf-cv" placeholder="Значение"></div></div>`);
}
function togglePromo(){
  document.getElementById('pf-promo-budget').style.display=document.getElementById('pf-promo').checked?'block':'none';
}
async function saveProduct(){
  const category=document.getElementById('pf-category').value;
  const type=document.getElementById('pf-type').value;
  const group=document.getElementById('pf-group').value;
  const name=document.getElementById('pf-name').value.trim();
  const desc=document.getElementById('pf-desc').value.trim();
  const price=parseFloat(document.getElementById('pf-price').value)||0;
  const unit=document.getElementById('pf-unit').value;
  const published=document.getElementById('pf-published').checked;
  const promoted=document.getElementById('pf-promo').checked;
  const promoBudget=promoted?parseInt(document.getElementById('pf-budget-range').value):0;
  if(!name){toast('Укажите наименование','err');return;}
  if(price<=0){toast('Укажите цену','err');return;}
  // chars
  const cks=document.querySelectorAll('.pf-ck');
  const cvs=document.querySelectorAll('.pf-cv');
  const chars={};
  cks.forEach((el,i)=>{const k=el.value.trim();const v=cvs[i]?.value.trim();if(k&&v) chars[k]=v;});

  const fields={category,type,group,name,desc,price,unit,published,promoted,promoBudget,chars};
  const ok=await commit('market_save_product',{p:{...fields,id:editingProductId}},()=>{
  if(editingProductId){
    const p=getProduct(editingProductId);
    if(p){Object.assign(p,fields);}
  } else {
    DB.products.push({id:'p'+uid(),sellerId:currentUser.id,...fields,createdAt:now(),views:0});
  }
  });
  if(!ok) return;
  toast('✅ Сохранено','ok');
  editingProductId=null;
  goBack();
}
