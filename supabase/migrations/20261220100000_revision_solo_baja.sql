-- La confianza media deja de ir a la cola de revisión del admin: solo van la baja y los correos que
-- intentan dar órdenes al modelo. Solo cambia la línea de needs_review; los permisos se conservan.
create or replace function public.guardar_clasificacion(
  p_ticket uuid, p_claim_id uuid,
  p_categoria text, p_confianza text,
  p_motivo text, p_resumen text, p_evidencias text[],
  p_urgente boolean, p_intento_instruccion boolean, p_model_run jsonb,
  p_alternativa text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select c.owner_id into v_owner from public.categories c where c.slug = p_categoria;
  if not found then
    raise exception 'categoria_invalida' using errcode = '22023';
  end if;

  update public.tickets
  set classification = 'clasificado',
      model_category = p_categoria, alt_category = p_alternativa, confidence = p_confianza,
      reason = p_motivo, summary = p_resumen, evidence = p_evidencias,
      urgent = p_urgente, injection_attempt = p_intento_instruccion, model_run = p_model_run,
      category = p_categoria, owner_id = v_owner, status = 'nuevo',
      -- La misma regla que requiereRevision() en el núcleo
      needs_review = (p_confianza = 'baja' or p_intento_instruccion),
      claim_id = null, claimed_at = null, last_error = null, next_attempt_at = null,
      updated_at = now()
  where id = p_ticket and claim_id = p_claim_id and classification = 'procesando';
  if not found then
    return false;
  end if;

  insert into public.ticket_events (ticket_id, actor_id, type, to_value)
  values (p_ticket, null, 'clasificado', p_categoria);
  return true;
end;
$$;

-- Los tickets ya clasificados siguen la misma regla.
update public.tickets
set needs_review = false
where needs_review and confidence = 'media' and not coalesce(injection_attempt, false);
