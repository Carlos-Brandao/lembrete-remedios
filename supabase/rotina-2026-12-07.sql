-- Rotina da mãe a partir de 07/12/2026 (lista final passada pelo Carlos).
-- Rode UMA vez no banco de produção (SQL Editor ou Management API), no dia 07/12 depois das 09:00.
--
-- O que faz:
--   1. Tira de uso os blocos e remédios antigos (exclusão lógica: o histórico do que ela tomou fica).
--   2. Cria os 7 blocos e os remédios novos (com início, fim e dias da semana).
--   3. Hoje: apaga as doses ainda pendentes e gera de novo só as dos blocos das 11:00 em diante
--      (o que era das 08:00 e 09:00 ela já tomou; não volta a cobrar).
--
-- Antibiótico da meia-noite: o bloco 00:00 pertence ao dia que começa. A dose "da noite do dia 7"
-- é o bloco 00:00 do dia 8. Por isso os cadastros da meia-noite vão de 08/12 a 11/12.
-- Ciprofloxacino: 12:00 de 07 a 10/12 + 00:00 de 08 a 11/12 = 8 comprimidos.
-- Metronidazol: 08:00 e 16:00 de 07 a 10/12 + 00:00 de 08 a 11/12 (acaba junto com o cipro).

do $$
declare
  p uuid;
  n int;
  b_meianoite uuid; b_8h uuid; b_cafe uuid; b_11h uuid; b_meiodia uuid; b_tarde uuid; b_dormir uuid;
begin
  select count(*) into n from pacientes where usuario = 'sheila' or nome = 'Mãe';
  if n <> 1 then raise exception 'esperava 1 paciente (usuario sheila / nome Mãe), achei %', n; end if;
  select id into p from pacientes where usuario = 'sheila' or nome = 'Mãe';

  -- 1. Sai o que existia
  update remedios set excluido_em = now() where paciente_id = p and excluido_em is null;
  update horarios set excluido_em = now() where paciente_id = p and excluido_em is null;

  -- 2. Blocos
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Meia-noite',      '00:00', 'moon')      returning id into b_meianoite;
  insert into horarios (paciente_id, nome, hora, icone) values (p, '8 horas',         '08:00', 'sunrise')   returning id into b_8h;
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Café da manhã',   '09:00', 'coffee')    returning id into b_cafe;
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Meio da manhã',   '11:00', 'cloud-sun') returning id into b_11h;
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Meio-dia',        '12:00', 'sun')       returning id into b_meiodia;
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Tarde',           '16:00', 'sunset')    returning id into b_tarde;
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Antes de dormir', '21:00', 'moon')      returning id into b_dormir;

  -- Remédios: (blocos, nome, quantidade, forma, dose livre, instrução, dias, início, fim, pode adiar, em uso)
  create temp table _r (blocos uuid[], nome text, qtd numeric, forma text, dose text, instrucao text,
    dias smallint[], inicio date, fim date, pode_adiar boolean, ativo boolean) on commit drop;
  insert into _r values
    -- 09:00 Café da manhã
    (array[b_cafe], 'Voextor 5 mg',          1, 'cápsula',    null, 'até 09/12',                         null,    '2026-12-05', '2026-12-09', true,  true),
    (array[b_cafe], 'Voextor 5 mg',          2, 'cápsula',    null, 'de 10/12 a 14/12',                  null,    '2026-12-10', '2026-12-14', true,  true),
    (array[b_cafe], 'Voextor 15 mg',         1, 'comprimido', null, null,                                null,    '2026-12-15', null,         true,  true),
    (array[b_cafe], 'Dual 30 mg',            1, 'cápsula',    null, 'até 09/12, depois para',            null,    '2026-12-05', '2026-12-09', true,  true),
    (array[b_cafe], 'Trezete 10 mg',         1, 'comprimido', null, null,                                null,    '2026-12-03', null,         true,  true),
    (array[b_cafe], 'Coenzima Q10 200 mg',   1, 'comprimido', null, null,                                null,    '2026-12-01', null,         true,  true),
    (array[b_cafe], 'Olmecor',               1, 'comprimido', null, null,                                null,    '2026-12-07', null,         true,  true),
    (array[b_cafe], 'Prosso Muscular',       null, null, '1 sachê diluído', 'junto com o café',          null,    '2026-12-03', null,         true,  true),
    (array[b_cafe], 'Addera D3 50.000 UI',   1, 'comprimido', null, 'às segundas, até 28/12',            '{1}',   '2026-12-07', '2026-12-28', true,  true),
    (array[b_cafe], 'Systen Conti (adesivo)', null, null, 'trocar o adesivo', '2 vezes por semana (dias a definir)', null, '2026-12-07', null, true, false),
    -- 11:00
    (array[b_11h],  'Dexfer 400 mg (ferro)', 1, 'comprimido', null, '2 horas depois do café',            null,    '2026-12-07', '2027-03-06', false, true),
    -- Antibióticos
    (array[b_meiodia],     'Ciprofloxacino 500 mg', 1, 'comprimido', null, 'de 12 em 12 horas, até 11/12', null, '2026-12-07', '2026-12-10', true, true),
    (array[b_meianoite],   'Ciprofloxacino 500 mg', 1, 'comprimido', null, 'de 12 em 12 horas, até 11/12', null, '2026-12-08', '2026-12-11', true, true),
    (array[b_8h, b_tarde], 'Metronidazol',          2, 'comprimido', null, 'de 8 em 8 horas, até 11/12',   null, '2026-12-07', '2026-12-10', true, true),
    (array[b_meianoite],   'Metronidazol',          2, 'comprimido', null, 'de 8 em 8 horas, até 11/12',   null, '2026-12-08', '2026-12-11', true, true),
    -- 21:00 Antes de dormir
    (array[b_dormir], 'Donaren 50 mg',       1, 'comprimido', null, null,                                null,    '2026-11-11', null,         false, true),
    (array[b_dormir], 'Vagifem 10 mcg',      null, null, '1 aplicação vaginal', 'segundas e quartas',    '{1,3}', '2026-12-03', null,         true,  true);

  alter table _r add column id uuid default gen_random_uuid();
  insert into remedios (id, paciente_id, nome, dose, quantidade, forma, instrucao, dias_semana, inicio, fim, pode_adiar, ativo)
  select id, p, nome, coalesce(dose, texto_dose(qtd, forma)), qtd, forma, instrucao, dias, inicio, fim, pode_adiar, ativo from _r;
  insert into remedio_horarios (remedio_id, horario_id) select r.id, b from _r r, unnest(r.blocos) b;

  -- 3. Hoje
  -- Toda dose de hoje ainda é da rotina antiga: some o que não foi tomado (pendente ou "esquecida",
  -- que era da lista provisória, antes de ela usar o app). O que ela marcou como tomado fica.
  delete from doses where paciente_id = p and dia = dia_local((select x from pacientes x where x.id = p))
    and status <> 'tomada';
  insert into dias_gerados values (p, dia_local((select x from pacientes x where x.id = p))) on conflict do nothing;
  perform gerar_doses(p, dia_local((select x from pacientes x where x.id = p)), '10:30');

  raise notice 'Rotina nova: % blocos, % remédios em uso, % doses pendentes hoje',
    (select count(*) from horarios where paciente_id = p and excluido_em is null),
    (select count(*) from remedios where paciente_id = p and excluido_em is null and ativo),
    (select count(*) from doses where paciente_id = p and dia = dia_local((select x from pacientes x where x.id = p)) and status = 'pendente');
end $$;
