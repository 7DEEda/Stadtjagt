-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_reset(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '30s'
AS $function$
declare v_status text;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  perform sicherung_anlegen('vor dem Zurücksetzen', false, true, true);
  select status into v_status from game_state where id = 1 for update;
  if v_status = 'registration' then
    raise exception 'Vor dem Auslosen gibt es nichts zurückzusetzen.' using errcode='P0001';
  end if;
  delete from progress where true;
  delete from finishes where true;
  delete from team_positions where true;
  delete from position_log where true;
  update teams set started_at = null where true;   -- Startgruppen: die Gruppe bleibt
  update game_state set status = 'drawn', started_at = null, finished_at = null,
    winner_team_id = null where id = 1;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_reset(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_reset(p_pin text) to public, anon, authenticated;
