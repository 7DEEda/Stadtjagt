-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.sicherung_daten(p_spur boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('projekt', 'stadtjagd', 'version', 1, 'erstellt', now(),
    -- ohne admin_pin: die Sicherung geht auch als Datei raus
    'spiel', (select jsonb_build_object('status', status, 'started_at', started_at, 'finished_at', finished_at,
        'winner_team_id', winner_team_id, 'test_mode', test_mode, 'duration_min', duration_min, 'prize_count', prize_count,
        'start_groups', start_groups, 'start_gap_min', start_gap_min) from game_state where id = 1),
    'personen', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'token', token, 'team_id', team_id) order by name) from participants), '[]'),
    'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from teams t), '[]'),
    'fortschritt', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('route', s.route, 'position', s.position))
        from progress p join stations_alle s on s.id = p.station_id), '[]'),
    'ziele', coalesce((select jsonb_agg(to_jsonb(f)) from finishes f), '[]'))
    || case when p_spur then jsonb_build_object('spur', coalesce((select jsonb_object_agg(team_id, punkte) from (
        select team_id, jsonb_agg(jsonb_build_array(lat, lng, accuracy_m, recorded_at) order by recorded_at) as punkte
        from position_log group by team_id) x), '{}')) else '{}' end;
$function$;
revoke all on function public.sicherung_daten(p_spur boolean) from public, anon, authenticated;
