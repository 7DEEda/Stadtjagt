-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=nein, authenticated=nein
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
revoke all on function public.admin_ok(p_pin text) from public, anon, authenticated;
