-- Login da paciente com e-mail e senha (em vez do link com ?k=).
-- A conta dela é um usuário do Auth ligado a pacientes.user_id. Depois do login, o app
-- pede o token com meu_token() e usa as mesmas funções de sempre (hoje, tomei, ...).
-- Ela continua sem ler nenhuma tabela: meu_token só devolve o token do paciente ligado a auth.uid().
alter table pacientes add column user_id uuid unique references auth.users(id) on delete set null;

create function meu_token()
returns uuid
language sql stable security definer set search_path = public as $$
  select token from pacientes where user_id = auth.uid();
$$;

revoke all on function meu_token() from public, anon;
grant execute on function meu_token() to authenticated;
