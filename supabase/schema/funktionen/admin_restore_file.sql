-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_restore_file(p_pin text, p_daten jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '50s'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  begin
    perform sicherung_einspielen(p_daten);
  exception
    when raise_exception then raise;
    when others then
      raise exception 'Diese Datei ist beschädigt. Nichts wurde geändert. (%)', sqlerrm using errcode = 'P0001';
  end;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_restore_file(p_pin text, p_daten jsonb) from public, anon, authenticated;
grant execute on function public.admin_restore_file(p_pin text, p_daten jsonb) to anon, authenticated;
