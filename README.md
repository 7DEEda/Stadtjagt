# Stadtjagd

Digital geführtes Geocaching für die TSE-Teamfahrt in Prag: Anmeldung per Link,
zufällige Teamauslosung, fünf Stationen mit GPS-Check-in und Rätsel,
sechsstelliger Koffercode, Live-Karte mit den gelaufenen Routen und einer
Zeitachse für die Spielleitung.

Vollständiger Kontext, Architektur, Datenschutz und offene Punkte:
**[HANDOFF.md](HANDOFF.md)**

Wie Spiel und Code funktionieren (Regeln, Zustände, Abläufe, Aufbau): **[SPIEL.md](SPIEL.md)**

Stand 09.10.2026: Der Umbau "Weiterentwicklung" ist live (Handy-Hülle mit
Aktionsleiste und drei Reitern, Spielleitung mit "Karte und Teams"). Nächster
Schritt: Handytest der neuen Hülle, danach der Stresstest. Einzelheiten im
HANDOFF unter "Umbau Weiterentwicklung (Nachtrag 33)" und "Stand zum Fortsetzen".

## Ansichten

| Pfad | Für wen |
|---|---|
| `#/public` | alle Teilnehmenden: anmelden, Team nachschlagen, Rangliste |
| `#/team` | Handy der Teamleitung, erkannt am eigenen Handy (ohne Code) |
| `#/admin` | Spielleitung, Login per PIN |
| `#/rueckblick`, `#/rueckblick/probe` | Rückblick-Show nach dem Spiel am Beamer (Probe mit Beispieldaten) |
| `rueckblick-fernbedienung.html` | Handy der Spielleitung: Fernbedienung und Moderation der Rückblick-Show, PIN |

Die PIN steht in `game_state.admin_pin` und bewusst nicht in diesem Repo, weil
es öffentlich ist. Ändern über den Endpunkt `admin_set_pin` oder direkt, seit
Nachtrag 20 mit mindestens 12 Zeichen (am besten eine Passphrase):

```sql
update game_state set admin_pin = 'vier lange Wörter hier' where id = 1;
```

## Schnellstart

1. Supabase-Projekt anlegen, Region Frankfurt.
2. SQL einspielen: alle Dateien in `supabase/migrations` in
   Dateinamen-Reihenfolge, per `tools/sql.py` oder im SQL-Editor.

   Die Init-Datei beginnt mit `drop table ... cascade`. Auf einer Datenbank mit
   echten Daten niemals erneut ausführen.
3. In `config.js` eintragen: Project URL und **Publishable key**
   (`sb_publishable_…`, Supabase → Project Settings → API). Der Secret key
   (`sb_secret_…`) gehört dort nicht hinein.
4. In `config.js` die WhatsApp-Nummer unter `support.phone` eintragen, sonst
   erscheint kein Hilfe-Knopf. Achtung, die Nummer wird öffentlich.
5. Stationen setzen: `supabase/seed-stationen-prag.sql` einspielen (nur Orte und
   Koordinaten, überschreibt nichts Eingetragenes). Rätsel, Lösungen, Tipps und
   Ortshinweise danach im Reiter Stationen eintragen, nie im Repo: es ist öffentlich.
6. Repo nach GitHub pushen, unter Settings → Pages als Quelle „GitHub Actions“
   wählen.

## Aufbau

```
index.html                     komplette App, kein Build nötig
design-system/                 Regeln (MASTER.md) und Ansicht (index.html) des Design Systems
config.js                      Supabase-Zugang und WhatsApp-Nummer
geraete-test.html              Geräte-Test: prüft auf einem Handy alles, was das Spiel braucht
geraete-tests.js               die Suite dazu, ein Baustein je Test
kompass-test.html              leitet auf geraete-test.html weiter
rueckblick.js, rueckblick.css  Rückblick-Show, nur mit #/rueckblick geladen
rueckblick-fernbedienung.html  Fernbedienung der Show fürs Handy (Migration 20261017090000)
tools/testlaeufe.py            Läufe des Geräte-Tests nach testlaeufe/ holen
vendor/qrcode.js               QR-Generator für die Rückblick-Fernbedienung, lokal
tools/sql.py                   SQL an die Datenbank schicken, ohne den SQL-Editor
tools/schema_abzug.py          Stand der Datenbank nach supabase/schema/ abziehen, --pruefen vergleicht
tools/pruefstand/              UI-Prüfstand: App ohne Datenbank in jedem Zustand fotografieren
supabase/migrations/*.sql      Schema, Rechte und die gesamte Spiellogik
supabase/schema/               heutiger Stand je Funktion, Tabelle und Sicht (erzeugt, siehe dortige README)
supabase/seed-*.sql            Prager Stationen und Testpersonen
.github/workflows/pages.yml    Deployment auf GitHub Pages
```

## Seit dem 30.09.2026 dabei

- **Gruppenselfie** an jeder Station, abschaltbar im Reiter „Fotos“: erst das
  Foto, dann die Ziffer. Album fürs Team, Galerie und ZIP für die Spielleitung.
- **Verschlüsselter Stationsname:** löst sich auf, je näher das Team kommt.
  Die Kreise dafür stellt man beim Bearbeiten der Station auf einer Karte ein.
- Hinweis bei ungefährem Standort, Kompass als
  Zeichen mit mitdrehender Nadel, Einmessen als Fenster.
- **Geräte-Test** (`geraete-test.html`): prüft auf einem Handy, was das Spiel
  braucht, und speichert den Lauf.
- **Seit dem 01.10.2026:** Schalter hell/dunkel oben rechts, Hinweis, wenn das
  Handy quer liegt, Zifferntastatur bei Zahlenlösungen, „Wir sind da“ zeigt die
  Entfernung. Das **Design System** liegt in `design-system/` (Regeln in
  `MASTER.md`, Ansicht in `index.html`, online unter `/design-system/`).
- **Seit dem 03.10.2026:** Teststation und Startpunkt je Route, **Kompass-Wächter**
  (erkennt im Testmodus einen falsch zeigenden Kompass, der Pfeil folgt dann der
  Laufrichtung, die Spielleitung sieht „Kompass falsch“), dazu die Funde einer
  Bugjagd (Nachtrag 31 und 32).

Prüfen ohne Datenbank: `python tools/pruefstand/selfie.py`, `name.py`,
`geraetetest.py`, `kritik.py`, `ziffer.py`, `teststation.py` (Probelauf `teststation_db.py`),
`waechter.py` (Kompass-Wächter, Probelauf `waechter_db.py`), `rueckblick.py` (Rückblick-Show),
`fernbedienung.py` (Handy als Fernbedienung der Show, Probelauf `rueckblick_steuerung_db.py`),
`audit2510.py` (Teile 1 bis 11 des Code-Audits vom 25.10.2026, Probelauf `audit2510_db.py`).
`rueckblick.py` hat seit dem Audit die Gruppen 6 und 11 erweitert, `fernbedienung.py` die neue Gruppe 5.
Neue Haken in `mock.js`: `__halten`/`__freigeben` (Antworten festhalten und wieder freigeben),
`__weg` und `__serverJetzt`. Die Migration `20261025090000_audit.sql` ist vorbereitet, noch nicht
eingespielt; `python tools/test_sql_bremse.py` prüft die Bremse in `tools/sql.py`. Einzelheiten in
`HANDOFF.md`, geordnet in `SPIEL.md` Abschnitt 11 bis 17.

## SQL ausführen

```bash
python tools/sql.py supabase/seed-stationen-prag.sql
python tools/sql.py --read-only -c "select status from game_state"
```

Stand der Datenbank abziehen und prüfen (nur lesend):

```bash
python tools/schema_abzug.py             # schreibt supabase/schema/
python tools/schema_abzug.py --pruefen   # Exit 1, wenn der Ordner vom Live-Stand abweicht
```

Braucht einen Personal Access Token in `%USERPROFILE%\.supabase\stadtjagt.token`
oder in `SUPABASE_ACCESS_TOKEN`. Einzelheiten in
[HANDOFF.md](HANDOFF.md#sql-ausführen-ohne-den-browser).

## Lokal testen

```bash
python -m http.server
```

Dann `http://localhost:8000/` öffnen. Per Doppelklick auf die Datei geht es
nicht: ohne HTTPS oder localhost gibt es keinen Standortzugriff, und
OpenStreetMap liefert ohne Referer keine Kartenkacheln.
