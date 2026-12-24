// Funde der Bugjagd vom 24.12.2026 in der Oberfläche (SPIEL.md §32). Ohne Chrome: lädt die echte index.html mit mock.js in
// jsdom, darf also unter Windows laufen. Kein Netz. Den 10-s-Takt löst jeder Fall selbst aus.
//   npm i --prefix <ordner> jsdom
//   node tools/pruefstand/bugjagd5.mjs <ordner>/node_modules/jsdom/lib/api.js [Fallnummern, etwa 1,2,16]
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
process.env.TZ = "Europe/Prague";
const { JSDOM, VirtualConsole } = (await import(pathToFileURL(path.resolve(process.argv[2])).href)).default;
const NUR = process.argv[3] ? process.argv[3].split(",").map(Number) : null;
const hier = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(hier, "..", "..");
const lies = p => readFileSync(path.join(repo, p), "utf8"), alsSkript = p => `<script>${lies(p).replaceAll("</script", "<\\/script")}</script>`;
const warte = ms => new Promise(r => setTimeout(r, ms));
const QUELLE = lies("index.html");
let html = QUELLE.replace('<script src="config.js"></script>', "").replace('<script src="kompass-waechter.js"></script>', () => alsSkript("kompass-waechter.js"));
html = html.slice(0, html.indexOf("<script")) + alsSkript("tools/pruefstand/mock.js") + html.slice(html.indexOf("<script"));

let gut = 0; const fehler = [];
const ok = (b, text, ist) => { if (b) { gut++; console.log("  ok    " + text); } else { fehler.push(text); console.log("  FEHLT " + text + (ist === undefined ? "" : ": " + JSON.stringify(ist))); } };

// Eine Seite wie ein Gerät. rufe: alle Aufrufe der Datenbank. vorher[fn]() läuft davor, umformen[fn](antwort) danach, ablehnen[fn] ist der Text einer Absage.
async function geraet(szenario) {
  const takte = [], vc = new VirtualConsole(), G = { rufe: [], umformen: {}, vorher: {}, ablehnen: {} };
  vc.on("jsdomError", e => { if (!/Not implemented/.test(e.message)) ok(false, szenario + ": Skriptfehler " + e.message); });
  const dom = new JSDOM(html, { url: "http://127.0.0.1/app.html?szenario=" + szenario, runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    w.fetch = async () => { throw new TypeError("kein Netz im Test"); };
    w.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { }, addListener() { } });
    w.scrollTo = () => { }; w.AbortController = AbortController; w.Response = Response; w.Headers = Headers;
    w.HTMLElement.prototype.scrollIntoView = () => { };
    w.Element.prototype.animate = () => ({ cancel() { }, finished: Promise.resolve() }); w.Element.prototype.getAnimations = () => [];
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, n) => /Gradient$/.test(String(n)) ? () => ({ addColorStop() { } }) : () => { }, set: () => true });
    w.HTMLCanvasElement.prototype.toDataURL = () => "data:image/jpeg;base64,/9j/AAAA";
    const echt = w.setInterval.bind(w); w.setInterval = (f, ms, ...a) => ms === 10000 ? (takte.push(f), 0) : echt(f, ms, ...a);
  } });
  const w = dom.window, d = w.document, mock = w.fetch;
  w.fetch = async (u, o) => {
    const fn = (/\/rpc\/(\w+)/.exec(String(u)) || [])[1];
    if (!fn) return mock(u, o);
    G.rufe.push([fn, JSON.parse(o.body)]);
    if (G.vorher[fn]) G.vorher[fn]();
    if (G.ablehnen[fn]) return new Response(JSON.stringify({ code: "P0001", message: G.ablehnen[fn] }), { status: 400 });
    const r = await mock(u, o);
    return G.umformen[fn] && r.status === 200 ? new Response(JSON.stringify(G.umformen[fn](await r.json())), { status: 200 }) : r;
  };
  Object.assign(G, { w, d, js: s => w.eval(s), $: s => d.querySelector(s), text: () => d.getElementById("app").textContent.replace(/\s+/g, " "),
    async ruhe(ms = 260) { await warte(ms); },
    async tipp(sel) { const el = d.querySelector(sel); if (!el) throw new Error(szenario + ": fehlt " + sel); el.click(); await G.ruhe(); },
    async takt() { d.activeElement?.blur?.(); await G.taktMitFokus(); },
    async taktMitFokus() { for (const f of takte) f(); await G.ruhe(); },
    tippen(sel, wert) { const el = d.querySelector(sel); el.value = wert; el.dispatchEvent(new w.Event("input", { bubbles: true })); return el; },
    letzter: fn => (G.rufe.filter(r => r[0] === fn).at(-1) || [])[1], zahl: fn => G.rufe.filter(r => r[0] === fn).length });
  for (let n = 0; n < 200 && !w.__fertig; n++) await warte(50);
  if (!w.__fertig) throw new Error(szenario + ": nicht fertig geladen");
  return G;
}
const tab = (g, t) => g.tipp(`[data-act="a-tab"][data-tab="${t}"]`);
const FOTO = JSON.stringify({ foto: "/9j/AAAA", thumb: "/9j/AAAA" });

const FAELLE = {
  async 1() {
    const g = await geraet("admin-teams"); await tab(g, "sicherung"); await g.tipp('[data-act="a-sichern"]');
    let feld = null, vorKlick = null;
    g.d.addEventListener("click", e => { if (e.target.id === "sdatei") { feld = e.target; vorKlick = e.target.value; } });
    await g.tipp('[data-act="a-sicher-wahl"]'); await g.takt(); await g.takt();
    // die Auswahl war länger offen als ein Takt: der Browser meldet die Datei an genau dem Feld, das er geöffnet hat
    const inhalt = JSON.stringify({ projekt: "stadtjagd", erstellt: new Date().toISOString() }), f = new g.w.File([inhalt], "s.json"); f.text = async () => inhalt;
    Object.defineProperty(feld, "files", { configurable: true, value: [f] });
    feld.dispatchEvent(new g.w.Event("change", { bubbles: true })); await g.ruhe();
    ok(/iederherstellen/.test(g.$(".dialog h2")?.textContent || ""), "Datei gewählt nach mehr als einem Takt: der Dialog kommt");
    ok(vorKlick === "" && g.d.querySelectorAll("#sdatei").length === 1, "das Feld ist vor jedem Öffnen leer und nur einmal da");
  },
  async 2() {
    const g = await geraet("admin-fotos-spaet");
    g.w.__WELT.photosDeleteOn = "2099-05-02"; await g.takt();
    ok(g.$("#afdatum").value === "2099-05-02", "ein nicht angefasstes Datum folgt dem Server", g.$("#afdatum").value);
    await g.tipp('.btn[data-act="a-selfie"][data-on="0"]');
    ok(g.letzter("admin_set_selfie").p_delete_on === "2099-05-02", "Ausschalten schickt das aktuelle Datum", g.letzter("admin_set_selfie").p_delete_on);
    // Fokus im Feld: der Takt zeichnet nicht neu, der Stand ist trotzdem frisch
    g.$("#afdatum").focus(); g.w.__WELT.photosDeleteOn = "2099-05-03"; await g.taktMitFokus();
    await g.tipp('.btn[data-act="a-selfie"][data-on="1"]');
    ok(g.letzter("admin_set_selfie").p_delete_on === "2099-05-03", "auch, wenn das Feld noch das alte zeigt", g.letzter("admin_set_selfie").p_delete_on);
    g.tippen("#afdatum", "2099-06-01"); await g.takt();
    ok(g.$("#afdatum").value === "2099-06-01", "Getipptes übersteht den Takt");
    await g.tipp('.btn[data-act="a-selfie"][data-on="0"]');
    ok(g.letzter("admin_set_selfie").p_delete_on === "2099-06-01", "ein eingetipptes Datum geht beim Umschalten mit");
    g.tippen("#afdatum", ""); await g.takt();
    ok(g.$("#afdatum").value === "", "ein geleertes Datum bleibt über den Takt leer", g.$("#afdatum").value);

    const a = await geraet("admin-fotos-spaet"), an = a.w.__WELT.selfieOn;
    a.$("#afdatum").focus(); a.w.__WELT.selfieOn = !an; await a.taktMitFokus();   // ein zweites Gerät schaltet um, dieses zeichnet im Feld nicht neu
    [...a.d.querySelectorAll('[data-act="a-selfie"]')].find(b => /Datum speichern/.test(b.textContent)).click(); await a.ruhe();
    ok(a.letzter("admin_set_selfie").p_on === !an, "Datum speichern schaltet das Gruppenselfie nicht um", a.letzter("admin_set_selfie"));

    const e = await geraet("admin-teams"); await tab(e, "settings");
    e.w.__WELT.durationMin = 200; await e.takt();
    ok(e.$("#a-dauer").value === "200", "Spieldauer folgt dem Server", e.$("#a-dauer").value);
    e.$("#a-koffer").focus(); e.tippen("#a-koffer", "Treffpunkt Bar"); e.w.__WELT.durationMin = 240; await e.taktMitFokus();
    await e.tipp('[data-act="a-settings"]');
    const s = e.letzter("admin_set_settings");
    ok(s.p_duration_min === 240 && s.p_case_hint === "Treffpunkt Bar", "nur der Hinweis geändert: die neue Spieldauer bleibt", s);
    e.$("#a-dauer").focus(); e.tippen("#a-dauer", "90"); e.umformen.admin_state = r => ({ ...r, caseHint: "Treffpunkt Hof" }); await e.taktMitFokus();
    await e.tipp('[data-act="a-settings"]');
    const s2 = e.letzter("admin_set_settings");
    ok(s2.p_duration_min === 90 && s2.p_case_hint === "Treffpunkt Hof", "nur die Dauer geändert: der neue Hinweis bleibt", s2);

    const z = await geraet("admin-teams"), team = z.js("S.admin.state.teams.find(t => t.name === 'Fuchs').id");
    z.js(`S.admin.fenster = { art: "zeiten", id: "${team}" }; render()`);
    const alt = z.$("#z-0").value; z.w.__TEAMS.find(t => t.id === team).startedAt -= 30 * 60000; z.w.__WELT.startedAt -= 30 * 60000;
    z.d.dispatchEvent(new z.w.Event("visibilitychange")); await z.ruhe();
    ok(z.$("#z-0").value !== alt && z.$("#z-0").value === z.$("#z-0").dataset.alt, "Zeiten ändern: das Fenster zeigt die berichtigte Zeit", [alt, z.$("#z-0").value, z.$("#z-0").dataset.alt]);
    await z.tipp('[data-act="a-zeiten-ok"]');
    ok(z.zahl("admin_set_times") === 0, "ohne Eingabe wird nichts gespeichert");
  },
  async 3() {
    const code = "123456789012", neu = async namen => { const g = await geraet("teamsuche");
      for (const [c, n] of Object.entries(namen)) g.w.__HANDY[c] = { id: await g.w.eval(`rpc("admin_state", { p_pin: "4711" }).then(s => s.participants.find(p => p.name === "${n}").id)`), tok: null, benutzt: false };
      return [g, async c => { g.w.sessionStorage.clear(); g.js(`location.hash = "#/handy"`); await g.ruhe(); g.tippen("#hcode", c); }]; };   // neuer Tab: sessionStorage leer
    let [g, seite] = await neu({ [code]: "Anna Berger" });
    g.w.__verlieren = ["connect_phone"]; await seite(code); await g.tipp('[data-act="h-verbinden"]'); g.w.__verlieren = null;
    const erster = g.letzter("connect_phone").p_token;
    await seite("1234 5678 9012"); await g.tipp('[data-act="h-verbinden"]');
    ok(g.letzter("connect_phone").p_token === erster, "Antwort verloren, neuer Tab, gleicher Code: derselbe Schlüssel");
    ok(g.js(`LS.getItem("sj.token")`) === erster && g.js("S.myName") === "Anna Berger", "und das Handy ist verbunden", g.js("S.msg && S.msg.text"));
    ok(!g.js(`LS.getItem("sj.handy.neu")`), "danach ist der Merker weg");
    [g, seite] = await neu({ 222222222222: "Emre Demir", 333333333333: "Jonas Keller" });
    g.w.__verlieren = ["connect_phone"]; await seite("222222222222"); await g.tipp('[data-act="h-verbinden"]'); g.w.__verlieren = null;
    const zweiter = g.letzter("connect_phone").p_token;
    await seite("333333333333"); await g.tipp('[data-act="h-verbinden"]');
    ok(g.letzter("connect_phone").p_token !== zweiter && g.js("S.myName") === "Jonas Keller", "ein anderer Code bekommt einen neuen Schlüssel");
  },
  async 4() {
    const g = await geraet("admin-fotos-heute"), t = g.text();
    ok(!/Abendessen/.test(QUELLE.replace(/^\s*\/\/.*$/gm, "")), "kein Text nennt noch das Abendessen als Grenze");
    ok(/Ein Datum nach der Siegerehrung wählen/.test(t), "Reiter Fotos nennt die Siegerehrung");
    ok(/Ab 2 Uhr nachts an diesem Tag/.test(t), "und ab wann gelöscht wird");
    ok(/bei der Siegerehrung alle im Rückblick/.test(t), "auch die Zusage, wer die Fotos sieht");
  },
  async 5() {
    const g = await geraet("admin-teams"); await tab(g, "live");
    const knoepfe = () => [...g.d.querySelectorAll(".ohnepos .btn")].map(b => b.textContent.replace(/^\S+ /, ""));
    ok(knoepfe().join() === "Delfin: kein Standort", "Ausgang: Delfin ohne Standort", knoepfe());
    const delfin = g.w.__TEAMS.find(t => t.name === "Delfin"), igel = g.w.__TEAMS.find(t => t.name === "Igel");
    delfin.position = igel.position; await g.takt();
    ok(knoepfe().length === 0, "meldet sich Delfin, verschwindet der Knopf ohne Neuzeichnen", knoepfe());
    ok(/12 von 12 Teams mit Standort/.test(g.text()), "und der Zähler stimmt", /\d+ von \d+ Teams mit/.exec(g.text())?.[0]);
    igel.position = null; await g.takt();
    ok(knoepfe().join() === "Igel: kein Standort", "fällt eines aus, kommt der Knopf dazu", knoepfe());
  },
  async 6() {
    const g = await geraet("admin-loeschen");
    ok(g.$("#dlgok").disabled, "ohne Wort gesperrt");
    g.tippen("#dlgword", "LÖSCHEN"); ok(!g.$("#dlgok").disabled, "mit Wort frei");
    g.d.dispatchEvent(new g.w.Event("visibilitychange")); await g.ruhe();
    ok(g.$("#dlgword").value === "LÖSCHEN" && !g.$("#dlgok").disabled, "nach dem Neuzeichnen steht das Wort noch da und der Knopf ist frei");
    g.tippen("#dlgword", "LÖSCH"); g.js("render()"); ok(g.$("#dlgok").disabled, "ein halbes Wort bleibt gesperrt");
  },
  async 7() {
    const g = await geraet("leitung-beendet");
    // Fotopflicht an, das Foto der letzten Station fehlt noch: die Datenbank hält deren Ziffer zurück
    g.umformen.team_state = s => ({ ...s, digits: s.digits.map((d, i) => i === 3 ? null : d), selfie: { ...s.selfie, on: true, pending: { position: 4, name: "x" } } });
    await g.takt();
    ok(/Ihr habt 4 von 5 Stationen geschafft/.test(g.text()), "Endstand zählt gelöste Stationen, nicht Fotos", /Ihr habt [^.]*\./.exec(g.text())?.[0]);
  },
  async 8() {
    const g = await geraet("selfie-offen"), k = g.js("fotoSchluessel(S.team.state, 3)");
    const vorbereiten = status => { g.js(`LS.setItem(${JSON.stringify(k)}, ${JSON.stringify(FOTO)}); fotoNachreichZeit = 0;
      S.selfie = { pos: 3, url: "data:,", foto: "/9j/AAAA", thumb: "/9j/AAAA", status: "${status}", fehler: "Keine Verbindung", gemerkt: true, altAt: null }; render()`); };
    vorbereiten("vorschau"); await g.takt();
    ok(g.zahl("team_selfie") === 0, "ein neues Foto in der Vorschau wird nicht überholt");
    vorbereiten("fehler"); g.js("S.busy = true"); await g.takt(); g.js("S.busy = false");
    ok(g.zahl("team_selfie") === 0, "läuft gerade ein Senden von Hand, wartet es");
    vorbereiten("fehler"); await g.takt();
    ok(g.zahl("team_selfie") === 1, "nach dem Funkloch geht das Foto von selbst raus", g.zahl("team_selfie"));
    ok(g.js("S.selfie") === null && /Foto ist drin/.test(g.text()), "und der Fehler verschwindet", g.js("S.selfie && S.selfie.status"));
    ok(!g.js(`LS.getItem(${JSON.stringify(k)})`), "der Merker ist weg");
    await g.takt(); ok(g.zahl("team_selfie") === 1, "es geht nur einmal raus");

    // Foto A hängt im Netz, inzwischen macht die Leitung Foto B, das scheitert und wartet: B darf nicht verloren gehen
    const B = JSON.stringify({ foto: "/9j/BBBB", thumb: "/9j/BBBB", altAt: null });
    const h = await geraet("selfie-offen"), kh = h.js("fotoSchluessel(S.team.state, 3)"); h.js(`LS.setItem(${JSON.stringify(kh)}, ${JSON.stringify(FOTO)})`);
    h.w.__halten = ["team_selfie"]; await h.takt();
    h.js(`LS.setItem(${JSON.stringify(kh)}, ${JSON.stringify(B)}); S.selfie = { pos: 3, url: "data:,", foto: "/9j/BBBB", thumb: "/9j/BBBB", status: "fehler", fehler: "Keine Verbindung", gemerkt: true, altAt: null }`);
    h.w.__halten = null; h.w.__freigeben(); await h.ruhe();
    ok((JSON.parse(h.js(`LS.getItem(${JSON.stringify(kh)})`) || "{}")).foto === "/9j/BBBB" && h.js("!!S.selfie"), "kommt das alte Foto an, bleibt das neuere gemerkt");
    h.js("fotoNachreichZeit = 0"); await h.takt();
    ok(h.letzter("team_selfie").p_photo === "/9j/BBBB" && h.js("S.selfie") === null && !h.js(`LS.getItem(${JSON.stringify(kh)})`), "und geht danach raus", h.letzter("team_selfie").p_photo);

    const p = await geraet("selfie-offen"); p.js(`LS.setItem(fotoSchluessel(S.team.state, 3), ${JSON.stringify(FOTO)})`);
    p.w.__haengt = ["team_selfie"]; await p.takt(); p.js("fotoNachreichZeit = Date.now() - 31000"); await p.takt();
    ok(p.zahl("team_selfie") === 1, "solange ein Foto unterwegs ist, startet kein zweites daneben", p.zahl("team_selfie"));

    const n = await geraet("selfie-offen"), kn = n.js("fotoSchluessel(S.team.state, 3)"); n.js(`LS.setItem(${JSON.stringify(kn)}, ${JSON.stringify(FOTO)})`);
    n.ablehnen.team_selfie = "Das Löschdatum der Fotos ist erreicht."; await n.takt();
    n.js("fotoNachreichZeit -= 31000"); await n.takt();
    ok(n.zahl("team_selfie") === 1 && !!n.js(`LS.getItem(${JSON.stringify(kn)})`), "eine Absage wiederholt sich nicht alle 30 Sekunden mit dem ganzen Foto", n.zahl("team_selfie"));

    // Ein vorhandenes Foto ersetzen, das neue scheitert im Funkloch
    const ersetzen = async () => { const x = await geraet("selfie-offen");
      await x.w.eval(`rpc("team_selfie", { p_code: "FUCHS-4821", p_position: 3, p_photo: "/9j/ALT0", p_thumb: "/9j/ALT0", p_token: LS.getItem("sj.token") })`); await x.takt();
      x.js(`S.selfie = { pos: 3, url: "data:,", foto: "/9j/NEU0", thumb: "/9j/NEU0", status: "vorschau" }`);
      return Object.assign(x, { k: x.js("fotoSchluessel(S.team.state, 3)"), senden: () => x.js(`ACT["t-selfie-ok"]()`), wartet: () => x.js(`LS.getItem(fotoSchluessel(S.team.state, 3))`) }); };
    const e1 = await ersetzen(); e1.w.__weg = ["team_selfie"]; await e1.senden(); e1.w.__weg = null; await e1.takt();
    ok(e1.zahl("team_selfie") === 3 && e1.letzter("team_selfie").p_photo === "/9j/NEU0" && !e1.wartet() && e1.js("S.selfie") === null, "Ersetzen im Funkloch: das neue Foto geht nach", e1.zahl("team_selfie"));
    const e2 = await ersetzen(); e2.w.__weg = ["team_selfie"]; await e2.senden(); e2.w.__weg = null; await e2.js(`ACT["t-selfie-ab"]()`); await e2.takt();
    ok(e2.zahl("team_selfie") === 2 && !e2.wartet(), "Abbrechen, altes Foto behalten: das verworfene geht nicht mehr raus", e2.zahl("team_selfie"));
    const e3 = await ersetzen(); e3.w.__weg = ["team_selfie"]; await e3.senden(); e3.w.__weg = null; e3.ablehnen.team_selfie = "Dieses Foto lässt sich nicht mehr ersetzen, ihr seid schon an der nächsten Station."; await e3.takt();
    ok(e3.zahl("team_selfie") === 3 && !e3.wartet(), "lehnt der Server das Ersetzen ab, ist Schluss", e3.zahl("team_selfie"));
    // Das Foto kam an, nur die Antwort nicht, und der Takt zeigt es schon vor dem Abbruch
    const e4 = await ersetzen(); e4.w.__halten = ["team_selfie"]; const lauf = e4.senden(); await e4.ruhe(); await e4.takt(); e4.umformen.team_selfie = () => { throw new TypeError("abgebrochen"); };
    e4.w.__halten = null; e4.w.__freigeben(); await lauf; await e4.takt();
    ok(e4.zahl("team_selfie") === 2 && e4.js("S.selfie") === null && !e4.wartet(), "angekommen, nur die Antwort fehlt: kein zweites Mal senden, keine Fehlermeldung", [e4.zahl("team_selfie"), e4.js("S.selfie && S.selfie.status")]);
    // Geht das neue Foto gerade von selbst raus, kann Abbrechen es nicht mehr zurückholen: das sagt die App
    const e6 = await ersetzen(); e6.w.__weg = ["team_selfie"]; await e6.senden(); e6.w.__weg = null; e6.w.__halten = ["team_selfie"]; await e6.takt();
    await e6.js(`ACT["t-selfie-ab"]()`);
    ok(e6.js("!!S.selfie") && /wird gerade gesendet/.test(e6.js("S.msg && S.msg.text") || "") && !!e6.wartet(), "Abbrechen, während es schon rausgeht: Hinweis statt falscher Zusage", e6.js("S.msg && S.msg.text"));
    e6.w.__halten = null; e6.w.__freigeben(); await e6.ruhe();
    ok(e6.js("S.selfie") === null && !e6.wartet(), "danach ist es angekommen und die Ansicht zu");
    // Foto A geht gerade von selbst raus, die Leitung sendet B von Hand: B wartet, sonst überschreibt A es
    const bVonHand = async () => { const x = await geraet("selfie-offen"); x.js(`LS.setItem(fotoSchluessel(S.team.state, 3), ${JSON.stringify(FOTO)})`);
      x.w.__halten = ["team_selfie"]; await x.takt(); x.w.__halten = null; x.js(`S.selfie = { pos: 3, url: "data:,", foto: "/9j/BBBB", thumb: "/9j/BBBB", status: "vorschau" }`);
      x.lauf = x.js(`ACT["t-selfie-ok"]()`); await x.ruhe(100); return x; };
    const e7 = await bVonHand();
    ok(e7.zahl("team_selfie") === 1, "Foto von Hand wartet, bis das laufende fertig ist", e7.zahl("team_selfie"));
    e7.w.__freigeben(); await e7.lauf; await e7.ruhe();
    ok(e7.zahl("team_selfie") === 2 && e7.letzter("team_selfie").p_photo === "/9j/BBBB" && e7.js("S.selfie") === null && !e7.js(`LS.getItem(fotoSchluessel(S.team.state, 3))`), "dann geht es raus und bleibt das letzte", e7.zahl("team_selfie"));
    const e8 = await bVonHand(); e8.w.__weg = ["team_selfie"]; e8.w.__freigeben(); await e8.lauf; await e8.ruhe();
    ok((JSON.parse(e8.js(`LS.getItem(fotoSchluessel(S.team.state, 3))`) || "{}")).altAt === e8.js(`fotoVon(S.team.state, 3)`) && e8.js(`fotoVon(S.team.state, 3)`) !== null, "scheitert es, wartet es und ersetzt danach das erste");
    // Erneut senden, während dasselbe Foto schon von selbst rausgeht: kein zweites Mal
    const e9 = await ersetzen(); e9.w.__weg = ["team_selfie"]; await e9.senden(); e9.w.__weg = null; e9.w.__halten = ["team_selfie"]; await e9.takt(); e9.w.__halten = null;
    const l9 = e9.senden(); await e9.ruhe(100); e9.w.__freigeben(); await l9; await e9.ruhe();
    ok(e9.zahl("team_selfie") === 3 && e9.js("S.selfie") === null && !e9.wartet(), "Erneut senden während des Nachreichens: das Foto geht nur einmal raus", e9.zahl("team_selfie"));

    // Beim Warten liegt B schon gesichert da: das Handy darf die Seite schließen
    const inLS = x => (JSON.parse(x.js(`LS.getItem(fotoSchluessel(S.team.state, 3))`) || "{}")).foto;
    const f1 = await bVonHand(); ok(inLS(f1) === "/9j/BBBB", "beim Warten ist das Foto schon gemerkt", inLS(f1));
    f1.ablehnen.team_selfie = "Das Löschdatum der Fotos ist erreicht."; f1.w.__freigeben(); await f1.lauf; await f1.ruhe();
    ok(!inLS(f1) && f1.js("S.selfie.status") === "fehler", "lehnt der Server es dann ab, bleibt kein Merker liegen", inLS(f1));
    const f2 = await bVonHand(), zweiter = f2.js(`ACT["t-selfie-ok"]()`); f2.w.__freigeben(); await f2.lauf; await zweiter; await f2.ruhe();
    ok(f2.zahl("team_selfie") === 2, "zweimal getippt: B geht nur einmal raus", f2.zahl("team_selfie"));
    const f3 = await bVonHand(); f3.js(`S.team.code = "WOLF-1111"; S.team.state = { ...S.team.state, team: { ...S.team.state.team, id: "ein-anderes" } }`); f3.w.__freigeben(); await f3.lauf; await f3.ruhe();
    ok(f3.zahl("team_selfie") === 1, "inzwischen ein anderes Team angemeldet: das Foto geht nicht an dieses", f3.zahl("team_selfie"));

    // Wechselt die Leitung, während das Foto unterwegs ist, kommt die Leitungsansicht nicht zurück
    const w = await geraet("selfie-offen"); w.js(`LS.setItem(fotoSchluessel(S.team.state, 3), ${JSON.stringify(FOTO)})`);
    w.w.__halten = ["team_selfie"]; await w.takt(); await w.js(`rolleWechseln("mitglied", S.team.state.team)`); w.w.__halten = null; w.w.__freigeben(); await w.ruhe();
    ok(w.js("S.team.state") === null && w.js("S.view") === "public", "Leitungswechsel während des Sendens: der Stand der Leitung bleibt weg");
  },
  async 9() {
    const g = await geraet("leitung-raetsel-fehlversuch"), schief = r => { const s = r.state || r; if (s.lockedUntil) s.lockedUntil = new Date(Date.parse(s.lockedUntil) - 300000).toISOString(); return r; };
    g.umformen.submit_answer = schief; g.umformen.team_state = schief;   // die Handyuhr geht 5 Minuten vor
    for (const a of ["1", "2"]) { g.tippen("#tans", a); await g.tipp('[data-act="t-answer"]'); }
    const rest = () => Math.round((g.js("pauseEnde(S.team.state)") - Date.now()) / 1000);
    ok(rest() > 110 && rest() <= 120, "Handyuhr geht vor: die Pause läuft trotzdem 2 Minuten", rest());
    const f = await geraet("leitung-raetsel-fehlversuch"); f.umformen.submit_answer = schief; f.umformen.team_state = schief;
    f.tippen("#tans", "1"); await f.tipp('[data-act="t-answer"]'); f.w.__weg = ["submit_answer"];
    f.tippen("#tans", "2"); await f.tipp('[data-act="t-answer"]'); f.w.__weg = null; f.tippen("#tans", "2"); await f.tipp('[data-act="t-answer"]');
    ok(f.js("(pauseEnde(S.team.state) - Date.now()) / 1000") > 110, "auch wenn der Versuch davor im Funkloch hängen blieb", f.js("S.msg && S.msg.text"));
    // Seite neu geladen, die Handyuhr hält die Pause für vorbei: der nächste Versuch nennt die Restzeit
    g.js(`delete PAUSE[S.team.state.lockedUntil]; if (!$("#tans")) $("#app").append(Object.assign(document.createElement("input"), { id: "tans", value: "3" }))`);
    g.umformen.submit_answer = r => ({ ...schief(r), message: "Denkpause: noch 47 Sekunden." }); await g.js(`ACT["t-answer"]()`);
    ok(rest() > 40 && rest() <= 47, "nennt der Server die Restzeit, gilt sie", rest());
  },
  async 10() {
    const g = await geraet("selfie-offen"), alt = g.js("fotoSchluessel(S.team.state, 3)");
    g.js(`LS.setItem(${JSON.stringify(alt)}, ${JSON.stringify(FOTO)}); LS.setItem("sj.geheim." + merkerTeil(S.team.state) + ".4", "5")`);
    const verschoben = min => s => ({ ...s, startedAt: new Date(Date.parse(s.startedAt) + min * 60000).toISOString() });
    g.umformen.team_state = verschoben(-5); g.umformen.team_selfie = verschoben(-5); await g.takt();
    ok(g.zahl("team_selfie") === 1 && g.letzter("team_selfie").p_position === 3, "Startzeit berichtigt: das wartende Foto geht trotzdem raus", g.zahl("team_selfie"));
    ok(g.js(`LS.getItem("sj.geheim." + merkerTeil(S.team.state) + ".4")`) === "5" && !g.js(`LS.getItem(${JSON.stringify(alt)})`), "der entschlüsselte Name bleibt, der alte Merker ist weg");
    const n = await geraet("selfie-offen"), k = n.js("fotoSchluessel(S.team.state, 3)");
    n.js(`LS.setItem(${JSON.stringify(k)}, ${JSON.stringify(FOTO)})`);
    n.umformen.team_state = s => ({ ...verschoben(30)(s), solvedCount: 0 }); await n.takt();
    ok(n.zahl("team_selfie") === 0 && !!n.js(`LS.getItem(${JSON.stringify(k)})`), "neues Spiel nach dem Zurücksetzen: ein altes Foto wandert nicht mit");
    const r = await geraet("selfie-offen"), kr = r.js("fotoSchluessel(S.team.state, 3)");   // Seite neu geladen: der alte Stand steht nur im Speicher
    r.js(`LS.setItem(${JSON.stringify(kr)}, ${JSON.stringify(FOTO)}); standMerken("sj.letzter.team", { code: S.team.code, state: S.team.state }); S.team.state = null`);
    r.umformen.team_state = verschoben(-5); r.umformen.team_selfie = verschoben(-5); await r.takt();
    ok(r.zahl("team_selfie") === 1, "auch nach dem Neuladen", r.zahl("team_selfie"));
    const e = await geraet("selfie-offen"); e.js(`LS.setItem(fotoSchluessel(S.team.state, 3), ${JSON.stringify(FOTO)})`);
    for (const fn of ["team_state", "team_selfie", "team_selfie_skip"]) e.umformen[fn] = verschoben(-5);
    await e.js(`ACT["t-selfie-skip"]()`); await e.takt();
    ok(e.zahl("team_selfie") === 1, "auch wenn eine Eingabe die neue Startzeit vor dem Takt bringt", e.zahl("team_selfie"));
    const v = await geraet("selfie-offen"); v.js(`S.selfie = { pos: 3, url: "data:,", foto: "/9j/AAAA", thumb: "/9j/AAAA", status: "vorschau" }`);
    v.vorher.team_selfie = () => { v.js("S.team.state = { ...S.team.state, startedAt: new Date(Date.parse(S.team.state.startedAt) - 300000).toISOString() }"); throw new TypeError("weg"); };
    await v.js(`ACT["t-selfie-ok"]()`);
    ok(!!v.js("LS.getItem(fotoSchluessel(S.team.state, 3))"), "auch wenn sich die Startzeit ändert, während ein Foto von Hand unterwegs ist");
    const m = await geraet("selfie-mitglied"); m.js(`LS.setItem(fotoSchluessel(S.mit, 3), ${JSON.stringify(FOTO)})`); m.umformen.member_state = verschoben(-5); await m.takt();
    ok(m.zahl("team_selfie_nachreichen") === 1, "auch beim Mitlesen", m.zahl("team_selfie_nachreichen"));
  },
  async 11() {
    const g = await geraet("anmeldung-angemeldet");
    ok(g.js("S.nameGeprueft === true && !!S.myName"), "Ausgang: angemeldet und geprüft");
    // die Spielleitung löscht diese Person, die Rückfrage dieses Handys geht im Funkloch verloren
    g.js(`LS.setItem("sj.token", "f".repeat(64))`); g.umformen.public_state = s => ({ ...s, participantCount: s.participantCount - 1 });
    g.w.__weg = ["member_state", "lookup_participant"]; await g.takt(); await g.takt(); g.w.__weg = null;
    ok(g.js("!!S.myName"), "im Funkloch bleibt die Anmeldung stehen");
    await g.takt();
    ok(g.js("S.myName") === null && !!g.$("#pname"), "mit Netz fragt das Handy nach und zeigt wieder die Anmeldung", g.js("S.myName"));
  },
  async 12() {
    const gemerkt = g => JSON.parse(g.js(`LS.getItem("sj.letzter.team")`) || "null"), weg = g => g.js(`LS.removeItem("sj.letzter.team")`);
    const g = await geraet("leitung-raetsel"); g.tippen("#tans", "1098"); await g.tipp('[data-act="t-answer"]');
    ok(g.js("S.team.state.solvedCount") === 2 && gemerkt(g)?.state.solvedCount === 2, "nach der Antwort ist der neue Stand gemerkt", gemerkt(g)?.state.solvedCount);
    // jede andere Eingabe, die einen neuen Stand bringt
    for (const [sz, act, name] of [["funkloch-station", "t-check", "Einchecken"], ["leitung-tipp", "t-tip", "Tipp"], ["funkloch-koffer", "t-final", "Koffer"], ["selfie-offen", "t-selfie-skip", "Ohne Foto weiter"]]) {
      const s = await geraet(sz); weg(s); await s.js(`ACT["${act}"]()`); ok(!!gemerkt(s), "gemerkt nach: " + name);
    }
    const f = await geraet("selfie-offen"); weg(f); f.js(`S.selfie = { pos: 3, url: "data:,", foto: "/9j/AAAA", thumb: "/9j/AAAA", status: "vorschau" }`); await f.js(`ACT["t-selfie-ok"]()`);
    ok(!!gemerkt(f), "gemerkt nach: Foto senden");
    const l = await geraet("leitung-login"); l.js("S.team.codeFeld = true; render()"); l.tippen("#tcode", "FUCHS-4821"); l.js(`S.admin.pin = "4711"`); await l.js(`ACT["t-login"]()`);
    ok(gemerkt(l)?.code === "FUCHS-4821", "gemerkt nach: Team-Code eingeben", gemerkt(l)?.code);
  },
  async 13() {
    const g = await geraet("anmeldung-leer"), teile = () => ({ css: [...g.d.querySelectorAll('link[href*="rueckblick.css"]')], js: [...g.d.querySelectorAll('script[src*="rueckblick.js"]')] });
    const melden = (el, was) => el.dispatchEvent(new g.w.Event(was));
    g.js("window.__p1 = rueckblickLaden().then(() => 'da', e => 'fehler')");
    const a = teile(); g.js("window.RueckblickShow = { offen: () => false }"); melden(a.js[0], "load"); melden(a.css[0], "error");
    ok(await g.w.__p1 === "fehler", "Stylesheet fehlt: das Laden scheitert sichtbar");
    g.js("window.__p2 = null; window.__q = rueckblickLaden().then(() => { window.__p2 = 'da'; }, () => { window.__p2 = 'fehler'; })"); await g.ruhe(50);
    const b = teile();
    ok(g.w.__p2 === null && b.css.length === 1 && b.css[0] !== a.css[0], "Erneut versuchen lädt das Stylesheet wirklich neu", [g.w.__p2, b.css.length]);
    ok(b.js.length <= 1 && (!b.js[0] || b.js[0] === a.js[0]), "das Skript läuft nicht zweimal");
    if (b.css[0]) melden(b.css[0], "load"); await g.ruhe(50); ok(g.w.__p2 === "da", "danach geht die Show auf");
    g.js("window.__p3 = rueckblickLaden().then(() => 'da')"); ok(await g.w.__p3 === "da" && teile().css.length === 1, "beim nächsten Mal lädt nichts mehr");
  },
  async 16() {
    const g = await geraet("selfie-mitglied"), k = g.js("fotoSchluessel(S.mit, 3)");
    g.js(`LS.setItem(${JSON.stringify(k)}, ${JSON.stringify(FOTO)})`); await g.takt();
    const a = g.letzter("team_selfie_nachreichen");
    ok(a && a.p_position === 3 && a.p_token === g.js(`LS.getItem("sj.token")`) && !("p_code" in a), "nach dem Leitungswechsel reicht das alte Leitungs-Handy sein Foto nach", a && Object.keys(a));
    ok(!g.js(`LS.getItem(${JSON.stringify(k)})`), "der Merker ist weg");
    ok(g.js("S.team.state") === null && g.js("S.view") === "public", "das Handy bleibt beim Mitlesen");
    const o = await geraet("selfie-mitglied"), ko = o.js("fotoSchluessel(S.mit, 3)"); o.w.__OHNE_NACHREICHEN = true;
    o.js(`LS.setItem(${JSON.stringify(ko)}, ${JSON.stringify(FOTO)})`); await o.takt(); o.js("fotoNachreichZeit = 0"); await o.takt();
    ok(o.zahl("team_selfie_nachreichen") === 1 && !!o.js(`LS.getItem(${JSON.stringify(ko)})`) && !o.$(".msg.err"), "Datenbank ohne die Migration: ein Versuch, keine Meldung, das Foto bleibt liegen", o.zahl("team_selfie_nachreichen"));
    const e = await geraet("selfie-mitglied"), ke = e.js("fotoSchluessel(S.mit, 3)"); e.w.__weg = ["team_selfie_nachreichen"];
    e.js(`LS.setItem(${JSON.stringify(ke)}, ${JSON.stringify(FOTO)})`); await e.takt();
    ok(e.zahl("team_selfie_nachreichen") === 1 && !!e.js(`LS.getItem(${JSON.stringify(ke)})`) && !e.$(".msg.err"), "im Funkloch bleibt es ebenso liegen");
    e.w.__weg = null; e.js("fotoNachreichZeit = 0"); await e.takt();
    ok(e.zahl("team_selfie_nachreichen") === 2 && !e.js(`LS.getItem(${JSON.stringify(ke)})`), "und geht mit Netz raus");
    // Die Leitung wechselt, während das alte Leitungs-Handy von Hand sendet: der Server lehnt ab, das Foto muss gemerkt bleiben
    const l = await geraet("selfie-offen"), kl = l.js("fotoSchluessel(S.team.state, 3)");
    l.js(`S.selfie = { pos: 3, url: "data:,", foto: "/9j/AAAA", thumb: "/9j/AAAA", status: "vorschau" }`); l.ablehnen.team_selfie = "Eingeben kann nur die Teamleitung auf ihrem Handy.";
    await l.js(`ACT["t-selfie-ok"]()`);
    ok(!!l.js(`LS.getItem(${JSON.stringify(kl)})`), "abgelehnt, weil die Leitung gewechselt hat: das Foto bleibt gemerkt");
  },
  async 17() {
    const g = await geraet("admin-auslosen");
    g.w.__WELT.status = "drawn";   // ein zweites Gerät der Spielleitung hat inzwischen ausgelost
    await g.tipp('[data-act="a-draw"]');
    ok(g.zahl("admin_draw") === 0 && /neu auslosen/i.test(g.$(".dialog h2")?.textContent || ""), "schon ausgelost: erst nachfragen", g.zahl("admin_draw"));
    const n = await geraet("admin-auslosen"); await n.tipp('[data-act="a-draw"]');
    ok(n.zahl("admin_draw") === 1, "sonst lost es gleich aus");
  }
};
const liste = Object.keys(FAELLE).map(Number).filter(n => !NUR || NUR.includes(n));
for (const n of liste) {
  console.log("## Fund " + n);
  try { await FAELLE[n](); } catch (e) { ok(false, "Fund " + n + " bricht ab: " + e.message); }
}
console.log(`${gut} ok, ${fehler.length} FEHLT`); process.exit(fehler.length ? 1 : 0);
