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
  /**
   * Header to send the token in, e.g. "x-api-key". Unset: `Authorization: Bearer <token>`.
   * When set and the server answers 401/403, the request is retried once with Bearer, and Bearer is used from then on.
   */
  authHeader?: string;
  /** Optional: called on 401 to get a fresh token, if the tokens expire. */
  refreshToken?: () => Promise<string>;
  timeoutMs?: number;
}

export class TokenClient {
  private token: string;
  private authHeader: string | undefined;
  constructor(private readonly opts: TokenClientOptions) {
    if (!opts.baseUrl || !opts.token) throw new NotConfigured("baseUrl and token are required");
    this.token = opts.token;
    this.authHeader = opts.authHeader?.trim().toLowerCase() || undefined;
  }

  /** The auth scheme in use: the configured header name, or "bearer" (default, or after falling back). */
  get authScheme(): string {
    return this.authHeader ?? "bearer";
  }

  private authHeaders(): Record<string, string> {
    return this.authHeader ? { [this.authHeader]: this.token } : { authorization: `Bearer ${this.token}` };
  }

  async request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const res = await fetch(new URL(path, this.opts.baseUrl), {
      method,
      headers: { ...this.authHeaders(), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 5000),
    });
    if ((res.status === 401 || res.status === 403) && this.authHeader) {
      // The API did not accept the key in the custom header: fall back to Bearer, and keep using it.
      this.authHeader = undefined;
      return this.request<T>(method, path, body, retried);
    }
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
  const _worknation = new TokenClient({
    baseUrl: env.WORKNATION_BASE_URL ?? env.WORKNATION_API_BASE_URL ?? "",
    token: env.WORKNATION_API_TOKEN ?? env.WORKNATION_API_KEY ?? "",
    // Key goes in a header (x-api-key unless set otherwise); falls back to Bearer if the API refuses it.
    authHeader: env.WORKNATION_AUTH_HEADER ?? "x-api-key",
  });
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
