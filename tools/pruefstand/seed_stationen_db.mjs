// supabase/seed-stationen-prag.sql darf eingetragene Rätsel nie überschreiben. Eigene leere Datenbank (PGlite, Node):
// braucht keinen Zugang und kein Chrome, läuft auch unter Windows in Sekunden.
//   npm i --prefix <ordner> @electric-sql/pglite
//   node tools/pruefstand/seed_stationen_db.mjs <ordner>/node_modules/@electric-sql/pglite/dist/index.js
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const { PGlite } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."), lies = p => readFileSync(path.join(repo, p), "utf8");
const SEED = lies("supabase/seed-stationen-prag.sql");
const BEISPIELE = /insert into stations\(position[\s\S]*?;/.exec(lies("supabase/migrations/20260918120000_init.sql"))[0].replace("into stations(", "into stations_alle(");
const NAMEN = ["Planetarium Prag", "Rudolfstollen", "Wasserturm Letná", "Aussicht Letná, ehemalige Bergstation", "Metronom"];

let gut = 0; const fehler = [];
const ok = (b, text, ist) => { if (b) { gut++; console.log("  ok    " + text); } else { fehler.push(text); console.log("  FEHLT " + text + (ist === undefined ? "" : ": " + JSON.stringify(ist))); } };

const db = new PGlite();
await db.exec("create role anon; create role authenticated;" + lies("supabase/schema/tabellen/stations_alle.sql"));
const zeilen = async () => (await db.query("select * from stations_alle order by route, position")).rows;
// Setzt die Ausgangslage, spielt den Seed ein und gibt die Zeilen davor und danach zurück
async function lauf(aufbau) {
  await db.exec("truncate stations_alle; insert into stations_alle (route, position, name, riddle, answer) values ('test', 1, 'Teststation', 'Rätsel folgt', '');");
  await db.exec(aufbau);
  const vor = await zeilen(); await db.exec(SEED);
  return { vor, nach: await zeilen() };
}
const echt = z => z.filter(x => x.route === "echt"), gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const gesetzt = z => gleich(echt(z).map(x => x.name), NAMEN) && echt(z).every(x => x.lat && x.lng && x.answer === "" && x.riddle === "Rätsel folgt" && x.location_hint === "Ortshinweis folgt");

let r = await lauf(BEISPIELE);
ok(gesetzt(r.nach), "frische Datenbank mit den Beispielrätseln der Init-Migration: alle fünf Orte gesetzt", echt(r.nach).map(x => [x.name, x.riddle]));
ok(gleich(r.vor.filter(x => x.route === "test"), r.nach.filter(x => x.route === "test")), "Teststation bleibt unberührt");
const NEU = "insert into stations_alle (position, name) select n, 'Station ' || n from generate_series(1, 5) n;";
r = await lauf(NEU);
ok(gesetzt(r.nach), "leere Stationen: alle fünf Orte gesetzt");
r = await lauf(NEU + SEED);
ok(gesetzt(r.nach) && gleich(r.vor, r.nach), "zweimal eingespielt: nichts ändert sich");

const VOLL = "update stations_alle set location_hint = 'Hinweis ' || position, riddle = 'Frage ' || position, answer = 'Antwort', tip = 'Tipp', lat = 50, digit = 8 where route = 'echt';";
r = await lauf(NEU + SEED + VOLL);
ok(gleich(r.vor, r.nach), "eingetragene Rätsel bleiben ganz, auch verschobene Koordinaten und Ziffern");
for (const [feld, wert] of [["location_hint", "Am Tor"], ["riddle", "Welche Zahl?"], ["answer", "42"], ["tip", "Schaut hoch"]]) {
  r = await lauf(NEU + SEED + `update stations_alle set ${feld} = '${wert}', lat = 50 where route = 'echt' and position = 4;`);
  ok(gleich(r.vor, r.nach), `nur ${feld} eingetragen: Station bleibt`);
}
r = await lauf(BEISPIELE + "update stations_alle set riddle = 'Welche Zahl?', answer = '42' where route = 'echt' and position = 2;");
ok(echt(r.nach)[1].riddle === "Welche Zahl?" && echt(r.nach)[1].name === "Stadtbibliothek" && echt(r.nach)[0].name === NAMEN[0], "gemischt: nur die Platzhalter werden ersetzt");

console.log(`\n${gut} ok, ${fehler.length} fehlen`);
process.exit(fehler.length ? 1 : 0);
