-- Quién puede leer qué. Nadie tiene permiso de escritura en las tablas.
-- Supabase da permisos por defecto a anon, authenticated y service_role en lo que se crea:
-- se retiran todos explícitamente y se concede solo lo necesario.

revoke all on public.profiles, public.categories, public.tickets, public.ticket_events, public.llm_turns
  from public, anon, authenticated, service_role;
revoke all on sequence public.ticket_events_id_seq, public.llm_turns_id_seq
  from public, anon, authenticated, service_role;

-- Lo que se cree en el futuro tampoco se concede a nadie por defecto: cada migración concede lo suyo.
-- Para las funciones, el permiso por defecto de PUBLIC es global (no por esquema), así que se retira sin «in schema».
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;

-- Funciones auxiliares fuera del esquema expuesto por la API (public), para que nadie las llame por REST
create schema privado;
revoke all on schema privado from public, anon, authenticated, service_role;
grant usage on schema privado to authenticated;
alter default privileges for role postgres in schema privado
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema privado
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema privado
  revoke all on functions from anon, authenticated;

create function privado.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

revoke all on function privado.es_admin() from public, anon, authenticated, service_role;
grant execute on function privado.es_admin() to authenticated;

-- Lectura con sesión; el servidor (clave secreta) solo lee para contar y mostrar el progreso
grant select on public.profiles, public.categories, public.tickets, public.ticket_events to authenticated;
grant select on public.tickets, public.ticket_events, public.categories, public.profiles to service_role;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;
-- Sin políticas ni permisos: invisible para los usuarios
alter table public.llm_turns enable row level security;

create policy profiles_lectura on public.profiles
  for select to authenticated using ((select auth.uid()) is not null);

create policy categories_lectura on public.categories
  for select to authenticated using ((select auth.uid()) is not null);

create policy tickets_lectura on public.tickets
  for select to authenticated
  using (owner_id = (select auth.uid()) or privado.es_admin());

-- El historial se ve si se ve el ticket (la política de tickets se aplica en la subconsulta)
create policy ticket_events_lectura on public.ticket_events
  for select to authenticated
  using (exists (select 1 from public.tickets t where t.id = ticket_events.ticket_id));
