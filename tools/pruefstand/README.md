# UI-Prüfstand

Fotografiert die echte `index.html` in jedem Spielzustand, ohne Datenbank.
`shoot.py` baut `app.html` (index.html plus `<script src="mock.js">` davor),
startet einen Server auf Port 8791, fotografiert mit Playwright und beendet ihn.
`mock.js` beantwortet alle RPCs aus Beispieldaten und blockiert supabase.co.

    python shoot.py                     alle Szenarien, 5 bis 8 Minuten
    python shoot.py teamsuche admin-teams   nur diese
    python shoot.py --build             nur app.html bauen

Braucht Python mit Playwright (`pip install playwright`, Kanal chrome).
Ergebnis in `shots/`, Übersicht in `bericht.json`. Im Vordergrund mit
Timeout aufrufen, etwa `timeout 580 python shoot.py`.

Ein Szenario ansehen: `python -m http.server 8791` in diesem Ordner, dann
`http://127.0.0.1:8791/app.html?szenario=<name>`. Die Namen stehen in
`mock.js` im Objekt `SZ`. Entstanden bei der UI-Durchsicht am 19.09.2026.

## Prüfskripte (ohne Datenbank, gegen `mock.js`)

Jedes endet mit `OK` oder listet `FEHLT`. Immer im Vordergrund mit Timeout,
etwa `timeout 300 python tools/pruefstand/waechter.py`.

| Skript | prüft |
|---|---|
| `selfie.py` | Gruppenselfie (Nachtrag 25) |
| `name.py` | verschlüsselter Stationsname (Nachtrag 26) |
| `geraetetest.py` | Geräte-Test |
| `kritik.py` | Befunde der UI-Kritik (Nachtrag 27) |
| `ziffer.py` | Ziffer im laufenden Spiel ändern |
| `teststation.py` | Teststation und Startpunkt (Nachtrag 28 und 29) |
| `waechter.py` | Kompass-Wächter: Logik, Anzeige, Spielleitung, Freigaben (Nachtrag 30) |
| `bugjagd2.py` | Funde der Bugjagd vom 03.10.2026 |
| `bugjagd3.py` | Funde der Bugjagd vom 03.11.2026 (SPIEL.md §24), Port 8878: Leitung startet kalt in der Team-Ansicht und bleibt auf der Anmeldeseite, Foto-ZIP mit gelöschten Fotos, Start-Dialog bei erreichtem Löschdatum, Geräte-Test lädt Leaflet und Schriften aus `vendor/`. Teil 5: `val()` gibt NFC, `mock.js`-`norm` wie die Datenbank (`window.__norm`). Haken `__fotoNull` in `mock.js`. Probelauf `bugjagd3_db.py` (spielt W5 davor ein; Bremse in `team_eingabe`, `team_state`, `team_photo`, admin_start, team_selfie, norm mit NFC) |
| `bugjagd4.py` | Funde der Bugjagd vom 07.11.2026 (SPIEL.md §25), Port 8879: Texte zum Testmodus im laufenden Spiel, Beenden und Zurücksetzen mit frischem Status (zweites Leitungsgerät über `window.__WELT`), Ziffer-Rückfrage nur für die aktive Route, Escape im Ziffer-Dialog, später Standort-Rückruf, Koordinaten nur als Dezimalzahl, Fotos in den Rückfragen. Probelauf `bugjagd4_db.py` (admin_finish, admin_reset, admin_save_station) |
| `umbau.py` | Umbau Weiterentwicklung: Handy-Hülle, Reiter, Spielleitung mit Teamliste (Nachtrag 33) |
| `review1510.py` | Befunde des Code-Reviews vom 15.10.2026 (Nachtrag 34) |
| `lokal.py` | Leaflet und Schriften aus `vendor/`, keine Anfrage an unpkg oder Google (Nachtrag 35) |
| `version.py` | Versionszeile und "Neue Version laden" (Nachtrag 35) |
| `intro.py` | Startbild beim ersten Öffnen: Ablauf, Landung auf Logo und Überschrift, Überspringen, nur einmal, nicht bei der Spielleitung; `&intro=1` in der Adresse (sonst merkt `mock.js` es als gesehen) |
| `mappe.py` | Notfallmappe: Inhalt, hell im dunklen Design, Druck, Handy (Nachtrag 35) |
| `funkloch.py` | Eingaben ohne Netz, Abgleich, Serverfehler wie Funkloch; Schalter `window.__netz` in `mock.js` (Nachtrag 35) |
| `offline.py` | Service Worker: Start ohne Server, letzter Stand, Netz zuerst, Notausgang; baut eigenen Ordner mit mock.js inline (Nachtrag 35) |
| `rueckblick.py` | Rückblick-Show: Texte der App, Sperren und PIN, Laden und Vorbereiten, Kapitel, Aufbereiten, Tasten, Schutz vor dem Neuzeichnen, ohne Netz, Fotoauswahl, Bühne (Schrift, Rand, Striche, Bildschirmfotos `shots/rueckblick-*.png`), Probe (Nachtrag 36). Szenarien `rueckblick*` in `mock.js`; mit Gruppennummern aufrufbar (`rueckblick.py 6 7`), gesamt etwa 8 Minuten, also in zwei Läufen. Seit dem Audit 25.10.: Gruppe 6 (Tasten und Schutz: 600-ms-Sperre auch nach dem Lösen eines Halts) und Gruppe 11 (Abstand zum Ersten aus einzeln gerundeten Sekunden) erweitert |

| `fernbedienung.py` | Handy als Fernbedienung der Rückblick-Show: Show (`app.html`) und `rueckblick-fernbedienung.html` zugleich, rb_* über `page.route` auf ein gemeinsames Python-Objekt; PIN, Befehle wie die Tasten, Doppeltipp, Stand, Moderation, „Keine Show gefunden“, Netzfehler, Bildrate, Probe, 390/360 px, hell/dunkel (Nachtrag 37). `mock.js`: rb_* im Speicher der Seite, `__rbEcht` ans Netz, `__rbFehlt` wie ohne Migration, nicht in `__RPC_LOG`. Gruppe 5 (neu, Audit 25.10.): `pause` wirkt im Halt und Endhalt nicht |
| `audit2510.py` | Code-Audit vom 25.10.2026, Teile 1 bis 11 (App und Rückblick). Neue Haken in `mock.js`: `__halten`/`__freigeben`, `__weg`, `__serverJetzt`, `__leitung(name)`. Probelauf `audit2510_db.py` (Migration `20261025090000_audit.sql`); dazu `python tools/test_sql_bremse.py` |
| `admin.py` | Spielleitung-Durchsicht (02.11.2026), Port 8876, 390/768/1280 px: Liste vor der Karte, Knöpfe der Teamliste, Reiter, Löschknöpfe, Teilnehmende, Zeitachse, Kopf, ein Startknopf |
| `handy.py` | Handy-Durchsicht (01.11.2026), Port 8874, 360 px: Übergabe-Fenster, Leitung im Kopf, Kompass-Hinweis, Akku-Zeile, Ende, Fehlversuch, Marke, Zähler |
| `w5.py` | W5 (03.11.2026), Port 8877: Eingaben mit Schlüssel der Leitung, Notweg mit Admin-PIN (leer, falsch, richtig, schon im Tab), Seite „Admin-PIN fehlt“ nach Neustart, eigener Code ohne PIN, Datenbank ohne Migration (PGRST202), keine Eingabe ruft `rpc()` direkt; seit 09.11. Notweg-Schlüssel statt PIN im Tab (Teil 10). Haken in `mock.js`: `__W5`, `__OHNE_W5`, `__OHNE_NOTWEG`, `__NOTWEG`, `__EINGABE_ARGS`. Probeläufe: `w5_eingaben_db.py`, `notweg_db.py` |
| `ui2212.py` | Oberfläche in Bewegung (22.12.2026, SPIEL.md §27), Port 8881: Koffer und Ziffern aus und mit `&koffer=1` wieder da, Kopf, Bogen und Rose, Versuchspunkte, Stempel, Feier genau einmal, Auslosung (`&auslosung=1`), fertiges Team, reduzierte Bewegung |
| `startgruppen.py` | Startgruppen (22.12.2026, SPIEL.md §28), Port 8882: Gruppen einstellen und verschieben, „Los“ je Team mit Doppeltipp und Zurücknehmen, Laufzeit und Gesamtzeit, wartende Handys springen ins Spiel, Datenbank ohne die Migration |
| `startgruppen_db.mjs` | Migration `20261222120000_startgruppen.sql` in einer eigenen leeren Datenbank (PGlite, Node). Braucht keinen Zugang und kein Chrome, läuft auch unter Windows in Sekunden: `npm i --prefix <ordner> @electric-sql/pglite`, dann `node tools/pruefstand/startgruppen_db.mjs <ordner>/node_modules/@electric-sql/pglite/dist/index.js` |
| `vorfall.py` | Vorfälle am Eventtag (23.12.2026, SPIEL.md §31), freier Port: Handy verbinden mit QR-Code und Code, PIN ändern und Sperre, Zeiten ändern, Sicherung und Datei, Datenbank ohne die Migration. `--teile 1,2` für einzelne Abschnitte, `--bilder <ordner>` für Fotos |
| `seed_stationen_db.mjs` | `supabase/seed-stationen-prag.sql` überschreibt keine eingetragenen Rätsel (24.12.2026), eigene leere Datenbank, Aufruf wie `startgruppen_db.mjs` |
| `vorfall_db.mjs` | Migration `20261223120000_vorfall.sql` in einer eigenen leeren Datenbank, Aufruf wie `startgruppen_db.mjs` |
| `bugjagd5.mjs` | Bugjagd vom 24.12.2026 (SPIEL.md §32), Oberfläche ohne Chrome: `index.html` und `mock.js` in jsdom, läuft auch unter Windows. `npm i --prefix <ordner> jsdom`, dann `node tools/pruefstand/bugjagd5.mjs <ordner>/node_modules/jsdom/lib/api.js`, dahinter wahlweise Fallnummern wie `1,2` |
| `bugjagd5.py` | Dieselbe Bugjagd, was einen echten Browser braucht (Dateiauswahl, Moderationstexte, Startbild), freier Port, `--teile 1,14,15` |
| `bugjagd5_db.mjs` | Migration `20261224150000_bugjagd5.sql` in einer eigenen leeren Datenbank, Aufruf wie `startgruppen_db.mjs`; `--ohne` zeigt den alten Stand |
| `randfaelle.py`, `randfaelle_db.mjs` | Randfälle am Eventtag (22.12.2026): Belastung und Ausfälle, meldet Befunde statt ok und FEHLT |
| `rollen_akku.py` | Rollen und Akku (29.10.2026), Port 8873: Rolle vom Server mit stillem Wechsel in beide Richtungen (ab `drawn`), Übergabe-Fenster mit Personen und Akku, Spielleitung nimmt die Leitung weg, Notweg-Tablet `sj.hand`, Abmelden und `sj.abgemeldet` (F1), Akku-Fenster bei 20 % und 10 % je einmal, Akku-Hinweis, Spielleitung (Vermerk ab 20 %, unter 10 % unter „Braucht dich“), Meldungen mit Akku, alte Datenbank (PGRST202), iPhone ohne Akku, Texte. Haken in `mock.js`: `__akku(level, laedt)`, `__akkuStart`, `__AKKUS`, `__MEMBER_ARGS`, `__REPORT_ARGS`, `__AKKU`; Szenarien `rolle-*`, `akku-*`, `admin-akku`. Probelauf gegen die Datenbank: `rollen_akku_db.py` |

Chrome 155 hängt auf dem Arbeitsrechner beim `browser.close()` nach einer Seite mit Leaflet-Karte (manchmal auch
ohne). Die neuen Skripte drucken OK oder FEHLT vorher und enden über `abschluss.py`, das nur die eigenen
Chrome-Prozesse beendet (seit 07.11.2026 nach Prozessbaum, nicht mehr nach Kommandozeile).

## Probeläufe gegen die echte Datenbank

`*_db.py` spielt eine Migration in EINEM DO-Block ein, prüft und wirft am Ende
absichtlich einen Fehler: der Server nimmt alles zurück (`PROBELAUF_OK`). Erst
danach die Migration mit `python tools/sql.py <datei>` einspielen. Braucht den
Zugang aus `tools/sql.py`.

`name_db.py`, `selfie_db.py`, `teststation_db.py`, `startpunkt_db.py`,
`waechter_db.py`, `rechte_db.py` (Rechte aller internen Hilfsfunktionen),
`bugjagd2_db.py`, `namenssuche_db.py`, `namenssuche_grenze_db.py`, `eingaben_db.py`,
`rueckblick_steuerung_db.py` (Fernbedienung, Nachtrag 37), `w5_eingaben_db.py` (W5, 03.11.2026; mit `--ohne` rot), `bugjagd3_db.py` (Bugjagd 03.11.2026, nach W5). `bugjagd4_db.py` (Bugjagd 07.11.2026; mit `--ohne` rot). `notweg_db.py` (Notweg-Schlüssel 09.11.2026, nach W5 und bugjagd3; mit `--ohne` Abbruch). Mit `--ohne` zeigen `rechte_db.py`, `bugjagd2_db.py`,
`namenssuche_grenze_db.py`, `eingaben_db.py` und `rueckblick_steuerung_db.py` den Stand ohne Migration.
