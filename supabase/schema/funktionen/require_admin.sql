-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.require_admin(p_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then
    raise exception '%', current_setting('sj.admin_fehler', true) using errcode = 'P0001';
  end if;
end $function$;
revoke all on function public.require_admin(p_pin text) from public, anon, authenticated;
