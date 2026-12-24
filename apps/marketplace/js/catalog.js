'use strict';
/* ======================================================================
   CATALOG (Buyer main view)
   ====================================================================== */
let catalogFilter = {category:null,type:null,group:null,stage:null,search:'',seller:null};

function renderCatalog(){
  renderStageChips();
  renderFilterChips();
  renderRecommendedSellers();
  renderProductGrid();
}

function renderStageChips(){
  document.getElementById('stage-chips').innerHTML=STAGES.map(s=>
    `<div class="stage-chip${catalogFilter.stage===s.id?' active':''}" onclick="filterByStage('${s.id}')">${s.ico} ${s.label}</div>`
  ).join('');
}

function renderFilterChips(){
  const chips=[{id:null,label:'Все'}];
  if(catalogFilter.category){
    const t=NOMENCLATURE[catalogFilter.category].types;
    Object.keys(t).forEach(k=>chips.push({id:k,label:t[k].label}));
  } else {
    chips.push({id:'materials',label:'Материалы'},{id:'tools',label:'Инструменты'},{id:'equipment',label:'Оборудование'},{id:'architectural',label:'Архитектурные'},{id:'construction',label:'Строительные'},{id:'finishing',label:'Отделочные'},{id:'rental',label:'Аренда'});
  }
  document.getElementById('filter-chips').innerHTML=chips.map(c=>
    `<div class="filter-chip${catalogFilter.type===c.id?' active':''}" onclick="filterByType(${c.id?`'${c.id}'`:'null'})">${c.label}</div>`
  ).join('');
}

function renderRecommendedSellers(){
  const promoted=DB.users.filter(u=>u.role==='seller'&&u.promoted);
  document.getElementById('rec-sellers').innerHTML=promoted.map(s=>{
    const pCount=DB.products.filter(p=>p.sellerId===s.id&&p.published).length;
    return `<div class="rec-card" onclick="filterBySeller('${s.id}')">
      <div class="rec-img">🏪</div>
      <div class="rec-info">
        <div class="rec-name">${esc(s.name)}</div>
        <div class="rec-price">${pCount} товаров</div>
      </div>
    </div>`;
  }).join('');
}

function renderProductGrid(){
  let items=DB.products.filter(p=>p.published);
  if(catalogFilter.category) items=items.filter(p=>p.category===catalogFilter.category);
  if(catalogFilter.type) items=items.filter(p=>p.type===catalogFilter.type);
  if(catalogFilter.group) items=items.filter(p=>p.group===catalogFilter.group);
  if(catalogFilter.seller) items=items.filter(p=>p.sellerId===catalogFilter.seller);
  if(catalogFilter.stage){
    const groups=STAGE_MAP[catalogFilter.stage]||[];
    items=items.filter(p=>groups.includes(p.group)||groups.includes(p.type));
  }
  if(catalogFilter.search){
    const q=catalogFilter.search.toLowerCase();
    items=items.filter(p=>p.name.toLowerCase().includes(q)||p.desc.toLowerCase().includes(q)||(p.group&&p.group.toLowerCase().includes(q)));
  }
  // promoted first
  items.sort((a,b)=>(b.promoted?1:0)-(a.promoted?1:0));

  document.getElementById('product-count').textContent=items.length+' товаров';
  const icons={materials:'🧱',tools:'🔧',equipment:'⚙️',architectural:'📐',construction:'👷',finishing:'🎨',rental:'🚜'};
  document.getElementById('product-grid').innerHTML=items.length?items.map(p=>{
    const seller=getUser(p.sellerId);
    return `<div class="product-card" onclick="openProduct('${p.id}')">
      <div class="product-img">${icons[p.type]||'📦'}${p.promoted?'<span class="promo-tag">⭐ Топ</span>':''}</div>
      <div class="product-info">
        <div class="product-name">${esc(p.name)}</div>
        <div class="product-seller">${esc(seller?.name||'')}${getVerifLevel(seller)>=2?'<span class="verified">✓</span>':''}</div>
        <div class="product-price">${fmtPrice(p.price)} <span class="product-unit">сом/${esc(p.unit)}</span></div>
      </div>
    </div>`;
  }).join(''):'<div class="empty"><div class="ico">🔍</div><p>Товары не найдены</p><div class="sub">Попробуйте изменить фильтры</div></div>';
}

function filterByCategory(cat){
  catalogFilter={category:cat,type:null,group:null,stage:null,search:catalogFilter.search,seller:null};
  renderCatalog();
}
function filterByType(type){
  catalogFilter.type=type;catalogFilter.group=null;
  renderFilterChips();renderProductGrid();
}
function filterByStage(stage){
  catalogFilter.stage=catalogFilter.stage===stage?null:stage;
  catalogFilter.type=null;catalogFilter.group=null;
  renderCatalog();
}
function filterBySeller(sid){
  catalogFilter.seller=catalogFilter.seller===sid?null:sid;
  renderProductGrid();
}
function filterCatalog(){
  catalogFilter.search=document.getElementById('catalog-search').value;
  renderProductGrid();
}
