import crypto from "node:crypto";

export const SESSION_COOKIE = "lifehub_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export const PASSWORD_OWNER_SUB = "password:owner";

const MAX_FAILURES_PER_CLIENT = 5;
const MAX_FAILURES_GLOBAL = 30;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

type FailureEntry = { count: number; windowStart: number };
const globalForLogin = globalThis as unknown as { __lifeHubLoginFailures?: Map<string, FailureEntry> };

export function passwordAuthEnabled(): boolean {
  return (process.env.APP_PASSWORD?.trim() ?? "") !== "";
}

function signingKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(`life-hub-session|${process.env.SESSION_SECRET ?? ""}|${process.env.APP_PASSWORD ?? ""}`)
    .digest();
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = crypto.createHash("sha256").update(a).digest();
  const right = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(left, right);
}

export function passwordMatches(candidate: string): boolean {
  const expected = process.env.APP_PASSWORD?.trim() ?? "";
  return expected !== "" && safeEqual(candidate, expected);
}

export function createSessionToken(now = Date.now()): string {
  const payload = `v1.${now + SESSION_MAX_AGE_SECONDS * 1000}`;
  return `${payload}.${sign(payload)}`;
}

export function isValidSessionToken(token: string | undefined, now = Date.now()): boolean {
  if (!token || !passwordAuthEnabled()) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt < now) return false;
  const expected = Buffer.from(sign(`v1.${parts[1]}`));
  const actual = Buffer.from(parts[2]);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

export function sessionCookie(request: Request, token: string, maxAgeSeconds: number): string {
  const secure =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
    new URL(request.url).protocol === "https:";
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

function failures(): Map<string, FailureEntry> {
  globalForLogin.__lifeHubLoginFailures ??= new Map();
  return globalForLogin.__lifeHubLoginFailures;
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return request.headers.get("x-real-ip")?.trim() || forwarded?.at(-1) || "unknown";
}

function currentEntry(key: string, now: number): FailureEntry {
  const map = failures();
  const entry = map.get(key);
  if (!entry || now - entry.windowStart > FAILURE_WINDOW_MS) {
    const fresh = { count: 0, windowStart: now };
    map.set(key, fresh);
    return fresh;
  }
  return entry;
}

export function loginBlockedForSeconds(request: Request, now = Date.now()): number {
  let wait = 0;
  for (const [key, limit] of [
    [`client:${clientKey(request)}`, MAX_FAILURES_PER_CLIENT],
    ["global", MAX_FAILURES_GLOBAL],
  ] as const) {
    const entry = currentEntry(key, now);
    if (entry.count >= limit) {
      wait = Math.max(wait, Math.ceil((entry.windowStart + FAILURE_WINDOW_MS - now) / 1000));
    }
  }
  return wait;
}

export function recordLoginFailure(request: Request, now = Date.now()): void {
  currentEntry(`client:${clientKey(request)}`, now).count += 1;
  currentEntry("global", now).count += 1;
}

export function clearLoginFailures(request: Request): void {
  failures().delete(`client:${clientKey(request)}`);
}
