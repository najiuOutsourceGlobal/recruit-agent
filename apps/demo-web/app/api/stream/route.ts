import { gatewayUrl } from "@/lib/server";

export const dynamic = "force-dynamic";
// Serverless hosts cap request time; the browser reconnects after it and the gateway replays the call.
export const maxDuration = 300;

/** Proxies the gateway's live event stream so the admin key never reaches the browser. */
export async function GET(req: Request) {
  const callId = new URL(req.url).searchParams.get("callId") ?? "";
  if (!/^call_[\w-]+$/.test(callId)) return new Response("bad call id", { status: 400 });
  const key = encodeURIComponent(process.env.GATEWAY_ADMIN_KEY ?? "");
  const upstream = await fetch(`${gatewayUrl()}/calls/${callId}/stream?key=${key}`, { signal: req.signal });
  if (!upstream.ok || !upstream.body) return new Response("stream unavailable", { status: 502 });
  return new Response(upstream.body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}
