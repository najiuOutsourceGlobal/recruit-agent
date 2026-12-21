"use client";
import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { DEMO_CANDIDATES, SCRIPTS } from "@/lib/demo";
import { useCallEvents } from "@/components/useCallEvents";
import { Mic } from "@/components/Mic";
import { AgentState, Outcome, StepTracker, ToolFeed, Transcript, stepProgress } from "@/components/CallView";
import { ActivityIcon, ClipboardIcon, ExternalIcon, ListIcon, PhoneIcon, PhoneOffIcon } from "@/components/icons";
import { Header } from "@/components/Header";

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
  const [ended, setEnded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const events = useCallEvents(session?.callId ?? null);
  const candidate = DEMO_CANDIDATES.find((c) => c.id === candidateId)!;
  const script = SCRIPTS.find((s) => s.id === scriptId)!;
  const progress = stepProgress(scriptId, events);
  const toolCount = events.filter((e) => e.type === "tool_call").length;

  async function start() {
    setStarting(true);
    setError(null);
    setEnded(false);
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
    <>
      <Header />
      <main>
        <section className="intro">
          <h1>AI recruitment calls</h1>
          <p>
            Mary, an AI assistant, runs the CC team&apos;s call script and updates Worknation and the ERP as she goes. Pick
            a candidate and a script, then talk to her as the candidate would.
          </p>
        </section>

        <section className="card setup" aria-label="Call setup">
          <fieldset className="field" disabled={!!session}>
            <legend className="field-label">Candidate</legend>
            <div className="tiles">
              {DEMO_CANDIDATES.map((c) => (
                <label key={c.id} className={`tile ${c.id === candidateId ? "tile-on" : ""}`}>
                  <input
                    type="radio"
                    name="candidate"
                    value={c.id}
                    checked={c.id === candidateId}
                    onChange={() => setCandidateId(c.id)}
                  />
                  <span className="avatar">{c.name[0]}</span>
                  <span className="tile-text">
                    <span className="tile-title">
                      {c.name} <span className="tile-site">· {c.site}</span>
                    </span>
                    <span className="tile-sub">{c.scenario}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="setup-row">
            <fieldset className="field" disabled={!!session}>
              <legend className="field-label">Script</legend>
              <div className="segmented" role="radiogroup">
                {SCRIPTS.map((s) => (
                  <label key={s.id} className={s.id === scriptId ? "seg-on" : ""}>
                    <input
                      type="radio"
                      name="script"
                      value={s.id}
                      checked={s.id === scriptId}
                      onChange={() => setScriptId(s.id)}
                    />
                    {s.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className={`switch ${session ? "switch-off" : ""}`}>
              <input
                type="checkbox"
                checked={phoneQuality}
                onChange={(e) => setPhoneQuality(e.target.checked)}
                disabled={!!session}
              />
              <span className="switch-track" aria-hidden="true" />
              <span>
                Phone-line audio <span className="muted">8 kHz</span>
              </span>
            </label>

            <div className="setup-actions">
              {error && (
                <span className="error" role="alert">
                  {error}
                </span>
              )}
              {!session ? (
                <button className="btn btn-primary" onClick={start} disabled={starting}>
                  {starting ? <span className="spinner" /> : <PhoneIcon size={16} />}
                  {starting ? "Starting…" : `Start call as ${candidate.name}`}
                </button>
              ) : (
                <button className={`btn ${ended ? "btn-primary" : "btn-danger"}`} onClick={() => setSession(null)}>
                  {ended ? <PhoneIcon size={16} /> : <PhoneOffIcon size={16} />}
                  {ended ? "New call" : "End and reset"}
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="grid">
          <section className="card call">
            <header className="card-head">
              <div className="card-title">
                <span className="card-icon">
                  <PhoneIcon size={15} />
                </span>
                <div>
                  <h2>Conversation</h2>
                  <p className="card-sub">
                    {candidate.name} · {script.label}
                  </p>
                </div>
              </div>
              <div className="call-controls">
                {session && ended ? (
                  <span className="pill pill-quiet">Call ended</span>
                ) : session ? (
                  <>
                    <span className="live">
                      <span className="live-dot" /> Live
                    </span>
                    <LiveKitRoom
                      serverUrl={session.serverUrl}
                      token={session.participantToken}
                      connect
                      onDisconnected={(reason) => {
                        // Mary hangs up by closing the room. 1 = CLIENT_INITIATED: we left (reset or unmount).
                        if (reason !== 1) setEnded(true);
                      }}
                      audio={false}
                      video={false}
                    >
                      <Mic phoneQuality={phoneQuality} />
                      <RoomAudioRenderer />
                      <AgentState />
                    </LiveKitRoom>
                  </>
                ) : (
                  <span className="pill pill-quiet">Not connected</span>
                )}
              </div>
            </header>
            <Transcript events={events} />
            {session && !ended && (
              <footer className="card-foot">
                <span className="muted">Need a person on the line?</span>
                <a className="link" href={`/recruiter?room=${session.roomName}`} target="_blank" rel="noreferrer">
                  Open recruiter view <ExternalIcon size={13} />
                </a>
              </footer>
            )}
          </section>

          <div className="stack">
            <section className="card">
              <header className="card-head">
                <div className="card-title">
                  <span className="card-icon">
                    <ListIcon size={15} />
                  </span>
                  <h2>Script steps</h2>
                </div>
                <span className="count">
                  {progress.done}/{progress.total}
                </span>
              </header>
              <div className="progress" aria-hidden="true">
                <span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <StepTracker scriptId={scriptId} events={events} />
            </section>

            <section className="card">
              <header className="card-head">
                <div className="card-title">
                  <span className="card-icon">
                    <ActivityIcon size={15} />
                  </span>
                  <h2>Worknation + ERP activity</h2>
                </div>
                {toolCount > 0 && <span className="count">{toolCount}</span>}
              </header>
              <ToolFeed events={events} />
            </section>

            <section className="card">
              <header className="card-head">
                <div className="card-title">
                  <span className="card-icon">
                    <ClipboardIcon size={15} />
                  </span>
                  <h2>Call result</h2>
                </div>
              </header>
              {session ? <Outcome callId={session.callId} events={events} /> : <p className="note">Start a call.</p>}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
