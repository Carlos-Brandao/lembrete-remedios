-- Lembrete de remédios: esquema inicial.
-- Quem toma o remédio (paciente) NÃO faz login: o celular dela guarda um token secreto
-- (link /?k=<token>) e só fala com o banco pelas funções abaixo, que conferem o token.
-- Quem cuida (você) faz login no Supabase (authenticated) e edita tudo.

create extension if not exists pgcrypto;

-- Pessoa que toma os remédios.
create table pacientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  fuso text not null default 'America/Fortaleza',
  token uuid not null unique default gen_random_uuid(),
  whatsapp text,               -- dela (fase 2)
  whatsapp_cuidador text,      -- seu (fase 2)
  criado_em timestamptz not null default now()
);

-- Horários fixos do dia (Café, Almoço, Tarde, Dormir...). O "tomar depois" pula para o próximo.
create table horarios (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  nome text not null,
  hora time not null,
  unique (paciente_id, hora)
);

create table remedios (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  horario_id uuid not null references horarios(id),
  nome text not null,                 -- como está escrito na caixa
  dose text not null,                 -- "1 comprimido", "1 sachê diluído"
  instrucao text,                     -- "2h depois do café", "longe do leite"
  dias_semana smallint[],             -- 0=dom..6=sáb; null = todo dia
  inicio date not null default current_date,
  fim date,                           -- null = uso contínuo
  pode_adiar boolean not null default true,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (dias_semana is null or dias_semana <@ array[0,1,2,3,4,5,6]::smallint[]),
  check (fim is null or fim >= inicio)
);

-- Uma linha por dose de um dia. horario_id pode mudar (tomar depois); horario_original não.
create table doses (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  remedio_id uuid not null references remedios(id) on delete cascade,
  dia date not null,
  horario_original_id uuid not null references horarios(id),
  horario_id uuid not null references horarios(id),
  status text not null default 'pendente'
    check (status in ('pendente', 'tomada', 'esquecida')),
  tomada_em timestamptz,
  avisos smallint not null default 0,
  ultimo_aviso_em timestamptz,
  cuidador_avisado_em timestamptz,
  unique (remedio_id, dia, horario_original_id)
);
create index doses_paciente_dia on doses (paciente_id, dia);

create table inscricoes_push (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  criado_em timestamptz not null default now()
);

-- RLS: só a equipe (authenticated) lê e edita direto. anon não tem acesso a tabela nenhuma.
alter table pacientes enable row level security;
alter table horarios enable row level security;
alter table remedios enable row level security;
alter table doses enable row level security;
alter table inscricoes_push enable row level security;

create policy cuidador_tudo on pacientes for all to authenticated using (true) with check (true);
create policy cuidador_tudo on horarios for all to authenticated using (true) with check (true);
create policy cuidador_tudo on remedios for all to authenticated using (true) with check (true);
create policy cuidador_tudo on doses for all to authenticated using (true) with check (true);
create policy cuidador_tudo on inscricoes_push for all to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Funções internas
-- ---------------------------------------------------------------------------

create function paciente_do_token(p_token uuid) returns pacientes
language sql stable security definer set search_path = public as $$
  select * from pacientes where token = p_token
$$;
revoke all on function paciente_do_token(uuid) from public, anon, authenticated;

-- Cria as doses de um dia (idempotente). Chamada pelo cron e por hoje().
create function gerar_doses(p_paciente uuid, p_dia date) returns void
language sql security definer set search_path = public as $$
  insert into doses (paciente_id, remedio_id, dia, horario_original_id, horario_id)
  select r.paciente_id, r.id, p_dia, r.horario_id, r.horario_id
  from remedios r
  where r.paciente_id = p_paciente
    and r.ativo
    and p_dia >= r.inicio
    and (r.fim is null or p_dia <= r.fim)
    and (r.dias_semana is null or extract(dow from p_dia)::smallint = any (r.dias_semana))
  on conflict (remedio_id, dia, horario_original_id) do nothing
$$;
revoke all on function gerar_doses(uuid, date) from public, anon, authenticated;

-- Doses de dias passados que ficaram pendentes viram "esquecida" (nunca passam para o dia seguinte).
create function fechar_dias_passados() returns void
language sql security definer set search_path = public as $$
  update doses d set status = 'esquecida'
  from pacientes p
  where p.id = d.paciente_id
    and d.status = 'pendente'
    and d.dia < (now() at time zone p.fuso)::date
$$;
revoke all on function fechar_dias_passados() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- API do celular da paciente (anon). Toda função confere o token.
-- ---------------------------------------------------------------------------

-- Lista do dia, em ordem de horário.
create function hoje(p_token uuid)
returns table (
  dose_id uuid, remedio text, dose text, instrucao text,
  horario_id uuid, horario text, hora time, status text, adiada boolean, pode_adiar boolean
)
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  v_dia date;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  v_dia := (now() at time zone pac.fuso)::date;
  perform gerar_doses(pac.id, v_dia);
  return query
    select d.id, r.nome, r.dose, r.instrucao, h.id, h.nome, h.hora, d.status,
           d.horario_id <> d.horario_original_id,
           r.pode_adiar and exists (
             select 1 from horarios h2 where h2.paciente_id = pac.id and h2.hora > h.hora)
    from doses d
    join remedios r on r.id = d.remedio_id
    join horarios h on h.id = d.horario_id
    where d.paciente_id = pac.id and d.dia = v_dia
    order by h.hora, r.nome;
end $$;

create function tomei(p_token uuid, p_dose uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  update doses set status = 'tomada', tomada_em = now()
  where id = p_dose and paciente_id = pac.id and status = 'pendente';
  if not found then raise exception 'dose não encontrada ou já registrada'; end if;
end $$;

-- Marca todas as pendentes de um horário de uma vez (botão "Tomei todos").
create function tomei_horario(p_token uuid, p_horario uuid) returns int
language plpgsql security definer set search_path = public as $$
declare pac pacientes; n int;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  update doses set status = 'tomada', tomada_em = now()
  where paciente_id = pac.id and horario_id = p_horario and status = 'pendente'
    and dia = (now() at time zone pac.fuso)::date;
  get diagnostics n = row_count;
  return n;
end $$;

-- "Tomar depois": vai para o próximo horário do MESMO dia. Sem próximo horário, recusa.
create function tomar_depois(p_token uuid, p_dose uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  v_dose doses;
  v_hora time;
  v_prox horarios;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;

  select d.* into v_dose from doses d
  where d.id = p_dose and d.paciente_id = pac.id and d.status = 'pendente'
    and d.dia = (now() at time zone pac.fuso)::date;
  if v_dose.id is null then raise exception 'dose não encontrada ou já registrada'; end if;

  if not (select pode_adiar from remedios where id = v_dose.remedio_id) then
    raise exception 'este remédio não pode ser adiado';
  end if;

  select hora into v_hora from horarios where id = v_dose.horario_id;
  select * into v_prox from horarios
  where paciente_id = pac.id and hora > v_hora
  order by hora limit 1;
  if v_prox.id is null then raise exception 'não há outro horário hoje'; end if;

  update doses set horario_id = v_prox.id, avisos = 0, ultimo_aviso_em = null
  where id = v_dose.id;
  return v_prox.nome;
end $$;

create function salvar_push(p_token uuid, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  insert into inscricoes_push (paciente_id, endpoint, p256dh, auth)
  values (pac.id, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set paciente_id = excluded.paciente_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

revoke all on function hoje(uuid), tomei(uuid, uuid), tomei_horario(uuid, uuid),
  tomar_depois(uuid, uuid), salvar_push(uuid, text, text, text) from public;
grant execute on function hoje(uuid), tomei(uuid, uuid), tomei_horario(uuid, uuid),
  tomar_depois(uuid, uuid), salvar_push(uuid, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Para o cron (Edge Function "avisar", com service_role)
-- ---------------------------------------------------------------------------

-- Devolve os avisos a mandar agora e já registra que foram mandados.
-- Regra: na hora do horário, depois repete a cada p_intervalo, até p_max_avisos.
create function avisos_pendentes(
  p_intervalo interval default '10 minutes',
  p_max_avisos int default 4,
  p_cuidador_apos interval default '60 minutes'
)
returns table (
  paciente_id uuid, horario_id uuid, horario text, remedios text[],
  aviso_n int, mandar_push boolean, avisar_cuidador boolean
)
language plpgsql security definer set search_path = public as $$
declare
  pac pacientes;
  ids_push uuid[];
  ids_cuidador uuid[];
begin
  perform fechar_dias_passados();
  for pac in select * from pacientes loop
    perform gerar_doses(pac.id, (now() at time zone pac.fuso)::date);
  end loop;

  -- Doses pendentes de hoje cujo horário já chegou.
  create temp table if not exists _devidas on commit drop as
    select d.id, d.paciente_id, d.horario_id, d.remedio_id, d.avisos,
           d.ultimo_aviso_em, d.cuidador_avisado_em,
           ((d.dia + h.hora) at time zone p.fuso) as momento
    from doses d
    join horarios h on h.id = d.horario_id
    join pacientes p on p.id = d.paciente_id
    where false;
  truncate _devidas;
  insert into _devidas
    select d.id, d.paciente_id, d.horario_id, d.remedio_id, d.avisos,
           d.ultimo_aviso_em, d.cuidador_avisado_em,
           ((d.dia + h.hora) at time zone p.fuso)
    from doses d
    join horarios h on h.id = d.horario_id
    join pacientes p on p.id = d.paciente_id
    where d.status = 'pendente'
      and d.dia = (now() at time zone p.fuso)::date
      and ((d.dia + h.hora) at time zone p.fuso) <= now();

  with u as (
    update doses d set avisos = d.avisos + 1, ultimo_aviso_em = now()
    from _devidas v
    where d.id = v.id and v.avisos < p_max_avisos
      and (v.ultimo_aviso_em is null or v.ultimo_aviso_em <= now() - p_intervalo)
    returning d.id)
  select coalesce(array_agg(id), '{}') into ids_push from u;

  with u as (
    update doses d set cuidador_avisado_em = now()
    from _devidas v
    where d.id = v.id and v.cuidador_avisado_em is null
      and v.momento <= now() - p_cuidador_apos
    returning d.id)
  select coalesce(array_agg(id), '{}') into ids_cuidador from u;

  return query
  select v.paciente_id, v.horario_id, h.nome,
         array_agg(r.nome order by r.nome),
         max(v.avisos)::int + 1,
         bool_or(v.id = any (ids_push)),
         bool_or(v.id = any (ids_cuidador))
  from _devidas v
  join remedios r on r.id = v.remedio_id
  join horarios h on h.id = v.horario_id
  where v.id = any (ids_push) or v.id = any (ids_cuidador)
  group by v.paciente_id, v.horario_id, h.nome;
end $$;
revoke all on function avisos_pendentes(interval, int, interval) from public, anon, authenticated;
grant execute on function avisos_pendentes(interval, int, interval) to service_role;
