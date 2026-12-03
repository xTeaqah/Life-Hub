import { jsonPrivate, requireViewer } from "@/lib/auth";
import { barcodeSchema, lookupBarcode } from "@/lib/food";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { code } = await context.params;
  if (!barcodeSchema.safeParse(code).success) {
    return jsonPrivate({ error: "Barcode must be 8 to 14 digits" }, 400);
  }

  try {
    const product = await lookupBarcode(code);
    if (!product) {
      return jsonPrivate(
        { error: "No nutrition data found for that barcode. You can log it manually." },
        404,
      );
    }
    return jsonPrivate({ product });
  } catch {
    return jsonPrivate(
      { error: "The food database is unavailable right now. Try again or log manually." },
      502,
    );
  }
}
