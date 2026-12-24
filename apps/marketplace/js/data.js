'use strict';
/* ======================================================================
   DATA & STATE
   ====================================================================== */
const STORE_KEY = 'stroymarket_data';
const NOMENCLATURE = {
  goods: {
    label: 'Товар',
    types: {
      materials: {label:'Материалы', groups:{concrete:'Бетон',rebar:'Арматура',wood:'Лес/Пиломатериалы',brick:'Кирпич',cement:'Цемент',sand:'Песок/Щебень',roofing:'Кровля',insulation:'Утеплитель',pipes:'Трубы',tiles:'Плитка',paint:'Краска/ЛКМ',drywall:'Гипсокартон',glass:'Стекло'}},
      tools: {label:'Инструменты', groups:{hand:'Ручной инструмент',power:'Электроинструмент',measuring:'Измерительный',welding:'Сварочное оборудование',plumbing:'Сантехнический'}},
      equipment: {label:'Оборудование', groups:{mixers:'Бетоносмесители',generators:'Генераторы',pumps:'Насосы',scaffolding:'Леса/Подмости',lifting:'Подъёмное оборудование'}}
    }
  },
  services: {
    label: 'Услуга',
    types: {
      architectural: {label:'Архитектурные', groups:{design:'Проектировка',drawing:'Чертёж',geodesy:'Геодезия',supervision:'Авторский надзор'}},
      construction: {label:'Строительные', groups:{foundation:'Фундамент',walls:'Кладка стен',roofwork:'Кровельные работы',concrete_work:'Бетонные работы',demolition:'Демонтаж'}},
      finishing: {label:'Отделочные', groups:{plastering:'Штукатурка',tiling:'Укладка плитки',painting:'Покраска',flooring:'Напольные покрытия',electrical:'Электромонтаж',plumbing_s:'Сантехника'}},
      rental: {label:'Аренда', groups:{equipment_r:'Аренда оборудования',tools_r:'Аренда инструментов',transport:'Аренда транспорта'}}
    }
  }
};
const STAGES = [
  {id:'design',label:'Проектирование',ico:'📐'},
  {id:'foundation',label:'Фундамент',ico:'🏗️'},
  {id:'structure',label:'ПСО',ico:'🧱'},
  {id:'roofing',label:'Кровля',ico:'🏠'},
  {id:'finishing',label:'Отделка',ico:'🎨'},
  {id:'engineering',label:'Инженерные сети',ico:'⚡'},
  {id:'landscaping',label:'Благоустройство',ico:'🌿'}
];
const STAGE_MAP = {
  design:['architectural','geodesy','supervision','drawing','design','measuring'],
  foundation:['concrete','rebar','sand','cement','foundation','concrete_work'],
  structure:['brick','wood','cement','concrete','rebar','walls','scaffolding','lifting'],
  roofing:['roofing','insulation','roofwork'],
  finishing:['tiles','paint','drywall','glass','plastering','tiling','painting','flooring','electrical','plumbing_s'],
  engineering:['pipes','pumps','generators','electrical','plumbing_s'],
  landscaping:['sand','paint','tiles']
};
const STATUS_MAP = {open:'Открыт',assigned:'Назначен',processing:'В обработке',completed:'Выполнен',rejected:'Отказан'};
const STATUS_CLASS = {open:'st-open',assigned:'st-assigned',processing:'st-processing',completed:'st-completed',rejected:'st-rejected'};
const SUBS = [
  {id:'free',name:'FREE',price:'0',period:'',features:['До 10 товаров','Базовая статистика','Стандартный показ']},
  {id:'basic',name:'BASIC',price:'990',period:'/мес',features:['До 50 товаров','Расширенная статистика','Приоритетный показ']},
  {id:'pro',name:'PRO',price:'2990',period:'/мес',features:['До 200 товаров','Полная аналитика','Топ выдачи','Персональный менеджер']},
  {id:'enterprise',name:'ENTERPRISE',price:'9990',period:'/мес',features:['Безлимит товаров','API интеграция','Выделенная поддержка','Брендированная витрина']}
];

let DB, currentUser, navHistory = [], currentTab = '', editingProductId = null;

function loadDB() {
  const raw = lsGet(STORE_KEY);
  if (raw) { try { DB = JSON.parse(raw); } catch(e) { DB = null; } }
  if (!DB) DB = createDemoDB();
  return DB;
}
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}}
function lsDel(k){try{localStorage.removeItem(k)}catch(e){}}
function saveDB() { if(!cloudMode && !lsSet(STORE_KEY, JSON.stringify(DB)) && !saveDB.warned){ saveDB.warned=true; KuArcade.toast('Память браузера недоступна или заполнена: изменения не сохраняются','bad',5000); } }

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function now() { return new Date().toISOString(); }
function fmtDate(iso) { if(!iso) return ''; const d=new Date(iso); return d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit'})+' '+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}); }
function fmtPrice(n){ return Number(n).toLocaleString('ru-RU') }
function getUser(id){ return DB.users.find(u=>u.id===id) }
function getProduct(id){ return DB.products.find(p=>p.id===id) }

/* ---- DEMO DATA ---- */
function createDemoDB(){
  const sellers = [
    {id:'s1',phone:'+996555111111',email:'beton@mail.kg',name:'ТОО БетонПлюс',role:'seller',phoneVerified:true,emailVerified:true,verified:3,subscription:'pro',company:'ТОО БетонПлюс',inn:'123456789',promoted:true},
    {id:'s2',phone:'+996555222222',email:'wood@mail.kg',name:'ЛесТорг',role:'seller',phoneVerified:true,emailVerified:true,verified:2,subscription:'basic',company:'ИП ЛесТорг',inn:'987654321',promoted:false},
    {id:'s3',phone:'+996555333333',email:'tools@mail.kg',name:'ИнструментМаркет',role:'seller',phoneVerified:true,emailVerified:true,verified:2,subscription:'free',company:'ИП Инструмент',inn:'456789123',promoted:true},
    {id:'s4',phone:'+996555444444',email:'architect@mail.kg',name:'АрхСтудия Бишкек',role:'seller',phoneVerified:true,emailVerified:true,verified:3,subscription:'pro',company:'ООО АрхСтудия',inn:'321654987',promoted:true}
  ];
  const buyers = [
    {id:'b1',phone:'+996555999999',email:'buyer@mail.kg',name:'Азамат Токтоев',role:'buyer',phoneVerified:true,emailVerified:true,verified:0,buyerType:'individual'},
    {id:'b2',phone:'+996555888888',email:'builder@mail.kg',name:'ОсОО Строймастер',role:'buyer',phoneVerified:true,emailVerified:true,verified:2,buyerType:'company',company:'ОсОО Строймастер',inn:'111222333'}
  ];
  const products = [
    {id:'p1',sellerId:'s1',category:'goods',type:'materials',group:'concrete',name:'Бетон М300 B22.5',desc:'Товарный бетон марки М300 с доставкой по Бишкеку и пригороду. Подходит для фундаментов, перекрытий.',price:4500,unit:'м³',published:true,promoted:true,promoBudget:15,chars:{mark:'M300',class:'B22.5',filler:'Гранит',delivery:'Миксер 7м³'},createdAt:'2026-03-01T10:00:00Z',views:342},
    {id:'p2',sellerId:'s1',category:'goods',type:'materials',group:'concrete',name:'Бетон М200 B15',desc:'Бетон для лёгких конструкций и стяжек.',price:3800,unit:'м³',published:true,promoted:false,promoBudget:0,chars:{mark:'M200',class:'B15',filler:'Гравий'},createdAt:'2026-03-02T10:00:00Z',views:187},
    {id:'p3',sellerId:'s1',category:'goods',type:'materials',group:'cement',name:'Цемент ПЦ-500 Д0',desc:'Портландцемент высокой марки. Мешки 50кг.',price:520,unit:'шт',published:true,promoted:false,promoBudget:0,chars:{mark:'ПЦ-500',weight:'50кг',producer:'Кант Цемент'},createdAt:'2026-03-03T10:00:00Z',views:456},
    {id:'p4',sellerId:'s2',category:'goods',type:'materials',group:'wood',name:'Доска обрезная 50x150x6000',desc:'Сосна, камерная сушка. Идеальная геометрия.',price:1200,unit:'м³',published:true,promoted:false,promoBudget:0,chars:{wood:'Сосна',drying:'Камерная',size:'50×150×6000мм'},createdAt:'2026-03-05T10:00:00Z',views:298},
    {id:'p5',sellerId:'s2',category:'goods',type:'materials',group:'wood',name:'Брус клееный 200x200',desc:'Клееный брус для строительства домов.',price:18500,unit:'м³',published:true,promoted:true,promoBudget:20,chars:{wood:'Ель',type:'Клееный',size:'200×200мм'},createdAt:'2026-03-06T10:00:00Z',views:164},
    {id:'p6',sellerId:'s3',category:'goods',type:'tools',group:'power',name:'Перфоратор Bosch GBH 2-26',desc:'Мощный перфоратор для профессиональных работ. SDS-plus.',price:15900,unit:'шт',published:true,promoted:true,promoBudget:10,chars:{power:'800Вт',energy:'2.7Дж',rpm:'0-900',type:'SDS-plus'},createdAt:'2026-03-07T10:00:00Z',views:521},
    {id:'p7',sellerId:'s3',category:'goods',type:'tools',group:'hand',name:'Набор ключей 1/2" 24пр',desc:'Набор торцевых головок и ключей. Хром-ванадий.',price:3200,unit:'шт',published:true,promoted:false,promoBudget:0,chars:{pieces:'24',material:'Cr-V',drive:'1/2"'},createdAt:'2026-03-08T10:00:00Z',views:189},
    {id:'p8',sellerId:'s3',category:'goods',type:'equipment',group:'generators',name:'Генератор бензиновый 5кВт',desc:'Надёжный генератор для строительной площадки.',price:45000,unit:'шт',published:true,promoted:false,promoBudget:0,chars:{power:'5кВт',fuel:'Бензин АИ-92',tank:'25л',runtime:'10ч'},createdAt:'2026-03-09T10:00:00Z',views:87},
    {id:'p9',sellerId:'s4',category:'services',type:'architectural',group:'design',name:'Проектирование жилого дома',desc:'Полный архитектурный проект: планировки, фасады, разрезы, 3D-визуализация.',price:35000,unit:'услуга',published:true,promoted:true,promoBudget:15,chars:{area:'до 300м²',floors:'до 3',includes:'АР + КР + 3D'},createdAt:'2026-03-10T10:00:00Z',views:412},
    {id:'p10',sellerId:'s4',category:'services',type:'architectural',group:'geodesy',name:'Геодезическая съёмка участка',desc:'Топографическая съёмка для строительства.',price:8000,unit:'услуга',published:true,promoted:false,promoBudget:0,chars:{area:'до 10 соток',accuracy:'±2см',result:'Цифровой план'},createdAt:'2026-03-11T10:00:00Z',views:156},
    {id:'p11',sellerId:'s1',category:'goods',type:'materials',group:'rebar',name:'Арматура А500С d12',desc:'Стержневая арматура для ЖБ конструкций.',price:68000,unit:'тонна',published:true,promoted:false,promoBudget:0,chars:{class:'А500С',diameter:'12мм',length:'11.7м'},createdAt:'2026-03-12T10:00:00Z',views:278},
    {id:'p12',sellerId:'s3',category:'goods',type:'tools',group:'welding',name:'Сварочный аппарат инвертор 250А',desc:'Компактный инверторный сварочный аппарат.',price:12500,unit:'шт',published:true,promoted:false,promoBudget:0,chars:{current:'250А',voltage:'220В',type:'MMA'},createdAt:'2026-03-13T10:00:00Z',views:198},
    {id:'p13',sellerId:'s2',category:'goods',type:'materials',group:'brick',name:'Кирпич облицовочный красный',desc:'Керамический облицовочный кирпич М150.',price:14,unit:'шт',published:true,promoted:false,promoBudget:0,chars:{mark:'М150',size:'250×120×65',color:'Красный'},createdAt:'2026-03-14T10:00:00Z',views:312},
    {id:'p14',sellerId:'s4',category:'services',type:'construction',group:'foundation',name:'Монтаж ленточного фундамента',desc:'Полный цикл: разметка, опалубка, армирование, заливка.',price:2500,unit:'м²',published:true,promoted:false,promoBudget:0,chars:{type:'Ленточный',depth:'до 1.5м',includes:'Работа + опалубка'},createdAt:'2026-03-15T10:00:00Z',views:234},
    {id:'p15',sellerId:'s4',category:'services',type:'finishing',group:'plastering',name:'Штукатурка стен машинная',desc:'Машинная штукатурка гипсовой смесью. Ровные стены под обои/покраску.',price:350,unit:'м²',published:true,promoted:false,promoBudget:0,chars:{method:'Машинная',material:'Гипс',thickness:'до 30мм'},createdAt:'2026-03-16T10:00:00Z',views:189}
  ];
  const requests = [
    {id:'r1',buyerId:'b1',sellerId:'s1',productId:'p1',status:'completed',quantity:15,totalPrice:67500,comment:'Нужна доставка до объекта на ул. Ахунбаева',createdAt:'2026-03-10T09:00:00Z'},
    {id:'r2',buyerId:'b2',sellerId:'s1',productId:'p3',status:'processing',quantity:200,totalPrice:104000,comment:'200 мешков цемента на стройплощадку',createdAt:'2026-03-20T11:00:00Z'},
    {id:'r3',buyerId:'b1',sellerId:'s3',productId:'p6',status:'open',quantity:2,totalPrice:31800,comment:'2 перфоратора для бригады',createdAt:'2026-03-25T14:00:00Z'},
    {id:'r4',buyerId:'b2',sellerId:'s4',productId:'p9',status:'assigned',quantity:1,totalPrice:35000,comment:'Проект дома 200м², 2 этажа',createdAt:'2026-03-22T10:00:00Z'},
    {id:'r5',buyerId:'b1',sellerId:'s2',productId:'p4',status:'rejected',quantity:5,totalPrice:6000,comment:'Доски для забора',createdAt:'2026-03-18T08:00:00Z'}
  ];
  const chats = [
    {id:'c1',participants:['b1','s1'],messages:[
      {from:'b1',text:'Здравствуйте! Бетон М300 есть в наличии?',ts:'2026-03-10T08:30:00Z'},
      {from:'s1',text:'Добрый день! Да, есть. В каком объёме нужен?',ts:'2026-03-10T08:32:00Z'},
      {from:'b1',text:'15 кубов, с доставкой миксером на ул. Ахунбаева',ts:'2026-03-10T08:35:00Z'},
      {from:'s1',text:'Принято! Оформляю заявку. Доставка завтра до 10:00',ts:'2026-03-10T08:40:00Z'}
    ]},
    {id:'c2',participants:['b2','s4'],messages:[
      {from:'b2',text:'Нужен проект 2-этажного дома 200м²',ts:'2026-03-22T09:00:00Z'},
      {from:'s4',text:'Здравствуйте! Какой стиль предпочитаете?',ts:'2026-03-22T09:05:00Z'},
      {from:'b2',text:'Современный минимализм, плоская кровля',ts:'2026-03-22T09:10:00Z'},
      {from:'s4',text:'Отлично, подготовлю КП с примерами. Стоимость 35 000 сом с 3D визуализацией',ts:'2026-03-22T09:15:00Z'}
    ]},
    {id:'c3',participants:['b1','s3'],messages:[
      {from:'b1',text:'Перфоратор Bosch GBH 2-26 есть?',ts:'2026-03-25T13:00:00Z'},
      {from:'s3',text:'Да, в наличии! 15 900 сом/шт',ts:'2026-03-25T13:05:00Z'}
    ]}
  ];
  const notifications = [
    {id:'n1',userId:'b1',text:'Ваша заявка #r1 выполнена',ico:'✅',read:false,ts:'2026-03-15T10:00:00Z'},
    {id:'n2',userId:'s1',text:'Новая заявка #r2 от ОсОО Строймастер',ico:'📋',read:false,ts:'2026-03-20T11:00:00Z'},
    {id:'n3',userId:'b1',text:'Заявка #r5 отклонена продавцом',ico:'❌',read:false,ts:'2026-03-19T09:00:00Z'},
    {id:'n4',userId:'s3',text:'Новая заявка #r3 от Азамат Токтоев',ico:'📋',read:false,ts:'2026-03-25T14:00:00Z'},
    {id:'n5',userId:'b2',text:'Заявка #r4 назначена на продавца',ico:'👤',read:false,ts:'2026-03-22T10:30:00Z'},
    {id:'n6',userId:'s4',text:'У вас 412 просмотров за неделю',ico:'👁️',read:true,ts:'2026-03-26T08:00:00Z'}
  ];
  return {users:[...sellers,...buyers],products,requests,chats,notifications};
}
