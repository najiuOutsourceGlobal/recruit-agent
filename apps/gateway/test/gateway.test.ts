import { beforeEach, describe, expect, it } from "vitest";
import { join } from "node:path";
import { createMockAdapters, type MockWorknation } from "@recruit/adapters";
import { mask } from "@recruit/shared";
import { buildGateway } from "../src/server.ts";
import { issueCallToken, verifyCallToken } from "../src/auth.ts";
import { KnowledgeBase } from "../src/knowledge.ts";

const kb = KnowledgeBase.fromFile(join(import.meta.dirname, "../../../knowledge/faq.yaml"));
const ADMIN = "Bearer admin-key";

function setup() {
  const adapters = createMockAdapters();
  const app = buildGateway({ adapters, kb, signingSecret: "s3cret", adminKey: "admin-key" });
  return { app, worknation: adapters.worknation as MockWorknation };
}

async function newCall(app: ReturnType<typeof setup>["app"], candidate_id = "cand-happy") {
  const res = await app.inject({
    method: "POST",
    url: "/calls",
    headers: { authorization: ADMIN },
    payload: { candidate_id, requisition_id: "req-csr-abuja", script_id: "hr-interview-scheduling" },
  });
  expect(res.statusCode).toBe(200);
  return res.json() as { call_id: string; token: string };
}

const tool = (app: ReturnType<typeof setup>["app"], token: string, name: string, args = {}, key?: string) =>
  app.inject({
    method: "POST",
    url: `/tools/${name}`,
    headers: { authorization: `Bearer ${token}` },
    payload: { args, idempotency_key: key },
  });

describe("call tokens", () => {
  it("round-trips and expires", () => {
    const t = issueCallToken("k", "call_1", 60, 0);
    expect(verifyCallToken("k", t, 1000)).toEqual({ callId: "call_1" });
    expect(verifyCallToken("other", t, 1000)).toBeNull();
    expect(verifyCallToken("k", t, 61_000)).toBeNull();
  });
});

describe("gateway", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it("refuses tool calls without a valid call token", async () => {
    const res = await tool(ctx.app, "garbage", "get_call_context");
    expect(res.statusCode).toBe(401);
  });

  it("refuses creating calls without the admin key", async () => {
    const res = await ctx.app.inject({ method: "POST", url: "/calls", payload: {} });
    expect(res.statusCode).toBe(401);
  });

  it("returns call context from Worknation + ERP", async () => {
    const { token } = await newCall(ctx.app);
    const res = await tool(ctx.app, token, "get_call_context");
    const body = res.json().result;
    expect(body.candidate.first_name).toBe("Chiamaka");
    expect(body.site.city).toBe("Abuja");
    expect(body.training.start_time).toBeTruthy();
    expect(body.candidate).not.toHaveProperty("phone"); // the agent never needs the phone number
  });

  it("requires an idempotency key on write tools", async () => {
    const { token } = await newCall(ctx.app);
    const res = await tool(ctx.app, token, "record_screening_answer", { field: "location", value: "Abuja" });
    expect(res.statusCode).toBe(400);
  });

  it("validates tool arguments", async () => {
    const { token } = await newCall(ctx.app);
    const res = await tool(ctx.app, token, "book_interview", {}, "key-12345");
    expect(res.statusCode).toBe(400);
  });

  it("books once even when the same call is retried", async () => {
    const { token } = await newCall(ctx.app);
    const slots = (await tool(ctx.app, token, "check_interview_slots")).json().result.slots;
    expect(slots).toHaveLength(3);
    const a = await tool(ctx.app, token, "book_interview", { slot_id: slots[0].id }, "book-attempt-1");
    const b = await tool(ctx.app, token, "book_interview", { slot_id: slots[0].id }, "book-attempt-1");
    expect(a.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect(ctx.worknation.bookings.size).toBe(1);
  });

  it("runs the happy path end to end and writes back to Worknation", async () => {
    const { call_id, token } = await newCall(ctx.app);
    await tool(ctx.app, token, "record_screening_answer", { field: "location", value: "Abuja" }, "ans-location-1");
    await tool(ctx.app, token, "record_screening_answer", { field: "accepts_training", value: true }, "ans-training-1");
    const slot = (await tool(ctx.app, token, "check_interview_slots")).json().result.slots[0];
    await tool(ctx.app, token, "book_interview", { slot_id: slot.id }, "book-0000001");
    const invite = await tool(ctx.app, token, "send_interview_invite", {}, "invite-000001");
    expect(invite.json().result.to).toBe("chiamaka.demo@example.com");
    const docs = await tool(ctx.app, token, "check_documents");
    expect(docs.json().result.submitted).toBe(true);
    await tool(ctx.app, token, "set_disposition", { code: "interview_booked" }, "disp-0000001");

    expect(ctx.worknation.answers.get("cand-happy")).toEqual({ location: "Abuja", accepts_training: true });
    const call = (await ctx.app.inject({ url: `/calls/${call_id}`, headers: { authorization: ADMIN } })).json();
    expect(call.disposition).toBe("interview_booked");
    expect(call.events.filter((e: { type: string }) => e.type === "tool_call")).toHaveLength(7);
  });

  it("refuses an invite before an interview is booked", async () => {
    const { token } = await newCall(ctx.app);
    const res = await tool(ctx.app, token, "send_interview_invite", {}, "invite-000002");
    expect(res.statusCode).toBe(409);
  });

  it("reports missing documents", async () => {
    const { token } = await newCall(ctx.app, "cand-missing-docs");
    const res = await tool(ctx.app, token, "check_documents");
    expect(res.json().result).toEqual({
      submitted: false,
      missing: ["highest_qualification_certificate", "waec_or_neco_certificate"],
    });
  });

  it("answers only from the approved knowledge base", async () => {
    const { token } = await newCall(ctx.app);
    const hit = await tool(ctx.app, token, "search_knowledge_base", { query: "what should I bring, do I need my WAEC?" });
    expect(hit.json().result.passages[0].id).toBe("what-to-bring");
    const miss = await tool(ctx.app, token, "search_knowledge_base", { query: "how much is the salary" });
    expect(miss.json().result.passages).toEqual([]);
  });

  it("masks answers in the event log", async () => {
    const { call_id, token } = await newCall(ctx.app);
    await tool(ctx.app, token, "record_screening_answer", { field: "location", value: "Wuse 2, Abuja" }, "ans-mask-0001");
    const call = (await ctx.app.inject({ url: `/calls/${call_id}`, headers: { authorization: ADMIN } })).json();
    const logged = call.events.find((e: { type: string }) => e.type === "tool_call");
    expect(logged.data.args.value).toBe("[redacted]");
  });
});

describe("masking", () => {
  it("masks phone numbers and emails in free text", () => {
    expect(mask("call me on +234 803 123 4567 or a.b@example.com")).toBe("call me on [phone …67] or [email]");
  });
});
