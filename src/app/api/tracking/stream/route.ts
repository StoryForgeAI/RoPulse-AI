import { NextRequest } from "next/server";
import { subscribeTracking, type TrackingUpdate } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Server-sent events for live snapshot and product-event updates. */
export function GET(request: NextRequest) {
  const universeId = (request.nextUrl.searchParams.get("universeId") || "").replace(/\D/g, "").slice(0, 20);
  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe?.();
        if (heartbeat) clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // The browser may already have closed the stream.
        }
      };

      send("ready", { universeId, at: new Date().toISOString() });
      unsubscribe = subscribeTracking((update: TrackingUpdate) => {
        if (universeId && update.universeId && update.universeId !== universeId) return;
        send("update", update);
      });
      heartbeat = setInterval(() => send("ping", { at: new Date().toISOString() }), 15_000);
      request.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      closed = true;
      unsubscribe?.();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
