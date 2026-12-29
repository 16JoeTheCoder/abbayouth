import type { D1Database } from "@cloudflare/workers-types";
import type { HostAdminPanel, HostAuthIdentity, Role } from "@sektor/core";
import { verifyCfAccessRequest, type CfAccessKvLike } from "../server/auth/cf-access";

// D1 role (migrations/0001_init.sql) to Sektor role, highest privilege first.
const ROLE_MAP: ReadonlyArray<readonly [string, Role]> = [
  ["creator", "owner"],
  ["admin", "editor"],
  ["shop_manager", "editor"],
  ["registration", "viewer"],
];

/**
 * Cloudflare Access adds its header only on the paths it protects (/admin, /scan ...), but its cookie covers the
 * whole domain. Sektor's API is not behind Access (public registration shares /api), so read the cookie too.
 * The token is verified the same way either way, and Sektor still demands same-origin for changes.
 */
export function withAccessHeader(req: Request): Request {
  if (req.headers.get("Cf-Access-Jwt-Assertion")) return req;
  const token = /(?:^|;\s*)CF_Authorization=([A-Za-z0-9._-]+)/.exec(req.headers.get("Cookie") ?? "")?.[1];
  return token ? new Request(req.url, { headers: { "Cf-Access-Jwt-Assertion": token } }) : req;
}

export async function abbaYouthAuthBridge(
  req: Request,
  env: Record<string, unknown>,
): Promise<HostAuthIdentity | null> {
  const v = await verifyCfAccessRequest(withAccessHeader(req), {
    teamDomain: String(env.ACCESS_TEAM_DOMAIN || ""),
    aud: String(env.ACCESS_AUD || ""),
    kv: env.KV as CfAccessKvLike | undefined,
  });
  if (!v) return null;

  // A person can hold several roles: the highest one sets the Sektor role.
  const { results } = await (env.DB as D1Database)
    .prepare("SELECT role FROM roles WHERE email = ?1")
    .bind(v.email)
    .all<{ role: string }>();
  const held = new Set(results.map((r) => r.role));
  const matched = ROLE_MAP.filter(([dbRole]) => held.has(dbRole));
  const top = matched[0];
  if (!top) return null;

  return {
    email: v.email,
    name: v.name,
    sektorRole: top[1],
    hostRoles: matched.map(([dbRole]) => dbRole),
    provider: "cf-access",
  };
}

export const ABBAYOUTH_ADMIN_PANELS: readonly HostAdminPanel[] = [
  {
    id: "desk",
    label: "Desk",
    group: "AbbaYouth Ops",
    icon: "clipboard-list",
    requiredRole: "viewer",
    mode: "iframe",
    src: "/_ops/desk",
    popoutUrl: "/desk",
    order: 10,
  },
  {
    id: "scan",
    label: "Scanner",
    group: "AbbaYouth Ops",
    icon: "scan-line",
    requiredRole: "viewer",
    mode: "iframe",
    src: "/_ops/scan",
    popoutUrl: "/scan",
    iframeAllow: "camera; clipboard-write",
    order: 20,
  },
  {
    id: "walkin",
    label: "Walk-ins",
    group: "AbbaYouth Ops",
    icon: "user-plus",
    requiredRole: "viewer",
    requiredHostRoles: ["creator", "admin", "registration"],
    mode: "iframe",
    src: "/_ops/walkin",
    popoutUrl: "/_ops/walkin",
    order: 30,
  },
  {
    id: "studio",
    label: "Studio",
    group: "AbbaYouth Ops",
    icon: "layout-dashboard",
    requiredRole: "editor",
    mode: "iframe",
    src: "/_ops/studio",
    popoutUrl: "/_ops/studio",
    order: 40,
  },
  {
    id: "po",
    label: "Purchase Orders",
    group: "aboveALL",
    icon: "receipt",
    requiredRole: "editor",
    mode: "iframe",
    src: "/_ops/po",
    popoutUrl: "/aboveall/po",
    order: 50,
  },
  {
    id: "staff",
    label: "Staff",
    group: "AbbaYouth Ops",
    icon: "Users",
    requiredRole: "owner",
    mode: "react", // host/StaffPanel.tsx, registered in sectors/custom/admin.ts
    order: 60,
  },
];

export const ABBAYOUTH_BACKUP_TABLES: readonly string[] = [
  "kv", "media", "roles", "audit", "form_versions", "registrations", "drops", "products",
  "variants", "orders", "order_items", "onsite_sales", "faqs", "music_tracks", "page_music",
  "qr_codes", "qr_scans", "drafts", "versions", "serve_signups", "staff_seen", "bulk_batches",
  "mcp_keys", "mcp_logs",
];
