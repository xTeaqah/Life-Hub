import { checkSameOrigin, jsonPrivate } from "@/lib/auth";
import { sessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const csrfError = checkSameOrigin(request);
  if (csrfError) return csrfError;

  const response = jsonPrivate({ ok: true });
  response.headers.append("set-cookie", sessionCookie(request, "", 0));
  return response;
}
