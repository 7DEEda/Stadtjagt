-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.team_state(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_bremse text; t teams; g game_state; cur stations; row_p progress;
        v_total int; v_solved int; v_sum int; v_all boolean; v_place int; v_done int;
        v_pend stations; v_ersetzbar int; v_start timestamptz;
begin
  v_bremse := team_code_bremse(p_code);
  if v_bremse is not null then return team_code_abgelehnt(v_bremse); end if;
  t := team_by_code(p_code);
  select * into g from game_state where id = 1;
  v_start := team_startzeit(t.id);
  -- Nachtrag 25: fällige Fotos verschwinden beim nächsten Abruf
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  delete from sicherung_fotos where (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  select count(*) into v_total from stations;
  select count(*) into v_solved from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id and pr.solved_at is not null;
  select coalesce(sum(s.digit),0) into v_sum from stations s
    join progress pr on pr.station_id = s.id and pr.team_id = t.id and pr.solved_at is not null;
  -- Nachtrag 25: niedrigste gelöste Station ohne Gruppenfoto. Solange eine offen ist, hält die App
  -- deren Ziffer zurück und zeigt den Selfie-Schritt. Zeitmessung und Rangliste hängen weiter an solved_at.
  if g.selfie_on then
    select s.* into v_pend from stations s
      join progress pr on pr.station_id = s.id and pr.team_id = t.id
      where pr.solved_at is not null and pr.selfie_at is null order by s.position limit 1;
  end if;
  -- Ersetzen darf man das Foto der zuletzt gelösten Station, bis an einer späteren eingecheckt ist
  select max(s.position) into v_ersetzbar from stations s
    join progress pr on pr.station_id = s.id and pr.team_id = t.id where pr.solved_at is not null;
  if exists (select 1 from progress pr join stations s on s.id = pr.station_id
             where pr.team_id = t.id and s.position > v_ersetzbar and pr.checked_in_at is not null) then
    v_ersetzbar := null;
  end if;
  v_all := v_total > 0 and v_solved = v_total and v_pend.id is null;
  cur := current_station(t.id);
  select * into row_p from progress where team_id = t.id and station_id = cur.id;
  select place into v_place from finishes where team_id = t.id;
  select count(*) into v_done from finishes;

  return json_build_object(
    'team', json_build_object('id', t.id, 'name', t.name, 'code', t.code,
      'leaderName', (select p.name from participants p where p.id = t.leader_participant_id),
      'members', coalesce((select json_agg(p2.name order by p2.name)
                           from participants p2 where p2.team_id = t.id), '[]'::json)),
    -- Rollen und Akku 29.10.: je Gerät Anmeldung, Verbindung und Akku (members bleibt unverändert, alte Fassungen lesen es)
    'geraete', coalesce((select json_agg(json_build_object(
        'name', p3.name,
        'angemeldet', p3.token is not null,
        'verbunden', coalesce(p3.gesehen_at > now() - interval '2 minutes', false),
        'akku',  case when p3.akku_at > now() - interval '10 minutes' then p3.akku end,
        'laedt', case when p3.akku_at > now() - interval '10 minutes' then p3.akku_laedt end) order by p3.name)
      from participants p3 where p3.team_id = t.id), '[]'::json),
    'background', g.background,
    -- Startgruppen: bis zum eigenen "Los" gilt das Team als ausgelost, dann laufen seine Zeiten ab dem eigenen Start
    'status', case when g.status = 'running' and v_start is null then 'drawn' else g.status end,
    'startedAt', v_start,
    'startGroup', case when g.start_groups > 1 then t.start_group end,
    'startPlan', case when g.start_groups > 1 and g.status = 'running' and v_start is null
                      then startplan_basis() + make_interval(mins => g.start_gap_min * (t.start_group - 1)) end,
    'durationMin', g.duration_min,
    'endsAt', v_start + make_interval(mins => g.duration_min),
    'totalStations', v_total,
    'solvedCount', v_solved,
    -- Ziffern: nur für gelöste Stationen, die sechste erst wenn alles gelöst ist
    'digits', (select json_agg(d order by pos) from (
        select s.position as pos,
               case when pr.solved_at is not null and (not g.selfie_on or pr.selfie_at is not null)
                    then s.digit else null end as d
        from stations s left join progress pr on pr.station_id = s.id and pr.team_id = t.id
      ) q),
    'finalDigit', case when v_all then v_sum % 10 else null end,
    'station', case when cur.id is null or g.status <> 'running' or v_start is null then null else json_build_object(
        'position', cur.position, 'name', cur.name, 'locationHint', cur.location_hint,
        'lat', cur.lat, 'lng', cur.lng, 'radiusM', cur.radius_m,
        -- Nachtrag 26: ab wann sich der Name auf dem Handy entschlüsselt (null = sofort lesbar)
        'revealStartM', cur.reveal_start_m, 'revealClearM', cur.reveal_clear_m,
        -- Nachtrag 27: Lösung nur aus Ziffern (auch mehrere, mit | getrennt): das Handy zeigt die Zifferntastatur.
        -- Verrät nur, dass eine Zahl gesucht ist, das sagt das Rätsel meist ohnehin.
        'numeric', btrim(cur.answer) ~ '^[0-9]+( *[|] *[0-9]+)*$',
        -- Rätsel erst nach dem Check-in
        'riddle', case when row_p.checked_in_at is not null then cur.riddle else null end,
        -- Tipp: ob es einen gibt und er schon offen wäre, und der Text erst nach dem Aufdecken
        'tipAvailable', btrim(cur.tip) <> '' and row_p.checked_in_at is not null and (g.test_mode or coalesce(row_p.pauses, 0) >= 1),
        'tip', case when row_p.tip_at is not null then cur.tip else null end) end,
    'checkedIn', row_p.checked_in_at is not null,
    'failedAttempts', coalesce(row_p.failed_attempts, 0),
    'lockedUntil', row_p.locked_until,
    'pauses', coalesce(row_p.pauses, 0),
    'allSolved', v_all,
    'caseHint', g.case_hint,
    'place', v_place,
    'prizeCount', g.prize_count,
    'prizesLeft', case when g.start_groups = 1 then greatest(g.prize_count - v_done, 0) else g.prize_count end,
    'winnerTeamId', case when g.start_groups = 1 then g.winner_team_id end,
    'isWinner', coalesce(v_place <= g.prize_count, false),
    'testMode', g.test_mode,
    'selfie', json_build_object(
      'on', g.selfie_on,
      'pending', case when v_pend.id is null then null
                      else json_build_object('position', v_pend.position, 'name', v_pend.name) end,
      'replaceable', case when g.selfie_on then v_ersetzbar else null end,
      'deleteOn', g.photos_delete_on,
      'photos', coalesce((select json_agg(json_build_object('position', s.position, 'takenAt', ph.taken_at)
                                          order by s.position)
                          from station_photos ph join stations s on s.id = ph.station_id
                          where ph.team_id = t.id), '[]'::json))
  );
end $function$;
revoke all on function public.team_state(p_code text) from public, anon, authenticated;
grant execute on function public.team_state(p_code text) to public, anon, authenticated;
