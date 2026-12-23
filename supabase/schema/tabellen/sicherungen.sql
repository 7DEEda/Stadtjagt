-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

create table public.sicherungen (
  id bigint generated always as identity not null,
  erstellt timestamp with time zone default now() not null,
  grund text not null,
  automatisch boolean default false not null,
  info jsonb not null,
  daten jsonb not null,
  constraint sicherungen_pkey PRIMARY KEY (id)
);

alter table public.sicherungen enable row level security;

revoke all on table public.sicherungen from anon, authenticated;
