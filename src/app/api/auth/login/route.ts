import { z } from "zod";
import { checkSameOrigin, jsonPrivate, resolveAuthMode } from "@/lib/auth";
import {
  SESSION_MAX_AGE_SECONDS,
  clearLoginFailures,
  createSessionToken,
  loginBlockedForSeconds,
  passwordMatches,
  recordLoginFailure,
  sessionCookie,
} from "@/lib/session";

export const dynamic = "force-dynamic";

const loginSchema = z.object({ password: z.string().min(1).max(200) });

export async function POST(request: Request) {
  const csrfError = checkSameOrigin(request);
  if (csrfError) return csrfError;

  if (resolveAuthMode() !== "password") {
    return jsonPrivate({ error: "Password sign-in is not enabled" }, 404);
  }

  const blockedFor = loginBlockedForSeconds(request);
  if (blockedFor > 0) {
    const response = jsonPrivate(
      { error: `Too many attempts. Try again in ${Math.ceil(blockedFor / 60)} minute(s).` },
      429,
    );
    response.headers.set("retry-after", String(blockedFor));
    return response;
  }

  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Enter your password" }, 400);
  }

  if (!passwordMatches(parsed.data.password)) {
    recordLoginFailure(request);
    await new Promise((resolve) => setTimeout(resolve, 400));
    return jsonPrivate({ error: "Incorrect password" }, 401);
  }

  clearLoginFailures(request);
  const response = jsonPrivate({ ok: true });
  response.headers.append(
    "set-cookie",
    sessionCookie(request, createSessionToken(), SESSION_MAX_AGE_SECONDS),
  );
  return response;
}
