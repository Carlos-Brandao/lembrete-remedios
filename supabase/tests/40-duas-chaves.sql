\set ON_ERROR_STOP 0
\pset footer off
\pset tuples_only on
-- Reaproveita o banco do 30-agente: paciente B, cuidador U1.
\echo '== duas chaves: Mac (alarme) e VPS (whatsapp)'
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select criar_chave_agente() as mac \gset
select criar_chave_agente('whatsapp') as zap \gset
select 'chaves ativas: ' || string_agg(x->>'papel' || '=' || (x->>'nome'), ', ') from jsonb_array_elements(status_openbot()->'chaves') x;
reset role;

set role service_role;
update integracao_openbot set ultimo_contato_em = null;
select 'zap autentica, papel: ' || papel from agente_autenticar(:'zap');
select 'zap não conta como OpenBot online: ' || not openbot_online('bbbbbbbb-0000-0000-0000-000000000001');
select papel as papel_mac, chave_id as mac_id from agente_autenticar(:'mac') \gset
select 'mac conta como online: ' || openbot_online('bbbbbbbb-0000-0000-0000-000000000001');
select chave_id as zap_id from agente_autenticar(:'zap') \gset
reset role;

\echo '== um aviso chega para as duas, uma vez cada'
insert into eventos_agente (paciente_id, tipo, bloco, texto, aviso_n)
values ('bbbbbbbb-0000-0000-0000-000000000001', 'lembrete', 'Café da manhã', '☕ teste', 3);
set role service_role;
select 'zap recebe: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'zap_id');
select 'entregue_em continua vazio (push ainda pode sair): ' || (entregue_em is null) from eventos_agente where texto = '☕ teste';
select 'mac recebe: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'mac_id');
select 'agora entregue pelo openbot: ' || canal from eventos_agente where texto = '☕ teste';
select 'zap de novo: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'zap_id');
select 'mac de novo: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'mac_id');
reset role;

\echo '== aviso que já foi por push: o Mac não pega; o zap pega'
insert into eventos_agente (paciente_id, tipo, bloco, texto, aviso_n, entregue_em, canal)
values ('bbbbbbbb-0000-0000-0000-000000000001', 'lembrete', 'Café da manhã', '☕ push', 4, now(), 'push');
set role service_role;
select 'mac: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'mac_id');
select 'zap: ' || count(*) from agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'zap_id');
reset role;

\echo '== nova chave do zap revoga só a do zap'
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select criar_chave_agente('whatsapp') as zap2 \gset
reset role; set role service_role;
select 'zap antiga: ' || count(*) from agente_autenticar(:'zap');
select 'mac continua: ' || count(*) from agente_autenticar(:'mac');
select 'zap nova: ' || count(*) from agente_autenticar(:'zap2');
reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select revogar_chave_agente('whatsapp');
reset role; set role service_role;
select 'zap revogada: ' || count(*) from agente_autenticar(:'zap2');
select 'mac continua: ' || count(*) from agente_autenticar(:'mac');
reset role;

\echo '== quem não pode'
set role anon;
select criar_chave_agente('whatsapp');
select agente_eventos('bbbbbbbb-0000-0000-0000-000000000001', :'mac_id');
reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
select criar_chave_agente('whatsapp');
select 'u2 vê entregas: ' || count(*) from entregas_evento;
reset role;
