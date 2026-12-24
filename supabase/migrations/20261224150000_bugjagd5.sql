-- Bugjagd vom 24.12.2026, SPIEL.md §32. Mehrfach ausführbar, ändert keine Tabelle und löscht beim Einspielen nichts.
-- Probelauf: tools/pruefstand/bugjagd5_db.mjs (PGlite). Die App läuft auch ohne diese Migration weiter.
--
-- 1. Löschdatum der Gruppenfotos: "heute" zählt fest in UTC statt nach der Zeitzone der Sitzung (current_date). Es bleibt beim
--    bisherigen Zeitpunkt: am gewählten Tag ab 1 Uhr (Winterzeit) bzw. 2 Uhr (Sommerzeit) Prager Zeit.
--    team_state, admin_state und sicherung_takt sind sonst unverändert.
-- 2. admin_start: die Warnung nennt die Siegerehrung statt des Abendessens.
-- 3. Neu: team_selfie_nachreichen. Hat die Leitung gewechselt, bevor ein Foto durch war, reicht das alte Leitungs-Handy es mit
--    seinem Geräte-Schlüssel nach. Prüfungen wie team_selfie, ersetzt aber nie ein vorhandenes Foto und gibt den Team-Code nicht heraus.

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

CREATE OR REPLACE FUNCTION public.sicherung_takt()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from sicherungen where erstellt < now() - interval '7 days';
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  delete from sicherung_fotos where gesichert < now() - interval '7 days'
    or (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'UTC')::date;
  if (select status from game_state where id = 1) = 'running'
     and not exists (select 1 from sicherungen where automatisch and erstellt > now() - interval '4 minutes 30 seconds')
     and pg_try_advisory_xact_lock(20261223) then
    perform sicherung_anlegen('von selbst', true, false);
  end if;
end $function$;
revoke all on function public.sicherung_takt() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_start(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_missing text; g game_state; v_warn text[] := array[]::text[];
        v_heute date := (now() at time zone 'Europe/Prague')::date;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into g from game_state where id = 1;
  if g.status <> 'drawn' then
    raise exception 'Starten geht nur, wenn Teams ausgelost sind und das Spiel noch nicht läuft.'
      using errcode='P0001';
  end if;
  if not exists (select 1 from teams) then
    raise exception 'Erst Teams auslosen.' using errcode='P0001';
  end if;
  select string_agg(position::text, ', ' order by position) into v_missing
    from stations where lat is null or lng is null;
  if g.test_mode then
    v_warn := array_append(v_warn, 'Der Testmodus ist an: Entfernung und Antworten werden nicht geprüft. Vor dem Event ausschalten.');
  end if;
  -- Fund 7: ein altes Löschdatum (etwa aus einer Probe) löscht jedes Gruppenfoto gleich nach dem Hochladen
  if g.selfie_on and g.photos_delete_on is not null and g.photos_delete_on <= v_heute then
    v_warn := array_append(v_warn, 'Das Löschdatum der Gruppenfotos (' || to_char(g.photos_delete_on, 'DD.MM.YYYY')
      || ') ist erreicht: Fotos werden nicht gespeichert. Im Reiter Fotos ein Datum nach der Siegerehrung wählen.');
  end if;
  if v_missing is not null then
    v_warn := array_append(v_warn, 'Station(en) ' || v_missing || ' haben keine Koordinaten.');
  end if;
  delete from finishes where true;
  update game_state set status = 'running', started_at = now(),
    finished_at = null, winner_team_id = null where id = 1;
  -- Startgruppen: ab jetzt bekommt jedes Team sein eigenes "Los"
  update teams set started_at = null where true;
  return json_build_object('warning',
    case when cardinality(v_warn) = 0 then null else 'Achtung: ' || array_to_string(v_warn, ' ') end,
    'state', admin_state(p_pin));
end $function$;
revoke all on function public.admin_start(p_pin text) from public, anon, authenticated;
grant execute on function public.admin_start(p_pin text) to public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.team_selfie_nachreichen(p_token text, p_position integer, p_photo text, p_thumb text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v participants; s stations; pr progress; v_photo bytea; v_thumb bytea;
begin
  if coalesce(p_token, '') = '' then raise exception 'Unbekanntes Gerät.' using errcode='P0001'; end if;
  select * into v from participants where token = p_token;
  if not found then raise exception 'Unbekanntes Gerät.' using errcode='P0001'; end if;
  if v.team_id is null then raise exception 'Für dieses Handy gibt es kein Team.' using errcode='P0001'; end if;
  if not (select selfie_on from game_state where id = 1) then
    raise exception 'Gruppenfotos sind ausgeschaltet.' using errcode='P0001';
  end if;
  if (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'Europe/Prague')::date then
    raise exception 'Das Löschdatum der Fotos ist erreicht.' using errcode='P0001';
  end if;
  select * into s from stations where position = p_position;
  if not found then raise exception 'Diese Station gibt es nicht.' using errcode='P0001'; end if;
  select * into pr from progress where team_id = v.team_id and station_id = s.id for update;
  if not found or pr.solved_at is null then
    raise exception 'Erst das Rätsel lösen, dann das Foto.' using errcode='P0001';
  end if;
  begin
    v_photo := decode(p_photo, 'base64'); v_thumb := decode(p_thumb, 'base64');
  exception when others then
    raise exception 'Das Foto ist beschädigt angekommen.' using errcode='P0001';
  end;
  if v_photo is null or v_thumb is null
     or substring(v_photo from 1 for 3) <> '\xffd8ff'::bytea
     or substring(v_thumb from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'Das ist kein JPEG-Foto.' using errcode='P0001';
  end if;
  if octet_length(v_photo) > 716800 or octet_length(v_thumb) > 61440 then
    raise exception 'Das Foto ist zu groß.' using errcode='P0001';
  end if;
  insert into station_photos (team_id, station_id, photo, thumb) values (v.team_id, s.id, v_photo, v_thumb)
    on conflict (team_id, station_id) do nothing;
  update progress set selfie_at = coalesce(selfie_at, now()) where team_id = v.team_id and station_id = s.id;
  return json_build_object('ok', true);
end $function$;
revoke all on function public.team_selfie_nachreichen(p_token text, p_position integer, p_photo text, p_thumb text) from public, anon, authenticated;
grant execute on function public.team_selfie_nachreichen(p_token text, p_position integer, p_photo text, p_thumb text) to public, anon, authenticated;
