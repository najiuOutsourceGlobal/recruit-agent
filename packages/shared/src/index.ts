/** Masks personal data before anything is logged or traced. */

const PHONE = /\+?\d[\d\s-]{7,}\d/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const SENSITIVE_KEYS = new Set([
  "phone",
  "email",
  "first_name",
  "name",
  "location",
  "highest_qualification",
  "work_experience",
  "value",
  "answers",
  "text",
]);

export function maskString(s: string): string {
  return s.replace(EMAIL, "[email]").replace(PHONE, (m) => `[phone …${m.replace(/\D/g, "").slice(-2)}]`);
}

export function mask(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEYS.has(key)) return "[redacted]";
  if (typeof value === "string") return maskString(value);
  if (Array.isArray(value)) return value.map((v) => mask(v));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mask(v, k)]));
  }
  return value;
}
