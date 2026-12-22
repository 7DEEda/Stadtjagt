-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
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
