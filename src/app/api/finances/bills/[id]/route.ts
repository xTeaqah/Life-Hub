import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { deleteBill, updateBill } from "@/lib/recurring-bills";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    category: z.string().trim().min(1).max(60),
    amount: z.number().positive().max(10_000_000),
    dayOfMonth: z.number().int().min(1).max(31),
    paidFrom: z.enum(["bank", "cash"]),
    enabled: z.boolean(),
  })
  .partial()
  .strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid bill id" }, 400);

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid bill" }, 400);

  if (!(await updateBill(viewer.ownerSub, id, parsed.data))) {
    return jsonPrivate({ error: "Bill not found" }, 404);
  }
  return jsonPrivate(await loadHubSnapshot(viewer));
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid bill id" }, 400);

  await deleteBill(viewer.ownerSub, id);
  return jsonPrivate(await loadHubSnapshot(viewer));
}
