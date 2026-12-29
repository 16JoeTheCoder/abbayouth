/**
 * AbbaYouth Pluit HostAdapter: the existing AbbaYouth Worker plugged into Sektor.
 * Site-owned; core upgrades never overwrite this file.
 */
import type { HostAdapter, HostDoctorCheck } from "@sektor/core";
import { shouldRunHourlyMaintenance } from "../worker";
import { ABBAYOUTH_ADMIN_PANELS, ABBAYOUTH_BACKUP_TABLES, abbaYouthAuthBridge } from "./abbayouth-auth";
import { ABBAYOUTH_MCP_ACTIONS } from "./abbayouth-mcp";
import { OVERRIDE_PREFIX, abbaYouthMedia } from "./abbayouth-media";
import { abbaYouthSite } from "./abbayouth-site";
import { scheduled as abbaYouthScheduled } from "./abbayouth/src/cron.js";
import abbaYouth from "./abbayouth/src/index.js";

// Sektor Admin owns /admin, so AbbaYouth's staff apps are reached through /_ops/* aliases.
const OPS_ROUTES: Readonly<Record<string, string>> = {
  "/_ops/desk": "/desk",
  "/_ops/scan": "/scan",
  "/_ops/walkin": "/admin/walkin",
  "/_ops/studio": "/admin",
  "/_ops/po": "/aboveall/po",
  // the AbbaYouth Worker serves this file from its API
  "/_ops/export/stock-template.csv": "/api/admin/export/stock-template.csv",
};

/** Redirect targets that would otherwise leave the ops iframe for a Sektor route. */
const OPS_REDIRECTS: Readonly<Record<string, string>> = {
  "/admin": "/_ops/studio",
  "/desk": "/_ops/desk",
  "/scan": "/_ops/scan",
  "/admin/walkin": "/_ops/walkin",
};

/** A 404 under these stays AbbaYouth's answer; any other 404 falls through to Sektor CMS pages. */
const HOST_OWNED = /^\/(?:_pages|img|qr|files|api|_ops)(?:\/|$)/;

const isOpsPath = (pathname: string) => pathname === "/_ops" || pathname.startsWith("/_ops/");

function opsTarget(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/_ops/preview" || path.startsWith("/_ops/preview/")) return `/admin${path.slice("/_ops".length)}`;
  return OPS_ROUTES[path] ?? null;
}

/** Lets an AbbaYouth page sit inside the Sektor Admin iframe without weakening anything outside /_ops. */
function frameForOps(res: Response, requestUrl: URL): Response {
  const headers = new Headers(res.headers);
  headers.set("X-Frame-Options", "SAMEORIGIN");
  const csp = headers.get("Content-Security-Policy");
  if (csp) headers.set("Content-Security-Policy", csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));

  const location = headers.get("Location");
  if (location && res.status >= 300 && res.status < 400) {
    const target = new URL(location, requestUrl);
    const alias = target.origin === requestUrl.origin ? OPS_REDIRECTS[target.pathname] : undefined;
    if (alias) {
      target.pathname = alias;
      headers.set("Location", target.toString());
    }
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function healthChecks(env: Record<string, unknown>): Promise<HostDoctorCheck[]> {
  const db = env.DB as Env["DB"] | undefined;
  const count = async (table: "roles" | "sektor_pages"): Promise<HostDoctorCheck> => {
    const name = `d1.${table}`;
    if (!db) return { name, ok: false, detail: "DB binding is missing." };
    try {
      const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
      return { name, ok: true, detail: `${row?.n ?? 0} row(s)` };
    } catch (error) {
      return { name, ok: false, detail: error instanceof Error ? error.message : "Query failed." };
    }
  };
  const present = ["MEDIA", "KV", "IMAGES", "CF_VERSION_METADATA", "ACCESS_TEAM_DOMAIN"].map((key) => ({
    name: `env.${key}`,
    ok: Boolean(env[key]),
    detail: env[key] ? "present" : "missing",
  }));
  return [await count("roles"), await count("sektor_pages"), ...present];
}

export const hostAdapter: HostAdapter = {
  id: "abbayouth",
  name: "AbbaYouth Pluit",
  adminBasePath: "/admin",
  ownsSeo: true,
  csrfBypassPrefixes: ["/api/mcp", "/api/register", "/api/pass/", "/api/lost", "/api/serve", "/api/shop/", "/api/po/", "/api/batch/", "/api/scan/", "/api/studio/", "/api/admin/"],
  authBridge: abbaYouthAuthBridge,
  adminPanels: [...ABBAYOUTH_ADMIN_PANELS],
  mcpActions: [...ABBAYOUTH_MCP_ACTIONS],
  backupTables: [...ABBAYOUTH_BACKUP_TABLES],
  media: abbaYouthMedia,
  site: abbaYouthSite,
  // AbbaYouth's pages: a redirect rule must not be able to take registration or the shop offline.
  protectedPaths: ["/", "/ditl", "/register", "/quick-register", "/serve", "/privacy", "/terms", "/qr", "/lost", "/po", "/shop/", "/aboveall/", "/desk", "/scan", "/studio/", "/p/", "/o/", "/b/", "/q/", "/img/", "/assets/", "/files/", "/music/", "/_ops/", "/_pages/"],

  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // A picture replaced in Media wins over the shipped file.
    if (url.pathname.startsWith("/assets/")) {
      const replaced = await (env.MEDIA as Env["MEDIA"]).get(OVERRIDE_PREFIX + url.pathname.slice(1));
      if (!replaced) return (env.ASSETS as Env["ASSETS"]).fetch(req as never) as unknown as Promise<Response>;
      const headers = { "Content-Type": replaced.httpMetadata?.contentType ?? "image/webp", "Cache-Control": "public, max-age=300", ETag: replaced.httpEtag };
      if (req.headers.get("If-None-Match") === replaced.httpEtag) return new Response(null, { status: 304, headers });
      return new Response(replaced.body as unknown as ReadableStream, { headers });
    }
    const ops = isOpsPath(url.pathname);
    let forwarded = req;
    if (ops) {
      const target = opsTarget(url.pathname);
      if (!target) return null;
      const rewritten = new URL(url);
      rewritten.pathname = target;
      forwarded = new Request(rewritten, req);
    }
    const res = await abbaYouth.fetch(forwarded, env, ctx);
    if (ops) return frameForOps(res, url);
    if (res.status === 404 && !HOST_OWNED.test(url.pathname)) return null;
    return res;
  },

  async apiFallback(req, env, ctx) {
    return await abbaYouth.fetch(req, env, ctx);
  },

  edgeCachePolicy: {
    // AbbaYouth runs its own short page cache (lib/edge.js).
    shouldCachePath: () => false,
    cacheVersionKey: (env) => String((env.CF_VERSION_METADATA as { id?: string } | undefined)?.id || "dev").slice(0, 8),
  },

  async scheduled(controller, env, _ctx, runSektorMaintenance) {
    await abbaYouthScheduled(controller, env);
    // Only the 5-minute cron drives Sektor, so 19:00 UTC doesn't run maintenance twice.
    if (controller.cron === "*/5 * * * *" && shouldRunHourlyMaintenance(controller.scheduledTime)) {
      await runSektorMaintenance();
    }
  },

  healthChecks,
};
