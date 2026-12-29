// /admin/login against the built Worker and a throwaway local D1. Build first: corepack pnpm -r build
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "../apps/sektor");
const state = mkdtempSync(join(tmpdir(), "abbayouth-login-"));
const wranglerBin = join(appDir, "node_modules/wrangler/bin/wrangler.js");
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
const wrangler = (...args) => execFileSync(process.execPath, [wranglerBin, ...args, "--local", "--persist-to", state], { cwd: appDir, env, stdio: "pipe" });
const freePort = () => new Promise((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

// Throwaway accounts that exist only in the temporary database.
const password = randomBytes(12).toString("base64url");
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 25000, 32, "sha256");
const userSql = (role) => `INSERT INTO sektor_users (id, email, name, role, pw_hash, pw_salt, pw_iters, created_at) VALUES ('usr_${role}', '${role}@test.invalid', '${role}', '${role}', '${hash.toString("base64")}', '${salt.toString("base64")}', 25000, '2026-01-01T00:00:00.000Z');`;

wrangler("d1", "migrations", "apply", "ditl");
const port = await freePort();
const child = spawn(process.execPath, [wranglerBin, "dev", "--port", String(port), "--inspector-port", String(await freePort()), "--ip", "127.0.0.1", "--persist-to", state, "--show-interactive-dev-session=false"], { cwd: appDir, env });
let log = "";
child.stdout.on("data", (chunk) => (log += chunk));
child.stderr.on("data", (chunk) => (log += chunk));
const base = `http://127.0.0.1:${port}`;
const get = (path, cookie) => fetch(base + path, { redirect: "manual", headers: cookie ? { Cookie: cookie } : {} });
const post = (path, body, cookie, origin = base) => fetch(base + path, {
  method: "POST", redirect: "manual", body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
});

try {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try { if ((await get("/api/auth/status")).ok) break; } catch { /* not up yet */ }
    assert.ok(Date.now() < deadline, `Worker did not start.\n${log.slice(-3000)}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const seed = join(state, "seed.sql");
  writeFileSync(seed, ["owner", "editor"].map(userSql).join("\n") + "\nINSERT INTO roles (email, role, added_at, added_by) VALUES ('boss@test.invalid', 'creator', 1, 'seed'), ('door@test.invalid', 'registration', 1, 'seed');");
  wrangler("d1", "execute", "ditl", "--file", seed);

  const page = await get("/admin/login");
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /data-testid="login-form"/);
  assert.match(html, /Continue with Google/);
  assert.doesNotMatch(html, /id="admin"|Loading the admin/);
  console.log("ok - /admin/login is 200 without the admin shell");

  const other = await get("/admin/settings/users");
  assert.equal(other.status, 200);
  assert.match(await other.text(), /id="admin"/);
  console.log("ok - the admin catch-all still serves other /admin paths");

  assert.equal((await post("/api/auth/login", { email: "owner@test.invalid", password: "wrong-password" })).status, 401);
  const signIn = async (role) => {
    const res = await post("/api/auth/login", { email: `${role}@test.invalid`, password });
    assert.equal(res.status, 200);
    return res.headers.get("set-cookie").split(";")[0];
  };
  const owner = await signIn("owner");
  const editor = await signIn("editor");
  console.log("ok - password sign-in");

  for (const [query, location] of [["", "/admin"], ["?next=%2Fadmin%2Fpages", "/admin/pages"], ["?next=https%3A%2F%2Fevil.example", "/admin"], ["?next=%2F%2Fevil.example", "/admin"]]) {
    const res = await get("/admin/login" + query, owner);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), location);
  }
  console.log("ok - a signed-in user is redirected, same-origin next only");

  assert.equal((await get("/api/host/staff")).status, 401);
  assert.equal((await get("/api/host/staff", editor)).status, 403);
  assert.equal((await post("/api/host/staff", { email: "door@test.invalid", role: "admin" }, editor)).status, 403);
  assert.equal((await post("/api/host/staff", { email: "door@test.invalid", role: "admin" }, owner, "https://evil.example")).status, 403);
  assert.equal((await post("/api/host/staff", { email: "door@test.invalid", role: "shop_manager" }, owner)).status, 200);
  assert.equal((await post("/api/host/staff", { email: "boss@test.invalid", remove: true }, owner)).status, 409);
  const staff = await (await get("/api/host/staff", owner)).json();
  assert.deepEqual(staff.roles.map((r) => `${r.email}:${r.role}`), ["boss@test.invalid:creator", "door@test.invalid:shop_manager"]);
  const panels = async (cookie) => (await (await get("/api/host/panels", cookie)).json()).data.map((p) => p.id);
  assert.ok((await panels(owner)).includes("staff"));
  assert.ok(!(await panels(editor)).includes("staff"));
  console.log("ok - staff list is owner-only and keeps the creator");
} catch (error) {
  console.error(log.split("\n").filter((line) => /error|exception/i.test(line)).slice(-15).join("\n"));
  throw error;
} finally {
  if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGKILL");
  try { rmSync(state, { recursive: true, force: true }); } catch { /* windows lock */ }
}
