-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.sicherung_anlegen(p_grund text, p_auto boolean DEFAULT false, p_spur boolean DEFAULT true, p_fotos boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from participants) then return; end if;
  insert into sicherungen (grund, automatisch, daten, info)
    values (p_grund, p_auto, sicherung_daten(p_spur), (select jsonb_build_object('status', status,
      'personen', (select count(*) from participants), 'teams', (select count(*) from teams),
      'geloest', (select count(*) from progress where solved_at is not null)) from game_state where id = 1));
  if p_fotos then
    insert into sicherung_fotos (team_id, station_id, photo, thumb, taken_at)
      select team_id, station_id, photo, thumb, taken_at from station_photos
      on conflict (team_id, station_id) do update set photo = excluded.photo, thumb = excluded.thumb,
        taken_at = excluded.taken_at, gesichert = now();
  end if;
  -- die letzten 40 von selbst angelegten (gut 3 Stunden Spiel) und die letzten 30 anderen reichen
  delete from sicherungen where id in (select id from (select id, row_number() over (partition by automatisch order by id desc) as n, automatisch
    from sicherungen) x where n > case when automatisch then 40 else 30 end);
end $function$;
revoke all on function public.sicherung_anlegen(p_grund text, p_auto boolean, p_spur boolean, p_fotos boolean) from public, anon, authenticated;
