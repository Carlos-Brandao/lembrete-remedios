\set ON_ERROR_STOP 0
\pset footer off
\pset tuples_only on
-- Reaproveita o banco do 30-agente: paciente B.
\echo '== tomei atrasado: só esquecida, só de hoje, só com o token dela'
select token as tok from pacientes where id = 'bbbbbbbb-0000-0000-0000-000000000001' \gset
select id as d1 from doses where paciente_id = 'bbbbbbbb-0000-0000-0000-000000000001' and dia = dia_local((select p from pacientes p where id = 'bbbbbbbb-0000-0000-0000-000000000001')) limit 1 \gset
update doses set status = 'esquecida', tomada_em = null where id = :'d1';
set role anon;
select tomei_atrasado(:'tok', :'d1');
reset role;
select 'virou tomada: ' || status || ' (hora gravada: ' || (tomada_em is not null) || ')' from doses where id = :'d1';
\echo '(esperado ERROR: já registrada)'
set role anon; select tomei_atrasado(:'tok', :'d1'); reset role;
\echo '(esperado ERROR: token de outro)'
set role anon; select tomei_atrasado(gen_random_uuid(), :'d1'); reset role;
