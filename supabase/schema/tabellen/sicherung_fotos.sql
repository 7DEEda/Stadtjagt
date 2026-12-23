-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

create table public.sicherung_fotos (
  team_id uuid not null,
  station_id uuid not null,
  photo bytea not null,
  thumb bytea not null,
  taken_at timestamp with time zone not null,
  gesichert timestamp with time zone default now() not null,
  constraint sicherung_fotos_pkey PRIMARY KEY (team_id, station_id)
);

alter table public.sicherung_fotos enable row level security;

revoke all on table public.sicherung_fotos from anon, authenticated;
