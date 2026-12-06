\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001'), ('aaaaaaaa-0000-0000-0000-000000000002');
insert into pacientes (id, nome, fuso, token) values ('bbbbbbbb-0000-0000-0000-000000000001', 'B', 'UTC', 'cccccccc-0000-0000-0000-000000000001');
insert into cuidadores values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001');

\echo '== RLS com as permissões padrão do Supabase'
set role anon; select count(*) as anon_ve_pacientes from pacientes; select count(*) anon_ve_doses from doses; reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
select count(*) as u2_ve_pacientes from pacientes; reset role;
set role anon; select salvar_bloco(null, 'X', '10:00', 'pill', '{}'); reset role;

\echo '== 3b: bloco Café 08:00 com 3 remédios (1 não adia, 1 já está no Almoço)'
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select salvar_bloco(null, 'Café da manhã', '08:00', 'coffee', '{}') as cafe \gset
select salvar_bloco(null, 'Almoço', '12:00', 'sun', '{}') as almoco \gset
select salvar_bloco(null, 'Dormir', '22:00', 'moon', '{}') as dormir \gset
select salvar_remedio(null, 'Losartana 50 mg', 1, 'comprimido', null, true, true, array[:'cafe']::uuid[]);
select salvar_remedio(null, 'Dexfer', 1, 'comprimido', null, false, true, array[:'cafe']::uuid[]);
select salvar_remedio(null, 'Metformina 850 mg', 1, 'comprimido', null, true, true, array[:'cafe', :'almoco']::uuid[]);
select salvar_remedio(null, 'Melatonina', 1, 'comprimido', null, true, true, array[:'dormir']::uuid[]);
reset role;
-- simula o dia de hoje às 07:59 (antes de tudo) para apagar o que a criação gerou e gerar do zero
delete from doses; delete from dias_gerados;

set role service_role;
\echo '-- 07:59: nada'
select count(*) from processar_blocos(current_date + time '07:59');
\echo '-- 08:00 até 08:55 (12 rodadas) + rodada repetida no mesmo minuto'
select tipo, texto from processar_blocos(current_date + time '08:00');
select count(*) as repetida_mesmo_minuto from processar_blocos(current_date + time '08:00');
select count(*) as avisos_0805_a_0855 from generate_series(5, 55, 5) m, processar_blocos(current_date + time '08:00' + make_interval(mins => m));
select tipo, texto from eventos_agente order by criado_em desc limit 1;
select count(*) as depois_do_12o from processar_blocos(current_date + time '08:57');
\echo '-- 09:00: passagem'
select tipo, texto from processar_blocos(current_date + time '09:00');
select count(*) as passagem_repetida from processar_blocos(current_date + time '09:01');
reset role;
select r.nome, h.nome as bloco, d.status, ho.nome as origem from doses d join remedios r on r.id=d.remedio_id
  join horarios h on h.id=d.horario_id join horarios ho on ho.id=d.horario_original_id order by h.hora, r.nome;

\echo '== marcar às 08:12 para de avisar a partir de 08:15'
delete from doses; delete from dias_gerados; delete from avisos_bloco; delete from eventos_agente;
set role service_role;
select count(*) from processar_blocos(current_date + time '08:00');
select count(*) from processar_blocos(current_date + time '08:05');
select count(*) from processar_blocos(current_date + time '08:10');
reset role; set role anon;
select tomei_horario('cccccccc-0000-0000-0000-000000000001', :'cafe');
reset role; set role service_role;
select count(*) as avisos_apos_marcar from generate_series(15, 60, 5) m, processar_blocos(current_date + time '08:00' + make_interval(mins => m));
\echo '== último bloco: o que falta vira não tomou'
select tipo, texto from processar_blocos(current_date + time '22:00');
select count(*) from processar_blocos(current_date + time '23:00');
reset role;
select r.nome, d.status from doses d join remedios r on r.id = d.remedio_id where r.nome = 'Melatonina';
