/**
 * AbbaYouth's real images in Sektor's Media tab.
 * - Uploaded photos (D1 `media` + R2): replacing makes a new photo and repoints every live use, so no cache serves the old one.
 * - Shipped files (/assets/*): replacing stores an R2 override that the Worker serves in place of the file. Restore deletes it.
 */
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { parseImage, type HostActor, type HostMediaAdapter, type HostMediaItem } from "@sektor/core";
import ASSETS from "./abbayouth-assets.json";
import { agentRoles } from "./abbayouth-mcp";
import { CAN } from "./abbayouth/src/lib/auth.js";
import { edgePurge } from "./abbayouth/src/lib/edge.js";
import { randomId } from "./abbayouth/src/lib/sign.js";
import { audit, bust } from "./abbayouth/src/lib/store.js";

export const OVERRIDE_PREFIX = "site-assets/";
const NOTE_FILE = "Visitors who already saw the old file may keep it for up to a week.";
const GROUPS: Record<string, string> = { tgbtg: "Shop photos", home: "Home page", brand: "Brand", og: "Link previews", icons: "App icons" };
// Where a photo's id can be referenced, as a quoted JSON string.
const REFERENCES = [["kv", "value"], ["drafts", "value_json"], ["drops", "copy"], ["form_versions", "definition"]] as const;

const refuse = (status: number, message: string) => Object.assign(new Error(message), { status });
const encode = (text: string) => btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const decode = (text: string) => atob(text.replaceAll("-", "+").replaceAll("_", "/"));
const bindings = (env: Record<string, unknown>) => ({ db: env.DB as D1Database, bucket: env.MEDIA as R2Bucket });

type Ctx = { waitUntil(p: Promise<unknown>): void; actor?: HostActor };
/** The parts of the Cloudflare Images binding used here. */
interface ImagesLike {
  input(source: ReadableStream<Uint8Array>): { transform(o: { width: number; fit: "scale-down" }): { output(o: { format: string; quality: number }): Promise<{ response(): Response }> } };
}

async function staff(env: Record<string, unknown>, ctx: Ctx) {
  if (!ctx.actor) throw refuse(403, "This Sektor version does not say who is asking.");
  const who = await agentRoles(env, ctx.actor);
  return { email: who.email, may: (cap: keyof typeof CAN) => who.roles.some((role) => CAN[cap].includes(role)) };
}

/** Shipped files grouped so that one picture's sizes (-640, -1200, -m, -s) are one entry. */
const FILE_GROUPS = new Map<string, { path: string; bytes: number }[]>();
for (const file of ASSETS as { path: string; bytes: number }[]) {
  const [, stem = file.path, ext = ""] = /^(.*?)(?:-(?:\d{3,4}|m|s))?\.(\w+)$/.exec(file.path) ?? [];
  const key = file.path.startsWith("assets/icons/") ? file.path : `${stem}.${ext.toLowerCase()}`;
  FILE_GROUPS.set(key, [...(FILE_GROUPS.get(key) ?? []), file]);
}
const folderOf = (key: string) => key.split("/")[1] ?? "";
const replaceableFile = (key: string) => /\.(webp|jpe?g|png)$/i.test(key) && folderOf(key) !== "icons";

function fileItem(key: string, overridden: number | null): HostMediaItem {
  const files = FILE_GROUPS.get(key)!;
  const largest = files.reduce((a, b) => (b.bytes > a.bytes ? b : a));
  return {
    id: `f_${encode(key)}`,
    name: key.split("/").slice(2).join("/") || key,
    group: GROUPS[folderOf(key)] ?? "Other files",
    url: `/${largest.path}${overridden ? `?v=${overridden}` : ""}`,
    bytes: largest.bytes,
    sizes: files.length,
    replaceable: replaceableFile(key),
    restorable: overridden !== null,
    note: NOTE_FILE,
  };
}

const uploadItem = (row: { id: string; name: string; bytes: number | null }, restorable: boolean): HostMediaItem => ({
  id: `u_${row.id}`, name: row.name, group: "Uploaded photos", url: `/img/${row.id}/480.webp`, ...(row.bytes ? { bytes: row.bytes } : {}), replaceable: true, restorable,
});

async function published(env: Record<string, unknown>, ctx: Ctx) {
  bust();
  ctx.waitUntil(edgePurge(env, String(env.SITE_URL || "https://abbayouthpluit.com")));
}

/** Points every live use of one photo at another and retires the old row. */
async function repoint(db: D1Database, from: string, to: string, toSource: string) {
  const [a, b] = [`"${from}"`, `"${to}"`];
  await db.batch([
    ...REFERENCES.map(([table, column]) =>
      db.prepare(`UPDATE ${table} SET ${column} = replace(${column}, ?1, ?2) WHERE instr(${column}, ?1) > 0${table === "kv" ? " AND key NOT LIKE 'media_prev:%'" : ""}`).bind(a, b)),
    db.prepare("UPDATE media SET source = 'replaced' WHERE id = ?1").bind(from),
    db.prepare("UPDATE media SET source = ?2 WHERE id = ?1").bind(to, toSource),
  ]);
}

export const abbaYouthMedia: HostMediaAdapter = {
  async list(env, ctx) {
    const who = await staff(env, ctx);
    if (!who.may("studio")) return [];
    const { db, bucket } = bindings(env);
    const overrides = new Map<string, number>();
    for (const object of (await bucket.list({ prefix: OVERRIDE_PREFIX })).objects) overrides.set(object.key.slice(OVERRIDE_PREFIX.length), object.uploaded.getTime());
    const [rows, previous] = await Promise.all([
      db.prepare("SELECT id, name, bytes FROM media WHERE source != 'replaced' ORDER BY created_at DESC, name").all<{ id: string; name: string; bytes: number | null }>(),
      db.prepare("SELECT key FROM kv WHERE key LIKE 'media_prev:%'").all<{ key: string }>(),
    ]);
    const restorable = new Set(previous.results.map((row) => row.key.slice("media_prev:".length)));
    return [
      ...rows.results.map((row) => uploadItem(row, restorable.has(row.id))),
      ...[...FILE_GROUPS].map(([key, files]) => fileItem(key, files.map((f) => overrides.get(f.path)).find((at) => at !== undefined) ?? null)),
    ];
  },

  async replace(env, id, file, ctx) {
    const who = await staff(env, ctx);
    const { db, bucket } = bindings(env);
    const images = env.IMAGES as ImagesLike | undefined;
    const value = id.slice(2);

    if (id.startsWith("u_")) {
      if (!who.may("site")) throw refuse(403, "your AbbaYouth account can’t change site photos");
      const old = await db.prepare("SELECT id, name, source FROM media WHERE id = ?1 AND source != 'replaced'").bind(value).first<{ id: string; name: string; source: string }>();
      if (!old) throw refuse(404, "that photo is missing");
      const next = `m-${randomId(12)}`;
      await bucket.put(`orig/${next}`, file.bytes, { httpMetadata: { contentType: file.mime } });
      await db.batch([
        db.prepare("INSERT INTO media (id, name, type, width, height, bytes, source, created_at, created_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'upload', ?7, ?8)")
          .bind(next, old.name, file.mime, file.width, file.height, file.bytes.byteLength, Date.now(), who.email),
        db.prepare("INSERT INTO kv (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)")
          .bind(`media_prev:${next}`, JSON.stringify({ id: old.id, source: old.source }), Date.now(), who.email),
      ]);
      await repoint(db, old.id, next, "upload");
      await audit(env, who.email, "media.replace", next, { replaced: old.id });
      await published(env, ctx);
      return uploadItem({ id: next, name: old.name, bytes: file.bytes.byteLength }, true);
    }

    const key = id.startsWith("f_") ? decode(value) : "";
    const files = FILE_GROUPS.get(key);
    if (!files || !replaceableFile(key)) throw refuse(404, "that file can’t be replaced");
    if (!who.may(folderOf(key) === "tgbtg" ? "shop" : "site")) throw refuse(403, "your AbbaYouth account can’t change that picture");
    if (!images) throw new Error("The IMAGES binding is missing.");
    const format = /\.png$/i.test(key) ? "image/png" : /\.jpe?g$/i.test(key) ? "image/jpeg" : "image/webp";
    // Each size keeps its own width. Everything is prepared before anything is written.
    const copies: { path: string; data: ArrayBuffer }[] = [];
    for (const target of files) {
      const current = await (env.ASSETS as Env["ASSETS"]).fetch(`https://assets.local/${target.path}`);
      const width = current.ok ? parseImage(new Uint8Array(await current.arrayBuffer()))?.width : undefined;
      if (!width) throw new Error(`Could not read ${target.path}.`);
      const source = new Blob([file.bytes as Uint8Array<ArrayBuffer>]).stream();
      const out = await images.input(source).transform({ width, fit: "scale-down" }).output({ format, quality: 82 });
      copies.push({ path: target.path, data: await out.response().arrayBuffer() });
    }
    for (const copy of copies) await bucket.put(OVERRIDE_PREFIX + copy.path, copy.data, { httpMetadata: { contentType: format } });
    await audit(env, who.email, "asset.replace", key, { sizes: copies.length });
    await published(env, ctx);
    return fileItem(key, Date.now());
  },

  async restore(env, id, ctx) {
    const who = await staff(env, ctx);
    const { db, bucket } = bindings(env);
    const value = id.slice(2);
    if (id.startsWith("u_")) {
      if (!who.may("site")) throw refuse(403, "your AbbaYouth account can’t change site photos");
      const saved = await db.prepare("SELECT value FROM kv WHERE key = ?1").bind(`media_prev:${value}`).first<{ value: string }>();
      if (!saved) throw refuse(404, "there is nothing to restore");
      const previous = JSON.parse(saved.value) as { id: string; source: string };
      await repoint(db, value, previous.id, previous.source);
      await db.prepare("DELETE FROM kv WHERE key = ?1").bind(`media_prev:${value}`).run();
      await audit(env, who.email, "media.restore", previous.id, { replaced: value });
      await published(env, ctx);
      const row = await db.prepare("SELECT id, name, bytes FROM media WHERE id = ?1").bind(previous.id).first<{ id: string; name: string; bytes: number | null }>();
      const older = await db.prepare("SELECT 1 AS found FROM kv WHERE key = ?1").bind(`media_prev:${previous.id}`).first();
      return uploadItem(row!, older !== null);
    }
    const key = id.startsWith("f_") ? decode(value) : "";
    const files = FILE_GROUPS.get(key);
    if (!files) throw refuse(404, "that file is unknown");
    if (!who.may(folderOf(key) === "tgbtg" ? "shop" : "site")) throw refuse(403, "your AbbaYouth account can’t change that picture");
    await bucket.delete(files.map((f) => OVERRIDE_PREFIX + f.path));
    await audit(env, who.email, "asset.restore", key);
    await published(env, ctx);
    return fileItem(key, null);
  },
};
