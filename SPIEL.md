# Stadtjagd: Spiel und Code

Referenz für alle, die am Code arbeiten. Beschreibt, wie das Spiel funktioniert,
welche Zustände und Abläufe es gibt und wo das im Code steht. Den Verlauf der
Entscheidungen und die Betriebsnotizen (Zugänge, Umgebung, Historie) enthält
`HANDOFF.md`.

Stand: 05.10.2026, Nachträge 1 bis 32. Die Abschnitte 1 bis 10 beschreiben den Stand bis Nachtrag 22,
ergänzt um Regeln, die sich seitdem geändert haben; was seitdem dazukam, steht geschlossen in den
Abschnitten 11 bis 13.

---

## 1. Das Spiel in einem Absatz

Rund 90 Leute der TSE-Teamfahrt melden sich per Link an und werden in Teams
ausgelost. Alle Teams laufen dieselbe Route mit fünf Stationen in Prag. An jeder
Station checkt die Teamleitung per GPS ein, bekommt ein Rätsel und nach der
richtigen Antwort eine Ziffer. Die sechste Ziffer ist die Einerstelle der Summe
der fünf. Mit den sechs Ziffern öffnet man am Ziel einen Koffer. Es gibt drei
Koffer mit absteigendem Preisgeld, alle mit demselben Code; welches Team welchen
Koffer bekommt, entscheidet die Reihenfolge, in der die Teams den Code in der
App eingeben.

---

## 2. Rollen

| Rolle | Zugang | Kann | Sieht |
|---|---|---|---|
| **Teilnehmende** | Link, Name bei der Anmeldung | sich anmelden (nur bis zum Auslosen), Team nachschauen | eigenes Team groß mit Emoji; ab dem Start alles, was die Teamleitung sieht (Geräte-Schlüssel aus der Anmeldung) |
| **Teamleitung** | `#/team`: automatisch auf dem Handy, mit dem sie sich angemeldet hat (Geräte-Schlüssel); Team-Code nur als Ausweg für die Spielleitung am Tablet, mit Admin-PIN (§23) | einchecken, Rätsel beantworten, Koffer-Code eingeben, Leitung abgeben | Station, Kompass, Rätsel, Ziffern, Platz |
| **Spielleitung** | Admin-PIN unter `#/admin` | auslosen, starten, beenden, fortsetzen, freischalten, Rätsel werten, Teamleitung wählen, Stationen pflegen, Leute eintragen, löschen, Testmodus | Reiter Karte und Teams (Karte, Teamliste mit "Braucht dich", Zuletzt), Zeitachse, Codes, Akku der Teamleitung, Koffer-Code |

Die Teamleitung wird beim Auslosen je Team zufällig bestimmt
(`teams.leader_participant_id`), und zwar unter den Personen mit Geräte-Schlüssel
(Token); wer nur eingetragen wurde, hat kein Handy für die Rolle. Dasselbe gilt
für die Nachfolge, wenn die Leitung gelöscht wird. Die Teamleitung kann
(`team_set_leader`) nur an selbst Angemeldete abgeben, die Spielleitung
(`admin_set_leader`) an jede Person im Team (Notweg).
Seit Nachtrag 22 meldet sich jede Person nur selbst an, auf dem eigenen Handy
(„Jemanden ohne eigenes Handy anmelden“ gibt es nicht mehr). Die Teamleitung
tippt keinen Code: ihr Handy holt ihn über `leader_code`. Wird die Leitung
gewechselt oder abgegeben, gibt das alte Handy sofort nichts mehr ein
(`leitungNochDa` nach jedem Abruf) und wechselt still in die Team-Ansicht für
Mitglieder; das neue Handy schaltet von selbst um (§19). Den Team-Code braucht nur noch die
Spielleitung, wenn sie am Tablet für ein Team eingibt. Dieser Notweg setzt den
Merker `sj.hand`: `leitungNochDa` meldet das Gerät dann nicht ab, weil der Code
nicht aus dem Geräte-Schlüssel stammt. Tippt die Teamleitung ihren eigenen Code
(`leaderName` gleich `S.myName` im geladenen Teamstand), bleibt der Merker weg:
wechselt die Leitung, schaltet das Handy um wie sonst. `leitungOhneCode`, Abmelden und
`codeUngueltig` löschen den Merker. Abmelden gibt es nur noch für den Notweg (`sj.hand`),
die Teamleitung selbst hat dafür „Leitung abgeben“ (F1, §19). Team-Codes haben vier oder sechs Ziffern
(Beispiel `FUCHS-123456`, siehe §7).

---

## 3. Spielzustände

`game_state.status`, eine einzige Zeile (`id = 1`):

```
registration ──admin_draw──▶ drawn ──admin_start──▶ running ──admin_finish──▶ finished
      ▲                        │  ▲                    │  ▲                     │
      │                        │  │                    │  └────admin_resume─────┤
      │                        │  └────admin_reset─────┴────────────────────────┘
      └──admin_clear_participants (von überall)
```

`admin_start` geht nur aus `drawn`; bei eingeschaltetem Testmodus warnt es
(Nachtrag 16, vorher verweigerte es). `admin_resume`
(Nachtrag 13) holt ein versehentlich beendetes Spiel zurück, ohne etwas zu
löschen.

| Zustand | Was gilt |
|---|---|
| `registration` | Selbstanmeldung offen. Keine Teams. |
| `drawn` | Teams und Codes stehen. Selbstanmeldung zu (Nachtrag 12), Nachzügler nur über die Spielleitung. Neu auslosen möglich (fragt nach). |
| `running` | Check-in, Antworten, Koffer-Code gehen. Teamleitungen melden ihre Position. Auslosen gesperrt. |
| `finished` | Keine Eingaben mehr, keine Positionen. Rangliste öffentlich. Routen bleiben bis zum Löschen. |

Zusätzliche Schalter in `game_state`: `test_mode` (siehe 9.), `prize_count`
(Zahl der Koffer, Vorgabe 3), `duration_min` (Spieldauer, Vorgabe 180; nur
Countdown, keine Sperre), `case_hint` (Text auf dem Koffer-Bildschirm),
`winner_team_id` (Platz 1, für Altes), `admin_pin`, `background`
(`klassisch`, `a`, `b`, `c`; in allen drei Zustandsfunktionen enthalten,
`admin_set_background`). `duration_min` und `case_hint` setzt
`admin_set_settings`.

---

## 4. Spielregeln im Detail

### Check-in (`check_in`)
- Nur `running`, nur die aktuelle Station (`current_station`: erste ungelöste
  in `position`-Reihenfolge).
- Braucht Koordinaten (Nachtrag 7 schloss die Lücke „null-Koordinaten gehen
  durch“). Nur im Testmodus geht es ohne Koordinaten und ohne Abstand.
- Erlaubt, wenn Abstand ≤ `stations.radius_m` + `min(GPS-Genauigkeit, 25 m)`.
  Radius Vorgabe 50 m, Rudolfstollen 60 m.
- Die App holt dafür eine frische Position (`freshPosition`). Sie nennt vorab
  keine Mindestentfernung; der Text "Einchecken ab etwa N m" ist gestrichen.
- Danach ist das Rätsel frei (`team_state.station.riddle`).

### Rätsel (`submit_answer`)
- Vergleich über `norm()`: klein, Umlaute und Sonderzeichen vereinheitlicht
  (auch Großbuchstaben mit Umlaut, unabhängig von der Locale). Seit
  Nachtrag 20 fallen auch Akzente und Háčeks auf den Grundbuchstaben:
  „Křižík“ und „Krizik“ sind dieselbe Antwort.
- Mehrere Lösungen mit `|` getrennt (`5|fünf`), geprüft von `answer_ok`.
  Leere Lösung oder leere Teile zählen nie als richtig (Platzhalter).
- Klemmt ein Rätsel, wertet die Spielleitung die Station für das Team
  (`admin_solve_station`: Check-in und gelöst in einem). Der Knopf schickt die
  Station mit (`p_position`); ist das Team schon weiter, wertet der Server
  nichts (Nachtrag 20).
- Richtig: `progress.solved_at`, Ziffer frei.
- Leer (nach `norm()` nichts übrig): außerhalb des Testmodus kein Fehlversuch,
  „Bitte gebt eine Antwort ein.“ (Nachtrag 32). Im Testmodus zählt jede
  Antwort als richtig, auch ein leeres Feld.
- Falsch: `failed_attempts` +1; beim dritten Fehlversuch 2 Minuten Sperre
  (`locked_until`), Zähler zurück auf 0, `pauses` +1. Die App zeigt einen
  Countdown und sperrt Feld und Knopf.
- Tipp (`stations.tip`, optional): nach der ersten Pause kann die Teamleitung
  ihn aufdecken (`reveal_tip` setzt `progress.tip_at`), danach steht er für
  alle im Team in `station.tip`; vorher nur `station.tipAvailable`.

### Ziffern und Koffer-Code
- Jede Station hat `digit` (0 bis 9). Die sechste Ziffer ist
  `sum(digit) % 10`. Der Code ist für alle Teams gleich.
- `team_state.digits` liefert nur gelöste Ziffern, `finalDigit` erst, wenn
  alle fünf gelöst sind.

### Plätze (`submit_final`, Nachtrag 6)
- Nur `running`, nur mit allen Ziffern, nur am Koffer, nur mit richtigem Code.
- Am Koffer heißt (Nachtrag 13): Position im Radius der letzten Station plus
  GPS-Toleranz wie beim Check-in, im Testmodus nicht geprüft. Die App holt eine
  frische Position. Sonst könnte ein Team mit Ziffern aus einer Nachricht von
  überall einen Platz holen.
- Verglichen werden nur die Ziffern der Eingabe, alles andere (Leerzeichen,
  Bindestriche) fällt weg.
- Vergibt den nächsten Platz in `finishes`. Gleichzeitige Eingaben laufen
  nacheinander (`select … for update` auf `game_state`), `finishes.place` ist
  zusätzlich `unique`.
- Wer schon einen Platz hat, behält ihn (auch bei erneuter Eingabe).
- Platz ≤ `prize_count`: Koffer. Danach „im Ziel“ ohne Koffer. Das Spiel läuft
  weiter, bis die Spielleitung beendet.

### Positionen (`report_position`)
- Nur die Teamleitung, nur `running`.
- Die App sendet, wenn sich die Position um mehr als 20 m geändert hat oder die
  letzte Meldung älter als 60 s ist (`maybeReport`).
- Verworfen werden (App und Datenbank): fehlende Werte, 0/0, Genauigkeit ≤ 0
  oder > 1000 m. Die Admin-Karte ignoriert zusätzlich Punkte über 30 km von der
  ersten Station.
- `team_positions` hält den letzten Punkt, `position_log` die Route.
- Seit Nachtrag 30 geht das Urteil des Kompass-Wächters mit (`p_kompass`:
  `ok` / `unzuverlaessig`, sonst null), bei einem Wechsel des Urteils sofort.
  Die App schickt immer nur eine Meldung zur Zeit und wiederholt ohne
  `p_kompass` nur bei PGRST202 (Datenbank ohne Nachtrag 30).
- Der Akku geht nicht mit der Position raus: er hängt am Gerät, nicht am Team-Code.
  Jedes Handy meldet ihn über `member_state(p_token, p_akku, p_laedt)`; die
  Teamleitung ruft das im Team-Takt zusätzlich auf (höchstens alle 30 s, sofort
  bei Wechsel der Stufe oder des Ladens, nie mit dem Code vom Notweg-Tablet).
  Das liefert auch auf dem iPhone „gerade offen“ (`gesehen_at`).

---

## 5. Abläufe

### 5.1 Anmeldung (`registration`)
1. `#/public`, Name eintragen → `register_participant`.
2. Antwort enthält `token` (64 Hex-Zeichen, Nachtrag 11). Die App speichert
   `sj.name` und `sj.token` im `localStorage`. Seit Nachtrag 32 erzeugt die App
   den Token selbst, legt ihn vor dem Aufruf ab und schickt ihn als `p_token`
   mit; kennt der Server den Token schon, gibt er die vorhandene Anmeldung
   zurück (Antwort im Funkloch verloren, auch nach Umbenennen). Für einen
   vorhandenen Namen gibt es nie einen neuen Token.
3. Doppelte Namen (über `name_key = norm(name)`) werden abgelehnt (Meldung
   "Diesen Namen gibt es schon. Warst du das selbst, bist du schon dabei. Sonst
   ergänze etwas, zum Beispiel einen zweiten Vornamen."; sie deckt beide Fälle:
   jemand öffnet den Link ein zweites Mal oder steht schon auf der Liste der
   Spielleitung, oder zwei Personen heißen gleich; die App wertet den Text nicht
   aus), ebenso
   Namen ohne einen lateinischen Buchstaben oder eine Ziffer (leerer
   Schlüssel, Nachtrag 20). Die Anmeldung wartet mit `for share` auf ein
   laufendes Auslosen, das Auslosen sperrt `game_state` mit `for update`.
   Ab 200 Personen ist die Selbstanmeldung voll ("Die Anmeldung ist voll. Melde
   dich bei der Spielleitung."). Die Grenze ist weich: sie zählt Test- und
   nachgetragene Personen mit, die Spielleitung trägt weiter ein.
4. Die Spielleitung kann zusätzlich einzeln (`admin_add_participant`) oder
   viele auf einmal (`admin_add_participants`, eine Zeile pro Name, auch
   „Testdaten einfügen“ mit 90 Namen „… (Test)“) eintragen. Diese haben keinen
   Token. „Testdaten entfernen“ (`admin_delete_test_participants`) löscht nur
   die Namen mit „(Test)“.
5. Umbenennen (`admin_rename_participant`) folgt denselben Regeln wie die
   Anmeldung. Das Handy der Person übernimmt den neuen Namen über den Token
   (`namenUebernehmen`), statt sich abzumelden.

### 5.2 Auslosen (`admin_draw(p_pin, p_teams, p_size)`)
- Entweder Personen pro Team oder Anzahl Teams, höchstens 16 Teams (so viele
  Tiernamen). Vorschau im Admin (`drawPreview`).
- Löscht bestehende Teams, legt neue mit Tiernamen und Codes an, verteilt
  zufällig, wählt je Team eine Leitung. Status → `drawn`.
- Die Tiernamen stehen in `admin_draw` (Datenbank) und als Emoji in
  `TEAM_EMOJI` (`index.html`); beide Listen müssen passen.
- Die Handys der Angemeldeten zeigen nach der nächsten Abfrage (≤ 10 s) die
  große Team-Karte (`eigenesTeam`, `teamNachziehen`). Neu auslosen zieht das
  Team auf allen Handys nach; alte Team-Codes melden sich ab (`codeUngueltig`).

### 5.3 Vor dem Start (`drawn`)
- Teilnehmende: Team-Karte mit Emoji in Teamfarbe, „Zum Hochhalten“ (oder
  Emoji antippen) als Vollbild, Mitglieder, Teamleitung.
- Teamleitung und Mitglieder mit Token: „Schon mal vorbereiten“, also
  Standort und Kompass freigeben, Kompass einmessen, Übungsziel TSE AG Berlin
  (`PROBEZIEL`).
- Gehört das Handy der Teamleitung (Name = `leaderName`), steht auf der
  Team-Karte „Du bist Teamleitung: loslegen“ (Link zu `#/team`). Dort holt
  die App den Team-Code über den Geräte-Schlüssel (`leader_code`, Nachtrag
  18) und loggt ohne Tippen ein. Andere Handys sehen „Du leitest gerade kein
  Team“ bzw. „Eingeben kann nur die Teamleitung“; das Code-Feld steht nur
  hinter „Spielleitung: mit Team-Code eingeben“ (Nachtrag 22).
- Ab dem Start zeigen alle Ansichten im Kopf die Restzeit (`endsAt`, aus
  `duration_min`), rot in den letzten 15 Minuten, danach „Zeit ist um“.
- Nachzügler: nur über die Spielleitung (Hilfe-Knöpfe auf der Anmeldeseite).
  Der Mitlese-Link ohne Anmeldung ist gestrichen (F7, 29.10.2026): mitlesen kann nur, wer sich auf dem eigenen Handy angemeldet hat.
  Wen die Spielleitung nachträgt, der hat keinen Geräte-Schlüssel: Teamname, Leitung und Mitglieder lassen sich
  nachschauen, die Team-Ansicht bekommt diese Person nicht.
- Teamleitung: „Leitung
  abgeben“ steht im Reiter Team ihrer Ansicht (in den Phasen mit der alten langen Seite unten).

### 5.4 Spiel (`running`)
- Teamleitung (`#/team`): Station, Ortshinweis, Kompass und Entfernung,
  „Wir sind da“, danach Rätsel mit Eingabe, kleine Ziffern-Räder darunter
  (Variante B, siehe `mockups/team-reihenfolge.html`).
- Mitglieder mit Token (`#/public`): dieselbe Ansicht aus `member_state`, ohne
  Eingaben („Einchecken macht Silke“, „Die Antwort gibt Silke ein“).
  Kompass und Entfernung mit dem eigenen GPS, keine Positionsmeldung.
- Öffentliche Seite: „Zieleinlauf“ live, sobald das erste Team im Ziel ist.
- Spielleitung: Reiter Karte und Teams (Karte, Teamliste mit "Braucht dich" zuerst, Zuletzt), Reiter Zeitachse.
  Je Team steht, wo es ist und seit wann („unterwegs zu Station 2 seit 14 min“,
  „an Station 2 seit 22 min“), dazu das Alter der letzten GPS-Meldung, rot ab
  5 Minuten (Nachtrag 21: `checkedInAt`, `lastSolvedAt` in `admin_state`).
  Unterwegs steht nur „Freischalten“ (ersetzt den Check-in,
  `admin_unlock_station`), nach dem Check-in nur „Rätsel werten“
  (`admin_solve_station`, fragt nach). Rückmeldungen dazu stehen in der
  Zeile des Teams. Teamleitung wechseln fragt ebenfalls nach.

### 5.5 Ziel
- Alle fünf Ziffern: großes Zahlenschloss, Koffer-Hinweis
  (`game_state.case_hint`), Code-Eingabe nur bei der Teamleitung und nur am
  Koffer (die Meldung nennt sonst die Restentfernung).
- Nach richtigem Code: Platz-Bildschirm mit Medaille (1 bis 3) oder 🏁, auf
  allen Handys des Teams. Die Aufsicht am Koffer gibt nach Platz frei.

### 5.6 Ende (`finished`)
- `admin_finish` (fragt nach). Rangliste öffentlich; Teams ohne Platz nach
  gelösten Stationen. Zu früh gedrückt: „Spiel fortsetzen“ (`admin_resume`).
- Danach: Routen auswerten, „Standortdaten löschen“ (`admin_clear_positions`).

---

## 6. Wer sieht was (Sichtbarkeit)

| Daten | öffentlich (`public_state`) | Mitglied (`member_state`) | Teamleitung (`team_state`) | Spielleitung (`admin_state`) |
|---|---|---|---|---|
| Teams, Mitglieder, Teamleitung | ja | eigenes | eigenes | alle |
| Team-Code | nein | **nein** | eigener | alle |
| Station, Ortshinweis, Koordinaten | nein | eigene | eigene | alle |
| Rätsel | nein | nach Check-in | nach Check-in | alle |
| Lösung | nein | nein | nein | alle |
| Ziffern | nein | gelöste | gelöste | alle, plus Koffer-Code |
| Platz | ja (Rangliste) | eigener | eigener | alle |
| Positionen, Routen | nein | nein | nein | alle |
| Akku und „Handy offen“ je Person | nein | eigenes Team | eigenes Team | nur Teamleitung (`leaderAkku`), dazu `hatHandy` je Person |
| Geräte-Token | nein | nein | nein | nein |

Lösungen, Ziffern und Koffer-Code verlassen die Datenbank nur für die
Spielleitung. Eingaben (`check_in`, `submit_answer`, `submit_final`) gehen nur
mit dem Team-Code.

---

## 7. Sicherheitsmodell

- Alle Tabellen: RLS an, **keine** Policies, `revoke all … from anon`. Kein
  direkter Tabellenzugriff.
- Alles läuft über `security definer`-Funktionen, `anon` hat nur
  Ausführungsrecht. Hilfsfunktionen (`norm`, `dist_m`, `team_by_code`,
  `current_station`, `require_admin`, `answer_ok`, `aktive_route`, seit W5 auch `team_eingabe`) sind für
  `anon` und `authenticated` gesperrt. Prüfen: `tools/pruefstand/rechte_db.py`
  (Nachtrag 31: Nachtrag 28 hatte `current_station` neu angelegt und die Sperre
  verloren).
- Admin-Funktionen prüfen die PIN serverseitig (`admin_ok`, §31).
- Eingaben fürs Team (Check-in, Antwort, Tipp, Koffer, Fotos, Leitung abgeben, Position) nimmt der Server seit W5
  nur mit dem Geräte-Schlüssel der aktuellen Teamleitung oder mit der Admin-PIN an (`team_eingabe`, §23). Lesen
  (`team_state`) geht weiter mit dem Team-Code.
- Team-Codes: Tiername plus sechs Ziffern (`FUCHS-123456`); alte vierstellige
  Codes gelten bis zum nächsten Auslosen. `team_by_code` vergleicht nur
  Buchstaben und Ziffern (`EULE 8765` = `eule-8765`).
- Mitlesen nur mit Geräte-Token aus der eigenen Anmeldung, nie über den
  Namen: Namen sind öffentlich, und alle Teams haben dieselben Rätsel und
  Ziffern. Den Mitlese-Link (`teams.read_token`, `member_state_by_team`) gibt es
  seit F7 (29.10.2026) nicht mehr: die Funktion `member_state_by_team` fällt mit
  der Migration weg, `team_photo` kennt den Lese-Token nicht mehr, die Felder
  `readToken` fehlen in `team_state` und `admin_state`, und die Spalte
  `teams.read_token` wird mit der Migration neu gewürfelt (sie bleibt ohne
  Funktion stehen).
- Selbstanmeldung nur bis zum Auslosen, sonst bekäme ein erfundener Name
  mitten im Spiel Einblick in ein fremdes Team.
- Supabase lädt `pg-safeupdate`: **jedes** `UPDATE`/`DELETE` braucht ein
  `WHERE` (für alle Zeilen `where true`), auch in Funktionen.
  PGlite kennt die Regel nicht, darum liest `vorfall_db.mjs` (Teil 6) alle Funktionen danach durch.

Bewusst akzeptiert oder offen:
- GPS lässt sich mit Entwicklerwerkzeugen fälschen.
- Wer einen Team-Code kennt, sieht den Stand dieses Teams (`team_state`); eingeben kann er seit W5 nicht mehr.
- Vor dem Auslosen kann jemand einen erfundenen Namen zusätzlich anmelden
  (Abhilfe: Zahl mit der Gästeliste abgleichen, steht im Admin beim Auslosen).
- Mitglieder können Ziffern an andere Teams weitergeben (nicht technisch zu
  verhindern). Seit Nachtrag 13 bringt das nur noch den Weg ab, nicht den
  Platz: den Code muss man am Koffer eingeben.
- Admin-PIN im Klartext in `game_state.admin_pin`. Die Vorgabe der
  Init-Migration steht im öffentlichen Repo: live eine lange PIN setzen
  (Reiter Einstellungen, §31). Jede Änderung verlangt mindestens 12 Zeichen;
  eine alte kurze PIN gilt, bis sie geändert wird. Gegen Durchprobieren
  bremst seit §31 `admin_ok` je Netz.
- Team-Codes (16 Tiere × 900000 Zahlen) lassen sich mit vielen Anfragen raten;
  unter Kollegen hingenommen.
- **Offen und vor dem Event zu lösen:** Das Repo ist öffentlich, und GitHub
  Pages liefert es zusätzlich komplett aus (`path: .` in
  `.github/workflows/pages.yml`). Damit sind `supabase/seed-stationen-prag.sql`
  mit den Ziffern (und später Lösungen, falls sie dort landen) für alle
  lesbar, auch unter `…/Stadtjagt/supabase/seed-stationen-prag.sql`. Abhilfe:
  echte Ziffern, Lösungen und Ortshinweise nur in der Datenbank pflegen
  (Reiter Stationen), nie im Repo; Pages nur die Dateien ausliefern lassen,
  die die App braucht. Die bisherigen Ziffern stehen in der Git-Historie und
  sind damit verbrannt: vor dem Event neue setzen.

---

## 8. Code-Aufbau

### Dateien
```
index.html                 die ganze App (HTML, CSS, JS), kein Build
config.js                  Supabase-URL, Publishable key, Hilfe-Nummer (support.phone)
geraete-test.html, geraete-tests.js  Geräte-Test und seine Suite, gehört nicht zum Spiel (HANDOFF, Nachtrag 23)
kompass-test.html          leitet auf geraete-test.html weiter
hintergrund/a.svg, b.svg, c.svg  Hintergrund-Varianten, lädt render() nach; klassisch steht im HTML
sw.js                      Service Worker, App startet ohne Netz aus dem Cache (§15)
vendor/                    Leaflet 1.9.4, Schriften (woff2, OFL), QR-Generator; nichts kommt von einem CDN
rueckblick.js, .css        Rückblick-Show (§16), wird nur beim Öffnen von #/rueckblick nachgeladen
rueckblick-karte.js        Grundkarte von Prag aus OpenStreetMap für die Show (tools/rueckblick/karte.py)
supabase/migrations/*.sql  Schema und Spiellogik, in Dateinamen-Reihenfolge
supabase/schema/           heutiger Stand der Datenbank (Funktionen, Tabellen, Sichten, Rechte), erzeugt, nicht von Hand
supabase/seed-*.sql        Stationen der Prager Route, 100 Testpersonen
tools/sql.py               SQL über die Supabase Management-API ausführen
tools/schema_abzug.py      Schema-Abzug nach supabase/schema/ erzeugen und gegen die Live-Datenbank prüfen (nur lesend)
tools/hintergrund/         Generator für die Hintergrund-Varianten (OSM-Daten sind gitignored)
mockups/                   Entwürfe (Kompass einmessen, Reihenfolge, Hintergrund, Routen)
```

### Frontend (`index.html`)
- **Zustand:** ein Objekt `S` (`S.view`, `S.pub`, `S.team`, `S.admin`,
  `S.gps`, `S.mit`, `S.lookup`, …). `render()` baut `#app` komplett per
  `innerHTML` neu.
- **Ansichten:** `viewPublic`, `viewTeam` → `teamAnsicht(st, lesen)`,
  `viewAdmin` (Reiter Karte und Teams, Zeitachse, Auslosen, Teilnehmende, Stationen, Fotos, Einstellungen, Sicherung, Löschen).
  Eine Setup-Ansicht gibt es nicht mehr: ohne `config.js` erscheint die Meldung
  aus `rpc()`. Routing über den Hash (`#/public`, `#/team`,
  `#/admin`).
- **Aktionen:** Klicks auf `[data-act]` rufen `ACT[name](dataset)`. Wirft eine
  Aktion oder setzt sie `S.msg` vom Typ `err`, bleiben die Eingaben stehen
  (Klick-Handler). `return false` heißt: nicht neu zeichnen.
- **Meldungen:** `S.msg = { type, text, ort? }`; `msgBox(ort)` zeigt sie,
  Erfolgsmeldungen verschwinden nach 12 s.
- **Datenbank:** `rpc(fn, args)` → `POST /rest/v1/rpc/<fn>`.
- **Abfragen:** alle 10 s je nach Ansicht `public_state` (+ `member_state`),
  `team_state` oder `admin_state` (+ `admin_tracks` auf der Karte). Nicht,
  solange ein Eingabefeld den Fokus hat oder die Seite verdeckt ist. Neu
  gezeichnet wird nicht, solange Hochhalten oder das Hilfe-Blatt offen ist
  (außer das Team oder die Leitung hat sich geändert); beim Schließen schon.
  Spielleitung in den Reitern Karte und Teams und Zeitachse: kein `render()`,
  Karte, Zuletzt, Zeitachse sowie Teamliste und Zähler im Kopf
  (`teamlisteNachziehen()`) ziehen sich selbst nach. Ein zweites Intervall
  (1 s) zählt die Denkpause herunter.
  Jede Ansicht hat einen Zähler (`ZAEHL`, `taktAbruf`): die Antwort eines
  Abrufs, der nach einem Wechsel der Ansicht zurückkommt, wird verworfen, und
  solange ein Abruf läuft, startet der Takt keinen neuen. Die Spielleitung
  behandelt "Falsche PIN" im Takt über `pinWeg()`; im Kopf der Spielleitung
  steht der Chip `#stand`. `syncTracks` merkt sich den laufenden Durchgang.
- **Löschen und Rückfragen:** alles über die Liste `DANGER` und einen Dialog,
  meist mit getipptem Wort `LÖSCHEN`; `wort: false` für Person und Spielende.
  `neutral: true` (Start, Teamleitung wechseln, Rätsel werten) zeigt den Dialog
  ohne Rot und mit orangem Knopf.
- **Meldungen:** `S.msg` mit optionalem `ort`. `msgBox(ort)` zeigt nur Meldungen
  mit genau diesem ort, `msgBox()` nur die ohne. Jede Ansicht ruft `msgBox()`
  genau einmal auf, sonst steht eine Meldung doppelt. Feste Orte: `anm`,
  `suche`, `karte`, `mit`, `abgeben`, `settings`, `bg`, `dlg`, `t:<Team-ID>`,
  `leiste` (Einchecken, Antwort und Koffer-Fehler in der Aktionsleiste, auf
  jedem Tab sichtbar).
  Knöpfe mit `data-ort` geben ihren ort an Fehler aus dem Klick-Handler weiter.
- **Eingaben:** `render()` rettet Getipptes und Fokus über jedes Neuzeichnen,
  solange derselbe Zustand zu sehen ist (`feldKontext`). Nach einer
  erfolgreichen Aktion leert es die Felder (`S.felderFrisch`).
- **Bildschirm an:** `wachHaltenPruefen()` hält per Wake Lock den Bildschirm an,
  beim Hochhalten und unterwegs mit Standort; nach der Rückkehr in die App
  (`visibilitychange`) neu, dabei lädt die Seite auch sofort nach.
- **Stand:** kommt 30 s nichts vom Server, steht im Kopf „Stand 13:27“.
- **Speicher im Browser:** `sj.name`, `sj.token`, `sj.code` (Teamleitung), `sj.kal` (Einmessen heute erledigt),
  `sj.gps` (Standort war schon freigegeben: nach Neuladen ohne Tipp wieder
  starten, den iOS-Kompass nur per Knopf), `sj.akku` (Akku-Fenster heute schon
  gezeigt, §19; das alte `sj.abgemeldet` löscht der Start),
  `sj.letzter.team`/`sj.letzter.mit` (letzter Stand ohne Netz, §15),
  `sj.url`/`sj.key` (nur ohne `config.js`) im `localStorage`; `sj.pin` im
  `sessionStorage`. Zugriff nur über `LS`/`SS`: Blockiert der Browser
  Website-Daten oder ist der Speicher voll, fallen beide auf eine Map im
  Speicher zurück, `setItem` wirft nie, statt die Seite abzubrechen.
  `sj.hand` (Team-Code von Hand eingegeben, §2) kommt dazu.

### GPS und Kompass
- `startGps` (Standort beobachten, Kompass-Erlaubnis auf iOS aus einem Klick),
  `addOrient` (Ereignisse `deviceorientationabsolute` bzw. `deviceorientation`
  mit `webkitCompassHeading`), `liveUpdate` (Entfernung, Nadel).
- `S.gps.kompass`: `unbekannt`, `wartet`, `an`, `kalibrieren`, `relativ`,
  `abgelehnt`, `fehlt`. Ohne Ereignis nach 3 s: `fehlt`.
- `KOMPASS_GRENZE` 25°: darüber gilt der iOS-Kompass als ungenau, `richtung()`
  nimmt dann die Laufrichtung aus zwei GPS-Punkten (> 6 m).
- Einmessen: `KAL_*`-Konstanten; einmal pro Handy und Tag, überspringbar.
- `aktuellesZiel()`: Station, vor dem Start `PROBEZIEL` (TSE AG Berlin).
- `START` (Hotel Mama Shelter): nur als Haus auf der Admin-Karte, nicht in
  der Datenbank.
- Alte Mitlese-Links (`#/mit/<schlüssel>`) leitet `mitLinkPruefen()` auf `#/public` um und löscht `sj.mit`;
  `mitlesen()` fragt `member_state` mit `sj.token`.
  `aktiverStand()` liefert `S.team.state` (Teamleitung) oder `S.mit` (Mitglied).
- Ohne Richtung zeigt der Kompass ein Fragezeichen statt eines Pfeils.

### Hintergrund
- Vier Varianten: `klassisch` (im HTML), `a`, `b`, `c` (`hintergrund/*.svg`,
  nachgeladen von `hintergrundSetzen()`). Die Wahl kommt aus
  `game_state.background` über alle drei Zustandsfunktionen; `render()` setzt
  sie um, `sj.bg` merkt sie für den nächsten Start. Umschalten im Reiter
  Stationen (`admin_set_background`).
- Linien überall gleich fein (`vector-effect: non-scaling-stroke`),
  Beschriftungen ab 700 px Breite ausgeblendet.
- Freier Text ohne Karte darunter (direkte Kinder von `main`, die keine
  Karte, Meldung oder Dialog sind) hat einen Lichthof in Papierfarbe
  (`text-shadow`); Knöpfe, Felder, Karten setzen ihn zurück.
- Scroll-Parallax ohne Skript: die Karte ist um `--px-hub` (40lvh) höher als
  das Fenster, eine scroll-gebundene CSS-Animation (`animation-timeline:
  scroll(root)`) schiebt sie über die Seitenlänge um den Überstand. `lvh`
  statt `vh`, sonst springt sie, wenn Android die Adressleiste ausblendet.
  Ohne Unterstützung oder bei „Bewegung reduzieren“ steht sie still.
- Neigungs-Parallax: `neigungStart()` hört `deviceorientation`, verschiebt
  den Rahmen `.topo` (ragt 18 px über das Fenster) bis 18 px in die
  Neigungsrichtung; Bezug ist die Ruhehaltung (Tiefpass), 25° = voller Weg.
  iOS erst nach der Bewegungsfreigabe aus `startGps()`.

### Datenbank
Tabellen: `participants` (Name, `name_key`, `team_id`, `token`, `akku`, `akku_laedt`, `akku_at`, `gesehen_at`), `teams`
(Name, Code, Leitung), `stations` (Position, Name, Koordinaten, Radius,
Ortshinweis, Rätsel, Lösung, Ziffer), `progress` (je Team und Station:
Check-in, gelöst, Fehlversuche, Sperre), `finishes` (Platz), `team_positions`,
`position_log`, `game_state`.

Endpunkte:
- öffentlich: `public_state`, `register_participant`, `lookup_participant`
  (auch Namensteile, bis zu acht Vorschläge), `member_state`
- Teamleitung: `leader_code` (Team-Code über den Geräte-Schlüssel),
  `team_state`, `check_in`, `submit_answer`, `reveal_tip`, `submit_final`,
  `report_position`, `team_set_leader`
- Spielleitung: `admin_state`, `admin_tracks`, `admin_draw`, `admin_start`,
  `admin_finish`, `admin_resume`, `admin_reset`, `admin_clear_positions`,
  `admin_clear_participants`, `admin_add_participant`,
  `admin_add_participants`, `admin_delete_test_participants`,
  `admin_rename_participant`, `admin_delete_participant`, `admin_set_leader`,
  `admin_save_station`, `admin_unlock_station`, `admin_solve_station`,
  `admin_set_pin`, `admin_set_test_mode`, `admin_set_settings`
- intern (für `anon` gesperrt): `norm`, `answer_ok`, `dist_m`, `team_by_code`,
  `current_station`, `require_admin`

Neue Funktionen immer mit `create or replace`, Rechte mit `grant execute … to
anon, authenticated`, am Ende `notify pgrst, 'reload schema';`.

---

## 9. Arbeiten am Code

### Änderungen an der Datenbank
- **Nie die Init-Migration erneut ausführen** (beginnt mit `drop table …
  cascade`). Jede Änderung ist ein neuer Nachtrag in `supabase/migrations/`,
  mehrfach ausführbar, ohne Datenverlust.
- Wird eine bestehende Funktion geändert, die neueste Fassung als Vorlage
  nehmen (manche wurden mehrfach ersetzt, z. B. `team_state` zuletzt in
  Nachtrag 7, `register_participant` in Nachtrag 32). Die letzte Definition
  findet `tools/migration_bugjagd2.py` (`neueste()`) über alle Migrationen.
- **Nach jedem `drop` + `create` einer Funktion die Rechte ausdrücklich
  setzen**: `revoke all ... from public, anon, authenticated` für
  Hilfsfunktionen, `grant execute ... to anon, authenticated` für
  Spielfunktionen. Supabase gibt neuen Funktionen von selbst Ausführungsrechte
  für `anon`; eine neu angelegte Hilfsfunktion ist sonst offen (so geschehen mit
  `current_station` in Nachtrag 28, behoben in Nachtrag 31). `create or
  replace` mit gleicher Signatur behält die Rechte. Der Probelauf zum Nachtrag
  prüft die Rechte mit (Muster: `tools/pruefstand/rechte_db.py`).
- **Wo die heutige Fassung einer Funktion steht:** `supabase/schema/funktionen/<name>.sql`
  (je Funktion die Live-Fassung mit Rechten, dazu `tabellen/`, `sichten/` und in
  der `README.md` die Übersicht, welche Funktion offen, nur per PIN oder intern ist).
  Als Vorlage für eine Änderung dient diese Datei, nicht die Suche durch die
  Migrationen. Nach jeder eingespielten Migration `python tools/schema_abzug.py`
  laufen lassen und das Ergebnis mitcommitten; vor jedem Einspielen
  `python tools/schema_abzug.py --pruefen` (Exit 1, wenn der Ordner vom Live-Stand
  abweicht; Warnungen, wo Migrationen und Live nicht zusammenpassen). Beides liest
  nur aus den Systemkatalogen, nie Tabelleninhalte.
- Einspielen: `python tools/sql.py supabase/migrations/<datei>.sql`. Token in
  `%USERPROFILE%\.supabase\stadtjagt.token`. Das Skript bremst zerstörerische
  Anweisungen außerhalb von Funktionskörpern. Die Bremse in `sql.py` prüft auch
  `DO`-Blöcke, nur Funktionskörper nicht. Sie schützt vor Versehen, nicht vor
  Absicht: Strings mit `--`, zusammengesetzte Befehle und eine Funktion, die
  angelegt und dann aufgerufen wird, gehen durch. Tests: `python
  tools/test_sql_bremse.py`. Probeläufe (`*_db.py`) rufen `sql.ausfuehren`
  direkt auf und unterliegen der Bremse nicht.
- Reihenfolge beim Ausliefern: erst die Datenbank, dann die App.

### Testmodus und Testdaten
- `admin_set_test_mode` (Reiter Einstellungen): Check-in und Koffer-Code ohne
  Entfernung, jede Antwort zählt, keine Denkpause; der Koffer-Code selbst wird
  weiter geprüft. Rotes „Testmodus an“ in Admin und Team-Ansicht.
  „Spiel starten“ warnt, solange er an ist (bleibt beim Testen dauerhaft an,
  Entscheidung 19.09.2026).
- Mit Plätzen lässt er sich in keinem Zustand umschalten (Nachtrag 32,
  Meldung "Es gibt schon Plätze."); Ausweg ist „Fortschritt zurücksetzen“. Nach
  einem echten Spiel geht auch das Einschalten erst danach. Vor dem Event also
  erst zurücksetzen, dann ausschalten.
- Im Testmodus spielen alle Teams nur die Teststation (Nachtrag 28), und der
  Kompass-Wächter wirkt (Nachtrag 30).
- „Testdaten einfügen“ im Reiter Teilnehmende: 90 Namen mit „(Test)“;
  „Testdaten entfernen“ nimmt genau die wieder raus.

### Lokal testen
Bisher genutzt, liegt noch nicht im Repo:
- portables PostgreSQL 15 (ZIP von EnterpriseDB, kein Admin nötig) mit allen
  Migrationen und Seeds, Rollen `anon` und `authenticated` angelegt;
- eine kleine Brücke in Python, die `index.html` ausliefert, `config.js` auf
  sich selbst umbiegt und `POST /rest/v1/rpc/<fn>` an `psql` weiterreicht;
- Testskripte je Nachtrag (Koffer, Testmodus, Durchsicht, Mitlesen), unter
  anderem mit gleichzeitigen `submit_final`-Aufrufen;
- Oberfläche mit Chrome DevTools, GPS und Kompass per nachgebauten Ereignissen.

Syntaxprüfung der App mit Node (auf dem Privatrechner vorhanden):
```
node -e 'const h=require("fs").readFileSync("index.html","utf8");[...h.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].forEach(m=>new Function(m[1]));console.log("ok")'
```

### Regeln für Texte in der Oberfläche
- Echte Umlaute, keine Gedankenstriche (– —) in sichtbaren Texten.
- Teilnehmende werden mit Vornamen angesprochen (`vorname()`), Listen zeigen den
  vollen Namen.
- Kennungen wie Team-Codes, Uhrzeiten, Koordinaten brechen nicht um
  (`white-space: nowrap`).
- Tippziele mindestens 42 px.

---

## 10. Offene Punkte (Stand 19.09.2026, abends, Nachträge 1 bis 22 live)

- Rätsel, Lösungen und Ortshinweise der fünf Stationen fehlen (Platzhalter).
- Öffentliche Auslieferung des ganzen Repos (siehe 7.), neuer Koffer-Code.
- Echte Nummer für die Hilfe-Knöpfe statt `491720000000`.
- Live-PIN prüfen und wenn nötig verlängern (siehe 7. und §31).
- Hintergrund-Variante festlegen (umschaltbar im Reiter Einstellungen; aktiv ist
  A; B zeigt noch den Altstadt-Ausschnitt, Neuerzeugung siehe HANDOFF).
- Testumgebung und Testskripte ins Repo übernehmen.
- Probelauf draußen mit echten Handys, dabei die Punkte, die nur auf dem
  Gerät prüfbar sind (siehe HANDOFF, Offene Punkte).
- UI-Varianten A, B, C liegen als Mockup unter `mockups/ui-varianten/`,
  vorerst nicht gebaut; das bestehende Design wurde stattdessen verbessert
  (`mockups/ui-durchsicht/`).
- Gespeicherte Ideen für ein kniffligeres Spiel (Ort als Rätsel mit verborgener
  Entfernung, Hinweise plus Schlussrätsel statt sichtbarer Ziffern, versetzte
  Stationsreihenfolge je Team, Kompass entschärfen): siehe HANDOFF.md
  „Ideen für ein kniffligeres Spiel“. Entscheidung offen.

---

## 11. Nachträge 23 bis 26 (30.09.2026)

Einzelheiten und Entscheidungen je Nachtrag stehen in `HANDOFF.md`, die
Spezifikationen in `docs/superpowers/specs/`.

### Gruppenselfie (Nachtrag 25, abschaltbar)

`game_state.selfie_on`, Standard aus, geschaltet im Reiter „Fotos“.

- `submit_answer` ist unverändert und setzt `progress.solved_at`. Daran hängen
  Zeitmessung und Rangliste.
- Neu ist `progress.selfie_at`. Bei eingeschaltetem Selfie liefert
  `team_state` die Ziffer einer Station erst, wenn `selfie_at` gesetzt ist, und
  meldet die niedrigste gelöste Station ohne Foto als `selfie.pending`. Die
  sechste Ziffer und `allSolved` warten ebenfalls.
- Solange `selfie.pending` gesetzt ist, zeigt das Handy der Teamleitung den
  Selfie-Schritt statt der nächsten Station (`selfieHTML()`), Mitglieder sehen
  einen Hinweis.
- `team_selfie` speichert das Foto (JPEG, bis 700 KB, Vorschau bis 60 KB) und
  setzt `selfie_at`. `team_selfie_skip` setzt nur `selfie_at`: die Ziffer hängt
  nie am Netz. Ein nicht gesendetes Foto bleibt im `localStorage` und wird
  nachgereicht (`fotoNachreichen()`); "wird nachgereicht" steht nur da, wenn
  wirklich eines gemerkt ist (`sf.gemerkt`).
- Ersetzen geht für die zuletzt gelöste Station, bis an einer späteren
  eingecheckt ist.
- Album: `team_photo` mit Team-Code oder Geräte-Schlüssel.
  Spielleitung: `admin_photos`, `admin_photo`, `admin_set_selfie`,
  `admin_delete_photos`; das ZIP entsteht im Browser (`zipBauen()`).
- Fotos liegen in `station_photos`, mit Fremdschlüssel auf `progress`:
  Zurücksetzen, neu Auslosen und Leeren der Anmeldung nehmen sie mit. Das
  Löschdatum muss nach dem heutigen Prager Datum liegen, sonst wären alle Fotos
  sofort weg; gelöscht wird am gewählten Tag ab 1 Uhr (Winterzeit) bzw. 2 Uhr
  (Sommerzeit). Das schon gespeicherte Datum geht nur beim Ausschalten noch
  einmal durch (nach dem Löschtag), beim Einschalten nicht: ein altes Datum aus
  einer Probe wird am Eventtag abgelehnt. Ist `photos_delete_on` erreicht, löschen `team_state` und `admin_state` sie beim
  nächsten Abruf.
- Wird mitten im Spiel eingeschaltet, brauchen schon gelöste Stationen kein
  Foto mehr (`admin_set_selfie` setzt für sie `selfie_at`).

### Stationsname verschlüsselt (Nachtrag 26, je Station)

`stations.reveal_start_m` und `reveal_clear_m`; beide leer heißt unverschlüsselt.

- Nur die Anzeige: Der Name kommt im Klartext in `team_state`, das Handy
  verschleiert ihn nach dem eigenen Standort (`geheimStand()`).
- Zwischen den beiden Entfernungen rasten die Buchstaben ein, in zufälliger,
  je Name fester Reihenfolge (`geheimFolge()`). Der Ortshinweis erscheint erst
  mit dem lesbaren Namen (`stationsNameHTML()`).
- Schloss: der weiteste Stand je Station steht im `localStorage`
  (`sj.geheim.<team>.<position>`).
- Ohne freigegebenen Standort bleibt der Name verschlüsselt. Nach dem Check-in
  steht er im Rätsel-Kasten immer im Klartext.
- Testmodus: die Annäherung wird vorgespielt (3 s verschlüsselt, 7 s Auflösen).
- Spielleitung: „Bearbeiten“ einer Station zeigt eine Karte mit drei Kreisen
  (`stationsKarte()`, `ekZeichnen()`); `admin_save_station` hat dafür zwei
  Parameter mehr.

### Standort und Kompass

- **Ungefährer Standort:** Meldungen über ±1000 m verwirft das Spiel
  (`brauchbar()`). Kommt nichts Brauchbares, zeigt `grobHTML()`, wo man „Genauer
  Standort“ einschaltet.
- **Nach dem Neuladen:** `startGps(true)` hört auf Kompass-Ereignisse und bittet
  nur um den Tipp, wenn drei Sekunden nichts kommt. Am Vorhandensein von
  `requestPermission` lässt sich iOS nicht mehr erkennen, Chrome hat es auch.
- **Nach einer Pause** (Seite mindestens 3 s im Hintergrund, nur Android):
  Kompass gilt als unsicher, das Einmessen wird angeboten
  (`kompassNachPause()`).
- **Einmessen** ist ein Fenster über der Seite (`kalFensterHTML()`).
- **Zeichen im Kopf:** Kompass mit eigener Nadel, die überall mitdreht
  (`logoStart()`).
- **Bildschirm wach halten:** wird bei jedem Tipp erneut versucht.

### Spielleitung

- Reiter „Fotos“: Schalter, Löschdatum, Galerie, ZIP, Löschen.
- Karte: Strecken ohne GPS-Signal gestrichelt, ab zwei Minuten mit Dauer
  (`LUECKE_M`, `LUECKE_MS`). Im Testmodus werden auch Teams weit weg von der
  Route gezeichnet.
- „Freischalten“ fragt nach. Solange ein Finger aufliegt, wird nicht neu
  gezeichnet (`fingerSeit`).

### Neue Dateien

```
geraete-test.html, geraete-tests.js   Geräte-Test und seine Suite (gehört nicht zum Spiel)
vendor/qrcode.js                      QR-Generator für die Rückblick-Fernbedienung (MIT)
tools/testlaeufe.py                   Läufe des Geräte-Tests nach testlaeufe/ holen
tools/pruefstand/geraetetest.py       Geräte-Test mit gespielten Sensoren
tools/pruefstand/selfie.py, name.py   Selfie und verschlüsselter Name im Prüfstand
tools/pruefstand/selfie_db.py, name_db.py   Probelauf der Migration, nimmt alles zurück
supabase/migrations/20260930120000_geraetetest.sql          Nachtrag 23
supabase/migrations/20260930180000_gruppenselfie.sql        Nachtrag 25
supabase/migrations/20260930200000_name_verschluesselt.sql  Nachtrag 26
```

### Offene Punkte (Stand 30.09.2026)

Siehe den Kopf von `HANDOFF.md`: die Liste dessen, was nur am echten Gerät zu
klären ist, und was vor dem Event zurückgestellt werden muss (Testmodus aus,
Probedaten weg, Löschdatum für Fotos).

## 12. Nachtrag 27 und Design System (01.10.2026)

- **Design System:** `design-system/MASTER.md` (Regeln) und
  `design-system/index.html` (Ansicht, hell und dunkel). Neue Oberfläche hält
  sich daran: ein Orange pro Ansicht, Token statt Farbwerte, Schriftgrößen nur
  als `var(--fs-*)` (xs 13, s 15, m 17, l 19, xl 24, xxl 32, zahl 38/56,
  rad 32, schild 48). Ausnahme: Beschriftung der Hintergrundkarte `.topo`.
- **Hell/dunkel:** `themaBtn()` in jedem Kopf (`brand()`, Team-Kopf in
  `teamAnsicht`, Spielleitung neben den Aktionen), Aktion `thema` setzt
  `data-theme` auf `<html>` und merkt `sj.thema`, ohne neu zu zeichnen. Ein
  Skript im `<head>` setzt die Wahl vor dem ersten Zeichnen. Dunkle Token stehen
  zweimal: in `@media (prefers-color-scheme:dark)` mit
  `:root:not([data-theme="light"])` und als `:root[data-theme="dark"]`.
  Wer einen dunklen Token ändert, ändert beide.
- **Zahlenantwort:** `team_state` liefert `station.numeric`, dann bekommt
  `#tans` `inputmode="numeric"`.
- **„Wir sind da“:** `checkRest/checkWeit/checkText/checkNachziehen` halten den
  Knopf `#tcheck` mit der Entfernung aktuell, außerhalb des Radius als
  Nebenknopf `.btn.weit`.
- **Hochformat-Hinweis:** `#quer` nach `<main>`, `querPruefen()` aus `render()`
  und bei `resize`/`orientationchange`; ausgenommen Spielleitung,
  `S.gps.kal`, `S.hoch`, `S.gross`.
- **Kennungen einzeilig:** Werte mit Einheit („etwa 60 m“) stehen in
  `white-space:nowrap`.
- Prüfen: `python tools/pruefstand/kritik.py`; der Prüfstand lässt `sj.thema`
  beim Laden stehen.
- **Ziffer im laufenden Spiel ändern (02.10.):** Haben Teams die Station schon
  gelöst (`t.solved >= position`, alle laufen dieselbe Route), fragt `a-save`
  über `DANGER.ziffer` nach; gespeichert wird in `stationSpeichern()`. Das
  Getippte hält `confirm.felder`, `a-dlg-cancel` schreibt es über
  `S.felderZurueck` nach dem Neuzeichnen zurück. Test:
  `python tools/pruefstand/ziffer.py`.
- **Teststation (Nachtrag 28):** `stations_alle` mit `route`, Sicht `stations`
  (aktive Route über `aktive_route()`); alle Spielfunktionen lesen die Sicht.
  `admin_state` liefert `stations` (immer echt, zum Bearbeiten), `testStation`,
  `route`, `aktiveStationen`; `admin_photos` beide Routen mit `route`,
  `admin_photo(…, p_route)`. Client: `alleStationen(st)`, `aktiv(st)`,
  `stationZeile(s, st)`, `TEST_START`, `ANZ(st)` für Schloss und Texte.
  Neue Spalten an `stations_alle`: danach die Sicht mit `create or replace`
  neu anlegen (siehe Kopf der Migration 20261002120000).
- **Kompass-Wächter (Nachtrag 30, 03.10.):** `kompass-waechter.js`
  (`KompassWaechter(opt)` mit `gyro`, `kompass`, `pause`, `einmessen`; Getter
  `urteil`, `versuche`, `prueft`, `vorbelastet`; `onWechsel` nur bei Änderung).
  In `index.html`: `S.gps.waechter`, `waechterGrund`, `waechterSchlecht()`,
  `waechterRuht()` (senkrecht, Bildschirm unten, iOS `kompassRoh`
  „kalibrieren“, `nachPause`), `motionH` (Drehung um die Senkrechte),
  Gedächtnis `sj.kompass`. Anzeige: `kompassFolgt()`, `kompassKlasse()`,
  `kompassChip()`, `waechterHinweisHTML()`, `laufrichtung()` (Anker > 8 m und
  > Genauigkeit, gilt 30 s). Wirkung nur bei `testMode`. Meldung:
  `maybeReport` schickt `p_kompass`, eine Meldung zur Zeit (`g.meldet`),
  Wiederholung ohne `p_kompass` nur bei PGRST202. Spielleitung:
  `zustandHTML` zeigt den Vermerk bei Position < 3 min. Prüfen:
  `python tools/pruefstand/waechter.py`, Probelauf `waechter_db.py`.

## 13. Bugjagd 03.10.2026 (Nachtrag 31 und 32)

- **Rechte:** `current_station(uuid)` ist wieder für anon und authenticated
  gesperrt (Nachtrag 31). Nach jedem drop + create einer Funktion die Rechte
  ausdrücklich setzen (§9). Probelauf `tools/pruefstand/rechte_db.py` prüft
  alle internen Hilfsfunktionen.
- **`rpc()`:** bricht nach 15 s ab (Fotos 60 s) wie bei einem Netzfehler;
  Netzfehler tragen `netz: true`, die Meldung `kind: "netz"`, und `netzOk()`
  räumt sie nach der nächsten guten Antwort ab. Fehler tragen den
  PostgREST-Code als `e.code`.
- **Teamleitung ohne Code:** bei Netzfehler Meldung und neuer Versuch im
  10-s-Takt (`leitungOhneCode`, `S.team.ohneNetz`).
- **Spielleitung:** `koordAusFeldern()` zerlegt ein Koordinatenpaar im Feld
  Breite immer (Station, Teststation, Startpunkt); Enter im Formular geht an
  den Knopf mit `data-enter-ziel`; `felderFrisch` nur, wenn neu gezeichnet wird.
- **Standort:** Fehler Code 2 nach einem ersten Fix beendet die Ortung nicht
  mehr, der letzte Punkt bleibt mit seinem Alter stehen.
- **Merker je Station:** `merkerTeil()` hängt Route (test/echt) und
  Spielbeginn an die Schlüssel von `sj.geheim.*` und den Fotos, damit ein
  Testlauf nichts ins echte Spiel trägt.
- **Datenbank (Nachtrag 32):** `register_participant(p_name, p_token)`,
  `admin_set_test_mode` mit Sperre bei Plätzen, `submit_answer` mit leerer
  Antwort, `device_test_save` mit Formprüfung. Generator
  `tools/migration_bugjagd2.py`, Probelauf `tools/pruefstand/bugjagd2_db.py`.
- Prüfen: `python tools/pruefstand/bugjagd2.py`.

## 14. Code-Review 15.10.2026 (Nachtrag 34)

- **"Braucht dich":** kein GPS, GPS älter als 5 min, Denkpause nach dem
  3. Fehlversuch (`lockedUntil` in der Zukunft, Warnung "Denkpause bis
  HH:MM"), mindestens 2 Fehlversuche. Verfällt die Denkpause, gilt wieder die
  normale Regel.
- **Datenbank (Nachtrag 34, `20261015090000_namenssuche_grenze.sql`):**
  `lookup_participant` sucht über 60 Zeichen (nach `norm`) nur genau; die
  Tippfehler-Suche überspringt Kandidaten, deren Länge weiter als die erlaubte
  Distanz abweicht, ohne `name_abstand`. Probelauf
  `tools/pruefstand/namenssuche_grenze_db.py` (`--ohne` zeigt den alten Stand).
- **Karte der Spielleitung:** eine verworfene Leaflet-Karte wird mit
  `karteAbbauen()` (`map.remove()`) abgebaut; Auswahl eines Teams im Reiter
  Karte und Teams zeichnet nicht neu (`auswahlZeigen()`). Verlässt die
  Spielleitung den Reiter Zeitachse, stoppt das Abspielen und der Zeitpunkt
  steht auf jetzt.
- **Handy:** Erfolg von Einchecken und Antwort steht in der Leiste; Hochhalten
  endet, sobald sein Fenster nicht mehr gezeichnet ist (etwa nach Spielende).
- Prüfen: `python tools/pruefstand/review1510.py`.

## 15. Ausfallsicherheit (Nachtrag 35, 16.10.2026)

Spezifikation `docs/superpowers/specs/2026-10-15-ausfallsicherheit-design.md`,
mit den Änderungen aus der Gegenprüfung (gehen der Spezifikation vor).

- **Lokal statt CDN:** Leaflet 1.9.4 aus `vendor/leaflet-1.9.4/`
  (`loadLeaflet()`), Schriften als `@font-face` mit `vendor/fonts/*.woff2`
  (latin und latin-ext, `font-display: swap`).
- **Service Worker `sw.js`** (Scope des Ordners, registriert am Ende des
  App-Skripts nur auf `./` bzw. `./index.html`, über https oder lokal,
  `updateViaCache: "none"`; der Prüfstand mit `app.html` bekommt keinen):
  Hülle (index.html unter dem Schlüssel `./`, `config.js`,
  `kompass-waechter.js`) Netz zuerst mit `cache: "no-cache"` und 4 s Grenze,
  sonst der Cache, der Abruf legt im Hintergrund ab; Navigation per URL, nie
  das Request-Objekt im Modus navigate. Schriften, Leaflet, QR Cache zuerst;
  Hintergründe aus dem Cache und nachgeladen. Supabase, RPCs, Kacheln,
  Nicht-GET und andere Seiten im Ordner (Geräte-Test, Mockups, tools/) gehen
  unberührt ans Netz. Caches `sj-huelle-1`, `sj-dauer-1`; aufgeräumt werden
  nur Caches mit `sj-*` (CacheStorage gilt für den ganzen Origin). Die Nummer
  steigt nur, wenn sich Liste oder Strategie ändern. Dateien unter `vendor/`
  sind über den Namen versioniert: wer eine tauscht, gibt ihr einen neuen
  Namen. Kein Manifest, kein Installieren-Hinweis. Notausgang
  `tools/sw-aus.js` (löscht nur `sj-*`, meldet die eigene Registrierung ab).
- **Speicher und Denkpause (Audit 25.10.):** `LS`/`SS.setItem` werfen nie, auch
  nicht bei vollem Speicher. Die Denkpause rechnet die Restzeit beim ersten
  Sehen aus (höchstens 120 s, eine schiefe Handyuhr verlängert sie nicht), das
  Ende ist Empfangszeit `Date.now()` plus Rest, verglichen wird mit
  `Date.now()`. Nicht `performance.now()`: das steht auf iOS und Android still,
  solange das Handy gesperrt ist.
- **Datenbank-Änderungen bleiben mit der vorigen App-Fassung verträglich**
  (neue Parameter nur mit `default`, keine Felder aus Antworten entfernen):
  alte Fassungen laufen eine Weile weiter (offener Tab, Laden im Funkloch).
- **Letzter Stand:** `teamStandSetzen` merkt `sj.letzter.team`
  (`{ code, at, state }`), `mitlesen()` merkt `sj.letzter.mit`
  (`{ key, at, pub, mit }`). Scheitert beim Start der Abruf mit `netz: true`,
  nimmt `letzterStand()` den gemerkten Stand, wenn Code bzw. Schlüssel passen,
  er höchstens 12 h alt ist und das Spiel `drawn` oder `running` ist;
  `S.zuletzt = at` (oben "Stand 13:27"). Gelöscht von `standVergessen()` bei
  Abmelden, Abgeben, `codeUngueltig()`, `nameNochDa()` und `leitungNochDa()`.
  Die Spielleitung merkt nichts (Lösungen).
- **`rpc()`:** HTTP 5xx und Antworten, die kein JSON sind, werfen
  `keineVerbindung()` (`netz: true`), wie ein Funkloch. `S.zuletzt` nur bei
  einer guten Antwort.
- **Eingaben ohne Netz** (`t-check`, `t-answer`, `t-final` über `eingabe()`):
  Meldung "Keine Verbindung. Tippt noch mal, sobald ihr Netz habt. Doppelt
  zählt nichts." in der Leiste, `S.offen = { act, phase }`. Der nächste
  `team_state` gleicht in `teamStandSetzen` ab (`abgleich()`): Phase weiter
  ergibt die Erfolgsmeldung (Angekommen, Ziffer, Platz), sonst "Wieder Netz.
  Tippt noch mal.". Kein automatisches Nachreichen außer dem Selfie. Die
  Antwort schickt `p_position` (Rückfall ohne bei PGRST202). Selfie: zeigt ein
  Abruf das Foto, ist "Erneut senden" weg ("Foto ist drin.").
- **Datenbank (Migration `20261016090000_eingaben_wiederholen.sql`, Generator
  `tools/migration_eingaben.py`):** `progress.last_wrong`; dieselbe falsche
  Antwort zählt nicht noch einmal und bekommt dieselbe Antwort.
  `submit_answer(p_code, p_answer, p_position default null)` (drop + create,
  Rechte ausdrücklich): ist das Team weiter, nie gegen das nächste Rätsel
  prüfen ("Diese Station ist schon gelöst.", "Das Rätsel hat gewechselt. Lest
  es noch mal."). `check_in`: schon eingecheckt gibt die Erfolgsantwort ohne
  neue Entfernungsprüfung.
- **Version:** `nav()` hängt `versionZeile()` an, "Version 15.10., 22:26" aus
  `document.lastModified` (Last-Modified von Pages; weniger als 5 s vor dem
  Laden: keine Zeile). `versionPruefen()` fragt per HEAD beim Zurückkehren in
  die App und höchstens alle 10 Minuten aus dem 10-s-Takt; neuer: Link "Neue
  Version laden", ohne Neuzeichnen, nie Neuladen von selbst.
- **Notfallmappe:** Reiter Stationen, Knopf "Notfallmappe" (`S.admin.mappe`),
  `mappeHTML()` nur aus `admin_state` im Browser. Koffer-Code aus den
  Stationen der echten Route (`mappeCode()`, nicht `caseCode`), Haken im
  Laufzettel nicht im Testmodus, "Daten vom" aus `S.admin.stateAt` (letzter
  `admin_state`). `.papier` setzt helle Token, `@media print` druckt nur das
  Blatt und jede Ansicht hell.
- **Prüfen** (Prüfstand, im Vordergrund mit Timeout): `lokal.py` (Leaflet und
  Schriften lokal), `version.py`, `mappe.py`, `funkloch.py` (Schalter
  `window.__netz` in `mock.js`), `offline.py` (Service Worker, mock.js inline,
  Prüfserver unter `/Stadtjagt/` stoppbar). Probelauf
  `tools/pruefstand/eingaben_db.py` (`--ohne` rot). Am Handy (iPhone Safari,
  Android Chrome, alle Geräte der Spielleitung): mit Netz laden, Flugmodus, neu
  laden (letzter Stand), Eingabe im Flugmodus (Meldung), Flugmodus aus
  (Abgleich), Push und Neuladen (Version wechselt), kein
  Installieren-Hinweis, Notfallmappe am iPad als PDF; Notausgang einmal auf
  iPhone und Android proben.

## 16. Rückblick-Show (Nachtrag 36, 16.10.2026; Fassung v2 vom 17.10.2026)

Spezifikation `docs/superpowers/specs/2026-10-15-rueckblick-show-design.md` mit
allen Nachträgen (die vom 17.10. ersetzen den alten Ablauf); Vorlage für Aussehen
und Verhalten `mockups/rueckblick-v2/index.html`; Kritik und Muss-Befunde
`docs/superpowers/specs/2026-10-17-rueckblick-kritik.md`; Gestaltung
`design-system/pages/rueckblick.md`. Nach dem Spielende zeigt ein Beamer (16:9)
den Rückblick, gesteuert von der Spielleitung. Keine neue RPC, keine Migration.

- **Ablauf:** Splash mit Kompass (hält als Startbild), Fun Facts (drei Kacheln:
  Personenkilometer, Schritte, Kalorien; Halt auf den Brathähnchen, Weiter
  schaltet auf Liter Bier), Die Gruppen (nur bei mehr als einer Startgruppe:
  Teams je Gruppe mit Tier und Namen, Ausgang: die Kreise drehen sich zu „?“ und
  fliegen auf die Ringplätze am Start), ein anonymer Zeitraffer (70 s, Laufzeit
  ab 0:00, „im Ziel x von n“, Kamera um alle Köpfe und den Start, „?“-Köpfe,
  graue Routen, Kopf springt beim Lösen, Ankerlinien im Ring; seit 18.10.
  gibt es keinen Check-in-Umkreis mehr auf der Karte, nur die Stationen),
  Rangliste Teil 1 (alles rattert, Halt; Weiter
  deckt die Plätze ab 4 von unten auf, rechts der Abstand zum Ersten; die
  Zeiten der ersten drei rattern weiter, auch wenn Teil 1 am Ende hält), Awards
  (Auftakt, bis zu sechs, Koffer-Teams ohne Award), Rangliste Teil 2 (die
  Zeiten der ersten drei rasten ein), Drei Spalten (Platz 2, 1, 3 mit Zeit und
  Weg, verdeckte Teams als Reihe darunter), Platz 3, Platz 2, Platz 1 (je Halt
  davor und danach, Platz 1 eskaliert), Siegerbild, Abspann (zufällige
  Fotorolle, endlos, 40 px/s, OSM-Nennung klein). **Nichts läuft von selbst
  durch:** jedes Kapitel hält am Ende („…, wartet auf Weiter“), nur der Abspann
  ist endlos. Weiter am letzten Halt kurz vor dem Kapitelende (Splash, nach dem
  Aufdecken, Siegerbild) geht gleich ins nächste Kapitel.
- **Steuerung:** Tasten wie im Mockup (Leertaste, K, F5, Pfeile, Bild auf/ab,
  Enter, N, P, Pos1, Ende = Rangliste, F, B/., T, R = Rand für Fernseher, H).
  Schutz: Weiter in den ersten 600 ms nach einem Wechsel (auch nach dem Lösen
  eines Halts) und gehaltene Tasten wirken nicht, zu frühes Weiter springt auf den Halt, während des Aufdeckens
  wirken Weiter und Zurück nicht (M2), Weiter setzt aus Pause und Schwarzbild
  fort (M3), im Durchsehen startet nichts, Starten baut die Kapitel neu (M8).
  Leiste unten nur bei Mausbewegung, pausiert bleibt sie stehen; Klick und
  Ziehen an jede Stelle wie bei einem Video, Tooltip mit Kapitel und Zeit.
  Schalter im Vorbereiten: Gruppenfotos, Halt vor und nach jedem Koffer-Platz,
  Rand für Fernseher, Bewegung reduzieren (Bewegung ist immer an, auch wenn der
  Laptop reduzierte Bewegung meldet). Direktsprünge zu jedem Kapitel.
- **Verlassen (M5):** Zurück im Browser, Maus-Seitentaste und „Zur
  Spielleitung“ fragen erst („Rückblick verlassen? Die Fotos werden danach neu
  geladen.“, Bleiben/Verlassen; Verlassen schaltet erst schwarz), Neuladen
  fragt der Browser (`beforeunload`). Das zuletzt gezeigte Kapitel steht in
  `sessionStorage` (`sj.rb.kapitel`); nach einem Neuladen bietet Vorbereiten
  „Weiter bei …“ an. Eine direkt geänderte Adresse schließt die Show ohne Frage.
- **Dateien:** `rueckblick.js` (eine Funktion, nichts global außer
  `RueckblickShow` und der Prüfhilfe `RB`), `rueckblick.css` (alle Regeln unter
  `#rueckblick`, Token `--park`, `--strasse`, `--fluss`, `--anon`, `--ring` und
  die Bühnenstufen `--bs-*` gelten nur dort) und `rueckblick-karte.js` (1,8 MB,
  `window.PRAG_KARTE`). `rueckblickLaden()` in `index.html` lädt alles erst beim
  Öffnen, mit `?v=` aus `VERSION`; `host.api` gegen `API` verhindert gemischte
  Fassungen. Nicht im Service Worker (die Handys tragen nichts davon).
- **Route:** `#/rueckblick` (PIN aus `sj.pin` oder eigenes PIN-Feld),
  `#/rueckblick/probe` (Beispieldaten mit drei Startgruppen, keine Abrufe von
  Spieldaten, „Probe“ im Splash und in der Leiste; die Fernbedienung, §17,
  geht nach dem Aktivieren mit PIN auch hier über die Datenbank). Knopf „Rückblick“ im Admin-Kopf und
  unter der Zeitachse bei `finished`.
- **Schutz vor dem Neuzeichnen:** eigener Container `#rueckblick` am `body`,
  `#app` ist `inert`; `render()` und `refresh()` kehren bei `S.view` mit Präfix
  `rueckblick` sofort zurück; die Knöpfe der Show tragen kein `data-act`.
- **Laden (`laden()`):** `admin_state` (Sperre vor dem Spielende und im
  Testmodus), `admin_tracks` ohne `p_since`, `admin_photos` (nur `route =
  echt`), je Foto `admin_photo` drei gleichzeitig: erster Versuch voll mit 20 s
  Zeitlimit, dann noch einmal voll, dann Vorschau. Nach 20 s erscheint „Ohne die
  restlichen Fotos weiter“; Vorbereiten nennt fehlende Fotos mit Team und
  Station und bietet „Erneut versuchen“. Ladezeile ohne Listenraster. „Alles
  geladen“ erst nach Karte und allen Schriftschnitten (Mustertext mit
  latin-ext); scheitert das Rastern der Karte, warnt eine Zeile („Karte nicht
  vorbereitet, die Kartenkapitel ruckeln“, Erneut versuchen). Ohne Netz:
  „Keine Verbindung zum Server. Prüfe das WLAN und versuche es erneut.“
- **Aufbereiten (`aufbereiten()`, reine Funktion):** Startgruppen vorbereitet:
  liefern die Daten je Team `startedAt` (oder `startGroup`), gilt dessen Start,
  alle Zeiten wandern auf 0:00 und gewertet wird nach Gesamtzeit; heute starten
  alle mit dem Spiel (eine Gruppe, Kapitel „Die Gruppen“ entfällt, Wertung wie
  `finishedAt` minus Spielstart). Je Team: Punkte nur bis 2 min nach dem
  Koffer-Code (M6, auch für die Kilometer), Ausreißer aus einem bis drei Punkten
  fallen weg (S15, eine Tramfahrt bleibt), Lücken gestrichelt, Ausdünnen auf
  8 m (S14; im Stand bleibt der letzte Punkt vor dem Aufbruch, damit der Kopf
  steht), Check-ins und Lösungen ohne GPS-Punkt innerhalb von 3 min und ein
  Startpunkt vor einem GPS-Beginn später als 5 min kommen als gestrichelte
  Punkte dazu (M7; Vorbereiten: „Tiger: GPS nur bis 14:25, danach aus den
  Check-ins“). Gleichstand in derselben Sekunde: „0,3 s vor Platz 2“ (K12). Der Abstand zum
  Ersten (Rangliste, Moderation, "vor Platz 2") wird aus einzeln auf Sekunden
  gerundeten Zeiten gebildet, damit er zu den angezeigten Zeiten passt. Ab
  13 Teams Ring mit 16 Plätzen, ab 14 Rangliste in zwei Spalten (K11).
  Uhrzeiten in `Europe/Prague` (K14).
- **Awards:** aus Spuren und Check-ins (Navi, Sightseeing, Rätselfüchse,
  Philosophen, Sprinter, Flaneure), je Team höchstens einer, ein Award fällt
  weg, wenn weniger als drei Teams die Kennzahl haben. Tempo nur aus Stücken von
  mindestens 60 s und 100 m, Weg und Zeit desselben Stücks; Punkte mit
  Genauigkeit über 25 m zählen nicht, falls die Daten sie tragen
  (`admin_tracks` liefert heute keine Genauigkeit).
- **Bildrate:** Karte einmal gerastert, `zeichneKarte()` nur bei Änderung,
  Spuren in Stücken zu 16 Punkten (mit 48 und spärlichen Punkten 31 bis 41
  Bilder/s), Überblendung nach echter Zeit (kein Halt friert sie ein). Gemessen
  17.10.: 60 Bilder/s in allen Kapiteln, auch mit 6.000 Punkten je Team.
- **Ausgenommene Fotos** stehen als `teamId:position` im `sessionStorage`
  (`sj.rb.aus`); Fotos nur als Blob-URL im Speicher, nie in `localStorage`.
- **Texte der App:** Die Show bleibt eine Überraschung (Friedrich 22.12.2026): Teilnehmende lesen nirgends „Rückblick“ oder
  „Abendessen“. Wer Fotos und Standort sieht, steht trotzdem da, das ist der Datenschutzhinweis: „nach dem Spiel auch die
  anderen Teams“ (Anmeldung, Selfie-Schritt, Standort-Zeile). Nur der Reiter Fotos der Spielleitung nennt den Rückblick.
  Warnung zum Löschdatum im Reiter Fotos schon im laufenden Spiel.
- **Ablauf am Abend:** Vorbereiten und „Fotos durchsehen“ am Laptop, bevor der
  Beamer gespiegelt wird; Rückblick vor dem Essen mit Netz laden, Tab offen
  lassen; „Standortdaten löschen“ erst nach der Show, danach die Fotos.
- **Prüfen:** `tools/pruefstand/rueckblick.py` (15 Gruppen: Texte, Sperren und
  PIN, Laden, Kapitel, Aufbereiten, Tasten und Schutz, Neuzeichnen, ohne Netz,
  Fotos, Bühne 1920x1080 und 1280x720 hell und dunkel, Probe, Verlassen,
  Bildrate, Awards gegen eine Rechnung in Python, Feinschliff §30; Bildschirmfotos nach `RB_SHOTS`
  oder `tools/pruefstand/shots`). Szenarien `rueckblick*` in `mock.js`, darunter
  `rueckblick-dicht` (6.000 Punkte je Team) und `rueckblick-niemand`; Schalter
  `window.__fotoFehler`, `__haengt`, `__netz`, `__rbGeduld`. Am Gerät: einmal
  `#/rueckblick/probe` auf dem Beamer des Restaurants, Lesbarkeit aus der letzten
  Reihe, Klicker.

## 17. Handy als Fernbedienung der Rückblick-Show (Nachtrag 37, 17.10.2026)

Spezifikation: `docs/superpowers/specs/2026-10-15-rueckblick-show-design.md`,
Nachtrag „Fernbedienung“. Die Show läuft am Laptop wie in §16; das Handy der
Spielleitung steuert sie zusätzlich und zeigt eine Moderationshilfe. Die Show
bleibt ohne Handy voll bedienbar (Tastatur, Presenter).

- **Seite:** `rueckblick-fernbedienung.html` im Repo-Wurzelordner, mobile first
  (390 px Hochformat, auch 360 px ohne seitliches Scrollen), Farben und Schriften
  der App (`vendor/fonts`), hell/dunkel über `sj.thema` wie die App, Zugang aus
  `config.js`. PIN der Spielleitung, nur in `sessionStorage` (`sj.pin`), nie in
  der Adresse. Bedienfeld unten: großer „Weiter“ (104 px, im Vorbereiten
  „Start“), daneben „Zurück“, darüber „Pause“/„Abspielen“, „Schwarzbild“/„Bild
  zeigen“, „Zum Ende“ (erst der zweite Tipp binnen 4 s wirkt: „Springt zur
  Rangliste. Noch einmal tippen.“, wie die Taste Ende). Kurzes Vibrieren und
  sichtbarer Druck, Rahmen am Knopf, bis die Show den Befehl ausgeführt hat.
  Im Halt und Endhalt wirkt `pause` nicht, der Knopf ist dort deaktiviert; dort
  gibt es nur Weiter. Die Leertaste am Laptop bleibt unverändert.
  Doppeltipp: solange ein Befehl unterwegs ist und 400 ms danach zählt kein
  Tipp. Wake Lock, solange die Seite offen ist. Ohne verbundene Show sind die
  Knöpfe gesperrt.
- **Statuskarte:** „Show verbunden“ (letzte Meldung der Show höchstens 6 s alt),
  „Keine Show gefunden“, „Keine Verbindung zum Server“; Kapitel, Zustand
  („wartet auf Weiter“, „Pause“, „Schwarzbild an“, „läuft“), „Kapitel 7 von 18“,
  Fortschritt und Zeit wie in der Leiste. In der Probe heißt der Kopf
  „Rückblick, Probe“.
- **Moderationskarte (nur am Handy, nie am Beamer):** die Show berechnet je
  Kapitel kurze Bausteine (`moderation()` in `rueckblick.js`) und schickt sie mit
  dem Stand: vor dem Aufdecken „Als Nächstes wird Platz 3 aufgedeckt: Tiger,
  8 Leute (Anna Kaya, Elif Keller, …), Zeit 1:30:20, 6:47 hinter dem Ersten.“ und
  „Danach: Platz 2.“; nach dem Aufdecken Zeit, „Kofferübergabe an Tiger,
  Teamleitung …“ und alle Namen; Awards „Navi auf zwei Beinen: Delfin, nur 8 %
  Umweg vom idealen Weg.“ (schon am Ende des Kapitels davor als „Danach: …“);
  Fun Facts mit den Zahlen und „Weiter schaltet auf … Liter Bier.“; Rangliste,
  Zeitraffer („Läuft. Gleich: Rangliste.“), Siegerbild, Abspann („Läuft
  endlos.“). Texte ohne Gedankenstrich und Mittelpunkt, Teamnamen am Handy nur
  als Text (nie HTML).
- **Weg der Befehle (kein Realtime, nur Abfragen):** das Handy schreibt
  (`rb_befehl`), der Laptop holt im 1-s-Takt (`rb_poll`, eine Anfrage zugleich,
  nichts im Bild-Takt) und führt den Befehl aus wie die Taste (`fernBefehl`:
  `weiter`, `zurueck`, `spielPause`, `schwarz`, `zumEnde`, `starten` nur im
  Vorbereiten; dieselben Sperren M1, M2, M3, M8; im Schwarzbild holt jeder
  Befehl außer Schwarzbild erst das Bild zurück; bei offener Rückfrage
  „verlassen?“ nichts). Stand der Show (`rb_status_setzen`) bei jeder Änderung
  von Kapitel, Zustand oder Befehlsnummer und sonst alle 4 s; das Handy liest im
  1-s-Takt (`rb_status_holen`), verdeckt alle 5 s. Beim Öffnen übernimmt die Show
  den Zähler (`p_seit = null`): ein Befehl von vorher wirkt nicht. Beim
  Verlassen löscht `rb_ende` Stand, Moderation und Befehl. Fehler der Abrufe
  bleiben still (nächster Takt); ohne die Migration (PGRST202) fragt die Show
  nicht weiter und das Vorbereiten sagt es; falsche PIN schaltet die
  Fernbedienung aus.
- **Vorbereiten:** Block „Handy als Fernbedienung“ rechts neben dem Panel (nicht
  darin, das Panel wird nicht kleiner): QR-Code des Links (ohne PIN),
  „PIN am Handy eingeben“, „Handy verbunden“, sobald das Handy in den letzten
  10 s abgefragt oder einen Befehl geschickt hat. **Probe:** dieselbe
  Fernbedienung über die Datenbank, mit den Demo-Teams in der Moderation; der
  Block fragt beim Aktivieren die PIN der Spielleitung ab (nur
  `sessionStorage`), ist sie aus der Spielleitung schon da, läuft sie gleich.
- **Datenbank (Migration `20261017090000_rueckblick_steuerung.sql`):** Tabelle
  `rueckblick_steuerung` (eine Zeile, `id = 1`: `nr`, `befehl`, `befehl_um`,
  `status` jsonb, `status_um`, `handy_um`), RLS an, für anon und authenticated
  gesperrt. Funktionen, alle `security definer` mit `require_admin` und
  ausdrücklichen Rechten: `rb_befehl(p_pin, p_befehl)` (feste Liste weiter,
  zurueck, pause, schwarz, start, ende; 250 ms Mindestabstand, sonst `ok false`),
  `rb_poll(p_pin, p_seit)` (`{nr, befehl}`; älter als 30 s: `befehl null`;
  nichts Neues: `null`), `rb_status_setzen(p_pin, p_status)` (Objekt, höchstens
  20 KB; antwortet `handy_alter_s`), `rb_status_holen(p_pin)` (`{status,
  alter_s}`, merkt `handy_um`), `rb_ende(p_pin)`. Die Nummer bleibt bei
  `rb_ende`. Keine Spielfunktion und nicht die Sicht `stations` berührt.
- **Service Worker:** lässt die Seite in Ruhe (Navigation nur auf `./` und
  `index.html` abgefangen); sie braucht Netz.
- **Prüfen:** `tools/pruefstand/fernbedienung.py` (Show und Handy zugleich, rb_*
  über `page.route` auf ein gemeinsames Python-Objekt nach der Migration; PIN,
  Start, Weiter, Doppeltipp, Zurück, Pause, Schwarzbild, Zum Ende, Stand folgt
  auch Tasten am Laptop, Moderation vor Platz 3, „Keine Show gefunden“ nach
  6 s, alte Befehle, `rb_ende`, Server 500, Bildrate, Probe, 390 und 360 px,
  Tippziele, hell und dunkel; Bildschirmfotos `fern-*.png` nach `FERN_SHOTS`).
  Probelauf `tools/pruefstand/rueckblick_steuerung_db.py` (mit `--ohne` rot).
  Bekannte Grenze: zwei Befehle innerhalb derselben Sekunde, dann wirkt nur der
  letzte (eine Zeile, kein Puffer).

## 18. Startbild beim ersten Öffnen (27.10.2026)

- **Wann:** nur beim allerersten Öffnen auf einem Handy (`sj.intro` in
  `localStorage`, gesetzt schon beim Start des Intros). Nie bei der
  Spielleitung (`#/admin`) und in der Rückblick-Show; Anmeldung, Teamleitung,
  und Mitglied bekommen es. Ohne Speicher (gesperrt) kommt es bei
  jedem Neuladen.
- **Start:** Das Startbild steht sofort (Papier, `#app` unsichtbar dahinter),
  alle Animationen angehalten auf ihrem ersten Bild. Los geht es 0,5 s nach dem
  vollständigen Laden der Seite (`load`, Friedrich 27.10., erst 1 s, dann nach
  den Varianten 0,5 s); ein Tipp vorher
  beendet es ebenso.
- **Ablauf, 4,9 s (seit 22.12.2026 Variante C "Die Route", Friedrichs Wahl aus fünf):** `introRoute()` fliegt über
  Stadtplan B, eine Linie folgt echten Straßen und Brücken, fünf Marken springen auf, drehen sich zusammen und werden zum
  Ring des Kompasses. Die Marken sind erfunden und verraten keine Station. Bei 3,75 s misst `introLanden()` das Logo
  `#app .flag` und die Überschrift `#app .brand h1` und lässt Kompass und Schriftzug in 0,9 s genau dorthin fliegen; heißt
  die Überschrift nicht "Stadtjagd" (Teamleitung: Teamname), blendet der Schriftzug aus. Der Rest der Seite kommt von
  unten (`body.intro-landet`). Animiert werden nur `transform` und `opacity`, dazu Linie und Ring; der Stadtplan ist ein
  einmal gezeichnetes Bild (`introKarte()`) in den Farben der aktuellen Darstellung.
- **Schlechtes Netz:** Das Intro wartet nach dem Laden höchstens 2 s auf `hintergrund/b.svg` (`INTRO_KARTE_MS`) und läuft
  sonst auf Papier los. Ist auf dem Server ein anderer Hintergrund als B gewählt, blendet die Karte am Ende um.
- **Die App wartet nicht:** sie lädt und zeichnet dahinter normal
  (`body.intro`: `#app` unsichtbar). Ein Tipp beendet das Intro sofort
  (`introEnde()`). "Bewegung reduzieren": Logo
  und Schriftzug stehen, die Seite blendet in 1,2 s ein.
- **Kopf:** die Ansichten für Teilnehmende zeigen nur Logo und "Stadtjagd",
  ohne Unterzeile ("Anmeldung offen", "Das Spiel läuft" usw. sind weg);
  `brand(sub)` zeigt die Unterzeile nur noch bei der Spielleitung und im
  Rückblick-Fehler.
- **Prüfen:** `tools/pruefstand/intro.py` (Port 8872). `mock.js` merkt das
  Intro als gesehen, damit es keine andere Prüfung verdeckt; `&intro=1` in der
  Adresse zeigt es.

---

## 19. Rollen und Akku (Nachtrag 39, 29.10.2026)

Plan mit den Entscheidungen F1 bis F7: `docs/superpowers/plans/2026-10-29-rollen-akku.md`.
Migration `20261029120000_rollen_akku.sql`, Prüfung `tools/pruefstand/rollen_akku.py` (Port 8873) und
`rollen_akku_db.py` (Probelauf).

- **Rolle vom Server:** `member_state` liefert `ichLeite`. `rolleNachziehen()` schaltet ein Handy mit
  Geräte-Schlüssel ab `drawn` von selbst in die Leitungsansicht, mit dem Hinweis „Du leitest jetzt Team …“.
  Wer die Leitung verliert, wechselt über `leitungNochDa` und `rolleWechseln("mitglied", …)` in die
  Team-Ansicht für Mitglieder; GPS läuft weiter. Das Notweg-Tablet (`sj.hand`) schaltet nie um. Beides gilt
  im echten Spiel wie im Testmodus (F2, F4).
- **Leitung abgeben (F1):** Fenster mit den Personen zum Antippen (`waehlbar`): nur selbst Angemeldete, Handys
  gerade offen zuerst, dazu Akku oder „Handy gerade nicht offen“. Im Takt zieht sich nur die Liste nach
  (`uebergabeListeNachziehen`), die Seite zeichnet sich nicht neu.
- **Akku lesen:** `akkuStarten()` nutzt `navigator.getBattery`, nur für Teilnehmende, nie an der Spielleitung.
  iPhone und Firefox geben nichts heraus, dort bleibt der Wert leer. Gemeldet wird mit
  `member_state(p_token, p_akku, p_laedt)`, siehe §4.
- **Serverseitig:** `member_state` schreibt `gesehen_at` höchstens alle 20 s, sofort bei geändertem Akku.
  `team_state` und damit `member_state` liefern `geraete` (Name, angemeldet, `verbunden` bis 2 min nach
  `gesehen_at`, Akku und Laden bis 10 min nach `akku_at`). Eine ältere Datenbank ohne die Parameter
  erkennt `DB_OHNE_AKKU_BIS`: dann 5 min ohne Akku-Meldung.
- **Hinweis im Team:** ab `running` oben im Reiter Weg/Rätsel, für verbundene Handys bei 20 % oder weniger, die
  nicht laden (`akkuHinweisHTML`).
- **Akku-Fenster:** nur Teamleitung, nur `running`, nur ohne Laden, nur wenn jemand übernehmen kann, nie am
  Notweg-Tablet (`akkuFensterPruefen`). Je Schwelle (20 %, 10 %) einmal am Tag, gemerkt in `sj.akku` mit Datum;
  wieder scharf nach Laden über 25 % (10-%-Schwelle über 15 %, F3). Wer wegen des Akkus abgibt, dessen Handy
  schaltet danach GPS und Wake Lock ab, sonst wäre es noch schneller leer.
- **Spielleitung (F5):** Chip „Akku N %“ in der Teamzeile ab 20 %, unter „Braucht dich“ ab 10 % (nicht ladend,
  `problemVon`). `(kein eigenes Handy)` am Namen zeigt `hatHandy`.
- **Mitlese-Link gestrichen (F7):** siehe §5.3 und §7.
- **W5 geschlossen (03.11.2026, §23):** Eingaben gehen nur noch mit dem Geräte-Schlüssel der Leitung oder der
  Admin-PIN; der Team-Code allein reicht nicht mehr.

---

## 20. Handy-Durchsicht (01.11.2026)

Bewertung nach den Skills von Jakub Krehel (private Auswahlseite, HANDOFF), umgesetzt Punkte 1 bis 7 und 9. Prüfung
`tools/pruefstand/handy.py` (Port 8874).

- **Übergabe-Fenster:** `waehlbar` sortiert offene Handys vor nicht offenen, dann nach Akku: ladend zuerst, dann der
  Stand; ohne Akkustand (iPhone) zwischen vollen und knappen Handys. `besteWahl` wählt nur vor, was belegbar gut ist
  (offen und ladend oder über 20 %), und markiert es mit „beste Wahl“. Solange niemand selbst tippt
  (`S.team.wahlSelbst`), folgt die Vorwahl dem Stand. Der Knopf nennt die Person (`uebergabeKnopf`), bei gleichem
  Vornamen im Team mit vollem Namen.
- **Kopf:** `leitungZeile`: „Anna Berger leitet“, darf umbrechen.
- **Kompass nicht freigegeben:** keine Plakette mehr, Kasten kurz. Der Satz zum Beenden des Browsers steht im
  Hilfe-Blatt; der Hilfe-Knopf steht in diesem Zustand auch ohne Kontakt der Spielleitung im Kopf.
- **Akku-Hinweis der Leitung:** eine Zeile mit Stand und Knopf „Abgeben“. Die Hinweise für Mitglieder bleiben Sätze.
- **Ende:** ohne Platz steht „Euer Stand“ in der Karte, die Karte vor dem Schloss; mit Platz die Zielzeit, sobald
  die Rangliste geladen ist. Die eigene Zeile der Rangliste trägt `tr.eigen`.
- **Fehlversuch:** Die graue Regel entfällt, solange „Leider falsch“ in der Leiste steht. Den Zusatz „dann 2 Minuten
  Pause“ hängt die App an (`t-answer`), die Meldung der Datenbank bleibt gleich.
- **Team-Reiter:** Marke „Leitung“ unter dem Namen. **Reiter:** Zähler in `--fs-xs`.

---

## 21. Spielleitung-Durchsicht (02.11.2026)

Bewertung der Spielleitung nach den Skills von Jakub Krehel (private Auswahlseite, HANDOFF), umgesetzt Punkte 1, 2
und 4 bis 9, ohne Migration. Prüfung `tools/pruefstand/admin.py` (Port 8876, 390, 768 und 1280 px).

- **Karte und Teams:** `#teamfeld` steht im Quelltext vor der Karte. Unter 1024 px kommt damit „Braucht dich“ zuerst,
  auch am Tablet hochkant; die Karte folgt darunter. Ab 1024 px setzt das Raster die Karte wieder links, die Liste
  rechts daneben.
- **Teamliste:** „Freischalten“ und „Rätsel werten“ sind bei Teams unter „Braucht dich“ gefüllte Knöpfe, bei allen
  anderen ruhige Textknöpfe (`.btn.leise`, mindestens 44 px hoch).
- **Daten löschen:** Nur „Alle Teilnehmenden löschen“ ist rot gefüllt (`.btn.warn`), die anderen haben einen roten
  Rand (`.btn.warnrand`). Die Rückfragen bleiben gleich.
- **„Spiel starten“** steht nur noch im Kopf; „Bereit zum Start“ sagt, dass dort gestartet wird.
- **Am Handy (bis 600 px), Block am Ende des Stylesheets:** Die Reiter brechen in zwei Reihen um, die Teilnehmenden
  stehen einspaltig mit dem × am rechten Rand, die Zeitachse zeigt Punkte statt Stationsnummern, der Hell/Dunkel-Schalter
  steht neben dem Titel (`.akopf`, die Knöpfe darunter).

---

## 22. Reiter Einstellungen (03.11.2026)

Punkt 3 der Spielleitung-Durchsicht (§21): Spieldauer, Koffer-Hinweis, Hintergrund und Testmodus standen im Reiter
Stationen, obwohl sie mit Stationen nichts zu tun haben. Sie stehen jetzt in einem eigenen Reiter „Einstellungen“
(`A.tab === "settings"`), zwischen Fotos und Daten löschen. Stationen, Teststation, Startpunkte und Notfallmappe
bleiben im Reiter Stationen, die Selfie-Einstellung im Reiter Fotos. Der Hinweis „Ausschalten im Reiter …“ bei
„Bereit zum Start“ nennt den neuen Reiter. Am 360-px-Handy brechen die acht Reiter vor dem Start in drei Reihen
um, bei 390 px in zwei (im Spiel sind es sieben).

---

## 23. Eingaben an den Geräte-Schlüssel gebunden (W5, 03.11.2026)

Migration `20261103090000_w5_eingaben_schluessel.sql`, Prüfung `tools/pruefstand/w5.py` (Port 8877) und
`w5_eingaben_db.py` (Probelauf). Bis dahin reichte bei jeder Eingabe der Team-Code: wer ihn von Hand eintippte
(Notweg-Feld „Spielleitung: mit Team-Code eingeben“), konnte neben der Teamleitung eingeben.

- **Server:** Die acht Eingaben `check_in`, `submit_answer`, `reveal_tip`, `submit_final`, `team_selfie`,
  `team_selfie_skip`, `team_set_leader` und `report_position` haben zwei neue Parameter `p_token` und `p_pin`
  (Vorgabe null, die alten Fassungen sind gedroppt). Statt `team_by_code` ruft jede `team_eingabe(p_code, p_token, p_pin)`
  (intern, nicht für anon): Team per Code, dann muss `p_token` der Geräte-Schlüssel der aktuellen Leitung sein, sonst
  muss `p_pin` die Admin-PIN sein (`require_admin`, Meldung „Falsche PIN.“). Ohne beides: „Eingeben kann nur die
  Teamleitung auf ihrem eigenen Handy. Wenn du die Leitung bist: App neu laden.“ (der Zusatz seit der
  Sicherheitsprüfung 07.11.: eine alte App ohne Schlüssel hilft sich so). Der Schlüssel zählt zuerst. Eine Leitung ohne eigenes Handy (von der
  Spielleitung gesetzt) gibt nur über den Notweg mit PIN ein. Lesen bleibt mit Code (`team_state`, `team_photo`).
- **App:** `eingabeRpc(fn, args)` hängt `p_token` (`sj.token`) und `p_pin` an; die PIN (`S.admin.pin`) nur am
  Notweg-Tablet (`sj.hand`), nicht von einem Leitungs-Handy, das sie zufällig im Tab hat (07.11.). Antwortet der Server
  „Falsche PIN“ (die PIN wurde geändert), vergisst `eingabeRpc` sie (`pinWeg`) und wirft den Fehler weiter; das
  Notweg-Tablet zeigt dann „Admin-PIN fehlt“. Kennt die Datenbank die Parameter nicht (PGRST202, Migration fehlt), einmal ohne; die älteren Rückfälle
  (`p_position`, `p_kompass`) bleiben davor.
- **Notweg:** Unter dem Team-Code steht das Feld „Admin-PIN“, solange der Tab die PIN nicht kennt. Seit 09.11.
  tauscht `t-login` sie gegen einen Notweg-Schlüssel für dieses Team (§26). Bis dahin prüfte `t-login` sie
  über `admin_state` (`notwegPin`) und merkte sie wie die Anmeldung der Spielleitung in `sessionStorage` (`sj.pin`);
  damit war der Tab auch für `#/admin` angemeldet (so noch als Rückfall ohne die Migration von §26). Abmelden am Notweg (`t-logout` mit `sj.hand`) löscht die PIN aus
  dem Tab (07.11.). Tippt die Teamleitung den eigenen Code auf dem eigenen Handy
  (Name und Schlüssel), braucht es keine PIN. Hat ein Notweg-Tablet (`sj.hand`) die PIN verloren (Browser neu
  gestartet), zeigt `viewTeam` statt der Ansicht „Admin-PIN fehlt“ mit PIN-Feld (`t-pin`) und Abmelden.
- **Reihenfolge beim Einspielen:** erst die App, dann die Migration. Eine ältere App (Service Worker, nicht neu
  geladen) sendet keinen Schlüssel und kann nach der Migration nicht mehr eingeben; „Neue Version laden“ hilft.
  `tools/stresstest.py` schickt bei den Eingaben den Geräte-Schlüssel der Leitung mit (`p_token`) und prüft
  als Randfälle, dass der Code allein abgewiesen wird und der Notweg mit `p_pin` durchgeht.
- **Mock:** `window.__W5` prüft wie der Server (nur auf Wunsch, viele Szenarien zeigen eine Leitung mit Code ohne
  Schlüssel), `__OHNE_W5` spielt eine Datenbank ohne die Migration, `__EINGABE_ARGS` sammelt die Argumente.

---

## 24. Bugjagd 03.11.2026

Sieben bestätigte Funde einer Multi-Agent-Bugjagd (Jury je 3 von 3, alle minor) und ein Nachtrag aus der zweiten
Bugjagd (Punkt 8), behoben am 07.11.2026 auf dem Zweig `bugjagd-nov`, der W5 (§23) enthält. Migration
`20261107090000_bugjagd3.sql` (Punkte 3, 7 und 8), läuft nach W5 und bricht ohne W5 ab. Probelauf
`tools/pruefstand/bugjagd3_db.py` (spielt W5 davor ein), Oberfläche `tools/pruefstand/bugjagd3.py` (Port 8878).

1. **Leitung startet kalt in der Team-Ansicht** (`rolleNachziehen`): Mit gemerktem `sj.code` lief weder `leitungOhneCode`
   noch `rolleWechseln`, `S.leitungWar` blieb leer, und der erste Wechsel auf „Anmeldung“ holte die Leitung mit
   „Du leitest jetzt Team …“ zurück. Jetzt setzt `leitungNochDa` `S.leitungWar = true`, sobald `team_state` die eigene
   Leitung bestätigt (oder `leader_code` sie nach einer Umbenennung bestätigt), nur mit Geräte-Schlüssel und ohne
   `sj.hand`. Die Flanken-Variante („nur wechseln, wenn `leitungWar === false`“) ist bewusst nicht genommen: sie
   schaltete den gewollten Rollengewinn beim ersten Laden auf der Anmeldeseite ab.
2. **Foto-ZIP** (`a-fotos-zip`): Ein inzwischen gelöschtes Foto (`admin_photo` liefert `data: null`) wurde über
   `atob("null")` zur 3-Byte-Datei im Paket, die Meldung sagte trotzdem Erfolg. Jetzt wird es übersprungen und gezählt:
   „N von M Fotos … heruntergeladen, K inzwischen gelöscht.“ (rot), danach lädt die Fotoliste neu. Sind alle weg,
   gibt es kein Paket, nur die Meldung.
3. **Bremse für Team-Codes** (Migration, Teil A): Ein falscher Code warf sofort eine Ausnahme; ein Zähler in derselben
   Transaktion wäre mit zurückgerollt worden. Darum fragt zuerst `team_code_bremse(p_code)`. Die zählt falsche Codes
   je Quelle in `team_code_fehlversuche` (Quelle: `cf-connecting-ip`, sonst erster Eintrag von `x-forwarded-for`,
   sonst `ohne`) und gibt den Text zurück, statt zu werfen. Die acht Eingaben laufen seit W5 alle durch
   `team_eingabe`; dort sitzt die Bremse vor `team_by_code`. Lehnt sie ab, gibt `team_eingabe` ein leeres Team zurück
   und merkt den Text in `sj.code_fehler` (transaktionslokal); jede Eingabe hat dafür genau eine Zeile mehr
   (`if t.id is null then return team_code_abgelehnt(...)`), sonst die W5-Fassung. `team_state` und `team_photo`
   (lesen, ohne `team_eingabe`) fragen die Bremse direkt. Abgelehnt wird über `team_code_abgelehnt`: normales Ende
   mit `response.status` 400 und einer Antwort im Format eines PostgREST-Fehlers. PostgREST schreibt dabei fest, die App sieht wie bisher „Unbekannter Team-Code.“
   (`codeUngueltig` greift weiter). Ab 30 falschen Codes in 10 Minuten ist jeder Code aus dieser Quelle bis zum Ende
   des Fensters gesperrt, auch ein richtiger: „Zu viele falsche Team-Codes aus diesem Netz. Bitte in N Minuten noch
   einmal versuchen.“ Leere Codes zählen nicht, Zeilen älter als eine Stunde räumt der nächste Fehlversuch weg.
   Rechnung: 30 Versuche je 10 Minuten und Quelle sind rund 4.300 am Tag; für die etwa 450.000 Versuche, die ein Code
   im Mittel braucht, also gut 100 Tage je Adresse. Grenzen: Wer viele Adressen hat, kommt schneller voran; hängen
   viele Handys hinter einer Adresse (Mobilfunk-NAT) und probiert dort jemand, sperrt das alle dahinter mit. Nach
   einem Neu-Auslosen senden nur die Leitungen (etwa 12 bis 16 Handys) je einmal einen alten Code.
4. **Seed der Prager Stationen** (`supabase/seed-stationen-prag.sql`): schrieb in die Sicht `stations`, die bei
   eingeschaltetem Testmodus die Test-Route zeigt; dann überschrieb Position 1 die Teststation, 2 bis 5 trafen nichts.
   Jetzt `update stations_alle … where route = 'echt' and position = N`, die Kontrolle liest `stations_alle` mit
   `route = 'echt'`. Probelauf mit Testmodus an: fünf echte Stationen geändert, Teststation unberührt.
5. **Geräte-Test, Karte** (`geraete-tests.js`): lud Leaflet von unpkg, die App nimmt es aus `vendor/`. Jetzt
   `vendor/leaflet-1.9.4/leaflet.js`, Messschlüssel „Leaflet aus vendor in ms“. Suite-Version 22.
6. **Geräte-Test, Schriften** (`geraete-test.html`): lud Barlow von Google Fonts. Jetzt die `@font-face`-Zeilen der App
   (Barlow und Barlow Semi Condensed aus `vendor/fonts`), keine Anfrage an Google. Damit beide Pfade auch in der
   neutralen Kopie tragen, nimmt `tools/geraetetest_veroeffentlichen.py` `vendor/leaflet-1.9.4/leaflet.js`, dessen
   `LICENSE`, `vendor/fonts/OFL.txt` (alle durch die Wortprüfung) und die verwendeten woff2-Dateien mit.
7. **Abgelaufenes Foto-Löschdatum** (Migration, Teil B): Ein altes Datum aus einer Probe blieb stehen; `admin_start`
   startete ohne Hinweis, `team_selfie` fügte das Foto ein und `team_state` löschte es im selben Aufruf, das Handy
   meldete „Foto ist drin“. Jetzt warnt `admin_start` (Gruppenselfie an, Löschdatum heute oder früher nach Prager
   Zeit), der Start-Dialog nennt es schon vorher, und `team_selfie` (W5-Fassung) lehnt mit „Das Löschdatum der Fotos ist erreicht …“
   ab, ohne ein Foto anzulegen (das Team kommt über „Ohne Foto weiter“ voran). `admin_start` lehnt nicht ab: der Start
   am Eventtag soll nicht an einem Fotodatum hängen.

8. **norm() mit zerlegten Umlauten** (Nachtrag aus der zweiten Bugjagd, Migration Teil C): `norm()` bildete nur
   vorkomponierte Umlaute ab. Zerlegte Zeichen (NFD, etwa aus einem Mac-PDF eingefügt) ergaben „brucke“ statt
   „bruecke“: die Antwort passte nicht, ein Name galt nicht als Dublette. Jetzt `normalize(…, NFC)` vor der bisherigen
   Kette. Danach bekommen Personen, deren `name_key` nicht mehr `norm(name)` ist, den neuen Schlüssel, nie einen, den
   schon jemand hat (Probelauf gegen die Live-Daten am 07.11.: 0 Schlüssel neu, 0 Konflikte). Die App schickt alles,
   was über `val()` aus Feldern kommt (Namen, Antworten, Lösungen, Codes), als NFC. `mock.js` rechnet `norm` jetzt wie
   die Datenbank (ä zu ae, ß zu ss), vorher blieb ß stehen und ä wurde a.

Die acht Eingaben in der Migration sind die W5-Fassungen mit einer Zeile mehr, `team_state`, `team_photo`,
`admin_start` und `norm` die Live-Fassungen aus `supabase/schema/funktionen/`; keine neue Signatur.
`rollen_akku_db.py` 6H nimmt beides als Ablehnung: die Ausnahme (heute) und HTTP 400 ohne Ausnahme (nach dieser
Migration). Prüfungen am 07.11. nach dem Merge von W5: `bugjagd3_db.py` 102, `w5_eingaben_db.py` 139, `rechte_db.py`
45 (alle Migrationen), `rollen_akku_db.py` 180; im Container `bugjagd3.py` 28 (gegen den Stand vor der Bugjagd 16
FEHLT, gemessen vor dem Merge), `w5.py` 44, `rollen_akku.py` 163, `selfie.py` 26, `audit2510.py` 52,
`review1510.py` 50, `admin.py` 23, `handy.py` 25.

---

## 25. Bugjagd 07.11.2026

Zweite Multi-Agent-Bugjagd, 13 bestätigte Funde (Jury 3 von 3, Fund 11 und 13 mit 2 von 3; einer major, sonst minor).
Behoben auf dem Zweig `bugjagd-nov` die elf ohne offene Entscheidung, Fund 1 nur im Text. Migration
`20261107100000_bugjagd4.sql` (Funde 2, 3, 7), unabhängig von W5 und bugjagd3, läuft aber nach ihnen. Probelauf
`tools/pruefstand/bugjagd4_db.py`, Oberfläche `tools/pruefstand/bugjagd4.py` (Port 8879).

1. **Testmodus im laufenden Spiel** (major, nur Texte): Seit der Teststation (Nachtrag 28) wechseln mit dem Testmodus
   alle Teams auf die Teststation, ein Team ist dort in Sekunden im Ziel, und danach führt nur „Fortschritt
   zurücksetzen“ zurück (löscht den ganzen Fortschritt, die Plätze und über die Kaskade alle Fotos). Die Rückfrage
   `DANGER.testan` sagte nur „prüft keine Entfernung“. Jetzt nennen sie und der Reiter Einstellungen (beide nur, wenn
   es eine Teststation gibt) den Wechsel, den Rückweg und für GPS-Probleme „Freischalten“ im Reiter Karte und Teams.
   **Offen (Friedrich):** ob der Server das Einschalten im laufenden Spiel sperrt, solange eine Teststation existiert,
   oder `aktive_route()` im Status running nicht umschaltet. Nicht gebaut.
2. **admin_finish ohne Statusprüfung**: Ein zweites Leitungsgerät mit offenem Beenden-Dialog machte aus einem gerade
   zurückgesetzten oder geleerten Spiel ein beendetes („Spiel fortsetzen“ führte dann zu running ohne `started_at`).
   Jetzt prüft `admin_finish` unter Zeilensperre (`for update`, wie `admin_draw`) und beendet nur aus running. In der App
   holt `a-dlg-ok` vor Beenden und Zurücksetzen den frischen Stand (`admin_state`) und lehnt mit Meldung ab, wenn er
   nicht mehr passt; der Takt zeichnet einen offenen Dialog ja nicht neu.
3. **admin_reset aus registration**: setzte auf drawn ohne Teams, die Anmeldung war zu. Jetzt unter Zeilensperre
   „Vor dem Auslosen gibt es nichts zurückzusetzen.“ (ein ungesperrtes Lesen sähe unter READ COMMITTED noch den
   alten Stand, wenn `admin_clear_participants` gleichzeitig läuft).
4. **Ziffer-Rückfrage über Routen hinweg** (`a-save`): `t.solved` zählt nur die aktive Route, die bearbeitete Station
   konnte zur anderen gehören (Teststation hat Position 1). Jetzt fragt die App nur, wenn `alt.route` die aktive Route
   ist; für die Teststation heißt der Dialog „Ziffer der Teststation ändern“.
5. **Escape im Ziffer-Dialog** verwarf das Getippte im Stationsformular. Escape ruft jetzt `ACT["a-dlg-cancel"]`, wie
   der Knopf „Abbrechen“ (`S.felderZurueck`).
6. **Verspäteter Standort-Rückruf** (`a-here`, `a-startpkt-hier`): Die Ortung hat bis zu 15 s; inzwischen konnte das
   Formular einer anderen Station offen sein (gleiche Ids `e-lat`/`e-lng`), ohne Formular warf der Rückruf einen
   TypeError. Jetzt merkt sich der Aufruf `S.admin.formNr` (zählt bei jedem Öffnen eines Formulars hoch) und
   `S.admin.edit` bzw. `S.admin.startEdit`; stimmt das bei der Ankunft nicht mehr, verwirft er den Fix.
7. **Koordinaten**: `parseFloat` machte aus `50°05'15.0"N` still 50 (rund 10 km daneben), „N 50.0875“ wurde NaN und
   überschrieb eine gültige Koordinate mit null, 500 ging durch. Jetzt zählt nur eine ganze Dezimalzahl (`koordZahl`,
   Komma oder Punkt, Vorzeichen), `koordFehler` lehnt im Stationsformular Ungültiges und Werte außerhalb -90..90 bzw.
   -180..180 mit Meldung ab; beide Felder leer bleibt erlaubt (Station ohne Standort). Der Startpunkt prüft den
   Bereich ebenso. Server: `admin_save_station` lehnt Breite außerhalb -90..90 und Länge außerhalb -180..180 ab (auch
   NaN und unendlich), null bleibt erlaubt.
8. **stresstest.py einrichten** übersprang nach einem Abbruch mitten in den Migrationen alle restlichen (die Prüfung
   sah nur `admin_state`, das schon die erste Migration anlegt). Jetzt steht jede eingespielte Migration in
   `stresstest.migrationen` (eigenes Schema, für PostgREST unsichtbar), ein zweiter Aufruf spielt genau die fehlenden
   ein. Ein Testprojekt von vor dieser Liste verhält sich wie bisher, mit Hinweis.
9. **stresstest.py Randfälle**: Jeder Fehler galt als bestanden, auch 429, 502 oder ein Verbindungsabbruch, und bei 200
   Handys griff vor der Namensprüfung die Grenze „Die Anmeldung ist voll“. Jetzt zählt nur HTTP 400 mit der passenden
   Meldung (`fehler_passt`), beim unbekannten Team-Code auch die Sperre der Bremse. Person 000 meldet sich allein vor
   der Spitze an, die beiden Dubletten-Fälle laufen davor. Nur Syntax geprüft, nicht gelaufen.
10. **Admin-PIN ohne Bremse, Vorgabe '2026'**: nicht angefasst (Sicherheitsentscheidung, siehe HANDOFF).
11. **abschluss.py** beendete jeden neuen Playwright-Chrome, auch den eines parallel laufenden Prüfskripts. Jetzt nur
   `chrome.exe`, die von diesem Python-Prozess abstammen (Prozessbaum über `Win32_Process`). Unter Windows nur ohne
   Chrome geprüft (Baum mit zwei Ebenen Python), im Container ist die Liste leer wie bisher.
12. **Fotos in den Rückfragen**: „Fortschritt zurücksetzen“ und „Alle Teilnehmenden löschen“ löschen über
   `ON DELETE CASCADE` alle Gruppenfotos, ohne es zu sagen. Jetzt nennen beide die Zahl (nur wenn es Fotos gibt) und
   raten zum Herunterladen; die Tabelle „Was gerade gespeichert ist“ hat die Zeile „Gruppenfotos“. Bei „Neu auslosen“
   nicht nötig: `admin_draw` geht nach dem Start nicht, vorher gibt es keine Fotos.
13. **Fernbedienung der Rückblick-Show** (zwei Befehle zwischen zwei Abrufen, nur der letzte wirkt): nicht angefasst
   (Entwurfsentscheidung, siehe HANDOFF).

`mock.js`: `window.__WELT` (Spielstand im Speicher der Seite), damit `bugjagd4.py` ein zweites Leitungsgerät spielen
kann. Prüfungen am 07.11.: `bugjagd4_db.py` 33 (ohne Migration 14 von 33 FEHLT), `bugjagd3_db.py` 102, `rechte_db.py` 45, `w5_eingaben_db.py` 139 (alle zurückgerollt); im Container `bugjagd4.py` 54 ok (gegen das alte `index.html` 10 FEHLT, dann Abbruch), `bugjagd3.py` 28, `bugjagd2.py` 55, `ziffer.py` 8, `teststation.py` 21, `mappe.py` 59, `admin.py` 23, `review1510.py` 50, `w5.py` 44. `tools/stresstest.py` nur Syntax, `abschluss.py` unter Windows ohne Chrome.

---

## 26. Notweg-Schlüssel (09.11.2026)

Befund S1 der W5-Sicherheitsprüfung (§23): Am Notweg-Tablet lag die Admin-PIN im `sessionStorage`, der Tab war damit
auch für `#/admin` angemeldet. Friedrich hat den Vorschlag des Prüfers angenommen: Das Tablet tauscht die PIN einmal
gegen einen Schlüssel, der nur Eingaben für dieses eine Team erlaubt.

- **Server** (Migration `20261109090000_notweg_schluessel.sql`, nach W5 und bugjagd3): Tabelle `notweg_schluessel`
  (token, team_id, erstellt, gilt_bis; für anon gesperrt, ein gelöschtes Team nimmt seine Schlüssel mit).
  `admin_notweg(p_pin, p_code)` prüft die PIN und den Code, räumt abgelaufene Schlüssel weg und gibt
  `{token, team, giltBis}` zurück; der Schlüssel beginnt mit `nw-` und gilt 12 Stunden. `notweg_ende(p_token)` löscht
  genau diesen Schlüssel. `team_eingabe` nimmt ihn als `p_token` neben dem Schlüssel der Leitung an. Ein abgelaufener,
  gelöschter oder fremder Notweg-Schlüssel: „Der Notweg-Schlüssel gilt nicht mehr. Bitte die Admin-PIN noch einmal
  eingeben.“ Die Admin-PIN als `p_pin` bleibt erlaubt (ältere App). `admin_set_pin` löscht alle Notweg-Schlüssel:
  so widerruft die Spielleitung ein verlorenes Tablet (eine neue PIN setzen).
- **App:** `notwegFreigabe(pin, code)` ersetzt `notwegPin`. `t-login` (mit der getippten PIN oder der PIN, die der Tab
  schon kennt) und `t-pin` holen den Schlüssel und merken ihn in `localStorage` (`sj.notweg`); die PIN bleibt nicht im
  Tab, `#/admin` fragt weiter nach ihr. Der Schlüssel übersteht einen Neustart des Browsers, die Seite „Admin-PIN
  fehlt“ kommt erst, wenn er abgelaufen ist (`eingabeRpc` vergisst ihn bei der Meldung). `eingabeRpc` schickt am
  Notweg-Tablet den Schlüssel als `p_token`, keine PIN. Abmelden ruft `notweg_ende`; überall, wo `sj.hand` fällt,
  fällt auch `sj.notweg`, und ein neuer Login löscht einen alten Schlüssel (auch auf dem Server).
- **Rückfall:** Kennt die Datenbank `admin_notweg` nicht (PGRST202, Migration fehlt), läuft der Notweg wie vorher:
  PIN über `admin_state` prüfen, im Tab merken, als `p_pin` schicken.
- **Prüfung:** `notweg_db.py` (50 Prüfungen, mit `--ohne` Abbruch), `rechte_db.py` mit der neuen Migration und der
  Tabelle, `w5.py` Teile 2 bis 4 auf den Schlüssel umgestellt, Teil 9 (geänderte PIN) auf einer Datenbank ohne
  Schlüssel, neu Teil 10 (Neustart, abgelaufen, fremdes Team, Abmelden, Rückfall, falsche PIN). Mock:
  `admin_notweg`, `notweg_ende`, `window.__NOTWEG`, `__OHNE_NOTWEG`.

---

## 27. Oberfläche in Bewegung, Koffer und Ziffern aus (22.12.2026)

Friedrich hat aus acht Vorschlägen sechs gewählt (Kompass, Kopf und Reiter, Rätsel, Ankommen, Ziffer feiern, Auslosung)
und am selben Tag den Ablauf geändert: vor Ort keine Koffer und keine Ziffern, gewertet wird die Gesamtzeit, die Plätze
kommen am nächsten Tag. Der neue Ablauf mit Startgruppen steht in Abschnitt 28. Nur Oberfläche, keine Migration.

- **Schalter `koffer` in `config.js`** (Vorgabe `false`, im Code `KOFFER`): `true` bringt Ziffernreiter, Schloss,
  Koffer-Code, Platz und Rangliste zurück, bei der Spielleitung auch Ziffernfeld, Koffer-Code und die Texte der
  Notfallmappe. Die Abschnitte 1 bis 6 beschreiben das Spiel mit Koffern. Die Datenbank kennt den Schalter nicht:
  Ziffern bleiben gespeichert, `admin_save_station` bekommt die alte mit, `public_state` liefert die Rangliste weiter.
- **Im Ziel ohne Koffer:** wer die letzte Station gelöst hat (`fertigTeam`, `imZiel`). Das Handy beendet dann GPS und
  Standortmeldung, die Spielleitung führt das Team nicht mehr unter „Braucht dich“, der Rückblick nimmt die letzte
  Lösung als Zielzeit. Der Hinweis nach der letzten Station kommt aus `case_hint`, außer er spricht noch von Koffern.
- **Kopf und Reiter:** `kopfHTML`, `tabsHTML`. Hell/dunkel, Leitung abgeben und Team-Zeichen stehen im Reiter Team.
- **Kompass:** `kompassScheibeHTML`. Der Bogen zeigt den Weg bis zum Einchecken, gemessen am weitesten Stand für diese
  Station (`wegAnteil`, `sj.weg`, übersteht ein Neuladen). Die Windrose dreht `setRose`, beides in `liveUpdate`.
- **Rätsel:** drei Punkte für die Versuche (`punkteHTML`), unter dem Feld steht immer genau eine Zeile.
- **Bewegung:** `bewegungen()` läuft nach jedem `render()`, vergleicht mit `letzterMoment` und spielt nur, was neu ist.
  `ankommen()`, `stationFeiern()` und `auslosungZeigen()`; die Bühnen liegen außerhalb von `#app`. So feiern auch die
  Handys der Mitlesenden, und nach einem Funkloch genau einmal.
- **Auslosung:** einmal je Handy und Auslosung, gemerkt in `sj.auslosung` (id, Name, Leute), nur vor dem Start und nur für
  das eigene Team. Lost die Spielleitung neu aus, während die Enthüllung offen ist, zeigt sie sofort das neue Team.
- **Verschlüsselter Name als Klapptafel:** verschlüsselte Zeichen stehen auf dunklen Plättchen (`--tafel`), feste direkt auf
  der Karte. Die Größe folgt dem längsten Wort (`--n`, Container-Einheiten), damit nichts umbricht oder übersteht. Ist der
  letzte Buchstabe fest, klappt der Name einmal durch, dann kommt der Ortshinweis (`nameLesbar`). Regeln unverändert (Nachtrag 26).
- **Eine Handschrift für alle Phasen:** Mitglieder überall als `leuteHTML` (Leitung zuerst), vor dem Start dieselbe Team-Karte
  für Leitung und Mitglieder, Übungskompass mit derselben Scheibe, Ende und Ziel mit dem Ring der Feier (`ringHTML`).
- **Gruppenselfie in der Hülle:** `selfieHTML` oben, die Knöpfe in der Leiste (`selfieLeisteHTML`), der Reiter heißt
  solange „Foto“. „Neu aufnehmen“ gibt es nur noch, solange das Spiel läuft.
- **Denkpause in der Leiste:** die Uhr (`pauseHTML`, `#pause`) steht an der Stelle des Antwortfelds, auch bei Mitlesenden.
- **Nicht vorgreifen:** Teilnehmende lesen nirgends vom Rückblick am Abend, die Texte sagen „nach dem Spiel“.
- **Unabhängige Prüfung am 22.12.2026:** zwölf Funde, alle behoben, die prüfbaren in `ui2212.py` Abschnitt 7 und 8. Offen
  als bekannte Grenze: `admin_set_settings` kann den Hinweis am Ende nicht leeren, die App sagt das jetzt beim Speichern.
- **Prüfstand:** `&koffer=1` und `&auslosung=1` in der Adresse, neues Skript `ui2212.py`.

## 28. Startgruppen und Zeit je Team (22.12.2026)

Konzept: `docs/superpowers/specs/2026-12-22-startgruppen-konzept.md`. Rund neun Teams starten in drei Gruppen versetzt,
gewertet wird die Gesamtzeit je Team: vom eigenen „Los“ bis zur letzten gelösten Station. Migration
`20261222120000_startgruppen.sql`. **Reihenfolge beim Ausliefern: erst die Datenbank, dann die App**, nicht während eines
laufenden Spiels. Mit einer Gruppe (Vorgabe) verhält sich alles wie vorher.

- **Ablauf für die Spielleitung:** im Reiter Auslosen unter „Startgruppen“ Anzahl und Abstand wählen, Teams bei Bedarf
  antippen und verschieben. „Spiel starten“ öffnet das Spiel, die Handys warten weiter. Dann in der Teamliste je Team
  „Los“, wenn es losläuft. Verklickt: Team antippen, „Start zurücknehmen“, solange es nirgends eingecheckt hat.
- **Datenbank:** `game_state.start_groups`, `start_gap_min`; `teams.start_group`, `started_at`. Neu: `admin_set_start_groups`,
  `admin_set_team_group`, `admin_team_start` (Uhr des Servers, ein zweites „Los“ ändert nichts), `admin_team_start_zurueck`.
  Intern: `team_startzeit` (eigenes „Los“, bei einer Gruppe der Spielstart), `startplan_basis` (erstes „Los“ der Gruppe 1,
  bis dahin keine Uhrzeit), `startgruppen_verteilen` (beim Auslosen und beim Ändern der Anzahl).
- **Vor dem eigenen „Los“** meldet `team_state` den Status `drawn`: das Handy bleibt auf der Startkarte und springt danach
  von selbst auf den Kompass, auch mit einer älteren App. `check_in`, `report_position`, Freischalten und Werten lehnen ab.
- **Zeiten am Handy:** `startedAt` und `endsAt` gelten je Team. `startGroup` und `startPlan` (ungefähre Uhrzeit) gibt es nur
  mit mehreren Gruppen. Die eigene Gesamtzeit sieht ein Team nicht.
- **Keine Plätze vorab:** mit mehreren Gruppen ist `ranking` in `public_state` leer und `winnerTeamId` null, auch nach dem
  Ende. `koffer: true` zusammen mit mehreren Gruppen ist nicht vorgesehen: die Handys zeigten Plätze nach Ankunft.
- **Spielleitung:** wartende Teams stehen nach Gruppen oben in der Liste, der volle Knopf gehört der kleinsten wartenden
  Gruppe und jeder, deren geplante Zeit da ist. Die Zeitachse zählt ab dem eigenen Start.
  Laufzeit je Zeile, im Ziel die Gesamtzeit. In den ersten 90 s nach dem „Los“ kein Alarm „kein GPS“. Nach einem „Los“ nimmt
  die Liste 1,2 s keinen weiteren an, weil sie nachrückt und ein Doppeltipp sonst das nächste Team träfe.
- **Rückblick:** `startGroup` zählt ab 1. Die Show wertet nach Gesamtzeit und schiebt alle auf den gemeinsamen Start. Ihr
  Ende rechnet sie je Team, damit ein spätes „Los“ den anderen nichts abschneidet; nie gestartete Teams zählen dafür nicht.
- **Prüfstand:** `startgruppen_db.mjs` spielt alle Migrationen in eine eigene leere Datenbank (PGlite), die echte bleibt
  unberührt. `startgruppen.py` (Port 8882) prüft die Oberfläche, Szenarien `gruppen-…` in `mock.js`.
- **Unabhängige Prüfung am 22.12.2026:** keine Rechte-Lücke, neun Funde (drei mittel, sechs klein), alle behoben. Das
  gleichzeitige Zurücknehmen und Einchecken ist nur am Code geprüft, die Testdatenbank kennt nur eine Verbindung.

---

## 29. Spielleitung auf dem neuen Stand (22.12.2026)

Nur Oberfläche, keine Migration. Prüfung `tools/pruefstand/admin.py`. Ersetzt in §21 die Punkte zu Teilnehmenden und
„Daten löschen“.

- **Rahmen:** Die Reiter stehen auf einer eigenen Fläche, der gewählte ist hinterlegt. Der Inhalt (`.areiter`, bis 1400 px)
  nutzt die Breite: ab 1024 px zwei Spalten (`.raster`), darunter eine. Farbige Balken links gibt es nicht mehr, auch nicht
  in der Teamliste: „Braucht dich“ ist leicht rot oder gelb hinterlegt.
- **Teilnehmende:** nach Teams geordnet, vor dem Auslosen als alphabetische Liste. Löschen erscheint erst nach dem Antippen
  einer Person (`a-person`, `S.admin.person`) und fragt weiter nach.
- **Stationen:** Nummer, Name und feste Felder. Daneben die Übersichtskarte (`routenKarte`); eine Nummer springt zur
  Station. Die Karte wird beim Neuzeichnen wieder eingehängt statt neu gebaut (`rkarte.stand`). Beim Bearbeiten verschwindet
  sie, das Formular nutzt die ganze Breite, „Speichern“ bleibt unten in Sicht. Die Teststation steht unter der Route, im
  Testmodus darüber.
- **Daten löschen:** oben der Bestand, darunter je Löschung eine Zeile mit dem Knopf rechts.

## 30. Feinschliff der Siegerehrung (22.12.2026)

Nur `rueckblick.js` und `rueckblick.css`, keine Migration. Friedrich hat am 22.12.2026 anhand von Vorher-Nachher-Videos
gewählt. Prüfung `tools/pruefstand/rueckblick.py`, Gruppe 15, Bildrate in Gruppe 13.

- **Zeitraffer:** Stationen und Ortsnamen blenden am Bildrand weich aus, ebenso die Ankerlinien, wenn ein Kopf seinem Ort
  nahe kommt. Ortsnamen weichen auch dem Kasten mit der Laufzeit oben rechts.
- **Drei Spalten:** Der verdeckte Kreis steht mittig, rückt beim Aufdecken nach links und macht dem Namen Platz; die
  Mitglieder stehen zentriert.
- **Platz 1:** einmal Konfetti aus dem Kreis des Siegerteams (`konfettiZeichnen`, 3,2 s), hinter Zeit und Namen. Jedes Bild
  ergibt sich allein aus der Zeit, damit Pause und Sprünge stimmen. Nicht bei „Bewegung reduzieren“.
- **Siegerbild:** Die Stufen in Teamfarbe wachsen nacheinander, 3, 2, 1; danach springt der Kreis des Teams auf.
- **Bewusst unverändert:** Auf der Award-Route bleibt der Kopf an jeder Station stehen. Ein gleichmäßiges Tempo war
  vorgeschlagen und ist abgelehnt.

## 31. Vorfälle am Eventtag: Handy, PIN, Zeiten, Sicherung (23.12.2026)

Vier Lücken aus der Durchsicht der Randfälle (`randfaelle_db.mjs`, `randfaelle.py`). Migration
`20261223120000_vorfall.sql`, zweimal einspielbar. Ohne sie zeigt die App nichts davon (`mitVorfall`, erkannt an `pinKurz`).

**Handy neu verbinden.** Ein Handy ist leer, kaputt oder hat seine Anmeldung verloren (Website-Daten gelöscht, anderer
Browser): Die Spielleitung tippt in der Teamzeile „Handy der Leitung verbinden“ oder bei einer Person „Handy“ an und zeigt
QR-Code und 12 Ziffern. Am neuen Handy: scannen, oder „Code von der Spielleitung eingeben“ auf der Anmeldeseite.

- `admin_phone_code` legt den Code an (30 Minuten, einmal, je Person nur der letzte), `connect_phone` setzt den
  Geräte-Schlüssel der Person neu. Das bisherige Handy ist damit abgemeldet. Kommt die Antwort nicht an, darf dasselbe
  Handy mit demselben Schlüssel noch einmal fragen (`sj.handy.neu` im `localStorage`, zusammen mit dem Code; ein anderer Code bekommt einen neuen Schlüssel).
- Der Link `#/handy/<code>` füllt nur das Feld aus, verbunden wird erst mit dem Tipp. Der Code verschwindet aus der Adresse.
- Falsche Codes: 20 verschiedene je Netz in 10 Minuten. 12 Ziffern, damit Raten auch ohne diese Bremse aussichtslos ist.
- Kennt der Server einen Schlüssel nicht mehr, wirft die App ihn nicht weg, sondern parkt ihn 7 Tage (`sj.token.alt`). Nach
  dem Wiederherstellen einer Sicherung sind die Handys so von selbst wieder dabei.

**Bremse für die Admin-PIN.** `admin_ok` ersetzt `require_admin` in allen Admin-Funktionen. Es zählt je Netz (IPv6: /64)
verschiedene falsche PINs; ab 20 in 10 Minuten ist dieses Netz zu, auch für die richtige, wenn sie kürzer als 12 Zeichen ist.
Eine lange PIN geht immer durch, sonst könnte jeder im Hotel-WLAN die Spielleitung aussperren. Dieselbe alte PIN auf einem
vergessenen Gerät zählt nur einmal. **Die Bremse ist nur die zweite Sicherung, die lange PIN die erste:** wer die Antwort
über `?select=` absichtlich zum Fehler macht, rollt den Zähler zurück. Per GET antworten die Funktionen nicht („Nur per
POST.“), dort könnte die Datenbank nicht zählen. Eine Ablehnung kommt als HTTP 400 statt als
Ausnahme, sonst würde der Zähler zurückgerollt. Der Text enthält absichtlich nicht „Falsche PIN“, darauf meldet die App ab.
Neue Admin-Funktionen beginnen mit `if not admin_ok(p_pin) then return admin_abgelehnt(); end if;`.
PIN ändern: Reiter Einstellungen. Ist sie kürzer als 12 Zeichen, steht oben ein roter Hinweis.

**Zeiten ändern.** Teamzeile, „Zeiten ändern“, ab dem Spielstart und auch nach dem Ende (`admin_set_times`). Geht nur
Geändertes raus, behalten die übrigen Zeiten ihre Sekunden. Der Server lehnt Lücken, falsche Reihenfolge und Zeiten in der
Zukunft ab. Ein eingetragener Wert lässt sich ändern, nicht löschen. Bei einer Startgruppe gilt der Start für alle.

**Sicherung.** Tabelle `sicherungen`, Fotos in `sicherung_fotos`, eigener Reiter. Damit neun Reiter in die Leiste passen, heißt
„Daten löschen“ dort seitdem „Löschen“.

- Von selbst alle 5 Minuten im laufenden Spiel (`sicherung_takt` über pg_cron, Job `stadtjagd-sicherung`; zusätzlich bei
  jedem `admin_state`). Derselbe Job hält die Löschfristen ein, auch wenn niemand mehr die Spielleitung öffnet. Dazu vor Auslosen, Zurücksetzen, Löschen, Beenden, Zeiten ändern und Wiederherstellen.
- Die letzten 40 automatischen und 30 übrigen bleiben, höchstens 7 Tage. Routen und Fotos sind bei Auslosen, Zurücksetzen
  und „Alle löschen“ dabei.
- Wiederherstellen setzt Teams, Fortschritt und Zeiten genau zurück. Personen, die seitdem kamen, und seitdem verbundene
  Handys bleiben. Rätsel, Stationen, PIN und Löschdatum ändern sich nicht.
- Ein Stand von vor „Alle löschen“ bringt auch die damaligen Handys zurück. Wurde danach ein verlorenes Handy ersetzt, das
  neue noch einmal verbinden.
- „Als Datei herunterladen“ trägt alles außer Fotos und PIN, aber die Geräte-Schlüssel: nicht weitergeben. Die Datei passt
  auch in eine neue Datenbank, die Stationen werden notfalls über ihre Nummer zugeordnet.
- „Standortdaten löschen“ und „Alle Fotos löschen“ räumen auch die Sicherungen auf, das Löschdatum der Fotos ebenso.

**Unabhängige Prüfung am 23.12.2026:** keine Rechte-Lücke, neun Funde (Bremse per GET und über `?select=` umgehbar, zwei
Codes zugleich, Löschfrist nur bei offener Spielleitung, dazu kleinere), eingearbeitet oder hier vermerkt. Echte
Gleichzeitigkeit ist nur am Code geprüft, die Testdatenbank kennt nur eine Verbindung. **Offen, älter als diese Migration:**
Team-Codes lassen sich über denselben `?select=`-Weg durchprobieren. Damit könnte jemand mitlesen, nicht eingeben. Abhilfe
wäre ein längerer Code beim Auslosen (etwa 10 statt 6 Ziffern).

**Prüfstand:** `vorfall_db.mjs` (Datenbank, PGlite) und `vorfall.py` (Oberfläche, Teile mit `--teile 1,2`).

## 32. Bugjagd vom 24.12.2026

18 Funde, Migration `20261224150000_bugjagd5.sql` (ändert keine Tabelle, zweimal einspielbar). Ohne sie läuft die App wie
bisher, nur das Nachreichen nach einem Leitungswechsel entfällt. Prüfungen: `bugjagd5.mjs`, `bugjagd5.py`, `bugjagd5_db.mjs`.

**Felder und Neuzeichnen.** `render()` rettet nur, was seit dem Zeichnen geändert wurde (`geaendert`). Vorher schrieb es auch
unberührte Werte zurück und verdeckte damit, was ein zweites Gerät der Spielleitung gespeichert hatte. Speichern schickt für
unberührte Felder den Stand vom Server (`feldOder`), so überschreibt „Datum speichern“ keine fremde Änderung.
Das Dateifeld zum Wiederherstellen (`#sdatei`) liegt außerhalb von `#app`, sonst ginge die Auswahl beim nächsten Takt verloren.

**Fotos.** Ein wartendes Foto geht auch raus, während die Meldung „nicht angekommen“ noch da steht. Berichtigt die
Spielleitung die Startzeit, ziehen wartende Fotos und entschlüsselte Buchstaben mit um (`merkerUmziehen`). Hat die Leitung
gewechselt, reicht das alte Leitungs-Handy sein Foto über den Geräte-Schlüssel nach (`team_selfie_nachreichen`): nur zu einer
gelösten Station des eigenen Teams, nie über ein vorhandenes Foto.
Es ist immer nur ein Foto unterwegs, Senden von Hand wartet auf das laufende; nach einer Absage des Servers wartet der nächste Versuch 5 Minuten.

**Löschdatum.** Gelöscht wird am gewählten Tag ab 2 Uhr nachts (Sommerzeit), fest in UTC gerechnet. Neue Funktionen nehmen
`(now() at time zone 'UTC')::date`, nie `current_date`.

**Neuer Stand.** Jeder neue Stand der Teamleitung läuft durch `teamStandNeu()`, aus dem Takt wie nach einer Eingabe. Wer eine
neue Eingabe baut, nimmt es auch, sonst zeigt ein Neuladen im Funkloch die vorige Station.

**Rest.** Auslosen sieht vorher frisch nach und fragt, wenn schon ausgelost ist. Die Denkpause richtet sich nach der Antwort
des Servers statt nach der Handyuhr. Endstand ohne Koffer zählt gelöste Stationen. „Kein Standort“ unter der Karte geht mit dem
Takt mit. Der Rückblick lädt nach einem Fehler nur die fehlende Datei nach. Ohne Anhalten gehen die Texte für die Moderation
mit. Das Startbild endet mit dem Klick, der Tipp trifft nichts dahinter.
