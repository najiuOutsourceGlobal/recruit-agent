"use client";
import { useEffect, useRef, useState } from "react";
import { useVoiceAssistant } from "@livekit/components-react";
import { SCRIPT_STEPS, type CallEvent } from "@/lib/demo";

const label = (s: string) => s.replace(/_/g, " ");

export function AgentState() {
  const { state } = useVoiceAssistant();
  return <span className="state">Mary is {state}</span>;
}

export function Transcript({ events }: { events: CallEvent[] }) {
  const end = useRef<HTMLDivElement>(null);
  const turns = events.filter((e) => e.type === "turn");
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect may only return a cleanup.
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length]);
  return (
    <div className="transcript">
      {turns.length === 0 && <p className="note">The transcript appears here once the call starts.</p>}
      {turns.map((e, i) => {
        const role = String(e.data.role);
        return (
          <div key={i} className={`bubble ${role === "assistant" ? "assistant" : "user"}`}>
            <span className="who">{role === "assistant" ? "Mary (AI)" : "Candidate"}</span>
            {String(e.data.text)}
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

export function StepTracker({ scriptId, events }: { scriptId: string; events: CallEvent[] }) {
  const visited = events.filter((e) => e.type === "step").map((e) => String(e.data.step));
  const current = visited.at(-1);
  const main = SCRIPT_STEPS[scriptId] ?? [];
  // Branch steps (missing_documents, callback, …) are inserted where they happened.
  const shown = [...main];
  visited.forEach((s, i) => {
    if (shown.includes(s)) return;
    const prev = i > 0 ? shown.indexOf(visited[i - 1]!) : -1;
    shown.splice(prev + 1, 0, s);
  });
  return (
    <ul className="steps">
      {shown.map((s) => (
        <li key={s} className={s === current ? "current" : visited.includes(s) ? "done" : ""}>
          {label(s)}
        </li>
      ))}
    </ul>
  );
}

export function ToolFeed({ events }: { events: CallEvent[] }) {
  const tools = events.filter((e) => e.type === "tool_call" || e.type === "tool_result" || e.type === "transfer");
  return (
    <div className="feed">
      {tools.length === 0 && <p className="note">Tool calls to Worknation and the ERP show here.</p>}
      {tools.map((e, i) => {
        const time = new Date(e.at).toLocaleTimeString();
        if (e.type === "tool_call") return <div key={i}>{time} → {String(e.data.tool)}</div>;
        if (e.type === "transfer") return <div key={i} className="err">{time} ⇢ transfer: {String(e.data.reason)}</div>;
        return (
          <div key={i} className={e.data.ok ? "ok" : "err"}>
            {time} ← {String(e.data.tool)} {e.data.ok ? "ok" : `failed: ${String(e.data.error)}`}
          </div>
        );
      })}
    </div>
  );
}

interface CallResult {
  disposition?: string;
  answers: Record<string, unknown>;
  booking_id?: string;
}

export function Outcome({ callId, events }: { callId: string; events: CallEvent[] }) {
  const ended = events.some((e) => e.type === "status" || e.type === "transfer");
  const [result, setResult] = useState<CallResult | null>(null);
  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(async () => setResult(await (await fetch(`/api/call?callId=${callId}`)).json()), 800);
    return () => clearTimeout(t);
  }, [ended, callId]);
  if (!result) return <p className="note">The structured result appears here when the call ends.</p>;
  return (
    <dl>
      <dt>Disposition</dt>
      <dd>{result.disposition ?? "transferred"}</dd>
      <dt>Interview</dt>
      <dd>{result.booking_id ?? "not booked"}</dd>
      {Object.entries(result.answers).map(([k, v]) => (
        <FragmentRow key={k} k={label(k)} v={String(v)} />
      ))}
    </dl>
  );
}

function FragmentRow({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}
