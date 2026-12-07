-- Várias chaves de agente, cada uma com um papel, e cada aviso entregue a cada chave.
--   alarme   = OpenBot no Mac (app Lembretes). É o único que conta como "OpenBot online"
--              para o avisar decidir se manda push no lugar dele.
--   whatsapp = ponte na VPS (Evolution API, chip da mãe). Recebe a sua cópia dos avisos
--              e marca "tomei"/"não tomei" quando ela responde.
-- Antes: uma chave só, e a primeira busca consumia o aviso.

alter table chaves_agente
  add column nome text not null default 'Mac (Lembretes)',
  add column papel text not null default 'alarme' check (papel in ('alarme', 'whatsapp'));

create table entregas_evento (
  evento_id uuid not null references eventos_agente(id) on delete cascade,
  chave_id uuid not null references chaves_agente(id) on delete cascade,
  entregue_em timestamptz not null default now(),
  primary key (evento_id, chave_id)
);
-- Só as funções (security definer) mexem aqui; ninguém lê direto.
alter table entregas_evento enable row level security;
create policy dono on entregas_evento for select to authenticated
  using (exists (select 1 from chaves_agente c where c.id = chave_id and eh_cuidador(c.paciente_id)));

-- Devolve também a chave e o papel. Só a chave de alarme conta como contato do OpenBot.
drop function agente_autenticar(text);
create function agente_autenticar(p_chave text)
returns table (paciente_id uuid, permissoes jsonb, chave_id uuid, papel text)
language plpgsql security definer set search_path = public, extensions as $$
declare c chaves_agente;
begin
  update chaves_agente k set ultimo_uso_em = now()
  where k.hash = encode(digest(p_chave, 'sha256'), 'hex') and k.revogada_em is null
  returning k.* into c;
  if c.id is null then return; end if;
  if c.papel = 'alarme' then
    insert into integracao_openbot (paciente_id, ultimo_contato_em) values (c.paciente_id, now())
    on conflict on constraint integracao_openbot_pkey do update set ultimo_contato_em = now();
  end if;
  return query select c.paciente_id, c.permissoes, c.id, c.papel;
end $$;
revoke all on function agente_autenticar(text) from public, anon, authenticated;
grant execute on function agente_autenticar(text) to service_role;

-- Avisos novos para ESTA chave (dos últimos 30 min e criados depois da chave).
-- Para a chave de alarme, marca o aviso como entregue (o avisar não manda push).
create function agente_eventos(p_paciente uuid, p_chave uuid) returns setof eventos_agente
language plpgsql security definer set search_path = public as $$
declare k chaves_agente; v_ids uuid[];
begin
  select * into k from chaves_agente where id = p_chave and paciente_id = p_paciente and revogada_em is null;
  if k.id is null then return; end if;

  with ins as (
    insert into entregas_evento (evento_id, chave_id)
    select e.id, k.id from eventos_agente e
    where e.paciente_id = p_paciente
      and e.criado_em > greatest(now() - interval '30 minutes', k.criada_em - interval '1 minute')
      and not exists (select 1 from entregas_evento x where x.evento_id = e.id and x.chave_id = k.id)
      -- alarme: como antes, não pega o que já foi por push (OpenBot estava fora do ar)
      and (k.papel <> 'alarme' or e.entregue_em is null)
    on conflict do nothing
    returning evento_id
  )
  select coalesce(array_agg(evento_id), '{}') into v_ids from ins;

  if k.papel = 'alarme' then
    update eventos_agente set entregue_em = now(), canal = 'openbot'
    where id = any(v_ids) and entregue_em is null;
  end if;

  return query select e.* from eventos_agente e where e.id = any(v_ids) order by e.criado_em;
end $$;
revoke all on function agente_eventos(uuid, uuid) from public, anon, authenticated;
grant execute on function agente_eventos(uuid, uuid) to service_role;

-- Chave nova para um papel: revoga só a anterior do mesmo papel.
create function criar_chave_agente(p_papel text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare pac pacientes := meu_paciente(); v_chave text;
begin
  if p_papel not in ('alarme', 'whatsapp') then raise exception 'papel inválido'; end if;
  v_chave := 'rmd_live_' || encode(gen_random_bytes(24), 'hex');
  update chaves_agente set revogada_em = now()
  where paciente_id = pac.id and papel = p_papel and revogada_em is null;
  insert into chaves_agente (paciente_id, prefixo, hash, nome, papel)
  values (pac.id, 'rmd_live_…' || upper(right(v_chave, 4)), encode(digest(v_chave, 'sha256'), 'hex'),
          case p_papel when 'alarme' then 'Mac (Lembretes)' else 'WhatsApp (VPS)' end, p_papel);
  return v_chave;
end $$;

-- As de antes passam a valer só para o alarme (a tela antiga continua funcionando).
create or replace function criar_chave_agente() returns text
language sql security definer set search_path = public as $$ select criar_chave_agente('alarme') $$;

create function revogar_chave_agente(p_papel text) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  update chaves_agente set revogada_em = now()
  where paciente_id = pac.id and papel = p_papel and revogada_em is null;
  if p_papel = 'alarme' then
    update integracao_openbot set ultimo_contato_em = null where paciente_id = pac.id;
  end if;
end $$;

create or replace function revogar_chave_agente() returns void
language sql security definer set search_path = public as $$ select revogar_chave_agente('alarme') $$;

-- status_openbot ganha a lista de chaves ativas: [{papel, nome, prefixo, criada_em, ultimo_uso_em}].
-- "chave" e "permissoes" continuam sendo os da chave de alarme.
alter function status_openbot() rename to status_openbot_v1;
create function status_openbot() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pac pacientes := meu_paciente(); v jsonb := status_openbot_v1();
begin
  return v
    || jsonb_build_object(
      'chave', (select prefixo from chaves_agente where paciente_id = pac.id and revogada_em is null
                and papel = 'alarme' order by criada_em desc limit 1),
      'permissoes', (select permissoes from chaves_agente where paciente_id = pac.id and revogada_em is null
                     and papel = 'alarme' order by criada_em desc limit 1),
      'chaves', coalesce((select jsonb_agg(jsonb_build_object('papel', papel, 'nome', nome, 'prefixo', prefixo,
                                  'criada_em', criada_em, 'ultimo_uso_em', ultimo_uso_em) order by papel)
                          from chaves_agente where paciente_id = pac.id and revogada_em is null), '[]'::jsonb));
end $$;

do $$
declare f text;
begin
  foreach f in array array['criar_chave_agente(text)', 'revogar_chave_agente(text)', 'status_openbot()',
                           'criar_chave_agente()', 'revogar_chave_agente()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke all on function status_openbot_v1() from public, anon, authenticated;
end $$;
