\set ON_ERROR_STOP 0
\pset footer off
\pset tuples_only on
-- reaproveita o banco do teste 3b: novo dia de testes com blocos relativos a agora
delete from doses; delete from dias_gerados; delete from avisos_bloco; delete from eventos_agente;
update horarios set excluido_em = now();
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select (now() at time zone 'UTC')::time as agora \gset
select salvar_bloco(null, 'Café da manhã', (:'agora'::time - interval '20 min')::time, 'coffee', '{}') as cafe \gset
select salvar_bloco(null, 'Almoço', (:'agora'::time + interval '1 hour')::time, 'sun', '{}') as almoco \gset
update remedios set excluido_em = now();
select salvar_remedio(null, 'Vitamina D 7.000 UI', 1, 'cápsula', null, true, true, array[:'cafe']::uuid[]) \gset
select salvar_remedio(null, 'Vitamina B12', 1, 'comprimido', null, true, true, array[:'cafe']::uuid[]) \gset
select salvar_remedio(null, 'AAS 100 mg', 1, 'comprimido', null, true, true, array[:'cafe']::uuid[]) \gset
select salvar_remedio(null, 'Losartana 50 mg', 1, 'comprimido', null, true, true, array[:'cafe']::uuid[]) \gset
reset role; delete from doses; delete from dias_gerados;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select criar_chave_agente() as chave \gset
select 'prefixo: ' || (status_openbot()->>'chave');
reset role; set role service_role;
\echo '== chave válida'
select paciente_id from agente_autenticar(:'chave');
select 'online: ' || openbot_online('bbbbbbbb-0000-0000-0000-000000000001');
select 'chave errada: ' || count(*) from agente_autenticar('rmd_live_errada');
\echo '== dia'
select agente_dia('bbbbbbbb-0000-0000-0000-000000000001')->>'bloco_atual';
\echo '== tomei "vitamina" (ambíguo) / "vitamina d" / "aas"'
select agente_tomei('bbbbbbbb-0000-0000-0000-000000000001', 'vitamina');
select agente_tomei('bbbbbbbb-0000-0000-0000-000000000001', 'a vitamina d');
select agente_tomei('bbbbbbbb-0000-0000-0000-000000000001', 'AAS');
select agente_tomei('bbbbbbbb-0000-0000-0000-000000000001', 'dipirona');
\echo '== não tomei a losartana → passa para o Almoço'
select agente_nao_tomei('bbbbbbbb-0000-0000-0000-000000000001', 'losartana');
\echo '== tomei (bloco atual inteiro)'
select agente_tomei_bloco('bbbbbbbb-0000-0000-0000-000000000001');
reset role;
select r.nome || ' | ' || h.nome || ' | ' || d.status || ' | ' || d.origem from doses d join remedios r on r.id=d.remedio_id join horarios h on h.id=d.horario_id order by h.hora, r.nome;
\echo '== eventos: teste do cuidador e busca pelo agente'
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select enviar_teste_openbot();
select jsonb_pretty(status_openbot()->'atividade');
reset role; set role service_role;
select tipo || ': ' || texto from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001');
select 'segunda busca: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001');
reset role;
\echo '== revogar → 401'
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select revogar_chave_agente();
reset role; set role service_role;
select 'após revogar: ' || count(*) from agente_autenticar(:'chave');
reset role;
\echo '== anon não chama nada do agente'
set role anon;
select agente_dia('bbbbbbbb-0000-0000-0000-000000000001');
select agente_autenticar('x');
