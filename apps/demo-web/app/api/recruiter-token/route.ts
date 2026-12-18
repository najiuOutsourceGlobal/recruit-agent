import { NextResponse } from "next/server";
import { livekitWsUrl, participantToken } from "@/lib/server";

export async function POST(req: Request) {
  const { roomName } = (await req.json()) as { roomName: string };
  if (!/^demo-call_[\w-]+$/.test(roomName ?? "")) {
    return NextResponse.json({ error: "invalid room" }, { status: 400 });
  }
  const token = await participantToken(roomName, `recruiter-${Date.now()}`, "Recruiter");
  return NextResponse.json({ serverUrl: livekitWsUrl(), participantToken: token });
}
