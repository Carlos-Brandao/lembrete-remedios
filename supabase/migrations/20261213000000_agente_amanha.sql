-- Prévia de amanhã para o agente (GET /amanha): os blocos e remédios que o cadastro manda para
-- o dia seguinte, sem criar doses (as doses do dia só nascem no próprio dia, em gerar_dia).
-- O OpenBot usa para agendar os alarmes de amanhã no Lembretes e não depender do Mac acordado.
create function agente_amanha(p_paciente uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pac pacientes; v_dia date;
begin
  select * into pac from pacientes where id = p_paciente;
  v_dia := dia_local(pac) + 1;
  return jsonb_build_object(
    'dia', v_dia,
    'blocos', coalesce((
      select jsonb_agg(jsonb_build_object('bloco', x.nome, 'hora', to_char(x.hora, 'HH24:MI'), 'remedios', x.remedios)
             order by x.hora)
      from (
        select h.nome, h.hora,
               jsonb_agg(jsonb_build_object('nome', r.nome, 'dose', r.dose, 'instrucao', r.instrucao) order by r.nome) remedios
        from horarios h
        join remedio_horarios rh on rh.horario_id = h.id
        join remedios r on r.id = rh.remedio_id
        where h.paciente_id = pac.id and h.excluido_em is null
          and r.ativo and r.excluido_em is null
          and v_dia >= r.inicio and (r.fim is null or v_dia <= r.fim)
          and (r.dias_semana is null or extract(dow from v_dia)::smallint = any (r.dias_semana))
        group by h.id, h.nome, h.hora
      ) x
    ), '[]'::jsonb));
end $$;
revoke all on function agente_amanha(uuid) from public, anon, authenticated;
grant execute on function agente_amanha(uuid) to service_role;
