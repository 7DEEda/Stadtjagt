-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_backup_now(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '30s'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  if not exists (select 1 from participants) then
    raise exception 'Es ist noch niemand angemeldet, es gibt nichts zu sichern.' using errcode = 'P0001';
  end if;
  perform sicherung_anlegen('von Hand', false, true, true);
  return admin_backups(p_pin);
end $function$;
revoke all on function public.admin_backup_now(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_backup_now(p_pin text) to anon, authenticated;
