import { NextResponse } from "next/server";
import { DEMO_CANDIDATES } from "@/lib/demo";
import { adminHeaders, dispatchAgent, gatewayUrl, livekitWsUrl, participantToken } from "@/lib/server";

/** Starts a demo call: creates the call in the gateway, dispatches the voice worker, returns a browser token. */
export async function POST(req: Request) {
  const { candidate_id, script_id } = (await req.json()) as { candidate_id: string; script_id: string };
  const candidate = DEMO_CANDIDATES.find((c) => c.id === candidate_id);
  if (!candidate) return NextResponse.json({ error: "unknown demo candidate" }, { status: 400 });

  const res = await fetch(`${gatewayUrl()}/calls`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ candidate_id, requisition_id: candidate.requisition, script_id }),
  });
  if (!res.ok) return NextResponse.json({ error: `gateway: ${res.status}` }, { status: 502 });
  const { call_id, token } = (await res.json()) as { call_id: string; token: string };

  const roomName = `demo-${call_id}`;
  await dispatchAgent(roomName, { call_id, token, script_id });
  const participant = await participantToken(roomName, `candidate-${candidate.id}`, candidate.name);

  return NextResponse.json({ serverUrl: livekitWsUrl(), participantToken: participant, callId: call_id, roomName });
}
