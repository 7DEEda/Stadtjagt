-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_set_team_group(p_pin text, p_team uuid, p_group integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t teams;
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into t from teams where id = p_team for update;
  if not found then raise exception 'Dieses Team gibt es nicht.' using errcode='P0001'; end if;
  if t.started_at is not null then raise exception 'Team % ist schon unterwegs.', t.name using errcode='P0001'; end if;
  if p_group is null or p_group not between 1 and (select start_groups from game_state where id = 1) then
    raise exception 'Diese Startgruppe gibt es nicht.' using errcode='P0001';
  end if;
  update teams set start_group = p_group where id = p_team;
  return admin_state(p_pin);
end $function$;
revoke all on function public.admin_set_team_group(p_pin text, p_team uuid, p_group integer) from public, anon, authenticated;
grant execute on function public.admin_set_team_group(p_pin text, p_team uuid, p_group integer) to public, anon, authenticated;
