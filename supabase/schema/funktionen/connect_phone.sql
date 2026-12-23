-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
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
revoke all on function public.connect_phone(p_code text, p_token text) from public, anon, authenticated;
grant execute on function public.connect_phone(p_code text, p_token text) to anon, authenticated;
