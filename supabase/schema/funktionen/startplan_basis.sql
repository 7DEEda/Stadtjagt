-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
CREATE OR REPLACE FUNCTION public.startplan_basis()
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when exists (select 1 from teams where start_group = 1)
    then (select min(started_at) from teams where start_group = 1)
    else (select started_at from game_state where id = 1) end;
$function$;
revoke all on function public.startplan_basis() from public, anon, authenticated;
