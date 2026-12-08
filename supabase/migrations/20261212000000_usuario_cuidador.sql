-- Login do cuidador com usuário e senha (como o da paciente), em vez do link por e-mail.
-- O usuário fica numa tabela própria; a função "entrar" acha o e-mail da conta pelo usuário,
-- seja da paciente, seja do cuidador. O mesmo nome não pode servir às duas.
create table contas_cuidador (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usuario text not null unique check (usuario = lower(usuario) and usuario ~ '^[a-z0-9._-]{3,30}$')
);
alter table contas_cuidador enable row level security;
create policy propria on contas_cuidador for select to authenticated using (user_id = auth.uid());

create or replace function email_do_usuario(p_usuario text)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select u.email::text from pacientes p join auth.users u on u.id = p.user_id where p.usuario = lower(trim(p_usuario))),
    (select u.email::text from contas_cuidador c join auth.users u on u.id = c.user_id where c.usuario = lower(trim(p_usuario))));
$$;
revoke all on function email_do_usuario(text) from public, anon, authenticated;
grant execute on function email_do_usuario(text) to service_role;

-- Cuidador logado escolhe (ou troca) o próprio usuário. A senha ele troca pelo Auth (updateUser).
create function definir_usuario_cuidador(p_usuario text) returns text
language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(p_usuario));
begin
  if auth.uid() is null or not exists (select 1 from cuidadores where user_id = auth.uid()) then
    raise exception 'só um cuidador pode ter usuário aqui';
  end if;
  if v !~ '^[a-z0-9._-]{3,30}$' then
    raise exception 'usuário inválido: use de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado';
  end if;
  if exists (select 1 from pacientes where usuario = v)
     or exists (select 1 from contas_cuidador where usuario = v and user_id <> auth.uid()) then
    raise exception 'este usuário já existe';
  end if;
  insert into contas_cuidador (user_id, usuario) values (auth.uid(), v)
  on conflict (user_id) do update set usuario = excluded.usuario;
  return v;
end $$;
revoke all on function definir_usuario_cuidador(text) from public, anon;
grant execute on function definir_usuario_cuidador(text) to authenticated;

create function meu_usuario_cuidador() returns text
language sql stable security definer set search_path = public as $$
  select usuario from contas_cuidador where user_id = auth.uid()
$$;
revoke all on function meu_usuario_cuidador() from public, anon;
grant execute on function meu_usuario_cuidador() to authenticated;
