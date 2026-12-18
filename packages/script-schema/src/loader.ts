import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { END, scriptSchema, type Script, type Step } from "./schema.ts";

export class ScriptError extends Error {
  constructor(public readonly problems: string[]) {
    super(problems.join("\n"));
  }
}

/** All step ids a step can move to. */
export function targetsOf(step: Step): string[] {
  const out: string[] = [];
  if (step.next) out.push(step.next);
  if (step.on) out.push(...Object.values(step.on));
  for (const c of Object.values(step.cases ?? {})) {
    if (c.next) out.push(c.next);
    if (c.on) out.push(...Object.values(c.on));
  }
  return out;
}

/** Checks the step graph: unique ids, known targets, everything reachable from the first step. */
export function validateGraph(script: Script): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const s of script.steps) {
    if (ids.has(s.id)) problems.push(`duplicate step id "${s.id}"`);
    ids.add(s.id);
  }
  for (const s of script.steps) {
    for (const t of targetsOf(s)) {
      if (t !== END && !ids.has(t)) problems.push(`step "${s.id}" points to unknown step "${t}"`);
    }
  }
  const byId = new Map(script.steps.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const queue = [script.steps[0]!.id];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id) || id === END) continue;
    seen.add(id);
    const step = byId.get(id);
    if (step) queue.push(...targetsOf(step));
  }
  for (const s of script.steps) {
    if (!seen.has(s.id)) problems.push(`step "${s.id}" is unreachable`);
  }
  if (!script.steps.some((s) => s.end !== undefined)) problems.push("script has no ending step");
  return problems;
}

export function parseScript(source: string): Script {
  const raw = parse(source);
  const result = scriptSchema.safeParse(raw);
  if (!result.success) {
    throw new ScriptError(
      result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    );
  }
  const problems = validateGraph(result.data);
  if (problems.length) throw new ScriptError(problems);
  return result.data;
}

export function loadScriptFile(path: string): Script {
  return parseScript(readFileSync(path, "utf8"));
}

export function loadScriptsDir(dir: string): Map<string, Script> {
  const scripts = new Map<string, Script>();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))) {
    const s = loadScriptFile(join(dir, f));
    scripts.set(s.id, s);
  }
  return scripts;
}

/** Replaces {a.b} placeholders from a context object. Missing values throw, so a call never says "{site.address}". */
export function render(text: string, ctx: Record<string, unknown>): string {
  return text.replace(/\{([a-z_][a-z0-9_.]*)\}/gi, (_, path: string) => {
    const value = path.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), ctx);
    if (value === undefined || value === null || value === "") {
      throw new ScriptError([`missing value for {${path}}`]);
    }
    return String(value);
  });
}
