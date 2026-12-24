'use strict';
/* ===== ДАННЫЕ СЛОВАРЯ: таблицы dict_* в Supabase =====
 * Читают все, меняют вошедшие в аккаунт — это проверяет сервер, здесь только понятные сообщения.
 * Записи правятся по ключу (id слова или категории, код языка), поэтому чужие изменения не задеваются. */
const PAGE = 1000;                                   // столько строк Supabase отдаёт за один запрос

const canEdit = () => !!KuCloud.user;
function editGuard(){ if(canEdit()) return true; toast('Чтобы изменять словарь, войдите в аккаунт','err'); return false; }
function needLogin(){ if(!canEdit()) throw new Error('чтобы изменять словарь, войдите в аккаунт'); }

const wordFromRow = r => ({id:r.id,category:r.category,langFrom:r.lang_from,wordFrom:r.word_from,langTo:r.lang_to,wordTo:r.word_to,transcription:r.transcription||''});
const wordToRow = w => ({category:w.category,lang_from:w.langFrom,word_from:w.wordFrom,lang_to:w.langTo,word_to:w.wordTo,transcription:w.transcription||''});

const DictApi = {
  languages: () => KuCloud.query(db=>db.from('dict_languages').select('code,name').order('created_at').order('code')),
  categories: () => KuCloud.query(db=>db.from('dict_categories').select('id,name,icon').order('created_at').order('id')),
  ratings: () => KuCloud.rpc('dict_rating'),
  async words(){
    const all=[];
    for(let last=0;;){
      const part=await KuCloud.query(db=>db.from('dict_words').select('*').gt('id',last).order('id').limit(PAGE));
      all.push(...part.map(wordFromRow));
      if(part.length<PAGE) return all;
      last=part[part.length-1].id;
    }
  },
  /** Добавить строки; возвращает сохранённые записи (у слов — с id). */
  async add(table,rows){
    needLogin();
    const out=[];
    for(let i=0;i<rows.length;i+=PAGE/2) out.push(...await KuCloud.query(db=>db.from(table).insert(rows.slice(i,i+PAGE/2)).select()));
    return out;
  },
  async save(table,key,id,values){
    needLogin();
    const [row]=await KuCloud.query(db=>db.from(table).update(values).eq(key,id).select());
    if(!row) throw new Error('запись уже удалена — обновите словарь (🔄)');
    return row;
  },
  async remove(table,key,id){
    needLogin();
    await KuCloud.query(db=>db.from(table).delete().eq(key,id));
  }
};

function openUserMenu(){
  if(!currentUser)return;
  showModal(`
    <h3>${esc(currentUser.login)}</h3>
    <p style="color:var(--tx2);font-size:.82rem;margin-bottom:16px">Роль: ${isAdmin()?'администратор':canEdit()?'игрок':'гость'}</p>
    ${Platform?'<button class="btn btn-ghost mb8" onclick="Platform.ui.openSettings();closeModal()">⚙️ Настройки платформы</button>':''}
  `);
}

function logEvent(action,details){ Platform?.system.log('dictionary',action,String(details)); }
