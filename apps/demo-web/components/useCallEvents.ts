"use client";
import { useEffect, useState } from "react";
import type { CallEvent } from "@/lib/demo";

/** Live events for one call (turns, steps, tool calls) from the gateway, via /api/stream. */
export function useCallEvents(callId: string | null) {
  const [events, setEvents] = useState<CallEvent[]>([]);
  useEffect(() => {
    setEvents([]);
    if (!callId) return;
    const source = new EventSource(`/api/stream?callId=${encodeURIComponent(callId)}`);
    source.onmessage = (m) => setEvents((prev) => [...prev, JSON.parse(m.data) as CallEvent]);
    return () => source.close();
  }, [callId]);
  return events;
}
