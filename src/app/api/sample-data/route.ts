import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { clearSampleDataForUser, seedSampleDataForUser } from "@/lib/seed";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  action: z.enum(["clear", "seed"]),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = await request.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid action" }, 400);
  }

  if (parsed.data.action === "clear") {
    await clearSampleDataForUser(viewer.ownerSub);
  } else {
    await seedSampleDataForUser(viewer.ownerSub);
  }

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
