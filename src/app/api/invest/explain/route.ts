import { jsonPrivate, requireViewer } from "@/lib/auth";
import { buildFacts, explainerEnabled, explainForOwner } from "@/lib/invest/explain";
import { buildInvestState } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  if (!explainerEnabled()) {
    return jsonPrivate({ error: "AI explanations are not set up yet." }, 503);
  }

  const state = await buildInvestState(viewer.ownerSub);
  if (!state.profile) return jsonPrivate({ error: "Create your plan first." }, 400);
  if (state.holdings.length === 0) {
    return jsonPrivate({ error: "Add a holding first so there is something to explain." }, 400);
  }

  const text = await explainForOwner(viewer.ownerSub, buildFacts({ ...state, profile: state.profile }));
  if (!text) {
    return jsonPrivate({ error: "The explanation could not be generated. Please try again." }, 502);
  }
  return jsonPrivate({ text });
}
