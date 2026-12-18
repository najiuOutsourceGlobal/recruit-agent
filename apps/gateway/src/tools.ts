import { z } from "zod";
import type { Adapters } from "@recruit/adapters";
import type { CallRecord, CallStore } from "./store.ts";
import type { KnowledgeBase } from "./knowledge.ts";

export interface ToolDeps {
  adapters: Adapters;
  store: CallStore;
  kb: KnowledgeBase;
  recruiterTransferUri?: string;
  /** Optional: posts dispositions to the dialler (any dialler that accepts a webhook). */
  dispositionWebhook?: string;
}

interface ToolDef<S extends z.ZodTypeAny> {
  input: S;
  /** Write tools must carry an idempotency key so a retry never repeats the side effect. */
  writes: boolean;
  run(args: z.infer<S>, call: CallRecord, deps: ToolDeps): Promise<unknown>;
}

const def = <S extends z.ZodTypeAny>(d: ToolDef<S>) => d;

const time_of_day = () => {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
};

export const tools = {
  get_call_context: def({
    input: z.object({}).strict(),
    writes: false,
    async run(_args, call, { adapters }) {
      const [c, req] = await Promise.all([
        adapters.worknation.getCandidate(call.candidate_id),
        adapters.erp.getRequisition(call.requisition_id),
      ]);
      return {
        time_of_day: time_of_day(),
        candidate: {
          first_name: c.first_name,
          applied_role: c.applied_role,
          documents_submitted: c.documents_submitted,
        },
        role: { title: req.role_title },
        site: req.site,
        training: req.training,
      };
    },
  }),

  record_screening_answer: def({
    input: z.object({ field: z.string().min(1), value: z.union([z.string(), z.boolean(), z.number()]) }),
    writes: true,
    async run({ field, value }, call) {
      call.answers[field] = value;
      return { ok: true };
    },
  }),

  check_interview_slots: def({
    input: z.object({ preferred: z.string().optional() }),
    writes: false,
    async run({ preferred }, call, { adapters }) {
      const req = await adapters.erp.getRequisition(call.requisition_id);
      const slots = await adapters.worknation.listInterviewSlots(req.site.city, preferred);
      return { slots: slots.slice(0, 3) };
    },
  }),

  book_interview: def({
    input: z.object({ slot_id: z.string() }),
    writes: true,
    async run({ slot_id }, call, { adapters }) {
      const booking = await adapters.worknation.bookInterview(call.candidate_id, slot_id);
      call.booking_id = booking.booking_id;
      return booking;
    },
  }),

  send_interview_invite: def({
    input: z.object({}).strict(),
    writes: true,
    async run(_args, call, { adapters }) {
      if (!call.booking_id) throw new ToolError("no interview booked on this call yet");
      return adapters.worknation.sendInterviewInvite(call.candidate_id, call.booking_id);
    },
  }),

  check_documents: def({
    input: z.object({}).strict(),
    writes: false,
    async run(_args, call, { adapters }) {
      const c = await adapters.worknation.getCandidate(call.candidate_id);
      return { submitted: c.documents_submitted, missing: c.missing_documents };
    },
  }),

  search_knowledge_base: def({
    input: z.object({ query: z.string().min(2) }),
    writes: false,
    async run({ query }, _call, { kb }) {
      return { passages: kb.search(query) };
    },
  }),

  update_candidate_status: def({
    input: z.object({ status: z.string(), reason: z.string().optional() }),
    writes: true,
    async run({ status, reason }, call, { adapters }) {
      await adapters.worknation.updateStatus(call.candidate_id, status, reason);
      return { ok: true };
    },
  }),

  set_disposition: def({
    input: z.object({ code: z.string() }),
    writes: true,
    async run({ code }, call, { adapters, dispositionWebhook }) {
      call.disposition = code;
      await adapters.worknation.saveScreeningAnswers(call.candidate_id, call.answers);
      if (dispositionWebhook) {
        await fetch(dispositionWebhook, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ call_id: call.id, candidate_id: call.candidate_id, disposition: code }),
        }).catch(() => undefined); // the dialler being down must not break the call
      }
      return { ok: true };
    },
  }),

  transfer_to_recruiter: def({
    input: z.object({ reason: z.string(), summary: z.string() }),
    writes: true,
    async run({ reason, summary }, call, { store, recruiterTransferUri }) {
      store.addEvent(call.id, "transfer", { reason, summary });
      // The voice worker performs the SIP REFER (or, in the demo, hands the room to /recruiter).
      return { transfer_uri: recruiterTransferUri ?? null, accepted: true };
    },
  }),
} as const;

export type ToolNameKey = keyof typeof tools;

export class ToolError extends Error {}
