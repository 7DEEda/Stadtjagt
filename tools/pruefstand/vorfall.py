"""Vorfälle am Eventtag in der Oberfläche (23.12.2026, SPIEL.md §31): Handy verbinden, PIN, Zeiten, Sicherung.

Im Wegwerf-Container aufrufen (Regel vom 31.10.2026). Am Ende steht OK oder FEHLT. Die Datenbank prüft vorfall_db.mjs.
Mit --bilder <ordner> legt das Skript Bildschirmfotos ab, mit --teile 1,2 laufen nur diese Abschnitte.
"""
import functools
import http.server
import json
import pathlib
import sys
import threading

sys.stdout.reconfigure(encoding="utf-8")
HIER = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
import shoot  # noqa: E402

shoot.bauen()
from playwright.sync_api import sync_playwright  # noqa: E402

BILDER = pathlib.Path(sys.argv[sys.argv.index("--bilder") + 1]) if "--bilder" in sys.argv else None
if BILDER:
    BILDER.mkdir(parents=True, exist_ok=True)


TEILE = sys.argv[sys.argv.index("--teile") + 1].split(",") if "--teile" in sys.argv else None


def teil(n):
    return TEILE is None or str(n) in TEILE


class Leise(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


PORT = 0   # ein freier Port: die Teile dürfen gleichzeitig laufen
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Leise, directory=str(HIER)))
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
APP = f"http://127.0.0.1:{PORT}/app.html?szenario="
fehler, err = [], []


def pruef(ok, text):
    print(("  ok    " if ok else "  FEHLT ") + text)
    if not ok:
        fehler.append(text)


def neu(b, szenario, breite=390, hoehe=844, vorher=None):
    pg = b.new_page(viewport={"width": breite, "height": hoehe})
    pg.set_default_timeout(15000)
    pg.route("**/vendor/leaflet-1.9.4/**", lambda r: r.abort())
    pg.on("pageerror", lambda e: err.append(f"{szenario}: {e}"))
    if vorher:
        pg.add_init_script(vorher)
    pg.goto(APP + szenario)
    pg.wait_for_function("window.__fertig === true", timeout=30000)
    return pg


def bild(pg, name):
    if BILDER:
        pg.wait_for_timeout(250)
        pg.screenshot(path=str(BILDER / f"{name}.png"))


def passt(pg, was):
    pruef(pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{was}: nichts läuft über den Rand")
    klein = pg.evaluate("[...document.querySelectorAll('.dialog button, .dialog input, .sicher button, a[href=\"#/handy\"]')].filter(x => x.offsetHeight && x.offsetHeight < 43.5).map(x => x.textContent.trim() + ' ' + x.offsetHeight)")
    pruef(not klein or pg.evaluate("!matchMedia('(pointer:coarse)').matches"), f"{was}: Tippflächen ({klein})")


def zeile(pg, name):
    return pg.locator(".tliste .row", has=pg.locator(f"b:text-is('{name}')"))


def reiter(pg, tab):
    pg.click(f"[data-act=a-tab][data-tab={tab}]")


def abruf(pg):
    pg.evaluate("rpc('admin_state', { p_pin: S.admin.pin }).then(s => { S.admin.state = s; handyStand(); })")


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)

    if teil(1):
        print("1 Spielleitung gibt einen Code aus")
        for breite, hoehe, art in [(1100, 900, "breit"), (360, 740, "schmal")]:
            pg = neu(b, "gruppen-los", breite, hoehe)
            zeile(pg, "Adler").locator(".row-main").click()
            zeile(pg, "Adler").locator("[data-act=a-handy]").click()
            pg.wait_for_selector(".dialog .code12")
            pruef(pg.inner_text(".code12").replace("\xa0", " ") == "1234 5678 9013", f"{art}: Code in drei Gruppen")
            pruef(pg.locator(".qr svg").count() == 1, f"{art}: QR-Code da")
            pruef("Wartet auf das Handy" in pg.inner_text("#handystand"), f"{art}: wartet")
            passt(pg, f"Handy-Fenster {art}")
            bild(pg, f"handy-fenster-{art}")
            pg.evaluate("Object.values(__HANDY)[0].benutzt = true")
            abruf(pg)
            pg.wait_for_function("document.querySelector('#handystand').classList.contains('ok')")
            pruef("Verbunden" in pg.inner_text("#handystand"), f"{art}: meldet verbunden, ohne das Fenster neu zu bauen")
            pg.keyboard.press("Escape")
            pruef(pg.locator(".dialog").count() == 0, f"{art}: Escape schließt")
            pg.close()
        pg = neu(b, "admin-teilnehmende", 1100, 900)
        reiter(pg, "people")
        pg.locator("[data-act=a-person]").first.click()
        pruef(pg.locator(".personen [data-act=a-handy]").count() == 1, "auch bei jeder Person")
        bild(pg, "person")
        pg.click(".personen [data-act=a-handy]")
        pg.wait_for_selector(".dialog .qr svg")
        pg.evaluate("S.admin.fenster.giltBis = new Date(Date.now() - 1000).toISOString(); handyStand()")
        pruef("abgelaufen" in pg.inner_text("#handystand"), "abgelaufener Code wird gesagt")
        pg.close()

    if teil(2):
        print("2 Handy verbinden")
        pg = neu(b, "leitung-login")
        pruef(pg.locator("a[href='#/handy']").count() == 1, "Weg von der Seite Teamleitung")
        pg.close()
        for sz in ["anmeldung-leer", "teamsuche"]:
            pg = neu(b, sz)
            pruef(pg.locator("a[href='#/handy']").count() == 1, f"Weg von {sz}")
            passt(pg, sz)
            bild(pg, sz)
            pg.close()
        pg = neu(b, "teamkarte-mitglied")
        pruef(pg.locator("a[href='#/handy']").count() == 0, "wer sein Team sieht, sieht den Weg nicht")
        pg.close()

        def verbinden(sz, person, vorher=None, link=True):
            """Öffnet den Link mit dem Code für person und gibt die Seite vor dem Tippen zurück."""
            pg = neu(b, sz, vorher=vorher)
            pg.evaluate("n => rpc('admin_state', { p_pin: '4711' }).then(s => { __HANDY['123456789012'] = { id: s.participants.find(p => p.name === n).id, tok: null, benutzt: false }; })", person)
            pg.evaluate("location.hash = '#/handy/123456789012'" if link else "location.hash = '#/handy'")
            pg.wait_for_selector("#hcode")
            return pg

        pg = verbinden("teamsuche", "Anna Berger")
        pruef(pg.input_value("#hcode").replace("\xa0", " ") == "1234 5678 9012", "QR-Link füllt den Code aus")
        pruef("123456789012" not in pg.url, "der Code steht nicht mehr in der Adresse")
        pruef(pg.evaluate("!window.__CONNECT"), "ohne Tipp passiert nichts")
        passt(pg, "Handy verbinden")
        bild(pg, "verbinden")
        pg.click("[data-act=h-verbinden]")
        pg.wait_for_function("S.view === 'team' && S.team.code === 'FUCHS-4821'")
        pruef(True, "die Teamleitung landet von selbst in ihrer Ansicht")
        pruef(pg.evaluate("LS.getItem('sj.name') === 'Anna Berger' && /^[0-9a-f]{64}$/.test(LS.getItem('sj.token')) && !SS.getItem('sj.handy.neu')"), "Name und Schlüssel gemerkt")
        pg.close()
        pg = verbinden("teamsuche", "Jonas Keller")
        pg.click("[data-act=h-verbinden]")
        pg.wait_for_function("S.view === 'public' && S.mit && S.mit.team")
        pruef(pg.evaluate("S.mit.team.name") == "Fuchs", "ein Mitglied sieht sein Team")
        pg.close()
        pg = verbinden("teamkarte-mitglied", "Anna Berger")
        pruef("gehört gerade zu Jonas Keller" in pg.inner_text("main"), "Warnung, wenn das Handy schon jemandem gehört")
        pg.click("[data-act=h-verbinden]")
        pg.wait_for_function("S.view === 'team'")
        pruef(pg.evaluate("S.myName") == "Anna Berger", "danach gehört es der neuen Person")
        pg.close()
        pg = verbinden("teamsuche", "Anna Berger", link=False)
        pg.fill("#hcode", "9999 9999 9999")
        pg.keyboard.press("Enter")
        pg.wait_for_selector(".msg.err")
        pruef("gilt nicht mehr" in pg.inner_text(".msg.err") and pg.input_value("#hcode") == "9999 9999 9999", "falscher Code: Meldung, Eingabe bleibt")
        pg.fill("#hcode", "123456789012")
        pg.evaluate("window.__verlieren = ['connect_phone']")
        pg.click("[data-act=h-verbinden]")
        pg.wait_for_function("!S.busy && S.msg && !S.msg.text.includes('gilt nicht mehr')")
        pg.evaluate("window.__verlieren = null")
        pg.click("[data-act=h-verbinden]")
        pg.wait_for_function("S.view === 'team'")
        pruef(pg.evaluate("new Set(__CONNECT.slice(-2).map(x => x.p_token)).size === 1"), "verlorene Antwort: der zweite Tipp schickt denselben Schlüssel und klappt")
        pg.close()
        pg = verbinden("teamsuche", "Anna Berger", vorher="window.__OHNE_VORFALL = true")
        pg.click("[data-act=h-verbinden]")
        pg.wait_for_selector(".msg.err")
        pruef("Spielleitung" in pg.inner_text(".msg.err"), "Datenbank ohne die Migration: verständliche Meldung")
        pg.close()

    if teil(3):
        print("3 Altes Handy und wiederhergestellter Stand")
        pg = neu(b, "teamkarte-mitglied")
        pg.evaluate("window.__alt = LS.getItem('sj.token'); LS.setItem('sj.token', 'f'.repeat(64)); S.mit = null; refresh()")
        pg.wait_for_function("!LS.getItem('sj.token')")
        pruef(pg.evaluate("JSON.parse(LS.getItem('sj.token.alt')).tok === 'f'.repeat(64)"), "unbekannter Schlüssel wird geparkt, nicht weggeworfen")
        pg.evaluate("LS.setItem('sj.token.alt', JSON.stringify({ tok: window.__alt, name: 'Jonas Keller', bis: Date.now() + 1000000 })); S.altGefragt = 0; refresh()")
        pg.wait_for_function("LS.getItem('sj.token') === window.__alt && S.mit && S.mit.team")
        pruef(pg.evaluate("!LS.getItem('sj.token.alt')"), "ist er wieder bekannt, ist das Handy von selbst wieder dabei")
        pg.close()

    if teil(4):
        print("4 PIN")
        pg = neu(b, "gruppen-los", 390, 844, "window.__PIN_KURZ = true")
        pruef("zu kurz" in pg.inner_text(".msg.err"), "Hinweis auf die kurze PIN")
        passt(pg, "PIN-Hinweis")
        bild(pg, "pin-hinweis")
        pg.click(".msg.err [data-tab=settings]")
        pg.fill("#pinneu", "kurz")
        pg.click("[data-act=a-pin]")
        pg.wait_for_selector(".msg.err:has-text('12 Zeichen')")
        pg.fill("#pinneu", "drei gute woerter")
        pg.fill("#pinneu2", "drei gute worte")
        pg.click("[data-act=a-pin]")
        pg.wait_for_selector(".msg.err:has-text('verschieden')")
        pruef(pg.evaluate("S.admin.pin") == "4711", "zu kurz und verschieden werden abgelehnt")
        pg.locator("#pinneu").scroll_into_view_if_needed()
        bild(pg, "pin-form")
        pg.fill("#pinneu2", "drei gute woerter")
        pg.click("[data-act=a-pin]")
        pg.wait_for_selector(".msg.ok:has-text('gilt ab sofort')")
        pruef(pg.evaluate("SS.getItem('sj.pin') === 'drei gute woerter' && S.admin.state.pinKurz === false"), "neue PIN gilt, das Gerät bleibt angemeldet")
        pruef(pg.input_value("#pinneu") == "" and pg.input_value("#pinneu2") == "", "die Felder sind danach leer")
        pg.close()
        pg = neu(b, "gruppen-los")
        pg.evaluate("window.__PIN_ZU = true")
        pg.wait_for_timeout(11000)
        pruef(pg.evaluate("S.admin.pin === '4711' && SS.getItem('sj.pin') === '4711' && !!S.admin.state"), "Sperre: die Spielleitung wird nicht abgemeldet")
        pg.close()
        pg = neu(b, "admin-login", vorher="window.__PIN_ZU = true")
        pg.locator("input[type=password]").first.fill("4711")
        pg.click("[data-act=a-login]")
        pg.wait_for_selector(".msg.err")
        pruef("mobile Daten" in pg.inner_text(".msg.err"), "Sperre beim Anmelden: der Text nennt den Ausweg")
        pg.close()

    if teil(5):
        print("5 Zeiten ändern")
        for breite, art in [(1100, "breit"), (360, "schmal")]:
            pg = neu(b, "gruppen-los", breite, 800)
            zeile(pg, "Adler").locator(".row-main").click()
            zeile(pg, "Adler").locator("[data-act=a-zeiten]").click()
            pg.wait_for_selector(".zeiten")
            pruef(pg.locator(".zeiten input").count() == 6, f"{art}: Start und fünf Stationen")
            passt(pg, f"Zeiten {art}")
            bild(pg, f"zeiten-{art}")
            pg.close()
        pg = neu(b, "admin-teams", 1100, 900)
        zeile(pg, "Fuchs").locator(".row-main").click()
        zeile(pg, "Fuchs").locator("[data-act=a-zeiten]").click()
        pg.wait_for_selector(".zeiten")
        alt = pg.evaluate("[...document.querySelectorAll('.zeiten input')].map(x => x.value)")
        pruef(bool(alt[0] and alt[1]) and not alt[2], f"vorhandene Zeiten stehen drin ({alt})")
        pg.click("[data-act=a-zeiten-ok]")
        pruef(pg.evaluate("!window.__ZEITEN") and pg.locator(".zeiten").count() == 0, "nichts geändert: nichts gesendet")
        zeile(pg, "Fuchs").locator("[data-act=a-zeiten]").click()
        pg.evaluate("window.__soll = (() => { const d = new Date(S.admin.state.teams.find(t => t.name === 'Fuchs').startedAt || S.admin.state.startedAt); return d; })(); document.querySelector('#z-2').value = new Date(Date.now() - 60000).toTimeString().slice(0, 5)")
        pg.evaluate("window.__ZEIT_FEHLER = 'Station 2 liegt vor Station 1. Bitte die Uhrzeiten prüfen.'")
        pg.click("[data-act=a-zeiten-ok]")
        pg.wait_for_selector(".dialog .msg.err")
        pruef(pg.input_value("#z-2") != "" and "liegt vor" in pg.inner_text(".dialog .msg.err"), "Ablehnung steht im Fenster, die Eingabe bleibt")
        bild(pg, "zeiten-fehler")
        pg.evaluate("window.__ZEIT_FEHLER = null")
        pg.click("[data-act=a-zeiten-ok]")
        pg.wait_for_function("window.__ZEITEN && !document.querySelector('.zeiten')")
        z = pg.evaluate("window.__ZEITEN")
        pruef(z["p_start"] is None and list(z["p_solved"]) == ["2"], f"nur das Geänderte geht raus ({json.dumps(z['p_solved'])})")
        pruef(pg.evaluate("Math.abs(new Date(__ZEITEN.p_solved['2']) - Date.now()) < 3 * 60000"), "mit dem richtigen Tag")
        pruef("Zeiten gespeichert" in zeile(pg, "Fuchs").inner_text(), "Meldung in der Teamzeile")
        zeile(pg, "Fuchs").locator("[data-act=a-zeiten]").click()
        pg.fill("#z-1", "")
        pg.click("[data-act=a-zeiten-ok]")
        pg.wait_for_selector(".dialog .msg.err")
        pruef("nicht löschen" in pg.inner_text(".dialog .msg.err"), "leeren geht nicht, der Text nennt den Ausweg")
        pg.close()

    if teil(6):
        print("6 Sicherung")
        pg = neu(b, "admin-teams", 390, 844)
        reiter(pg, "sicherung")
        pg.wait_for_selector("text=Noch keine Sicherung da.")
        pg.click("[data-act=a-sichern]")
        pg.wait_for_selector(".sicher li")
        pruef("von Hand" in pg.inner_text(".sicher li"), "Jetzt sichern steht in der Liste")
        pg.evaluate("for (let i = 0; i < 11; i++) __SICHER.push(Object.assign({}, __SICHER[0], { id: 100 + i, grund: 'von selbst', auto: true }))")
        pg.click("[data-act=a-sichern]")
        pg.wait_for_function("S.admin.sicher.liste.length === 13")
        pruef(pg.locator(".sicher li").count() == 8, "höchstens acht, der Rest auf Tipp")
        passt(pg, "Sicherung schmal")
        bild(pg, "sicherung-schmal")
        pg.click("[data-act=a-sicher-alle]")
        pruef(pg.locator(".sicher li").count() == 13, "alle zeigen")
        with pg.expect_download() as d:
            pg.click("[data-act=a-sicher-datei]")
        datei = pathlib.Path(d.value.path())
        pruef(d.value.suggested_filename.startswith("stadtjagd-sicherung-") and json.loads(datei.read_text(encoding="utf-8"))["projekt"] == "stadtjagd", "Datei heruntergeladen")
        pg.locator("[data-act=a-sicher-zurueck]").first.click()
        pg.wait_for_selector(".dialog.neutral")
        pruef(pg.evaluate("!window.__RESTORE") and "vorher gesichert" in pg.inner_text(".dialog"), "Wiederherstellen fragt nach")
        bild(pg, "wiederherstellen")
        pg.click("#dlgok")
        pg.wait_for_function("window.__RESTORE && !document.querySelector('.dialog')")
        pruef("Wiederhergestellt" in pg.inner_text("main"), "Meldung nach dem Wiederherstellen")
        pg.evaluate("window.__RESTORE = null")
        pg.set_input_files("#sdatei", {"name": "x.json", "mimeType": "application/json", "buffer": b"kein json"})
        pg.wait_for_selector(".msg.err:has-text('keine Sicherung')")
        pg.set_input_files("#sdatei", {"name": "s.json", "mimeType": "application/json", "buffer": datei.read_bytes()})
        pg.wait_for_selector(".dialog")
        pg.click("#dlgok")
        pg.wait_for_function("window.__RESTORE && window.__RESTORE.p_daten.projekt === 'stadtjagd'")
        pruef(True, "aus der Datei, fremde Dateien werden abgelehnt")
        pg.wait_for_function("!document.querySelector('.dialog')")
        pg.click("[data-key=backups]")
        pg.wait_for_selector("#dlgword")
        pruef(pg.is_disabled("#dlgok"), "alle Sicherungen löschen braucht das Wort")
        pg.close()
        pg = neu(b, "admin-teams", 1280, 900)
        reiter(pg, "sicherung")
        pg.click("[data-act=a-sichern]")
        pg.wait_for_selector(".sicher li")
        bild(pg, "sicherung-breit")
        reiter(pg, "danger")
        pruef("im Reiter Sicherung zurückholen" in pg.inner_text("main"), "Daten löschen nennt den Rückweg")
        pg.close()

    if teil(7):
        print("7 Datenbank ohne die Migration")
        pg = neu(b, "gruppen-los", 1100, 900, "window.__OHNE_VORFALL = true")
        zeile(pg, "Adler").locator(".row-main").click()
        pruef(pg.locator("[data-act=a-handy], [data-act=a-zeiten], [data-tab=sicherung]").count() == 0, "nichts Neues zu sehen")
        reiter(pg, "danger")
        pruef("es gibt keine Sicherung" in pg.inner_text("main"), "der alte Hinweis steht")
        pg.close()

    b.close()

pruef(not err, f"keine Skriptfehler ({err})")
print("OK" if not fehler else f"FEHLT: {len(fehler)}")
sys.exit(1 if fehler else 0)
