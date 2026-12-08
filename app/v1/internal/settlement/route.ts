import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { advance } from "../../../../lib/forecasting/competition";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const secret = process.env.ARCADIA_SETTLEMENT_SECRET;
  const expected = Buffer.from(secret ? `Bearer ${secret}` : "");
  const provided = Buffer.from(request.headers.get("authorization") || "");
  if (!secret || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  await advance();
  return Response.json({ ok: true });
}
