-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_backup_file(p_pin text, p_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '30s'
AS $function$
declare v jsonb;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  if p_id is null then v := sicherung_daten(true);
  else select daten into v from sicherungen where id = p_id; end if;
  if v is null then raise exception 'Diese Sicherung gibt es nicht mehr.' using errcode = 'P0001'; end if;
  return v::json;
end $function$;
revoke all on function public.admin_backup_file(p_pin text, p_id bigint) from public, anon, authenticated;
grant execute on function public.admin_backup_file(p_pin text, p_id bigint) to anon, authenticated;
