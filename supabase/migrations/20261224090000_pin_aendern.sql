-- PIN ändern (24.12.2026), SPIEL.md §31: "DELETE requires a WHERE clause" beim Ändern der Admin-PIN.
--
-- Seit 20261109090000_notweg_schluessel.sql löscht admin_set_pin alle Freigaben der Notweg-Tablets ohne WHERE. Supabase
-- lehnt das über die App ab (pg-safeupdate), die PIN ließ sich also gar nicht ändern. Gleiche Signatur, gleiche Rechte,
-- mehrfach ausführbar, löscht beim Einspielen nichts. Probelauf: tools/pruefstand/vorfall_db.mjs (Teil 6 prüft alle Funktionen).

CREATE OR REPLACE FUNCTION public.admin_set_pin(p_pin text, p_new text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  if length(btrim(coalesce(p_new,''))) < 12 then
    raise exception 'Die neue PIN braucht mindestens 12 Zeichen, am besten eine Passphrase.' using errcode='P0001';
  end if;
  update game_state set admin_pin = btrim(p_new) where id = 1;
  delete from notweg_schluessel where true;   -- neue PIN: jedes Notweg-Tablet braucht eine neue Freigabe
  return admin_state(btrim(p_new));
end $function$;
revoke all on function public.admin_set_pin(p_pin text, p_new text) from public, anon, authenticated;
grant execute on function public.admin_set_pin(p_pin text, p_new text) to public, anon, authenticated;
