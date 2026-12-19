-- Esquema de la mesa de soporte. Las tablas solo se leen: todo cambio pasa
-- por las funciones de las migraciones siguientes.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (btrim(full_name) <> ''),
  role text not null check (role in ('admin', 'responsable')),
  job_title text
);

-- Los cuatro slugs son fijos (el código los repite y un test comprueba que coinciden).
-- owner_id es una sola columna y no admite vacío: así hay exactamente un responsable por categoría.
create table public.categories (
  slug text primary key check (slug in ('reservas', 'facturacion', 'incidencias', 'tecnico')),
  name text not null check (btrim(name) <> ''),
  owner_id uuid not null references public.profiles (id) on delete restrict
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),

  -- El correo, tal como llegó
  external_id text unique check (external_id is null or btrim(external_id) <> ''),
  source text not null check (source in ('email', 'manual')),
  from_name text not null check (btrim(from_name) <> ''),
  from_email text not null check (btrim(from_email) <> ''),
  subject text not null check (btrim(subject) <> ''),
  body text not null check (btrim(body) <> '' and char_length(body) <= 100000),
  received_at timestamptz not null,

  -- La cola de clasificación
  classification text not null default 'pendiente'
    check (classification in ('pendiente', 'procesando', 'clasificado', 'fallido')),
  claim_id uuid,
  claimed_at timestamptz,
  last_error text,
  attempts integer not null default 0 check (attempts >= 0),
  first_failed_at timestamptz,
  next_attempt_at timestamptz,

  -- Lo que propuso el modelo
  model_category text references public.categories (slug),
  alt_category text references public.categories (slug),
  confidence text check (confidence in ('alta', 'media', 'baja')),
  reason text,
  summary text,
  evidence text[],
  urgent boolean,
  injection_attempt boolean,
  model_run jsonb,

  -- El trabajo: lo asigna la base, nunca el modelo
  category text references public.categories (slug),
  owner_id uuid references public.profiles (id),
  status text check (status in ('nuevo', 'en_curso', 'esperando_cliente', 'resuelto')),
  needs_review boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Los manuales no tienen id externo; los importados, sí
  constraint tickets_origen check ((source = 'email') = (external_id is not null)),

  -- Una reserva existe exactamente mientras el ticket está «procesando», y lleva su hora
  constraint tickets_reserva_estado check ((classification = 'procesando') = (claim_id is not null)),
  constraint tickets_reserva_hora check ((claim_id is not null) = (claimed_at is not null)),

  -- Nada a medias: «clasificado» lleva todo; los demás no llevan nada de esto
  constraint tickets_clasificado_completo check (
    case when classification = 'clasificado' then
      model_category is not null and category is not null and confidence is not null
      and reason is not null and summary is not null and evidence is not null
      and urgent is not null and injection_attempt is not null
      and owner_id is not null and status is not null and model_run is not null
    else
      model_category is null and alt_category is null and category is null
      and confidence is null and reason is null and summary is null and evidence is null
      and urgent is null and injection_attempt is null and model_run is null
      and owner_id is null and status is null and needs_review = false
    end
  )
);

create table public.ticket_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  -- Vacío = lo hizo el clasificador
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null check (type in ('creado', 'clasificado', 'estado', 'categoria', 'categoria_confirmada')),
  from_value text,
  to_value text,
  created_at timestamptz not null default now()
);

-- Una fila por llamada al LLM del último minuto; sirve para el tope por minuto de todas las pestañas
create table public.llm_turns (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now()
);

-- Solo los índices que usa una consulta real. external_id ya tiene el suyo por ser único.
-- Cola: reclamar_tickets busca lo no clasificado por orden de llegada
create index tickets_cola_idx on public.tickets (classification, received_at)
  where classification <> 'clasificado';
-- Tablero: los tickets de un responsable por estado (y la política RLS por owner_id)
create index tickets_owner_status_idx on public.tickets (owner_id, status);
-- Historial de un ticket
create index ticket_events_ticket_idx on public.ticket_events (ticket_id, created_at);
