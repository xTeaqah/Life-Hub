import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { saveInvoiceProfile } from "@/lib/invoice-store";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

const schema = z.object({
  fromName: z.string().trim().max(120).optional(),
  fromEmail: z.string().trim().email().max(200).or(z.literal("")).optional(),
  fromAddress: z.string().trim().max(400).optional(),
  paymentDetails: z.string().trim().max(1000).optional(),
  clientEmail: z
    .object({
      client: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(200).or(z.literal("")),
    })
    .optional(),
});

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid invoice profile" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const profile = await saveInvoiceProfile(viewer.ownerSub, parsed.data);
  return jsonPrivate({ profile });
}
