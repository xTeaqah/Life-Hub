import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { isAllowedPushEndpoint, removeSubscription, saveSubscription } from "@/lib/push";

export const dynamic = "force-dynamic";

const subscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});

const unsubscribeSchema = z.object({ endpoint: z.string().url().max(2000) });

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = subscribeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isAllowedPushEndpoint(parsed.data.endpoint)) {
    return jsonPrivate({ error: "Invalid push subscription" }, 400);
  }

  await saveSubscription(viewer.ownerSub, {
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    userAgent: (request.headers.get("user-agent") ?? "").slice(0, 300),
  });
  return jsonPrivate({ ok: true });
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = unsubscribeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid request" }, 400);
  }

  await removeSubscription(viewer.ownerSub, parsed.data.endpoint);
  return jsonPrivate({ ok: true });
}
