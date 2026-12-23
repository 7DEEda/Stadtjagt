-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_restore(p_pin text, p_id bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '50s'
AS $function$
declare v jsonb;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select daten into v from sicherungen where id = p_id;
  if v is null then raise exception 'Diese Sicherung gibt es nicht mehr.' using errcode = 'P0001'; end if;
  perform sicherung_einspielen(v);
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_restore(p_pin text, p_id bigint) from public, anon, authenticated;
grant execute on function public.admin_restore(p_pin text, p_id bigint) to anon, authenticated;
