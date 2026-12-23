-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_team_start_zurueck(p_pin text, p_team uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state; t teams;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into g from game_state where id = 1 for share;
  select * into t from teams where id = p_team for update;
  if not found then raise exception 'Dieses Team gibt es nicht.' using errcode='P0001'; end if;
  if g.status <> 'running' or g.start_groups = 1 then
    raise exception 'Zurücknehmen geht nur im laufenden Spiel mit Startgruppen.' using errcode='P0001';
  end if;
  if exists (select 1 from progress where team_id = t.id and checked_in_at is not null) then
    raise exception 'Team % hat schon eingecheckt. Der Start bleibt.', t.name using errcode='P0001';
  end if;
  update teams set started_at = null where id = t.id;
  delete from team_positions where team_id = t.id;
  delete from position_log where team_id = t.id;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_team_start_zurueck(p_pin text, p_team uuid) from public, anon, authenticated;
grant execute on function public.admin_team_start_zurueck(p_pin text, p_team uuid) to public, anon, authenticated;
