-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_team_start(p_pin text, p_team uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into g from game_state where id = 1 for share;
  if g.status <> 'running' then
    raise exception 'Erst „Spiel starten“, dann die Teams losschicken.' using errcode='P0001';
  end if;
  if g.start_groups = 1 then
    raise exception 'Ohne Startgruppen starten alle Teams mit dem Spiel.' using errcode='P0001';
  end if;
  update teams set started_at = coalesce(started_at, now()) where id = p_team;
  if not found then raise exception 'Dieses Team gibt es nicht.' using errcode='P0001'; end if;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_team_start(p_pin text, p_team uuid) from public, anon, authenticated;
grant execute on function public.admin_team_start(p_pin text, p_team uuid) to public, anon, authenticated;
