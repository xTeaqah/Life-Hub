import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sendPushToOwner } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const result = await sendPushToOwner(viewer.ownerSub, {
    title: "Life Hub",
    body: "Notifications are working on this device.",
    url: "/",
    tag: "test",
  });

  if (result.sent === 0) {
    return jsonPrivate(
      {
        error: result.lastError
          ? `The push service rejected the message (${result.lastError}).`
          : "No registered device found. Turn notifications off and on again on this phone.",
      },
      502,
    );
  }
  return jsonPrivate(result);
}
