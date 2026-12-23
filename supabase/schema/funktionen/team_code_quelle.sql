-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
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
