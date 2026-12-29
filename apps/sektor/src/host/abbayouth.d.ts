// Types for the vendored AbbaYouth Worker modules.
declare module "*/abbayouth/src/index.js" {
  const worker: {
    fetch(req: Request, env: Record<string, unknown>, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response>;
    scheduled(event: { cron: string; scheduledTime: number }, env: Record<string, unknown>, ctx: { waitUntil(p: Promise<unknown>): void }): void;
  };
  export default worker;
}
declare module "*/abbayouth/src/cron.js" {
  export function scheduled(event: { cron: string; scheduledTime: number }, env: Record<string, unknown>): Promise<void>;
}
declare module "*/abbayouth/src/lib/text.js" {
  export const TEXT_FILES: Record<string, string>;
}
declare module "*/abbayouth/src/lib/auth.js" {
  export const CAN: Record<"studio" | "attendees" | "bulk" | "form" | "site" | "shop" | "door" | "collect" | "settings" | "shopSettings" | "roles" | "purge" | "audit", string[]>;
}
declare module "*/abbayouth/src/lib/http.js" {
  export class HttpError extends Error { status: number; }
}
declare module "*/abbayouth/src/routes/staff.js" {
  export function staff(req: Request, env: Record<string, unknown>, whoami: () => Promise<{ email: string; role: string } | null>): Promise<Response>;
}
declare module "*/abbayouth/src/routes/studio-v2.js" {
  export function pageOf(entity: string, key: string): string | null | undefined;
}
declare module "*/abbayouth/src/lib/edge.js" {
  export function edgePurge(env: Record<string, unknown>, origin: string): Promise<void>;
}
declare module "*/abbayouth/src/lib/sign.js" {
  export function randomId(length?: number): string;
}
declare module "*/abbayouth/src/lib/store.js" {
  export function audit(env: Record<string, unknown>, actor: string, action: string, target?: string | null, detail?: unknown): Promise<unknown>;
  export function bust(): void;
  export function putKv(env: Record<string, unknown>, key: string, value: unknown, actor?: string | null): Promise<void>;
}
declare module "*/abbayouth/src/routes/mcp.js" {
  export const TOOLS: ReadonlyArray<{ name: string; description: string; inputSchema: Record<string, unknown> }>;
  export function isWriteCall(name: string, args: unknown): boolean;
  export function execTool(
    name: string,
    args: Record<string, unknown>,
    req: Request,
    env: Record<string, unknown>,
    ctx: { waitUntil(p: Promise<unknown>): void },
    user: { email: string; roles: string[]; has: (...want: string[]) => boolean },
  ): Promise<unknown>;
}
