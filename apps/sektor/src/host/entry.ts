/**
 * Worker entry: Sektor's worker with two AbbaYouth rules in front of it. Site-owned, so upgrades keep it.
 */
import worker from "../worker";
import { abbaYouthAuthBridge } from "./abbayouth-auth";

/** Old AbbaYouth addresses under /admin, which Sektor Admin now owns. */
const AFTER_SIGN_IN = new Set(["/desk", "/scan"]);

const route = (url: URL) => {
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch { /* keep as sent */ }
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
};

export default {
  async fetch(req: Request, env: Env, ctx: Parameters<typeof worker.fetch>[2]): Promise<Response> {
    const url = new URL(req.url);
    const path = route(url);

    // Nobody can claim an empty install: only a signed-in AbbaYouth creator or admin may set up the first owner.
    if (req.method === "POST" && path === "/api/auth/setup") {
      const who = await abbaYouthAuthBridge(req, env as unknown as Record<string, unknown>);
      if (who?.sektorRole !== "owner") {
        return Response.json({ ok: false, error: { code: "FORBIDDEN", message: "Sign in through AbbaYouth first." } }, { status: 403 });
      }
    }

    if (req.method === "GET") {
      // Staff apps send people to /admin?next=/desk to sign in through Access; send them on their way.
      const next = url.searchParams.get("next") ?? "";
      if (path === "/admin" && AFTER_SIGN_IN.has(next)) return Response.redirect(new URL(next, url).href, 302);
      if (path === "/admin/walkin") return Response.redirect(new URL("/_ops/walkin", url).href, 302);
    }
    return worker.fetch(req, env as never, ctx);
  },
  scheduled: worker.scheduled,
};
