# Startgruppen und Gesamtzeit (Konzept, 22.12.2026)

Gebaut am 22.12.2026, siehe SPIEL.md §28. Grundlage: Planung vom 22.12.2026.

## Ablauf

1. Rund 9 Teams, aufgeteilt in 3 Gruppen zu je 3 Teams.
2. Gruppe 1 bekommt im Hotel eine Aufgabe, zum Beispiel ein Kartenhaus. Wer fertig ist, geht los.
3. Fünf bis zehn Minuten später ist Gruppe 2 dran, dann Gruppe 3. So gehen nie 100 Leute auf einmal aus dem Hotel.
4. Es gewinnt die kürzeste Gesamtzeit: vom eigenen Start bis zur letzten gelösten Station. Wer zuerst ankommt, ist egal.
5. Plätze und Koffer gibt es erst am nächsten Tag bei der Auflösung.

## Was schon da ist

- Koffer und Ziffern sind in der App ausgeschaltet (SPIEL.md §27).
- Der Rückblick wertet nach Gesamtzeit und versteht `startedAt` und `startGroup` je Team. Die Datenbank liefert beides
  noch nicht. Bis dahin zählt für alle der gemeinsame Start.
- Ohne Koffer-Code gilt ein Team mit der letzten gelösten Station als im Ziel (App und Rückblick).

**Wichtig:** Ohne den Umbau unten misst das Spiel ab „Spiel starten“ für alle dieselbe Zeit. Wer später losgeht, wäre
im Nachteil. Vor einem Spiel mit Startgruppen muss dieser Umbau fertig sein.

## Was zu bauen ist

**Datenbank (eine Migration)**
- `teams.start_group` und `teams.started_at`.
- `admin_team_start(p_pin, p_team)` stempelt den Start mit der Uhr des Servers, `admin_team_start_zurueck` nimmt einen
  Fehlgriff zurück, solange das Team nichts eingecheckt hat.
- `admin_draw` verteilt die Gruppen gleich mit, die Spielleitung kann ein Team umsetzen.
- `check_in`, `submit_answer` und `report_position` nehmen vor dem eigenen Start nichts an.
- `team_state`, `member_state` und `admin_state` liefern Gruppe, Startzeit und Restzeit je Team.
- `admin_reset` und das Neuauslosen leeren die Startzeiten.
- `public_state` nennt keine Plätze und keine Zeiten, sonst ist die Auflösung vorher im Netz lesbar.

**Spielleitung**
- Reiter Karte und Teams: vor dem Start nach Gruppen sortiert, ein großer Knopf „Los“ je Team.
- Je Gruppe die Uhrzeit, zu der sie dran ist, damit niemand im Kopf rechnet.
- Nach dem Start in jeder Zeile die laufende Zeit, nach der letzten Station die Gesamtzeit.

**Handys**
- Vor dem eigenen Start: „Ihr startet in Gruppe 2“ und ungefähr wann. Mit „Los“ springt das Handy auf den Kompass.
- Die Restzeit zählt ab dem eigenen Start.
- Am Ende keine Zeit und kein Platz, nur „Alle Stationen geschafft“.

**Rückblick**
- Die Texte zur Kofferübergabe bleiben, die Übergabe passiert ja dort.
- Prüfen mit Gruppen, die sich überholen, und mit einem Team, das nicht fertig wird.

## Offene Fragen

| Frage | Vorschlag |
|---|---|
| Wann beginnt die Zeit? | Beim Losgehen. Die Aufgabe im Hotel bringt dann nur den früheren Aufbruch, keinen Zeitvorteil. |
| Was zählt bei Teams, die nicht fertig werden? | Erst die Zahl der Stationen, dann die Zeit bis zur letzten gelösten. |
| Gilt die Spieldauer je Team? | Ja, ab dem eigenen Start. |
| Sieht ein Team am Ende seine eigene Zeit? | Nein, sonst rechnen sich alle die Plätze vor der Auflösung aus. |
| Laufen alle dieselbe Reihenfolge? | Ja. Fünf bis zehn Minuten Abstand reichen, damit sich die Gruppen an Station 1 nicht stauen. In der Probe prüfen. |
