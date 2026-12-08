-- Systen Conti (adesivo): troca às terças e sábados, no bloco das 09:00 (Café da manhã).
-- Hoje (08/12, terça) o bloco das 09:00 já tinha passado quando isto rodou: não gera dose hoje.
do $$
declare v uuid;
begin
  update remedios set ativo = true, dias_semana = '{2,6}', instrucao = 'trocar às terças e sábados'
  where excluido_em is null and nome = 'Systen Conti (adesivo)'
    and paciente_id = (select id from pacientes where usuario = 'sheila' or nome = 'Mãe')
  returning id into strict v;
  perform aplicar_mudanca_remedio(v);
end $$;
