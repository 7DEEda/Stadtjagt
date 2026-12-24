-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.sicherung_takt()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from sicherungen where erstellt < now() - interval '7 days';
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  delete from sicherung_fotos where gesichert < now() - interval '7 days'
    or (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  if (select status from game_state where id = 1) = 'running'
     and not exists (select 1 from sicherungen where automatisch and erstellt > now() - interval '4 minutes 30 seconds')
     and pg_try_advisory_xact_lock(20261223) then
    perform sicherung_anlegen('von selbst', true, false);
  end if;
end $function$;
revoke all on function public.sicherung_takt() from public, anon, authenticated;
