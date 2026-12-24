-- Erzeugt von tools/schema_abzug.py aus der Live-Datenbank. Nicht von Hand ändern.

-- Ausführen: public=ja, anon=ja, authenticated=ja
CREATE OR REPLACE FUNCTION public.team_selfie_nachreichen(p_token text, p_position integer, p_photo text, p_thumb text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v participants; s stations; pr progress; v_photo bytea; v_thumb bytea;
begin
  if coalesce(p_token, '') = '' then raise exception 'Unbekanntes Gerät.' using errcode='P0001'; end if;
  select * into v from participants where token = p_token;
  if not found then raise exception 'Unbekanntes Gerät.' using errcode='P0001'; end if;
  if v.team_id is null then raise exception 'Für dieses Handy gibt es kein Team.' using errcode='P0001'; end if;
  if not (select selfie_on from game_state where id = 1) then
    raise exception 'Gruppenfotos sind ausgeschaltet.' using errcode='P0001';
  end if;
  if (select photos_delete_on from game_state where id = 1) <= (now() at time zone 'Europe/Prague')::date then
    raise exception 'Das Löschdatum der Fotos ist erreicht.' using errcode='P0001';
  end if;
  select * into s from stations where position = p_position;
  if not found then raise exception 'Diese Station gibt es nicht.' using errcode='P0001'; end if;
  select * into pr from progress where team_id = v.team_id and station_id = s.id for update;
  if not found or pr.solved_at is null then
    raise exception 'Erst das Rätsel lösen, dann das Foto.' using errcode='P0001';
  end if;
  begin
    v_photo := decode(p_photo, 'base64'); v_thumb := decode(p_thumb, 'base64');
  exception when others then
    raise exception 'Das Foto ist beschädigt angekommen.' using errcode='P0001';
  end;
  if v_photo is null or v_thumb is null
     or substring(v_photo from 1 for 3) <> '\xffd8ff'::bytea
     or substring(v_thumb from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'Das ist kein JPEG-Foto.' using errcode='P0001';
  end if;
  if octet_length(v_photo) > 716800 or octet_length(v_thumb) > 61440 then
    raise exception 'Das Foto ist zu groß.' using errcode='P0001';
  end if;
  insert into station_photos (team_id, station_id, photo, thumb) values (v.team_id, s.id, v_photo, v_thumb)
    on conflict (team_id, station_id) do nothing;
  update progress set selfie_at = coalesce(selfie_at, now()) where team_id = v.team_id and station_id = s.id;
  return json_build_object('ok', true);
end $function$;
revoke all on function public.team_selfie_nachreichen(p_token text, p_position integer, p_photo text, p_thumb text) from public, anon, authenticated;
grant execute on function public.team_selfie_nachreichen(p_token text, p_position integer, p_photo text, p_thumb text) to public, anon, authenticated;
