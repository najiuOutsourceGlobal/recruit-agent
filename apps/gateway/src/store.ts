import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";

export interface CallEvent {
  at: string;
  type: "turn" | "tool_call" | "tool_result" | "step" | "transfer" | "status";
  data: Record<string, unknown>;
}

export interface CallRecord {
  id: string;
  candidate_id: string;
  requisition_id: string;
  script_id: string;
  created_at: string;
  answers: Record<string, unknown>;
  disposition?: string;
  booking_id?: string;
  events: CallEvent[];
}

/**
 * In-memory store for calls, events and idempotency keys.
 * TODO(postgres): swap for a Postgres implementation with the same interface (in-region).
 */
export class CallStore {
  private calls = new Map<string, CallRecord>();
  private idem = new Map<string, unknown>();
  readonly bus = new EventEmitter();

  create(input: Pick<CallRecord, "candidate_id" | "requisition_id" | "script_id">): CallRecord {
    const call: CallRecord = { id: `call_${randomUUID()}`, created_at: new Date().toISOString(), answers: {}, events: [], ...input };
    this.calls.set(call.id, call);
    return call;
  }

  get(id: string): CallRecord | undefined {
    return this.calls.get(id);
  }

  list(): CallRecord[] {
    return [...this.calls.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  addEvent(callId: string, type: CallEvent["type"], data: Record<string, unknown>): CallEvent {
    const call = this.calls.get(callId);
    if (!call) throw new Error(`unknown call ${callId}`);
    const ev: CallEvent = { at: new Date().toISOString(), type, data };
    call.events.push(ev);
    this.bus.emit(`call:${callId}`, ev);
    return ev;
  }

  idempotent<T>(key: string, run: () => Promise<T>): Promise<T> {
    if (this.idem.has(key)) return Promise.resolve(this.idem.get(key) as T);
    return run().then((result) => {
      this.idem.set(key, result);
      return result;
    });
  }
}
