"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LiveKitRoom, RoomAudioRenderer, useParticipants } from "@livekit/components-react";
import { useCallEvents } from "@/components/useCallEvents";

function People() {
  const people = useParticipants();
  return <p className="note">In the call: {people.map((p) => p.name || p.identity).join(", ")}</p>;
}

function Recruiter() {
  const room = useSearchParams().get("room") ?? "";
  const callId = room.replace(/^demo-/, "");
  const events = useCallEvents(callId || null);
  const transfer = events.find((e) => e.type === "transfer");
  const [session, setSession] = useState<{ serverUrl: string; participantToken: string } | null>(null);

  useEffect(() => {
    if (!transfer || session) return;
    (async () => {
      const res = await fetch("/api/recruiter-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomName: room }),
      });
      if (res.ok) setSession(await res.json());
    })();
  }, [transfer, session, room]);

  return (
    <main>
      <h1>Recruiter view</h1>
      <p className="sub">This page joins the call automatically when Mary hands it over.</p>
      <div className="panel stack">
        {!transfer && <p>Waiting for a transfer…</p>}
        {transfer && (
          <>
            <div>
              <h2>Hand-off from Mary</h2>
              <dl>
                <dt>Reason</dt>
                <dd>{String(transfer.data.reason)}</dd>
                <dt>Summary</dt>
                <dd>{String(transfer.data.summary)}</dd>
              </dl>
            </div>
            {session && (
              <LiveKitRoom serverUrl={session.serverUrl} token={session.participantToken} connect audio video={false}>
                <RoomAudioRenderer />
                <People />
                <p className="ok">You&apos;re live with the candidate.</p>
              </LiveKitRoom>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function RecruiterPage() {
  return (
    <Suspense>
      <Recruiter />
    </Suspense>
  );
}
