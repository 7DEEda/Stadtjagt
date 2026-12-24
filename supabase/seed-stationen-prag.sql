-- ============================================================
--  STADTJAGD – fünf Stationen in Prag, Route Holešovice und Letná
--
--  Stand 24.12.2026: Hier stehen nur Orte und Koordinaten. Rätsel,
--  Lösungen, Tipps und Ortshinweise gehören NICHT in diese Datei, das
--  Repo ist öffentlich. Sie stehen nur in der Datenbank (Spielleitung,
--  Reiter Stationen). Die alte Altstadt-Route (Pulverturm bis
--  Petřín) steht in der Git-Historie, zuletzt in Commit 3569356.
--
--  Start: Hotel Mama Shelter Praha, Veletržní 1502/20, Praha 7-Holešovice
--         50.102458, 14.431681 (kein Datensatz, nur Treffpunkt)
--
--    1 Planetarium Prag        Planetárium Praha, Stromovka
--    2 Rudolfstollen           Rudolfova štola, Stromovka
--    3 Wasserturm Letná        Vodárenská věž Letná
--    4 Aussicht Letná          Horní stanice lanové dráhy Františka Křižíka (ehemalige Standseilbahn, 1891 bis 1916)
--    5 Metronom                Pražský metronom, Letná
--
--  Luftlinie: Start 440 m, 1 bis 2 570 m, 2 bis 3 470 m, 3 bis 4 620 m,
--  4 bis 5 680 m, zusammen rund 2,8 km. Zu Fuß eher 3,5 km, dazu der
--  Anstieg aus der Stromovka auf die Letná.
--
--  Ziffern wie bisher 3, 7, 1, 9, 5. Summe 25, Einerstelle 5,
--  Koffer-Code 371955.
--
--  PLATZHALTER: Rätsel "Rätsel folgt" mit leerer Lösung. Eine leere
--  Lösung zählt in submit_answer nie als richtig, eine Station ohne
--  Rätsel lässt sich also nicht aus Versehen lösen.
--
--  Im SQL-Editor ausführen oder mit tools/sql.py. Setzt nur Stationen,
--  in denen noch nichts Eigenes steht: leer, Platzhalter oder das
--  Beispielrätsel der Init-Migration. Sobald Ortshinweis, Rätsel, Lösung
--  oder Tipp eingetragen ist, bleibt die Station ganz, wie sie ist.
--  Teams, Personen und Fortschritt bleiben unberührt.
--  Test: tools/pruefstand/seed_stationen_db.mjs
--  Schreibt in stations_alle mit route = 'echt', nicht in die Sicht
--  stations: die zeigt bei eingeschaltetem Testmodus die Test-Route, und
--  der Seed traf dann die Teststation (Bugjagd 03.11.2026, Fund 4).
-- ============================================================

update stations_alle s set
  name = o.name, lat = o.lat, lng = o.lng, radius_m = o.radius_m, digit = o.digit,
  location_hint = 'Ortshinweis folgt', riddle = 'Rätsel folgt', answer = ''
from (values
  (1, 'Planetarium Prag',                      50.105286, 14.427406, 50, 3),
  -- Eingang im Park unter Bäumen, GPS dort schwächer: etwas großzügiger
  (2, 'Rudolfstollen',                         50.104441, 14.419553, 60, 7),
  (3, 'Wasserturm Letná',                      50.100195, 14.420089, 50, 1),
  (4, 'Aussicht Letná, ehemalige Bergstation', 50.095789, 14.425346, 50, 9),
  (5, 'Metronom',                              50.094775, 14.415938, 50, 5)
) as o(position, name, lat, lng, radius_m, digit)
where s.route = 'echt' and s.position = o.position and btrim(s.tip) = ''
  and ((btrim(s.riddle) in ('', 'Rätsel folgt') and btrim(s.answer) = '' and btrim(s.location_hint) in ('', 'Ortshinweis folgt'))
    or (s.name, s.riddle) in (
      ('Alter Marktplatz', 'Wie viele Stufen führen zum Brunnenrand hinauf?'),
      ('Stadtbibliothek', 'Welche Jahreszahl steht über dem Haupteingang?'),
      ('Steinbrücke', 'Wie viele Bögen hat die Brücke?'),
      ('Aussichtsturm', 'Welches Tier sitzt oben auf der Wetterfahne?'),
      ('Rosengarten (Koffer)', 'Wie viele Bänke stehen rund um die Sonnenuhr?')));

-- Kontrolle
select position, name, lat, lng, digit,
       case when lat is null then 'Koordinaten fehlen'
            when answer = '' then 'Rätsel fehlt'
            else 'bereit' end as stand
from stations_alle where route = 'echt' order by position;
