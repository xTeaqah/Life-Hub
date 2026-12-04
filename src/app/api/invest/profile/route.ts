import { jsonPrivate, requireViewer } from "@/lib/auth";
import { profileSchema } from "@/lib/invest/schemas";
import { buildInvestState, saveProfile } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = profileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid investor profile" }, 400);

  await saveProfile(viewer.ownerSub, parsed.data);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
