-- Imita o mínimo do Supabase (papéis, auth.uid(), permissões padrão) para testar as migrações localmente.
do $$ begin create role anon; exception when others then null; end $$; do $$ begin create role authenticated; exception when others then null; end $$; do $$ begin create role service_role bypassrls; exception when others then null; end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
-- Como no Supabase: pgcrypto (gen_random_bytes, digest) fica no esquema extensions, fora do public.
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
-- Igual ao Supabase: tabelas e funções novas ficam liberadas para anon/authenticated; quem protege é RLS e revoke.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
