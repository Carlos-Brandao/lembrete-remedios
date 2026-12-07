-- No Supabase, a extensão pgcrypto (gen_random_bytes, digest) fica no esquema "extensions",
-- fora do search_path = public das funções. Por isso "Gerar chave" dava
-- "function gen_random_bytes(integer) does not exist" e a chave do OpenBot não autenticava.
create schema if not exists extensions;
alter function criar_chave_agente() set search_path = public, extensions;
alter function agente_autenticar(text) set search_path = public, extensions;
