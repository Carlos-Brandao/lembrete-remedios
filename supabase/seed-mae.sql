-- Rotina da mãe (receitas de 11/11 e 03/12/2026). Rode UMA vez no SQL Editor do Supabase.
-- >>> AJUSTE os horários e os dias da semana marcados com AJUSTE antes de rodar. <<<
-- "pode_adiar": confirme com a farmacêutica quais remédios podem mudar de horário.
-- Transamin (3 dias a partir de 03/12) e Dual (suspenso em 16/11) ficaram de fora.
-- dias_semana: 0=dom 1=seg 2=ter 3=qua 4=qui 5=sex 6=sáb

do $$
declare
  p uuid;
  cafe uuid; meio_manha uuid; almoco uuid; tarde uuid; dormir uuid;
begin
  insert into pacientes (nome) values ('Mãe') returning id into p;

  insert into horarios (paciente_id, nome, hora) values (p, 'Café da manhã', '08:00') returning id into cafe;      -- AJUSTE
  insert into horarios (paciente_id, nome, hora) values (p, 'Meio da manhã', '10:00') returning id into meio_manha; -- 2h depois do café
  insert into horarios (paciente_id, nome, hora) values (p, 'Almoço', '12:30') returning id into almoco;            -- AJUSTE
  insert into horarios (paciente_id, nome, hora) values (p, 'Tarde', '16:00') returning id into tarde;              -- AJUSTE
  insert into horarios (paciente_id, nome, hora) values (p, 'Antes de dormir', '21:00') returning id into dormir;   -- 1h antes de deitar. AJUSTE

  insert into remedios (paciente_id, horario_id, nome, dose, instrucao, dias_semana, inicio, fim, pode_adiar) values
    (p, cafe,       'Voextor 15 mg',          '1 comprimido',       null,                         null,          '2026-11-21', null,         true),  -- horário AJUSTE
    (p, cafe,       'Trezete 10/10 mg',       '1 comprimido',       null,                         null,          '2026-12-03', null,         true),  -- horário AJUSTE
    (p, almoco,     'CoQ-10 (Vitafor)',       '1 cápsula',          'junto com a refeição',       null,          '2026-12-01', null,         true),  -- horário AJUSTE
    (p, meio_manha, 'Dexfer 400 mg (ferro)',  '1 comprimido',       '2 horas depois do café',     null,          '2026-12-04', '2027-03-03', false),
    (p, tarde,      'Prosso Muscular',        '1 sachê diluído',    'longe do ferro',             null,          '2026-12-03', null,         true),
    (p, dormir,     'Donaren 50 mg',          '1 comprimido',       '1 hora antes de dormir',     null,          '2026-11-11', null,         false),
    (p, cafe,       'Addera D3 50.000 UI',    '1 comprimido',       '1 vez por semana',           '{1}',         '2026-12-07', '2026-12-28', true),  -- dia AJUSTE (seg)
    (p, cafe,       'Systen Conti (adesivo)', 'trocar o adesivo',   null,                         '{1,4}',       '2026-12-03', null,         true),  -- dias AJUSTE (seg/qui)
    (p, dormir,     'Vagifem 10 mcg',         '1 aplicação vaginal',null,                         '{2,5}',       '2026-12-03', null,         true);  -- dias AJUSTE (ter/sex)

  raise notice 'Link da mãe: https://SEU-DOMINIO/?k=%', (select token from pacientes where id = p);
end $$;
