"""Funde der Bugjagd vom 24.12.2026, die einen echten Browser brauchen (SPIEL.md §32); der Rest steht in bugjagd5.mjs.

Im Wegwerf-Container aufrufen (Regel vom 31.10.2026). Freier Port, mit --teile 1,14 nur diese. Am Ende steht OK oder FEHLT.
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

TEILE = sys.argv[sys.argv.index("--teile") + 1].split(",") if "--teile" in sys.argv else None


class Leise(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Leise, directory=str(HIER)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
APP = f"http://127.0.0.1:{srv.server_address[1]}/app.html?szenario="
fehler, err = [], []


def teil(n):
    return TEILE is None or str(n) in TEILE


def pruef(ok, text):
    print(("  ok    " if ok else "  FEHLT ") + text)
    if not ok:
        fehler.append(text)


def neu(b, szenario, **kw):
    pg = b.new_page(**{"viewport": {"width": 1100, "height": 900}, **kw})
    pg.set_default_timeout(20000)
    pg.route("**/vendor/leaflet-1.9.4/**", lambda r: r.abort())
    pg.on("pageerror", lambda e: err.append(f"{szenario}: {e}"))
    pg.goto(APP + szenario)
    return pg


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)

    if teil(1):
        print("1 Datei zum Wiederherstellen: die Auswahl bleibt länger offen als ein Takt")
        pg = neu(b, "admin-teams")
        pg.wait_for_function("window.__fertig === true")
        pg.click("[data-act=a-tab][data-tab=sicherung]")
        pg.click("[data-act=a-sichern]")
        pg.wait_for_selector(".sicher li")
        datei = {"name": "s.json", "mimeType": "application/json", "buffer": json.dumps({"projekt": "stadtjagd", "version": 1, "erstellt": "2027-04-23T10:00:00Z"}).encode()}
        with pg.expect_file_chooser() as w:
            pg.click("[data-act=a-sicher-wahl]")
        pg.evaluate("window.__alt = document.querySelector('[data-act=a-sicher-wahl]')")
        pg.wait_for_function("!window.__alt.isConnected", timeout=15000)   # der 10-s-Takt hat neu gezeichnet
        w.value.set_files(datei)
        pg.wait_for_timeout(500)
        pruef(pg.locator(".dialog").count() == 1, "der Dialog zum Wiederherstellen kommt")
        if pg.locator(".dialog").count():
            pg.keyboard.press("Escape")
        with pg.expect_file_chooser() as w:
            pg.click("[data-act=a-sicher-wahl]")
        w.value.set_files(datei)
        pg.wait_for_timeout(500)
        pruef(pg.locator(".dialog").count() == 1, "dieselbe Datei noch einmal geht auch")
        pg.close()

    if teil(14):
        print("14 Rückblick ohne Anhalten: die Texte auf dem Handy der Moderation gehen mit")
        pg = neu(b, "rueckblick-probe", viewport={"width": 1920, "height": 1080})
        pg.wait_for_selector("#rb-oHalt", timeout=60000)

        def mod(kapitel, lokal, bis=None):
            pg.evaluate(f"RB.starten({kapitel!r}, {lokal})")
            if bis:
                pg.wait_for_function(f"RB.zustand().id === {kapitel!r} && RB.zustand().lokal > {bis}")
            return " ".join(pg.evaluate("RB.fernStatus().mod"))

        pruef("Weiter schaltet auf" in mod("fakten", 0), "mit Anhalten nennt der Text Weiter")
        pg.evaluate("RB.vorbereiten()")
        pg.wait_for_selector("#rb-oHalt")
        pg.evaluate("document.querySelector('#rb-oHalt').click()")
        pruef(pg.evaluate("RB.opt().anhalten") is False, "Anhalten ist aus")
        halt = {k["id"]: k["halte"] for k in pg.evaluate("RB.kapitel()")}
        t = mod("fakten", 0)
        pruef("Weiter" not in t and "Liter Bier" in t, f"Fun Facts: ohne Weiter angekündigt ({t[-60:]})")
        t = mod("fakten", halt["fakten"][0] - 300, halt["fakten"][0] + 200)
        pruef("Liter Bier verbrannt" in t, f"Fun Facts: nach dem Wechsel steht das Bier da ({t[:60]})")
        for k in ("rangliste", "rangliste2"):
            if k not in halt:
                k = next(x["id"] for x in pg.evaluate("RB.kapitel()") if x["art"] == "rangliste" and x["id"] != "rangliste")
            t = mod(k, 0)
            pruef("Weiter" not in t, f"{k}: ohne Weiter angekündigt ({t[:90]})")
            t = mod(k, halt[k][0] - 300, halt[k][0] + 200)
            pruef("decken sich auf" in t or "stehen" in t, f"{k}: der Text geht mit ({t[:90]})")
        pg.close()

    if teil(15):
        print("15 Startbild: ein Tipp überspringt nur das Bild")
        pg = neu(b, "anmeldung-leer&intro=1", viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        pg.wait_for_selector("#intro", state="attached")
        pg.wait_for_selector("#pname", state="attached")
        pg.evaluate("""window.__treffer = []; document.addEventListener('click', e => __treffer.push(e.target.closest('#intro') ? 'intro' : e.target.id || e.target.tagName), true);
          document.addEventListener('focusin', e => __treffer.push('fokus ' + e.target.id), true)""")
        pg.wait_for_timeout(700)
        r = pg.evaluate("(() => { const r = document.querySelector('#pname').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        pg.touchscreen.tap(*r)
        pg.wait_for_timeout(500)
        t = pg.evaluate("window.__treffer")
        pruef(pg.locator("#intro").count() == 0, "der Tipp beendet das Startbild")
        pruef(t == ["intro"], f"und trifft nichts dahinter ({t})")
        pruef(pg.evaluate("document.activeElement.id") != "pname", "das Namensfeld bekommt keinen Fokus")
        pg.touchscreen.tap(*r)
        pg.wait_for_timeout(300)
        pruef(pg.evaluate("document.activeElement.id") == "pname", "der nächste Tipp trifft das Feld")
        pg.close()

    b.close()

pruef(not err, f"keine Skriptfehler ({err})")
print("OK" if not fehler else f"FEHLT: {len(fehler)}")
sys.exit(1 if fehler else 0)
