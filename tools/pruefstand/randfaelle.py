"""Randfälle fürs Event am Handy (23.12.2026). Freier Port, Teil 7 zusätzlich 8885 und 8886. Im Wegwerf-Container aufrufen (Regel vom 31.10.2026).

Stellt nach und druckt, was heute passiert (BEFUND), Bilder nach shots/randfaelle. Teile: 1 Anmeldung im Handy weg,
2 zähes Netz, 3 kleine und vergrößerte Bildschirme, 4 Handyuhr falsch, 5 Speicher gesperrt, 6 kein Standort im Browser,
7 eigene Domain (Wurzel statt /Stadtjagt/): Service Worker, ohne Netz, Wechsel des Servers.
"""
import functools, http.server, pathlib, shutil, sys, tempfile, threading, time
sys.stdout.reconfigure(encoding="utf-8")
HIER = pathlib.Path(__file__).resolve().parent
REPO = HIER.parent.parent
sys.path.insert(0, str(HIER))
import shoot  # noqa: E402
shoot.bauen()
from playwright.sync_api import sync_playwright  # noqa: E402

BILD = REPO / "shots" / "randfaelle"; BILD.mkdir(parents=True, exist_ok=True)
NUR = {int(x) for x in sys.argv[1:] if x.isdigit()}
an = lambda n: not NUR or n in NUR


class Leise(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def dienst(port, ordner):
    s = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Leise, directory=str(ordner)))
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


PORT = dienst(0, HIER).server_address[1]   # freier Port: die Teile laufen nebeneinander
APP = f"http://127.0.0.1:{PORT}/app.html?szenario="
err = []


def befund(t, w): print(f"BEFUND {t}: {w}", flush=True)
def eins(s): return " | ".join(x.strip() for x in s.replace(" ", " ").split("\n") if x.strip())


def neu(b, sz, w=360, h=780, init=None, hash="", **k):
    c = b.new_context(viewport={"width": w, "height": h}, has_touch=True, **k)
    pg = c.new_page(); pg.set_default_timeout(15000)
    pg.on("pageerror", lambda e: err.append(f"{sz}: {e}"))
    if init: pg.add_init_script(init)
    pg.goto(APP + sz + hash)
    try: pg.wait_for_function("window.__fertig === true", timeout=12000)
    except Exception: print("  (nicht fertig:", sz, hash, err[-2:], pg.evaluate("[!!window.__SZENARIO, location.href, document.body.innerText.slice(0, 120)]"), ")")
    pg.wait_for_timeout(400)
    return pg


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)
    if an(1):
        print("## 1 Anmeldung im Handy weg")
        pg = neu(b, "anmeldung-leer")
        pg.fill("#pname", "Jonas Keller"); pg.evaluate("0")
        pg.evaluate("""() => { const f = window.fetch; window.fetch = (u, i) => String(u).includes('register_participant')
          ? Promise.resolve(new Response(JSON.stringify({ code: 'P0001', message: 'Diesen Namen gibt es schon. Warst du das selbst, bist du schon dabei. Sonst ergänze etwas, zum Beispiel einen zweiten Vornamen.' }), { status: 400 })) : f(u, i); }""")
        pg.click("[data-act=pub-reg]"); pg.wait_for_timeout(600)
        pg.screenshot(path=str(BILD / "1a-vor-auslosen.png")); befund("vor dem Auslosen", eins(pg.inner_text("#app"))[:420])
        for name, ansicht in [("1b-mitglied", "#/public"), ("1c-leitung", "#/team")]:
            pg = neu(b, "mitglied-unterwegs", init="window.__behalten = true;", hash=ansicht)
            pg.screenshot(path=str(BILD / f"{name}.png")); befund(f"im Spiel, leerer Speicher, {ansicht}", eins(pg.inner_text("#app"))[:420])
        pg = neu(b, "mitglied-unterwegs", init="window.__behalten = true; localStorage.setItem('sj.name','Jonas Keller');", hash="#/public")
        pg.screenshot(path=str(BILD / "1d-name-gemerkt.png")); befund("im Spiel, nur der Name ist noch da", eins(pg.inner_text("#app"))[:420])
    if an(2):
        print("## 2 zähes Netz: jede Antwort braucht 9 s")
        pg = neu(b, "leitung-raetsel")
        pg.evaluate("""() => { const f = window.fetch; window.__n = {}; window.fetch = async (u, i) => { const n = String(u).split('/').pop();
          window.__n[n] = (window.__n[n] || 0) + 1; await new Promise(r => setTimeout(r, 9000)); return f(u, i); }; }""")
        pg.fill("#tans", "1234")
        t = time.time(); pg.click("[data-act=t-answer]"); pg.wait_for_timeout(700)
        k = pg.locator("[data-act=t-answer]").first
        befund("Knopf währenddessen", f"{k.inner_text()!r}, gesperrt={k.is_disabled()}")
        for _ in range(4): k.click(force=True, no_wait_after=True, timeout=800) if k.is_enabled() else None
        pg.wait_for_function("!S.busy", timeout=20000)
        befund("nach", f"{time.time()-t:.1f} s: {eins(pg.inner_text('#leiste') or pg.inner_text('#app'))[:160]}; Anfragen {pg.evaluate('JSON.stringify(window.__n)')}")
        pg.wait_for_timeout(12000); befund("Abfragen gleichzeitig (Takt)", pg.evaluate("JSON.stringify([window.__n, LAEUFT])"))
    if an(3):
        print("## 3 kleine und vergrößerte Bildschirme")
        for w, h, was in [(280, 620, "faltbar, zu"), (320, 568, "iPhone SE alt"), (240, 520, "Schrift 150 % (Zoom der Seite)"), (360, 330, "Tastatur offen")]:
            for sz in ["leitung-unterwegs", "leitung-raetsel", "mitglied-unterwegs", "gruppen-leitung-vorher", "selfie-offen", "anmeldung-leer"]:
                pg = neu(b, sz, w, h)
                r = pg.evaluate("""() => { const W = innerWidth, H = innerHeight, sicht = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
                  const quer = document.documentElement.scrollWidth > W + 1;
                  const raus = [...document.querySelectorAll('#app button, #app a.btn, #app input')].filter(sicht).filter(e => { const r = e.getBoundingClientRect(); return r.right > W + 1 || r.left < -1; }).map(e => (e.textContent || e.id).trim().slice(0, 24));
                  const leiste = document.querySelector('#leiste'), inh = document.querySelector('#inhalt');
                  const k = document.querySelector('#leiste .btn, #app .btn:not(.alt)'); const kr = k && k.getBoundingClientRect();
                  return { quer, raus, inhalt: inh ? Math.round(inh.getBoundingClientRect().height) : null, knopfSichtbar: kr ? (kr.top >= 0 && kr.bottom <= H + 1) : null, knopf: k && k.textContent.trim().slice(0, 24) }; }""")
                gut = not r["quer"] and not r["raus"] and (r["inhalt"] is None or r["inhalt"] >= 80)
                if not gut or (r["knopfSichtbar"] is False and "leitung" in sz):
                    pg.screenshot(path=str(BILD / f"3-{w}x{h}-{sz}.png")); befund(f"{was} {w}x{h} {sz}", r)
                pg.context.close()
        print("   (nicht genannte Fälle passen)")
    if an(4):
        print("## 4 Handyuhr falsch")
        for vers, was in [(3600, "1 Stunde vor"), (-3600, "1 Stunde nach")]:
            pg = neu(b, "leitung-unterwegs", init=f"window.__serverJetzt = (() => {{ const e = Date.now; return () => e() - {vers*1000}; }})();")
            befund(was, eins(pg.inner_text(".kopf"))); pg.screenshot(path=str(BILD / f"4-{'vor' if vers>0 else 'nach'}.png"))
    if an(5):
        print("## 5 Speicher gesperrt (alle Cookies blockiert)")
        c = b.new_context(viewport={"width": 360, "height": 780}); pg = c.new_page(); e5 = []
        pg.on("pageerror", lambda e: e5.append(str(e)))
        pg.add_init_script("for (const n of ['localStorage','sessionStorage']) Object.defineProperty(window, n, { get() { throw new DOMException('denied', 'SecurityError'); } });")
        pg.goto(APP + "anmeldung-leer"); pg.wait_for_timeout(9000)   # ohne Speicher läuft das Startbild jedes Mal
        befund("Start", f"{eins(pg.inner_text('#app'))[:160]} / Fehler {e5[:2]}")
    if an(6):
        print("## 6 Browser ohne Standort (App-Browser)")
        pg = neu(b, "leitung-unterwegs-standort" if False else "leitung-startklar")
        pg.evaluate("() => { Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => undefined }); S.gps.on = false; S.gps.pos = null; render(); }")
        z = pg.evaluate("async () => { try { await startGps(); } catch (e) { return 'Ausnahme ' + e.message; } return S.gps.err || 'keine Meldung'; }"); befund("Freigeben", z)
        pg = neu(b, "leitung-startklar"); pg.evaluate("() => { __gpsFehler(1); }"); pg.wait_for_timeout(300)
        befund("abgelehnt", pg.evaluate("S.gps.err")); pg.screenshot(path=str(BILD / "6-abgelehnt.png"))
    if an(7):
        print("## 7 eigene Domain")
        W = pathlib.Path(tempfile.mkdtemp()); src = (REPO / "index.html").read_text(encoding="utf-8"); mock = (HIER / "mock.js").read_text(encoding="utf-8")
        i = src.index("<script"); (W / "index.html").write_text(src[:i] + "<script>\nwindow.__behalten = false;\n" + mock + "\n</script>\n" + src[i:], encoding="utf-8")
        for f in ["sw.js", "config.js", "kompass-waechter.js"]: shutil.copy(REPO / f, W / f)
        for d in ["vendor", "hintergrund"]: shutil.copytree(REPO / d, W / d)
        s = dienst(8885, W); c = b.new_context(viewport={"width": 360, "height": 780}); pg = c.new_page(); U = "http://127.0.0.1:8885/?szenario=mitglied-unterwegs"
        pg.goto(U); pg.wait_for_function("window.__fertig === true"); pg.evaluate("navigator.serviceWorker.ready.then(() => 1)"); pg.wait_for_timeout(2500)
        befund("Service Worker an der Wurzel", pg.evaluate("navigator.serviceWorker.getRegistration().then(r => r ? r.scope : 'keiner')"))
        s.shutdown(); s.server_close(); t = time.time(); pg.goto(U); pg.wait_for_function("window.__fertig === true"); befund("Server aus, neu geladen", f"startet in {time.time()-t:.1f} s: {eins(pg.inner_text('#app'))[:80]}")
        (W / "index.html").write_text((W / "index.html").read_text(encoding="utf-8").replace("<title>Stadtjagd", "<title>Neuer Server"), encoding="utf-8")
        s = dienst(8885, W); pg.goto(U); befund("gleiche Adresse, anderer Server", pg.title() + ", Anmeldung da: " + str(pg.evaluate("!!localStorage.getItem('sj.token')")))
        s2 = dienst(8886, W); p2 = c.new_page(); p2.goto("http://127.0.0.1:8886/sw.js"); befund("andere Adresse, Anmeldung da", p2.evaluate("!!localStorage.getItem('sj.token')"))
    if an(8):
        print("## 8 Android-Tastatur offen (hochkant, Platz 360 x 330)")
        for datei, was in [("app-alt.html", "bisher"), ("app.html", "neu")]:
            if not (HIER / datei).exists(): continue
            c = b.new_context(viewport={"width": 360, "height": 650}, screen={"width": 360, "height": 780}, has_touch=True, is_mobile=True); pg = c.new_page()
            pg.goto(APP.replace("app.html", datei) + "leitung-raetsel"); pg.wait_for_function("window.__fertig === true", timeout=20000)
            pg.tap("#tans"); cdp = c.new_cdp_session(pg)
            cdp.send("Emulation.setDeviceMetricsOverride", {"width": 360, "height": 330, "deviceScaleFactor": 2, "mobile": True, "screenWidth": 360, "screenHeight": 780, "screenOrientation": {"type": "portraitPrimary", "angle": 0}})
            pg.wait_for_timeout(1500)
            befund(was, pg.evaluate("({ hinweis: !document.querySelector('#quer').hidden, media: matchMedia('(orientation: landscape)').matches, geraet: screen.orientation.type })"))
            pg.screenshot(path=str(BILD / f"8-tastatur-{was}.png")); c.close()
        c = b.new_context(viewport={"width": 780, "height": 330}, screen={"width": 780, "height": 360}, has_touch=True, is_mobile=True); pg = c.new_page()
        pg.goto(APP + "leitung-raetsel"); pg.wait_for_function("window.__fertig === true", timeout=20000); pg.wait_for_timeout(900)
        befund("wirklich quer: Hinweis kommt weiter", pg.evaluate("!document.querySelector('#quer').hidden"))
    if an(9):
        print("## 9 Versionszeile bei der Spielleitung")
        import os
        t = time.time() - 7200; os.utime(HIER / "app.html", (t, t))
        for sz in ["admin-teilnehmende", "admin-karte", "admin-stationen"]:
            pg = neu(b, sz, 1024, 768)
            befund(sz, pg.evaluate("({ version: VERSION, zeilen: [...document.querySelectorAll('.version')].map(e => [e.textContent, e.offsetHeight]), nav: document.querySelectorAll('.nav').length, last: document.lastModified })"))
    befund("Skriptfehler", err)
    print("OK", flush=True)
