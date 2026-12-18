import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadScriptsDir, parseScript, render, ScriptError } from "../src/index.ts";

const scriptsDir = join(import.meta.dirname, "../../../scripts");

const minimal = (steps: string) => `
id: t
version: 1
language: en-NG
agent_name: Mary
context: [candidate]
steps:
${steps}
`;

describe("script loader", () => {
  it("loads both CC team scripts", () => {
    const scripts = loadScriptsDir(scriptsDir);
    expect([...scripts.keys()].sort()).toEqual(["bootcamp-notice", "hr-interview-scheduling"]);
    const hr = scripts.get("hr-interview-scheduling")!;
    expect(hr.steps[0]!.id).toBe("greet");
    expect(hr.steps.find((s) => s.id === "purpose")!.cases).toHaveProperty("other");
  });

  it("rejects an unknown target", () => {
    const src = minimal(`  - { id: a, next: b }\n  - { id: c, end: done }`);
    expect(() => parseScript(src)).toThrow(/unknown step "b"/);
  });

  it("rejects unreachable steps", () => {
    const src = minimal(`  - { id: a, end: done }\n  - { id: orphan, end: done }`);
    expect(() => parseScript(src)).toThrow(/"orphan" is unreachable/);
  });

  it("rejects unknown tools", () => {
    const src = minimal(`  - { id: a, tools: [delete_everything], end: done }`);
    expect(() => parseScript(src)).toThrow(ScriptError);
  });

  it("rejects a step with no way out", () => {
    const src = minimal(`  - { id: a, ask: "hi" }`);
    expect(() => parseScript(src)).toThrow(/no next, on, cases or end/);
  });

  it("renders placeholders and refuses missing values", () => {
    const ctx = { site: { city: "Abuja", address: "" } };
    expect(render("Come to {site.city}", ctx)).toBe("Come to Abuja");
    expect(() => render("Our location is {site.address}", ctx)).toThrow(/site.address/);
  });
});
