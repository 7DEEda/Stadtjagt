/* Prüfstand für die Stadtjagd: ersetzt Supabase durch Beispieldaten.
   Aufruf: app.html?szenario=<name>  (Liste: app.html?szenario=liste oder window.__SZENARIEN)
   Läuft vor config.js und dem App-Skript. Nichts hiervon geht an eine echte Datenbank. */
(function () {
  "use strict";
  const P = new URLSearchParams(location.search);
  const SZ_NAME = P.get("szenario") || "anmeldung-leer";
  const NOW = Date.now();
  // Uhr des "Servers": audit2510.py stellt die Handyuhr schief und lässt hier die echte laufen (window.__serverJetzt)
  const jetzt = () => window.__serverJetzt ? window.__serverJetzt() : Date.now();
  const MIN = 60000;
  const iso = ms => ms == null ? null : new Date(ms).toISOString();

  /* ---------- Konfiguration festnageln (config.js darf sie nicht überschreiben) ---------- */
  // ?koffer=1 schaltet Koffer und Ziffern ein (Schalter in config.js, SPIEL.md §27)
  const MOCK_CFG = { url: "https://mock.invalid", key: "mock", koffer: new URLSearchParams(location.search).get("koffer") === "1",
    support: { name: "der Spielleitung", phone: "491720000000" } };
  Object.defineProperty(window, "SJ_CONFIG", { configurable: false, get: () => MOCK_CFG, set: () => { } });

  /* ---------- Zufall mit festem Startwert, damit jedes Foto gleich aussieht ---------- */
  let seed = 20260919;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const hex = n => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(rnd() * 16)]).join("");

  const R_E = 6371000, rad = x => x * Math.PI / 180;
  const dist = (a, b) => { const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R_E * Math.asin(Math.min(1, Math.sqrt(h))); };

  /* ---------- Stationen (Orte und Ziffern aus seed-stationen-prag.sql, Texte ausgedacht) ---------- */
  const START = { lat: 50.102458, lng: 14.431681 };
  const STATIONEN = [
    { id: "s1", position: 1, name: "Planetarium Prag", lat: 50.105286, lng: 14.427406, radiusM: 50, digit: 3,
      locationHint: "Am Rand der Stromovka steht ein runder Bau mit weißer Kuppel. Geht zum Haupteingang.",
      riddle: "Über dem Eingang steht in Metallziffern das Jahr der Eröffnung. Welches Jahr ist es?",
      answer: "1960", tip: "Tretet ein paar Schritte zurück, die Ziffern hängen über der Glastür." },
    { id: "s2", position: 2, name: "Rudolfstollen", lat: 50.104441, lng: 14.419553, radiusM: 60, digit: 7,
      locationHint: "Geht in den Park hinein Richtung Westen. Der Eingang zum alten Wasserstollen liegt unter Bäumen am Hang.",
      riddle: "Kaiser Rudolf II. ließ diesen Stollen graben, um Wasser in seinen Park zu leiten. Wie viele Meter ist er lang? Die Zahl steht auf der Tafel neben dem Tor.",
      answer: "1098", tip: "Die Tafel hängt links vom Gittertor, die Länge steht in der zweiten Zeile." },
    { id: "s3", position: 3, name: "Wasserturm Letná", lat: 50.100195, lng: 14.420089, radiusM: 50, digit: 1,
      locationHint: "Oben auf der Letná, ein schlanker Turm aus Backstein mit grünem Dach.",
      riddle: "Zählt die Fenster auf der Seite mit dem Tor, vom Boden bis unters Dach. Wie viele sind es?",
      answer: "7|sieben", tip: "Das runde Fenster ganz oben zählt mit." },
    { id: "s4", position: 4, name: "Aussicht Letná, ehemalige Bergstation", lat: 50.095789, lng: 14.425346, radiusM: 50, digit: 9,
      locationHint: "Oben an der großen Treppe, die vom Park zur Čech-Brücke hinunterführt. Hier begann 1891 eine Standseilbahn, heute ist es ein Aussichtspunkt.",
      riddle: "Von der Brüstung aus seht ihr über die Moldau. Wie viele Brücken könnt ihr zählen?",
      answer: "5|fünf", tip: "Zählt von links nach rechts, auch die Eisenbahnbrücke ganz hinten." },
    { id: "s5", position: 5, name: "Metronom", lat: 50.094775, lng: 14.415938, radiusM: 50, digit: 5,
      locationHint: "Das große Pendel über der Stadt. Früher stand hier das größte Stalin-Denkmal Europas.",
      riddle: "In welchem Jahr wurde das Metronom aufgestellt? Die Jahreszahl steht auf der Infotafel am Sockel.",
      answer: "1991", tip: "Die Tafel steht an der Treppe auf der Seite zur Stadt." }
  ];
  // Nachtrag 28: Teststation, gilt im Testmodus mit C.teststation
  const TESTSTATION = { id: "st", position: 1, name: "EDEKA Grenzallee", lat: 52.470116, lng: 13.462131, radiusM: 50, digit: 1,
    locationHint: "Ortshinweis folgt", riddle: "Rätsel folgt", answer: "", tip: "", revealStartM: null, revealClearM: null, route: "test" };
  const CASE_HINT = "Die Koffer stehen im Hotel Mama Shelter, im Innenhof hinter der Bar. Dort wartet die Spielleitung.";
  const CASE_CODE = "371955";

  /* ---------- Teams und Personen ---------- */
  const TEAMNAMEN = ["Adler", "Delfin", "Einhorn", "Eule", "Flamingo", "Fuchs", "Igel", "Otter", "Panda", "Pinguin", "Tiger", "Wolf"];
  const FUCHS_MITGLIEDER = ["Anna Berger", "Emre Demir", "Jonas Keller", "Julia Krüger", "Lea Hoffmann", "Maximilian Schröder", "Sophie Wagner", "Tobias Neumann"];
  const VOR = ["Ben", "Clara", "David", "Elif", "Felix", "Greta", "Hannes", "Ida", "Jan", "Katrin", "Lukas", "Mia", "Nils", "Olga",
    "Paul", "Rosa", "Sami", "Tilda", "Uwe", "Vera", "Wiebke", "Yusuf", "Zoe", "Moritz", "Laura", "Tim", "Nina", "Finn", "Lena",
    "Jakob", "Marie", "Leon", "Sarah", "Noah", "Emily", "Elias", "Amelie", "Philipp", "Charlotte", "Niklas", "Frieda", "Oskar",
    "Mila", "Henrik", "Carla", "Theo", "Pia", "Matteo", "Lotta", "Jonathan", "Ronja", "Samuel", "Helena", "Kai", "Merle", "Lars",
    "Svenja", "Till", "Frederike", "Konstantin", "Ella", "Aylin", "Dennis", "Nora", "Robert", "Isabel", "Marco", "Leonie",
    "Stefan", "Birgit", "Jens", "Heike", "Sven", "Petra", "Dirk", "Anke", "Ralf", "Ute", "Holger", "Silke", "Bernd", "Kerstin",
    "Markus", "Tanja"];
  const NACH = ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Meyer", "Becker", "Schulz", "Koch", "Richter", "Klein",
    "Schwarz", "Zimmermann", "Braun", "Hofmann", "Hartmann", "Lange", "Schmitt", "Werner", "Krause", "Meier", "Lehmann", "Köhler",
    "Herrmann", "König", "Walter", "Huber", "Kaiser", "Peters", "Vogel", "Frank", "Roth", "Beck", "Lorenz", "Baumann", "Franke",
    "Albrecht", "Simon", "Ludwig", "Böhm", "Winter", "Kraus", "Martin", "Schumacher", "Vogt", "Stein", "Jäger", "Otto", "Sommer"];
  // Für die Teamsuche nach "Anna": mehrere passende Namen in verschiedenen Teams
  const ANNA_NAMEN = ["Anna Lehmann", "Hanna Schulz", "Johanna Richter", "Susanna Frank"];
  const andere = [];
  for (let i = 0; i < 84; i++) andere.push(VOR[i] + " " + NACH[(i * 7) % NACH.length]);
  andere.splice(5, 0, ANNA_NAMEN[0]); andere.splice(23, 0, ANNA_NAMEN[1]); andere.splice(47, 0, ANNA_NAMEN[2]); andere.splice(70, 0, ANNA_NAMEN[3]);

  const TEAMS = [];
  let k = 0, pid = 1;
  const PERSONEN = [];
  TEAMNAMEN.forEach(name => {
    const mitglieder = name === "Fuchs" ? FUCHS_MITGLIEDER.slice() : andere.slice(k, k += 8);
    const leader = mitglieder[name === "Fuchs" ? 0 : 1];
    const t = { id: "t-" + name.toLowerCase(), name,
      code: name === "Fuchs" ? "FUCHS-4821" : name.toUpperCase() + "-" + (100000 + Math.floor(rnd() * 900000)) };
    t.members = mitglieder.slice().sort((a, b) => a.localeCompare(b, "de"));
    mitglieder.forEach(n => PERSONEN.push({ id: "p-" + (pid++), name: n, teamId: t.id, token: "tok-" + hex(24) }));
    t.leaderName = leader;
    t.leaderId = PERSONEN.find(p => p.name === leader).id;
    TEAMS.push(t);
  });
  PERSONEN.sort((a, b) => a.name.localeCompare(b.name, "de"));
  const person = name => PERSONEN.find(p => p.name === name);
  const FUCHS = TEAMS.find(t => t.name === "Fuchs");

  /* ---------- Szenarien ---------- */
  // welt: registration | drawn | running | finished
  // fuchs: Fortschritt von Team Fuchs; fertig: Reihenfolge der Teams im Ziel (Platz 1, 2, ...)
  // gps: Standort, den der Stub liefert; kompass: gut | ungenau | einmessen
  const TOK = n => person(n).token;
  const IM_TEAM = { "sj.code": "FUCHS-4821" };
  const GPS_UNTERWEGS = { lat: 50.10495, lng: 14.42290, acc: 8 };
  const GPS_ZU_WEIT = { lat: 50.10478, lng: 14.42185, acc: 46 };
  const GPS_VOR_START = { lat: 50.10231, lng: 14.43102, acc: 11 };   // vor dem Hotel, Übungsziel ist Berlin
  const kompassAn = [{ click: "[data-act=t-gps]" }, { wait: 400 }, { orient: "gut" }, { wait: 900 }];
  const SZ = {
    "anmeldung-leer": { welt: "registration", view: "public" },
    "anmeldung-angemeldet": { welt: "registration", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") } },
    "teamkarte-mitglied": { welt: "drawn", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") } },
    "teamkarte-leitung": { welt: "drawn", view: "public", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") } },
    "hochhalten": { welt: "drawn", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") },
      steps: [{ until: ".teamkarte" }, { click: ".teamkarte .btn[data-act=pub-hoch]" }, { wait: 400 }] },
    "teamsuche": { welt: "drawn", view: "public",
      steps: [{ until: "#plook" }, { fill: ["#plook", "Anna"] }, { click: ".btn[data-act=pub-look]" }, { wait: 400 }] },
    // Tippfehler: "Ana Bergr" findet nichts Enthaltenes, schlägt Anna Berger vor
    "teamsuche-tippfehler": { welt: "drawn", view: "public",
      steps: [{ until: "#plook" }, { fill: ["#plook", "Ana Bergr"] }, { click: ".btn[data-act=pub-look]" }, { wait: 400 }] },
    "leitung-login": { welt: "drawn", view: "team" },
    "leitung-ohne-code": { welt: "running", view: "team", fuchs: { solved: 1 }, ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") } },
    "mitglied-auf-teamleitung": { welt: "running", view: "team", fuchs: { solved: 1 }, ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") } },
    "leitung-startklar": { welt: "drawn", view: "team", ls: IM_TEAM },
    "leitung-startklar-kompass": { welt: "drawn", view: "team", ls: IM_TEAM, gps: GPS_VOR_START, steps: kompassAn },
    "leitung-unterwegs": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 } },
    "leitung-unterwegs-standort": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: GPS_UNTERWEGS, steps: kompassAn },
    "leitung-kompass-ungenau": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: GPS_UNTERWEGS,
      steps: [{ click: "[data-act=t-gps]" }, { wait: 400 }, { orient: "ungenau" }, { wait: 900 }] },
    "leitung-kompass-einmessen": { welt: "running", view: "team", ls: IM_TEAM, kalHeute: false, fuchs: { solved: 1 }, gps: GPS_UNTERWEGS,
      steps: [{ click: "[data-act=t-gps]" }, { wait: 400 }, { orient: "gut" }, { wait: 300 }, { schwenken: 2100 }, { wait: 300 }] },
    "leitung-checkin-abgelehnt": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: GPS_ZU_WEIT,
      steps: [...kompassAn, { until: "[data-act=t-check]:not([disabled])" }, { click: "[data-act=t-check]" }, { wait: 900 }] },
    "leitung-raetsel": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1, checkedIn: true } },
    "leitung-raetsel-fehlversuch": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1, checkedIn: true },
      steps: [{ until: "#tans" }, { fill: ["#tans", "1089"] }, { click: "[data-act=t-answer]" }, { wait: 700 }] },
    "leitung-denkpause": { welt: "running", view: "team", ls: IM_TEAM,
      fuchs: { solved: 1, checkedIn: true, pauses: 1, lockedUntil: NOW + 97000 } },
    "leitung-tipp": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1, checkedIn: true, pauses: 1, failedAttempts: 1, tipShown: true } },
    "selfie-offen": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 3 }, selfie: { offen: true } },
    "selfie-album": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 3 }, selfie: {},
      steps: [{ until: ".ph" }, { click: ".ftabs [data-tab=team]" }, { until: ".album button" }, { wait: 500 }] },
    "selfie-gross": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 3 }, selfie: {},
      steps: [{ until: ".ph" }, { click: ".ftabs [data-tab=team]" }, { until: ".album button img" }, { click: ".album button" }, { wait: 700 }] },
    "selfie-mitglied": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 3 }, selfie: { offen: true } },
    "selfie-anmeldung": { welt: "registration", view: "public", selfie: {} },
    "admin-fotos": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 3 }, selfie: {},
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=fotos]" }, { until: ".galerie img" }, { wait: 800 }] },
    "leitung-standort-grob": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: Object.assign({}, GPS_UNTERWEGS, { acc: 4650 }),
      steps: [{ click: "[data-act=t-gps]" }, { wait: 900 }] },
    "name-geheim": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: GPS_UNTERWEGS, geheim: [340, 170], steps: kompassAn },
    "name-geheim-test": { welt: "running", view: "team", ls: IM_TEAM, testMode: true, fuchs: { solved: 1 }, geheim: [340, 170] },
    "name-geheim-fern": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: GPS_UNTERWEGS, geheim: [200, 100], steps: kompassAn },
    "name-geheim-ohne-gps": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, geheim: [340, 170] },
    "name-geheim-mitglied": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1 }, geheim: [340, 170] },
    "admin-station-karte": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 }, geheim: [340, 170],
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=stations]" }, { wait: 300 }, { click: "[data-act=a-edit][data-id=s3]" }, { until: "#emap .leaflet-marker-icon" }, { wait: 1500 }] },
    "leitung-koffer": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 5 } },
    // Ausfallsicherheit (funkloch.py): Teamleitung steht an Station 2 bzw. an den Koffern
    "funkloch-station": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 1 }, gps: { lat: 50.104441, lng: 14.419553, acc: 8 }, steps: kompassAn },
    "funkloch-koffer": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 5 }, gps: { lat: 50.094775, lng: 14.415938, acc: 8 }, steps: kompassAn },
    "leitung-platz2": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 5 }, fertig: ["Adler", "Fuchs"] },
    "leitung-platz5": { welt: "running", view: "team", ls: IM_TEAM, fuchs: { solved: 5 }, fertig: ["Adler", "Eule", "Tiger", "Panda", "Fuchs"] },
    "leitung-beendet": { welt: "finished", view: "team", ls: IM_TEAM, fuchs: { solved: 4 } },
    "leitung-testmodus": { welt: "running", view: "team", ls: IM_TEAM, testMode: true, fuchs: { solved: 2 } },
    "mitglied-unterwegs": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1 } },
    "mitglied-raetsel": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1, checkedIn: true, failedAttempts: 1 } },
    // Rollen und Akku (29.10.2026). akku: Stand dieses Handys (null = iPhone, Safari gibt ihn nicht heraus), akkus: Stand der
    // anderen Handys [Prozent, lädt], leiterAkku: Handy der Leitung eines Teams, ohneHandy: Personen ohne eigene Anmeldung,
    // offline: Handys, die sich seit Minuten nicht melden. Tobias Neumann hat im Prüfstand immer kein eigenes Handy.
    "rolle-mitglied": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1 },
      akku: { level: 80, laedt: false } },
    "rolle-leitung": { welt: "running", view: "public", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") }, fuchs: { solved: 1 },
      akku: { level: 85, laedt: false } },
    "rolle-leitung-vorstart": { welt: "drawn", view: "public", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") }, akku: { level: 85, laedt: false } },
    "akku-leitung": { welt: "running", view: "team", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") }, fuchs: { solved: 1 },
      akku: { level: 60, laedt: false }, gps: GPS_UNTERWEGS, akkus: { "Jonas Keller": [81, false], "Julia Krüger": [52, false], "Emre Demir": [70, true] },
      offline: ["Lea Hoffmann"], steps: kompassAn },
    "akku-leitung-15": { welt: "running", view: "team", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") }, fuchs: { solved: 1 },
      akku: { level: 15, laedt: false }, gps: GPS_UNTERWEGS, akkus: { "Jonas Keller": [81, false], "Julia Krüger": [52, false] }, steps: kompassAn },
    // Notweg-Tablet: Handy eines Mitglieds (Jonas), das den Team-Code von Hand eintippt; Akku und Standort laufen trotzdem
    "rolle-notweg": { welt: "running", view: "team", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1 },
      akku: { level: 50, laedt: false }, gps: GPS_UNTERWEGS, steps: kompassAn },
    "akku-mitglied-knapp": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1 },
      akku: { level: 18, laedt: false }, akkus: { "Julia Krüger": [15, false], "Emre Demir": [60, false] } },
    "akku-leitung-knapp-mitglied": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 1 },
      akku: { level: 80, laedt: false }, akkus: { "Anna Berger": [14, false] } },
    "akku-laedt": { welt: "running", view: "team", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") }, fuchs: { solved: 1 },
      akku: { level: 15, laedt: true }, akkus: { "Jonas Keller": [12, true] } },
    "akku-iphone": { welt: "running", view: "team", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger") }, fuchs: { solved: 1 }, akku: null,
      gps: GPS_UNTERWEGS, akkus: { "Jonas Keller": [81, false], "Julia Krüger": [52, false] }, steps: kompassAn },
    "admin-akku": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 }, fertig: ["Adler"], settle: 3500,
      leiterAkku: { Fuchs: [18, false], Eule: [8, false], Tiger: [12, true], Panda: [64, false] }, ohneHandy: ["Emre Demir"],
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=live]" }, { wait: 300 }] },
    "mitglied-beendet": { welt: "finished", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, fuchs: { solved: 4 } },
    // Spiel beendet, Handy ohne Namen: nur Rangliste, keine Teamsuche, keine Hilfe-Knöpfe
    "fremd-beendet": { welt: "finished", view: "public", fuchs: { solved: 4 } },
    // Rückblick-Show (rueckblick.py): beendetes Spiel mit Fotos in Hoch- und Querformat, Delfin ganz ohne Check-in, ein fehlendes Foto,
    // ein Foto der Teststation (route "test", darf nie geladen werden)
    "rueckblick": { welt: "finished", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 }, selfie: {}, hochfotos: true,
      stand: { Delfin: [0, false, null] }, fehltFoto: ["Pinguin:3"], testfoto: true },
    "rueckblick-ohne-pin": { welt: "finished", view: "rueckblick", fuchs: { solved: 4 }, selfie: {} },
    "rueckblick-laeuft": { welt: "running", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 } },
    "rueckblick-test": { welt: "finished", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 }, selfie: {}, testMode: true },
    "rueckblick-probe": { welt: "finished", view: "rueckblick/probe" },
    "rueckblick-ohne-fotos": { welt: "finished", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 } },
    "rueckblick-station3-leer": { welt: "finished", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 }, selfie: {}, keinFoto: [3] },
    // Rückblick v2: echte GPS-Dichte (6.000 Punkte je Team, Bildrate) und ein Spiel, in dem niemand den Koffer öffnete (S17)
    "rueckblick-dicht": { welt: "finished", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 }, selfie: {}, hochfotos: true,
      stand: { Delfin: [0, false, null] }, dicht: 6000 },
    "rueckblick-niemand": { welt: "finished", view: "rueckblick", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 }, fertig: [] },
    "admin-beendet": { welt: "finished", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 4 }, selfie: {} },
    "admin-fotos-heute": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 3 }, selfie: {}, loeschDatum: "heute",
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=fotos]" }, { wait: 400 }] },
    // Bugjagd 03.11.2026 (bugjagd3.py): Leitung startet kalt in der Team-Ansicht (Fund 1); Start mit altem Löschdatum (Fund 7)
    "rolle-leitung-kalt": { welt: "running", view: "team", ls: { "sj.name": "Anna Berger", "sj.token": TOK("Anna Berger"), "sj.code": "FUCHS-4821" }, fuchs: { solved: 1 } },
    "admin-start-loeschdatum": { welt: "drawn", view: "admin", ss: { "sj.pin": "4711" }, selfie: {}, loeschDatum: "heute" },
    "admin-start-loeschdatum-spaet": { welt: "drawn", view: "admin", ss: { "sj.pin": "4711" }, selfie: {}, loeschDatum: "2099-01-01" },
    "admin-fotos-spaet": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 3 }, selfie: {}, loeschDatum: "2099-01-01",
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=fotos]" }, { wait: 400 }] },
    "admin-login": { welt: "running", view: "admin" },
    "admin-karte": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 }, fertig: ["Adler"], settle: 3500 },
    // Weiterentwicklung Task 7: Delfin ohne Standort (Standardstand), Igel mit 7 min altem GPS, Otter mit 2 Fehlversuchen (aus dem Standardstand)
    "admin-probleme": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 }, fertig: ["Adler"], settle: 3500 },
    "admin-teams": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=live]" }, { wait: 300 }] },
    "teststation": { welt: "running", view: "team", ls: IM_TEAM, testMode: true, teststation: true, fuchs: { solved: 0 } },
    "waechter-schlecht": { welt: "running", view: "team", testMode: true, teststation: true, gps: GPS_UNTERWEGS, steps: kompassAn,
      // Datum von heute (lokal, wie heute() im Spiel), sonst gilt der Vermerk als verfallen
      ls: Object.assign({ "sj.kompass": JSON.stringify({ vorbelastet: true, versuche: 0, datum: new Date().toDateString() }) }, IM_TEAM) },
    "waechter-versuche-2": { welt: "running", view: "team", testMode: true, teststation: true, gps: GPS_UNTERWEGS, steps: kompassAn,
      ls: Object.assign({ "sj.kompass": JSON.stringify({ vorbelastet: true, versuche: 2, datum: new Date().toDateString() }) }, IM_TEAM) },
    "teststation-koffer": { welt: "running", view: "team", ls: IM_TEAM, testMode: true, teststation: true, fuchs: { solved: 1 } },
    // Bugjagd 03.10.2026, Fund 16: im Testmodus zählt auch ein leeres Feld
    "testmodus-raetsel": { welt: "running", view: "team", ls: IM_TEAM, testMode: true, fuchs: { solved: 1, checkedIn: true } },
    "admin-testfotos": { welt: "running", view: "admin", testMode: true, teststation: true, testfoto: true, fuchs: { solved: 2 }, ss: { "sj.pin": "4711" },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=fotos]" }, { wait: 600 }] },
    "admin-teststation": { welt: "running", view: "admin", testMode: true, teststation: true, kompassFalsch: true, ss: { "sj.pin": "4711" } },
    "admin-auslosen-allein": { welt: "registration", view: "admin", testMode: true, ss: { "sj.pin": "4711" }, nurEine: true },
    "admin-stationen": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=stations]" }, { wait: 300 }] },
    // Nachtrag 32: ohne Platz lässt sich der Testmodus im laufenden Spiel einschalten (mit Platz nicht)
    "admin-stationen-ohne-platz": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 }, fertig: [],
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=settings]" }, { wait: 300 }] },
    "admin-teilnehmende": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=people]" }, { wait: 300 }] },
    "admin-loeschen": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=danger]" }, { wait: 300 },
        { click: ".btn[data-act=a-danger][data-key=people]" }, { wait: 400 }] },
    "admin-bereit": { welt: "drawn", view: "admin", ss: { "sj.pin": "4711" },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=teams]" }, { wait: 300 }] },
    // Startgruppen (startgruppen.py, SPIEL.md §28): gruppen = Anzahl, warten = Teams ohne „Los“ ("alle" oder Liste)
    "gruppen-bereit": { welt: "drawn", view: "admin", ss: { "sj.pin": "4711" }, gruppen: 3, steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=teams]" }, { wait: 300 }] },
    "gruppen-los": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, gruppen: 3, warten: ["Fuchs", "Igel", "Otter", "Panda", "Pinguin", "Tiger", "Wolf"], minuten: 12, stand: { Adler: [0, false, 0], Delfin: [0, false, 0], Einhorn: [0, false, 0], Eule: [1, false, 0], Flamingo: [1, true, 0] }, fertig: [] },
    "gruppen-unterwegs": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, gruppen: 3, fuchs: { solved: 2 }, stand: { Eule: [5, false, 0], Adler: [5, false, 0] }, fertig: [] },
    "gruppen-ende": { welt: "finished", view: "admin", ss: { "sj.pin": "4711" }, gruppen: 3, warten: ["Wolf"], fuchs: { solved: 4 } },
    "gruppen-leitung": { welt: "running", view: "team", ls: IM_TEAM, gruppen: 3, warten: ["Fuchs", "Wolf"], minuten: 3 },
    "gruppen-leitung-eins": { welt: "running", view: "team", ls: IM_TEAM, gruppen: 3, warten: "alle", minuten: 13 },
    "gruppen-leitung-vorher": { welt: "drawn", view: "team", ls: IM_TEAM, gruppen: 3 },
    "gruppen-mitglied": { welt: "running", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, gruppen: 3, warten: ["Fuchs", "Wolf"], minuten: 3 },
    "gruppen-mitglied-vorher": { welt: "drawn", view: "public", ls: { "sj.name": "Jonas Keller", "sj.token": TOK("Jonas Keller") }, gruppen: 3 },
    "admin-start-dialog": { welt: "drawn", view: "admin", ss: { "sj.pin": "4711" },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=teams]" }, { wait: 300 }, { click: ".akopf [data-act=a-start]" }, { wait: 400 }] },
    "admin-vollbild": { welt: "running", view: "admin", ss: { "sj.pin": "4711" }, fuchs: { solved: 1 }, settle: 3500,
      steps: [{ until: ".tabs" }, { wait: 2500 }, { click: "[data-act=a-full]" }, { wait: 800 }] },
    "admin-auslosen": { welt: "registration", view: "admin", ss: { "sj.pin": "4711" },
      steps: [{ until: ".tabs" }, { click: "[data-act=a-tab][data-tab=teams]" }, { wait: 300 }] }
  };
  window.__SZENARIEN = Object.keys(SZ);
  const C = SZ[SZ_NAME] || SZ["anmeldung-leer"];
  window.__SZENARIO = SZ[SZ_NAME] ? SZ_NAME : "anmeldung-leer (unbekannt: " + SZ_NAME + ")";

  /* ---------- Welt aufbauen ---------- */
  const WELT = { status: C.welt, background: "klassisch", testMode: !!C.testMode, prizeCount: 3, durationMin: 180 };
  // bugjagd4.py: ein zweites Leitungsgerät ändert den Spielstand, während hier ein Dialog offen steht
  window.__WELT = WELT;
  const elapsed = C.minuten || (C.welt === "finished" ? 185 : 72);   // Minuten seit dem Start
  WELT.startedAt = (C.welt === "running" || C.welt === "finished") ? NOW - elapsed * MIN : null;
  WELT.finishedAt = C.welt === "finished" ? WELT.startedAt + 182 * MIN : null;
  // Fortschritt der anderen Teams: [gelöst, gerade an der Station eingecheckt, Minuten ohne Meldung]
  const STAND_LAUF = { Adler: [5, false, 0], Eule: [4, false, 1], Tiger: [3, true, 0], Panda: [3, false, 1], Otter: [2, true, 0],
    Wolf: [2, false, 1], Pinguin: [2, false, 0], Einhorn: [2, false, 2], Flamingo: [1, true, 0], Igel: [1, false, 7], Delfin: [0, false, null], Fuchs: [1, false, 0] };
  const STAND_ENDE = { Adler: [5], Eule: [5], Tiger: [5], Otter: [5], Panda: [5], Wolf: [5], Pinguin: [5], Einhorn: [4, false, 3],
    Fuchs: [4, false, 2], Flamingo: [3, false, 5], Igel: [3, true, 4], Delfin: [2, false, null] };
  const fertig = C.fertig || (C.welt === "finished" ? ["Adler", "Eule", "Tiger", "Otter", "Panda", "Wolf", "Pinguin"] : ["Adler"]);
  const FU = Object.assign({ solved: 0, checkedIn: false, failedAttempts: 0, lockedUntil: null, pauses: 0, tipShown: false }, C.fuchs || {});
  const tEnde = WELT.finishedAt || NOW;
  const PKT = [START].concat(STATIONEN);

  WELT.startGroups = C.gruppen || 1; WELT.startGapMin = 10;
  window.__TEAMS = TEAMS;
  const verteilen = () => TEAMS.slice().sort((a, b) => a.name.localeCompare(b.name, "de")).forEach((t, i) => t.startGroup = Math.floor(i * WELT.startGroups / TEAMS.length) + 1);
  verteilen();
  const wartet = t => C.warten === "alle" || (C.warten || []).includes(t.name);
  TEAMS.forEach(t => {
    t.startedAt = !WELT.startedAt || wartet(t) ? null : WELT.startedAt + (t.startGroup - 1) * WELT.startGapMin * MIN;
  });
  // wie team_startzeit und startplan_basis in der Datenbank
  const startzeit = t => WELT.startGroups === 1 ? WELT.startedAt : t.startedAt;
  const planBasis = () => { const l = TEAMS.filter(t => t.startGroup === 1 && t.startedAt).map(t => t.startedAt); return l.length ? Math.min(...l) : TEAMS.some(t => t.startGroup === 1) ? null : WELT.startedAt; };

  TEAMS.forEach(t => {
    t.solved = 0; t.checkedIn = false; t.place = null; t.finishedAt = null; t.events = []; t.points = []; t.position = null; t.lastActivity = null;
    if (!WELT.startedAt || !startzeit(t)) return;
    const tab = C.welt === "finished" ? STAND_ENDE : STAND_LAUF;
    let [solved, anStation, lag] = (C.stand && C.stand[t.name]) || tab[t.name] || [0, false, 0];
    if (t.name === "Fuchs") { solved = FU.solved; anStation = FU.checkedIn; }
    const platz = fertig.indexOf(t.name) + 1;
    if (platz) { solved = 5; t.place = platz; t.finishedAt = WELT.startedAt + (C.welt === "finished" ? 95 + platz * 11 : 50 + platz * 3) * MIN;
      if (t.finishedAt > tEnde - 2 * MIN) t.finishedAt = tEnde - 2 * MIN; }
    t.solved = solved; t.checkedIn = anStation && solved < 5;
    // Abschnitte: gehen (Gewicht = Weg) und rätseln (feste Zeit), auf die verfügbare Zeit gestreckt
    const abschnitte = [];
    for (let i = 1; i <= solved; i++) { abschnitte.push({ typ: "gehen", von: PKT[i - 1], nach: PKT[i], w: dist(PKT[i - 1], PKT[i]) / 55 });
      abschnitte.push({ typ: "raten", bei: i, w: 5 + rnd() * 5 }); }
    if (platz) abschnitte.push({ typ: "gehen", von: PKT[5], nach: START, w: dist(PKT[5], START) / 55, ziel: true });
    else if (solved < 5) {
      if (anStation) { abschnitte.push({ typ: "gehen", von: PKT[solved], nach: PKT[solved + 1], w: dist(PKT[solved], PKT[solved + 1]) / 55 });
        abschnitte.push({ typ: "raten", bei: solved + 1, w: 3, offen: true }); }
      else abschnitte.push({ typ: "gehen", von: PKT[solved], nach: PKT[solved + 1], w: dist(PKT[solved], PKT[solved + 1]) / 55 * 0.6, teil: 0.6 });
    }
    const bis = platz ? t.finishedAt : tEnde - (lag || 0) * MIN - 20000;
    const von = WELT.startedAt + 2 * MIN;
    const summe = abschnitte.reduce((s, a) => s + a.w, 0) || 1;
    let zeit = von, letzter = START;
    const pts = t.points;
    const pushPt = (p, ms) => pts.push([+(p.lat + (rnd() - .5) * 0.00012).toFixed(6), +(p.lng + (rnd() - .5) * 0.00018).toFixed(6), Math.round(ms)]);
    abschnitte.forEach(a => {
      const dauer = a.w / summe * (bis - von);
      if (a.typ === "gehen") {
        const n = Math.max(3, Math.round(dauer / MIN));
        const teil = a.teil || 1;
        for (let j = 1; j <= n; j++) {
          const f = j / n * teil;
          letzter = { lat: a.von.lat + (a.nach.lat - a.von.lat) * f, lng: a.von.lng + (a.nach.lng - a.von.lng) * f };
          pushPt(letzter, zeit + dauer * j / n);
        }
      } else {
        t.events.push({ position: a.bei, checkedInAt: zeit, solvedAt: a.offen ? null : zeit + dauer });
        pushPt(letzter, zeit + dauer * .5);
        if (!a.offen) pushPt(letzter, zeit + dauer);
      }
      zeit += dauer;
    });
    const letztesEreignis = t.events.reduce((m, e) => Math.max(m, e.solvedAt || 0, e.checkedInAt || 0), 0);
    t.lastActivity = letztesEreignis || null;
    if (lag === null) pts.length = 0;   // hat nie einen Standort gemeldet (GPS nie freigegeben)
    if (pts.length) { const p = pts[pts.length - 1]; t.position = { lat: p[0], lng: p[1], accuracy: 9 + Math.round(rnd() * 14), updatedAt: p[2] };
      if (t.name === "Fuchs" && C.kompassFalsch) t.position.kompass = "unzuverlaessig"; }
  });
  // Delfin im laufenden Spiel: nie Standort gemeldet, aber schon an Station 1? Nein: noch unterwegs, ohne Aktivität.
  // Rückblick mit echter GPS-Dichte (C.dicht Punkte je Team, rueckblick.py Gruppe 13): zwischen den Punkten auffüllen,
  // mit 2 m Zittern, so wie ein Handy im Stand und beim Gehen meldet
  if (C.dicht) TEAMS.forEach(t => {
    const p = t.points; if (p.length < 2) return;
    const je = Math.max(1, Math.ceil(C.dicht / (p.length - 1))), neu = [];
    for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1];
      for (let j = 0; j < je; j++) { const f = j / je;
        neu.push([+(a[0] + (b[0] - a[0]) * f + (rnd() - .5) * 0.00004).toFixed(6), +(a[1] + (b[1] - a[1]) * f + (rnd() - .5) * 0.00006).toFixed(6),
          Math.round(a[2] + (b[2] - a[2]) * f)]); } }
    neu.push(p[p.length - 1]); t.points = neu;
  });

  const doneCount = () => TEAMS.filter(t => t.place).length;
  const members = t => t.members.slice();

  /* ---------- Rollen und Akku (29.10.2026) ---------- */
  // Stand je Person wie in der Datenbank: akku/laedt/at (nur bis 10 min Alter ausgegeben), verbunden = zuletzt gesehen < 2 min
  const OHNE_HANDY = new Set(["Tobias Neumann"].concat(C.ohneHandy || [])), OFFLINE = new Set(C.offline || []);
  const AKKUS = {};
  Object.entries(C.akkus || {}).forEach(([n, v]) => { AKKUS[n] = { akku: v[0], laedt: !!v[1], at: NOW }; });
  TEAMS.forEach(t => { const v = (C.leiterAkku || {})[t.name]; if (v) AKKUS[t.leaderName] = { akku: v[0], laedt: !!v[1], at: NOW }; });
  const akkuAlt = a => !a || jetzt() - a.at > 10 * MIN;
  const geraeteVon = t => t.members.slice().sort((a, b) => a.localeCompare(b, "de")).map(name => { const a = AKKUS[name], alt = akkuAlt(a);
    return { name, angemeldet: !OHNE_HANDY.has(name), verbunden: !OFFLINE.has(name) && !OHNE_HANDY.has(name), akku: alt ? null : a.akku, laedt: alt ? null : a.laedt }; });
  window.__AKKUS = AKKUS;   // Prüfungen setzen hier Stände anderer Handys: __AKKUS['Julia Krüger'] = { akku: 15, laedt: false, at: Date.now() }
  window.__MEMBER_ARGS = []; window.__REPORT_ARGS = [];

  /* ---------- Akku dieses Handys: navigator.getBattery wie in Chrome auf Android; ohne C.akku fehlt es wie in Safari ---------- */
  const BM = new EventTarget();
  // window.__akkuStart (per add_init_script): Stand beim Neuladen, wenn der Akku nicht wieder bei C.akku beginnen soll
  const AK0 = window.__akkuStart || C.akku;
  BM.level = AK0 ? AK0.level / 100 : 1; BM.charging = AK0 ? !!AK0.laedt : false;
  try { Object.defineProperty(navigator, "getBattery", { configurable: true, value: AK0 ? () => Promise.resolve(BM) : undefined }); } catch (e) { console.warn(e); }
  // __akku(level in Prozent, laedt): der Akku ändert sich, mit den Ereignissen levelchange und chargingchange
  window.__akku = (level, laedt) => {
    const lvl = BM.level, lad = BM.charging;
    BM.level = level / 100; if (laedt != null) BM.charging = !!laedt;
    if (BM.level !== lvl) BM.dispatchEvent(new Event("levelchange"));
    if (BM.charging !== lad) BM.dispatchEvent(new Event("chargingchange"));
  };

  /* ---------- Stationsname verschlüsselt (Nachtrag 26): C.geheim = [beginnt bei, klar ab] für alle Stationen ---------- */
  STATIONEN.forEach(s => { s.revealStartM = C.geheim ? C.geheim[0] : null; s.revealClearM = C.geheim ? C.geheim[1] : null; });

  /* ---------- Gruppenselfie (Nachtrag 25) ---------- */
  // gemaltes Gruppenfoto als JPEG, damit Album und Galerie ohne Kamera etwas zeigen
  function beispielFoto(ton, voll, hoch) {
    const c = document.createElement("canvas"); c.width = voll ? 640 : 160; c.height = voll ? 480 : 120;
    if (hoch) { const w = c.width; c.width = c.height; c.height = w; }   // Hochformat (Rückblick prüft beide Formate)
    const g = c.getContext("2d"), k = (hoch ? c.height : c.width) / 640;
    const v = g.createLinearGradient(0, 0, c.width, c.height); v.addColorStop(0, `hsl(${ton},45%,62%)`); v.addColorStop(1, `hsl(${ton + 40},50%,38%)`);
    g.fillStyle = v; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 6; i++) { const x = (90 + i * 92) * k, y = (250 + (i % 2) * 40) * k;
      g.fillStyle = `hsl(${30 + i * 8},55%,${70 - i * 3}%)`; g.beginPath(); g.arc(x, y, 46 * k, 0, 7); g.fill();
      g.fillStyle = `hsl(${ton + i * 50},40%,35%)`; g.fillRect(x - 60 * k, y + 50 * k, 120 * k, 200 * k); }
    return c.toDataURL("image/jpeg", .8).split(",")[1];
  }
  WELT.selfieOn = !!C.selfie; WELT.photosDeleteOn = C.selfie ? (C.loeschDatum === "heute" ? new Date().toLocaleDateString("sv") : C.loeschDatum || "2026-10-31") : null;
  const ohneFoto = (name, pos) => (C.keinFoto || []).includes(pos) || (C.fehltFoto || []).includes(name + ":" + pos);
  // C.selfie.offen: die zuletzt gelöste Station des Fuchs-Teams wartet noch auf ihr Foto
  const SELFIE_DA = {}, FOTOS = {};
  for (let i = 1; i <= FU.solved; i++) {
    const offen = C.selfie && C.selfie.offen && i === FU.solved;
    SELFIE_DA[i] = !offen;
    if (C.selfie && !offen && !ohneFoto("Fuchs", i)) FOTOS[i] = { foto: beispielFoto(i * 70, true), thumb: beispielFoto(i * 70, false), at: NOW - (FU.solved - i + 1) * 12 * MIN };
  }
  const ANDERE_FOTOS = [];
  if (C.selfie) TEAMS.forEach(t => { if (t !== FUCHS) for (let i = 1; i <= t.solved; i++) if (!ohneFoto(t.name, i)) ANDERE_FOTOS.push({ t, position: i, at: NOW - (t.solved - i + 1) * 9 * MIN }); });
  const fotoListe = () => Object.keys(FOTOS).map(p => ({ teamId: FUCHS.id, teamName: FUCHS.name, position: +p, stationName: STATIONEN[p - 1].name, takenAt: iso(FOTOS[p].at) }))
    .concat(ANDERE_FOTOS.map(f => ({ teamId: f.t.id, teamName: f.t.name, position: f.position, stationName: STATIONEN[f.position - 1].name, takenAt: iso(f.at) })))
    .concat(C.testfoto ? [{ teamId: FUCHS.id, teamName: FUCHS.name, position: 1, stationName: TESTSTATION.name, takenAt: iso(NOW - 5 * MIN), route: "test" }] : [])
    .map(f => Object.assign({ route: "echt" }, f))
    .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.position - b.position);
  function selfieFeld(t, f) {
    if (t !== FUCHS) return { on: WELT.selfieOn, pending: null, replaceable: null, deleteOn: WELT.photosDeleteOn, photos: [] };
    let pend = null;
    if (WELT.selfieOn) for (let i = 1; i <= f.solved; i++) if (!SELFIE_DA[i]) { pend = { position: i, name: STATIONEN[i - 1].name }; break; }
    return { on: WELT.selfieOn, pending: pend, replaceable: WELT.selfieOn && f.solved && !f.checkedIn ? f.solved : null, deleteOn: WELT.photosDeleteOn,
      photos: Object.keys(FOTOS).map(p => ({ position: +p, takenAt: iso(FOTOS[p].at) })) };
  }

  /* ---------- Antworten ---------- */
  function teamState(t) {
    const LISTE = WELT.testMode && C.teststation ? [TESTSTATION] : STATIONEN;
    const istFuchs = t === FUCHS;
    const f = istFuchs ? FU : { solved: t.solved, checkedIn: t.checkedIn, failedAttempts: 0, lockedUntil: null, pauses: 0, tipShown: false };
    const all = f.solved >= LISTE.length;
    const cur = all ? null : LISTE[f.solved];
    const sum = LISTE.slice(0, f.solved).reduce((s, x) => s + x.digit, 0);
    const los = startzeit(t), wartend = WELT.status === "running" && !los, running = WELT.status === "running" && !wartend;
    const gruppen = WELT.startGroups > 1;
    const place = t.place;
    return {
      team: { id: t.id, name: t.name, code: t.code, leaderName: t.leaderName, members: members(t) },
      background: WELT.background, status: wartend ? "drawn" : WELT.status, startedAt: iso(los), durationMin: WELT.durationMin,
      startGroup: gruppen ? t.startGroup : null, startPlan: gruppen && wartend && planBasis() ? iso(planBasis() + (t.startGroup - 1) * WELT.startGapMin * MIN) : null,
      endsAt: los ? iso(los + WELT.durationMin * MIN) : null,
      totalStations: LISTE.length, solvedCount: f.solved,
      digits: LISTE.map((s, i) => i < f.solved && (!WELT.selfieOn || !istFuchs || SELFIE_DA[i + 1]) ? s.digit : null),
      finalDigit: all && !selfieFeld(t, f).pending ? sum % 10 : null,
      selfie: selfieFeld(t, f),
      station: cur && running ? { position: cur.position, name: cur.name, locationHint: cur.locationHint, lat: cur.lat, lng: cur.lng,
        radiusM: cur.radiusM, revealStartM: cur.revealStartM, revealClearM: cur.revealClearM, numeric: /^[0-9]+( *[|] *[0-9]+)*$/.test(cur.answer.trim()), riddle: f.checkedIn ? cur.riddle : null,
        tipAvailable: !!cur.tip && !!f.checkedIn && (WELT.testMode || f.pauses >= 1), tip: f.tipShown ? cur.tip : null } : null,
      checkedIn: !!f.checkedIn && !all, failedAttempts: f.failedAttempts, lockedUntil: iso(f.lockedUntil), pauses: f.pauses,
      allSolved: all && !selfieFeld(t, f).pending, caseHint: CASE_HINT, place, prizeCount: WELT.prizeCount, prizesLeft: Math.max(WELT.prizeCount - doneCount(), 0),
      winnerTeamId: (TEAMS.find(x => x.place === 1) || {}).id || null, isWinner: !!place && place <= WELT.prizeCount, testMode: WELT.testMode,
      geraete: window.__ALTE_DB ? undefined : geraeteVon(t)
    };
  }
  function memberState(t, name) {
    const s = teamState(t); delete s.team.code; s.name = name;
    if (!window.__ALTE_DB) s.ichLeite = t.leaderName === name;
    return s;
  }
  const teamOf = p => TEAMS.find(t => t.id === p.teamId);
  const mitTeams = () => WELT.status !== "registration";
  function publicState() {
    const teams = mitTeams() ? TEAMS : [];
    const ranking = (WELT.startGroups > 1 ? [] : teams).map(t => ({ teamId: t.id, teamName: t.name, place: t.place, finishedAt: iso(t.finishedAt), solved: t.solved,
      lastSolvedAt: iso(t.events.reduce((m, e) => Math.max(m, e.solvedAt || 0), 0) || null), isWinner: !!t.place && t.place <= WELT.prizeCount }))
      .sort((a, b) => (a.place || 99) - (b.place || 99) || b.solved - a.solved || String(a.lastSolvedAt).localeCompare(String(b.lastSolvedAt)));
    return { background: WELT.background, selfieOn: WELT.selfieOn, photosDeleteOn: WELT.photosDeleteOn, status: WELT.status, startedAt: iso(WELT.startedAt), finishedAt: iso(WELT.finishedAt),
      winnerTeamId: (TEAMS.find(x => x.place === 1) || {}).id || null, prizeCount: WELT.prizeCount,
      participantCount: PERSONEN.length, stationCount: 5,
      teams: teams.map(t => ({ id: t.id, name: t.name, leaderName: t.leaderName, members: members(t) })), ranking };
  }
  // Vorfälle (23.12.2026): Codes zum Verbinden { code: { id, tok, benutzt } } und Sicherungen
  const HANDY = window.__HANDY = {}, SICHER = window.__SICHER = [];
  const sichern = (grund, auto) => { const T = mitTeams() ? TEAMS : [];
    SICHER.unshift({ id: SICHER.length + 1, at: iso(jetzt()), grund, auto: !!auto, status: WELT.status, personen: PERSONEN.length, teams: T.length, geloest: T.reduce((n, t) => n + t.solved, 0) }); };
  const sicherListe = () => ({ fotos: 0, liste: SICHER.slice() });
  function adminState() {
    const teams = mitTeams() ? TEAMS : [];
    return { background: WELT.background, status: WELT.status, startedAt: iso(WELT.startedAt), finishedAt: iso(WELT.finishedAt),
      durationMin: WELT.durationMin, endsAt: TEAMS.some(startzeit) ? iso(Math.max(...TEAMS.map(t => startzeit(t) || 0)) + WELT.durationMin * MIN) : null,
      startGroups: window.__ALTE_DB ? undefined : WELT.startGroups, startGapMin: window.__ALTE_DB ? undefined : WELT.startGapMin, startPlanBase: window.__ALTE_DB ? undefined : iso(planBasis()),
      caseHint: CASE_HINT, winnerTeamId: (TEAMS.find(x => x.place === 1) || {}).id || null, prizeCount: WELT.prizeCount, testMode: WELT.testMode,
      pinKurz: window.__ALTE_DB || window.__OHNE_VORFALL ? undefined : !!window.__PIN_KURZ,   // Migration 20261223120000
      participants: (C.nurEine ? PERSONEN.slice(0, 1) : PERSONEN).map(p => ({ id: p.id, name: p.name, teamId: mitTeams() ? p.teamId : null, teamName: mitTeams() ? teamOf(p).name : null,
        hatHandy: window.__ALTE_DB ? undefined : !OHNE_HANDY.has(p.name), codeBenutzt: (Object.values(HANDY).find(h => h.id === p.id) || {}).benutzt })),
      stations: STATIONEN.map(s => ({ id: s.id, position: s.position, name: s.name, lat: s.lat, lng: s.lng, radiusM: s.radiusM,
        locationHint: s.locationHint, riddle: s.riddle, answer: s.answer, digit: s.digit, tip: s.tip,
        revealStartM: s.revealStartM, revealClearM: s.revealClearM, route: "echt" })),
      testStation: TESTSTATION, route: WELT.testMode && C.teststation ? "test" : "echt",
      start: WELT.start || { name: "Mama Shelter Prague", lat: 50.102458, lng: 14.431681 },
      testStart: WELT.testStart || { name: "TSE Berlin, Grenzallee 4", lat: 52.4698774, lng: 13.4627621 },
      aktiveStationen: (WELT.testMode && C.teststation ? [TESTSTATION] : STATIONEN).map(s => ({ id: s.id, position: s.position, name: s.name, lat: s.lat, lng: s.lng, radiusM: s.radiusM })),
      caseCode: CASE_CODE, selfieOn: WELT.selfieOn, photosDeleteOn: WELT.photosDeleteOn, photoCount: fotoListe().length,
      teams: teams.map(t => ({ solvedAt: Object.fromEntries(t.events.filter(e => e.solvedAt).map(e => [e.position, iso(e.solvedAt)])), startGroup: window.__ALTE_DB ? undefined : t.startGroup, startedAt: window.__ALTE_DB ? undefined : iso(startzeit(t)), id: t.id, name: t.name, code: t.code, leaderId: t.leaderId, leaderName: t.leaderName,
        leaderAkku: !window.__ALTE_DB && AKKUS[t.leaderName] && !akkuAlt(AKKUS[t.leaderName]) ? { akku: AKKUS[t.leaderName].akku, laedt: AKKUS[t.leaderName].laedt, at: iso(AKKUS[t.leaderName].at) } : undefined,
        memberCount: t.members.length, members: members(t), solved: t.solved,
        currentPosition: t.solved < 5 ? t.solved + 1 : null,
        lastActivity: iso(t.lastActivity),
        // Umbau Weiterentwicklung: Fehlversuche und Pause an der aktuellen Station (Fuchs folgt dem Spielstand, Otter zeigt 2)
        failedAttempts: t.solved >= 5 ? 0 : t.name === "Fuchs" ? FU.failedAttempts : t.name === "Otter" ? 2 : 0,
        lockedUntil: t.solved < 5 && t.name === "Fuchs" ? iso(FU.lockedUntil) : null,
        // Nachtrag 21: Check-in an der aktuellen Station und letzte Lösung
        checkedInAt: iso((t.events.find(e => e.solvedAt == null && e.checkedInAt) || {}).checkedInAt || null),
        lastSolvedAt: iso(t.events.reduce((m, e) => Math.max(m, e.solvedAt || 0), 0) || null),
        position: t.position ? Object.assign({}, t.position, { updatedAt: iso(t.position.updatedAt) }) : null,
        place: t.place, finishedAt: iso(t.finishedAt) }))
    };
  }
  function adminTracks() {
    return { now: iso(Date.now()), status: WELT.status, startedAt: iso(WELT.startedAt), finishedAt: iso(WELT.finishedAt),
      winnerTeamId: (TEAMS.find(x => x.place === 1) || {}).id || null,
      teams: (mitTeams() ? TEAMS : []).map(t => ({ id: t.id, name: t.name, points: t.points, pointCount: t.points.length,
        stations: t.events.map(e => ({ position: e.position, checkedInAt: iso(e.checkedInAt), solvedAt: iso(e.solvedAt) })) })) };
  }
  // wie norm() in der Datenbank (Bugjagd 03.11.2026): NFC, ä/ö/ü zu ae/oe/ue, ß zu ss, übrige Zeichen ohne Akzent, nur a-z0-9
  const norm = s => String(s || "").normalize("NFC").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đ]/g, "d").replace(/[ł]/g, "l").replace(/[ø]/g, "o").replace(/[ı]/g, "i").replace(/[^a-z0-9]/g, "");
  window.__norm = norm;   // bugjagd3.py
  // Editierabstand wie name_abstand in der Datenbank
  const lev = (a, b) => { let v = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(n[j - 1] + 1, v[j] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); v = n; }
    return v[b.length]; };
  // angemeldete Namen (norm) mit ihrem Geräte-Schlüssel, für die wiederholbare Anmeldung
  const ANGEMELDET = {}, NEU = {};
  PERSONEN.forEach(p => { ANGEMELDET[norm(p.name)] = p.token; });
  const fehler = msg => { const e = new Error(msg); e.rpc = true; throw e; };
  let pinJetzt = "4711";
  const pin = a => { if (window.__PIN_ZU) fehler("Zu viele Fehlversuche mit der PIN aus diesem Netz. Bitte in 7 Minuten noch einmal versuchen, oder sofort über mobile Daten statt WLAN.");
    if (a.p_pin !== pinJetzt) fehler("Falsche PIN."); };
  // Notweg-Schlüssel (09.11.2026): gültige Schlüssel mit ihrem Team-Code; ein Test kann einen löschen (abgelaufen)
  const NOTWEG = window.__NOTWEG = { n: 0, gilt: {} };
  const fuchsByCode = code => { const t = TEAMS.find(x => x.code === String(code || "").trim().toUpperCase()); if (!t || !mitTeams()) fehler("Unbekannter Team-Code."); return t; };

  // W5 (03.11.2026): die acht Eingaben, die der Server nur noch mit dem Schlüssel der Teamleitung oder der Admin-PIN annimmt
  const EINGABEN = new Set(["check_in", "submit_answer", "reveal_tip", "submit_final", "team_selfie", "team_selfie_skip",
    "team_set_leader", "report_position"]);
  const RPC = {
    public_state: () => publicState(),
    team_state: a => teamState(fuchsByCode(a.p_code)),
    // __ALTE_DB: Datenbank ohne die Akku-Migration, member_state kennt nur p_token (PGRST202 bei p_akku)
    member_state: a => { window.__MEMBER_ARGS.push(a);
      if (window.__ALTE_DB && ("p_akku" in a || "p_laedt" in a)) fehler("Could not find the function public.member_state(p_akku, p_laedt, p_token) in the schema cache");
      const p = PERSONEN.find(x => x.token && x.token === a.p_token);
      if (!p && NEU[a.p_token]) return { name: NEU[a.p_token], team: null };   // eben angemeldet, noch ohne Team
      if (!p) fehler("Unbekanntes Gerät.");
      if (a.p_akku != null && a.p_akku >= 0 && a.p_akku <= 100) AKKUS[p.name] = { akku: a.p_akku, laedt: !!a.p_laedt, at: jetzt() };
      return mitTeams() ? memberState(teamOf(p), p.name) : { name: p.name, team: null }; },
    lookup_participant: a => {
      const q = norm(a.p_name); if (!q) return { found: false };
      const exakt = PERSONEN.find(p => norm(p.name) === q);
      // Nachtrag 20261015090000: über 60 Zeichen nur die genaue Suche
      const treffer = exakt ? [exakt] : q.length >= 3 && q.length <= 60 ? PERSONEN.filter(p => norm(p.name).includes(q)) : [];
      const woerter = n => n.split(/[\s-]+/).map(norm).filter(Boolean);
      if (treffer.length > 1) {
        const anfang = p => woerter(p.name).some(w => w.startsWith(q));
        const sortiert = treffer.slice().sort((x, y) => (anfang(y) - anfang(x)) || x.name.localeCompare(y.name));
        return { found: false, candidates: sortiert.slice(0, 8).map(p => p.name), more: treffer.length > 8 };
      }
      if (!treffer.length && q.length >= 3 && q.length <= 60) {
        const grenze = q.length >= 8 ? 2 : 1;
        const abstand = p => Math.min(lev(norm(p.name), q), lev(norm(p.name.split(/\s+/).reverse().join(" ")), q), ...woerter(p.name).map(w => lev(w, q)));
        const nah = PERSONEN.map(p => ({ p, d: abstand(p) })).filter(x => x.d <= grenze)
          .sort((x, y) => x.d - y.d || x.p.name.localeCompare(y.p.name)).slice(0, 5);
        if (nah.length) return { found: false, candidates: nah.map(x => x.p.name), more: false, fuzzy: true };
      }
      if (!treffer.length) return { found: false };
      const p = treffer[0], t = mitTeams() ? teamOf(p) : null;
      return { found: true, name: p.name, team: t ? { name: t.name, leaderName: t.leaderName, members: members(t) } : null };
    },
    leader_code: a => { const p = PERSONEN.find(x => x.token === a.p_token); if (!p || !mitTeams()) fehler("Unbekanntes Gerät.");
      const t = teamOf(p); if (t.leaderId !== p.id) fehler("Du leitest gerade kein Team."); return { code: t.code }; },
    // Nachtrag 32: mit p_token wiederholbar (gleicher Name, gleicher Schlüssel = Erfolg wie beim ersten Mal)
    register_participant: a => { const name = String(a.p_name || "").trim(); if (name.length < 2) fehler("Bitte den vollen Namen eintragen.");
      if (window.__ALTE_DB && "p_token" in a) fehler("Could not find the function public.register_participant(p_name, p_token) in the schema cache");
      const k = norm(name), da = ANGEMELDET[k];
      if (da && (!a.p_token || da !== a.p_token)) fehler("Diesen Namen gibt es schon. Warst du das selbst, bist du schon dabei. Sonst ergänze etwas, zum Beispiel einen zweiten Vornamen.");
      if (!da && PERSONEN.length + Object.keys(ANGEMELDET).length >= 200) fehler("Die Anmeldung ist voll. Melde dich bei der Spielleitung.");
      const token = a.p_token || "tok-neu"; ANGEMELDET[k] = token; NEU[token] = name; window.__REG = (window.__REG || []).concat([a]);
      return { name, token, count: Object.keys(ANGEMELDET).length }; },
    check_in: a => {
      const t = fuchsByCode(a.p_code), s = STATIONEN[FU.solved];
      if (!s) return { ok: false, message: "Alle Stationen sind gelöst.", state: teamState(t) };
      // schon eingecheckt (Wiederholung nach verlorener Antwort): gleiche Antwort, ohne die Entfernung neu zu prüfen
      if (FU.checkedIn) return { ok: true, message: WELT.testMode ? "Testmodus: eingecheckt ohne Entfernungsprüfung." : "Angekommen. Das Rätsel ist frei.", state: teamState(t) };
      const d = a.p_lat == null ? null : dist({ lat: a.p_lat, lng: a.p_lng }, s);
      if (!WELT.testMode && d > s.radiusM) return { ok: false, distance: Math.round(d), message: "Noch nicht am Ziel: " + Math.round(d) + " m entfernt.", state: teamState(t) };
      FU.checkedIn = true;
      return { ok: true, distance: d == null ? null : Math.round(d), message: WELT.testMode ? "Testmodus: eingecheckt ohne Entfernungsprüfung." : "Angekommen. Das Rätsel ist frei.", state: teamState(t) };
    },
    submit_answer: a => {
      // Datenbank ohne die Migration 20261016090000 kennt p_position nicht (PGRST202)
      if (window.__ALTE_DB && "p_position" in a) fehler("Could not find the function public.submit_answer(p_answer, p_code, p_position) in the schema cache");
      window.__ANTWORTEN = (window.__ANTWORTEN || []).concat([a]);
      const t = fuchsByCode(a.p_code), s = STATIONEN[FU.solved];
      const passt = st => WELT.testMode || st.answer.split("|").some(x => norm(x) && norm(x) === norm(a.p_answer));
      const ERFOLG = WELT.testMode ? "Testmodus: jede Antwort zählt. Eine Ziffer ist frei." : "Richtig. Eine Ziffer ist frei.";
      // Wiederholung nach dem Wechsel zur nächsten Station: nie gegen das nächste Rätsel prüfen
      if (a.p_position != null && (!s || s.position !== a.p_position)) {
        const fr = STATIONEN[a.p_position - 1], geloest = !!fr && a.p_position <= FU.solved;
        if (geloest && passt(fr)) return { ok: true, message: ERFOLG, state: teamState(t) };
        return { ok: false, message: geloest ? "Diese Station ist schon gelöst." : "Das Rätsel hat gewechselt. Lest es noch mal.", state: teamState(t) };
      }
      if (!s) return { ok: false, message: "Alle Stationen sind gelöst.", state: teamState(t) };
      if (!FU.checkedIn) return { ok: false, message: "Erst am Ort einchecken, dann gibt es das Rätsel.", state: teamState(t) };
      if (!WELT.testMode && FU.lockedUntil && FU.lockedUntil > jetzt())
        return { ok: false, message: "Denkpause: noch " + Math.ceil((FU.lockedUntil - jetzt()) / 1000) + " Sekunden.", state: teamState(t) };
      if (passt(s)) {
        FU.solved++; FU.checkedIn = false; FU.failedAttempts = 0; FU.lockedUntil = null; FU.pauses = 0; FU.tipShown = false; FU.lastWrong = null;
        return { ok: true, message: ERFOLG, state: teamState(t) };
      }
      // Nachtrag 32: leere Antwort zählt nicht als Fehlversuch
      if (!norm(a.p_answer)) return { ok: false, message: "Bitte gebt eine Antwort ein.", state: teamState(t) };
      const versuche = r => "Leider falsch. Noch " + r + (r === 1 ? " Versuch." : " Versuche.");
      // dieselbe falsche Antwort wie zuletzt zählt nicht noch einmal
      if (norm(a.p_answer) === FU.lastWrong) return { ok: false, message: versuche(FU.lockedUntil && FU.lockedUntil <= jetzt() ? 3 : 3 - FU.failedAttempts), state: teamState(t) };
      const n = FU.lockedUntil && FU.lockedUntil <= jetzt() ? 1 : FU.failedAttempts + 1;
      FU.lastWrong = norm(a.p_answer);
      if (n >= 3) { FU.failedAttempts = 0; FU.lockedUntil = jetzt() + 120000; FU.pauses++;
        return { ok: false, message: "Dreimal falsch. Zwei Minuten Denkpause für euer Team.", state: teamState(t) }; }
      FU.failedAttempts = n; FU.lockedUntil = null;
      return { ok: false, message: versuche(3 - n), state: teamState(t) };
    },
    reveal_tip: a => { const t = fuchsByCode(a.p_code); FU.tipShown = true; return { ok: true, state: teamState(t) }; },
    submit_final: a => { const t = fuchsByCode(a.p_code);
      if (t.place) return { ok: true, won: t.place <= 3, message: "Koffer offen.", state: teamState(t) };
      if (String(a.p_value).trim() !== CASE_CODE) return { ok: false, won: false, message: "Der Koffer bleibt zu. Prüft die letzte Ziffer.", state: teamState(t) };
      t.place = doneCount() + 1; t.finishedAt = Date.now();
      return { ok: true, won: t.place <= 3, message: "Koffer offen.", state: teamState(t) }; },
    // __ALTE_DB: Datenbank ohne Nachtrag 30, PostgREST findet keine Funktion mit p_kompass (PGRST202)
    report_position: a => { if (window.__ALTE_DB && ("p_kompass" in a)) fehler("Could not find the function public.report_position(p_acc, p_code, p_kompass, p_lat, p_lng) in the schema cache");
      window.__REPORT_ARGS.push(a);
      // Seit Review W1 schreibt report_position keinen Akku mehr (der Akku hängt am Gerät: member_state)
      window.__KOMPASS = a.p_kompass; window.__POSITION = [a.p_lat, a.p_lng]; return { ok: true }; },
    // Audit 25.10.: ein Ziel ohne Geräte-Schlüssel (hier Tobias Neumann) wird abgelehnt
    team_set_leader: a => { const t = fuchsByCode(a.p_code), n = String(a.p_name).trim();
      if (OHNE_HANDY.has(n)) fehler("Diese Person hat sich nicht selbst angemeldet und kann nicht eingeben.");
      if (!t.members.includes(n)) fehler("Diese Person gehört nicht zum Team.");
      window.__leitung(n); return teamState(t); },
    // Gruppenselfie (Nachtrag 25)
    team_selfie: a => { const t = fuchsByCode(a.p_code); if (C.fotoFehler) fehler("Das Foto ist zu groß.");
      FOTOS[a.p_position] = { foto: a.p_photo, thumb: a.p_thumb, at: Date.now() }; SELFIE_DA[a.p_position] = true; return teamState(t); },
    // Nach einem Wechsel der Leitung (20261224150000): über den Geräte-Schlüssel, ersetzt nie ein vorhandenes Foto
    team_selfie_nachreichen: a => { if (!a.p_token) fehler("Unbekanntes Gerät.");
      FOTOS[a.p_position] ??= { foto: a.p_photo, thumb: a.p_thumb, at: Date.now() }; SELFIE_DA[a.p_position] = true; return { ok: true }; },
    team_selfie_skip: a => { const t = fuchsByCode(a.p_code); SELFIE_DA[a.p_position] = true; return teamState(t); },
    team_photo: a => { const f = FOTOS[a.p_position]; return { data: f ? (a.p_full ? f.foto : f.thumb) : null }; },
    admin_save_station: a => { pin(a); const s = STATIONEN.concat([TESTSTATION]).find(x => x.id === a.p_id); window.__GESPEICHERT = a;
      Object.assign(s, { name: a.p_name, lat: a.p_lat, lng: a.p_lng, radiusM: a.p_radius, revealStartM: a.p_reveal_start, revealClearM: a.p_reveal_clear }); return adminState(); },
    admin_set_start: a => { pin(a); window.__START = a; WELT[a.p_route === "test" ? "testStart" : "start"] = { name: a.p_name, lat: a.p_lat, lng: a.p_lng }; return adminState(); },
    admin_photos: a => { pin(a); return fotoListe(); },
    admin_photo: a => { pin(a); window.__FOTO_ROUTE = (window.__FOTO_ROUTE || []).concat([a.p_route || "echt"]); const t = TEAMS.find(x => x.id === a.p_team);
      (window.__FOTO_ARGS = window.__FOTO_ARGS || []).push({ n: t.name, p: a.p_position, full: !!a.p_full });
      if (window.__fotoFehler && window.__fotoFehler(a, t)) fehler("Foto nicht erreichbar.");
      // bugjagd3.py: inzwischen gelöscht, die Datenbank liefert data null (Bugjagd 03.11.2026, Fund 2)
      if (window.__fotoNull && window.__fotoNull(a, t)) return { data: null };
      return { data: beispielFoto(t.name.length * 40 + a.p_position * 25, a.p_full, C.hochfotos && (t.name.length + a.p_position) % 3 === 0) }; },
    admin_set_selfie: a => { pin(a);
      // Audit 25.10.: Löschdatum heute oder früher abgelehnt; das schon gespeicherte Datum nochmal senden geht nur beim Ausschalten
      if (a.p_delete_on && a.p_delete_on <= new Date().toLocaleDateString("sv") && (a.p_on || a.p_delete_on !== WELT.photosDeleteOn)) fehler("Das Löschdatum muss nach heute liegen.");
      WELT.selfieOn = !!a.p_on; WELT.photosDeleteOn = a.p_delete_on || null; return adminState(); },
    admin_delete_photos: a => { pin(a); ANDERE_FOTOS.length = 0; Object.keys(FOTOS).forEach(k => delete FOTOS[k]); return adminState(); },
    admin_state: a => { pin(a); return adminState(); },
    // Vorfälle (23.12.2026)
    admin_phone_code: a => { pin(a); const p = PERSONEN.find(x => x.id === a.p_participant); Object.keys(HANDY).forEach(c => { if (HANDY[c].id === p.id) delete HANDY[c]; });
      const code = String(123456789012 + (window.__CODES = (window.__CODES || 0) + 1)); HANDY[code] = { id: p.id, tok: null, benutzt: false };
      return { code, id: p.id, name: p.name, giltBis: iso(jetzt() + 30 * MIN) }; },
    connect_phone: a => { (window.__CONNECT = window.__CONNECT || []).push(a); const h = HANDY[String(a.p_code).replace(/[^0-9]/g, "")];
      if (!h || (h.benutzt && h.tok !== a.p_token)) fehler("Dieser Code gilt nicht mehr. Lass dir von der Spielleitung einen neuen geben.");
      const p = PERSONEN.find(x => x.id === h.id); h.benutzt = true; h.tok = p.token = a.p_token; ANGEMELDET[norm(p.name)] = p.token;
      return { name: p.name, token: p.token, team: mitTeams() ? teamOf(p).name : null }; },
    admin_set_times: a => { pin(a); window.__ZEITEN = a; const t = TEAMS.find(x => x.id === a.p_team);
      if (window.__ZEIT_FEHLER) fehler(window.__ZEIT_FEHLER);
      if (a.p_start) t.startedAt = Date.parse(a.p_start);
      Object.entries(a.p_solved || {}).forEach(([n, ts]) => { let e = t.events.find(x => x.position === Number(n)); if (!e) t.events.push(e = { position: Number(n), checkedInAt: Date.parse(ts) }); e.solvedAt = Date.parse(ts); });
      t.solved = t.events.filter(e => e.solvedAt).length; sichern("vor dem Ändern von Zeiten"); return adminState(); },
    admin_backups: a => { pin(a); return sicherListe(); },
    admin_backup_now: a => { pin(a); sichern("von Hand"); return sicherListe(); },
    admin_backup_file: a => { pin(a); return { projekt: "stadtjagd", version: 1, erstellt: iso(jetzt()), teams: [] }; },
    admin_restore: a => { pin(a); window.__RESTORE = a; sichern("vor dem Wiederherstellen"); return adminState(); },
    admin_restore_file: a => { pin(a); window.__RESTORE = a; sichern("vor dem Wiederherstellen"); return adminState(); },
    admin_backups_delete: a => { pin(a); SICHER.length = 0; return sicherListe(); },
    admin_set_pin: a => { pin(a); pinJetzt = a.p_new; window.__PIN_KURZ = false; return adminState(); },
    admin_notweg: a => { pin(a); const t = fuchsByCode(a.p_code), token = "nw-mock-" + t.code + "-" + (++NOTWEG.n);
      NOTWEG.gilt[token] = t.code; return { token, team: t.name, giltBis: new Date(Date.now() + 12 * 3600e3).toISOString() }; },
    notweg_ende: a => { delete NOTWEG.gilt[a.p_token]; return null; },
    // Nachtrag 32, Audit 25.10.: mit Plätzen in keinem Zustand umschalten, weder aus noch an
    admin_set_test_mode: a => { pin(a);
      if (!!a.p_on !== WELT.testMode && TEAMS.some(t => t.place))
        fehler(a.p_on ? "Es gibt schon Plätze. Den Testmodus jetzt einzuschalten würde die Rangliste durcheinanderbringen."
          : "Im Testlauf gibt es schon Plätze. Erst im Reiter Daten löschen „Fortschritt zurücksetzen“, dann den Testmodus ausschalten.");
      WELT.testMode = !!a.p_on; return adminState(); },
    admin_tracks: a => { pin(a); return adminTracks(); },
    admin_delete_test_participants: a => { pin(a); return { deleted: 0, state: adminState() }; },
    admin_add_participants: a => { pin(a); return { added: 0, duplicates: 0, invalid: 0, state: adminState() }; },
    admin_unlock_station: a => { pin(a); window.__UNLOCK = a; return adminState(); },
    admin_set_start_groups: a => { pin(a); if (a.p_groups !== WELT.startGroups) { WELT.startGroups = a.p_groups; verteilen(); } WELT.startGapMin = a.p_gap_min; return adminState(); },
    admin_set_team_group: a => { pin(a); const t = TEAMS.find(x => x.id === a.p_team); if (t.startedAt) fehler(`Team ${t.name} ist schon unterwegs.`); t.startGroup = a.p_group; return adminState(); },
    admin_team_start: a => { pin(a); const t = TEAMS.find(x => x.id === a.p_team); t.startedAt = t.startedAt || Date.now(); return adminState(); },
    admin_team_start_zurueck: a => { pin(a); const t = TEAMS.find(x => x.id === a.p_team); t.startedAt = null; t.position = null; return adminState(); },
    admin_start: a => { pin(a); if (WELT.startGroups > 1) { WELT.status = "running"; WELT.startedAt = Date.now(); } return { state: adminState() }; },
    // Fernbedienung der Rückblick-Show (Nachtrag 37), wie die Migration 20261017090000: eine Zeile im Speicher der Seite.
    // fernbedienung.py setzt __rbEcht, dann gehen rb_* ans Netz und page.route teilt den Zustand mit der Handy-Seite.
    rb_befehl: a => { pin(a); if (!["weiter", "zurueck", "pause", "schwarz", "start", "ende"].includes(a.p_befehl)) fehler("Unbekannter Befehl.");
      if (RBD.um && RBD.um > Date.now() - 250) return { ok: false, nr: RBD.nr };
      RBD.nr++; RBD.befehl = a.p_befehl; RBD.um = Date.now(); return { ok: true, nr: RBD.nr }; },
    rb_poll: a => { pin(a); if (a.p_seit == null || RBD.nr < a.p_seit) return { nr: RBD.nr, befehl: null }; if (RBD.nr === a.p_seit) return null;
      return { nr: RBD.nr, befehl: RBD.um && RBD.um >= Date.now() - 30000 ? RBD.befehl : null }; },
    rb_status_setzen: a => { pin(a); if (!a.p_status || typeof a.p_status !== "object" || Array.isArray(a.p_status)) fehler("Der Status fehlt.");
      RBD.status = a.p_status; RBD.statusUm = Date.now(); return { ok: true, handy_alter_s: RBD.handyUm ? (Date.now() - RBD.handyUm) / 1000 : null }; },
    rb_status_holen: a => { pin(a); RBD.handyUm = Date.now(); return { status: RBD.status, alter_s: RBD.statusUm ? (Date.now() - RBD.statusUm) / 1000 : null }; },
    rb_ende: a => { pin(a); Object.assign(RBD, { befehl: null, um: null, status: null, statusUm: null, handyUm: null }); return { ok: true }; }
  };
  const RBD = window.__RBD = { nr: 0, befehl: null, um: null, status: null, statusUm: null, handyUm: null };

  /* ---------- fetch abfangen ---------- */
  const echtFetch = window.fetch.bind(window);
  const LOG = window.__RPC_LOG = [];
  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || String(input);
    const m = url.match(/\/rest\/v1\/rpc\/([A-Za-z0-9_]+)/);
    // fernbedienung.py: die Fernbedienung geht ans "Netz", dort beantwortet page.route sie (nie die Live-Datenbank)
    if (m && m[1].startsWith("rb_") && window.__rbEcht) return echtFetch(input, init);
    if (/supabase\.co/i.test(url)) throw new TypeError("Prüfstand: Anfragen an die Live-Datenbank sind gesperrt.");
    if (!m) return echtFetch(input, init);
    let args = {};
    try { args = init && init.body ? JSON.parse(init.body) : {}; } catch { }
    await new Promise(r => setTimeout(r, 40));
    const fn = m[1];
    if (window.__funkloch === true || (window.__funkloch === "nur-foto" && fn === "team_selfie")) throw new TypeError("Prüfstand: Funkloch");
    // __netz (Ausfallsicherheit): "weg" Anfrage kommt nie an; "antwort-weg" der Server führt sie aus, die Antwort geht
    // verloren; "503" der Server ist weg (HTTP 503, HTML); "html" statt JSON kommt eine Seite (etwa ein WLAN-Portal)
    const netz = window.__netz;
    if (netz === "weg") throw new TypeError("Prüfstand: Funkloch");
    if (netz === "503") return new Response("<html><body>503 Service Unavailable</body></html>", { status: 503, headers: { "Content-Type": "text/html" } });
    if (netz === "html") return new Response("<!DOCTYPE html><title>Anmelden</title>", { status: 200, headers: { "Content-Type": "text/html" } });
    // Die Fernbedienung fragt laufend ab; __RPC_LOG zählt nur, was Seite und Show an Daten holen (__RB_LOG: die Fernbedienung)
    if (fn.startsWith("rb_")) (window.__RB_LOG = window.__RB_LOG || []).push(fn); else LOG.push(fn);
    // __haengt: Verbindung steht, aber es kommt keine Antwort (nur ein Abbruch über das Signal beendet die Anfrage)
    const passt = w => w === true || (Array.isArray(w) && w.includes(fn));
    if (passt(window.__haengt)) await new Promise((_, nein) => { const s = init && init.signal;
      if (s) s.addEventListener("abort", () => nein(new DOMException("Abgebrochen", "AbortError"))); });
    const antwort = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    // __rbFehlt: Datenbank ohne die Migration 20261017090000 (PostgREST PGRST202)
    if (fn.startsWith("rb_") && window.__rbFehlt) return antwort(404, { code: "PGRST202", message: "Could not find the function public." + fn + " in the schema cache" });
    // __weg: nur diese Aufrufe scheitern wie im Funkloch. __halten: diese Aufrufe werden beantwortet (Stand zum Sendezeitpunkt),
    // die Antwort kommt aber erst nach window.__freigeben()
    if (passt(window.__weg)) throw new TypeError("Prüfstand: Funkloch");
    if ((window.__ALTE_DB || window.__OHNE_VORFALL) && /^(admin_(phone_code|set_times|backup.*|restore.*)|connect_phone)$/.test(fn))
      return antwort(404, { code: "PGRST202", message: "Could not find the function public." + fn + " in the schema cache" });
    if (fn === "team_selfie_nachreichen" && (window.__ALTE_DB || window.__OHNE_NACHREICHEN))
      return antwort(404, { code: "PGRST202", message: "Could not find the function public." + fn + " in the schema cache" });
    // Datenbank ohne die Migration des Notweg-Schlüssels (__OHNE_NOTWEG), oder ganz ohne W5
    if ((fn === "admin_notweg" || fn === "notweg_ende") && (window.__OHNE_NOTWEG || window.__OHNE_W5 || window.__ALTE_DB))
      return antwort(404, { code: "PGRST202", message: "Could not find the function public." + fn + " in the schema cache" });
    try {
      // W5: __EINGABE_ARGS sammelt die Argumente der Eingaben. __ALTE_DB oder __OHNE_W5: Datenbank ohne die Migration
      // (PGRST202 bei p_token oder p_pin). __W5: prüfen wie der Server (Schlüssel der Leitung, sonst PIN, sonst abgelehnt);
      // nur auf Wunsch, weil viele Szenarien eine Leitung mit Team-Code ohne Schlüssel zeigen (IM_TEAM)
      if (EINGABEN.has(fn)) {
        (window.__EINGABE_ARGS = window.__EINGABE_ARGS || []).push(Object.assign({ fn }, args));
        if ((window.__ALTE_DB || window.__OHNE_W5) && ("p_token" in args || "p_pin" in args))
          return antwort(404, { code: "PGRST202", message: "Could not find the function public." + fn + " in the schema cache" });
        if (window.__W5) {
          const t = fuchsByCode(args.p_code), l = person(t.leaderName), leitet = !!(args.p_token && l && args.p_token === l.token)
            || !!(args.p_token && !window.__OHNE_NOTWEG && NOTWEG.gilt[args.p_token] === t.code);
          if (!leitet && !String(args.p_pin || "").trim()) fehler(String(args.p_token || "").startsWith("nw-")
            ? "Der Notweg-Schlüssel gilt nicht mehr. Bitte die Admin-PIN noch einmal eingeben."
            : "Eingeben kann nur die Teamleitung auf ihrem eigenen Handy. Wenn du die Leitung bist: App neu laden.");
          if (!leitet) pin(args);
        }
      }
      // unbekannte Admin-Aufrufe: nichts tun, Stand zurückgeben
      const h = RPC[fn] || (fn.startsWith("admin_") ? (a => { pin(a); return adminState(); }) : null);
      if (!h) return antwort(404, { message: "Prüfstand kennt " + fn + " nicht." });
      const daten = h(args);
      if (passt(window.__halten)) await new Promise(r => (window.__tore = window.__tore || []).push(r));
      // __verlieren: der Server hat es getan, die Antwort geht aber im Funkloch verloren
      if (passt(window.__verlieren) || netz === "antwort-weg") throw Object.assign(new TypeError("Prüfstand: Antwort verloren"), { verloren: true });
      return antwort(200, daten);
    } catch (e) {
      if (e.verloren) throw e;
      return antwort(400, { message: e.message });
    }
  };

  window.__freigeben = () => { const t = window.__tore || []; window.__tore = []; t.forEach(r => r()); };
  // __leitung(name): die Spielleitung wechselt die Leitung von Team Fuchs (wie admin_set_leader)
  window.__leitung = name => { FUCHS.leaderName = name; FUCHS.leaderId = person(name).id; };

  /* ---------- Speicher und Ansicht vorbelegen ---------- */
  // __behalten (offline.py, per add_init_script): Neuladen wie auf dem Handy, Speicher und Adresse bleiben
  if (!window.__behalten) try {
    // sj.thema (hell/dunkel) ist kein Spielstand und bleibt stehen
    Object.keys(localStorage).filter(k => k.startsWith("sj.") && k !== "sj.thema").forEach(k => localStorage.removeItem(k));
    Object.keys(sessionStorage).filter(k => k.startsWith("sj.")).forEach(k => sessionStorage.removeItem(k));
    const ls = Object.assign({}, C.ls || {});
    if (C.kalHeute !== false) ls["sj.kal"] = new Date().toDateString();   // Einmessen heute schon erledigt
    Object.entries(ls).forEach(([k, v]) => localStorage.setItem(k, v));
    Object.entries(C.ss || {}).forEach(([k, v]) => sessionStorage.setItem(k, v));
  } catch (e) { console.warn("Prüfstand: Speicher gesperrt", e); }
  // Startbild beim ersten Öffnen: gilt als gesehen, sonst läge es über jeder Prüfung; &intro=1 zeigt es (intro.py)
  if (!P.has("intro")) try { if (!localStorage.getItem("sj.intro")) localStorage.setItem("sj.intro", "1"); } catch { }
  // die Auslosung als Enthüllung (SPIEL.md §27) gilt als gesehen, sonst läge ihre Bühne über jedem Szenario vor dem Start
  if (!P.has("auslosung")) try { if (!localStorage.getItem("sj.auslosung")) localStorage.setItem("sj.auslosung", JSON.stringify({ id: "t-fuchs", name: "Fuchs", leute: FUCHS_MITGLIEDER })); } catch { }
  if (!window.__behalten) history.replaceState(null, "", location.pathname + location.search + "#/" + (C.view || "public"));

  /* ---------- Standort ---------- */
  const GPS = C.gps ? Object.assign({}, C.gps) : null;
  const geoHoerer = [], geoFehler = [];
  // Fehler der Standortbeobachtung von außen auslösen (1 abgelehnt, 2 nicht verfügbar, 3 Zeitüberschreitung)
  window.__gpsFehler = code => geoFehler.forEach(f => f({ code, message: "" }));
  window.__gps = (lat, lng, acc) => { Object.assign(GPS, { lat, lng, acc: acc || GPS.acc }); geoHoerer.forEach(ok => ok(posObj())); };
  const posObj = () => ({ coords: { latitude: GPS.lat, longitude: GPS.lng, accuracy: GPS.acc, altitude: null, altitudeAccuracy: null,
    heading: null, speed: null }, timestamp: Date.now() });
  const geo = {
    getCurrentPosition(ok, err) { setTimeout(() => GPS ? ok(posObj()) : err && err({ code: 3, message: "Zeitüberschreitung" }), 250); },
    watchPosition(ok, err) { const id = Math.floor(rnd() * 1e6) + 1; geoHoerer.push(ok); if (err) geoFehler.push(err); if (GPS) setTimeout(() => ok(posObj()), 150); return id; },
    clearWatch() { }
  };
  try { Object.defineProperty(navigator, "geolocation", { configurable: true, get: () => geo }); } catch (e) { console.warn(e); }

  /* ---------- Kompass: echte Ereignisse abfangen, eigene zustellen ---------- */
  const orientHandler = [], motionHandler = [];
  const addOrig = window.addEventListener;
  window.addEventListener = function (type, fn, opt) {
    if (/^deviceorientation/.test(type)) { orientHandler.push({ type, fn }); return; }
    if (type === "devicemotion") { motionHandler.push({ type, fn }); return; }
    return addOrig.call(this, type, fn, opt);
  };
  const zustellen = props => {
    const e = Object.assign({ timeStamp: performance.now(), alpha: null, beta: null, gamma: null, absolute: false }, props);
    const typ = orientHandler.some(h => h.type === "deviceorientationabsolute") ? "deviceorientationabsolute" : "deviceorientation";
    orientHandler.filter(h => h.type === typ).forEach(h => { try { h.fn(e); } catch (x) { console.error(x); } });
  };
  // alpha 63: Blickrichtung 297°, der Pfeil zeigt dann schräg nach links oben zur Station 2
  const ORIENT = {
    gut: () => ({ alpha: 63, beta: 35, gamma: 0, absolute: true }),
    // iOS-Art: Richtung mit schlechter Genauigkeit
    ungenau: () => ({ alpha: 63, beta: 35, gamma: 0, absolute: false, webkitCompassHeading: 297, webkitCompassAccuracy: 42 })
  };

  window.__orient = name => zustellen(ORIENT[name]());   // für Prüfungen von außen (Playwright)
  window.__zustellen = zustellen;
  // Gyroskop: Drehrate in °/s um die Senkrechte, flach liegend (oben = z); gamma = Drehung um z, gegen den Uhrzeigersinn positiv
  window.__motion = r => motionHandler.forEach(h => { try { h.fn({ rotationRate: { alpha: 0, beta: 0, gamma: -r },
    accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 }, timeStamp: performance.now() }); } catch (x) { console.error(x); } });

  /* ---------- Schritte nach dem Laden ---------- */
  const warte = ms => new Promise(r => setTimeout(r, ms));
  async function bis(pruef, max = 8000) { const t0 = Date.now(); while (!pruef()) { if (Date.now() - t0 > max) return false; await warte(50); } return true; }
  async function lauf() {
    const app = () => document.getElementById("app");
    await bis(() => document.getElementById("rueckblick") || (app() && app().children.length && !/Lade …/.test(app().textContent)));
    await warte(250);
    for (const s of C.steps || []) {
      try {
        if (s.wait) await warte(s.wait);
        else if (s.until) { if (!await bis(() => document.querySelector(s.until))) console.warn("Prüfstand: nicht gefunden", s.until); }
        else if (s.fill) { const el = document.querySelector(s.fill[0]); if (el) { el.value = s.fill[1]; el.dispatchEvent(new Event("input", { bubbles: true })); } }
        else if (s.click) { const el = document.querySelector(s.click); if (el) el.click(); else console.warn("Prüfstand: kein Knopf", s.click); }
        else if (s.orient) { for (let i = 0; i < 4; i++) { zustellen(ORIENT[s.orient]()); await warte(60); } }
        else if (s.schwenken) {
          const t0 = performance.now(); let i = 0;
          while (performance.now() - t0 < s.schwenken) { i++; zustellen({ alpha: 63 + (i % 2 ? 6 : -6), beta: 35 + (i % 2 ? 22 : -22), gamma: i % 2 ? 15 : -15, absolute: true }); await warte(50); }
        }
      } catch (e) { console.error("Prüfstand-Schritt", s, e); }
    }
    await warte(C.settle || 600);
    window.__fertig = true;
  }
  window.addEventListener("DOMContentLoaded", () => { lauf(); });
})();
