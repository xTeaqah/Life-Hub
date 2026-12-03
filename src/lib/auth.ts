import { requireIdentity } from "../../cursor/identity";

export interface AuthenticatedViewer {
  ownerSub: string;
  name: string;
  email: string;
  simulated: boolean;
  stage: "production" | "preview";
}

export function jsonPrivate(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "private, no-store",
    },
  });
}

export function checkSameOrigin(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return null;
  }
  const origin = request.headers.get("origin");
  if (!origin) return null;

  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const expectedHost = hostHeader?.split(",")[0]?.trim() || requestUrl.host;
    if (originUrl.host !== expectedHost) {
      return jsonPrivate({ error: "Cross-origin request blocked" }, 403);
    }
  } catch {
    return jsonPrivate({ error: "Invalid origin header" }, 403);
  }
  return null;
}

export async function requireViewer(
  request: Request,
): Promise<AuthenticatedViewer | Response> {
  const csrfError = checkSameOrigin(request);
  if (csrfError) return csrfError;

  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return new Response(identity.body, {
      status: identity.status,
      headers: {
        "content-type": "application/json",
        "cache-control": "private, no-store",
      },
    });
  }

  if (identity.kind !== "person") {
    return jsonPrivate(
      { error: "A signed-in person is required to access Life Hub." },
      403,
    );
  }

  const ownerSub =
    identity.stage === "preview" ? `preview:${identity.sub}` : identity.sub;

  return {
    ownerSub,
    name: identity.name,
    email: identity.email,
    simulated: identity.simulated,
    stage: identity.stage,
  };
}
