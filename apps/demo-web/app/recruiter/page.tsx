"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LiveKitRoom, RoomAudioRenderer, useParticipants } from "@livekit/components-react";
import { useCallEvents } from "@/components/useCallEvents";
import { Header } from "@/components/Header";
import { HeadsetIcon, TransferIcon } from "@/components/icons";

function People() {
  const people = useParticipants();
  return (
    <div className="people">
      {people.map((p) => {
        const name = p.name || p.identity;
        return (
          <span key={p.identity} className="person">
            <span className="avatar avatar-sm">{name[0]?.toUpperCase()}</span>
            {name}
          </span>
        );
      })}
    </div>
  );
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
    <>
      <Header />
      <main className="narrow">
        <section className="intro">
          <h1>Recruiter view</h1>
          <p>This page joins the call automatically when Mary hands it over.</p>
        </section>

        {!transfer && (
          <section className="card waiting">
            <span className="pulse">
              <HeadsetIcon size={22} />
            </span>
            <div>
              <h2>Waiting for a transfer…</h2>
              <p className="note">Keep this tab open. You&apos;ll hear the candidate as soon as Mary transfers the call.</p>
            </div>
          </section>
        )}

        {transfer && (
          <section className="card">
            <header className="card-head">
              <div className="card-title">
                <span className="card-icon">
                  <TransferIcon size={15} />
                </span>
                <h2>Hand-off from Mary</h2>
              </div>
              {session ? (
                <span className="live">
                  <span className="live-dot" /> Live
                </span>
              ) : (
                <span className="pill pill-quiet">Joining…</span>
              )}
            </header>
            <dl className="kv kv-roomy">
              <dt>Reason</dt>
              <dd>{String(transfer.data.reason)}</dd>
              <dt>Summary</dt>
              <dd>{String(transfer.data.summary)}</dd>
            </dl>
            {session && (
              <LiveKitRoom serverUrl={session.serverUrl} token={session.participantToken} connect audio video={false}>
                <RoomAudioRenderer />
                <div className="card-foot">
                  <span className="ok-text">You&apos;re live with the candidate.</span>
                  <People />
                </div>
              </LiveKitRoom>
            )}
          </section>
        )}
      </main>
    </>
  );
}

export default function RecruiterPage() {
  return (
    <Suspense>
      <Recruiter />
    </Suspense>
  );
}
