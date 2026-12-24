"""Startgruppen und Zeit je Team in der Oberfläche (22.12.2026, SPIEL.md §28). Port 8882.

Im Wegwerf-Container aufrufen (Regel vom 31.10.2026). Am Ende steht OK oder FEHLT. Die Datenbank prüft startgruppen_db.mjs.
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


PORT = 8882
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Leise, directory=str(HIER)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
APP = f"http://127.0.0.1:{PORT}/app.html?szenario="
fehler, err = [], []


def pruef(ok, text):
    print(("  ok    " if ok else "  FEHLT ") + text)
    if not ok:
        fehler.append(text)


def neu(b, szenario, breite=390, hoehe=844):
    pg = b.new_page(viewport={"width": breite, "height": hoehe})
    pg.set_default_timeout(15000)
    pg.route("**/vendor/leaflet-1.9.4/**", lambda r: r.abort())
    pg.on("pageerror", lambda e: err.append(f"{szenario}: {e}"))
    pg.goto(APP + szenario)
    pg.wait_for_function("window.__fertig === true", timeout=30000)
    return pg


def zeile(pg, name):
    return pg.locator(".tliste .row", has=pg.locator(f"b:text-is('{name}')"))


def text(pg, name):
    return zeile(pg, name).inner_text().replace("\xa0", " ")


def ohne_rand(pg):
    return pg.evaluate("document.documentElement.scrollWidth <= innerWidth")


KOEPFE = "[...document.querySelectorAll('.tliste .grp')].map(x => x.innerText.replace(/\\s+/g, ' ').trim())"
ABRUF = "S.admin.state && rpc('admin_state', { p_pin: S.admin.pin }).then(s => { S.admin.state = s; render(); })"

with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)

    print("1 Spielleitung vor dem Start")
    pg = neu(b, "gruppen-bereit", 1100, 900)
    k = pg.evaluate(KOEPFE)
    pruef(k == ["Gruppe 1 zuerst", "Gruppe 2 10 min nach Gruppe 1", "Gruppe 3 20 min nach Gruppe 1"], f"Teamliste nach Gruppen ({k})")
    pruef(pg.locator("[data-act=a-los]").count() == 0, "vor „Spiel starten“ gibt es kein „Los“")
    pg.select_option("#sgabstand", "5")
    pg.wait_for_function("document.querySelector('#startgruppen .msg')")
    pruef("5 min nach Gruppe 1" in " ".join(pg.evaluate(KOEPFE)), "Abstand ändern gilt sofort")
    zeile(pg, "Adler").locator(".row-main").click()
    pg.select_option(".tliste select[data-chg=a-teamgruppe]", "3")
    pg.wait_for_function("__TEAMS.find(t => t.name === 'Adler').startGroup === 3")
    pruef("Startet jetzt in Gruppe 3" in zeile(pg, "Adler").inner_text(), "ein Team in eine andere Gruppe setzen, die Meldung steht an der Zeile")
    pg.select_option("#sgzahl", "1")
    pg.wait_for_function("__WELT.startGroups === 1")
    pg.wait_for_timeout(200)
    pruef(pg.evaluate(KOEPFE) == ["Alle Teams 12"] and pg.locator("#sgabstand").is_disabled(), "eine Gruppe: Liste wie bisher, Abstand gesperrt")
    pg.select_option("#sgzahl", "3")
    pg.wait_for_function("__WELT.startGroups === 3")
    pg.wait_for_timeout(200)
    pg.click(".akopf [data-act=a-start]")
    pruef("warten weiter" in pg.inner_text(".dlg, [role=dialog], [role=alertdialog]"), "der Dialog sagt, dass die Handys auf „Los“ warten")
    pg.click("[data-act=a-dlg-ok]")
    pg.wait_for_selector("[data-act=a-los]")
    pruef(pg.locator("[data-act=a-los]").count() == 12 and "12 Teams warten" in pg.inner_text("[data-act=a-probleme]"), "nach dem Start: 12 Mal „Los“, der Kopf zählt die Wartenden")
    k = pg.evaluate(KOEPFE)
    pruef(k[0] == "Gruppe 1 jetzt dran" and k[1] == "Gruppe 2 5 min nach Gruppe 1", f"bis zum ersten „Los“ steht bei Gruppe 2 keine Uhrzeit ({k})")
    pg.click("[data-act=a-finish]")
    pruef("12 Teams sind noch nicht gestartet" in pg.inner_text("#app, body"), "Beenden nennt die wartenden Teams")
    pg.click("[data-act=a-dlg-cancel]")
    pg.close()

    print("2 Los")
    pg = neu(b, "gruppen-los", 1100, 900)
    t = pg.evaluate("[...document.querySelectorAll('.tliste [data-act=a-los]')].map(x => [x.getAttribute('aria-label').slice(13), x.classList.contains('alt')])")
    pruef([x[0] for x in t if not x[1]] == ["Fuchs", "Igel", "Otter"] and len(t) == 7, f"nur die Gruppe, die dran ist, hat einen vollen Knopf ({t})")
    k = pg.evaluate(KOEPFE)
    pruef(any("jetzt dran" in x for x in k) and any(re.search(r"geplant \d\d:\d\d", x) for x in k), f"Gruppen mit geplanter Uhrzeit ({k})")
    pruef(not any(n in " ".join(pg.locator(".tliste .row.p-fehler").all_inner_texts()) for n in ["Fuchs", "Wolf"]), "wartende Teams gelten nicht als „kein GPS“")
    gr = pg.evaluate("(() => { const r = document.querySelector('[data-act=a-los]').getBoundingClientRect(); return [r.width, r.height]; })()")
    pruef(gr[0] >= 80 and gr[1] >= 44, f"„Los“ ist groß genug ({gr})")
    r = pg.locator("[data-act=a-los]").first.bounding_box()
    erstes = pg.locator("[data-act=a-los]").first.get_attribute("aria-label")[13:]
    pg.mouse.click(r["x"] + 20, r["y"] + 20)
    pg.wait_for_function(f"__TEAMS.find(t => t.name === '{erstes}').startedAt")
    pg.wait_for_timeout(250)
    pg.mouse.click(r["x"] + 20, r["y"] + 20)
    pg.wait_for_timeout(400)
    n = pg.evaluate("__RPC_LOG.filter(x => (x.fn || x.name || x[0] || x) === 'admin_team_start').length")
    pruef(pg.locator("[data-act=a-los]").count() == 6, f"Doppeltipp schickt nur ein Team los (Aufrufe {n})")
    pruef(f"Team {erstes} ist um" in pg.inner_text("#app"), "die Meldung nennt Team und Uhrzeit")
    pruef("kein GPS" not in text(pg, erstes) and "0 min" in text(pg, erstes), f"frisch gestartet: Laufzeit läuft, noch kein Alarm ({text(pg, erstes)!r})")
    if pg.locator("[data-act=a-los-zurueck]").count() == 0:
        zeile(pg, erstes).locator(".row-main").click()
    pg.click("[data-act=a-los-zurueck]")
    pg.wait_for_function(f"!__TEAMS.find(t => t.name === '{erstes}').startedAt")
    pg.wait_for_timeout(200)
    pruef(pg.locator("[data-act=a-los]").count() == 7 and "wartet wieder" in zeile(pg, erstes).inner_text(), "Start zurücknehmen: das Team wartet wieder")
    zeile(pg, "Eule").locator(".row-main").click()
    pruef(pg.locator("[data-act=a-los-zurueck]").count() == 0, "nach der ersten Station lässt sich der Start nicht mehr zurücknehmen")
    pg.close()

    print("3 Laufzeit und Ende")
    pg = neu(b, "gruppen-unterwegs", 1100, 900)
    pruef(re.search(r"\d:\d\d:\d\d", zeile(pg, "Eule").inner_text()) and not re.search(r"\d:\d\d:\d\d", zeile(pg, "Fuchs").inner_text()), "im Ziel die Gesamtzeit, unterwegs die Laufzeit")
    pruef("1:02 h" in text(pg, "Fuchs"), "Laufzeit zählt ab dem eigenen Start: Gruppe 2 zehn Minuten nach Gruppe 1")
    pg.close()
    pg = neu(b, "gruppen-ende", 1100, 900)
    z = [x for x in pg.evaluate("[...document.querySelectorAll('.tliste .row-txt b + .small + .small b')].map(x => x.innerText)")]
    pruef(len(z) >= 5 and z == sorted(z), f"nach dem Ende nach Gesamtzeit sortiert ({z})")
    pruef("nicht gestartet" in zeile(pg, "Wolf").inner_text(), "ein nie gestartetes Team wartet nach dem Ende nicht mehr")
    pg.click("[data-act=a-tab][data-tab=zeit]")
    pg.wait_for_selector(".tl-row")
    w = pg.locator(".tl-row", has_text="Wolf")
    pruef("kein Start" in w.inner_text() and w.locator(".seg").count() == 0, "Zeitachse: nie gestartetes Team ohne Balken")
    pg.wait_for_function("timelineRows().filter(r => r.finish).length >= 5", timeout=10000)   # die Wege kommen erst nach den Zeilen
    d = pg.evaluate("timelineRows().filter(r => r.finish).map(r => r.finish - new Date(r.t.startedAt))")
    pruef(len(d) >= 5 and d == sorted(d), "Zeitachse: nach Zeit ab dem eigenen Start sortiert")
    raus = pg.evaluate("[...document.querySelectorAll('.tl-total')].filter(x => x.scrollWidth > x.clientWidth + 1 || [...x.children].some(c => c.getBoundingClientRect().right > x.getBoundingClientRect().right + 1)).length")
    pruef(raus == 0, f"Zeitachse: nichts ragt rechts heraus ({raus})")
    li = pg.evaluate("timelineRows().filter(r => r.von && r.t.startGroup === 3).map(r => parseFloat(document.querySelector(`.tl-name[data-id='${r.t.id}']`).parentNode.querySelector('.seg').style.left))")
    pruef(li and all(x > 5 for x in li), f"Zeitachse: Balken der Gruppe 3 beginnen später ({li[:2]})")
    pg.close()

    print("4 Handys")
    for sz in ["gruppen-leitung-vorher", "gruppen-mitglied-vorher", "gruppen-leitung-eins"]:
        pg = neu(b, sz)
        t = pg.inner_text("#app")
        pruef("Ihr startet in Gruppe 2." in t and "gleich dran" not in t and ohne_rand(pg), f"{sz}: nennt die Gruppe")
        pg.close()
    for sz, abruf in [("gruppen-leitung", "S.team.state"), ("gruppen-mitglied", "S.mit")]:
        pg = neu(b, sz)
        t = pg.inner_text("#app").replace("\xa0", " ")
        pruef(bool(re.search(r"Ihr startet in Gruppe 2, ungefähr um \d\d:\d\d Uhr\.", t)) and "Das Spiel läuft" not in t and ohne_rand(pg), f"{sz}: nennt Gruppe und ungefähre Zeit")
        pruef(pg.locator(".ph").count() == 0, f"{sz}: noch kein Spielbildschirm")
        pg.evaluate("__TEAMS.find(t => t.name === 'Fuchs').startedAt = Date.now()")
        pg.wait_for_selector(".ph", timeout=25000)
        rest = pg.evaluate(f"new Date({abruf}.endsAt) - Date.now()")
        pruef(abs(rest - 180 * 60000) < 40000, f"{sz}: springt von selbst ins Spiel, volle Spielzeit ab dem eigenen Start ({rest / 60000:.1f} min)")
        pruef("Gruppe" not in pg.inner_text("#app"), f"{sz}: danach steht nichts mehr von Gruppen da")
        pg.close()

    print("5 Datenbank ohne Startgruppen")
    pg = neu(b, "admin-bereit", 1100, 900)
    pg.evaluate("window.__ALTE_DB = true; " + ABRUF)
    pg.wait_for_function("S.admin.state.startGroups === undefined")
    pg.wait_for_timeout(200)
    pruef(pg.locator("#startgruppen").count() == 0 and pg.evaluate(KOEPFE) == ["Alle Teams 12"], "ohne die Migration: kein Feld, Liste wie bisher")
    pg.close()

    print("6 Schmal und Mappe")
    for sz in ["gruppen-bereit", "gruppen-los"]:
        pg = neu(b, sz)
        pruef(ohne_rand(pg), f"{sz}: passt auf 390 px")
        pg.close()
    pg = neu(b, "gruppen-los", 1100, 900)
    pg.evaluate("S.admin.mappe = true; render()")
    pruef("Gruppe 2" in pg.inner_text(".mappe table"), "Notfallmappe: Gruppe steht im Laufzettel")
    pg.close()
    b.close()

pruef(not err, f"keine Skriptfehler ({err})")
print("OK" if not fehler else f"FEHLT: {len(fehler)}")
sys.exit(1 if fehler else 0)
