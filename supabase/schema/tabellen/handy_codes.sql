-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

create table public.handy_codes (
  code text not null,
  participant_id uuid not null,
  gilt_bis timestamp with time zone not null,
  benutzt text,
  constraint handy_codes_participant_id_fkey FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  constraint handy_codes_pkey PRIMARY KEY (code)
);

CREATE UNIQUE INDEX handy_codes_participant ON public.handy_codes USING btree (participant_id);

alter table public.handy_codes enable row level security;

revoke all on table public.handy_codes from anon, authenticated;
