import { z } from "zod";

/** Tools a script step may use. Must match the gateway's tool registry. */
export const TOOL_NAMES = [
  "get_call_context",
  "record_screening_answer",
  "check_interview_slots",
  "book_interview",
  "send_interview_invite",
  "check_documents",
  "search_knowledge_base",
  "update_candidate_status",
  "set_disposition",
  "transfer_to_recruiter",
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

/** Reserved transition target: the call ends (e.g. after a transfer). */
export const END = "end";

const stepId = z.string().regex(/^[a-z][a-z0-9_]*$/, "step ids are snake_case");

const captureField = z.object({
  type: z.enum(["string", "boolean", "date", "number"]),
  required: z.boolean().optional(),
});

const transitions = z.record(z.string(), stepId);

const caseSchema = z
  .object({
    must_say: z.array(z.string()).optional(),
    ask: z.string().optional(),
    next: stepId.optional(),
    on: transitions.optional(),
  })
  .strict();

export const stepSchema = z
  .object({
    id: stepId,
    goal: z.string().optional(),
    must_say: z.array(z.string()).optional(),
    ask: z.string().optional(),
    capture: z.record(z.string(), captureField).optional(),
    tools: z.array(z.enum(TOOL_NAMES)).optional(),
    next: stepId.optional(),
    on: transitions.optional(),
    branch_on: z.string().optional(),
    cases: z.record(z.string(), caseSchema).optional(),
    end: z.string().optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const exits = [s.next, s.on, s.cases, s.end].filter((x) => x !== undefined).length;
    if (exits === 0) {
      ctx.addIssue({ code: "custom", message: `step "${s.id}" has no next, on, cases or end` });
    }
    if (s.branch_on && !s.cases) {
      ctx.addIssue({ code: "custom", message: `step "${s.id}" has branch_on but no cases` });
    }
    if (s.cases && !s.branch_on) {
      ctx.addIssue({ code: "custom", message: `step "${s.id}" has cases but no branch_on` });
    }
  });

export const scriptSchema = z
  .object({
    id: z.string(),
    version: z.number().int().positive(),
    language: z.string(),
    agent_name: z.string(),
    context: z.array(z.string()),
    steps: z.array(stepSchema).min(1),
    guardrails: z
      .object({
        sites: z.array(z.string()).optional(),
        always_transfer_if: z.array(z.string()).optional(),
      })
      .optional(),
  })
  .strict();

export type Step = z.infer<typeof stepSchema>;
export type Script = z.infer<typeof scriptSchema>;
