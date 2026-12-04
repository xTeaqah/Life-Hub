import crypto from "node:crypto";
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";
import { sql } from "./db";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

const ALLOWED_PUSH_HOSTS = [
  "fcm.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com",
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
];

const globalForPush = globalThis as unknown as { __lifeHubVapid?: Promise<string> };

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") return false;
    return ALLOWED_PUSH_HOSTS.some((host) =>
      host.startsWith(".") ? url.hostname.endsWith(host) : url.hostname === host,
    );
  } catch {
    return false;
  }
}

const DEFAULT_VAPID_SUBJECT = "mailto:life-hub@example.com";

/** web-push needs a mailto: or https: URL, but people naturally set a bare email address. */
export function normalizeVapidSubject(value: string | undefined): string {
  const subject = value?.trim() ?? "";
  if (subject === "") return DEFAULT_VAPID_SUBJECT;
  if (/^https?:\/\//i.test(subject)) return subject;
  const email = subject.replace(/^mailto:/i, "");
  return /^[^\s@]+@[^\s@]+$/.test(email) ? `mailto:${email}` : DEFAULT_VAPID_SUBJECT;
}

export function ensureVapid(): Promise<string> {
  globalForPush.__lifeHubVapid ??= loadVapid().catch((error: unknown) => {
    globalForPush.__lifeHubVapid = undefined;
    throw error;
  });
  return globalForPush.__lifeHubVapid;
}

async function loadVapid(): Promise<string> {
  const read = () =>
    sql<{ public_key: string; private_key: string }>(
      "select public_key, private_key from push_vapid_keys where id = 1",
    );

  let rows = await read();
  if (rows.length === 0) {
    const keys = generateVAPIDKeys();
    await sql(
      `insert into push_vapid_keys (id, public_key, private_key) values (1, $1, $2)
       on conflict (id) do nothing`,
      [keys.publicKey, keys.privateKey],
    );
    rows = await read();
  }

  const row = rows[0];
  setVapidDetails(
    normalizeVapidSubject(process.env.VAPID_SUBJECT),
    row.public_key,
    row.private_key,
  );
  return row.public_key;
}

export async function saveSubscription(
  ownerSub: string,
  sub: { endpoint: string; p256dh: string; auth: string; userAgent: string },
): Promise<void> {
  await sql(
    `insert into push_subscriptions (id, owner_sub, endpoint, p256dh, auth, user_agent)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (endpoint) do update set
       owner_sub = excluded.owner_sub,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent`,
    [crypto.randomUUID(), ownerSub, sub.endpoint, sub.p256dh, sub.auth, sub.userAgent],
  );
}

export async function removeSubscription(ownerSub: string, endpoint: string): Promise<void> {
  await sql("delete from push_subscriptions where owner_sub = $1 and endpoint = $2", [
    ownerSub,
    endpoint,
  ]);
}

export async function sendPushToOwner(
  ownerSub: string,
  payload: PushPayload,
): Promise<{ sent: number; removed: number; failed: number; lastError?: string }> {
  await ensureVapid();
  const subs = await sql<{ id: string; endpoint: string; p256dh: string; auth: string }>(
    "select id, endpoint, p256dh, auth from push_subscriptions where owner_sub = $1",
    [ownerSub],
  );

  let sent = 0;
  let removed = 0;
  let failed = 0;
  let lastError: string | undefined;
  for (const sub of subs) {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: 3600, urgency: "normal" },
      );
      sent += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await sql("delete from push_subscriptions where id = $1", [sub.id]);
        removed += 1;
      } else {
        failed += 1;
        const host = new URL(sub.endpoint).hostname;
        const body = (error as { body?: string }).body ?? (error as Error).message;
        lastError = `${host} responded ${status ?? "with an error"}: ${String(body).slice(0, 160)}`;
        console.error("[push] delivery failed", lastError);
      }
    }
  }
  return { sent, removed, failed, lastError };
}
