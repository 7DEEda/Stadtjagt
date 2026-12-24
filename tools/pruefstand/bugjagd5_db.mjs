// Prüft 20261224150000_bugjagd5.sql (SPIEL.md §32) in einer eigenen, leeren Datenbank (PGlite). Die echte Datenbank wird
// nicht berührt. Spielt alle Migrationen der Reihe nach ein, die neue zweimal. Mit --ohne ohne die neue (dann rot).
//   node tools/pruefstand/bugjagd5_db.mjs <ordner>/node_modules/@electric-sql/pglite/dist/index.js
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const MIG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations"), NEU = "20261224150000_bugjagd5.sql";
const { PGlite } = await import(pathToFileURL(path.resolve(process.argv[2])).href), db = new PGlite(), OHNE = process.argv.includes("--ohne");
await db.exec("create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated;");
const alle = fs.readdirSync(MIG).filter(f => f.endsWith(".sql")).sort();
for (const f of OHNE ? alle.filter(f => f !== NEU) : [...alle, NEU]) await db.exec(fs.readFileSync(path.join(MIG, f), "utf8"));
let gut = 0; const fehler = [];
const ok = (b, text, ist) => { if (b) gut++; else { fehler.push(text); console.log("  FEHLT " + text + (ist === undefined ? "" : ": " + JSON.stringify(ist))); } };
const q = async (s, p) => (await db.query(s, p)).rows, eins = async (s, p) => Object.values((await q(s, p))[0] || { x: undefined })[0];
const PIN = "nur-ein-test-hier", tok = i => i.toString(16).padStart(64, "0");
const rpc = async (n, a = {}) => {
  await db.exec("set role anon");
  try { return await eins(`select ${n}(${Object.keys(a).map((k, i) => `${k} => $${i + 1}`).join(", ")})`, Object.values(a)); }
  finally { await db.exec("reset role").catch(() => { }); }
};
const text = async (n, a) => { try { const r = await rpc(n, a); return r && r.code === "P0001" && "hint" in r ? r.message : null; } catch (e) { return e.message; } };
const A = (n, a = {}) => rpc(n, { p_pin: PIN, ...a });

await db.exec("update stations_alle set lat = 50.1, lng = 14.4, answer = 'ja'"); await q("update game_state set admin_pin = $1 where id = 1", [PIN]);
for (let i = 1; i <= 6; i++) await rpc("register_participant", { p_name: "Person " + "ABCDEF"[i - 1] + " Test", p_token: tok(i) });
await A("admin_draw", { p_teams: 2 }); await A("admin_start");
const team = (await q("select id, code, leader_participant_id l from teams order by name"))[0], fremd = (await q("select id from teams order by name"))[1].id;
const mitglied = await eins("select token from participants where team_id = $1 and id <> $2 limit 1", [team.id, team.l]), fremder = await eins("select token from participants where team_id = $1 limit 1", [fremd]);
const geloest = pos => q("insert into progress (team_id, station_id, checked_in_at, solved_at) select $1, id, now(), now() from stations where position = $2 on conflict (team_id, station_id) do update set solved_at = now()", [team.id, pos]);
const HEUTE = "(now() at time zone 'utc')::date";

console.log("## Löschdatum: zählt in einer festen Zeitzone, egal, was der Aufruf mitbringt");
const fuellen = async () => { await geloest(1); await db.exec(`delete from station_photos; delete from sicherung_fotos;
  insert into station_photos (team_id, station_id, photo, thumb) select team_id, station_id, '\\xffd8ff01', '\\xffd8ff02' from progress where solved_at is not null;
  insert into sicherung_fotos (team_id, station_id, photo, thumb, taken_at) select team_id, station_id, photo, thumb, taken_at from station_photos`); };
const anzahl = async () => [await eins("select count(*)::int from station_photos"), await eins("select count(*)::int from sicherung_fotos")];
const wege = { team_state: () => rpc("team_state", { p_code: team.code }), member_state: () => rpc("member_state", { p_token: mitglied }), admin_state: () => A("admin_state"), sicherung_takt: () => db.exec("select sicherung_takt()") };
for (const [name, ruf] of Object.entries(wege)) {
  await db.exec(`update game_state set selfie_on = true, photos_delete_on = ${HEUTE} + 1 where id = 1`); await fuellen();
  for (const zone of ["Pacific/Kiritimati", "Etc/GMT-14", "Pacific/Pago_Pago", "UTC"]) { await db.exec(`set timezone to '${zone}'`); await ruf(); }
  ok((await anzahl()).join() === "1,1", `${name}: am Tag vor dem Löschdatum bleibt alles, in jeder Zeitzone`, await anzahl());
  await db.exec(`set timezone to 'Pacific/Pago_Pago'; update game_state set photos_delete_on = ${HEUTE} where id = 1`); await ruf();
  ok((await anzahl())[0] === 0, `${name}: am Löschdatum ist es weg, auch wenn der Aufruf noch gestern hat`, await anzahl());
}
await db.exec("reset timezone");
const rest = (await q("select proname from pg_proc where pronamespace = 'public'::regnamespace and regexp_replace(prosrc, '--[^\\n]*', '', 'g') ~* '\\m(current_date|current_time|localtime|localtimestamp)\\M'")).map(r => r.proname);
ok(rest.length === 0, "keine Funktion rechnet noch mit dem Datum der Sitzung", rest);

console.log("## Texte");
await db.exec(`update game_state set status = 'drawn', photos_delete_on = ${HEUTE} - 1 where id = 1`);
const w = (await A("admin_start")).warning || "";
ok(/nach der Siegerehrung/.test(w) && !/Abendessen/.test(w), "Warnung beim Start nennt die Siegerehrung", w);

console.log("## Foto nachreichen nach einem Wechsel der Leitung");
const NR = "team_selfie_nachreichen", b64 = s => Buffer.from(s, "hex").toString("base64"), J = b64("ffd8ff0a0b"), T = b64("ffd8ff0c");
const senden = (a = {}) => ({ p_token: mitglied, p_position: 1, p_photo: J, p_thumb: T, ...a });
await db.exec("update game_state set status = 'running', selfie_on = true, photos_delete_on = null where id = 1; delete from station_photos; delete from progress"); await geloest(1);
const r = await rpc(NR, senden()).catch(e => ({ fehler: e.message }));
ok(r && r.ok === true && !JSON.stringify(r).includes(team.code), "ein Mitglied reicht nach, ohne den Team-Code zu sehen", r);
ok(await eins("select encode(photo, 'hex') from station_photos where team_id = $1", [team.id]) === "ffd8ff0a0b", "das Foto liegt beim eigenen Team");
ok(await eins("select selfie_at is not null from progress where team_id = $1", [team.id]) === true, "der Foto-Schritt ist erledigt");
const r2 = await rpc(NR, senden({ p_photo: b64("ffd8ffee") })).catch(e => ({ fehler: e.message }));
ok(r2 && r2.ok === true && await eins("select encode(photo, 'hex') from station_photos where team_id = $1", [team.id]) === "ffd8ff0a0b", "ein vorhandenes Foto ersetzt es nie", r2);
for (const [was, a, soll] of [["Station nicht gelöst", { p_position: 2 }, /Erst das Rätsel/], ["fremdes Team", { p_token: fremder }, /Erst das Rätsel/], ["unbekannter Schlüssel", { p_token: tok(99) }, /Unbekanntes Gerät/],
  ["leerer Schlüssel", { p_token: "" }, /Unbekanntes Gerät/], ["kein Schlüssel", { p_token: null }, /Unbekanntes Gerät/], ["Station gibt es nicht", { p_position: 99 }, /gibt es nicht/]])
  ok(soll.test(await text(NR, senden(a)) || ""), "abgelehnt: " + was, await text(NR, senden(a)));
await db.exec("delete from station_photos");
for (const [was, a, soll] of [["kein JPEG", { p_photo: b64("89504e47") }, /kein JPEG/], ["Vorschau kein JPEG", { p_thumb: b64("89504e47") }, /kein JPEG/], ["kein Foto", { p_photo: null }, /kein JPEG/], ["kaputt", { p_photo: "%%%" }, /beschädigt/],
  ["zu groß", { p_photo: b64("ffd8ff" + "00".repeat(716800)) }, /zu groß/], ["Vorschau zu groß", { p_thumb: b64("ffd8ff" + "00".repeat(61440)) }, /zu groß/]])
  ok(soll.test(await text(NR, senden(a)) || ""), "abgelehnt: " + was, await text(NR, senden(a)));
await db.exec("update game_state set selfie_on = false where id = 1"); ok(/ausgeschaltet/.test(await text(NR, senden()) || ""), "abgelehnt: Gruppenfotos aus");
await db.exec("update game_state set selfie_on = true, photos_delete_on = (now() at time zone 'Europe/Prague')::date where id = 1"); ok(/Löschdatum/.test(await text(NR, senden()) || ""), "abgelehnt: Löschdatum erreicht");
ok(await eins("select count(*)::int from station_photos") === 0, "abgelehnte Fotos landen nirgends");
await db.exec("update game_state set photos_delete_on = null where id = 1; update participants set team_id = null where token = '" + mitglied + "'");
ok(/kein Team/.test(await text(NR, senden()) || ""), "abgelehnt: ohne Team");

console.log("## Rechte und Form");
const F = await q("select proname, prosecdef, proconfig, provolatile, has_function_privilege('anon', oid, 'execute') anon from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)", [["team_state", "admin_state", "admin_start", "sicherung_takt", NR]]);
ok(F.length === 5 && F.every(f => f.prosecdef && f.provolatile === "v" && (f.proconfig || []).includes("search_path=public")), "alle mit festem search_path, je einmal da", F);
ok(F.filter(f => !f.anon).map(f => f.proname).join() === "sicherung_takt", "nur sicherung_takt ist für die App gesperrt", F.filter(f => !f.anon).map(f => f.proname));
console.log(`${gut} ok, ${fehler.length} FEHLT`); process.exit(fehler.length ? 1 : 0);
