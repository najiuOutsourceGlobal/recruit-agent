import { createHmac, timingSafeEqual } from "node:crypto";

/** Per-call bearer tokens: the voice worker can only act on the call it was issued for. */

export function issueCallToken(secret: string, callId: string, ttlSeconds = 3600, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const payload = `${callId}.${exp}`;
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${Buffer.from(payload).toString("base64url")}.${sig}`;
}

export function verifyCallToken(secret: string, token: string, now = Date.now()): { callId: string } | null {
  const [p, sig] = token.split(".");
  if (!p || !sig) return null;
  const payload = Buffer.from(p, "base64url").toString();
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const dot = payload.lastIndexOf(".");
  const callId = payload.slice(0, dot);
  const exp = Number(payload.slice(dot + 1));
  if (!callId || !Number.isFinite(exp) || exp * 1000 < now) return null;
  return { callId };
}
