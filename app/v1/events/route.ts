import type { NextRequest } from "next/server";
import { sessionKey } from "../../../lib/forecasting/auth";
import { advance, getDashboard } from "../../../lib/forecasting/competition";
import { transact } from "../../../lib/forecasting/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export function GET(request: NextRequest) {
  const key = sessionKey(request);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let last = "";
      const expires = Date.now() + 22_000;
      try {
        controller.enqueue(encoder.encode("retry: 3000\n\n"));
        while (!request.signal.aborted && Date.now() < expires) {
          await advance();
          const data = await transact((state) => {
            const view = getDashboard(state, key);
            return { xp: view.me?.xp ?? null, pending: view.me?.stats.pending ?? null, notifications: view.alerts.filter((alert) => !alert.read).length,
              duels: view.duels.map(({ id, completedAt, opponent, scores }) => ({ id, completedAt, opponent, xp: scores.map((score) => score.xp) })) };
          }, false);
          const json = JSON.stringify(data);
          if (json !== last) {
            controller.enqueue(encoder.encode(`event: progression\ndata: ${json}\n\n`));
            last = json;
          } else {
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
          }
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
      } catch {
        // Browser reconnect uses the same cookie-scoped stream after a transient failure.
      } finally {
        try { controller.close(); } catch { /* reader disconnected */ }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", "Access-Control-Allow-Origin": "*" } });
}
