-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_set_start_groups(p_pin text, p_groups integer, p_gap_min integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g game_state;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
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
