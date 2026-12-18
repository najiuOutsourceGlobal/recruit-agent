import { join } from "node:path";
import { createLiveAdapters, createMockAdapters } from "@recruit/adapters";
import { buildGateway } from "./server.ts";
import { KnowledgeBase } from "./knowledge.ts";

const env = process.env;
const required = (k: string) => {
  const v = env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};

const root = join(import.meta.dirname, "../../..");
const mode = env.ADAPTER_MODE ?? "mock";
const adapters = mode === "live" ? createLiveAdapters(env) : createMockAdapters();

const app = buildGateway({
  adapters,
  kb: KnowledgeBase.fromFile(join(root, "knowledge/faq.yaml")),
  signingSecret: required("GATEWAY_SIGNING_SECRET"),
  adminKey: required("GATEWAY_ADMIN_KEY"),
  recruiterTransferUri: env.RECRUITER_TRANSFER_URI,
  dispositionWebhook: env.DIALLER_DISPOSITION_WEBHOOK,
  logger: true,
});

const port = Number(env.PORT ?? 8080);
await app.listen({ port, host: "0.0.0.0" });
app.log.info(`gateway listening on ${port} (adapters: ${mode})`);
