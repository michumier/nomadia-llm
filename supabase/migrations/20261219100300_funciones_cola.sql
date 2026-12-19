-- Funciones del servidor (clave secreta): importar, clasificar, reintentar, reiniciar.
-- Solo las ejecuta service_role. En estas, el admin se pasa como dato porque el servidor
-- ya comprobó su sesión antes de llamar.

-- Importación ---------------------------------------------------------------------------------

-- p_lista: [{id, from_name, from_email, subject, body, received_at}]. El servidor ya validó cada correo.
-- Devuelve una fila por correo: nuevo, repetido (mismo contenido) o distinto (mismo id, otro contenido).
-- Lo distinto no se sobrescribe: se conserva lo guardado.
create function public.importar_correos(p_lista jsonb)
returns table (id_externo text, resultado text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_nuevo uuid;
  v_existente public.tickets%rowtype;
begin
  if jsonb_typeof(p_lista) <> 'array' then
    raise exception 'lista_invalida' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_lista) loop
    v_nuevo := null;
    insert into public.tickets (external_id, source, from_name, from_email, subject, body, received_at)
    values (
      v_item ->> 'id', 'email', v_item ->> 'from_name', v_item ->> 'from_email',
      v_item ->> 'subject', v_item ->> 'body', (v_item ->> 'received_at')::timestamptz
    )
    on conflict (external_id) do nothing
    returning id into v_nuevo;

    id_externo := v_item ->> 'id';
    if v_nuevo is not null then
      -- Sin actor: lo creó la importación, no una persona
      insert into public.ticket_events (ticket_id, actor_id, type) values (v_nuevo, null, 'creado');
      resultado := 'nuevo';
    else
      select * into v_existente from public.tickets t where t.external_id = v_item ->> 'id';
      if v_existente.from_name = v_item ->> 'from_name'
         and v_existente.from_email = v_item ->> 'from_email'
         and v_existente.subject = v_item ->> 'subject'
         and v_existente.body = v_item ->> 'body'
         and v_existente.received_at = (v_item ->> 'received_at')::timestamptz then
        resultado := 'repetido';
      else
        resultado := 'distinto';
      end if;
    end if;
    return next;
  end loop;
end;
$$;

-- El tope por minuto se cuenta en la base para que valga con varias pestañas o funciones a la vez.
create function public.crear_ticket_manual(
  p_from_name text, p_from_email text, p_subject text, p_body text,
  p_admin uuid, p_tope_por_minuto integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = p_admin and p.role = 'admin') then
    raise exception 'solo_admin' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('crear_ticket_manual'));
  if (select count(*) from public.tickets t
      where t.source = 'manual' and t.created_at > now() - interval '1 minute') >= p_tope_por_minuto then
    raise exception 'demasiadas_altas' using errcode = 'P0001';
  end if;

  insert into public.tickets (source, from_name, from_email, subject, body, received_at)
  values ('manual', p_from_name, p_from_email, p_subject, p_body, now())
  returning id into v_id;

  insert into public.ticket_events (ticket_id, actor_id, type)
  values (v_id, p_admin, 'creado');
  return v_id;
end;
$$;

-- Cola -----------------------------------------------------------------------------------------

-- Reserva hasta p_cuantos tickets. Coge «pendiente» y «fallido» con el reintento vencido.
-- Antes, las reservas caducadas (150 s: más que la función más larga, así nunca caduca una viva)
-- pasan a «fallido» como cualquier otro fallo, con su ronda y su siguiente intento programado.
-- Con p_ticket (botón Reintentar) coge ese ticket aunque el reintento no haya vencido y empieza un ciclo
-- nuevo: intentos a cero y otras 24 h de reintentos automáticos.
-- skip locked: dos pestañas a la vez se llevan tickets distintos.
create function public.reclamar_tickets(p_cuantos integer, p_ticket uuid default null)
returns table (
  id uuid, claim_id uuid, from_name text, from_email text, subject text, body text,
  received_at timestamptz, attempts integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_claim uuid := gen_random_uuid();
  v_caducado uuid;
begin
  for v_caducado in
    select t.id from public.tickets t
    where t.classification = 'procesando' and t.claimed_at < now() - interval '150 seconds'
    for update skip locked
  loop
    perform privado.registrar_fallo(v_caducado, 'La clasificación se cortó');
  end loop;

  return query
  with elegidos as (
    select t.id from public.tickets t
    where (p_ticket is null or t.id = p_ticket)
      and (
        t.classification = 'pendiente'
        or (t.classification = 'fallido'
            and (p_ticket is not null or t.next_attempt_at <= now()))
      )
    order by t.received_at, t.id
    limit greatest(p_cuantos, 0)
    for update skip locked
  )
  update public.tickets t
  set classification = 'procesando', claim_id = v_claim, claimed_at = now(), updated_at = now(),
      attempts = case when p_ticket is null then t.attempts else 0 end,
      first_failed_at = case when p_ticket is null then t.first_failed_at else null end,
      next_attempt_at = null
  from elegidos e
  where t.id = e.id
  returning t.id, t.claim_id, t.from_name, t.from_email, t.subject, t.body, t.received_at, t.attempts;
end;
$$;

-- Cierra un ticket reservado con una respuesta válida. Si el claim_id ya no coincide (la reserva caducó
-- y otro lote lo recogió), no hace nada: la respuesta tardía se ignora. El responsable sale de
-- categories, no de lo que diga el modelo.
create function public.guardar_clasificacion(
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
      needs_review = (p_confianza <> 'alta' or p_intento_instruccion),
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

-- Un fallo técnico (llamada o esquema) deja el ticket «fallido» y programa la siguiente ronda:
-- 5 min, 15 min y después cada hora. A las 24 h del primer fallo deja de insistir y queda el botón.
-- Del contenido de la respuesta inválida solo se guarda el error.
-- La lógica vive aquí, en un solo sitio: la usan marcar_fallido y la limpieza de reservas caducadas.
-- El ticket debe llegar ya bloqueado por quien llama.
create function privado.registrar_fallo(p_ticket uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tickets%rowtype;
  v_intentos integer;
  v_primero timestamptz;
  v_siguiente timestamptz;
begin
  select * into v_t from public.tickets t where t.id = p_ticket;

  v_intentos := v_t.attempts + 1;
  v_primero := coalesce(v_t.first_failed_at, now());
  v_siguiente := now() + case v_intentos
    when 1 then interval '5 minutes'
    when 2 then interval '15 minutes'
    else interval '1 hour' end;
  if v_siguiente >= v_primero + interval '24 hours' then
    v_siguiente := null;
  end if;

  update public.tickets
  set classification = 'fallido', last_error = left(coalesce(p_error, 'error desconocido'), 500),
      attempts = v_intentos, first_failed_at = v_primero, next_attempt_at = v_siguiente,
      claim_id = null, claimed_at = null, updated_at = now()
  where id = p_ticket;
end;
$$;

create function public.marcar_fallido(p_ticket uuid, p_claim_id uuid, p_error text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.tickets t
  where t.id = p_ticket and t.claim_id = p_claim_id and t.classification = 'procesando'
  for update;
  if not found then
    return false;
  end if;
  perform privado.registrar_fallo(p_ticket, p_error);
  return true;
end;
$$;

-- Turnos -------------------------------------------------------------------------------------------

-- Devuelve 0 si la llamada al LLM puede salir ya, o los segundos que toca esperar.
-- Con el bloqueo nunca hay más filas que el límite, así que la más antigua es la primera en liberar hueco.
-- (Si se baja el límite con filas de sobra, avisa de una espera algo corta; quien llama vuelve a pedir turno.)
-- El bloqueo de asesor serializa el recuento y la inserción: dos funciones a la vez no se cuelan.
create function public.pedir_turno(p_limite integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
  v_libera timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('pedir_turno'));
  delete from public.llm_turns where created_at < now() - interval '1 minute';
  select count(*) into v_n from public.llm_turns;
  if v_n >= p_limite then
    select min(lt.created_at) into v_libera from public.llm_turns lt;
    return greatest(1, ceil(extract(epoch from (v_libera + interval '1 minute' - now())))::integer);
  end if;
  insert into public.llm_turns default values;
  return 0;
end;
$$;

-- Demo ---------------------------------------------------------------------------------------------

-- Borra lo importado e inserta la lista, todo o nada: si algo falla, no se pierde nada.
-- Las altas manuales se conservan salvo que p_borrar_manuales sea true.
-- Una lista vacía se rechaza: reiniciar sin nada que importar solo borraría.
-- Devuelve lo mismo que importar_correos.
create function public.reiniciar_demo(p_lista jsonb, p_borrar_manuales boolean default false)
returns table (id_externo text, resultado text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_lista) <> 'array' or jsonb_array_length(p_lista) = 0 then
    raise exception 'lista_vacia' using errcode = '22023';
  end if;
  delete from public.tickets where source = 'email' or p_borrar_manuales;
  return query select * from public.importar_correos(p_lista);
end;
$$;

-- Crea o actualiza perfiles y categorías para `npm run demo:preparar`, igual en local y en producción.
-- p_perfiles: [{id, full_name, role, job_title}] · p_categorias: [{slug, name, owner_id}]
-- Cambiar el responsable de una categoría vale para lo que se asigne desde entonces.
create function public.preparar_demo(p_perfiles jsonb, p_categorias jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role, job_title)
  select (x ->> 'id')::uuid, x ->> 'full_name', x ->> 'role', x ->> 'job_title'
  from jsonb_array_elements(p_perfiles) x
  on conflict (id) do update
    set full_name = excluded.full_name, role = excluded.role, job_title = excluded.job_title;

  insert into public.categories (slug, name, owner_id)
  select x ->> 'slug', x ->> 'name', (x ->> 'owner_id')::uuid
  from jsonb_array_elements(p_categorias) x
  on conflict (slug) do update set name = excluded.name, owner_id = excluded.owner_id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.importar_correos(jsonb)',
    'public.crear_ticket_manual(text, text, text, text, uuid, integer)',
    'public.reclamar_tickets(integer, uuid)',
    'public.guardar_clasificacion(uuid, uuid, text, text, text, text, text[], boolean, boolean, jsonb, text)',
    'public.marcar_fallido(uuid, uuid, text)',
    'public.pedir_turno(integer)',
    'public.reiniciar_demo(jsonb, boolean)',
    'public.preparar_demo(jsonb, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

revoke all on function privado.registrar_fallo(uuid, text) from public, anon, authenticated, service_role;
