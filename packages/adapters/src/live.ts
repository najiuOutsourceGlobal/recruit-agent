import { NotConfigured, type Adapters, type ErpAdapter, type WorknationAdapter } from "./types.ts";

/**
 * Live adapters for Worknation and the Outsource Global ERP.
 *
 * Both systems have token-authenticated APIs, but their endpoint specs are not in this repo yet.
 * Do NOT guess endpoints. Add the specs to docs/apis/, then implement each method with `client.request`.
 */

export interface TokenClientOptions {
  baseUrl: string;
  token: string;
  /** Optional: called on 401 to get a fresh token, if the tokens expire. */
  refreshToken?: () => Promise<string>;
  timeoutMs?: number;
}

export class TokenClient {
  private token: string;
  constructor(private readonly opts: TokenClientOptions) {
    if (!opts.baseUrl || !opts.token) throw new NotConfigured("baseUrl and token are required");
    this.token = opts.token;
  }

  async request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const res = await fetch(new URL(path, this.opts.baseUrl), {
      method,
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 5000),
    });
    if (res.status === 401 && this.opts.refreshToken && !retried) {
      this.token = await this.opts.refreshToken();
      return this.request<T>(method, path, body, true);
    }
    if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status}`);
    return (await res.json()) as T;
  }
}

const todo = (what: string) => () =>
  Promise.reject(new NotConfigured(`${what}: add the API spec to docs/apis/ and implement it in packages/adapters/src/live.ts`));

export function createLiveAdapters(env: NodeJS.ProcessEnv): Adapters {
  // Constructing the clients validates the env now, so a missing token fails at startup, not mid-call.
  const _worknation = new TokenClient({ baseUrl: env.WORKNATION_BASE_URL ?? "", token: env.WORKNATION_API_TOKEN ?? "" });
  const _erp = new TokenClient({ baseUrl: env.ERP_BASE_URL ?? "", token: env.ERP_API_TOKEN ?? "" });

  const worknation: WorknationAdapter = {
    getCandidate: todo("Worknation getCandidate"),
    findCandidateByPhone: todo("Worknation findCandidateByPhone"),
    saveScreeningAnswers: todo("Worknation saveScreeningAnswers"),
    listInterviewSlots: todo("Worknation listInterviewSlots"),
    bookInterview: todo("Worknation bookInterview"),
    sendInterviewInvite: todo("Worknation sendInterviewInvite"),
    updateStatus: todo("Worknation updateStatus"),
  };
  const erp: ErpAdapter = { getRequisition: todo("ERP getRequisition") };
  return { worknation, erp };
}
