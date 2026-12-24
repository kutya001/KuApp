-- Заглушка окружения Supabase для проверки миграций на обычном Postgres (tests/supabase.test.mjs).
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions; create schema realtime;
create table auth.users (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth, extensions, realtime to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create table realtime.sent (topic text, event text, payload jsonb);
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
  $$ insert into realtime.sent values (topic, event, payload) $$;
-- как в Supabase: новые объекты public по умолчанию открыты ролям API — миграции обязаны закрыть их сами
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
