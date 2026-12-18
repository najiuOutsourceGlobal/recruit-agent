"use client";
import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { DEMO_CANDIDATES, SCRIPTS } from "@/lib/demo";
import { useCallEvents } from "@/components/useCallEvents";
import { Mic } from "@/components/Mic";
import { AgentState, Outcome, StepTracker, ToolFeed, Transcript } from "@/components/CallView";

interface Session {
  serverUrl: string;
  participantToken: string;
  callId: string;
  roomName: string;
}

export default function DemoPage() {
  const [candidateId, setCandidateId] = useState<string>(DEMO_CANDIDATES[0].id);
  const [scriptId, setScriptId] = useState<string>(SCRIPTS[0].id);
  const [phoneQuality, setPhoneQuality] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const events = useCallEvents(session?.callId ?? null);
  const candidate = DEMO_CANDIDATES.find((c) => c.id === candidateId)!;

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ candidate_id: candidateId, script_id: scriptId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "could not start the call");
      setSession(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  }

  return (
    <main>
      <h1>AI recruitment calls · live demo</h1>
      <p className="sub">
        Mary, an AI assistant, runs the CC team&apos;s call script and updates Worknation and the ERP as she goes. Demo
        data only.
      </p>

      <div className="panel row" style={{ marginBottom: 16 }}>
        <select value={candidateId} onChange={(e) => setCandidateId(e.target.value)} disabled={!!session}>
          {DEMO_CANDIDATES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.site} · {c.scenario}
            </option>
          ))}
        </select>
        <select value={scriptId} onChange={(e) => setScriptId(e.target.value)} disabled={!!session}>
          {SCRIPTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={phoneQuality} onChange={(e) => setPhoneQuality(e.target.checked)} disabled={!!session} />
          Phone-line audio (8 kHz)
        </label>
        {!session ? (
          <button className="primary" onClick={start} disabled={starting}>
            {starting ? "Starting…" : `Start call as ${candidate.name}`}
          </button>
        ) : (
          <button className="danger" onClick={() => setSession(null)}>
            End and reset
          </button>
        )}
        {session && (
          <a className="note" href={`/recruiter?room=${session.roomName}`} target="_blank" rel="noreferrer">
            Open recruiter view ↗
          </a>
        )}
        {error && <span className="err">{error}</span>}
      </div>

      <div className="grid">
        <div className="panel">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Conversation</h2>
            {session && (
              <LiveKitRoom serverUrl={session.serverUrl} token={session.participantToken} connect audio={false} video={false}>
                <Mic phoneQuality={phoneQuality} />
                <RoomAudioRenderer />
                <AgentState />
              </LiveKitRoom>
            )}
          </div>
          <Transcript events={events} />
        </div>

        <div className="stack">
          <div className="panel">
            <h2>Script step</h2>
            <StepTracker scriptId={scriptId} events={events} />
          </div>
          <div className="panel">
            <h2>Worknation + ERP activity</h2>
            <ToolFeed events={events} />
          </div>
          <div className="panel">
            <h2>Call result</h2>
            {session ? <Outcome callId={session.callId} events={events} /> : <p className="note">Start a call.</p>}
          </div>
        </div>
      </div>
    </main>
  );
}
