-- KuApp · СтройМаркет. Клиент работает только через market_*: каждая изменяющая функция возвращает
-- свежий снимок данных, видимых этому игроку. Прямого доступа к таблицам нет (кроме чтения администратором).

create table public.market_profiles (
  id             uuid primary key default gen_random_uuid(),
  player_id      text not null unique references public.players (id) on delete cascade,
  name           text not null default '' check (char_length(name) <= 120),
  phone          text not null default '' check (char_length(phone) <= 32),
  email          text not null default '' check (char_length(email) <= 200),
  role           text not null default 'buyer' check (role in ('buyer', 'seller')),
  buyer_type     text not null default 'individual' check (buyer_type in ('individual', 'company')),
  company        text not null default '' check (char_length(company) <= 200),
  inn            text not null default '' check (char_length(inn) <= 32),
  email_verified boolean not null default false,
  verified       smallint not null default 0 check (verified between 0 and 3),
  subscription   text not null default 'free' check (subscription in ('free', 'basic', 'pro', 'enterprise')),
  created_at     timestamptz not null default now()
);
create table public.market_products (
  id           uuid primary key default gen_random_uuid(),
  seller_id    uuid not null references public.market_profiles (id) on delete cascade,
  category     text not null check (category in ('goods', 'services')),
  type         text not null check (char_length(type) <= 40),
  grp          text not null default '' check (char_length(grp) <= 40),
  name         text not null check (char_length(name) between 1 and 200),
  descr        text not null default '' check (char_length(descr) <= 4000),
  price        numeric(14, 2) not null check (price > 0),
  unit         text not null default 'шт' check (char_length(unit) <= 20),
  published    boolean not null default true,
  promoted     boolean not null default false,
  promo_budget integer not null default 0 check (promo_budget between 0 and 100),
  chars        jsonb not null default '{}' check (jsonb_typeof(chars) = 'object' and pg_column_size(chars) <= 8000),
  views        integer not null default 0,
  created_at   timestamptz not null default now()
);
create index market_products_seller_idx on public.market_products (seller_id);
create index market_products_public_idx on public.market_products (created_at desc) where published;
create table public.market_requests (
  id          uuid primary key default gen_random_uuid(),
  buyer_id    uuid not null references public.market_profiles (id) on delete cascade,
  seller_id   uuid not null references public.market_profiles (id) on delete cascade,
  product_id  uuid references public.market_products (id) on delete set null,
  status      text not null default 'open' check (status in ('open', 'assigned', 'processing', 'completed', 'rejected')),
  quantity    integer not null check (quantity between 1 and 1000000),
  total_price numeric(20, 2) not null,
  comment     text not null default '' check (char_length(comment) <= 2000),
  created_at  timestamptz not null default now()
);
create index market_requests_buyer_idx on public.market_requests (buyer_id);
create index market_requests_seller_idx on public.market_requests (seller_id);
create index market_requests_product_idx on public.market_requests (product_id);
create table public.market_chats (
  id         uuid primary key default gen_random_uuid(),
  a_id       uuid not null references public.market_profiles (id) on delete cascade,
  b_id       uuid not null references public.market_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (a_id < b_id),
  unique (a_id, b_id)
);
create index market_chats_b_idx on public.market_chats (b_id);
create table public.market_messages (
  id         bigint generated always as identity primary key,
  chat_id    uuid not null references public.market_chats (id) on delete cascade,
  sender_id  uuid not null references public.market_profiles (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index market_messages_chat_idx on public.market_messages (chat_id, id);
create index market_messages_sender_idx on public.market_messages (sender_id);
create table public.market_notifications (
  id         bigint generated always as identity primary key,
  profile_id uuid not null references public.market_profiles (id) on delete cascade,
  text       text not null,
  icon       text not null default '📋',
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index market_notifications_profile_idx on public.market_notifications (profile_id, id desc);

do $$
declare t text;
begin
  foreach t in array array['market_profiles', 'market_products', 'market_requests', 'market_chats', 'market_messages', 'market_notifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_admin()))', t || '_admin_read', t);
  end loop;
end $$;

-- Профиль текущего игрока; при первом входе создаётся покупателем.
create function private.market_me() returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_id uuid;
begin
  select id into v_id from public.market_profiles where player_id = v_player;
  if v_id is null then
    insert into public.market_profiles (player_id, name)
    select v_player, coalesce(nullif(p.name, ''), 'Покупатель') from public.players p where p.id = v_player
    on conflict (player_id) do update set player_id = excluded.player_id returning id into v_id;
  end if;
  return v_id;
end $$;

-- Телефон, почта и ИНН — только свои; телефон второй стороны открывается после заявки.
create function private.market_snapshot(p_me uuid) returns jsonb
language sql stable set search_path = ''
as $$
  with prod as (
    select * from public.market_products where published or seller_id = p_me order by created_at desc limit 1000
  ), req as (
    select * from public.market_requests where p_me in (buyer_id, seller_id) order by created_at desc limit 500
  ), chat as (
    select * from public.market_chats where p_me in (a_id, b_id)
  ), people as (
    select p_me as id union select seller_id from prod union select buyer_id from req union select seller_id from req
    union select a_id from chat union select b_id from chat
  )
  select jsonb_build_object(
    'me', p_me,
    'users', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id, 'name', u.name, 'role', u.role, 'buyerType', u.buyer_type, 'company', u.company,
        'phoneVerified', true, 'emailVerified', u.email_verified, 'verified', u.verified, 'subscription', u.subscription,
        'promoted', u.role = 'seller' and exists (select 1 from prod where prod.seller_id = u.id and prod.promoted),
        'phone', case when u.id = p_me or exists (select 1 from req where u.id in (req.buyer_id, req.seller_id)) then u.phone else '' end,
        'email', case when u.id = p_me then u.email else '' end,
        'inn', case when u.id = p_me then u.inn else '' end)), '[]')
      from public.market_profiles u where u.id in (select id from people)),
    'products', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'sellerId', seller_id, 'category', category, 'type', type, 'group', grp, 'name', name, 'desc', descr,
        'price', price, 'unit', unit, 'published', published, 'promoted', promoted, 'promoBudget', promo_budget,
        'chars', chars, 'views', views, 'createdAt', created_at) order by created_at), '[]') from prod),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'buyerId', buyer_id, 'sellerId', seller_id, 'productId', product_id, 'status', status,
        'quantity', quantity, 'totalPrice', total_price, 'comment', comment, 'createdAt', created_at) order by created_at), '[]') from req),
    'chats', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'participants', jsonb_build_array(c.a_id, c.b_id),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', m.sender_id, 'text', m.text, 'ts', m.created_at) order by m.id), '[]')
                     from (select * from public.market_messages where chat_id = c.id order by id desc limit 200) m)) order by c.created_at), '[]') from chat c),
    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'userId', p_me, 'text', n.text, 'ico', n.icon,
        'read', n.read, 'ts', n.created_at) order by n.id), '[]')
      from (select * from public.market_notifications where profile_id = p_me order by id desc limit 100) n))
$$;

create function public.market_open() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me();      -- отдельным шагом: снимок должен увидеть только что созданный профиль
begin
  return private.market_snapshot(v_me);
end $$;

create function public.market_save_profile(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me();
begin
  update public.market_profiles u set
    name = coalesce(nullif(btrim(p ->> 'name'), ''), u.name), phone = coalesce(p ->> 'phone', u.phone),
    email = coalesce(p ->> 'email', u.email),
    email_verified = coalesce((p ->> 'emailVerified')::boolean, u.email_verified)
      and coalesce(p ->> 'email', u.email) <> '',
    role = coalesce(p ->> 'role', u.role), buyer_type = coalesce(p ->> 'buyerType', u.buyer_type),
    company = coalesce(p ->> 'company', u.company), inn = coalesce(p ->> 'inn', u.inn),
    -- Проверки документов и оплаты в приложении пока нет: уровень и подписку ставит сам пользователь.
    verified = coalesce((p ->> 'verified')::smallint, u.verified), subscription = coalesce(p ->> 'subscription', u.subscription)
  where id = v_me;
  return private.market_snapshot(v_me);
end $$;

create function public.market_save_product(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_promoted boolean := coalesce((p ->> 'promoted')::boolean, false);
begin
  if v_id is null then
    if (select role from public.market_profiles where id = v_me) <> 'seller' then raise exception 'Товары добавляет продавец — смените роль в профиле'; end if;
    if (select count(*) from public.market_products where seller_id = v_me) >= 500 then raise exception 'Слишком много товаров'; end if;
    insert into public.market_products (seller_id, category, type, grp, name, descr, price, unit, published, promoted, promo_budget, chars)
    values (v_me, p ->> 'category', p ->> 'type', coalesce(p ->> 'group', ''), p ->> 'name', coalesce(p ->> 'desc', ''), (p ->> 'price')::numeric,
      coalesce(p ->> 'unit', 'шт'), coalesce((p ->> 'published')::boolean, true), v_promoted,
      case when v_promoted then coalesce((p ->> 'promoBudget')::integer, 0) else 0 end, coalesce(p -> 'chars', '{}'));
  else
    update public.market_products set category = p ->> 'category', type = p ->> 'type', grp = coalesce(p ->> 'group', ''), name = p ->> 'name',
      descr = coalesce(p ->> 'desc', ''), price = (p ->> 'price')::numeric, unit = coalesce(p ->> 'unit', 'шт'),
      published = coalesce((p ->> 'published')::boolean, true), promoted = v_promoted,
      promo_budget = case when v_promoted then coalesce((p ->> 'promoBudget')::integer, 0) else 0 end, chars = coalesce(p -> 'chars', '{}')
    where id = v_id and seller_id = v_me;
    if not found then raise exception 'Товар не найден'; end if;
  end if;
  return private.market_snapshot(v_me);
end $$;

create function public.market_delete_product(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me();
begin
  delete from public.market_products where id = p_id and seller_id = v_me;
  return private.market_snapshot(v_me);
end $$;

create function public.market_view_product(p_id uuid) returns void
language sql volatile security definer set search_path = ''
as $$ update public.market_products set views = views + 1 where id = p_id and published and seller_id <> private.market_me() $$;

create function public.market_create_request(p_product uuid, p_quantity integer, p_comment text default '') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me(); pr public.market_products; v_name text;
begin
  select * into pr from public.market_products where id = p_product and published;
  if pr.id is null then raise exception 'Товар снят с публикации'; end if;
  if pr.seller_id = v_me then raise exception 'Это ваш товар'; end if;
  insert into public.market_requests (buyer_id, seller_id, product_id, quantity, total_price, comment)
  values (v_me, pr.seller_id, pr.id, p_quantity, pr.price * p_quantity, left(coalesce(p_comment, ''), 2000));
  select name into v_name from public.market_profiles where id = v_me;
  insert into public.market_notifications (profile_id, text) values (pr.seller_id, 'Новая заявка от ' || v_name);
  return private.market_snapshot(v_me);
end $$;

create function public.market_set_request_status(p_id uuid, p_status text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me(); r public.market_requests; v_ok boolean;
begin
  select * into r from public.market_requests where id = p_id and v_me in (buyer_id, seller_id) for update;
  if r.id is null then raise exception 'Заявка не найдена'; end if;
  -- продавец ведёт заявку по шагам, покупатель может только отменить
  v_ok := case when r.seller_id = v_me
    then (r.status, p_status) in (('open', 'assigned'), ('open', 'rejected'), ('assigned', 'processing'), ('processing', 'completed'))
    else p_status = 'rejected' and r.status in ('open', 'assigned', 'processing') end;
  if not v_ok then raise exception 'Статус заявки уже изменился'; end if;
  update public.market_requests set status = p_status where id = r.id;
  insert into public.market_notifications (profile_id, text, icon)
  values (case when r.seller_id = v_me then r.buyer_id else r.seller_id end,
    'Заявка #' || left(r.id::text, 8) || ' — ' || case p_status when 'assigned' then 'Назначен' when 'processing' then 'В обработке' when 'completed' then 'Выполнен' else 'Отказан' end,
    case p_status when 'completed' then '✅' when 'rejected' then '❌' else '📋' end);
  return private.market_snapshot(v_me);
end $$;

create function public.market_open_chat(p_with uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me();
begin
  if p_with = v_me then raise exception 'Нельзя написать самому себе'; end if;
  insert into public.market_chats (a_id, b_id) values (least(v_me, p_with), greatest(v_me, p_with)) on conflict do nothing;
  return private.market_snapshot(v_me);
end $$;

create function public.market_send_message(p_chat uuid, p_text text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me();
begin
  if not exists (select 1 from public.market_chats where id = p_chat and v_me in (a_id, b_id)) then raise exception 'Чат не найден'; end if;
  insert into public.market_messages (chat_id, sender_id, text) values (p_chat, v_me, left(btrim(p_text), 2000));
  return private.market_snapshot(v_me);
end $$;

create function public.market_read_notifications() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me uuid := private.market_me();
begin
  update public.market_notifications set read = true where profile_id = v_me and not read;
  return private.market_snapshot(v_me);
end $$;

grant execute on function public.market_open(), public.market_save_profile(jsonb), public.market_save_product(jsonb), public.market_delete_product(uuid),
  public.market_view_product(uuid), public.market_create_request(uuid, integer, text), public.market_set_request_status(uuid, text),
  public.market_open_chat(uuid), public.market_send_message(uuid, text), public.market_read_notifications() to authenticated;
