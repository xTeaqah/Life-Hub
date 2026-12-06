import { jsonPrivate, requireViewer } from "@/lib/auth";
import { adviceSchema } from "@/lib/forex/schemas";
import { buildForexState, takeAdvice } from "@/lib/forex/store";
import type { ForexPair } from "@/lib/forex/types";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = adviceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Pick a valid FX pair" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const result = await takeAdvice(viewer.ownerSub, parsed.data.pair as ForexPair);
  if (!result.ok) return jsonPrivate({ error: result.error }, 400);
  return jsonPrivate(await buildForexState(viewer.ownerSub));
}
