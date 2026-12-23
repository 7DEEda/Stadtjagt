-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_delete_photos(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  delete from sicherung_fotos where true;
  delete from station_photos where true;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_delete_photos(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_delete_photos(p_pin text) to public, anon, authenticated;
