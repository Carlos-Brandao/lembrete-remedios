-- Login da paciente por nome de usuário (ex.: "sheila") em vez de e-mail.
-- O Auth do Supabase só entra com e-mail, então a função "entrar" troca o usuário pelo e-mail
-- no servidor. O e-mail nunca vai para o aparelho e ninguém de fora consegue consultar.
alter table pacientes add column usuario text unique check (usuario = lower(usuario) and usuario ~ '^[a-z0-9._-]{3,30}$');

create function email_do_usuario(p_usuario text)
returns text
language sql stable security definer set search_path = public as $$
  select u.email::text from pacientes p join auth.users u on u.id = p.user_id where p.usuario = lower(trim(p_usuario));
$$;

revoke all on function email_do_usuario(text) from public, anon, authenticated;
grant execute on function email_do_usuario(text) to service_role;
