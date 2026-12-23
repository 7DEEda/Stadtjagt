-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_backups(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  perform sicherung_takt();
  return json_build_object('fotos', (select count(*) from sicherung_fotos),
    'liste', coalesce((select json_agg(json_build_object('id', id, 'at', erstellt, 'grund', grund, 'auto', automatisch,
      'status', info->>'status', 'personen', info->'personen', 'teams', info->'teams', 'geloest', info->'geloest') order by id desc) from sicherungen), '[]'::json));
end $function$;
revoke all on function public.admin_backups(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_backups(p_pin text) to anon, authenticated;
