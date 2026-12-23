-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=nein, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.admin_phone_code(p_pin text, p_participant uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p participants; v_code text; v_bis timestamptz := now() + interval '30 minutes';
begin
  if not admin_ok(p_pin) then return admin_abgelehnt(); end if;
  select * into p from participants where id = p_participant;
  if not found then raise exception 'Diese Person gibt es nicht mehr.' using errcode = 'P0001'; end if;
  delete from handy_codes where gilt_bis < now() and participant_id <> p.id;
  loop
    -- Zufall aus gen_random_uuid (die ersten 12 Hex-Zeichen sind frei), random() wäre vorhersagbar
    v_code := lpad((('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48)::bigint % 1000000000000)::text, 12, '0');
    exit when not exists (select 1 from handy_codes where code = v_code);
  end loop;
  -- Ein Code je Person (eindeutiger Index): holen zwei Geräte zugleich einen, gilt der letzte
  insert into handy_codes (code, participant_id, gilt_bis) values (v_code, p.id, v_bis)
    on conflict (participant_id) do update set code = excluded.code, gilt_bis = excluded.gilt_bis, benutzt = null;
  return json_build_object('code', v_code, 'id', p.id, 'name', p.name, 'giltBis', v_bis);
end $function$;
revoke all on function public.admin_phone_code(p_pin text, p_participant uuid) from public, anon, authenticated;
grant execute on function public.admin_phone_code(p_pin text, p_participant uuid) to anon, authenticated;
