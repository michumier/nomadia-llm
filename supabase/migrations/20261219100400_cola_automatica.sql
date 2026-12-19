-- Estado de la cola y reintento automático sin nadie mirando.
-- pg_cron despierta cada 5 min; si hay trabajo vencido, pg_net llama a /api/cola con un secreto.
-- La URL y el secreto viven en Vault, nunca aquí. Si no existen, la tarea no hace nada.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Cifras para el progreso en directo. `disponibles` es lo que reclamar_tickets podría coger ahora;
-- los 150 s de reserva caducada son los mismos que allí.
create function public.estado_cola()
returns table (
  total integer, clasificados integer, pendientes integer, procesando integer,
  fallidos integer, reintento_programado integer, disponibles integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*)::integer,
    (count(*) filter (where t.classification = 'clasificado'))::integer,
    (count(*) filter (where t.classification = 'pendiente'))::integer,
    (count(*) filter (where t.classification = 'procesando'))::integer,
    (count(*) filter (where t.classification = 'fallido'))::integer,
    (count(*) filter (where t.classification = 'fallido' and t.next_attempt_at is not null))::integer,
    (count(*) filter (where
      t.classification = 'pendiente'
      or (t.classification = 'fallido' and t.next_attempt_at <= now())
      or (t.classification = 'procesando' and t.claimed_at < now() - interval '150 seconds')))::integer
  from public.tickets t;
$$;

-- Guarda (o actualiza) la URL de /api/cola y su secreto en Vault. Lo llama `npm run cola:configurar`.
create function public.configurar_cola_automatica(p_url text, p_secreto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if btrim(coalesce(p_url, '')) = '' or btrim(coalesce(p_secreto, '')) = '' then
    raise exception 'datos_vacios' using errcode = '22023';
  end if;

  select s.id into v_id from vault.secrets s where s.name = 'cola_url';
  if found then
    perform vault.update_secret(v_id, p_url);
  else
    perform vault.create_secret(p_url, 'cola_url', 'URL de /api/cola');
  end if;

  select s.id into v_id from vault.secrets s where s.name = 'cola_secreto';
  if found then
    perform vault.update_secret(v_id, p_secreto);
  else
    perform vault.create_secret(p_secreto, 'cola_secreto', 'Secreto de /api/cola');
  end if;
end;
$$;

-- Despierta la cola si hay algo que hacer: pendientes de hace más de 3 min (quizá se cerró la página),
-- fallidos con el reintento vencido o reservas caducadas. Sin secretos o sin trabajo, no hace nada.
create function privado.despertar_cola()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secreto text;
begin
  select d.decrypted_secret into v_url from vault.decrypted_secrets d where d.name = 'cola_url';
  select d.decrypted_secret into v_secreto from vault.decrypted_secrets d where d.name = 'cola_secreto';
  if v_url is null or v_secreto is null then
    return;
  end if;

  if not exists (
    select 1 from public.tickets t
    where (t.classification = 'pendiente' and t.created_at < now() - interval '3 minutes')
       or (t.classification = 'fallido' and t.next_attempt_at <= now())
       or (t.classification = 'procesando' and t.claimed_at < now() - interval '150 seconds')
  ) then
    return;
  end if;

  -- El plazo cubre lo que dura la función (120 s): pg_net no necesita la respuesta, pero no debe cortar antes
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto),
    body := '{}'::jsonb,
    timeout_milliseconds := 125000
  );
end;
$$;

revoke all on function public.estado_cola() from public, anon, authenticated, service_role;
revoke all on function public.configurar_cola_automatica(text, text) from public, anon, authenticated, service_role;
revoke all on function privado.despertar_cola() from public, anon, authenticated, service_role;
grant execute on function public.estado_cola() to service_role;
grant execute on function public.configurar_cola_automatica(text, text) to service_role;

-- cron.schedule con nombre sustituye la tarea si ya existía
select cron.schedule('despertar-cola', '*/5 * * * *', 'select privado.despertar_cola()');
