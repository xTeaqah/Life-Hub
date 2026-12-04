import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import {
  deleteTransaction,
  MoneyError,
  moveTransactionAccount,
  setIncomeOwed,
} from "@/lib/money";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const patchSchema = z.union([
  z.object({ countsTowardOwed: z.boolean() }),
  z.object({ paidFrom: z.enum(["bank", "cash"]) }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid transaction id" }, 400);
  }

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid transaction update" }, 400);
  }

  try {
    if ("paidFrom" in parsed.data) {
      await moveTransactionAccount(viewer.ownerSub, id, parsed.data.paidFrom);
    } else {
      await setIncomeOwed(viewer.ownerSub, id, parsed.data.countsTowardOwed);
    }
  } catch (error) {
    if (error instanceof MoneyError) return jsonPrivate({ error: error.message }, error.status);
    throw error;
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid transaction id" }, 400);
  }

  await deleteTransaction(viewer.ownerSub, id);

  return jsonPrivate(await loadHubSnapshot(viewer));
}
