// Randfälle fürs Event an der Datenbank (23.12.2026), in einer eigenen leeren Datenbank (PGlite). Die echte bleibt unberührt.
//   node tools/pruefstand/randfaelle_db.mjs <ordner>/node_modules/@electric-sql/pglite/dist/index.js
// Druckt je Fall BEFUND (so verhält es sich heute) statt ok/FEHLT: das Skript stellt nach, es urteilt nicht.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const hier = path.dirname(fileURLToPath(import.meta.url)), MIG = path.join(hier, "..", "..", "supabase", "migrations");
const { PGlite } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db = new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated;");
for (const f of fs.readdirSync(MIG).filter(f => f.endsWith(".sql")).sort()) await db.exec(fs.readFileSync(path.join(MIG, f), "utf8"));
const q = async (s, p) => (await db.query(s, p)).rows;
const eins = async (s, p) => Object.values((await q(s, p))[0])[0];
const PIN = "nur-ein-test-hier", tok = i => i.toString(16).padStart(64, "0");
const rpc = async (n, ...a) => eins(`select ${n}(${a.map((_, i) => "$" + (i + 1)).join(",")})`, a);
const versuch = async (n, ...a) => { try { return { ok: await rpc(n, ...a) }; } catch (e) { return { fehler: e.message }; } };
const befund = (t, w) => console.log("BEFUND " + t + ": " + (typeof w === "string" ? w : JSON.stringify(w)));
await q("update game_state set admin_pin = $1 where id = 1", [PIN]);
await db.exec("update stations_alle set lat = 50.1, lng = 14.4");
const namen = Array.from({ length: 27 }, (_, i) => "Person " + String.fromCharCode(65 + i % 26) + (i > 25 ? "a" : "") + " Test");
for (let i = 0; i < 27; i++) await rpc("register_participant", namen[i], tok(i + 1));

console.log("## 1 Handy hat seine Anmeldung verloren");
befund("erneut anmelden vor dem Auslosen", (await versuch("register_participant", namen[0], tok(900))).fehler);
await rpc("admin_set_start_groups", PIN, 3, 5);
let s = await rpc("admin_draw", PIN, 9, null);
const leiter = await eins("select p.name from teams t join participants p on p.id = t.leader_participant_id where t.name = 'Fuchs'");
befund("erneut anmelden nach dem Auslosen", (await versuch("register_participant", leiter, tok(901))).fehler);
befund("Leitung mit neuem Schlüssel", (await versuch("leader_code", tok(901))).fehler);
befund("Mitlesen mit neuem Schlüssel", (await versuch("member_state", tok(901))).fehler);
befund("Spielleitung sieht das Handy weiter als verbunden (hatHandy)", s.participants.find(p => p.name === leiter).hatHandy);
const id = await eins("select id from participants where name = $1", [leiter]);
await rpc("admin_delete_participant", PIN, id);
await rpc("admin_add_participant", PIN, leiter);
befund("löschen und neu eintragen: Schlüssel danach", String(await eins("select token from participants where name = $1", [leiter])));
befund("Funktionen, die einen Schlüssel neu setzen können", (await q("select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and prosrc ~* 'update participants[^;]*set[^;]*token\\s*='")).map(r => r.proname));

console.log("## 2 Zeiten nach einem Ausfall");
await rpc("admin_start", PIN);
const fuchs = await eins("select id from teams where name='Fuchs'");
await rpc("admin_team_start", PIN, fuchs);
befund("Start, Lösung oder Ziel mit einer anderen Uhrzeit setzen", (await q("select proname, pg_get_function_arguments(p.oid) a from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname like 'admin%' and pg_get_function_arguments(p.oid) ~ 'timestamp|time'")).map(r => r.proname));
await q("update teams set started_at = now() - interval '60 min' where id = $1", [fuchs]);
for (let i = 0; i < 5; i++) await rpc("admin_solve_station", PIN, fuchs);
befund("nachgetragene Station zählt mit der Uhrzeit", "des Nachtragens: " + await eins("select round(extract(epoch from max(solved_at) - now())) || ' s Abstand zu jetzt' from progress where team_id=$1", [fuchs]));

console.log("## 3 Admin-PIN durchprobieren");
await db.exec("set role anon"); const t0 = Date.now(); let n = 0;
for (; n < 1000; n++) await versuch("admin_state", String(n).padStart(4, "0"));
befund("1000 falsche PINs hintereinander", `keine Sperre, ${Date.now() - t0} ms`);
befund("danach geht die richtige PIN", !!(await versuch("admin_state", PIN)).ok); await db.exec("reset role");

console.log("## 4 Ein Netz für alle (Hotel-WLAN): Bremse der Team-Codes");
const code = await eins("select code from teams where name='Wolf'");
await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"10.1.1.1"}', false)`);
for (let i = 0; i < 30; i++) await rpc("team_state", "FUCHS-" + (100000 + i));
const g = await rpc("team_state", code);
befund("nach 30 falschen Codes aus einem WLAN bekommt ein richtiges Team", g.message || "seinen Stand");
await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"10.1.1.2"}', false)`);
befund("dasselbe Team über Mobilfunk", (await rpc("team_state", code)).message || "seinen Stand");
befund("wie viele Codes falsch werden, wenn neu ausgelost wird", "höchstens einer je Leitungshandy, die App löscht ihn danach");

console.log("## 5 Verklickt");
await rpc("admin_finish", PIN); befund("beendet und fortgesetzt", (await versuch("admin_resume", PIN)).fehler || "geht, Stand bleibt");
const vor = await eins("select count(*)::int from progress"); await rpc("admin_reset", PIN);
befund("„Fortschritt zurücksetzen“ mitten im Spiel", `${vor} Stationen vorher, ${await eins("select count(*)::int from progress")} danach, kein Rückweg`);

console.log("## 6 Mengen");
for (let i = 27; i < 210; i++) await versuch("register_participant", "Mensch " + i.toString().split("").map(z => "abcdefghij"[z]).join(""), tok(i + 1));
await rpc("admin_clear_participants", PIN);
let m = 0; for (let i = 0; i < 205; i++) if ((await versuch("register_participant", "Mensch " + i.toString().split("").map(z => "abcdefghij"[z]).join(""), tok(i + 1))).ok) m++;
befund("Selbstanmeldungen, die durchgehen", m);
