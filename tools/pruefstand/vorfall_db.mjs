// Prüft 20261223120000_vorfall.sql in einer eigenen, leeren Datenbank (PGlite). Die echte Datenbank wird nicht berührt.
// Spielt alle Migrationen der Reihe nach ein, die neue zweimal.
//   npm i --prefix <ordner> @electric-sql/pglite
//   node tools/pruefstand/vorfall_db.mjs <ordner>/node_modules/@electric-sql/pglite/dist/index.js
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const hier = path.dirname(fileURLToPath(import.meta.url)), MIG = path.join(hier, "..", "..", "supabase", "migrations");
const NEU = "20261223120000_vorfall.sql";
const { PGlite } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db = new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated;");
for (const f of [...fs.readdirSync(MIG).filter(f => f.endsWith(".sql")).sort(), NEU]) {
  try { await db.exec(fs.readFileSync(path.join(MIG, f), "utf8")); } catch (e) { console.error("Migration " + f + ": " + e.message); process.exit(2); }
}
process.on("uncaughtException", e => { console.error("ABBRUCH " + e.message + "\n" + (e.query || "") + "\n" + (e.where || "") + "\n" + e.stack); process.exit(2); });
let gut = 0; const fehler = [];
const ok = (b, text, ist) => { if (b) gut++; else { fehler.push(text); console.log("  FEHLT " + text + (ist === undefined ? "" : ": " + JSON.stringify(ist))); } };
const q = async (s, p) => (await db.query(s, p)).rows;
const eins = async (s, p) => Object.values((await q(s, p))[0] || { x: undefined })[0];
const PIN = "nur-ein-test-hier", tok = i => i.toString(16).padStart(64, "0");
// Benannte Parameter wie PostgREST, als anon
const rpc = async (n, a = {}) => {
  await db.exec("set role anon");
  try { return await eins(`select ${n}(${Object.keys(a).map((k, i) => `${k} => $${i + 1}`).join(", ")})`, Object.values(a).map(v => v && typeof v === "object" ? JSON.stringify(v) : v)); }
  finally { await db.exec("reset role").catch(() => { }); }   // in einer abgebrochenen Transaktion setzt das Zurückrollen die Rolle zurück
};
// Fehlertext, gleich ob geworfen oder als Antwort mit HTTP 400
const text = async (n, a) => { try { const r = await rpc(n, a); return r && r.code === "P0001" && "hint" in r ? r.message : null; } catch (e) { return e.message; } };
const A = (n, a = {}) => rpc(n, { p_pin: PIN, ...a }), Atext = (n, a = {}) => text(n, { p_pin: PIN, ...a });
const netz = ip => db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"${ip}"}', false)`);
const minus = async m => eins(`select (now() - interval '${m} minutes')::text`);

console.log("## 0 Umstellung und Rechte");
ok((await q("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and prosrc like '%perform require_admin(p_pin)%'")).length === 0, "keine Funktion mit der alten Prüfung");
const admins = (await q("select p.oid, proname, prosrc, pronargs from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (proname like 'admin\\_%' or proname like 'rb\\_%') and proname not in ('admin_ok', 'admin_abgelehnt')"));
ok(admins.length >= 44, "alle Admin-Funktionen da", admins.length);
ok(admins.every(f => f.prosrc.includes("if not admin_ok(p_pin) then return admin_abgelehnt(); end if;")), "jede prüft die PIN", admins.filter(f => !f.prosrc.includes("admin_ok(p_pin)")).map(f => f.proname));
for (const f of ["admin_ok(text)", "admin_abgelehnt()", "require_admin(text)", "bremse_minuten(text,integer)", "bremse_zaehlen(text,text)", "sicherung_daten(boolean)", "sicherung_anlegen(text,boolean,boolean,boolean)", "sicherung_takt()", "sicherung_einspielen(jsonb)", "team_code_quelle()", "team_eingabe(text,text,text)"])
  ok(!(await eins("select has_function_privilege('anon', $1, 'execute')", ["public." + f])), "anon darf nicht: " + f);
for (const t of ["sicherungen", "sicherung_fotos", "handy_codes", "team_code_fehlversuche"])
  ok(!(await eins("select has_table_privilege('anon', $1, 'select,insert,update,delete')", ["public." + t])) && await eins("select relrowsecurity from pg_class where oid = $1::regclass", ["public." + t]), "Tabelle gesperrt: " + t);
// jede Admin-Funktion lehnt eine falsche PIN ab, mit lauter leeren Parametern. Eine PIN, also höchstens ein Zähler
await netz("10.9.9.9");
for (const f of admins) {
  const r = await eins(`select ${f.proname}(${["'falsch'", ...Array(f.pronargs - 1).fill("null")].join(",")})`).catch(e => ({ message: e.message }));
  ok(r && r.message === "Falsche PIN.", "falsche PIN abgelehnt: " + f.proname, r);
}
ok(await eins("select anzahl from team_code_fehlversuche where quelle = 'pin:10.9.9.9'") === 1, "dieselbe falsche PIN zählt einmal");

await db.exec("update stations_alle set lat = 50.1, lng = 14.4, answer = 'ja'");
for (let i = 1; i <= 27; i++) await rpc("register_participant", { p_name: "Person " + "ABCDEFGHIJKLMNOPQRSTUVWXYZÄ"[i - 1] + " Test", p_token: tok(i) });

console.log("## 1 PIN-Bremse");
// zuerst mit der kurzen Vorgabe der Init-Migration
await netz("10.1.1.1");
const KURZ = await eins("select admin_pin from game_state"), mit = (n, p) => text(n, { p_pin: p });
ok(KURZ.length < 12 && (await rpc("admin_state", { p_pin: KURZ })).pinKurz === true, "pinKurz: kurze PIN");
for (let i = 0; i < 19; i++) await mit("admin_state", "falsch" + i);
ok(await mit("admin_state", KURZ) === null, "nach 19 falschen geht die richtige");
for (let i = 0; i < 30; i++) await mit("admin_state", "alte-pin");
ok(/Zu viele Fehlversuche/.test(await mit("admin_state", KURZ)), "ab 20 verschiedenen ist zu, auch für die richtige kurze");
ok(!/falsche pin/i.test(await mit("admin_state", KURZ)), "der Text meldet das Gerät nicht ab");
ok(/Zu viele Fehlversuche/.test(await mit("admin_reset", KURZ)), "auch jede andere Funktion");
await q("update game_state set admin_pin = $1 where id = 1", [PIN]);
ok((await A("admin_state")).status === "registration", "eine lange PIN geht trotz Sperre: niemand im WLAN sperrt die Spielleitung aus");
ok(/Zu viele/.test(await mit("admin_state", "noch-eine-falsche-lange")), "falsche bleiben gesperrt");
// GET: PostgREST nimmt eine nur lesende Transaktion. Richtig und falsch müssen gleich antworten
const lesend = async (n, a) => { await db.exec("begin read only"); try { return await text(n, a); } finally { await db.exec("rollback"); } };
await netz("10.1.1.9");
for (const n of ["admin_backup_file", "admin_photos", "admin_tracks", "admin_state"])
  ok(await lesend(n, { p_pin: PIN }) === "Nur per POST." && await lesend(n, { p_pin: "x" }) === "Nur per POST.", "GET verrät nichts: " + n);
ok(await lesend("connect_phone", { p_code: "123456789012", p_token: tok(1) }) === "Nur per POST." && await lesend("team_state", { p_code: "X" }) === "Nur per POST.", "GET verrät nichts: Handy-Code und Team-Code");
ok((await q("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and provolatile <> 'v' and prosrc ~ 'admin_ok|team_code_bremse|team_code_quelle' and has_function_privilege('anon', p.oid, 'execute')")).length === 0, "keine davon läuft per POST nur lesend");
await netz("10.1.1.2"); ok(await mit("admin_state", "alte-pin") === "Falsche PIN.", "anderes Netz geht");
for (let i = 0; i < 100; i++) await text("admin_state", { p_pin: "alte-pin" });
ok(await mit("admin_state", "alte-pin") === "Falsche PIN.", "100-mal dieselbe alte PIN sperrt nicht");
await db.exec("update team_code_fehlversuche set seit = now() - interval '11 minutes' where quelle = 'pin:10.1.1.1'");
await netz("10.1.1.1"); ok(await mit("admin_state", "neu") === "Falsche PIN.", "nach 10 Minuten wieder frei");
await text("admin_state", { p_pin: "neu" }); ok(await eins("select anzahl from team_code_fehlversuche where quelle = 'pin:10.1.1.1'") === 1, "Fenster beginnt neu");
for (let i = 0; i < 20; i++) { await netz(`2001:db8:1:1::${i + 1}`); await text("admin_state", { p_pin: "v6-" + i }); }
ok(/Zu viele/.test(await mit("admin_state", "v6-neu")), "IPv6: das ganze /64 zählt zusammen");
await netz("2001:db8:1:2::1"); ok(await mit("admin_state", "v6-neu") === "Falsche PIN.", "IPv6: ein anderes /64 geht");
await netz("10.1.1.3"); ok((await text("admin_state", { p_pin: "" })) === "Falsche PIN." && (await eins("select count(*)::int from team_code_fehlversuche where quelle = 'pin:10.1.1.3'")) === 0, "leere PIN zählt nicht");
ok((await A("admin_state")).pinKurz === false, "pinKurz: lange PIN");

console.log("## 2 Handy neu verbinden");
await A("admin_set_start_groups", { p_groups: 3, p_gap_min: 5 });
let st = await A("admin_draw", { p_teams: 9 });
const T = async name => (await A("admin_state")).teams.find(t => t.name === name);
let fuchs = await T("Fuchs"); const alt = await eins("select token from participants where id = $1", [fuchs.leaderId]);
const c = await A("admin_phone_code", { p_participant: fuchs.leaderId });
ok(/^\d{12}$/.test(c.code) && c.name === fuchs.leaderName, "Code mit 12 Ziffern", c);
ok(/gilt nicht mehr/.test(await text("connect_phone", { p_code: c.code === "123456789012" ? "123456789013" : "123456789012", p_token: tok(901) })), "falscher Code");
const v = await rpc("connect_phone", { p_code: c.code.slice(0, 4) + " " + c.code.slice(4), p_token: tok(900) });
ok(v.name === fuchs.leaderName && v.team === "Fuchs", "verbunden, auch mit Leerzeichen", v);
ok((await A("admin_state")).participants.find(p => p.id === c.id).codeBenutzt === true, "die Spielleitung sieht: eingelöst");
ok((await rpc("leader_code", { p_token: tok(900) })).code === fuchs.code, "neues Handy leitet das Team");
ok(/Unbekanntes Gerät/.test(await text("leader_code", { p_token: alt })), "altes Handy ist abgemeldet");
ok((await rpc("connect_phone", { p_code: c.code, p_token: tok(900) })).name === fuchs.leaderName, "Wiederholung nach verlorener Antwort");
ok(/gilt nicht mehr/.test(await text("connect_phone", { p_code: c.code, p_token: tok(902) })), "ein zweites Handy kommt mit dem Code nicht hinein");
const c1 = await A("admin_phone_code", { p_participant: fuchs.leaderId }), c2 = await A("admin_phone_code", { p_participant: fuchs.leaderId });
ok(/gilt nicht mehr/.test(await text("connect_phone", { p_code: c1.code, p_token: tok(903) })), "ein neuer Code macht den alten ungültig");
await db.exec("update handy_codes set gilt_bis = now() - interval '1 second'");
ok(/gilt nicht mehr/.test(await text("connect_phone", { p_code: c2.code, p_token: tok(903) })), "abgelaufener Code");
ok(await db.query("insert into handy_codes (code, participant_id, gilt_bis) select '000000000000', participant_id, now() from handy_codes limit 1").then(() => false, () => true), "je Person höchstens ein Code, auch bei zwei Geräten zugleich");
const c3 = await A("admin_phone_code", { p_participant: fuchs.leaderId });
const andere = await eins("select token from participants where id <> $1 and token is not null limit 1", [fuchs.leaderId]);
ok(/anderen Person/.test(await text("connect_phone", { p_code: c3.code, p_token: andere })), "Schlüssel einer anderen Person geht nicht");
ok(/Ungültiger Geräte-Schlüssel/.test(await text("connect_phone", { p_code: c3.code, p_token: "x" })), "kaputter Schlüssel");
await A("admin_add_participant", { p_name: "Nachzügler Neu" });
const nz = await eins("select id from participants where name = 'Nachzügler Neu'"), c4 = await A("admin_phone_code", { p_participant: nz });
await rpc("connect_phone", { p_code: c4.code, p_token: tok(904) });
ok((await rpc("member_state", { p_token: tok(904) })).name === "Nachzügler Neu", "wer von Hand eingetragen wurde, bekommt so ein Handy");
await netz("10.2.2.2");
for (let i = 0; i < 20; i++) await text("connect_phone", { p_code: String(200000000000 + i), p_token: tok(905) });
ok(/Zu viele falsche Codes/.test(await text("connect_phone", { p_code: c3.code, p_token: tok(905) })), "Codes lassen sich nicht durchprobieren");
ok((await rpc("team_state", { p_code: fuchs.code })).team.name === "Fuchs", "die Team-Codes sperrt das nicht mit");
await netz("10.2.2.3");

console.log("## 3 Zeiten von Hand");
ok(/erst, wenn das Spiel gestartet/.test(await Atext("admin_set_times", { p_team: fuchs.id })), "vor dem Start nicht");
await A("admin_start");
ok(/noch nicht gestartet/.test(await Atext("admin_set_times", { p_team: fuchs.id, p_solved: { 1: await minus(10) } })), "ohne Startzeit keine Lösungszeit");
await A("admin_set_times", { p_team: fuchs.id, p_start: await minus(60), p_solved: { 1: await minus(50), 2: await minus(40) } });
fuchs = await T("Fuchs");
ok(fuchs.solved === 2 && fuchs.currentPosition === 3 && Math.round((Date.now() - new Date(fuchs.startedAt)) / 60000) === 60, "Start und zwei Stationen in einem Zug nachgetragen", fuchs);
ok(Object.keys(fuchs.solvedAt).join() === "1,2", "admin_state liefert die Zeiten", fuchs.solvedAt);
for (const [w, a, soll] of [["Zukunft", { p_solved: { 3: await minus(-5) } }, /Zukunft/], ["vor der Station davor", { p_solved: { 3: await minus(45) } }, /Station 3 liegt vor Station 2/],
  ["vor dem Start", { p_solved: { 1: await minus(70) } }, /Station 1 liegt vor dem Start/], ["Lücke", { p_solved: { 4: await minus(5) } }, /Station 3 davor aber nicht/],
  ["Start nach der ersten Lösung", { p_start: await minus(45) }, /liegt vor dem Start/], ["Start in der Zukunft", { p_start: await minus(-5) }, /Zukunft/], ["Start vor zwei Tagen", { p_start: await minus(2880) }, /zu weit zurück/]])
  ok(soll.test(await Atext("admin_set_times", { p_team: fuchs.id, ...a })), "abgelehnt: " + w, await Atext("admin_set_times", { p_team: fuchs.id, ...a }));
ok(JSON.stringify((await T("Fuchs")).solvedAt) === JSON.stringify(fuchs.solvedAt), "abgelehntes ändert nichts");
await A("admin_set_times", { p_team: fuchs.id, p_solved: { 2: await minus(30) } });
ok((await T("Fuchs")).solvedAt["1"] === fuchs.solvedAt["1"], "nicht genannte Zeiten bleiben auf die Sekunde");
await A("admin_team_start", { p_team: (await T("Wolf")).id });
await A("admin_set_times", { p_team: fuchs.id, p_solved: { 3: await minus(20), 4: await minus(15), 5: await minus(10) } });
await A("admin_finish"); await A("admin_set_times", { p_team: fuchs.id, p_solved: { 5: await minus(9) } });
ok((await T("Fuchs")).solved === 5, "auch nach dem Beenden"); await A("admin_resume");

console.log("## 4 Sicherungen");
const kern = async () => JSON.stringify([await q("select id, name, token, team_id from participants order by id"), await q("select id, name, code, leader_participant_id, read_token, start_group, started_at from teams order by id"),
  await q("select * from progress order by team_id, station_id"), await q("select team_id, lat, lng, accuracy_m, recorded_at from position_log order by team_id, recorded_at"),
  await q("select status, started_at, finished_at, test_mode, start_groups, start_gap_min, duration_min from game_state"), await q("select team_id, station_id, encode(photo, 'hex') h from station_photos order by 1, 2")]);
await db.exec(`insert into position_log (team_id, lat, lng, accuracy_m, recorded_at) select '${fuchs.id}', 50.1 + n * 0.0001, 14.4, 8, now() - n * interval '1.234567 second' from generate_series(1, 200) n`);
await db.exec(`insert into station_photos (team_id, station_id, photo, thumb) select team_id, station_id, '\\xffd8ff01', '\\xffd8ff02' from progress where team_id = '${fuchs.id}' and solved_at is not null`);
await db.exec("delete from sicherungen where automatisch"); await A("admin_state"); await A("admin_state");
ok(await eins("select count(*)::int from sicherungen where automatisch") === 1, "im Spiel von selbst, höchstens alle 5 Minuten eine");
await db.exec("update sicherungen set erstellt = now() - interval '6 minutes' where automatisch"); await A("admin_state");
ok(await eins("select count(*)::int from sicherungen where automatisch") === 2, "nach 5 Minuten die nächste");
const letzte = async grund => eins("select id::int from sicherungen where grund = $1 order by id desc limit 1", [grund]);
const vorher = await kern();
await A("admin_reset"); ok(await kern() !== vorher && (await A("admin_state")).status === "drawn", "zurückgesetzt");
await A("admin_restore", { p_id: await letzte("vor dem Zurücksetzen") });
ok(await kern() === vorher, "Zurücksetzen rückgängig: alles wie vorher, mit Routen und Fotos");
ok((await rpc("leader_code", { p_token: tok(900) })).code === fuchs.code, "die Handys sind weiter dabei");
await A("admin_restore", { p_id: await letzte("vor dem Wiederherstellen") });
ok((await A("admin_state")).status === "drawn", "auch das Wiederherstellen lässt sich zurücknehmen");
await A("admin_restore", { p_id: await letzte("vor dem Zurücksetzen") });
await A("admin_clear_participants");
ok((await A("admin_state")).participants.length === 0, "alle gelöscht");
await rpc("register_participant", { p_name: "Person A Test", p_token: tok(950) }); await rpc("register_participant", { p_name: "Ganz Neu", p_token: tok(951) });
await A("admin_restore", { p_id: await letzte("vor dem Löschen aller Personen") });
let nach = await A("admin_state");
ok(nach.participants.length === 29 && nach.teams.length === 9 && nach.status === "running", "Alle löschen rückgängig, wer seitdem kam, bleibt", [nach.participants.length, nach.teams.length]);
ok((await rpc("member_state", { p_token: tok(950) })).team, "wer sich neu angemeldet hatte, ist mit dem neuen Handy wieder im Team");
ok(nach.teams.find(t => t.name === "Fuchs").solved === 5 && nach.photoCount === 5, "Fortschritt und Fotos wieder da", nach.photoCount);
ok(nach.teams.every(t => t.leaderName), "jedes Team hat seine Leitung", nach.teams.map(t => t.leaderName));
// inzwischen neu verbundenes Handy überlebt einen älteren Stand
const c5 = await A("admin_phone_code", { p_participant: nach.teams.find(t => t.name === "Wolf").leaderId }); await rpc("connect_phone", { p_code: c5.code, p_token: tok(960) });
await A("admin_restore", { p_id: await letzte("vor dem Löschen aller Personen") });
ok((await rpc("leader_code", { p_token: tok(960) })).teamName === "Wolf", "ein seitdem verbundenes Handy bleibt verbunden");
await A("admin_restore", { p_id: await letzte("vor dem Auslosen") });
nach = await A("admin_state"); ok(nach.status === "registration" && nach.teams.length === 0 && nach.participants.every(p => !p.teamId), "zurück vor das Auslosen");
await A("admin_restore", { p_id: await letzte("vor dem Löschen aller Personen") });
const datei = await A("admin_backup_file"), dt = JSON.stringify(datei);
ok(!dt.includes(PIN) && Object.keys(datei.spur).length === 1 && datei.version === 1, "Datei ohne PIN, mit Routen");
const stand = await kern();
// eine ganz neue Datenbank: andere Stations-ids, niemand angemeldet
await A("admin_clear_participants"); await A("admin_backups_delete");
await db.exec("alter table progress drop constraint progress_station_id_fkey; update stations_alle set id = gen_random_uuid(); alter table progress add constraint progress_station_id_fkey foreign key (station_id) references stations_alle(id) on delete cascade");
nach = await A("admin_restore_file", { p_daten: datei });
ok(nach.teams.find(t => t.name === "Fuchs").solved === 5 && nach.status === "running" && (await rpc("leader_code", { p_token: tok(960) })).teamName === "Wolf", "Datei in eine leere Datenbank mit anderen Stations-ids");
ok(JSON.parse(await kern())[0].length === JSON.parse(stand)[0].length, "alle Personen aus der Datei");
for (const [w, d] of [["leer", {}], ["fremd", { projekt: "x", version: 1 }], ["kaputt", { ...datei, teams: [{ id: "keine-uuid" }] }], ["Station fehlt", { ...datei, fortschritt: [{ ...datei.fortschritt[0], station_id: "00000000-0000-0000-0000-000000000000", position: 99 }] }]]) {
  const v0 = await kern(), t = await Atext("admin_restore_file", { p_daten: d });
  ok(/keine Sicherung|beschädigt|fehlt eine Station/.test(t || "") && await kern() === v0, "Datei abgelehnt, nichts geändert: " + w, t);
}
await A("admin_clear_positions");
ok(await eins("select count(*)::int from sicherungen where daten ? 'spur'") === 0, "Standortdaten löschen nimmt sie auch aus den Sicherungen");
await db.exec(`insert into station_photos (team_id, station_id, photo, thumb) select team_id, station_id, '\\xffd8ff01', '\\xffd8ff02' from progress where solved_at is not null limit 1`);
await A("admin_backup_now"); ok((await A("admin_backups")).fotos === 1, "Fotos in der Sicherung");
await A("admin_delete_photos"); ok((await A("admin_backups")).fotos === 0, "Fotos löschen nimmt sie auch aus der Sicherung");
await db.exec(`insert into sicherung_fotos select team_id, station_id, '\\xff', '\\xff', now() from progress limit 1; update game_state set photos_delete_on = current_date`);
await rpc("team_state", { p_code: (await q("select code from teams limit 1"))[0].code });
ok(await eins("select count(*)::int from sicherung_fotos") === 0, "am Löschdatum auch ohne Spielleitung"); await db.exec("update game_state set photos_delete_on = null");
for (let i = 0; i < 45; i++) await db.query("select sicherung_anlegen('von selbst', true, false)");
for (let i = 0; i < 35; i++) await db.query("select sicherung_anlegen('von Hand', false, false)");
const l = (await A("admin_backups")).liste; ok(l.filter(x => x.auto).length === 40 && l.filter(x => !x.auto).length === 30, "nur die letzten bleiben", l.length);
await db.exec("update sicherungen set erstellt = now() - interval '8 days'"); await A("admin_state");
ok(await eins("select count(*)::int from sicherungen where erstellt < now() - interval '7 days'") === 0, "nach 7 Tagen weg");
await db.exec("insert into sicherungen (grund, automatisch, info, daten, erstellt) values ('alt', false, '{}', '{}', now() - interval '8 days')");
await db.exec("insert into station_photos (team_id, station_id, photo, thumb) select team_id, station_id, '\\xff', '\\xff' from progress limit 1 on conflict do nothing; update game_state set photos_delete_on = current_date; select sicherung_takt()");
ok(await eins("select (select count(*) from sicherungen where grund = 'alt') + (select count(*) from station_photos)") == 0, "der Zeitplan räumt ohne Spielleitung auf");
await db.exec("update game_state set photos_delete_on = null");
await A("admin_backup_now"); ok((await A("admin_backups_delete")).liste.length === 0 && await eins("select count(*)::int from sicherungen") === 0, "alle weg, auch im laufenden Spiel");
await A("admin_backup_now"); ok((await A("admin_backups_delete")).liste.filter(x => !x.auto).length === 0, "Sicherungen löschen");
ok(/gibt es nicht mehr/.test(await Atext("admin_restore", { p_id: 1 })), "gelöschte Sicherung");

console.log("## 5 Notweg-Eingabe mit falscher PIN");
const wolf = await T("Wolf"); if (!wolf.startedAt) await A("admin_team_start", { p_team: wolf.id });
ok(await text("check_in", { p_code: wolf.code, p_lat: 50.1, p_lng: 14.4, p_acc: 8, p_pin: "falsch" }) === "Falsche PIN.", "Eingabe mit falscher PIN");
ok(await eins("select anzahl from team_code_fehlversuche where quelle = 'pin:10.2.2.3'") === 1, "zählt auch dort");
ok((await rpc("check_in", { p_code: wolf.code, p_lat: 50.1, p_lng: 14.4, p_acc: 8, p_pin: PIN })).ok, "mit richtiger PIN geht sie");
await A("admin_set_pin", { p_new: "eine-neue-lange-pin" });
ok(await Atext("admin_state") === "Falsche PIN." && (await rpc("admin_state", { p_pin: "eine-neue-lange-pin" })).status, "PIN gewechselt");

console.log("## 6 Jedes DELETE und UPDATE hat ein WHERE");
// Supabase lädt für die App pg-safeupdate, PGlite kennt es nicht: ohne WHERE auf oberster Ebene bricht die Funktion live ab.
const ohneWhere = koerper => {
  const s = koerper.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, " ").replace(/'(?:[^']|'')*'/g, "''"), treffer = [];
  for (const m of s.matchAll(/\bdelete\s+from\s|(?<!\bdo\s+)\bupdate\s+(?:only\s+)?[\w.]+(?:\s+(?:as\s+)?(?!set\b)\w+)?\s+set\b/gi)) {
    let tiefe = 0, i = m.index, oben = "";
    for (; i < s.length && tiefe >= 0 && !(s[i] === ";" && tiefe === 0); i++) {
      if (s[i] === "(") tiefe++; else if (s[i] === ")") tiefe--; else if (tiefe === 0) oben += s[i];
    }
    if (!/\bwhere\b/i.test(oben)) treffer.push(s.slice(m.index, i).replace(/\s+/g, " ").trim().slice(0, 90));
  }
  return treffer;
};
ok(ohneWhere("delete from a; update b set x = (select 1 from c where true); update b x set y = 1").length === 3 && !ohneWhere("delete from a where true; insert into b values (1) on conflict (i) do update set x = 1; update b q set x = 1 from c where q.i = c.i").length, "die Prüfung selbst greift");
const alle = await q("select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'");
ok(alle.length >= 89, "alle Funktionen gelesen", alle.length);
for (const f of alle) for (const s of ohneWhere(f.prosrc)) ok(false, f.proname + ": " + s);
ok(!alle.some(f => /\bexecute\s+(format|'|\w)/i.test(f.prosrc.replace(/--[^\n]*/g, ""))), "kein zusammengesetztes SQL, das die Prüfung nicht sieht", alle.filter(f => /\bexecute\s+(format|'|\w)/i.test(f.prosrc.replace(/--[^\n]*/g, ""))).map(f => f.proname));
// neue PIN zieht alle Freigaben der Notweg-Tablets zurück
await db.exec("insert into notweg_schluessel (token, team_id, gilt_bis) select 'probe-freigabe', id, now() + interval '1 hour' from teams limit 1");
ok(await eins("select count(*)::int from notweg_schluessel") > 0, "Freigabe angelegt");
await rpc("admin_set_pin", { p_pin: "eine-neue-lange-pin", p_new: "noch-eine-lange-pin" });
ok(await eins("select count(*)::int from notweg_schluessel") === 0, "neue PIN zieht jede Notweg-Freigabe zurück");

console.log(`${gut} ok, ${fehler.length} FEHLT`); process.exit(fehler.length ? 1 : 0);
