\set ON_ERROR_STOP 0
\pset footer off
-- Paciente B (fuso UTC), cuidador U1; um segundo cuidador U2 sem paciente.
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001'), ('aaaaaaaa-0000-0000-0000-000000000002');
insert into pacientes (id, nome, fuso, token) values ('bbbbbbbb-0000-0000-0000-000000000001', 'B', 'UTC', 'cccccccc-0000-0000-0000-000000000001');
insert into cuidadores values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001');

\echo '== 1. token dela não chama cadastro'
set role anon;
select salvar_bloco(null, 'X', '10:00', 'pill', '{}');
select listar_remedios();
select criar_chave_agente();
select processar_blocos();
reset role;

\echo '== 2. cuidador U1 cria blocos (passado = agora-2h, futuro = agora+2h e +3h)'
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select (now() at time zone 'UTC')::time as agora_utc \gset
select salvar_bloco(null, 'Café da manhã', (:'agora_utc'::time - interval '2 hours')::time, 'coffee', '{}') as cafe \gset
select salvar_bloco(null, 'Almoço', (:'agora_utc'::time + interval '1 hour')::time, 'sun', '{}') as almoco \gset
select salvar_bloco(null, 'Jantar', (:'agora_utc'::time + interval '2 hours')::time, 'sunset', '{}') as jantar \gset
select salvar_bloco(null, 'Repetido', (:'agora_utc'::time + interval '1 hour')::time, 'pill', '{}');
\echo '-- U2 não vê nada:'
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
select count(*) as blocos_visiveis_u2 from horarios;
select listar_blocos();
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select count(*) as blocos_visiveis_u1 from horarios;

\echo '== 3. dia gerado vazio; criar remédio em Café (passou) + Almoço + Jantar → hoje só nos que não passaram'
reset role; set role anon;
select count(*) as doses_antes from hoje('cccccccc-0000-0000-0000-000000000001');
reset role; set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select salvar_remedio(null, 'Metformina 850 mg', 1, 'comprimido', 'Durante a refeição', true, true,
  array[:'cafe', :'almoco', :'jantar']::uuid[]) as metf \gset
select salvar_remedio(null, 'Vitamina D 7.000 UI', 1, 'cápsula', null, true, true, array[:'almoco']::uuid[]) as vitd \gset
select salvar_remedio(null, 'Vitamina B12', 2, 'comprimido', null, true, true, array[:'almoco']::uuid[]) as b12 \gset
select salvar_remedio(null, 'Gotinha', 1, 'gotas', null, true, true, array[:'almoco']::uuid[], '{}');
reset role; set role anon;
select horario, remedio, dose from hoje('cccccccc-0000-0000-0000-000000000001');

\echo '== 4. editar (dose 2) muda só blocos futuros; pausar some; religar volta'
reset role; set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select salvar_remedio(:'metf', 'Metformina 850 mg', 2, 'comprimido', null, true, true, array[:'almoco']::uuid[]);
reset role; set role anon;
select horario, remedio, dose from hoje('cccccccc-0000-0000-0000-000000000001') where remedio like 'Metf%';
reset role; set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select pausar_remedio(:'b12', false);
reset role; set role anon;
select count(*) filter (where remedio = 'Vitamina B12') as b12_pausada from hoje('cccccccc-0000-0000-0000-000000000001');
reset role; set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select pausar_remedio(:'b12', true);
reset role; set role anon;
select count(*) filter (where remedio = 'Vitamina B12') as b12_religada from hoje('cccccccc-0000-0000-0000-000000000001');

\echo '== 5. excluir mantém histórico de ontem; excluir bloco com remédio ativo é recusado'
reset role;
insert into doses (paciente_id, remedio_id, dia, horario_original_id, horario_id, status, tomada_em)
values ('bbbbbbbb-0000-0000-0000-000000000001', :'vitd', current_date - 1, :'almoco', :'almoco', 'tomada', now() - interval '1 day');
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select excluir_remedio(:'vitd');
select excluir_bloco(:'almoco');
select count(*) as listados from listar_remedios() where nome like 'Vitamina D%';
reset role;
select dia = current_date - 1 as ontem, status from doses where remedio_id = :'vitd';

\echo '== 6. tomar_depois: recusa quando o mesmo remédio já está no próximo bloco'
-- Metformina volta para Almoço e Jantar
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select salvar_remedio(:'metf', 'Metformina 850 mg', 1, 'comprimido', null, true, true, array[:'almoco', :'jantar']::uuid[]);
reset role; set role anon;
select tomar_depois('cccccccc-0000-0000-0000-000000000001',
  (select dose_id from hoje('cccccccc-0000-0000-0000-000000000001') where remedio like 'Metf%' and horario = 'Almoço'));
select tomar_depois('cccccccc-0000-0000-0000-000000000001',
  (select dose_id from hoje('cccccccc-0000-0000-0000-000000000001') where remedio = 'Vitamina B12')) as b12_foi_para;
select horario, remedio, adiado_de, pode_adiar from hoje('cccccccc-0000-0000-0000-000000000001') where remedio = 'Vitamina B12';
reset role;
