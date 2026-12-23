-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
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
revoke all on function public.bremse_zaehlen(p_quelle text, p_wert text) from public, anon, authenticated;
