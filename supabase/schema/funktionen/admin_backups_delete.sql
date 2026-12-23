-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_backups_delete(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  delete from sicherungen where true;
  delete from sicherung_fotos where true;
  return json_build_object('fotos', 0, 'liste', '[]'::json);   -- nicht admin_backups: das legte im Spiel gleich einen neuen Stand an
end $function$;
revoke all on function public.admin_backups_delete(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_backups_delete(p_pin text) to anon, authenticated;
