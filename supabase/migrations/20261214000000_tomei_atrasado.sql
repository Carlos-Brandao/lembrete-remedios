-- "Tomei atrasado": ela marca um remédio de um bloco que já passou e ficou como "não tomado"
-- (esquecida). Só doses de hoje, uma a uma. A hora em que marcou fica em tomada_em.
create function tomei_atrasado(p_token uuid, p_dose uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pac pacientes;
begin
  pac := paciente_do_token(p_token);
  if pac.id is null then raise exception 'token inválido'; end if;
  update doses set status = 'tomada', tomada_em = now(), origem = 'app'
  where id = p_dose and paciente_id = pac.id and status = 'esquecida' and dia = dia_local(pac);
  if not found then raise exception 'dose não encontrada ou já registrada'; end if;
end $$;
revoke all on function tomei_atrasado(uuid, uuid) from public;
grant execute on function tomei_atrasado(uuid, uuid) to anon, authenticated;
