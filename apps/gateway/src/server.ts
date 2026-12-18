import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import { z } from "zod";
import { NotConfigured, NotFound } from "@recruit/adapters";
import { mask } from "@recruit/shared";
import { issueCallToken, verifyCallToken } from "./auth.ts";
import { CallStore } from "./store.ts";
import { ToolError, tools, type ToolDeps, type ToolNameKey } from "./tools.ts";

export interface GatewayOptions extends Omit<ToolDeps, "store"> {
  signingSecret: string;
  /** Shared secret for trusted callers (orchestrator, demo backend) that create calls. */
  adminKey: string;
  store?: CallStore;
  logger?: boolean;
}

const createCallBody = z.object({
  candidate_id: z.string(),
  requisition_id: z.string(),
  script_id: z.string(),
});

const toolBody = z.object({
  args: z.record(z.string(), z.unknown()).default({}),
  idempotency_key: z.string().min(8).optional(),
});

const eventBody = z.object({
  type: z.enum(["turn", "step", "status"]),
  data: z.record(z.string(), z.unknown()),
});

export function buildGateway(opts: GatewayOptions): FastifyInstance {
  const store = opts.store ?? new CallStore();
  const deps: ToolDeps = { ...opts, store };
  const app = Fastify({ logger: opts.logger ?? false });
  app.register(cors, { origin: true });

  const requireAdmin = (key: string | undefined) => key === `Bearer ${opts.adminKey}`;
  const callFromToken = (auth: string | undefined) => {
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : "";
    const v = verifyCallToken(opts.signingSecret, token);
    return v ? store.get(v.callId) : undefined;
  };

  app.get("/health", async () => ({ ok: true }));

  // Trusted callers create a call and receive the per-call token for the voice worker.
  app.post("/calls", async (req, reply) => {
    if (!requireAdmin(req.headers.authorization)) return reply.code(401).send({ error: "unauthorized" });
    const body = createCallBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid", issues: body.error.issues });
    const call = store.create(body.data);
    return { call_id: call.id, token: issueCallToken(opts.signingSecret, call.id) };
  });

  app.get("/calls", async (req, reply) => {
    if (!requireAdmin(req.headers.authorization)) return reply.code(401).send({ error: "unauthorized" });
    return store.list().map(({ events, ...c }) => ({ ...c, event_count: events.length }));
  });

  app.get<{ Params: { id: string } }>("/calls/:id", async (req, reply) => {
    if (!requireAdmin(req.headers.authorization)) return reply.code(401).send({ error: "unauthorized" });
    const call = store.get(req.params.id);
    return call ?? reply.code(404).send({ error: "not found" });
  });

  // Live event stream for the demo UI (server-sent events).
  app.get<{ Params: { id: string }; Querystring: { key?: string } }>("/calls/:id/stream", (req, reply) => {
    if (req.query.key !== opts.adminKey) return reply.code(401).send({ error: "unauthorized" });
    const call = store.get(req.params.id);
    if (!call) return reply.code(404).send({ error: "not found" });
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "access-control-allow-origin": "*",
    });
    for (const ev of call.events) reply.raw.write(`data: ${JSON.stringify(ev)}\n\n`);
    const onEvent = (ev: unknown) => reply.raw.write(`data: ${JSON.stringify(ev)}\n\n`);
    store.bus.on(`call:${call.id}`, onEvent);
    req.raw.on("close", () => store.bus.off(`call:${call.id}`, onEvent));
  });

  // The voice worker reports turns and step changes.
  app.post<{ Params: { id: string } }>("/calls/:id/events", async (req, reply) => {
    const call = callFromToken(req.headers.authorization);
    if (!call || call.id !== req.params.id) return reply.code(401).send({ error: "unauthorized" });
    const body = eventBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid", issues: body.error.issues });
    store.addEvent(call.id, body.data.type, body.data.data);
    return { ok: true };
  });

  app.post<{ Params: { name: string } }>("/tools/:name", async (req, reply) => {
    const call = callFromToken(req.headers.authorization);
    if (!call) return reply.code(401).send({ error: "unauthorized" });
    const name = req.params.name as ToolNameKey;
    const tool = tools[name];
    if (!tool) return reply.code(404).send({ error: `unknown tool ${req.params.name}` });

    const body = toolBody.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: "invalid", issues: body.error.issues });
    const args = tool.input.safeParse(body.data.args);
    if (!args.success) return reply.code(400).send({ error: "invalid_args", issues: args.error.issues });
    if (tool.writes && !body.data.idempotency_key) {
      return reply.code(400).send({ error: "idempotency_key required for write tools" });
    }

    store.addEvent(call.id, "tool_call", { tool: name, args: mask(args.data) as Record<string, unknown> });
    try {
      const run = () => (tool.run as (a: unknown, c: typeof call, d: ToolDeps) => Promise<unknown>)(args.data, call, deps);
      const result = tool.writes
        ? await store.idempotent(`${call.id}:${name}:${body.data.idempotency_key}`, run)
        : await run();
      store.addEvent(call.id, "tool_result", { tool: name, ok: true });
      return { ok: true, result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      store.addEvent(call.id, "tool_result", { tool: name, ok: false, error: message });
      const code = err instanceof NotFound ? 404 : err instanceof ToolError ? 409 : err instanceof NotConfigured ? 501 : 502;
      req.log.warn({ tool: name, err: message }, "tool failed");
      return reply.code(code).send({ ok: false, error: message });
    }
  });

  return app;
}
