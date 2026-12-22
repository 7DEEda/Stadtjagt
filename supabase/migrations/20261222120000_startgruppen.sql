-- Startgruppen und Zeit je Team (22.12.2026), Konzept: docs/superpowers/specs/2026-12-22-startgruppen-konzept.md
--
-- Jedes Team hat eine Startgruppe und eine eigene Startzeit. "Spiel starten" öffnet das Spiel, danach schickt die
-- Spielleitung jedes Team mit "Los" einzeln los (admin_team_start). Bis dahin meldet team_state dem Team weiter den Stand
-- "drawn": die Handys zeigen die Startkarte und springen mit "Los" von selbst auf den Kompass, auch alte Fassungen der App.
--
-- Mit einer Startgruppe (Vorgabe) bleibt alles wie bisher: jedes Team startet mit dem Spiel (team_startzeit). Die
-- Migration geht deshalb vor der neuen App live. Mehrfach ausführbar, löscht keine Daten, ändert keine Signatur.
-- Probelauf: tools/pruefstand/startgruppen_db.mjs (eigene leere Datenbank, nicht die echte).

alter table public.game_state add column if not exists start_groups integer not null default 1;
alter table public.game_state add column if not exists start_gap_min integer not null default 10;
alter table public.teams add column if not exists start_group integer not null default 1;
alter table public.teams add column if not exists started_at timestamptz;

alter table public.game_state drop constraint if exists game_state_start_groups_check;
alter table public.game_state add constraint game_state_start_groups_check check (start_groups between 1 and 6);
alter table public.game_state drop constraint if exists game_state_start_gap_min_check;
alter table public.game_state add constraint game_state_start_gap_min_check check (start_gap_min between 0 and 60);

-- Ab wann zählt die Zeit eines Teams? Eigenes "Los", bei nur einer Startgruppe der Spielstart. null: noch nicht gestartet.
CREATE OR REPLACE FUNCTION public.team_startzeit(p_team uuid)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when g.start_groups = 1 then g.started_at else t.started_at end
    from game_state g, teams t where g.id = 1 and t.id = p_team;
$function$;
revoke all on function public.team_startzeit(uuid) from public, anon, authenticated;

-- Von wann an die geplanten Zeiten der Gruppen zählen: vom ersten "Los" der Gruppe 1. Bis dahin null, also keine
-- Uhrzeit (Gruppe 1 löst erst ihre Aufgabe im Hotel). Gibt es keine Teams in Gruppe 1, gilt der Spielstart.
CREATE OR REPLACE FUNCTION public.startplan_basis()
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when exists (select 1 from teams where start_group = 1)
    then (select min(started_at) from teams where start_group = 1)
    else (select started_at from game_state where id = 1) end;
$function$;
revoke all on function public.startplan_basis() from public, anon, authenticated;

-- Teams nach Namen gleichmäßig auf die Gruppen verteilen. Intern, die Leute sind ohnehin ausgelost.
CREATE OR REPLACE FUNCTION public.startgruppen_verteilen()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update teams t set start_group = x.gruppe
    from (select id, ntile((select start_groups from game_state where id = 1)) over (order by name) as gruppe from teams) x
    where x.id = t.id;
$function$;
revoke all on function public.startgruppen_verteilen() from public, anon, authenticated;

-- Zahl der Startgruppen und Abstand in Minuten. Die Zahl nur vor dem Start, sonst stünden Teams ohne "Los" da.
CREATE OR REPLACE FUNCTION public.admin_set_start_groups(p_pin text, p_groups integer, p_gap_min integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state;
begin
  perform require_admin(p_pin);
  select * into g from game_state where id = 1 for update;
  if p_groups is null or p_groups not between 1 and 6 then
    raise exception 'Es gehen 1 bis 6 Startgruppen.' using errcode='P0001';
  end if;
  if p_gap_min is null or p_gap_min not between 0 and 60 then
    raise exception 'Der Abstand muss zwischen 0 und 60 Minuten liegen.' using errcode='P0001';
  end if;
  if p_groups <> g.start_groups and g.status in ('running','finished') then
    raise exception 'Die Zahl der Startgruppen lässt sich nur vor dem Start ändern.' using errcode='P0001';
  end if;
  update game_state set start_groups = p_groups, start_gap_min = p_gap_min where id = 1;
  if p_groups <> g.start_groups then perform startgruppen_verteilen(); end if;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_set_start_groups(p_pin text, p_groups integer, p_gap_min integer) from public, anon, authenticated;
grant execute on function public.admin_set_start_groups(p_pin text, p_groups integer, p_gap_min integer) to public, anon, authenticated;

-- Ein Team in eine andere Gruppe setzen, solange es nicht unterwegs ist
CREATE OR REPLACE FUNCTION public.admin_set_team_group(p_pin text, p_team uuid, p_group integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t teams;
begin
  perform require_admin(p_pin);
  select * into t from teams where id = p_team for update;
  if not found then raise exception 'Dieses Team gibt es nicht.' using errcode='P0001'; end if;
  if t.started_at is not null then raise exception 'Team % ist schon unterwegs.', t.name using errcode='P0001'; end if;
  if p_group is null or p_group not between 1 and (select start_groups from game_state where id = 1) then
    raise exception 'Diese Startgruppe gibt es nicht.' using errcode='P0001';
  end if;
  update teams set start_group = p_group where id = p_team;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_set_team_group(p_pin text, p_team uuid, p_group integer) from public, anon, authenticated;
grant execute on function public.admin_set_team_group(p_pin text, p_team uuid, p_group integer) to public, anon, authenticated;

-- "Los" für ein Team, mit der Uhr des Servers. Ein zweiter Klick (oder eine Wiederholung nach verlorener Antwort)
-- ändert die Zeit nicht.
CREATE OR REPLACE FUNCTION public.admin_team_start(p_pin text, p_team uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state;
begin
  perform require_admin(p_pin);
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

-- Fehlgriff zurücknehmen, solange das Team nirgends eingecheckt hat
CREATE OR REPLACE FUNCTION public.admin_team_start_zurueck(p_pin text, p_team uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state; t teams;
begin
  perform require_admin(p_pin);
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

-- Bestehende Funktionen: nur die Stellen mit "Startgruppen" sind neu
CREATE OR REPLACE FUNCTION public.admin_start(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_missing text; g game_state; v_warn text[] := array[]::text[];
        v_heute date := (now() at time zone 'Europe/Prague')::date;
begin
  perform require_admin(p_pin);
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
      || ') ist erreicht: Fotos werden nicht gespeichert. Im Reiter Fotos ein Datum nach dem Abendessen wählen.');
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

CREATE OR REPLACE FUNCTION public.admin_reset(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_status text;
begin
  perform require_admin(p_pin);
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

CREATE OR REPLACE FUNCTION public.admin_draw(p_pin text, p_teams integer DEFAULT NULL::integer, p_size integer DEFAULT NULL::integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_count int; v_teams int; v_animals text[] := array[
    'Fuchs','Wolf','Eule','Tiger','Panda','Einhorn','Flamingo','Pinguin',
    'Delfin','Adler','Igel','Otter','Krake','Biber','Koala','Drache'];
        v_max int; v_status text; i int; v_id uuid; v_ids uuid[]; v_code text;
begin
  perform require_admin(p_pin);
  -- Sperre gleich zu Beginn: eine zweite Auslosung wartet und ersetzt dann
  -- die Teams der ersten, Anmeldungen (for share) warten oder sind schon durch.
  select status into v_status from game_state where id = 1 for update;
  if v_status in ('running','finished') then
    raise exception 'Nach dem Start kann nicht neu ausgelost werden.' using errcode='P0001';
  end if;
  select count(*) into v_count from participants;
  if v_count < (case when (select test_mode from game_state where id = 1) then 1 else 2 end) then raise exception 'Es sind noch zu wenige Personen angemeldet.' using errcode='P0001'; end if;

  -- Wie viele Teams? Angabe schlägt Faustregel.
  v_max := least(v_count, array_length(v_animals, 1));
  if p_teams is not null and p_teams > 0 then
    v_teams := p_teams;
  elsif p_size is not null and p_size > 0 then
    v_teams := ceil(v_count::numeric / p_size)::int;
  else
    v_teams := round(v_count / 10.0)::int;      -- wie bisher, etwa zehn pro Team
  end if;
  v_teams := greatest(1, least(v_teams, v_max));

  update participants set team_id = null where team_id is not null;
  delete from teams where true;

  for i in 1..v_teams loop
    loop
      -- Audit 25.10.: sechs statt vier Ziffern, schwerer zu raten. Alte Codes gelten bis zum nächsten Auslosen.
      v_code := upper(v_animals[i]) || '-' || lpad((floor(random()*900000)+100000)::int::text, 6, '0');
      exit when not exists (select 1 from teams where code = v_code);
    end loop;
    insert into teams(name, code) values (v_animals[i], v_code) returning id into v_id;
    v_ids := array_append(v_ids, v_id);
  end loop;

  -- zufällig verteilen, reihum, damit die Teams gleich groß werden
  with shuffled as (
    select p.id, row_number() over (order by random()) - 1 as rn from participants p
  )
  update participants p set team_id = v_ids[(s.rn % v_teams) + 1]
  from shuffled s where s.id = p.id;

  -- Teamleitung auslosen. Audit 25.10.: zuerst unter denen mit Geräte-Schlüssel (selbst angemeldet), nur die
  -- können auf dem eigenen Handy eingeben; wer nachgetragen wurde, nur, wenn es im Team niemanden sonst gibt.
  update teams t set leader_participant_id = (
    select p.id from participants p where p.team_id = t.id order by (p.token is null), random() limit 1)
    where true;

  perform startgruppen_verteilen();
  update game_state set status = 'drawn' where id = 1;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_draw(p_pin text, p_teams integer, p_size integer) from public, anon, authenticated;
grant execute on function public.admin_draw(p_pin text, p_teams integer, p_size integer) to public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_solve_station(p_pin text, p_team uuid, p_position integer DEFAULT NULL::integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cur stations;
begin
  perform require_admin(p_pin);
  perform 1 from teams where id = p_team for update;   -- zwei Klicks laufen nacheinander, nicht gleichzeitig
  if (select status from game_state where id = 1) = 'running' and team_startzeit(p_team) is null then   -- Startgruppen
    raise exception 'Dieses Team ist noch nicht gestartet.' using errcode='P0001';
  end if;
  cur := current_station(p_team);
  if cur.id is null then raise exception 'Dieses Team hat alle Stationen gelöst.' using errcode='P0001'; end if;
  if p_position is not null and cur.position <> p_position then
    raise exception 'Das Team ist schon bei Station %. Nichts gewertet.', cur.position using errcode='P0001';
  end if;
  insert into progress(team_id, station_id, checked_in_at, solved_at, failed_attempts, locked_until)
    values (p_team, cur.id, now(), now(), 0, null)
    on conflict (team_id, station_id) do update
      set checked_in_at = coalesce(progress.checked_in_at, now()), solved_at = now(),
          failed_attempts = 0, locked_until = null;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_solve_station(p_pin text, p_team uuid, p_position integer) from public, anon, authenticated;
grant execute on function public.admin_solve_station(p_pin text, p_team uuid, p_position integer) to public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_unlock_station(p_pin text, p_team uuid, p_position integer DEFAULT NULL::integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cur stations;
begin
  perform require_admin(p_pin);
  perform 1 from teams where id = p_team for update;
  if (select status from game_state where id = 1) = 'running' and team_startzeit(p_team) is null then   -- Startgruppen
    raise exception 'Dieses Team ist noch nicht gestartet.' using errcode='P0001';
  end if;
  cur := current_station(p_team);
  if cur.id is null then raise exception 'Dieses Team hat alle Stationen gelöst.' using errcode='P0001'; end if;
  if p_position is not null and cur.position <> p_position then
    raise exception 'Das Team ist schon bei Station %. Nichts freigeschaltet.', cur.position using errcode='P0001';
  end if;
  insert into progress(team_id, station_id, checked_in_at) values (p_team, cur.id, now())
    on conflict (team_id, station_id) do update set checked_in_at = coalesce(progress.checked_in_at, now());
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_unlock_station(p_pin text, p_team uuid, p_position integer) from public, anon, authenticated;
grant execute on function public.admin_unlock_station(p_pin text, p_team uuid, p_position integer) to public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_in(p_code text, p_lat double precision, p_lng double precision, p_acc double precision, p_token text DEFAULT NULL::text, p_pin text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t teams; g game_state; cur stations; d double precision; tol double precision;
begin
  t := team_eingabe(p_code, p_token, p_pin);
  if t.id is null then return team_code_abgelehnt(current_setting('sj.code_fehler', true)); end if;   -- Bremse (Bugjagd 03.11.)
  select * into g from game_state where id = 1;
  if g.status <> 'running' then
    return json_build_object('ok', false, 'message', 'Das Spiel läuft gerade nicht.', 'state', team_state(p_code));
  end if;
  -- Startgruppen: vor dem eigenen Start zählt nichts. Die Sperre lässt "Los zurücknehmen" warten.
  perform 1 from teams where id = t.id for share;
  if team_startzeit(t.id) is null then
    return json_build_object('ok', false, 'message', 'Euer Team ist noch nicht gestartet. Die Spielleitung gibt euch das Zeichen.',
      'state', team_state(p_code));
  end if;
  cur := current_station(t.id);
  if cur.id is null then
    return json_build_object('ok', false, 'message', 'Alle Stationen sind gelöst.', 'state', team_state(p_code));
  end if;
  -- Schon eingecheckt (Wiederholung nach verlorener Antwort): gleiche Antwort, ohne die Entfernung neu zu prüfen;
  -- das GPS darf inzwischen gesprungen sein
  if exists (select 1 from progress where team_id = t.id and station_id = cur.id and checked_in_at is not null) then
    return json_build_object('ok', true,
      'message', case when g.test_mode then 'Testmodus: eingecheckt ohne Entfernungsprüfung.'
                      else 'Angekommen. Das Rätsel ist frei.' end,
      'state', team_state(p_code));
  end if;
  if not g.test_mode then
    if cur.lat is null or cur.lng is null then
      return json_build_object('ok', false, 'message',
        'Für diese Station sind noch keine Koordinaten gesetzt. Bitte die Spielleitung fragen.',
        'state', team_state(p_code));
    end if;
    if p_lat is null or p_lng is null then
      return json_build_object('ok', false, 'message', 'Ohne Standort kein Check-in. Bitte GPS freigeben.',
        'state', team_state(p_code));
    end if;
    d := dist_m(p_lat, p_lng, cur.lat, cur.lng);
    tol := cur.radius_m + least(greatest(coalesce(p_acc,0),0), 25);
    if d > tol then
      return json_build_object('ok', false, 'distance', round(d::numeric,0),
        'message', 'Noch nicht am Ziel: ' || round(d::numeric,0) || ' m entfernt.',
        'state', team_state(p_code));
    end if;
  end if;
  insert into progress(team_id, station_id, checked_in_at)
  values (t.id, cur.id, now())
  on conflict (team_id, station_id) do update set checked_in_at = coalesce(progress.checked_in_at, now());
  return json_build_object('ok', true, 'distance', round(d::numeric,0),
    'message', case when g.test_mode then 'Testmodus: eingecheckt ohne Entfernungsprüfung.'
                    else 'Angekommen. Das Rätsel ist frei.' end,
    'state', team_state(p_code));
end $function$;
revoke all on function public.check_in(p_code text, p_lat double precision, p_lng double precision, p_acc double precision, p_token text, p_pin text) from public, anon, authenticated;
grant execute on function public.check_in(p_code text, p_lat double precision, p_lng double precision, p_acc double precision, p_token text, p_pin text) to public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.report_position(p_code text, p_lat double precision, p_lng double precision, p_acc double precision, p_kompass text DEFAULT NULL::text, p_token text DEFAULT NULL::text, p_pin text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t teams;
begin
  if (select status from game_state where id = 1) <> 'running' then return; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180
     or (abs(p_lat) < 0.01 and abs(p_lng) < 0.01)
     or p_acc is null or p_acc <= 0 or p_acc > 1000 then
    return;
  end if;
  t := team_eingabe(p_code, p_token, p_pin);
  if t.id is null then perform team_code_abgelehnt(current_setting('sj.code_fehler', true)); return; end if;   -- Bremse (Bugjagd 03.11.)
  if team_startzeit(t.id) is null then return; end if;   -- Startgruppen: der Weg zählt ab dem eigenen Start
  insert into team_positions(team_id, lat, lng, accuracy_m, updated_at, kompass)
  values (t.id, p_lat, p_lng, p_acc, now(), case when p_kompass in ('ok', 'unzuverlaessig') then p_kompass end)
  on conflict (team_id) do update
    set lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m, updated_at = now(), kompass = excluded.kompass;
  insert into position_log(team_id, lat, lng, accuracy_m) values (t.id, p_lat, p_lng, p_acc);
end $function$;
revoke all on function public.report_position(p_code text, p_lat double precision, p_lng double precision, p_acc double precision, p_kompass text, p_token text, p_pin text) from public, anon, authenticated;
grant execute on function public.report_position(p_code text, p_lat double precision, p_lng double precision, p_acc double precision, p_kompass text, p_token text, p_pin text) to public, anon, authenticated;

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
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= current_date;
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

CREATE OR REPLACE FUNCTION public.public_state()
 RETURNS json
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select json_build_object(
    'background', g.background,
    'selfieOn', g.selfie_on,
    'photosDeleteOn', g.photos_delete_on,
    'status', g.status,
    'startedAt', g.started_at,
    'finishedAt', g.finished_at,
    'winnerTeamId', case when g.start_groups = 1 then g.winner_team_id end,
    'prizeCount', g.prize_count,
    'participantCount', (select count(*) from participants),
    'stationCount', (select count(*) from stations),
    'teams', coalesce((
      select json_agg(to_json(x)) from (
        select t.id, t.name,
          (select p.name from participants p where p.id = t.leader_participant_id) as "leaderName",
          coalesce((select json_agg(p2.name order by p2.name)
                    from participants p2 where p2.team_id = t.id), '[]'::json) as members
        from teams t order by t.name
      ) x), '[]'::json),
    -- Startgruppen: die Plätze kommen erst bei der Auflösung, sie sollen nicht vorher im Netz lesbar sein
    'ranking', case when g.start_groups > 1 then '[]'::json else coalesce((
      select json_agg(to_json(r)) from (
        select t.id as "teamId", t.name as "teamName", f.place, f.finished_at as "finishedAt",
          (select count(*) from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id and pr.solved_at is not null) as solved,
          (select max(pr.solved_at) from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id) as "lastSolvedAt",
          coalesce(f.place <= g.prize_count, false) as "isWinner"
        from teams t left join finishes f on f.team_id = t.id
        order by f.place asc nulls last,
                 (select count(*) from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id and pr.solved_at is not null) desc,
                 (select max(pr.solved_at) from progress pr join stations s on s.id = pr.station_id where pr.team_id = t.id) asc nulls last
      ) r), '[]'::json) end
  ) from game_state g where g.id = 1;
$function$;
revoke all on function public.public_state() from public, anon, authenticated;
grant execute on function public.public_state() to public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_state(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform require_admin(p_pin);
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= current_date;
  return (select json_build_object(
    'background', g.background, 'status', g.status, 'startedAt', g.started_at, 'finishedAt', g.finished_at,
    'durationMin', g.duration_min,
    'endsAt', (select max(team_startzeit(t.id)) from teams t) + make_interval(mins => g.duration_min),   -- Startgruppen: bis das letzte Team fertig sein muss
    'startGroups', g.start_groups, 'startGapMin', g.start_gap_min, 'startPlanBase', startplan_basis(),
    'caseHint', g.case_hint,
    'winnerTeamId', g.winner_team_id,
    'prizeCount', g.prize_count,
    'testMode', g.test_mode,
    'selfieOn', g.selfie_on,
    'photosDeleteOn', g.photos_delete_on,
    'photoCount', (select count(*) from station_photos),
    'participants', coalesce((select json_agg(to_json(x)) from (
        select p.id, p.name, p.team_id as "teamId",
               (select t.name from teams t where t.id = p.team_id) as "teamName",
               (p.token is not null) as "hatHandy"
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

notify pgrst, 'reload schema';
