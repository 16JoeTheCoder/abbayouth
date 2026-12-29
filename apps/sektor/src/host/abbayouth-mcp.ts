import type { D1Database } from "@cloudflare/workers-types";
import type { HostActor, HostMcpAction } from "@sektor/core";
import { TEXT_FILES } from "./abbayouth/src/lib/text.js";
import { CAN } from "./abbayouth/src/lib/auth.js";
import { HttpError } from "./abbayouth/src/lib/http.js";
import { TOOLS, execTool, isWriteCall } from "./abbayouth/src/routes/mcp.js";
import { pageOf } from "./abbayouth/src/routes/studio-v2.js";

const READ_ONLY = new Set(["site_overview", "site_search", "shop_catalog", "studio_endpoints"]);
// 'creator' is never handed to an agent, so the destructive 'purge' capability stays out of reach.
const FULL_AGENT_ROLES = ["admin", "shop_manager"];

type Args = Record<string, unknown>;

/** The AbbaYouth roles of whoever is really asking. Nothing is assumed when the caller is unknown. */
export async function agentRoles(env: Record<string, unknown>, actor: HostActor): Promise<{ email: string; roles: string[] }> {
  const db = env.DB as D1Database;
  let email = actor.email?.trim().toLowerCase() ?? "";
  if (!email && actor.ownerUserId) {
    const row = await db.prepare("SELECT email FROM sektor_users WHERE id = ?1").bind(actor.ownerUserId).first<{ email: string }>();
    email = row?.email.toLowerCase() ?? "";
    if (!email) return { email: "", roles: [] };
  }
  // A site token with no owning user can only be minted by a Sektor owner: it works like AbbaYouth's own MCP key.
  if (!email) return { email: `mcp:${actor.label}`, roles: actor.kind === "token" ? FULL_AGENT_ROLES : [] };

  const { results } = await db.prepare("SELECT role FROM roles WHERE email = ?1").bind(email).all<{ role: string }>();
  const held = [...new Set(results.map((r) => (r.role === "creator" ? "admin" : r.role)))];
  if (held.length) return { email, roles: held };
  return { email, roles: actor.role === "owner" ? FULL_AGENT_ROLES : [] };
}

const sectionCap = (page: unknown) => (["shop", "aboveall"].includes(String(page || "shop").trim().toLowerCase()) ? "shop" : "site");
const keysOf = (args: Args) => (Array.isArray(args.updates) ? args.updates.map((u: { key?: unknown } | null) => String(u?.key ?? "")) : []);

/** Capabilities this call needs, mirroring what the studio asks for. Most tools write straight to D1, so they are checked here. */
function capsFor(name: string, args: Args): (keyof typeof CAN)[] {
  const writes = isWriteCall(name, args);
  if (name.startsWith("shop_")) return ["shop"];
  if (name === "orders_manage") return args.action === "collect" || args.action === "undo_collect" ? ["collect"] : ["shop"];
  if (name === "registrations_manage") return args.action === "bulk_add" ? ["bulk"] : ["attendees"];
  if (name === "soft_run_manage") return ["bulk"];
  if (name === "content_update" && writes) return keysOf(args).map((key) => (pageOf("content", key) === "shop" ? "shop" : "site"));
  if (name === "page_text_update" && writes) {
    const files = TEXT_FILES as Record<string, string>;
    return keysOf(args).map((key) => (files[key.split("#")[0] ?? ""] === "shop" ? "shop" : "site"));
  }
  if (name === "sections_update" && writes) return [sectionCap(args.page)];
  // Reads, and studio_call (whose endpoints check their own capability), need studio access.
  return ["studio"];
}

export const ABBAYOUTH_MCP_ACTIONS: readonly HostMcpAction[] = TOOLS.map((t) => ({
  namespace: "abbayouth",
  name: t.name,
  description: t.description.slice(0, 120),
  kind: READ_ONLY.has(t.name) ? "read" : "write",
  requiredRole: READ_ONLY.has(t.name) ? "viewer" : "editor",
  inputSchema: t.inputSchema,
  // Listing calls run unasked. studio_call always asks: a GET there isn't guaranteed to be read-only.
  isReadCall: (args) => t.name !== "studio_call" && !isWriteCall(t.name, args),
  handler: async (args, env, ctx) => {
    if (!ctx.actor) return { error: "This Sektor version does not say who is asking, so AbbaYouth refused the action.", status: 403 };
    const { email, roles } = await agentRoles(env, ctx.actor);
    const has = (...want: string[]) => want.some((w) => roles.includes(w));
    if (!capsFor(t.name, args).every((cap) => has(...CAN[cap]))) {
      return { error: "your AbbaYouth account can’t do that", status: 403 };
    }
    try {
      return await execTool(t.name, args, new Request(String(env.SITE_URL || "https://abbayouthpluit.com")), env, ctx, { email, roles, has });
    } catch (error) {
      // A refusal ("order already decided") is an answer, not a server fault.
      if (error instanceof HttpError) return { error: error.message, status: error.status };
      throw error;
    }
  },
}));
