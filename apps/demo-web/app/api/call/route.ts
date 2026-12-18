import { NextResponse } from "next/server";
import { adminHeaders, gatewayUrl } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Post-call result for the demo: answers, booking, disposition. */
export async function GET(req: Request) {
  const callId = new URL(req.url).searchParams.get("callId") ?? "";
  if (!/^call_[\w-]+$/.test(callId)) return NextResponse.json({ error: "bad call id" }, { status: 400 });
  const res = await fetch(`${gatewayUrl()}/calls/${callId}`, { headers: adminHeaders(), cache: "no-store" });
  if (!res.ok) return NextResponse.json({ error: `gateway: ${res.status}` }, { status: 502 });
  const { events, ...call } = await res.json();
  return NextResponse.json({ ...call, event_count: events.length });
}
