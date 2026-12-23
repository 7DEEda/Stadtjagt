-- Vorfälle am Eventtag (23.12.2026), SPIEL.md §31: Handy neu verbinden, Sperre gegen das Durchprobieren der Admin-PIN,
-- Start- und Lösungszeiten von Hand, Sicherungen mit Wiederherstellen.
--
-- Mehrfach ausführbar, löscht keine Daten, ändert keine Signatur: geht vor der neuen App live. Neue Funktionen kennt eine
-- alte App nicht, die neue App blendet aus, was die Datenbank noch nicht kann.
-- Probelauf: tools/pruefstand/vorfall_db.mjs (eigene leere Datenbank, nicht die echte).
-- Regel (SPIEL.md §9): Rechte nach jeder Funktion ausdrücklich setzen.

do $vor$
begin
  if to_regprocedure('public.team_startzeit(uuid)') is null or to_regprocedure('public.team_code_abgelehnt(text)') is null
     or to_regclass('public.notweg_schluessel') is null then
    raise exception 'Erst 20261107090000_bugjagd3.sql, 20261109090000_notweg_schluessel.sql und 20261222120000_startgruppen.sql einspielen.';
  end if;
end $vor$;

-- ====================================================================== 1. Bremse für PIN und Verbinden-Code
-- Dieselbe Tabelle wie die Bremse der Team-Codes, mit eigenem Vorsatz in quelle ("pin:", "handy:"). falsche merkt sich die
-- verschiedenen Fehlversuche als Prüfsumme: ein vergessenes Tablet, das alle 10 Sekunden mit der alten PIN fragt, zählt
-- einmal und sperrt niemanden aus.
alter table public.team_code_fehlversuche add column if not exists falsche text[] not null default '{}';

-- IPv6: ein Anschluss hat ein ganzes /64 und könnte sonst mit jeder Anfrage die Adresse wechseln
CREATE OR REPLACE FUNCTION public.team_code_quelle()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h json; v text;
begin
  -- PostgREST führt GET nur lesend aus: dort ließe sich kein Fehlversuch zählen, und die Antwort verriete trotzdem, ob
  -- PIN oder Code stimmen. Alle Bremsen fragen zuerst hier nach dem Netz, die App ruft nur per POST auf
  if current_setting('transaction_read_only') = 'on' then
    raise exception 'Nur per POST.' using errcode = 'P0001';
  end if;
  begin
    h := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  exception when others then h := '{}'::json;
  end;
  v := left(coalesce(nullif(btrim(h->>'cf-connecting-ip'), ''),
                     nullif(btrim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''),
                     'ohne'), 100);
  if v like '%:%' then
    begin
      v := host(network(set_masklen(v::inet, 64)));
    exception when others then null;   -- keine Adresse: so lassen, wie sie kam
    end;
  end if;
  return v;
end $function$;
revoke all on function public.team_code_quelle() from public, anon, authenticated;

-- Restliche Sperre in Minuten, 0 = frei
CREATE OR REPLACE FUNCTION public.bremse_minuten(p_quelle text, p_grenze integer)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select greatest(1, ceil(extract(epoch from f.seit + interval '10 minutes' - now()) / 60))::int
    from team_code_fehlversuche f
    where f.quelle = p_quelle and f.anzahl >= p_grenze and f.seit > now() - interval '10 minutes'), 0);
$function$;
revoke all on function public.bremse_minuten(text, integer) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bremse_zaehlen(p_quelle text, p_wert text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v text := md5(p_wert);
begin
  delete from team_code_fehlversuche where seit < now() - interval '1 hour';
  insert into team_code_fehlversuche as z (quelle, seit, anzahl, falsche) values (p_quelle, now(), 1, array[v])
    on conflict (quelle) do update set
      anzahl  = case when z.seit <= now() - interval '10 minutes' then 1 when v = any(z.falsche) then z.anzahl else z.anzahl + 1 end,
      falsche = case when z.seit <= now() - interval '10 minutes' then array[v] when v = any(z.falsche) then z.falsche else z.falsche || v end,
      seit    = case when z.seit <= now() - interval '10 minutes' then now() else z.seit end;
end $function$;
revoke all on function public.bremse_zaehlen(text, text) from public, anon, authenticated;

-- PIN prüfen und Fehlversuche zählen. Wirft nicht: eine Ausnahme rollte den Zähler zurück. false: der Grund steht in
-- sj.admin_fehler, die aufrufende Funktion endet mit admin_abgelehnt() (HTTP 400 wie bei einer Ausnahme). Ab 20
-- verschiedenen falschen PINs aus einem Netz ist dieses Netz 10 Minuten zu, auch für die richtige PIN, solange sie kurz
-- ist: sonst verriete die Antwort sie. Ab 12 Zeichen ist sie nicht zu erraten und geht immer durch, sonst könnte jeder im
-- Hotel-WLAN die Spielleitung aussperren. Die lange PIN ist der eigentliche Schutz: wer den Rückgabewert über ?select=
-- absichtlich zum Fehler macht, rollt den Zähler zurück. Eine richtige PIN setzt den Zähler nicht zurück, sonst hielte die Abfrage der Spielleitung im selben
-- WLAN ihn dauernd bei null.
CREATE OR REPLACE FUNCTION public.admin_ok(p_pin text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pin text := btrim(coalesce(p_pin, '')); v_quelle text; v_min int;
begin
  -- im selben Aufruf schon geprüft (admin_draw endet mit admin_state): nicht noch einmal, sonst könnte eine Sperre aus
  -- demselben Netz mitten in der Arbeit dazwischenkommen
  if v_pin <> '' and current_setting('sj.admin_ok', true) = md5(v_pin) then return true; end if;
  v_quelle := 'pin:' || team_code_quelle();
  v_min := bremse_minuten(v_quelle, 20);
  if (v_min = 0 or length(v_pin) >= 12) and exists (select 1 from game_state where id = 1 and admin_pin = v_pin) then
    perform set_config('sj.admin_ok', md5(v_pin), true);
    return true;
  end if;
  if v_min > 0 then
    perform set_config('sj.admin_fehler', 'Zu viele Fehlversuche mit der PIN aus diesem Netz. Bitte in '
      || case when v_min = 1 then 'einer Minute' else v_min || ' Minuten' end
      || ' noch einmal versuchen, oder sofort über mobile Daten statt WLAN.', true);
    return false;
  end if;
  if v_pin <> '' then perform bremse_zaehlen(v_quelle, v_pin); end if;
  perform set_config('sj.admin_fehler', 'Falsche PIN.', true);
  return false;
end $function$;
revoke all on function public.admin_ok(text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_abgelehnt()
 RETURNS json
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select team_code_abgelehnt(coalesce(nullif(current_setting('sj.admin_fehler', true), ''), 'Falsche PIN.'));
$function$;
revoke all on function public.admin_abgelehnt() from public, anon, authenticated;

-- Bleibt für Funktionen, die noch werfen: dieselbe Prüfung, nur zählt der Fehlversuch dort nicht
CREATE OR REPLACE FUNCTION public.require_admin(p_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then
    raise exception '%', current_setting('sj.admin_fehler', true) using errcode = 'P0001';
  end if;
end $function$;
revoke all on function public.require_admin(p_pin text) from public, anon, authenticated;

-- ====================================================================== 2. Sicherungen
-- sicherungen: Spielstand als JSON (Personen mit Geräte-Schlüssel, Teams, Fortschritt, Ziele, auf Wunsch die Routen).
-- info: die Zahlen für die Liste, damit sie nicht jedes Mal alle Stände auspackt. sicherung_fotos: Gruppenfotos, die ein
-- Zurücksetzen sonst mitnähme. Beides verschwindet nach 7 Tagen, mit „Sicherungen löschen“, die Fotos auch mit „Fotos
-- löschen“ und am Löschdatum.
create table if not exists public.sicherungen (
  id          bigint generated always as identity primary key,
  erstellt    timestamptz not null default now(),
  grund       text not null,
  automatisch boolean not null default false,
  info        jsonb not null,
  daten       jsonb not null
);
alter table public.sicherungen enable row level security;
revoke all on table public.sicherungen from public, anon, authenticated;
create table if not exists public.sicherung_fotos (
  team_id    uuid not null,
  station_id uuid not null,
  photo      bytea not null,
  thumb      bytea not null,
  taken_at   timestamptz not null,
  gesichert  timestamptz not null default now(),
  primary key (team_id, station_id)
);
alter table public.sicherung_fotos enable row level security;
revoke all on table public.sicherung_fotos from public, anon, authenticated;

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
revoke all on function public.sicherung_daten(boolean) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sicherung_anlegen(p_grund text, p_auto boolean DEFAULT false, p_spur boolean DEFAULT true, p_fotos boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from participants) then return; end if;
  insert into sicherungen (grund, automatisch, daten, info)
    values (p_grund, p_auto, sicherung_daten(p_spur), (select jsonb_build_object('status', status,
      'personen', (select count(*) from participants), 'teams', (select count(*) from teams),
      'geloest', (select count(*) from progress where solved_at is not null)) from game_state where id = 1));
  if p_fotos then
    insert into sicherung_fotos (team_id, station_id, photo, thumb, taken_at)
      select team_id, station_id, photo, thumb, taken_at from station_photos
      on conflict (team_id, station_id) do update set photo = excluded.photo, thumb = excluded.thumb,
        taken_at = excluded.taken_at, gesichert = now();
  end if;
  -- die letzten 40 von selbst angelegten (gut 3 Stunden Spiel) und die letzten 30 anderen reichen
  delete from sicherungen where id in (select id from (select id, row_number() over (partition by automatisch order by id desc) as n, automatisch
    from sicherungen) x where n > case when automatisch then 40 else 30 end);
end $function$;
revoke all on function public.sicherung_anlegen(text, boolean, boolean, boolean) from public, anon, authenticated;

-- Läuft alle 5 Minuten über pg_cron (Teil 7) und hängt zusätzlich an jeder Abfrage der Spielleitung: im laufenden Spiel ein
-- Stand, dazu die Löschfristen. Kommen zwei zugleich, legt einer an.
CREATE OR REPLACE FUNCTION public.sicherung_takt()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from sicherungen where erstellt < now() - interval '7 days';
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= current_date;
  delete from sicherung_fotos where gesichert < now() - interval '7 days'
    or (select photos_delete_on from game_state where id = 1) <= current_date;
  if (select status from game_state where id = 1) = 'running'
     and not exists (select 1 from sicherungen where automatisch and erstellt > now() - interval '4 minutes 30 seconds')
     and pg_try_advisory_xact_lock(20261223) then
    perform sicherung_anlegen('von selbst', true, false);
  end if;
end $function$;
revoke all on function public.sicherung_takt() from public, anon, authenticated;

-- Einen Stand einspielen. Teams und Fortschritt werden genau wie damals. Personen werden nie gelöscht: wer seitdem
-- dazukam, bleibt, und wer inzwischen ein neues Handy verbunden hat, behält es. Rätsel, PIN und Löschdatum bleiben.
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
revoke all on function public.sicherung_einspielen(jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_backups(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  perform sicherung_takt();
  return json_build_object('fotos', (select count(*) from sicherung_fotos),
    'liste', coalesce((select json_agg(json_build_object('id', id, 'at', erstellt, 'grund', grund, 'auto', automatisch,
      'status', info->>'status', 'personen', info->'personen', 'teams', info->'teams', 'geloest', info->'geloest') order by id desc) from sicherungen), '[]'::json));
end $function$;
revoke all on function public.admin_backups(text) from public, anon, authenticated;
grant execute on function public.admin_backups(text) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_backup_now(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  if not exists (select 1 from participants) then
    raise exception 'Es ist noch niemand angemeldet, es gibt nichts zu sichern.' using errcode = 'P0001';
  end if;
  perform sicherung_anlegen('von Hand', false, true, true);
  return admin_backups(p_pin);
end $function$;
revoke all on function public.admin_backup_now(text) from public, anon, authenticated;
grant execute on function public.admin_backup_now(text) to anon, authenticated;

-- Als Datei: ohne p_id der Stand von jetzt, mit Routen
CREATE OR REPLACE FUNCTION public.admin_backup_file(p_pin text, p_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v jsonb;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  if p_id is null then v := sicherung_daten(true);
  else select daten into v from sicherungen where id = p_id; end if;
  if v is null then raise exception 'Diese Sicherung gibt es nicht mehr.' using errcode = 'P0001'; end if;
  return v::json;
end $function$;
revoke all on function public.admin_backup_file(text, bigint) from public, anon, authenticated;
grant execute on function public.admin_backup_file(text, bigint) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_restore(p_pin text, p_id bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v jsonb;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select daten into v from sicherungen where id = p_id;
  if v is null then raise exception 'Diese Sicherung gibt es nicht mehr.' using errcode = 'P0001'; end if;
  perform sicherung_einspielen(v);
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_restore(text, bigint) from public, anon, authenticated;
grant execute on function public.admin_restore(text, bigint) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_restore_file(p_pin text, p_daten jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  begin
    perform sicherung_einspielen(p_daten);
  exception
    when raise_exception then raise;
    when others then
      raise exception 'Diese Datei ist beschädigt. Nichts wurde geändert. (%)', sqlerrm using errcode = 'P0001';
  end;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_restore_file(text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_restore_file(text, jsonb) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_backups_delete(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  delete from sicherungen where true;
  delete from sicherung_fotos where true;
  return json_build_object('fotos', 0, 'liste', '[]'::json);   -- nicht admin_backups: das legte im Spiel gleich einen neuen Stand an
end $function$;
revoke all on function public.admin_backups_delete(text) from public, anon, authenticated;
grant execute on function public.admin_backups_delete(text) to anon, authenticated;

-- ====================================================================== 3. Handy neu verbinden
-- Die Spielleitung holt für eine Person einen Code (12 Ziffern, 30 Minuten, einmal). Das Handy, das ihn eingibt oder den
-- QR-Code öffnet, wird das Handy dieser Person; das alte ist abgemeldet. benutzt: der Schlüssel, der ihn eingelöst hat,
-- damit derselbe Versuch nach einer verlorenen Antwort noch einmal gelingt. 12 Ziffern, damit Raten auch ohne Bremse
-- aussichtslos ist (siehe admin_ok).
create table if not exists public.handy_codes (
  code           text primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  gilt_bis       timestamptz not null,
  benutzt        text
);
create unique index if not exists handy_codes_participant on public.handy_codes (participant_id);
alter table public.handy_codes enable row level security;
revoke all on table public.handy_codes from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_phone_code(p_pin text, p_participant uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p participants; v_code text; v_bis timestamptz := now() + interval '30 minutes';
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into p from participants where id = p_participant;
  if not found then raise exception 'Diese Person gibt es nicht mehr.' using errcode = 'P0001'; end if;
  delete from handy_codes where gilt_bis < now() and participant_id <> p.id;
  loop
    -- Zufall aus gen_random_uuid (die ersten 12 Hex-Zeichen sind frei), random() wäre vorhersagbar
    v_code := lpad((('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48)::bigint % 1000000000000)::text, 12, '0');
    exit when not exists (select 1 from handy_codes where code = v_code);
  end loop;
  -- Ein Code je Person (eindeutiger Index): holen zwei Geräte zugleich einen, gilt der letzte
  insert into handy_codes (code, participant_id, gilt_bis) values (v_code, p.id, v_bis)
    on conflict (participant_id) do update set code = excluded.code, gilt_bis = excluded.gilt_bis, benutzt = null;
  return json_build_object('code', v_code, 'id', p.id, 'name', p.name, 'giltBis', v_bis);
end $function$;
revoke all on function public.admin_phone_code(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_phone_code(text, uuid) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.connect_phone(p_code text, p_token text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_code text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g'); v_quelle text := 'handy:' || team_code_quelle();
        v_min int := bremse_minuten('handy:' || team_code_quelle(), 20); h handy_codes; p participants;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Ungültiger Geräte-Schlüssel. Bitte die Seite neu laden.' using errcode = 'P0001';
  end if;
  if v_min > 0 then
    return team_code_abgelehnt('Zu viele falsche Codes aus diesem Netz. Bitte in '
      || case when v_min = 1 then 'einer Minute' else v_min || ' Minuten' end || ' noch einmal versuchen.');
  end if;
  if length(v_code) <> 12 then return team_code_abgelehnt('Der Code hat 12 Ziffern.'); end if;
  select * into h from handy_codes where code = v_code and gilt_bis > now() for update;
  if not found or (h.benutzt is not null and h.benutzt <> p_token) then
    perform bremse_zaehlen(v_quelle, v_code);
    return team_code_abgelehnt('Dieser Code gilt nicht mehr. Lass dir von der Spielleitung einen neuen geben.');
  end if;
  if h.benutzt is null then
    if exists (select 1 from participants where token = p_token and id <> h.participant_id) then
      raise exception 'Dieses Handy gehört schon zu einer anderen Person. Bitte die Seite neu laden.' using errcode = 'P0001';
    end if;
    update participants set token = p_token, akku = null, akku_laedt = null, akku_at = null, gesehen_at = now() where id = h.participant_id;
    update handy_codes set benutzt = p_token where code = h.code;
  end if;
  select * into p from participants where id = h.participant_id;
  return json_build_object('name', p.name, 'token', p_token, 'team', (select name from teams where id = p.team_id));
end $function$;
revoke all on function public.connect_phone(text, text) from public, anon, authenticated;
grant execute on function public.connect_phone(text, text) to anon, authenticated;

-- ====================================================================== 4. Zeiten von Hand
-- p_start: Startzeit (mit Startgruppen die des Teams, sonst die des Spiels). p_solved: {"1": Zeit, "2": Zeit}, nur was sich
-- ändert oder dazukommt. Alles oder nichts, die Reihenfolge muss stimmen. Vorher entsteht eine Sicherung.
CREATE OR REPLACE FUNCTION public.admin_set_times(p_pin text, p_team uuid, p_start timestamptz DEFAULT NULL::timestamptz, p_solved jsonb DEFAULT '{}'::jsonb)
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
revoke all on function public.admin_set_times(text, uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.admin_set_times(text, uuid, timestamptz, jsonb) to anon, authenticated;

-- ====================================================================== 5. admin_state (Fassung Startgruppen, dazu Sicherung, Zeiten, PIN-Hinweis)
CREATE OR REPLACE FUNCTION public.admin_state(p_pin text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  perform sicherung_takt();   -- Vorfälle 23.12.: im Spiel alle 5 Minuten eine Sicherung
  delete from station_photos where (select photos_delete_on from game_state where id = 1) <= current_date;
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

-- ====================================================================== 6. Alle übrigen Funktionen auf die neue Prüfung
-- In rund 35 Funktionen steht dieselbe Zeile "perform require_admin(p_pin);". Statt alle Körper hier zu wiederholen, wird
-- genau diese Zeile ersetzt; CREATE OR REPLACE behält die Rechte. Vor dem, was Daten verwirft, kommt eine Sicherung dazu.
-- Beim zweiten Lauf gibt es die Zeile nicht mehr, dann passiert nichts. supabase/schema zeigt den Stand danach.
do $um$
declare r record; v_neu text; v_vorher text;
        c_alt constant text := 'perform require_admin(p_pin);';
begin
  for r in select p.oid, p.proname, p.prosrc, p.prorettype from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and position(c_alt in p.prosrc) > 0 loop
    if r.proname = 'team_eingabe' then   -- gibt ein Team zurück: wie beim falschen Team-Code leer, der Text in sj.code_fehler
      v_neu := 'if not admin_ok(p_pin) then perform set_config(''sj.code_fehler'', current_setting(''sj.admin_fehler'', true), true); return null; end if;';
    elsif r.prorettype = 'json'::regtype then
      v_vorher := case r.proname
        when 'admin_reset'                    then '''vor dem Zurücksetzen'', false, true, true'
        when 'admin_clear_participants'       then '''vor dem Löschen aller Personen'', false, true, true'
        when 'admin_draw'                     then '''vor dem Auslosen'', false, true, true'
        when 'admin_delete_test_participants' then '''vor dem Entfernen der Testdaten'''
        when 'admin_delete_participant'       then '''vor dem Löschen einer Person'', false, false'
        when 'admin_finish'                   then '''beim Beenden'''
      end;
      v_neu := 'if not admin_ok(p_pin) then return admin_abgelehnt(); end if;'
        || coalesce(E'\n  perform sicherung_anlegen(' || v_vorher || ');', '')
        -- Wer Standortdaten oder Fotos löscht, will sie los sein: auch aus den Sicherungen
        || case r.proname when 'admin_clear_positions' then E'\n  update sicherungen set daten = daten - ''spur'' where daten ? ''spur'';'
                          when 'admin_delete_photos'   then E'\n  delete from sicherung_fotos where true;' else '' end;
    else
      raise exception 'Unerwartete Funktion %: bitte von Hand umstellen.', r.proname;
    end if;
    execute replace(pg_get_functiondef(r.oid), c_alt, v_neu);
  end loop;
  -- team_state löscht die Fotos am Löschdatum, auch wenn die Spielleitung nicht mehr offen ist: die gesicherten gleich mit
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'team_state'
            and position('sicherung_fotos' in p.prosrc) = 0 loop
    v_neu := replace(pg_get_functiondef(r.oid), 'delete from station_photos where (select photos_delete_on from game_state where id = 1) <= current_date;',
      'delete from station_photos where (select photos_delete_on from game_state where id = 1) <= current_date;'
      || E'\n  delete from sicherung_fotos where (select photos_delete_on from game_state where id = 1) <= current_date;');
    if position('sicherung_fotos' in v_neu) = 0 then raise exception 'team_state sieht anders aus als erwartet, bitte von Hand umstellen.'; end if;
    execute v_neu;
  end loop;
end $um$;

-- Sicherungen mit Routen und Fotos dürfen länger dauern als die wenigen Sekunden, die anon sonst hat (PostgREST übernimmt
-- statement_timeout von der Funktion)
alter function public.admin_backup_now(text) set statement_timeout = '30s';
alter function public.admin_backup_file(text, bigint) set statement_timeout = '30s';
alter function public.admin_restore(text, bigint) set statement_timeout = '50s';
alter function public.admin_restore_file(text, jsonb) set statement_timeout = '50s';
alter function public.admin_reset(text) set statement_timeout = '30s';
alter function public.admin_clear_participants(text) set statement_timeout = '30s';

-- ====================================================================== 7. Zeitplan
-- Sichern im Spiel und Löschfristen auch dann, wenn niemand die Spielleitung offen hat. Ohne pg_cron (Prüfstand) hängt
-- beides nur an admin_state. Nach dem Einspielen prüfen: select jobname, schedule from cron.job; und nach 5 Minuten
-- select status, return_message from cron.job_run_details order by start_time desc limit 5;
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    grant usage on schema cron to postgres;
    grant all privileges on all tables in schema cron to postgres;
    perform cron.schedule('stadtjagd-sicherung', '*/5 * * * *',
      'select public.sicherung_takt()');
    -- eigener Job: ein Fehler hier nähme sonst die Sicherung mit zurück
    perform cron.schedule('stadtjagd-cronprotokoll', '17 3 * * *',
      $c$delete from cron.job_run_details where end_time < now() - interval '7 days'$c$);
  else
    raise notice 'pg_cron fehlt: Sicherungen und Löschfristen laufen nur, solange die Spielleitung offen ist.';
  end if;
end $cron$;
