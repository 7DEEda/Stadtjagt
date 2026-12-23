-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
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
revoke all on function public.bremse_minuten(p_quelle text, p_grenze integer) from public, anon, authenticated;
