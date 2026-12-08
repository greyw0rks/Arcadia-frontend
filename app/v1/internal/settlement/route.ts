import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { advance } from "../../../../lib/forecasting/competition";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const provided = Buffer.from(request.headers.get("authorization") || "");
  const authorized = [process.env.CRON_SECRET, process.env.ARCADIA_SETTLEMENT_SECRET].some((secret) => {
    if (!secret) return false;
    const expected = Buffer.from("Bearer " + secret);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  });
  if (!authorized) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { settleManagedCryptoMarkets } = await import("../../../../lib/forecasting/pm-amm");
  const crypto = await settleManagedCryptoMarkets().catch(() => ({ enabled: true, settled: 0, pending: 0, failed: 1 }));
  await advance();
  return Response.json({ ok: crypto.failed === 0, crypto }, { status: crypto.failed ? 503 : 200 });
}
