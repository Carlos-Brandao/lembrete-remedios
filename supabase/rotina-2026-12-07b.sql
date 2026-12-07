-- Ajuste da rotina de 07/12 (rode depois de rotina-2026-12-07.sql, uma vez):
--   * Olmecor 40 mg e Metronidazol 250 mg.
--   * O bloco da meia-noite vira 23:55 e conta como dose do próprio dia (antes, 00:00 era do dia seguinte).
--     Os antibióticos passam a ter um cadastro só cada, de 07 a 10/12:
--     Ciprofloxacino 12:00 e 23:55 (8 comprimidos); Metronidazol 08:00, 16:00 e 23:55.
do $$
declare
  p uuid;
  b_noite uuid;
  v_dia date;
begin
  select id into strict p from pacientes where usuario = 'sheila' or nome = 'Mãe';
  v_dia := dia_local((select x from pacientes x where x.id = p));

  update remedios set nome = 'Olmecor 40 mg'
    where paciente_id = p and excluido_em is null and nome = 'Olmecor';
  update remedios set nome = 'Metronidazol 250 mg', instrucao = 'de 8 em 8 horas, até 10/12'
    where paciente_id = p and excluido_em is null and nome = 'Metronidazol';
  update remedios set instrucao = 'de 12 em 12 horas, até 10/12'
    where paciente_id = p and excluido_em is null and nome = 'Ciprofloxacino 500 mg';

  update horarios set hora = '23:55'
    where paciente_id = p and excluido_em is null and hora = '00:00'
    returning id into strict b_noite;

  -- Os cadastros só da meia-noite (08 a 11/12) saem; o bloco 23:55 entra nos cadastros de 07 a 10/12.
  delete from doses d using remedios r
    where r.id = d.remedio_id and r.paciente_id = p and d.status = 'pendente'
      and r.excluido_em is null and r.inicio = '2026-12-08' and r.nome in ('Ciprofloxacino 500 mg', 'Metronidazol 250 mg');
  update remedios set excluido_em = now()
    where paciente_id = p and excluido_em is null and inicio = '2026-12-08'
      and nome in ('Ciprofloxacino 500 mg', 'Metronidazol 250 mg');
  delete from remedio_horarios rh using remedios r
    where r.id = rh.remedio_id and r.paciente_id = p and r.excluido_em is not null and rh.horario_id = b_noite;
  insert into remedio_horarios (remedio_id, horario_id)
    select id, b_noite from remedios
    where paciente_id = p and excluido_em is null and inicio = '2026-12-07'
      and nome in ('Ciprofloxacino 500 mg', 'Metronidazol 250 mg')
  on conflict do nothing;

  perform gerar_doses(p, v_dia, hora_local((select x from pacientes x where x.id = p)));

  raise notice 'Bloco da noite às 23:55; doses pendentes hoje: %',
    (select count(*) from doses where paciente_id = p and dia = v_dia and status = 'pendente');
end $$;
