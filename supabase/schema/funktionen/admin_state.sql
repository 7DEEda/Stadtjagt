-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_state(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  perform sicherung_takt();   -- Vorfälle 23.12.: im Spiel alle 5 Minuten eine Sicherung
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  return (select json_build_object(
    'background', g.background, 'status', g.status, 'startedAt', g.started_at, 'finishedAt', g.finished_at,
    'durationMin', g.duration_min,
    'endsAt', (select max(team_startzeit(t.id)) from teams t) + make_interval(mins => g.duration_min),   -- Startgruppen: bis das letzte Team fertig sein muss
    'startGroups', g.start_groups, 'startGapMin', g.start_gap_min, 'startPlanBase', startplan_basis(),
    'caseHint', g.case_hint,
    'pinKurz', length(g.admin_pin) < 12, 'sicherungAt', (select max(erstellt) from sicherungen),
    'winnerTeamId', g.winner_team_id,
    'prizeCount', g.prize_count,
    'testMode', g.test_mode,
    'selfieOn', g.selfie_on,
    'photosDeleteOn', g.photos_delete_on,
    'photoCount', (select count(*) from station_photos),
    'participants', coalesce((select json_agg(to_json(x)) from (
        select p.id, p.name, p.team_id as "teamId",
               (select t.name from teams t where t.id = p.team_id) as "teamName",
               (p.token is not null) as "hatHandy", 
               (select bool_or(c.benutzt is not null) from handy_codes c where c.participant_id = p.id) as "codeBenutzt"
        from participants p order by p.name) x), '[]'::json),
    'stations', coalesce((select json_agg(to_json(s2)) from (
        select s.id, s.position, s.name, s.lat, s.lng, s.radius_m as "radiusM",
               s.location_hint as "locationHint", s.riddle, s.answer, s.digit, s.tip,
               s.reveal_start_m as "revealStartM", s.reveal_clear_m as "revealClearM", s.route
        from stations_alle s where s.route = 'echt' order by s.position) s2), '[]'::json),
    'testStation', (select to_json(s3) from (
        select s.id, s.position, s.name, s.lat, s.lng, s.radius_m as "radiusM",
               s.location_hint as "locationHint", s.riddle, s.answer, s.digit, s.tip,
               s.reveal_start_m as "revealStartM", s.reveal_clear_m as "revealClearM", s.route
        from stations_alle s where s.route = 'test' order by s.position limit 1) s3),
    'route', aktive_route(),
    'start', json_build_object('name', g.start_name, 'lat', g.start_lat, 'lng', g.start_lng),
    'testStart', json_build_object('name', g.test_start_name, 'lat', g.test_start_lat, 'lng', g.test_start_lng),
    'aktiveStationen', coalesce((select json_agg(to_json(s4)) from (
        select s.id, s.position, s.name, s.lat, s.lng, s.radius_m as "radiusM"
        from stations s order by s.position) s4), '[]'::json),
    'caseCode', (select string_agg(s.digit::text, '' order by s.position) from stations s)
                || ((select coalesce(sum(digit),0) from stations) % 10)::text,
    'teams', coalesce((select json_agg(to_json(y)) from (
        select t.id, t.name, t.code, t.start_group as "startGroup", team_startzeit(t.id) as "startedAt",
          t.leader_participant_id as "leaderId",
          (select p.name from participants p where p.id = t.leader_participant_id) as "leaderName",
          -- Rollen und Akku 29.10.: Akku der Teamleitung, nur bis 10 min Alter (sonst null)
          (select json_build_object('akku', p.akku, 'laedt', p.akku_laedt, 'at', p.akku_at)
             from participants p
             where p.id = t.leader_participant_id and p.akku is not null
               and p.akku_at > now() - interval '10 minutes') as "leaderAkku",
          (select count(*) from participants p where p.team_id = t.id) as "memberCount",
          coalesce((select json_agg(p2.name order by p2.name)
                    from participants p2 where p2.team_id = t.id), '[]'::json) as members,
          (select count(*) from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id and pr.solved_at is not null) as solved,
          (select s.position from stations s
             left join progress pr on pr.station_id = s.id and pr.team_id = t.id
             where pr.solved_at is null order by s.position limit 1) as "currentPosition",
          -- Nachtrag 21: seit wann das Team an seiner aktuellen Station steht (null = noch unterwegs)
          -- und wann es zuletzt eine Station gelöst hat; daraus zeigt der Reiter Teams "an Station 2 seit 14 min"
          (select pr.checked_in_at from stations s
             left join progress pr on pr.station_id = s.id and pr.team_id = t.id
             where pr.solved_at is null order by s.position limit 1) as "checkedInAt",
          (select max(pr.solved_at) from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id) as "lastSolvedAt",
          -- Vorfälle 23.12.: jede Lösungszeit, für "Zeiten ändern"
          coalesce((select json_object_agg(s.position, pr.solved_at) from progress pr join stations s on s.id = pr.station_id
             where pr.team_id = t.id and pr.solved_at is not null), '{}'::json) as "solvedAt",
          (select max(greatest(coalesce(pr.solved_at, to_timestamp(0)),
                               coalesce(pr.checked_in_at, to_timestamp(0))))
             from progress pr where pr.team_id = t.id) as "lastActivity",
          -- Umbau Weiterentwicklung: Fehlversuche und Pause an der aktuellen Station, für "Braucht dich"
          coalesce((select pr.failed_attempts from stations s
             left join progress pr on pr.station_id = s.id and pr.team_id = t.id
             where pr.solved_at is null order by s.position limit 1), 0) as "failedAttempts",
          (select pr.locked_until from stations s
             left join progress pr on pr.station_id = s.id and pr.team_id = t.id
             where pr.solved_at is null order by s.position limit 1) as "lockedUntil",
          (select json_build_object('lat', tp.lat, 'lng', tp.lng,
                                    'accuracy', tp.accuracy_m, 'updatedAt', tp.updated_at, 'kompass', tp.kompass)
             from team_positions tp where tp.team_id = t.id) as position,
          (select f.place from finishes f where f.team_id = t.id) as place,
          (select f.finished_at from finishes f where f.team_id = t.id) as "finishedAt"
        from teams t order by t.name) y), '[]'::json)
  ) from game_state g where g.id = 1);
end $function$;
revoke all on function public.admin_state(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_state(p_pin text) to public, anon, authenticated;
