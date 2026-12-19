import { afterEach, describe, expect, it, vi } from "vitest";
import { TokenClient } from "../src/live.ts";

type Seen = Record<string, string>;

function fakeFetch(accept: (h: Seen) => boolean) {
  const seen: Seen[] = [];
  const fn = vi.fn(async (_url: URL, init: RequestInit) => {
    const h = init.headers as Seen;
    seen.push(h);
    return accept(h)
      ? new Response(JSON.stringify({ ok: true }), { status: 200 })
      : new Response("no", { status: 401 });
  });
  vi.stubGlobal("fetch", fn);
  return seen;
}

afterEach(() => vi.unstubAllGlobals());

describe("TokenClient auth", () => {
  it("sends the key in the configured header", async () => {
    const seen = fakeFetch((h) => h["x-api-key"] === "k");
    const c = new TokenClient({ baseUrl: "https://api.test/", token: "k", authHeader: "X-API-Key" });
    await expect(c.request("GET", "/x")).resolves.toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0].authorization).toBeUndefined();
    expect(c.authScheme).toBe("x-api-key");
  });

  it("falls back to Bearer once the header is refused, and sticks with it", async () => {
    const seen = fakeFetch((h) => h.authorization === "Bearer k");
    const c = new TokenClient({ baseUrl: "https://api.test/", token: "k", authHeader: "x-api-key" });
    await expect(c.request("GET", "/x")).resolves.toEqual({ ok: true });
    expect(seen.map((h) => h["x-api-key"] ?? h.authorization)).toEqual(["k", "Bearer k"]);
    expect(c.authScheme).toBe("bearer");
    await c.request("GET", "/y");
    expect(seen[2].authorization).toBe("Bearer k");
  });

  it("fails when neither scheme is accepted, without looping", async () => {
    const seen = fakeFetch(() => false);
    const c = new TokenClient({ baseUrl: "https://api.test/", token: "k", authHeader: "x-api-key" });
    await expect(c.request("GET", "/x")).rejects.toThrow("401");
    expect(seen).toHaveLength(2);
  });

  it("uses Bearer when no header is configured", async () => {
    const seen = fakeFetch((h) => h.authorization === "Bearer k");
    const c = new TokenClient({ baseUrl: "https://api.test/", token: "k" });
    await c.request("GET", "/x");
    expect(seen).toHaveLength(1);
  });
});
