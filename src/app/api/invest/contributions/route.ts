import { jsonPrivate, requireViewer } from "@/lib/auth";
import { contributionSchema } from "@/lib/invest/schemas";
import { addContribution, buildInvestState } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = contributionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid contribution" }, 400);

  await addContribution(viewer.ownerSub, parsed.data);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
