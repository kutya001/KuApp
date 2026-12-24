-- KuApp · миры КуКрафт. Каждый игрок видит и меняет только свои.

create table public.kucraft_worlds (
  player_id  text not null default private.current_player() references public.players (id) on delete cascade,
  world_id   text not null check (char_length(world_id) between 1 and 64),
  meta       jsonb not null check (pg_column_size(meta) <= 200000),
  data       text check (char_length(data) <= 8000000),          -- сжатые блоки мира; null у удалённых
  saved_at   bigint not null default 0,                          -- время сохранения на устройстве, мс
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (player_id, world_id)
);
alter table public.kucraft_worlds enable row level security;
revoke all on public.kucraft_worlds from anon, authenticated;
grant select, insert, update, delete on public.kucraft_worlds to authenticated;

create policy kucraft_own on public.kucraft_worlds for all to authenticated
  using (player_id = (select private.current_player()))
  with check (player_id = (select private.current_player()));

create function private.kucraft_before_write() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.kucraft_worlds w where w.player_id = new.player_id and w.world_id <> new.world_id) >= 60 then
    raise exception 'В облаке слишком много миров — удалите ненужные';
  end if;
  return new;
end $$;
create trigger kucraft_before_write before insert or update on public.kucraft_worlds
  for each row execute function private.kucraft_before_write();
