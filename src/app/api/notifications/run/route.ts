import crypto from "node:crypto";
import { z } from "zod";
import { runReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

const kindSchema = z.enum(["tasks", "tablets", "shift", "owed", "insights", "streak"]);

function authorised(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return Response.json({ error: "Scheduled reminders are not configured" }, { status: 503 });
  }
  if (!authorised(request, secret)) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }

  const kind = kindSchema.safeParse(new URL(request.url).searchParams.get("kind"));
  if (!kind.success) {
    return Response.json({ error: "kind must be tasks, tablets, shift, owed, insights or streak" }, { status: 400 });
  }

  const result = await runReminders(kind.data);
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
