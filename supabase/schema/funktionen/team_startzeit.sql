-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.team_startzeit(p_team uuid)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when g.start_groups = 1 then g.started_at else t.started_at end
    from game_state g, teams t where g.id = 1 and t.id = p_team;
$function$;
revoke all on function public.team_startzeit(p_team uuid) from public, anon, authenticated;
