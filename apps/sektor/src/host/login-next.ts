/**
 * The `next` value on /admin/login: only a path on this same site is ever followed. No imports, so Node can test it.
 */
export function safeNext(value: string | null | undefined, origin: string): string {
  const fallback = "/admin";
  if (!value || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return fallback;
  let url: URL;
  try { url = new URL(value, origin); } catch { return fallback; }
  const path = url.pathname;
  // "//host" (also reachable through "/..//host") would leave the site; /admin/login itself would loop.
  if (url.origin !== new URL(origin).origin || path.startsWith("//") || /^\/admin\/login\/*$/i.test(path)) return fallback;
  return path + url.search + url.hash;
}
