import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { toISODate } from "@/lib/format";
import { buildInvoiceDrafts } from "@/lib/invoice";
import {
  createAndRecordInvoice,
  listRecentInvoices,
  loadInvoiceProfile,
} from "@/lib/invoice-store";
import { loadHubSnapshot } from "@/lib/snapshot";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  client: z.string().trim().min(1).max(120),
  toEmail: z.string().trim().email().max(200),
  includeExpenses: z.boolean().default(false),
  includeExtras: z.boolean().default(false),
  notes: z.string().trim().max(1000).default(""),
  dueDays: z.number().int().min(0).max(90).default(14),
  fromName: z.string().trim().max(120).optional(),
  fromEmail: z.string().trim().email().max(200).or(z.literal("")).optional(),
  fromAddress: z.string().trim().max(400).optional(),
  paymentDetails: z.string().trim().max(1000).optional(),
});

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const snapshot = await loadHubSnapshot(viewer);
  const profile = await loadInvoiceProfile(
    viewer.ownerSub,
    snapshot.settings.displayName || viewer.name || "",
    viewer.email || "",
  );
  const drafts = buildInvoiceDrafts(snapshot.workSessions, snapshot.transactions);
  const recent = await listRecentInvoices(viewer.ownerSub);

  return jsonPrivate({
    today: snapshot.today,
    currency: snapshot.settings.currency,
    profile,
    drafts,
    recent,
  });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Check the invoice details" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const snapshot = await loadHubSnapshot(viewer);
  const data = parsed.data;

  try {
    const result = await createAndRecordInvoice({
      ownerSub: viewer.ownerSub,
      sessions: snapshot.workSessions,
      transactions: snapshot.transactions,
      client: data.client,
      includeExpenses: data.includeExpenses,
      includeExtras: data.includeExtras,
      toEmail: data.toEmail,
      currency: snapshot.settings.currency,
      issueDate: snapshot.today || toISODate(new Date()),
      dueDays: data.dueDays,
      notes: data.notes,
      profilePatch: {
        fromName: data.fromName,
        fromEmail: data.fromEmail,
        fromAddress: data.fromAddress,
        paymentDetails: data.paymentDetails,
      },
    });

    return jsonPrivate({
      invoice: result.invoice,
      saved: result.saved,
      html: result.html,
      mailto: result.mailto,
      profile: result.profile,
      drafts: buildInvoiceDrafts(snapshot.workSessions, snapshot.transactions),
      recent: await listRecentInvoices(viewer.ownerSub),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not create invoice";
    return jsonPrivate({ error: message }, 400);
  }
}
