-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_set_times(p_pin text, p_team uuid, p_start timestamp with time zone DEFAULT NULL::timestamp with time zone, p_solved jsonb DEFAULT '{}'::jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state; t teams; s record; v_vor timestamptz; v_vorname text := 'dem Start'; v_neu timestamptz; v_luecke int;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into g from game_state where id = 1 for update;
  if g.status not in ('running', 'finished') then
    raise exception 'Zeiten gibt es erst, wenn das Spiel gestartet ist.' using errcode = 'P0001';
  end if;
  select * into t from teams where id = p_team for update;
  if not found then raise exception 'Dieses Team gibt es nicht.' using errcode = 'P0001'; end if;
  perform sicherung_anlegen('vor Zeitkorrektur Team ' || t.name, false, false);

  if p_start is not null then
    if p_start > now() + interval '1 minute' then raise exception 'Der Start liegt in der Zukunft.' using errcode = 'P0001'; end if;
    if p_start < g.started_at - interval '12 hours' then raise exception 'Der Start liegt zu weit zurück.' using errcode = 'P0001'; end if;
    if g.start_groups = 1 then
      if exists (select 1 from progress where team_id <> t.id and solved_at < p_start) then
        raise exception 'Der Start gilt für alle Teams, und ein anderes Team hatte da schon eine Station gelöst.' using errcode = 'P0001';
      end if;
      update game_state set started_at = p_start where id = 1;
    else
      update teams set started_at = p_start where id = t.id;
    end if;
  end if;
  v_vor := team_startzeit(t.id);
  if v_vor is null then raise exception 'Team % ist noch nicht gestartet. Trag zuerst die Startzeit ein.', t.name using errcode = 'P0001'; end if;

  for s in select st.id, st.position, pr.checked_in_at, pr.solved_at from stations st
             left join progress pr on pr.station_id = st.id and pr.team_id = t.id order by st.position loop
    v_neu := coalesce((p_solved->>s.position::text)::timestamptz, s.solved_at);
    if v_neu is null then v_luecke := coalesce(v_luecke, s.position); continue; end if;
    if v_luecke is not null then
      raise exception 'Station % hat eine Zeit, Station % davor aber nicht.', s.position, v_luecke using errcode = 'P0001';
    end if;
    if v_neu > now() + interval '1 minute' then raise exception 'Die Zeit von Station % liegt in der Zukunft.', s.position using errcode = 'P0001'; end if;
    if v_neu < v_vor then raise exception 'Station % liegt vor %. Bitte die Zeiten prüfen.', s.position, v_vorname using errcode = 'P0001'; end if;
    insert into progress (team_id, station_id, checked_in_at, solved_at) values (t.id, s.id, v_neu, v_neu)
      on conflict (team_id, station_id) do update set solved_at = v_neu,
        checked_in_at = greatest(least(coalesce(progress.checked_in_at, v_neu), v_neu), v_vor),
        failed_attempts = 0, locked_until = null;
    v_vor := v_neu; v_vorname := 'Station ' || s.position;
  end loop;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_set_times(p_pin text, p_team uuid, p_start timestamp with time zone, p_solved jsonb) from public, anon, authenticated;
grant execute on function public.admin_set_times(p_pin text, p_team uuid, p_start timestamp with time zone, p_solved jsonb) to anon, authenticated;
