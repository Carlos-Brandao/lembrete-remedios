-- Rotina da mãe (receitas de 11/11 e 03/12/2026). Rode UMA vez no SQL Editor do Supabase,
-- DEPOIS das duas migrações (inicial + fase2).
-- >>> AJUSTE os horários e os dias da semana marcados com AJUSTE antes de rodar. <<<
-- Depois dá para mudar tudo pela área do cuidador (/cuidador).
-- "pode_adiar": confirme com a farmacêutica quais remédios podem mudar de horário.
-- Transamin (3 dias a partir de 03/12) e Dual (suspenso em 16/11) ficaram de fora.
-- dias_semana: 0=dom 1=seg 2=ter 3=qua 4=qui 5=sex 6=sáb
-- Sachê, adesivo e aplicação não cabem nas formas do cadastro (comprimido, cápsula, gotas, ml):
-- ficam com quantidade/forma vazias e o texto da dose livre. Se editar um deles no app,
-- o texto vira "N comprimido(s)"; deixe como está ou reescreva aqui.

do $$
declare
  p uuid;
  cafe uuid; meio_manha uuid; almoco uuid; tarde uuid; dormir uuid;
begin
  insert into pacientes (nome) values ('Mãe') returning id into p;

  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Café da manhã', '08:00', 'coffee') returning id into cafe;          -- AJUSTE
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Meio da manhã', '10:00', 'cloud-sun') returning id into meio_manha; -- 2h depois do café
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Almoço', '12:30', 'sun') returning id into almoco;                  -- AJUSTE
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Tarde', '16:00', 'sunset') returning id into tarde;                 -- AJUSTE
  insert into horarios (paciente_id, nome, hora, icone) values (p, 'Antes de dormir', '21:00', 'moon') returning id into dormir;        -- 1h antes de deitar. AJUSTE

  create temp table _seed (bloco uuid, nome text, qtd numeric, forma text, dose text, instrucao text,
    dias smallint[], inicio date, fim date, pode_adiar boolean) on commit drop;
  insert into _seed values
    (cafe,       'Voextor 15 mg',          1, 'comprimido', null,                  null,                     null,    '2026-11-21', null,         true),  -- horário AJUSTE
    (cafe,       'Trezete 10/10 mg',       1, 'comprimido', null,                  null,                     null,    '2026-12-03', null,         true),  -- horário AJUSTE
    (almoco,     'CoQ-10 (Vitafor)',       1, 'cápsula',    null,                  'junto com a refeição',   null,    '2026-12-01', null,         true),  -- horário AJUSTE
    (meio_manha, 'Dexfer 400 mg (ferro)',  1, 'comprimido', null,                  '2 horas depois do café', null,    '2026-12-04', '2027-03-03', false),
    (tarde,      'Prosso Muscular',        null, null,      '1 sachê diluído',     'longe do ferro',         null,    '2026-12-03', null,         true),
    (dormir,     'Donaren 50 mg',          1, 'comprimido', null,                  '1 hora antes de dormir', null,    '2026-11-11', null,         false),
    (cafe,       'Addera D3 50.000 UI',    1, 'comprimido', null,                  '1 vez por semana',       '{1}',   '2026-12-07', '2026-12-28', true),  -- dia AJUSTE (seg)
    (cafe,       'Systen Conti (adesivo)', null, null,      'trocar o adesivo',    null,                     '{1,4}', '2026-12-03', null,         true),  -- dias AJUSTE (seg/qui)
    (dormir,     'Vagifem 10 mcg',         null, null,      '1 aplicação vaginal', null,                     '{2,5}', '2026-12-03', null,         true);  -- dias AJUSTE (ter/sex)

  insert into remedios (paciente_id, nome, dose, quantidade, forma, instrucao, dias_semana, inicio, fim, pode_adiar)
    select p, nome, coalesce(dose, texto_dose(qtd, forma)), qtd, forma, instrucao, dias, inicio, fim, pode_adiar from _seed;

  insert into remedio_horarios (remedio_id, horario_id)
  select rm.id, s.bloco from _seed s join remedios rm on rm.paciente_id = p and rm.nome = s.nome;

  raise notice 'Link da mãe: https://SEU-DOMINIO/?k=%', (select token from pacientes where id = p);
  raise notice 'Paciente: % (use no insert into cuidadores, veja o README)', p;
end $$;
