// Prüft 20261222120000_startgruppen.sql in einer eigenen, leeren Datenbank (Postgres als WebAssembly, PGlite).
// Die echte Datenbank wird nicht berührt. Spielt alle Migrationen der Reihe nach ein, die neue zweimal.
//
//   npm i --prefix <ordner> @electric-sql/pglite
//   node tools/pruefstand/startgruppen_db.mjs <ordner>/node_modules/@electric-sql/pglite/dist/index.js
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const hier = path.dirname(fileURLToPath(import.meta.url)), MIG = path.join(hier, "..", "..", "supabase", "migrations");
const NEU = "20261222120000_startgruppen.sql";
const { PGlite } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db = new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated;");
for (const f of fs.readdirSync(MIG).filter(f => f.endsWith(".sql") && f < NEU).sort()) {
  try { await db.exec(fs.readFileSync(path.join(MIG, f), "utf8")); } catch (e) { console.error("Migration " + f + ": " + e.message); process.exit(2); }
}

process.on("uncaughtException", e => { console.error("ABBRUCH " + e.message + "\n" + (e.query || "") + "\n" + (e.where || "")); process.exit(2); });
let gut = 0; const fehler = [];
const ok = (b, text, ist) => { if (b) gut++; else fehler.push(text + (ist === undefined ? "" : ": " + JSON.stringify(ist))); };
const q = async (s, p) => (await db.query(s, p)).rows;
const eins = async (s, p) => Object.values((await q(s, p))[0])[0];
const PIN = "nur-ein-test-hier";
const rpc = async (name, ...a) => eins(`select ${name}(${a.map((_, i) => "$" + (i + 1)).join(",")})`, a);
const wirft = async (text, soll, name, ...a) => { try { await rpc(name, ...a); ok(false, text + ": keine Ausnahme"); } catch (e) { ok(e.message.includes(soll), text, e.message); } };
const alsAnon = async f => { await db.exec("set role anon"); try { return await f(); } finally { await db.exec("reset role"); } };

await q("update game_state set admin_pin = $1, test_mode = true where id = 1", [PIN]);
for (let i = 1; i <= 27; i++) await rpc("register_participant", `Person Nummer${String.fromCharCode(64 + (i % 26) + 1)}${i}`, i.toString(16).padStart(64, "0"));
await db.exec("update stations_alle set lat = 50.1, lng = 14.4");

// Stand vor der Migration festhalten: gleiche Antworten mit einer Startgruppe
await rpc("admin_draw", PIN, 9, null);
await rpc("admin_start", PIN);
const code = async name => eins("select code from teams where name = $1", [name]);
const team = async name => (await q("select * from teams where name = $1", [name]))[0];
const oeffentlich = async () => rpc("public_state");
const vorher = { team: await rpc("team_state", await code("Delfin")), admin: await rpc("admin_state", PIN), pub: await oeffentlich() };

const sqlNeu = fs.readFileSync(path.join(MIG, NEU), "utf8");
await db.exec(sqlNeu); await db.exec(sqlNeu);

{ // 1 Startgruppe: alles wie vorher, auch mitten im Spiel eingespielt
  const n = { team: await rpc("team_state", await code("Delfin")), admin: await rpc("admin_state", PIN), pub: await oeffentlich() };
  const ohne = (o, ...k) => { const c = structuredClone(o); k.forEach(x => delete c[x]); return JSON.stringify(c); };
  ok(ohne(n.team, "startGroup", "startPlan") === ohne(vorher.team), "1 Gruppe: team_state unverändert");
  ok(n.team.startGroup === null && n.team.startPlan === null, "1 Gruppe: keine Gruppe am Handy", n.team.startGroup);
  ok(JSON.stringify(n.pub) === JSON.stringify(vorher.pub) && n.pub.ranking.length === 9, "1 Gruppe: public_state unverändert");
  const a = structuredClone(n.admin); delete a.startGroups; delete a.startGapMin; delete a.startPlanBase; a.teams.forEach(t => { delete t.startGroup; delete t.startedAt; });
  ok(JSON.stringify(a) === JSON.stringify(vorher.admin), "1 Gruppe: admin_state sonst unverändert");
  ok(n.admin.teams.every(t => t.startedAt === n.admin.startedAt), "1 Gruppe: Teamstart gleich Spielstart");
  await wirft("1 Gruppe: kein Los", "Ohne Startgruppen", "admin_team_start", PIN, (await team("Delfin")).id);
  await wirft("Gruppenzahl im laufenden Spiel", "nur vor dem Start", "admin_set_start_groups", PIN, 3, 10);
  ok((await rpc("check_in", await code("Delfin"), 50.1, 14.4, 5, null, PIN)).ok, "1 Gruppe: Check-in geht");
}
{ // Rechte
  const neu = ["admin_set_start_groups(text,integer,integer)", "admin_set_team_group(text,uuid,integer)", "admin_team_start(text,uuid)", "admin_team_start_zurueck(text,uuid)"];
  for (const f of neu) ok(await eins("select has_function_privilege('anon', $1, 'execute')", [f]), "anon darf " + f);
  for (const f of ["startgruppen_verteilen()", "team_startzeit(uuid)"]) ok(!(await eins("select has_function_privilege('anon', $1, 'execute')", [f])), "anon darf nicht " + f);
  for (const f of [...neu, "startgruppen_verteilen()", "team_startzeit(uuid)", "team_state(text)", "check_in(text,double precision,double precision,double precision,text,text)"])
    ok(await eins("select 'search_path=public' = any(proconfig) from pg_proc where oid = $1::regprocedure", [f]), "search_path " + f);
  const id = (await team("Delfin")).id;
  for (const [n, ...a] of [["admin_set_start_groups", 3, 10], ["admin_set_team_group", id, 2], ["admin_team_start", id], ["admin_team_start_zurueck", id]])
    await alsAnon(() => wirft("falsche PIN " + n, "Falsche PIN.", n, "falsch", ...a));
}
// Startgruppen
await rpc("admin_reset", PIN);
let s = await rpc("admin_set_start_groups", PIN, 3, 5);
const gruppen = st => [1, 2, 3].map(g => st.teams.filter(t => t.startGroup === g).length).join();
ok(s.startGroups === 3 && s.startGapMin === 5 && gruppen(s) === "3,3,3", "3 Gruppen zu 3 Teams", gruppen(s));
ok(s.endsAt === null && s.teams.every(t => t.startedAt === null), "vor dem Start keine Zeiten");
s = await rpc("admin_draw", PIN, 8, null);
ok(gruppen(s) === "3,3,2", "Auslosen verteilt neu", gruppen(s));
s = await rpc("admin_draw", PIN, 9, null);
for (const [z, a, soll] of [["0 Gruppen", [0, 5], "1 bis 6"], ["7 Gruppen", [7, 5], "1 bis 6"], ["null", [null, 5], "1 bis 6"], ["Abstand -1", [3, -1], "Abstand"], ["Abstand 61", [3, 61], "Abstand"]])
  await wirft(z, soll, "admin_set_start_groups", PIN, ...a);
const delfin = await team("Delfin"), wolf = await team("Wolf"), CA = delfin.code, CW = wolf.code;
await wirft("Gruppe 4", "gibt es nicht", "admin_set_team_group", PIN, delfin.id, 4);
s = await rpc("admin_set_team_group", PIN, delfin.id, 2);
ok(s.teams.find(t => t.name === "Delfin").startGroup === 2, "Delfin in Gruppe 2");
s = await rpc("admin_set_start_groups", PIN, 3, 10);
ok(s.teams.find(t => t.name === "Delfin").startGroup === 2, "nur der Abstand: Gruppen bleiben");
await wirft("Los vor Spielstart", "Erst", "admin_team_start", PIN, delfin.id);

s = (await rpc("admin_start", PIN)).state;
ok(s.status === "running" && s.endsAt === null && s.teams.every(t => !t.startedAt), "nach Spielstart noch niemand unterwegs");
let t = await rpc("team_state", CA);
ok(t.status === "drawn" && t.station === null && t.startedAt === null && t.endsAt === null, "Handy wartet", t.status);
ok(t.startGroup === 2 && t.startPlan === null && s.startPlanBase === null, "vor dem ersten Los der Gruppe 1: Gruppe ja, Uhrzeit nein", t.startPlan);
await db.exec("begin"); await db.exec("update teams set start_group = 2 where start_group = 1");
ok((await rpc("team_state", CA)).startPlan !== null, "leere Gruppe 1: der Plan zählt ab dem Spielstart");
await db.exec("rollback");
{ const g1 = s.teams.find(x => x.startGroup === 1); await db.exec("begin"); const n = await rpc("admin_team_start", PIN, g1.id);
  const plan = (await rpc("team_state", CA)).startPlan, um = n.teams.find(x => x.id === g1.id).startedAt;
  ok(new Date(plan) - new Date(um) === 10 * 60000, "nach dem ersten Los der Gruppe 1: zehn Minuten später", plan); await db.exec("rollback"); }
await db.exec("begin"); await q("update game_state set winner_team_id = $1 where id = 1", [wolf.id]); await q("insert into finishes(team_id, place) values ($1, 1)", [wolf.id]);
ok((await oeffentlich()).winnerTeamId === null, "öffentlich: kein Erster");
{ const x = await rpc("team_state", CA); ok(x.winnerTeamId === null && x.prizesLeft === x.prizeCount, "Handy: kein Erster, keine vergebenen Plätze", x.prizesLeft); }
await db.exec("rollback");
const tok = await eins("select token from participants where team_id = $1 and token is not null limit 1", [delfin.id]);
const m = await rpc("member_state", tok);
ok(m.status === "drawn" && m.startGroup === 2 && m.station === null, "Mitglied wartet auch", m.status);
const pub = await oeffentlich();
ok(pub.ranking.length === 0 && pub.teams.length === 9 && !JSON.stringify(pub.teams).includes("start"), "öffentlich: keine Plätze, keine Zeiten");
let r = await rpc("check_in", CA, 50.1, 14.4, 5, null, PIN);
ok(r.ok === false && /noch nicht gestartet/.test(r.message) && r.state.status === "drawn", "Check-in vor dem Los abgelehnt", r.message);
ok((await rpc("submit_answer", CA, "x", 1, null, PIN)).ok === false, "Antwort vor dem Los abgelehnt");
await rpc("report_position", CA, 50.1, 14.4, 5, null, null, PIN).catch(e => ok(false, "report_position", e.message));
ok(Number(await eins("select count(*) from position_log")) === 0, "Standort vor dem Los nicht gespeichert");
await wirft("Freischalten vor dem Los", "noch nicht gestartet", "admin_unlock_station", PIN, delfin.id, null);
await wirft("Werten vor dem Los", "noch nicht gestartet", "admin_solve_station", PIN, delfin.id, null);

s = await rpc("admin_team_start", PIN, delfin.id);
const los = s.teams.find(x => x.name === "Delfin").startedAt;
ok(!!los && s.teams.filter(x => x.startedAt).length === 1, "Los gilt nur für Delfin");
ok(new Date(s.endsAt) - new Date(los) === s.durationMin * 60000, "Ende zählt ab dem Los");
s = await rpc("admin_team_start", PIN, delfin.id);
ok(s.teams.find(x => x.name === "Delfin").startedAt === los, "zweites Los ändert die Zeit nicht");
await wirft("Los für unbekanntes Team", "gibt es nicht", "admin_team_start", PIN, "00000000-0000-0000-0000-000000000000");
await wirft("Gruppe wechseln unterwegs", "schon unterwegs", "admin_set_team_group", PIN, delfin.id, 1);
t = await rpc("team_state", CA);
ok(t.status === "running" && t.station?.position === 1 && t.startedAt === los && t.startPlan === null, "Handy springt auf Station 1");
ok(new Date(t.endsAt) - new Date(los) === t.durationMin * 60000, "Restzeit ab dem eigenen Start");
ok((await rpc("team_state", CW)).status === "drawn", "Wolf wartet weiter");
await rpc("report_position", CA, 50.1, 14.4, 5, null, null, PIN);
ok(Number(await eins("select count(*) from team_positions")) === 1, "Standort nach dem Los gespeichert");
s = await rpc("admin_team_start_zurueck", PIN, delfin.id);
ok(!s.teams.find(x => x.name === "Delfin").startedAt && Number(await eins("select count(*) from position_log")) === 0, "Los zurückgenommen, Weg gelöscht");
ok((await rpc("team_state", CA)).status === "drawn", "Handy wartet wieder");
await rpc("admin_team_start", PIN, delfin.id);
ok((await rpc("check_in", CA, 50.1, 14.4, 5, null, PIN)).ok, "Check-in nach dem Los");
await wirft("Zurücknehmen nach Check-in", "schon eingecheckt", "admin_team_start_zurueck", PIN, delfin.id);
ok((await rpc("submit_answer", CA, "x", 1, null, PIN)).ok, "Antwort nach dem Los");
await rpc("admin_team_start", PIN, wolf.id); await rpc("admin_unlock_station", PIN, wolf.id, null);

s = await rpc("admin_finish", PIN);
ok(s.status === "finished" && s.teams.find(x => x.name === "Delfin").startedAt !== null, "Ende: Startzeiten bleiben für den Rückblick");
ok((await oeffentlich()).ranking.length === 0, "öffentlich auch nach dem Ende keine Plätze");
await wirft("Los nach dem Ende", "Erst", "admin_team_start", PIN, (await team("Eule")).id);
await wirft("Zurücknehmen nach dem Ende", "laufenden Spiel", "admin_team_start_zurueck", PIN, wolf.id);
await rpc("admin_resume", PIN);
s = await rpc("admin_team_start", PIN, (await team("Eule")).id);
ok(!!s.teams.find(x => x.name === "Eule").startedAt, "nach dem Fortsetzen geht Los wieder");
s = await rpc("admin_reset", PIN);
ok(s.status === "drawn" && s.teams.every(x => !x.startedAt) && s.teams.find(x => x.name === "Delfin").startGroup === 2, "Zurücksetzen löscht Zeiten, Gruppe bleibt");

console.log(`${gut} Prüfungen grün${fehler.length ? `, ${fehler.length} rot` : ""}`);
fehler.forEach(f => console.log("  ROT " + f));
process.exit(fehler.length ? 1 : 0);
