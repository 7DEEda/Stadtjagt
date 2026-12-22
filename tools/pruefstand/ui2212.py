"""Oberfläche in Bewegung und Schalter für Koffer und Ziffern (22.12.2026, SPIEL.md §27). Port 8881, 390 px Breite.

Im Wegwerf-Container aufrufen (Regel vom 31.10.2026). Am Ende steht OK oder FEHLT.
"""
import functools
import http.server
import pathlib
import re
import sys
import threading

sys.stdout.reconfigure(encoding="utf-8")
HIER = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
import shoot  # noqa: E402

shoot.bauen()
from playwright.sync_api import sync_playwright  # noqa: E402


class Leise(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


PORT = 8881
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Leise, directory=str(HIER)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
APP = f"http://127.0.0.1:{PORT}/app.html?szenario="
WORTE = re.compile(r"koffer|ziffer|rangliste|\bplatz \d", re.I)
fehler, err = [], []


def pruef(ok, text):
    print(("  ok    " if ok else "  FEHLT ") + text)
    if not ok:
        fehler.append(text)


def neu(b, szenario, breite=390, hoehe=844, ruhig=False):
    pg = b.new_page(viewport={"width": breite, "height": hoehe}, reduced_motion="reduce" if ruhig else "no-preference")
    pg.set_default_timeout(15000)
    pg.route("**/vendor/leaflet-1.9.4/**", lambda r: r.abort())
    pg.on("pageerror", lambda e: err.append(f"{szenario}: {e}"))
    pg.goto(APP + szenario)
    pg.wait_for_function("window.__fertig === true", timeout=30000)
    return pg


# Zählt jede Bühne und jeden Stempel, auch solche, die schon wieder weg sind
ZAEHLER = """() => { window.__auf = []; new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => {
  if (n.id === 'buehne' || n.id === 'stempel') __auf.push(n.id + ':' + (n.querySelector('h1') || n).textContent.trim()); }))).observe(document.body, { childList: true }); }"""


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)

    print("1 Koffer und Ziffern aus")
    for sz in ["leitung-unterwegs-standort", "leitung-raetsel", "leitung-koffer", "leitung-beendet", "selfie-offen", "leitung-startklar",
               "mitglied-unterwegs", "mitglied-raetsel", "mitglied-beendet", "fremd-beendet", "teamkarte-mitglied"]:
        pg = neu(b, sz)
        t = pg.inner_text("#app")
        if pg.locator(".ftabs [data-tab=team]").count():
            pg.click(".ftabs [data-tab=team]")
            t += pg.inner_text("#app")
        m = WORTE.search(t)
        pruef(not m, f"{sz}: kein Wort von Koffer, Ziffer, Platz oder Rangliste ({m and m.group(0)})")
        pg.close()
    pg = neu(b, "leitung-koffer")
    pruef("Ihr habt alle 5 Stationen geschafft" in pg.inner_text("#inhalt") and pg.locator("#tfin").count() == 0, "nach der letzten Station: geschafft, kein Eingabefeld")
    pruef(pg.evaluate("S.gps.on") is False, "Standort ist aus, wenn alles geschafft ist")
    pg.evaluate("S.team.state.caseHint = 'Trefft euch um 18 Uhr in der Lobby.'; render()")
    pruef("18 Uhr in der Lobby" in pg.inner_text("#inhalt"), "der Hinweis der Spielleitung erscheint, sobald er nichts von Koffern sagt")
    pg.close()
    pg = neu(b, "admin-stationen")
    pruef(not WORTE.search(pg.inner_text("#app").replace("Metallziffern", "").replace("die Ziffern hängen", "")), "Spielleitung, Stationen: ohne Ziffer und Koffer-Code")
    pg.click(f"[data-act=a-edit][data-id='{pg.evaluate('S.admin.state.stations[1].id')}']")
    pruef(pg.locator("#e-digit").count() == 0, "kein Ziffernfeld")
    pg.evaluate("() => { window.__gespeichert = null; const o = stationSpeichern; stationSpeichern = d => { window.__gespeichert = d; return o(d); }; }")
    alt = pg.evaluate("S.admin.state.stations[1].digit")
    pg.click("[data-act=a-save]")
    pg.wait_for_function("window.__gespeichert")
    pruef(pg.evaluate("__gespeichert.p_digit") == alt, f"Speichern lässt die Ziffer, wie sie war ({alt})")
    pg.close()
    pg = neu(b, "admin-karte")
    pg.evaluate("""() => { const t = S.admin.state.teams.find(x => x.name === 'Igel'); t.place = null; t.solved = 5; t.currentPosition = null; t.checkedInAt = null; render(); }""")
    z = pg.locator("[data-row=t-igel]").inner_text()
    pruef("alle Stationen geschafft" in z and "GPS" not in z, f"fertiges Team braucht niemanden mehr ({z!r})")
    pg.close()

    print("2 Schalter an: alles wieder da")
    pg = neu(b, "leitung-unterwegs-standort&koffer=1")
    pruef([x.split("\n")[0] for x in pg.locator(".ftabs [role=tab]").all_inner_texts()] == ["Weg", "Ziffern", "Team"], "drei Reiter")
    pg.click(".ftabs [data-tab=team]")
    pg.evaluate("S.pub = Object.assign({}, S.pub, { ranking: [{ teamName: 'Adler', place: 1, finishedAt: new Date().toISOString(), solved: 5 }] }); render()")
    pruef("Zieleinlauf" in pg.inner_text("#inhalt"), "Zieleinlauf im Reiter Team")
    pg.close()
    pg = neu(b, "leitung-koffer&koffer=1")
    pruef(pg.locator("#leiste #tfin").count() == 1, "Koffer-Code in der Leiste")
    pg.close()
    pg = neu(b, "leitung-platz2&koffer=1")
    pruef("Platz 2" in pg.inner_text("#app"), "Platz am Ende")
    pg.close()

    print("3 Kopf und Reiter")
    pg = neu(b, "leitung-unterwegs-standort")
    pruef("Station 2 von 5" in pg.inner_text(".kopf") and re.search(r"\d:\d\d h", pg.inner_text("#uhr")) is not None, "Station und Restzeit stehen im Kopf")
    pruef(pg.locator(".etappen i").count() == 5 and pg.locator(".etappen i.done").count() == 1, "ein Strich je Station, einer gefüllt")
    k = pg.evaluate("document.querySelector('.kopf').getBoundingClientRect().height")
    pruef(k <= 90, f"Kopf höchstens 90 px hoch ({k})")
    x = "document.querySelector('.gleiter').getBoundingClientRect().left"
    vorher = pg.evaluate(x)
    pg.click(".ftabs [data-tab=team]")
    pg.wait_for_timeout(600)
    pruef(pg.evaluate(x) > vorher + 100, "die Pille liegt unter dem gewählten Reiter")
    for act, wort in [("pub-hoch", "Hochhalten"), ("t-abgeben-frage", "Abgeben"), ("thema", "Hell oder dunkel")]:
        r = pg.locator(f".menue [data-act={act}]")
        pruef(r.inner_text() == wort and r.bounding_box()["height"] >= 44, f"Reiter Team: {wort}")
    pg.close()

    print("4 Kompass")
    pg = neu(b, "leitung-unterwegs-standort")
    lage = "(() => { const c = document.querySelector('.compass.gross').getBoundingClientRect(), i = document.querySelector('#inhalt'); return [c.width, c.height, i.scrollHeight - i.clientHeight]; })()"
    z = pg.evaluate(lage)
    pruef(abs(z[0] - z[1]) < 1 and z[0] >= 208, f"runde Scheibe ({z})")
    pruef(pg.evaluate("wegAnteil(S.team.state, S.team.state.station)") == 0, "am Anfang ist der Bogen leer")
    pg.evaluate("""() => { const s = S.team.state.station, p = S.gps.pos; __gps((s.lat + p.lat) / 2, (s.lng + p.lng) / 2, 8); }""")
    pg.wait_for_function("wegAnteil(S.team.state, S.team.state.station) > .3")
    pg.wait_for_timeout(400)
    n = pg.evaluate("wegAnteil(S.team.state, S.team.state.station)")
    pruef(.3 < n < 1 and pg.evaluate("+getComputedStyle(document.querySelector('#bogen')).opacity") == 1, f"näher dran: der Bogen wächst ({n:.2f})")
    pruef(abs(float(pg.evaluate("document.querySelector('#tcheck').style.getPropertyValue('--n')")) - n) < .02, "der Knopf füllt sich mit")
    pg.evaluate("WEG = null; render()")
    pruef(abs(pg.evaluate("wegAnteil(S.team.state, S.team.state.station)") - n) < .02, "der Fortschritt übersteht ein Neuladen")
    diff = pg.evaluate("""() => { const s = S.team.state.station; liveUpdate(); const g = S.gps, soll = bearingTo(g.pos, s); return richtung() == null ? null : (((g.needle - g.rose - soll) % 360) + 540) % 360 - 180; }""")
    pruef(diff is not None and abs(diff) < 1, f"Pfeil und Windrose passen zusammen ({diff})")
    pg.close()
    pg = neu(b, "leitung-unterwegs-standort", 360, 640)
    pruef(pg.evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('#inhalt').scrollWidth <= document.querySelector('#inhalt').clientWidth"), "360 px: nichts ragt seitlich hinaus")
    pg.close()

    print("5 Rätsel")
    pg = neu(b, "leitung-raetsel")
    pruef(pg.locator(".punkte i").count() == 3 and pg.locator(".punkte i.weg").count() == 0, "drei Versuche")
    h = pg.evaluate("document.querySelector('#leiste').getBoundingClientRect().height")
    pg.fill("#tans", "falsch")
    pg.click("[data-act=t-answer]")
    pg.wait_for_selector(".hinw.err")
    pruef(pg.locator(".punkte i.weg").count() == 1, "ein Fehlversuch löscht einen Punkt")
    pruef(abs(pg.evaluate("document.querySelector('#leiste').getBoundingClientRect().height") - h) < 1, "die Leiste springt dabei nicht")
    pg.close()

    print("6 Eingecheckt und geschafft")
    pg = neu(b, "leitung-testmodus")
    pg.evaluate(ZAEHLER)
    pg.click("#tcheck")
    pg.wait_for_selector("#stempel", state="attached")
    pg.wait_for_selector("#stempel", state="detached")
    pruef(pg.locator(".raetsel .riddle").is_visible(), "nach dem Stempel steht das Rätsel da")
    pg.fill("#tans", "egal")
    pg.click("[data-act=t-answer]")
    pg.wait_for_selector("#buehne.feier")
    pruef("Station 3 geschafft" in pg.inner_text("#buehne") and "Weiter zu Station 4" in pg.inner_text("#buehne"), "Feier nennt die Station")
    pg.click("#buehne")
    pg.wait_for_selector("#buehne", state="detached")
    pruef("Station 4 von 5" in pg.inner_text(".kopf"), "ein Tipp beendet die Feier")
    pg.evaluate("render(); render()")
    pg.wait_for_timeout(300)
    pruef(len(pg.evaluate("__auf")) == 2, f"jeder Moment genau einmal ({pg.evaluate('__auf')})")
    pg.close()
    pg = neu(b, "leitung-testmodus", ruhig=True)
    pg.evaluate(ZAEHLER)
    pg.click("#tcheck")
    pg.fill("#tans", "egal")
    pg.click("[data-act=t-answer]")
    pg.wait_for_selector("#buehne.feier")
    pruef(pg.evaluate("document.getAnimations().filter(a => a.effect.target.closest('#buehne')).length") == 0, "reduzierte Bewegung: die Feier steht still")
    pruef(not any(x.startswith("stempel") for x in pg.evaluate("__auf")), "reduzierte Bewegung: kein Stempel")
    pg.wait_for_selector("#buehne", state="detached")
    pg.close()

    print("7 Auslosung")
    pg = neu(b, "teamkarte-mitglied&auslosung=1")
    pg.wait_for_selector("#buehne.los")
    pg.click("#buehne .oben", position={"x": 10, "y": 10})   # erster Tipp: gleich das Ergebnis
    t = pg.inner_text("#buehne")
    pruef("Team Fuchs" in t and "Das sind deine Leute, Jonas" in t and "leitet das Team" in t, "Ergebnis mit Team, Leuten und Leitung")
    pruef(pg.locator("#buehne .leute li").count() == 8 and pg.locator("#buehne .leute li").first.inner_text().startswith("Anna Berger"), "acht Leute, die Leitung zuerst")
    pg.click("[data-los=hoch]")
    pg.wait_for_selector(".hochhalten")
    pg.click(".hochhalten")
    pg.wait_for_timeout(400)
    pruef(pg.locator("#buehne").count() == 0 and pg.evaluate("JSON.parse(localStorage.getItem('sj.auslosung')).name") == "Fuchs", "danach nie wieder")
    pg.evaluate("render()")
    pruef(pg.locator("#buehne").count() == 0, "auch nicht beim nächsten Abruf")
    pg.close()
    pg = neu(b, "teamkarte-mitglied&auslosung=1")
    pg.wait_for_selector("#buehne.los")
    pruef(pg.evaluate("document.activeElement.id") == "buehne", "der Fokus liegt in der Enthüllung, nicht auf der Seite dahinter")
    pg.evaluate("() => { const t = S.mit.team; Object.assign(t, { id: 't-neu', name: 'Otter' }); render(); }")
    pruef(pg.locator("#buehne").count() == 1 and pg.locator("#buehne h1").text_content() == "Team Otter", "neu ausgelost, während sie offen ist: sofort das neue Team")
    pg.evaluate("S.mit.team = null; auslosungZeigen(S.mit)")
    pruef(pg.locator("#buehne").count() == 0, "Auslosung gelöscht: die Enthüllung geht zu")
    pg.close()
    pg = neu(b, "teamsuche&auslosung=1")
    pruef(pg.locator("#buehne").count() == 0, "fremde Teams werden nicht enthüllt")
    pg.close()
    pg = neu(b, "mitglied-unterwegs&auslosung=1")
    pruef(pg.locator("#buehne").count() == 0, "nach dem Start keine Enthüllung mehr")
    pg.close()

    print("8 Funde der Prüfung vom 22.12.2026")
    pg = neu(b, "leitung-unterwegs-standort")
    pg.evaluate("buehneAuf('feier', '<h1>eins</h1>'); buehneZu(true); buehneAuf('feier', '<h1>zwei</h1>'); buehneZu()")
    pg.wait_for_timeout(500)
    pruef(pg.locator("#buehne").count() == 0, "zwei Bühnen kurz nacheinander: keine bleibt hängen")
    n = pg.evaluate("""() => { WEG = null; localStorage.removeItem("sj.weg"); const s = S.team.state.station, g = S.gps, p = g.pos, a = g.acc;
      g.acc = 600; g.pos = { lat: s.lat + .02, lng: s.lng }; const grob = wegAnteil(S.team.state, s); g.acc = a; g.pos = p; return [grob, wegAnteil(S.team.state, s)]; }""")
    pruef(n == [0, 0], f"grober erster Standort legt den Anfang des Bogens nicht fest ({n})")
    pg.evaluate("S.gps.pos = null; render()")
    pruef("unsicher" in pg.get_attribute(".compass.gross", "class"), "ohne Standort: Fragezeichen statt Pfeil")
    pg.close()
    pg = neu(b, "leitung-testmodus")
    pg.click("#tcheck")
    pg.wait_for_selector("#tans")
    pg.evaluate("S.team.hilfe = true; render()")
    pg.evaluate("""() => { window.__vor = S.team.state; const n = structuredClone(S.team.state); n.digits[2] = 5; n.solvedCount = 3; n.checkedIn = false;
      n.station = Object.assign({}, n.station, { position: 4 }); S.team.state = n; render(); }""")
    pruef(pg.locator("#buehne").count() == 0, "hinter einem Fenster keine Feier")
    pg.evaluate("S.team.hilfe = false; render()")
    pruef(pg.locator("#buehne.feier").count() == 1, "nach dem Schließen kommt sie")
    pg.evaluate("() => { buehneZu(); const n = S.team.state; S.team.state = __vor; render(); S.team.state = n; render(); }")
    pruef(pg.locator("#buehne").count() == 0, "eine verspätete alte Antwort löst keine zweite Feier aus")
    pg.close()

    print("9 Verschlüsselter Name, Selfie, Denkpause, Anmeldung und Ende")
    LANG = "Aussicht Letná, ehemalige Bergstation"
    for breite in (320, 390):
        pg = neu(b, "name-geheim-fern", breite, 640)
        for name in (None, LANG):
            if name:
                pg.evaluate("n => { S.team.state.station.name = n; render(); }", name)
            z = pg.evaluate("""() => { const p = document.querySelector('.panel.ort').getBoundingClientRect(), r = [...document.querySelectorAll('#geheim i')].map(i => i.getBoundingClientRect().right);
              return [Math.max(...r) <= p.right - 12, document.querySelector('#inhalt').scrollWidth <= document.querySelector('#inhalt').clientWidth]; }""")
            pruef(z == [True, True], f"{breite} px, {name or 'Rudolfstollen'}: die Klapptafel bleibt in der Karte ({z})")
        pg.close()
    NAH = "m => window.__gps(50.104441 + m / 111320, 14.419553, 8)"
    pg = neu(b, "name-geheim-fern")
    pg.evaluate("() => { window.__bu = 0; new MutationObserver(l => { window.__bu = Math.max(__bu, document.querySelectorAll('.ort h2 .bu').length); }).observe(document.querySelector('#app'), { childList: true, subtree: true }); }")
    pg.evaluate(NAH, 90)
    pg.wait_for_function("window.__bu > 0", timeout=5000)
    pg.wait_for_function("document.querySelector('.ort h2').innerHTML === 'Rudolfstollen'", timeout=5000)
    pruef(pg.evaluate("window.__bu") == 13, "ganz lesbar: der Name klappt einmal durch und steht danach als normaler Text da")
    pg.evaluate("() => { window.__bu = 0; S.team.tab = 'team'; render(); S.team.tab = 'weg'; render(); render(); }")
    pg.wait_for_timeout(200)
    pruef(pg.evaluate("window.__bu") == 0, "Reiterwechsel und Neuzeichnen spielen den Moment nicht noch einmal")
    pg.close()
    pg = neu(b, "name-geheim-fern", ruhig=True)
    pg.evaluate(NAH, 90); pg.wait_for_function("document.querySelector('.ort h2').textContent === 'Rudolfstollen'")
    pruef(pg.locator(".ort h2 .bu").count() == 0, "Bewegung reduziert: der Name steht einfach da")
    pg.close()

    pg = neu(b, "selfie-offen")
    pruef("Station 3 von 5" in pg.inner_text(".kopf") and "Foto" in pg.inner_text(".ftabs"), "Selfie: Kopf nennt die Station des Fotos, der Reiter heißt Foto")
    pruef(pg.locator("#leiste [data-act=t-selfie]").count() == 1 and pg.locator("#inhalt .btn").count() == 0, "Selfie: die eine Handlung steht in der Leiste")
    pg.evaluate("S.selfie = { pos: 3, foto: 'x', thumb: 'y', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', status: 'vorschau' }; render()")
    pruef("Sind alle drauf?" in pg.inner_text("#inhalt") and pg.locator("#leiste .btn").count() == 2, "Vorschau: Frage oben, zwei Knöpfe unten")
    pg.close()
    pg = neu(b, "leitung-beendet")
    pg.evaluate("S.team.state.selfie = { on: true, pending: null, replaceable: 4, photos: [{ position: 4, takenAt: '2026-12-22T10:00:00Z' }] }; S.gross = { pos: 4 }; render()")
    pruef(pg.locator(".fotogross").count() == 1 and pg.locator("[data-act=t-foto-ersetzen]").count() == 0, "nach dem Ende: kein Neu aufnehmen mehr, das ins Leere liefe")
    pg.close()

    pg = neu(b, "leitung-denkpause", 320, 568)
    z = pg.evaluate("() => { const r = document.querySelector('#pause').getBoundingClientRect(); return [r.top >= 0 && r.bottom <= innerHeight, /^[01]:[0-5][0-9]$/.test(document.querySelector('#pause b').textContent)]; }")
    pruef(z == [True, True], f"Denkpause: Uhr auch auf 320 x 568 im Blick ({z})")
    a1 = pg.inner_text("#pause"); pg.wait_for_timeout(2200)
    pruef(pg.inner_text("#pause") != a1, "die Uhr läuft")
    pg.close()

    pg = neu(b, "anmeldung-leer")
    pg.fill("#pname", "Petra Probe"); pg.click("[data-act=pub-reg]"); pg.wait_for_selector(".dabeisein .stempel")
    pruef("Du bist dabei, Petra." in pg.inner_text(".dabeisein"), "angemeldet: Stempel und Name")
    pg.close()
    pg = neu(b, "leitung-startklar")
    pruef(pg.locator(".teamkarte .leute li").first.inner_text().startswith("Anna Berger") and pg.locator(".teamkarte .kreis").count() == 1, "startklar: gleiche Team-Karte wie bei den Mitgliedern, Leitung zuerst")
    pg.click(".teamkarte .kreis")
    pruef(pg.locator(".hochhalten").count() == 1, "das Tier lässt sich hochhalten")
    pg.close()
    pg = neu(b, "leitung-beendet")
    pruef(pg.locator(".fertig .uhrwerk circle").count() == 5 and pg.locator(".fertig .uhrwerk circle.done").count() == 4, "Ende: Ring mit vier von fünf Stationen")
    pg.close()
    for sz in ("leitung-unterwegs-standort", "mitglied-unterwegs", "teamkarte-mitglied", "leitung-beendet", "fremd-beendet", "leitung-koffer"):
        pg = neu(b, sz)
        t = pg.inner_text("#app")
        pruef("Rückblick" not in t and "Abendessen" not in t, f"{sz}: verrät nichts vom Rückblick")
        pg.close()

    print("10 Funde der zweiten Prüfung vom 22.12.2026")
    pg = neu(b, "leitung-denkpause")
    pg.evaluate("S.msg = { type: 'err', ort: 'leiste', text: 'Dreimal falsch. Zwei Minuten Denkpause für euer Team.' }; render()")
    pg.evaluate("() => { S.team.state.lockedUntil = null; render(); }")
    pg.wait_for_selector("#leiste #tans")
    pruef("Dreimal falsch" not in pg.inner_text("#leiste"), "nach der Pause steht der Pausensatz nicht mehr unter dem freien Feld")
    pg.close()
    pg = neu(b, "name-geheim-fern")
    pg.evaluate("S.team.tab = 'team'; render()")
    pg.evaluate(NAH, 90); pg.wait_for_timeout(300)
    pg.evaluate("render(); S.team.tab = 'weg'; render()")
    pruef(pg.locator(".ort h2 .bu").count() == 13, "im Reiter Team lesbar geworden: der Moment kommt beim Zurückwechseln")
    pg.close()
    pg = neu(b, "selfie-offen", 320, 568)
    n = pg.evaluate("""() => { const alt = geheimStand; let n = 0; window.geheimStand = geheimStand = (...a) => { n++; return alt(...a); }; render(); geheimStand = alt; return n; }""")
    pruef(n == 0, f"während des Selfies läuft der Name der nächsten Station nicht schon ab ({n})")
    pg.evaluate("S.selfie = { pos: 3, foto: 'x', thumb: 'y', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', status: 'vorschau' }; S.team.tab = 'team'; window.__funkloch = 'nur-foto'; render()")
    pg.click("[data-act=t-selfie-ok]")
    pg.wait_for_function("S.selfie && S.selfie.status === 'fehler' && document.querySelector('#inhalt .msg.err')", timeout=30000)
    pruef("Das Foto kam nicht durch" in pg.inner_text("#inhalt"), "Upload aus dem Reiter Team scheitert: der Grund steht da")
    pg.close()
    pg = neu(b, "leitung-startklar")
    pg.focus(".teamkarte .kreis"); pg.keyboard.press("Enter")
    pg.wait_for_selector(".hochhalten")
    pruef(True, "Team-Zeichen auch mit der Tastatur")
    pg.close()
    pg = neu(b, "leitung-raetsel", 320, 400)
    z = pg.evaluate("""() => { const i = document.querySelector('#inhalt'); i.scrollTop = 60; render(); const a = document.querySelector('#inhalt').scrollTop;
      S.team.state.checkedIn = false; render(); return [a, document.querySelector('#inhalt').scrollTop]; }""")
    pruef(z[0] > 0 and z[1] == 0, f"gleiche Phase behält die Stelle, neue Phase beginnt oben ({z})")
    pg.close()
    b.close()

pruef(not err, f"keine Seitenfehler {err}")
srv.shutdown()
print("FEHLT: " + "; ".join(fehler) if fehler else "OK")
sys.exit(1 if fehler else 0)
