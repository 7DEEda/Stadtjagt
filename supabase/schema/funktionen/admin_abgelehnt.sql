-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.admin_abgelehnt()
 RETURNS json
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select team_code_abgelehnt(coalesce(nullif(current_setting('sj.admin_fehler', true), ''), 'Falsche PIN.'));
$function$;
revoke all on function public.admin_abgelehnt() from public, anon, authenticated;
