-- Fase 2: cuidador (login + RLS por dono), blocos com ícone, remédio em vários blocos,
-- regras de excluir/pausar/editar, insistência por bloco (3b) e OpenBot (4b).
-- Ver docs/entregavel-remedios/PLANO-FASE2.md. Não edita a migração inicial.

create extension if not exists pgcrypto;

-- ===========================================================================
-- Utilidades
-- ===========================================================================

create function normalizar(t text) returns text language sql immutable as $$
  select lower(translate(coalesce(t, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
    'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'))
$$;

create function dia_local(p pacientes) returns date language sql stable as $$
  select (now() at time zone p.fuso)::date
$$;
create function hora_local(p pacientes) returns time language sql stable as $$
  select (now() at time zone p.fuso)::time
$$;

-- ===========================================================================
-- 1. Cuidador dono dos dados
-- ===========================================================================

create table cuidadores (
  user_id uuid not null references auth.users(id) on delete cascade,
  paciente_id uuid not null references pacientes(id) on delete cascade,
  primary key (user_id, paciente_id)
);
alter table cuidadores enable row level security;
create policy proprio on cuidadores for select to authenticated using (user_id = auth.uid());

create function eh_cuidador(p_paciente uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cuidadores where user_id = auth.uid() and paciente_id = p_paciente)
$$;

-- Paciente do cuidador logado (um só, por enquanto).
create function meu_paciente() returns pacientes
language plpgsql stable security definer set search_path = public as $$
declare pac pacientes;
begin
  select p.* into pac from pacientes p join cuidadores c on c.paciente_id = p.id
  where c.user_id = auth.uid() order by p.criado_em limit 1;
  if pac.id is null then raise exception 'sem paciente para este login'; end if;
  return pac;
end $$;

drop policy cuidador_tudo on pacientes;
drop policy cuidador_tudo on horarios;
drop policy cuidador_tudo on remedios;
drop policy cuidador_tudo on doses;
drop policy cuidador_tudo on inscricoes_push;
create policy dono on pacientes for all to authenticated using (eh_cuidador(id)) with check (eh_cuidador(id));
create policy dono on horarios for all to authenticated using (eh_cuidador(paciente_id)) with check (eh_cuidador(paciente_id));
create policy dono on remedios for all to authenticated using (eh_cuidador(paciente_id)) with check (eh_cuidador(paciente_id));
create policy dono on doses for all to authenticated using (eh_cuidador(paciente_id)) with check (eh_cuidador(paciente_id));
create policy dono on inscricoes_push for all to authenticated using (eh_cuidador(paciente_id)) with check (eh_cuidador(paciente_id));

-- ===========================================================================
-- 2. Blocos: ícone e exclusão lógica
-- ===========================================================================

alter table horarios
  add column icone text not null default 'pill'
    check (icone in ('sunrise', 'coffee', 'sun', 'cloud-sun', 'sunset', 'moon', 'pill')),
  add column excluido_em timestamptz;

update horarios set icone = case
  when normalizar(nome) like '%jejum%' then 'sunrise'
  when normalizar(nome) like '%cafe%' then 'coffee'
  when normalizar(nome) like '%almoco%' then 'sun'
  when normalizar(nome) like '%tarde%' then 'cloud-sun'
  when normalizar(nome) like '%jantar%' then 'sunset'
  when normalizar(nome) like '%dormir%' or normalizar(nome) like '%noite%' then 'moon'
  else 'pill' end;

alter table horarios drop constraint horarios_paciente_id_hora_key;
create unique index horarios_hora_ativa on horarios (paciente_id, hora) where excluido_em is null;

-- ===========================================================================
-- 3. Remédios: vários blocos, quantidade/forma, exclusão lógica
-- ===========================================================================

alter table remedios
  add column quantidade numeric check (quantidade is null or quantidade > 0),
  add column forma text check (forma in ('comprimido', 'cápsula', 'gotas', 'ml')),
  add column excluido_em timestamptz;

create table remedio_horarios (
  remedio_id uuid not null references remedios(id) on delete cascade,
  horario_id uuid not null references horarios(id) on delete cascade,
  primary key (remedio_id, horario_id)
);
alter table remedio_horarios enable row level security;
create policy dono on remedio_horarios for all to authenticated
  using (eh_cuidador((select paciente_id from remedios where id = remedio_id)))
  with check (eh_cuidador((select paciente_id from remedios where id = remedio_id)));

insert into remedio_horarios (remedio_id, horario_id) select id, horario_id from remedios;
alter table remedios drop column horario_id;

-- "1 comprimido", "2 cápsulas", "10 gotas", "5 ml".
create function texto_dose(p_qtd numeric, p_forma text) returns text language sql immutable as $$
  select replace(rtrim(to_char(p_qtd, 'FM999990.##'), '.'), '.', ',') || ' ' ||
    case when p_qtd > 1 and p_forma = 'comprimido' then 'comprimidos'
         when p_qtd > 1 and p_forma = 'cápsula' then 'cápsulas'
         when p_qtd <= 1 and p_forma = 'gotas' then 'gota'
         else p_forma end
$$;

-- ===========================================================================
-- 4. Doses: origem; geração uma vez por dia
-- ===========================================================================

alter table doses
  add column origem text not null default 'app'
    check (origem in ('app', 'openbot', 'cuidador', 'sistema'));

create table dias_gerados (
  paciente_id uuid not null references pacientes(id) on delete cascade,
  dia date not null,
  primary key (paciente_id, dia)
);
alter table dias_gerados enable row level security;
create policy dono on dias_gerados for select to authenticated using (eh_cuidador(paciente_id));
insert into dias_gerados select distinct paciente_id, dia from doses on conflict do nothing;

-- Cria as doses que o cadastro manda (idempotente). p_depois_de: só blocos depois dessa hora.
drop function gerar_doses(uuid, date);
create function gerar_doses(p_paciente uuid, p_dia date, p_depois_de time default null) returns void
language sql security definer set search_path = public as $$
  insert into doses (paciente_id, remedio_id, dia, horario_original_id, horario_id)
  select r.paciente_id, r.id, p_dia, h.id, h.id
  from remedios r
  join remedio_horarios rh on rh.remedio_id = r.id
  join horarios h on h.id = rh.horario_id and h.excluido_em is null
  where r.paciente_id = p_paciente
    and r.ativo and r.excluido_em is null
    and p_dia >= r.inicio and (r.fim is null or p_dia <= r.fim)
    and (r.dias_semana is null or extract(dow from p_dia)::smallint = any (r.dias_semana))
    and (p_depois_de is null or h.hora > p_depois_de)
  on conflict (remedio_id, dia, horario_original_id) do nothing
$$;
revoke all on function gerar_doses(uuid, date, time) from public, anon, authenticated;

-- Gera o dia inteiro só na primeira vez. Depois disso, só as regras do cuidador mexem.
create function gerar_dia(p_paciente uuid, p_dia date) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into dias_gerados values (p_paciente, p_dia) on conflict do nothing;
  if found then perform gerar_doses(p_paciente, p_dia, null); end if;
end $$;
revoke all on function gerar_dia(uuid, date) from public, anon, authenticated;

-- Próximo bloco (não excluído) depois de uma hora.
create function proximo_horario(p_paciente uuid, p_hora time) returns horarios
language sql stable security definer set search_path = public as $$
  select * from horarios where paciente_id = p_paciente and excluido_em is null and hora > p_hora
  order by hora limit 1
$$;
revoke all on function proximo_horario(uuid, time) from public, anon, authenticated;

-- ===========================================================================
-- 5. Regras do cuidador (isoladas aqui: trocar só esta função)
--    Excluir/pausar: some das pendentes de hoje em blocos que ainda não chegaram.
--    Editar: refaz as pendentes de hoje em blocos que ainda não chegaram.
--    Nunca mexe em tomada/esquecida nem em blocos que já passaram.
-- ===========================================================================

create function aplicar_mudanca_remedio(p_remedio uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r remedios;
  pac pacientes;
  v_dia date;
  v_hora time;
begin
  select * into r from remedios where id = p_remedio;
  select * into pac from pacientes where id = r.paciente_id;
  v_dia := dia_local(pac);
  v_hora := hora_local(pac);

  delete from doses d using horarios h
  where d.remedio_id = r.id and d.dia = v_dia and d.status = 'pendente'
    and h.id = d.horario_id and h.hora > v_hora
    -- dose que já veio de outro bloco fica, a menos que o remédio tenha saído de uso
    and (d.horario_id = d.horario_original_id or not r.ativo or r.excluido_em is not null);

  if exists (select 1 from dias_gerados where paciente_id = pac.id and dia = v_dia) then
    perform gerar_doses(pac.id, v_dia, v_hora);
  end if;
end $$;
revoke all on function aplicar_mudanca_remedio(uuid) from public, anon, authenticated;

-- ===========================================================================
-- 6. Passar adiante (tomar depois, não tomei, passagem automática)
--    Devolve o bloco de destino, ou null quando a dose vira "esquecida".
--    Exceções: não pode adiar; sem próximo bloco; mesmo remédio já no próximo;
--    dose que já foi passada uma vez.
-- ===========================================================================

create function passar_adiante(p_dose uuid, p_marcar_esquecida boolean) returns horarios
language plpgsql security definer set search_path = public as $$
declare
  d doses;
  v_hora time;
  v_prox horarios;
  v_motivo text;
begin
  select * into d from doses where id = p_dose for update;
  select hora into v_hora from horarios where id = d.horario_id;
  v_prox := proximo_horario(d.paciente_id, v_hora);

  if not (select pode_adiar from remedios where id = d.remedio_id) then
    v_motivo := 'este remédio não pode ser adiado';
  elsif v_prox.id is null then
    v_motivo := 'não há outro horário hoje';
  elsif d.horario_id <> d.horario_original_id then
    v_motivo := 'este remédio já foi adiado uma vez';
  elsif exists (select 1 from doses o where o.remedio_id = d.remedio_id and o.dia = d.dia
                and o.horario_id = v_prox.id and o.id <> d.id) then
    v_motivo := 'este remédio já está no próximo horário';
  end if;

  if v_motivo is not null then
    if p_marcar_esquecida then
      update doses set status = 'esquecida' where id = d.id;
      return null;
    end if;
    raise exception '%', v_motivo;
  end if;

  update doses set horario_id = v_prox.id where id = d.id;
  return v_prox;
end $$;
revoke all on function passar_adiante(uuid, boolean) from public, anon, authenticated;

-- ===========================================================================
-- 7. Funções da tela dela (mesma assinatura; hoje ganha adiado_de no fim)
-- ===========================================================================

drop function hoje(uuid);
create function hoje(p_token uuid)
returns table (
  dose_id uuid, remedio text, dose text, instrucao text,
  horario_id uuid, horario text, hora time, status text, adiada boolean, pode_adiar boolean,
  adiado_de text
)
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  v_dia date;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  v_dia := dia_local(pac);
  perform gerar_dia(pac.id, v_dia);
  return query
    select d.id, r.nome, r.dose, r.instrucao, h.id, h.nome, h.hora, d.status,
           d.horario_id <> d.horario_original_id,
           r.pode_adiar and d.horario_id = d.horario_original_id
             and (proximo_horario(pac.id, h.hora)).id is not null,
           case when d.horario_id <> d.horario_original_id then ho.nome end
    from doses d
    join remedios r on r.id = d.remedio_id
    join horarios h on h.id = d.horario_id
    join horarios ho on ho.id = d.horario_original_id
    where d.paciente_id = pac.id and d.dia = v_dia
    order by h.hora, r.nome;
end $$;

create or replace function tomei(p_token uuid, p_dose uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  update doses set status = 'tomada', tomada_em = now(), origem = 'app'
  where id = p_dose and paciente_id = pac.id and status = 'pendente';
  if not found then raise exception 'dose não encontrada ou já registrada'; end if;
end $$;

create or replace function tomei_horario(p_token uuid, p_horario uuid) returns int
language plpgsql security definer set search_path = public as $$
declare pac pacientes; n int;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  update doses set status = 'tomada', tomada_em = now(), origem = 'app'
  where paciente_id = pac.id and horario_id = p_horario and status = 'pendente'
    and dia = dia_local(pac);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function tomar_depois(p_token uuid, p_dose uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  v_id uuid;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  select id into v_id from doses
  where id = p_dose and paciente_id = pac.id and status = 'pendente' and dia = dia_local(pac);
  if v_id is null then raise exception 'dose não encontrada ou já registrada'; end if;
  return (passar_adiante(v_id, false)).nome;
end $$;

revoke all on function hoje(uuid) from public;
grant execute on function hoje(uuid) to anon, authenticated;

-- ===========================================================================
-- 8. Insistência por bloco (3b)
-- ===========================================================================

create table avisos_bloco (
  paciente_id uuid not null references pacientes(id) on delete cascade,
  dia date not null,
  horario_id uuid not null references horarios(id) on delete cascade,
  avisos_enviados int not null default 0,
  ultimo_aviso_em timestamptz,
  passado_em timestamptz,
  primary key (paciente_id, dia, horario_id)
);
alter table avisos_bloco enable row level security;
create policy dono on avisos_bloco for select to authenticated using (eh_cuidador(paciente_id));

-- Fila de mensagens para o OpenBot (o agente busca; o cron manda por webhook ou push).
create table eventos_agente (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  tipo text not null check (tipo in ('lembrete', 'passou_para_proximo', 'teste')),
  bloco text,
  faltam text[] not null default '{}',
  texto text not null,
  aviso_n int,                           -- lembrete: 1 na hora do bloco, 2 em +5 min ... até 12
  criado_em timestamptz not null default now(),
  entregue_em timestamptz,
  canal text check (canal in ('openbot', 'webhook', 'push'))
);
create index eventos_pendentes on eventos_agente (paciente_id) where entregue_em is null;
alter table eventos_agente enable row level security;
create policy dono on eventos_agente for select to authenticated using (eh_cuidador(paciente_id));

create function emoji_bloco(p_icone text) returns text language sql immutable as $$
  select case p_icone when 'sunrise' then '🌅' when 'coffee' then '☕' when 'sun' then '☀️'
    when 'cloud-sun' then '⛅' when 'sunset' then '🌇' when 'moon' then '🌙' else '💊' end
$$;

create function com_artigo(p_nome text) returns text language sql immutable as $$
  select case
    when normalizar(p_nome) ~ '^(antes|depois)\M' then 'o horário ' || p_nome
    when normalizar(p_nome) ~ '^(tarde|noite|manha|ceia)\M' then 'a ' || p_nome
    else 'o ' || p_nome end
$$;

-- "A, B e C"
create function lista_e(p text[]) returns text language sql immutable as $$
  select case when cardinality(p) <= 1 then coalesce(p[1], '')
    else array_to_string(p[1:cardinality(p) - 1], ', ') || ' e ' || p[cardinality(p)] end
$$;

-- Roda a cada 5 min (pg_cron → Edge Function avisar). Idempotente.
-- Lembrete na hora do bloco e de 5 em 5 min (até 12) enquanto faltar remédio;
-- no prazo (hora + 1 h, ou a hora do próximo bloco se vier antes) passa adiante.
drop function avisos_pendentes(interval, int, interval);
create function processar_blocos(p_agora timestamptz default now())
returns setof eventos_agente
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  b record;
  v_dia date;
  v_agora_local timestamp;
  v_inicio timestamp;
  v_prazo timestamp;
  v_prox horarios;
  v_n int;
  v_faltam text[];
  v_passou int;
  v_texto text;
  ev eventos_agente;
begin
  update doses d set status = 'esquecida'
  from pacientes p
  where p.id = d.paciente_id and d.status = 'pendente' and d.dia < (p_agora at time zone p.fuso)::date;

  for pac in select * from pacientes loop
    v_agora_local := p_agora at time zone pac.fuso;
    v_dia := v_agora_local::date;
    perform gerar_dia(pac.id, v_dia);

    for b in
      select h.* from horarios h
      where h.paciente_id = pac.id and h.excluido_em is null
        and (v_dia + h.hora) <= v_agora_local
        and exists (select 1 from doses d where d.horario_id = h.id and d.dia = v_dia and d.status = 'pendente')
      order by h.hora
    loop
      v_inicio := v_dia + b.hora;
      v_prox := proximo_horario(pac.id, b.hora);
      v_prazo := least(v_inicio + interval '1 hour', coalesce(v_dia + v_prox.hora, v_inicio + interval '1 hour'));

      insert into avisos_bloco (paciente_id, dia, horario_id) values (pac.id, v_dia, b.id)
      on conflict do nothing;

      select array_agg(r.nome order by r.nome) into v_faltam
      from doses d join remedios r on r.id = d.remedio_id
      where d.horario_id = b.id and d.dia = v_dia and d.status = 'pendente';

      if v_agora_local >= v_prazo then
        -- Passagem: uma vez por bloco e dia.
        update avisos_bloco set passado_em = p_agora
        where paciente_id = pac.id and dia = v_dia and horario_id = b.id and passado_em is null;
        if found then
          select count(*) into v_passou from (
            select passar_adiante(d.id, true) as destino
            from doses d where d.horario_id = b.id and d.dia = v_dia and d.status = 'pendente'
          ) x where (x.destino).id is not null;
          if v_passou > 0 then
            insert into eventos_agente (paciente_id, tipo, bloco, faltam, texto)
            values (pac.id, 'passou_para_proximo', b.nome, v_faltam,
              format('Os remédios d%s passaram para %s.',
                substr(com_artigo(b.nome), 1, 1) || substr(com_artigo(b.nome), 2), com_artigo(v_prox.nome)))
            returning * into ev;
            return next ev;
          end if;
        end if;
      else
        -- Lembrete número n (1 na hora, 2 em +5 min ... até 12).
        v_n := least(12, floor(extract(epoch from (v_agora_local - v_inicio)) / 300)::int + 1);
        update avisos_bloco set avisos_enviados = v_n, ultimo_aviso_em = p_agora
        where paciente_id = pac.id and dia = v_dia and horario_id = b.id and avisos_enviados < v_n;
        if found then
          v_texto := case when v_n = 1
            then format('%s Hora d%s: %s. Já tomou?', emoji_bloco(b.icone), com_artigo(b.nome), lista_e(v_faltam))
            else format('%s Ainda falta %s: %s. Já tomou?', emoji_bloco(b.icone), com_artigo(b.nome),
                        cardinality(v_faltam) || case when cardinality(v_faltam) = 1 then ' remédio' else ' remédios' end)
          end;
          insert into eventos_agente (paciente_id, tipo, bloco, faltam, texto, aviso_n)
          values (pac.id, 'lembrete', b.nome, v_faltam, v_texto, v_n)
          returning * into ev;
          return next ev;
        end if;
      end if;
    end loop;
  end loop;
end $$;
revoke all on function processar_blocos(timestamptz) from public, anon, authenticated;
grant execute on function processar_blocos(timestamptz) to service_role;

-- ===========================================================================
-- 9. OpenBot: chave do agente, integração e API (só service_role, via Edge Function)
-- ===========================================================================

create table chaves_agente (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  prefixo text not null,                 -- "rmd_live_…8F2K" para mostrar
  hash text not null unique,             -- sha-256 hex da chave inteira
  permissoes jsonb not null default '{"ver_dia": true, "marcar": true, "cadastro": false}',
  criada_em timestamptz not null default now(),
  revogada_em timestamptz,
  ultimo_uso_em timestamptz
);
alter table chaves_agente enable row level security;
create policy dono on chaves_agente for select to authenticated using (eh_cuidador(paciente_id));

create table integracao_openbot (
  paciente_id uuid primary key references pacientes(id) on delete cascade,
  webhook_url text,
  ultimo_contato_em timestamptz,
  ultimo_erro_em timestamptz,
  ultimo_erro text
);
alter table integracao_openbot enable row level security;
create policy dono on integracao_openbot for select to authenticated using (eh_cuidador(paciente_id));

-- Conferida pela Edge Function "agente". Devolve o paciente e as permissões, ou nada.
create function agente_autenticar(p_chave text)
returns table (paciente_id uuid, permissoes jsonb)
language plpgsql security definer set search_path = public as $$
begin
  return query
  update chaves_agente set ultimo_uso_em = now()
  where hash = encode(digest(p_chave, 'sha256'), 'hex') and revogada_em is null
  returning chaves_agente.paciente_id, chaves_agente.permissoes;
  insert into integracao_openbot (paciente_id, ultimo_contato_em)
  select c.paciente_id, now() from chaves_agente c
  where c.hash = encode(digest(p_chave, 'sha256'), 'hex') and c.revogada_em is null
  on conflict on constraint integracao_openbot_pkey do update set ultimo_contato_em = now();
end $$;

-- Bloco atual: o primeiro com falta cuja hora passou; senão o próximo com falta.
create function bloco_atual(p_paciente uuid) returns horarios
language sql stable security definer set search_path = public as $$
  with pac as (select * from pacientes where id = p_paciente),
  com_falta as (
    select h.* from horarios h, pac
    where h.paciente_id = pac.id and h.excluido_em is null
      and exists (select 1 from doses d where d.horario_id = h.id and d.dia = dia_local(pac)
                  and d.status = 'pendente')
  )
  select c.* from com_falta c, pac
  order by (c.hora <= hora_local(pac)) desc, c.hora limit 1
$$;

create function agente_dia(p_paciente uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pac pacientes; v_atual horarios;
begin
  select * into pac from pacientes where id = p_paciente;
  perform gerar_dia(pac.id, dia_local(pac));
  v_atual := bloco_atual(pac.id);
  return jsonb_build_object(
    'dia', dia_local(pac),
    'agora', to_char(hora_local(pac), 'HH24:MI'),
    'bloco_atual', v_atual.nome,
    'blocos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'bloco', h.nome, 'hora', to_char(h.hora, 'HH24:MI'),
        'remedios', (select jsonb_agg(jsonb_build_object(
            'nome', r.nome, 'dose', r.dose, 'instrucao', r.instrucao,
            'estado', case d.status when 'tomada' then 'tomou' when 'esquecida' then 'nao_tomou' else 'falta' end,
            'adiado_de', case when d.horario_id <> d.horario_original_id then ho.nome end)
          order by r.nome)
          from doses d join remedios r on r.id = d.remedio_id join horarios ho on ho.id = d.horario_original_id
          where d.horario_id = h.id and d.dia = dia_local(pac))
      ) order by h.hora)
      from horarios h
      where h.paciente_id = pac.id and h.excluido_em is null
        and exists (select 1 from doses d where d.horario_id = h.id and d.dia = dia_local(pac))
    ), '[]'::jsonb));
end $$;

-- Mensagens ainda não entregues (o agente busca de tempos em tempos) e marca como entregues.
create function agente_eventos(p_paciente uuid) returns setof eventos_agente
language sql security definer set search_path = public as $$
  update eventos_agente set entregue_em = now(), canal = 'openbot'
  where paciente_id = p_paciente and entregue_em is null and criado_em > now() - interval '30 minutes'
  returning *
$$;

-- Acha doses que faltam hoje pelo nome aproximado. Prefere o bloco informado, depois o atual.
create function agente_achar(p_paciente uuid, p_remedio text, p_bloco text)
returns table (dose_id uuid, remedio text, bloco text)
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  v_termo text := normalizar(trim(p_remedio));
  -- palavras do pedido, sem artigos ("a vitamina d" → {vitamina, d})
  v_palavras text[] := array(
    select w from unnest(regexp_split_to_array(normalizar(trim(p_remedio)), '[^a-z0-9]+')) w
    where w <> '' and w not in ('o', 'a', 'os', 'as', 'do', 'da', 'de', 'dos', 'das', 'meu', 'minha',
                                'remedio', 'remedios', 'comprimido', 'capsula'));
  v_atual horarios;
begin
  select * into pac from pacientes where id = p_paciente;
  v_atual := bloco_atual(pac.id);
  return query
  with todas as (
    select d.id, r.nome, h.nome as bloco, h.id as hid,
           cardinality(v_palavras) > 0 and (select bool_and(normalizar(r.nome) ~ ('\m' || w || '\M'))
                                            from unnest(v_palavras) w) as exato
    from doses d join remedios r on r.id = d.remedio_id join horarios h on h.id = d.horario_id
    where d.paciente_id = pac.id and d.dia = dia_local(pac) and d.status = 'pendente'
      and v_termo <> ''
      and cardinality(v_palavras) > 0
      and (normalizar(r.nome) like '%' || v_termo || '%'
           or split_part(normalizar(r.nome), ' ', 1) = any (v_palavras)
           or (select bool_and(normalizar(r.nome) ~ ('\m' || w || '\M')) from unnest(v_palavras) w))
      and (p_bloco is null or normalizar(h.nome) like '%' || normalizar(p_bloco) || '%')
  ),
  cand as (select * from todas where exato or not exists (select 1 from todas where exato)),
  no_atual as (select * from cand where hid = v_atual.id)
  select c.id, c.nome, c.bloco from cand c
  where not exists (select 1 from no_atual) or c.hid = v_atual.id;
end $$;

create function agente_tomei(p_paciente uuid, p_remedio text, p_bloco text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; n int;
begin
  select jsonb_agg(jsonb_build_object('remedio', remedio, 'bloco', bloco)), count(*)
  into v, n from agente_achar(p_paciente, p_remedio, p_bloco);
  if n = 0 then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if n > 1 then return jsonb_build_object('ok', false, 'motivo', 'ambiguo', 'candidatos', v); end if;
  update doses set status = 'tomada', tomada_em = now(), origem = 'openbot'
  where id = (select dose_id from agente_achar(p_paciente, p_remedio, p_bloco));
  return jsonb_build_object('ok', true, 'marcadas', v);
end $$;

create function agente_tomei_bloco(p_paciente uuid, p_bloco text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pac pacientes; h horarios; v text[];
begin
  select * into pac from pacientes where id = p_paciente;
  if p_bloco is null then h := bloco_atual(pac.id);
  else
    select * into h from horarios where paciente_id = pac.id and excluido_em is null
      and normalizar(nome) like '%' || normalizar(p_bloco) || '%' order by hora limit 1;
  end if;
  if h.id is null then return jsonb_build_object('ok', false, 'motivo', 'nada_faltando'); end if;
  with u as (
    update doses d set status = 'tomada', tomada_em = now(), origem = 'openbot'
    from remedios r
    where r.id = d.remedio_id and d.horario_id = h.id and d.dia = dia_local(pac) and d.status = 'pendente'
    returning r.nome)
  select array_agg(nome order by nome) into v from u;
  return jsonb_build_object('ok', true, 'bloco', h.nome, 'marcadas', coalesce(v, '{}'),
    'proximo', (select jsonb_build_object('bloco', nome, 'hora', to_char(hora, 'HH24:MI'))
                from proximo_horario(pac.id, h.hora) where id is not null));
end $$;

-- "Não tomei": passa para o próximo bloco (com as exceções → não tomou).
create function agente_nao_tomei(p_paciente uuid, p_remedio text default null, p_bloco text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare pac pacientes; h horarios; d record; dest horarios; passou text[] := '{}'; ficou text[] := '{}';
  v jsonb; n int;
begin
  select * into pac from pacientes where id = p_paciente;
  if p_remedio is not null then
    select jsonb_agg(jsonb_build_object('remedio', remedio, 'bloco', bloco)), count(*)
    into v, n from agente_achar(p_paciente, p_remedio, p_bloco);
    if n = 0 then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
    if n > 1 then return jsonb_build_object('ok', false, 'motivo', 'ambiguo', 'candidatos', v); end if;
    for d in select a.dose_id as id, a.remedio from agente_achar(p_paciente, p_remedio, p_bloco) a loop
      dest := passar_adiante(d.id, true);
      if dest.id is null then ficou := ficou || d.remedio; else passou := passou || d.remedio; end if;
    end loop;
  else
    h := bloco_atual(pac.id);
    for d in select x.id, r.nome as remedio from doses x join remedios r on r.id = x.remedio_id
             where x.horario_id = h.id and x.dia = dia_local(pac) and x.status = 'pendente' loop
      dest := passar_adiante(d.id, true);
      if dest.id is null then ficou := ficou || d.remedio; else passou := passou || d.remedio; end if;
    end loop;
  end if;
  return jsonb_build_object('ok', true, 'passou_para', dest.nome, 'passaram', passou, 'nao_tomou', ficou);
end $$;

revoke all on function agente_autenticar(text), bloco_atual(uuid), agente_dia(uuid), agente_eventos(uuid),
  agente_achar(uuid, text, text), agente_tomei(uuid, text, text), agente_tomei_bloco(uuid, text),
  agente_nao_tomei(uuid, text, text) from public, anon, authenticated;
grant execute on function agente_autenticar(text), agente_dia(uuid), agente_eventos(uuid),
  agente_tomei(uuid, text, text), agente_tomei_bloco(uuid, text), agente_nao_tomei(uuid, text, text)
  to service_role;

-- Para a Edge Function avisar: o OpenBot buscou mensagens nos últimos 10 min?
create function openbot_online(p_paciente uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ultimo_contato_em > now() - interval '10 minutes'
                   from integracao_openbot where paciente_id = p_paciente), false)
$$;
revoke all on function openbot_online(uuid) from public, anon, authenticated;
grant execute on function openbot_online(uuid) to service_role;

-- ===========================================================================
-- 10. API do cuidador (authenticated e dono; o token dela não chama nada disto)
-- ===========================================================================

create function listar_blocos()
returns table (id uuid, nome text, hora time, icone text, remedios jsonb)
language plpgsql stable security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  return query
  select h.id, h.nome, h.hora, h.icone,
    coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nome', r.nome) order by r.nome)
              from remedio_horarios rh join remedios r on r.id = rh.remedio_id
              where rh.horario_id = h.id and r.ativo and r.excluido_em is null), '[]'::jsonb)
  from horarios h where h.paciente_id = pac.id and h.excluido_em is null
  order by h.hora;
end $$;

create function salvar_bloco(p_id uuid, p_nome text, p_hora time, p_icone text, p_remedios uuid[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente(); v_id uuid; v_r uuid;
begin
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome ao bloco.'; end if;
  if exists (select 1 from horarios where paciente_id = pac.id and excluido_em is null and hora = p_hora
             and id is distinct from p_id) then
    raise exception 'Já existe um bloco neste horário.';
  end if;
  if exists (select 1 from unnest(coalesce(p_remedios, '{}')) x
             where not exists (select 1 from remedios r where r.id = x and r.paciente_id = pac.id
                               and r.excluido_em is null)) then
    raise exception 'remédio inválido';
  end if;

  if p_id is null then
    insert into horarios (paciente_id, nome, hora, icone) values (pac.id, trim(p_nome), p_hora, p_icone)
    returning id into v_id;
  else
    update horarios set nome = trim(p_nome), hora = p_hora, icone = p_icone
    where id = p_id and paciente_id = pac.id and excluido_em is null returning id into v_id;
    if v_id is null then raise exception 'bloco não encontrado'; end if;
  end if;

  -- Remédios que saem e que entram: as duas listas recebem a regra de edição.
  for v_r in
    select remedio_id from remedio_horarios where horario_id = v_id and remedio_id <> all (coalesce(p_remedios, '{}'))
    union
    select x from unnest(coalesce(p_remedios, '{}')) x
    where not exists (select 1 from remedio_horarios where horario_id = v_id and remedio_id = x)
  loop
    if v_r = any (coalesce(p_remedios, '{}')) then
      insert into remedio_horarios values (v_r, v_id) on conflict do nothing;
    else
      delete from remedio_horarios where horario_id = v_id and remedio_id = v_r;
    end if;
    perform aplicar_mudanca_remedio(v_r);
  end loop;
  return v_id;
end $$;

create function excluir_bloco(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  if exists (select 1 from remedio_horarios rh join remedios r on r.id = rh.remedio_id
             where rh.horario_id = p_id and r.ativo and r.excluido_em is null) then
    raise exception 'Tire os remédios deste bloco antes.';
  end if;
  update horarios set excluido_em = now() where id = p_id and paciente_id = pac.id and excluido_em is null;
  if not found then raise exception 'bloco não encontrado'; end if;
  delete from doses d where d.horario_id = p_id and d.status = 'pendente' and d.dia >= dia_local(pac);
end $$;

create function listar_remedios()
returns table (id uuid, nome text, quantidade numeric, forma text, dose text, instrucao text,
               pode_adiar boolean, ativo boolean, dias_semana smallint[], horarios uuid[])
language plpgsql stable security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  return query
  select r.id, r.nome, r.quantidade, r.forma, r.dose, r.instrucao, r.pode_adiar, r.ativo, r.dias_semana,
    coalesce((select array_agg(h.id order by h.hora) from remedio_horarios rh
              join horarios h on h.id = rh.horario_id and h.excluido_em is null
              where rh.remedio_id = r.id), '{}')
  from remedios r where r.paciente_id = pac.id and r.excluido_em is null
  order by r.nome;
end $$;

create function salvar_remedio(
  p_id uuid, p_nome text, p_quantidade numeric, p_forma text, p_instrucao text,
  p_pode_adiar boolean, p_ativo boolean, p_horarios uuid[], p_dias_semana smallint[] default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente(); v_id uuid;
begin
  if coalesce(trim(p_nome), '') = '' then raise exception 'Escreva o nome do remédio.'; end if;
  if coalesce(p_quantidade, 0) <= 0 then raise exception 'Informe a quantidade.'; end if;
  if cardinality(coalesce(p_horarios, '{}')) = 0 then raise exception 'Escolha pelo menos um bloco.'; end if;
  if p_dias_semana is not null and cardinality(p_dias_semana) = 0 then
    raise exception 'Escolha pelo menos um dia.';
  end if;
  if exists (select 1 from unnest(p_horarios) x
             where not exists (select 1 from horarios h where h.id = x and h.paciente_id = pac.id
                               and h.excluido_em is null)) then
    raise exception 'bloco inválido';
  end if;

  if p_id is null then
    insert into remedios (paciente_id, nome, dose, quantidade, forma, instrucao, pode_adiar, ativo, dias_semana)
    values (pac.id, trim(p_nome), texto_dose(p_quantidade, p_forma), p_quantidade, p_forma,
            nullif(trim(p_instrucao), ''), p_pode_adiar, p_ativo, p_dias_semana)
    returning id into v_id;
  else
    update remedios set nome = trim(p_nome), dose = texto_dose(p_quantidade, p_forma),
      quantidade = p_quantidade, forma = p_forma, instrucao = nullif(trim(p_instrucao), ''),
      pode_adiar = p_pode_adiar, ativo = p_ativo, dias_semana = p_dias_semana
    where id = p_id and paciente_id = pac.id and excluido_em is null returning id into v_id;
    if v_id is null then raise exception 'remédio não encontrado'; end if;
  end if;

  delete from remedio_horarios where remedio_id = v_id and horario_id <> all (p_horarios);
  insert into remedio_horarios select v_id, x from unnest(p_horarios) x on conflict do nothing;

  -- Nome, dose e instrução das doses de hoje que ainda não foram marcadas vêm do cadastro
  -- (hoje() lê de remedios), então basta refazer os blocos que ainda não chegaram.
  perform aplicar_mudanca_remedio(v_id);
  return v_id;
end $$;

create function pausar_remedio(p_id uuid, p_ativo boolean) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  update remedios set ativo = p_ativo where id = p_id and paciente_id = pac.id and excluido_em is null;
  if not found then raise exception 'remédio não encontrado'; end if;
  perform aplicar_mudanca_remedio(p_id);
end $$;

create function excluir_remedio(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  update remedios set excluido_em = now() where id = p_id and paciente_id = pac.id and excluido_em is null;
  if not found then raise exception 'remédio não encontrado'; end if;
  perform aplicar_mudanca_remedio(p_id);
end $$;

-- Gera uma chave nova (revoga as anteriores). A chave inteira só aparece aqui, uma vez.
create function criar_chave_agente() returns text
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente(); v_chave text;
begin
  v_chave := 'rmd_live_' || encode(gen_random_bytes(24), 'hex');
  update chaves_agente set revogada_em = now() where paciente_id = pac.id and revogada_em is null;
  insert into chaves_agente (paciente_id, prefixo, hash)
  values (pac.id, 'rmd_live_…' || upper(right(v_chave, 4)), encode(digest(v_chave, 'sha256'), 'hex'));
  return v_chave;
end $$;

create function revogar_chave_agente() returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  update chaves_agente set revogada_em = now() where paciente_id = pac.id and revogada_em is null;
  update integracao_openbot set ultimo_contato_em = null where paciente_id = pac.id;
end $$;

create function salvar_openbot(p_webhook_url text) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  if p_webhook_url is not null and p_webhook_url !~ '^https://' then
    raise exception 'O endereço precisa começar com https://';
  end if;
  insert into integracao_openbot (paciente_id, webhook_url) values (pac.id, nullif(trim(p_webhook_url), ''))
  on conflict (paciente_id) do update set webhook_url = excluded.webhook_url;
end $$;

create function enviar_teste_openbot() returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  insert into eventos_agente (paciente_id, tipo, texto)
  values (pac.id, 'teste', '💊 Teste do app Remédios: se você está lendo isto, os avisos estão chegando.');
end $$;

create function status_openbot() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pac pacientes := meu_paciente();
begin
  return jsonb_build_object(
    'chave', (select prefixo from chaves_agente where paciente_id = pac.id and revogada_em is null
              order by criada_em desc limit 1),
    'permissoes', (select permissoes from chaves_agente where paciente_id = pac.id and revogada_em is null
                   order by criada_em desc limit 1),
    'webhook_url', (select webhook_url from integracao_openbot where paciente_id = pac.id),
    'ultimo_contato_em', (select ultimo_contato_em from integracao_openbot where paciente_id = pac.id),
    'ultimo_erro', (select jsonb_build_object('em', ultimo_erro_em, 'erro', ultimo_erro)
                    from integracao_openbot where paciente_id = pac.id and ultimo_erro_em is not null),
    'atividade', coalesce((
      select jsonb_agg(a order by a->>'em' desc) from (
        select jsonb_build_object('tipo', 'marcou', 'em', max(d.tomada_em), 'bloco', h.nome,
                 'marcadas', count(*), 'total', (select count(*) from doses x where x.horario_id = h.id
                                                 and x.dia = dia_local(pac))) as a
        from doses d join horarios h on h.id = d.horario_id
        where d.paciente_id = pac.id and d.dia = dia_local(pac) and d.origem = 'openbot' and d.status = 'tomada'
        group by h.id, h.nome
        union all
        select jsonb_build_object('tipo', 'avisos', 'em', max(e.criado_em), 'bloco', e.bloco,
                 'quantos', count(*), 'de', min(e.criado_em), 'canal', max(e.canal))
        from eventos_agente e
        where e.paciente_id = pac.id and e.tipo = 'lembrete' and (e.criado_em at time zone pac.fuso)::date = dia_local(pac)
        group by e.bloco
      ) x), '[]'::jsonb));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'listar_blocos()', 'salvar_bloco(uuid, text, time, text, uuid[])', 'excluir_bloco(uuid)',
    'listar_remedios()', 'salvar_remedio(uuid, text, numeric, text, text, boolean, boolean, uuid[], smallint[])',
    'pausar_remedio(uuid, boolean)', 'excluir_remedio(uuid)', 'criar_chave_agente()', 'revogar_chave_agente()',
    'salvar_openbot(text)', 'enviar_teste_openbot()', 'status_openbot()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['eh_cuidador(uuid)', 'meu_paciente()', 'texto_dose(numeric, text)',
    'normalizar(text)', 'emoji_bloco(text)', 'com_artigo(text)', 'lista_e(text[])',
    'dia_local(pacientes)', 'hora_local(pacientes)'] loop
    execute format('revoke all on function %s from anon', f);
  end loop;
end $$;
