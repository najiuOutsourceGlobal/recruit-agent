"use client";
import { useEffect, useRef, useState } from "react";
import { BarVisualizer, useVoiceAssistant } from "@livekit/components-react";
import { SCRIPT_STEPS, type CallEvent } from "@/lib/demo";
import { ArrowLeftIcon, ArrowRightIcon, ChatIcon, CheckIcon, TransferIcon, XIcon } from "@/components/icons";

const label = (s: string) => s.replace(/_/g, " ");
const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const STATE_TEXT: Record<string, string> = {
  disconnected: "Disconnected",
  connecting: "Connecting…",
  "pre-connect-buffering": "Connecting…",
  initializing: "Joining the call…",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  failed: "Connection failed",
};

export function AgentState() {
  const { state, audioTrack } = useVoiceAssistant();
  return (
    <div className="agent-state" data-state={state}>
      <BarVisualizer state={state} track={audioTrack} barCount={5} className="viz" options={{ minHeight: 18 }} />
      <span className="agent-state-text">
        <strong>Mary</strong> · {STATE_TEXT[state] ?? state}
      </span>
    </div>
  );
}

export function Transcript({ events }: { events: CallEvent[] }) {
  const end = useRef<HTMLDivElement>(null);
  const turns = events.filter((e) => e.type === "turn");
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect may only return a cleanup.
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns.length]);
  return (
    <div className="transcript">
      {turns.length === 0 && (
        <div className="empty">
          <span className="empty-icon">
            <ChatIcon size={20} />
          </span>
          <p>The conversation appears here once the call starts.</p>
        </div>
      )}
      {turns.map((e, i) => {
        const mary = String(e.data.role) === "assistant";
        return (
          <div key={i} className={`msg ${mary ? "msg-agent" : "msg-user"}`}>
            {mary && <span className="avatar avatar-agent">M</span>}
            <div className="msg-body">
              <span className="who">
                {mary ? "Mary · AI" : "Candidate"}
                <time>{time(e.at)}</time>
              </span>
              <div className="bubble">{String(e.data.text)}</div>
            </div>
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
    <ol className="steps">
      {shown.map((s) => {
        const state = s === current ? "current" : visited.includes(s) ? "done" : "todo";
        const branch = !main.includes(s);
        return (
          <li key={s} className={`step step-${state}`}>
            <span className="step-dot">{state === "done" && <CheckIcon size={11} strokeWidth={3} />}</span>
            <span className="step-label">{label(s)}</span>
            {branch && <span className="tag">branch</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** How far through the script the call is, for the panel header. */
export function stepProgress(scriptId: string, events: CallEvent[]) {
  const main = SCRIPT_STEPS[scriptId] ?? [];
  const visited = new Set(events.filter((e) => e.type === "step").map((e) => String(e.data.step)));
  return { done: main.filter((s) => visited.has(s)).length, total: main.length };
}

export function ToolFeed({ events }: { events: CallEvent[] }) {
  const tools = events.filter((e) => e.type === "tool_call" || e.type === "tool_result" || e.type === "transfer");
  return (
    <div className="feed">
      {tools.length === 0 && <p className="note">Calls to Worknation and the ERP show here as Mary makes them.</p>}
      {tools.map((e, i) => {
        if (e.type === "tool_call")
          return (
            <div key={i} className="feed-row">
              <span className="feed-icon feed-out">
                <ArrowRightIcon size={12} strokeWidth={2.4} />
              </span>
              <code>{String(e.data.tool)}</code>
              <span className="pill pill-quiet">request</span>
              <time>{time(e.at)}</time>
            </div>
          );
        if (e.type === "transfer")
          return (
            <div key={i} className="feed-row">
              <span className="feed-icon feed-warn">
                <TransferIcon size={12} strokeWidth={2.4} />
              </span>
              <span className="feed-text">Transfer · {String(e.data.reason)}</span>
              <span className="pill pill-warn">hand-off</span>
              <time>{time(e.at)}</time>
            </div>
          );
        const ok = Boolean(e.data.ok);
        return (
          <div key={i} className="feed-row">
            <span className={`feed-icon ${ok ? "feed-ok" : "feed-bad"}`}>
              {ok ? <ArrowLeftIcon size={12} strokeWidth={2.4} /> : <XIcon size={12} strokeWidth={2.4} />}
            </span>
            <code>{String(e.data.tool)}</code>
            {ok ? (
              <span className="pill pill-ok">ok</span>
            ) : (
              <span className="pill pill-bad" title={String(e.data.error)}>
                failed: {String(e.data.error)}
              </span>
            )}
            <time>{time(e.at)}</time>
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
  if (!result)
    return <p className="note">{ended ? "Saving the result…" : "The structured result appears here when the call ends."}</p>;
  return (
    <div className="result">
      <div className="result-head">
        <div>
          <span className="kicker">Disposition</span>
          <span className="result-value">{label(result.disposition ?? "transferred")}</span>
        </div>
        <div>
          <span className="kicker">Interview</span>
          <span className={`result-value ${result.booking_id ? "" : "muted"}`}>{result.booking_id ?? "Not booked"}</span>
        </div>
      </div>
      {Object.keys(result.answers).length > 0 && (
        <dl className="kv">
          {Object.entries(result.answers).map(([k, v]) => (
            <FragmentRow key={k} k={label(k)} v={String(v)} />
          ))}
        </dl>
      )}
    </div>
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
