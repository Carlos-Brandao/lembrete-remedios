\set ON_ERROR_STOP 0
\pset footer off
\pset tuples_only on
-- Reaproveita o banco do 30-agente: paciente B, cuidador U1.
\echo '== cuidador escolhe usuário'
update auth.users set email = 'cuidador@teste' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update auth.users set email = 'mae@teste' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
update pacientes set usuario = 'mae', user_id = 'aaaaaaaa-0000-0000-0000-000000000002' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'definiu: ' || definir_usuario_cuidador('  Carlos ');
select 'meu: ' || meu_usuario_cuidador();
select 'troca: ' || definir_usuario_cuidador('carlos.b');
\echo '(esperado ERROR: nome da paciente)'
select definir_usuario_cuidador('mae');
\echo '(esperado ERROR: inválido)'
select definir_usuario_cuidador('a b');
\echo '(esperado ERROR: não lê o e-mail)'
select email_do_usuario('carlos.b');
reset role;
\echo '== quem não é cuidador não cria usuário (esperado ERROR)'
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000009';
select definir_usuario_cuidador('intruso');
reset role;
\echo '== a função entrar acha os dois e-mails'
set role service_role;
select 'paciente: ' || (email_do_usuario('MAE') is not null), 'cuidador: ' || (email_do_usuario('carlos.b') is not null),
       'ninguém: ' || (email_do_usuario('carlos') is null);
reset role;
