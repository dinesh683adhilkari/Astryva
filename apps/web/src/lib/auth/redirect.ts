/**
 * Open-redirect protection for `next` / `redirectTo` parameters.
 *
 * Only same-origin relative paths are allowed. Anything that could leave the site —
 * absolute URLs, protocol-relative `//host`, backslash tricks (`/\host`), encoded variants,
 * control characters — falls back to the default. Auth-flow endpoints are also refused so a
 * crafted link cannot loop the user through /auth/callback.
 */

export const DEFAULT_AFTER_LOGIN = "/settings/profile";

const BLOCKED_PREFIXES = ["/auth/", "/api/", "/_next/"];
const MAX_LENGTH = 512;

export function safeNextPath(raw: unknown, fallback: string = DEFAULT_AFTER_LOGIN): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LENGTH) return fallback;

  let decoded = raw;
  try {
    // Decode repeatedly so %2F%2F / %5C variants are judged in their final form.
    for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(decoded); i++) decoded = decodeURIComponent(decoded);
  } catch {
    return fallback;
  }

  if (/[\u0000-\u001f\u007f]/.test(decoded) || decoded.includes("\\")) return fallback;
  if (!decoded.startsWith("/") || decoded.startsWith("//")) return fallback;

  let url: URL;
  try {
    url = new URL(decoded, "https://astryva.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "https://astryva.invalid") return fallback;
  if (BLOCKED_PREFIXES.some((p) => url.pathname === p.slice(0, -1) || url.pathname.startsWith(p))) return fallback;

  return `${url.pathname}${url.search}${url.hash}`;
}
