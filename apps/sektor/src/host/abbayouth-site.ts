/** AbbaYouth's real pages, search listings and figures, for Sektor's Pages, SEO and Dashboard. */
import type { D1Database } from "@cloudflare/workers-types";
import type { HostActor, HostPage, HostSiteAdapter, HostStat } from "@sektor/core";
import { agentRoles } from "./abbayouth-mcp";
import { CAN } from "./abbayouth/src/lib/auth.js";
import { edgePurge } from "./abbayouth/src/lib/edge.js";
import { audit, bust, putKv } from "./abbayouth/src/lib/store.js";

type Ctx = { waitUntil(p: Promise<unknown>): void; actor?: HostActor };

const refuse = (status: number, message: string) => Object.assign(new Error(message), { status });
const encode = (path: string) => `p_${btoa(path).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`;
const decode = (id: string) => atob(id.slice(2).replaceAll("-", "+").replaceAll("_", "/"));
const studio = (hash: string) => `/_ops/studio#/${hash}`;
const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;

// [title, path, studio page key, preview key, listed in search]
const FIXED: ReadonlyArray<readonly [string, string, string | null, string | null, boolean]> = [
  ["Home", "/", "home", "home", true],
  ["Dwell in the Light", "/ditl", "ditl", "ditl", true],
  ["Register", "/register", "register", "register", true],
  ["Event pass", "/qr", "pass", "pass", true],
  ["aboveall shop", "/aboveall", "shop", "aboveall", true],
  ["Purchase order", "/aboveall/po", null, null, true],
  ["Serve", "/serve", null, null, true],
  ["Privacy", "/privacy", null, null, false],
  ["Terms", "/terms", null, null, false],
];

async function staff(env: Record<string, unknown>, ctx: Ctx) {
  if (!ctx.actor) return { email: "", may: () => false };
  const who = await agentRoles(env, ctx.actor);
  return { email: who.email, may: (cap: keyof typeof CAN) => who.roles.some((role) => CAN[cap].includes(role)) };
}

async function products(db: D1Database) {
  const { results } = await db.prepare(
    "SELECT d.slug AS drop_slug, p.slug AS slug, p.name AS name FROM products p JOIN drops d ON d.id = p.drop_id WHERE d.status = 'published' AND p.active = 1 AND p.slug IS NOT NULL ORDER BY d.sort, p.sort, p.id",
  ).all<{ drop_slug: string; slug: string; name: string }>();
  return results;
}

async function pages(env: Record<string, unknown>, ctx: Ctx): Promise<HostPage[]> {
  const who = await staff(env, ctx);
  if (!who.may("studio")) return [];
  const site = who.may("site");
  const shop = who.may("shop");
  const fixed = FIXED.map(([title, path, key, preview, listed]): HostPage => {
    const allowed = key === "shop" ? shop : site;
    return {
      id: encode(path),
      title,
      path,
      ...(preview && allowed ? { previewUrl: `/_ops/preview/${preview}` } : {}),
      ...(key && allowed ? { editUrl: studio(`pages/${key}`) } : {}),
      ...(listed ? { seo: site ? "editable" : "listed" } : {}),
    };
  });
  const items = (await products(env.DB as D1Database)).map((p): HostPage => ({
    id: encode(`/aboveall/${p.drop_slug}/${p.slug}`),
    title: p.name,
    path: `/aboveall/${p.drop_slug}/${p.slug}`,
    ...(shop ? { previewUrl: `/_ops/preview/item/${p.drop_slug}/${p.slug}`, editUrl: studio("drops") } : {}),
    seo: shop ? "editable" : "listed",
  }));
  return [...fixed, ...items];
}

async function stats(env: Record<string, unknown>, ctx: Ctx): Promise<HostStat[]> {
  const who = await staff(env, ctx);
  const db = env.DB as D1Database;
  const out: HostStat[] = [];
  if (who.may("attendees") || who.may("door")) {
    const row = await db.prepare("SELECT COUNT(*) AS n, SUM(checked_in_at IS NOT NULL) AS inside FROM registrations").first<{ n: number; inside: number | null }>();
    out.push({ label: "Registered", value: String(row?.n ?? 0), hint: `${row?.inside ?? 0} checked in`, href: "/admin/host/desk" });
  }
  if (who.may("shop")) {
    const row = await db.prepare(
      "SELECT COUNT(*) AS n, SUM(status = 'proof') AS proofs, COALESCE(SUM(CASE WHEN status IN ('paid','collected') THEN subtotal ELSE 0 END), 0) AS paid FROM orders",
    ).first<{ n: number; proofs: number | null; paid: number }>();
    out.push({ label: "Orders", value: String(row?.n ?? 0), hint: `${row?.proofs ?? 0} payment proof(s) to check`, href: "/admin/host/studio" });
    out.push({ label: "Paid orders", value: rupiah(row?.paid ?? 0), href: "/admin/host/studio" });
  }
  return out;
}

async function updateSeo(env: Record<string, unknown>, id: string, seo: { title: string; description: string }, ctx: Ctx): Promise<void> {
  const who = await staff(env, ctx);
  const listed = (await pages(env, ctx)).find((page) => page.id === id);
  if (!listed) throw refuse(404, "that page is unknown");
  if (listed.seo !== "editable") throw refuse(403, "your AbbaYouth account can’t change this listing");
  const path = decode(id);
  const title = seo.title.replace(/\s+/g, " ").trim();
  const desc = seo.description.replace(/\s+/g, " ").trim();
  const db = env.DB as D1Database;
  if (title || desc) await putKv(env, `seo:${path}`, { title, desc }, who.email);
  else await db.prepare("DELETE FROM kv WHERE key = ?1").bind(`seo:${path}`).run();
  bust();
  await audit(env, who.email, "seo.edit", path);
  ctx.waitUntil(edgePurge(env, String(env.SITE_URL || "https://abbayouthpluit.com")));
}

export const abbaYouthSite: HostSiteAdapter = { pages, stats, updateSeo };
