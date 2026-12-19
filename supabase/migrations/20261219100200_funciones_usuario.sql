-- Funciones que llama una persona con sesión. Corren con permisos elevados (security definer),
-- por eso llevan search_path vacío y sacan al usuario de auth.uid(), nunca de un parámetro.
-- La regla, el cambio y el historial van juntos y se leen de arriba abajo; por eso funciones y no triggers.

create function public.mover_ticket(p_ticket uuid, p_de text, p_a text)
returns table (movido boolean, estado text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_yo uuid := (select auth.uid());
  v_actual text;
begin
  if v_yo is null then
    raise exception 'sin_sesion' using errcode = '42501';
  end if;
  -- Con null, «not in» no es verdadero ni falso: se comprueba aparte
  if p_de is null or p_a is null
     or p_de not in ('nuevo', 'en_curso', 'esperando_cliente', 'resuelto')
     or p_a not in ('nuevo', 'en_curso', 'esperando_cliente', 'resuelto')
     or p_de = p_a then
    raise exception 'estado_invalido' using errcode = '22023';
  end if;

  -- Un ticket ajeno responde igual que uno que no existe: no se revela nada
  select t.status into v_actual
  from public.tickets t
  where t.id = p_ticket
    and t.classification = 'clasificado'
    and (t.owner_id = v_yo or privado.es_admin())
  for update;
  if not found then
    raise exception 'no_encontrado' using errcode = 'P0002';
  end if;

  -- Otra persona lo movió antes: no se pisa, se devuelve dónde está ahora
  if v_actual is distinct from p_de then
    return query select false, v_actual;
    return;
  end if;

  update public.tickets set status = p_a, updated_at = now() where id = p_ticket;
  insert into public.ticket_events (ticket_id, actor_id, type, from_value, to_value)
  values (p_ticket, v_yo, 'estado', p_de, p_a);
  return query select true, p_a;
end;
$$;

-- p_de es la categoría que veía el admin al decidir. Si otro admin ya la cambió, no se pisa:
-- devuelve (false, categoría actual), igual que mover_ticket.
create function public.revisar_categoria(p_ticket uuid, p_de text, p_categoria text)
returns table (aplicado boolean, categoria text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yo uuid := (select auth.uid());
  v_ticket public.tickets%rowtype;
  v_nuevo_owner uuid;
begin
  if v_yo is null or not privado.es_admin() then
    raise exception 'solo_admin' using errcode = '42501';
  end if;
  if p_de is null or p_categoria is null then
    raise exception 'categoria_invalida' using errcode = '22023';
  end if;

  select c.owner_id into v_nuevo_owner from public.categories c where c.slug = p_categoria;
  if not found then
    raise exception 'categoria_invalida' using errcode = '22023';
  end if;

  select * into v_ticket from public.tickets t
  where t.id = p_ticket and t.classification = 'clasificado'
  for update;
  if not found then
    raise exception 'no_encontrado' using errcode = 'P0002';
  end if;

  if v_ticket.category is distinct from p_de then
    return query select false, v_ticket.category;
    return;
  end if;

  if v_ticket.category = p_categoria then
    -- Confirmar: el admin está de acuerdo, solo se quita «Revisar». Si ya estaba quitado, no hay nada que apuntar.
    if v_ticket.needs_review then
      update public.tickets set needs_review = false, updated_at = now() where id = p_ticket;
      insert into public.ticket_events (ticket_id, actor_id, type, from_value, to_value)
      values (p_ticket, v_yo, 'categoria_confirmada', p_categoria, p_categoria);
    end if;
    return query select true, p_categoria;
    return;
  end if;

  -- Corregir: cambia categoría y responsable y vuelve a «Nuevo» (el nuevo responsable aún no lo ha visto).
  -- model_category no se toca: queda lo que propuso el modelo.
  update public.tickets
  set category = p_categoria, owner_id = v_nuevo_owner, status = 'nuevo',
      needs_review = false, updated_at = now()
  where id = p_ticket;
  insert into public.ticket_events (ticket_id, actor_id, type, from_value, to_value)
  values (p_ticket, v_yo, 'categoria', v_ticket.category, p_categoria);
  if v_ticket.status <> 'nuevo' then
    insert into public.ticket_events (ticket_id, actor_id, type, from_value, to_value)
    values (p_ticket, v_yo, 'estado', v_ticket.status, 'nuevo');
  end if;
  return query select true, p_categoria;
end;
$$;

revoke all on function public.mover_ticket(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.revisar_categoria(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.mover_ticket(uuid, text, text) to authenticated;
grant execute on function public.revisar_categoria(uuid, text, text) to authenticated;
