-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.sicherung_einspielen(d jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; p participants; v_neu jsonb := '{}'; g jsonb := d->'spiel';
begin
  if d is null or d->>'projekt' is distinct from 'stadtjagd' or d->>'version' is distinct from '1' or g->>'status' is null
     or jsonb_typeof(d->'personen') is distinct from 'array' or jsonb_typeof(d->'teams') is distinct from 'array'
     or jsonb_typeof(d->'fortschritt') is distinct from 'array' then
    raise exception 'Das ist keine Sicherung der Stadtjagd.' using errcode = 'P0001';
  end if;
  perform 1 from game_state where id = 1 for update;
  perform sicherung_anlegen('vor dem Wiederherstellen', false, true, true);

  -- Personen: gleiche id, sonst gleicher Name (gelöscht und neu angemeldet), sonst neu. v_neu: id damals -> id heute
  for r in select * from jsonb_to_recordset(d->'personen') as x(id uuid, name text, token text) loop
    select * into p from participants where id = r.id;
    if not found then select * into p from participants where name_key = norm(r.name); end if;
    if not found then
      insert into participants (id, name, name_key, token)
        values (r.id, r.name, norm(r.name), case when exists (select 1 from participants where token = r.token) then null else r.token end)
        returning * into p;
    elsif p.token is null and r.token is not null then
      update participants set token = r.token where id = p.id and not exists (select 1 from participants where token = r.token);
    end if;
    v_neu := v_neu || jsonb_build_object(r.id::text, p.id);
  end loop;

  -- Standorte zuerst: report_position sperrt in dieser Reihenfolge, sonst drohte eine gegenseitige Blockade
  delete from team_positions q where not exists (select 1 from jsonb_array_elements(d->'teams') x where (x->>'id')::uuid = q.team_id);
  delete from teams t where not exists (select 1 from jsonb_array_elements(d->'teams') x where (x->>'id')::uuid = t.id);
  insert into teams (id, name, code, leader_participant_id, created_at, read_token, start_group, started_at)
    select x.id, x.name, x.code, (v_neu->>x.leader_participant_id::text)::uuid, coalesce(x.created_at, now()), x.read_token,
           coalesce(x.start_group, 1), x.started_at
      from jsonb_populate_recordset(null::teams, d->'teams') x
    on conflict (id) do update set name = excluded.name, code = excluded.code, leader_participant_id = excluded.leader_participant_id,
      read_token = excluded.read_token, start_group = excluded.start_group, started_at = excluded.started_at;
  update participants q set team_id = x.team_id
    from jsonb_to_recordset(d->'personen') as x(id uuid, team_id uuid)
    where q.id = (v_neu->>x.id::text)::uuid and q.team_id is distinct from x.team_id;

  -- Fortschritt: Station über ihre id, in einer neu angelegten Datenbank über Route und Nummer
  for r in select y.*, coalesce((select s.id from stations_alle s where s.id = y.station_id),
                                (select s.id from stations_alle s where s.route = z.route and s.position = z.position)) as station
             from jsonb_array_elements(d->'fortschritt') e,
                  jsonb_populate_record(null::progress, e) y,
                  jsonb_to_record(e) as z(route text, position integer) loop
    if r.station is null then raise exception 'Zu dieser Sicherung fehlt eine Station.' using errcode = 'P0001'; end if;
    insert into progress (team_id, station_id, checked_in_at, solved_at, failed_attempts, locked_until, pauses, tip_at, selfie_at, last_wrong)
      values (r.team_id, r.station, r.checked_in_at, r.solved_at, coalesce(r.failed_attempts, 0), r.locked_until, coalesce(r.pauses, 0), r.tip_at, r.selfie_at, r.last_wrong)
      on conflict (team_id, station_id) do update set checked_in_at = excluded.checked_in_at, solved_at = excluded.solved_at,
        failed_attempts = excluded.failed_attempts, locked_until = excluded.locked_until, pauses = excluded.pauses,
        tip_at = excluded.tip_at, selfie_at = excluded.selfie_at, last_wrong = excluded.last_wrong;
  end loop;
  -- was es damals noch nicht gab
  delete from progress q using stations_alle s where s.id = q.station_id and not exists (
    select 1 from jsonb_array_elements(d->'fortschritt') e where (e->>'team_id')::uuid = q.team_id
      and ((e->>'station_id')::uuid = q.station_id or (e->>'route' = s.route and (e->>'position')::int = s.position)));
  insert into station_photos (team_id, station_id, photo, thumb, taken_at)
    select f.team_id, f.station_id, f.photo, f.thumb, f.taken_at from sicherung_fotos f
      join progress q on q.team_id = f.team_id and q.station_id = f.station_id and q.solved_at is not null
    on conflict (team_id, station_id) do nothing;

  delete from finishes where true;
  insert into finishes select * from jsonb_populate_recordset(null::finishes, coalesce(d->'ziele', '[]'));
  -- Routen nur ergänzen: was seit der Sicherung gelaufen wurde, bleibt
  insert into position_log (team_id, lat, lng, accuracy_m, recorded_at)
    select t.key::uuid, (w->>0)::float8, (w->>1)::float8, (w->>2)::float8, (w->>3)::timestamptz
      from jsonb_each(coalesce(d->'spur', '{}')) t, jsonb_array_elements(t.value) w
      where exists (select 1 from teams where id = t.key::uuid)
        and not exists (select 1 from position_log l where l.team_id = t.key::uuid and l.recorded_at = (w->>3)::timestamptz);

  update game_state set status = g->>'status', started_at = (g->>'started_at')::timestamptz, finished_at = (g->>'finished_at')::timestamptz,
    winner_team_id = (g->>'winner_team_id')::uuid, test_mode = coalesce((g->>'test_mode')::boolean, false),
    duration_min = coalesce((g->>'duration_min')::int, duration_min), prize_count = coalesce((g->>'prize_count')::int, prize_count),
    start_groups = coalesce((g->>'start_groups')::int, start_groups), start_gap_min = coalesce((g->>'start_gap_min')::int, start_gap_min)
    where id = 1;
end $function$;
revoke all on function public.sicherung_einspielen(d jsonb) from public, anon, authenticated;
