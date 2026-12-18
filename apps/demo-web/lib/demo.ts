/** Demo candidates (match packages/adapters/src/fixtures.ts) and the scenario each one shows. */
export const DEMO_CANDIDATES = [
  { id: "cand-happy", name: "Chiamaka", site: "Abuja", requisition: "req-csr-abuja", scenario: "Happy path: books an interview" },
  { id: "cand-other-role", name: "Ibrahim", site: "Kaduna", requisition: "req-csr-kaduna", scenario: "Applied for another role" },
  { id: "cand-missing-docs", name: "Blessing", site: "Jos", requisition: "req-csr-jos", scenario: "Missing documents" },
  { id: "cand-transfer", name: "Tunde", site: "Gombe", requisition: "req-csr-gombe", scenario: "Asks for a human (transfer)" },
] as const;

export const SCRIPTS = [
  { id: "hr-interview-scheduling", label: "HR interview scheduling" },
  { id: "bootcamp-notice", label: "Bootcamp training notice" },
] as const;

/** Main path of each script, for the step tracker. Branch steps are shown when they happen. */
export const SCRIPT_STEPS: Record<string, string[]> = {
  "hr-interview-scheduling": [
    "greet",
    "purpose",
    "location",
    "skills",
    "background",
    "training_terms",
    "schedule",
    "invite",
    "what_to_bring",
    "questions",
    "close",
  ],
  "bootcamp-notice": ["greet", "notice", "acknowledge", "close"],
};

export interface CallEvent {
  at: string;
  type: "turn" | "tool_call" | "tool_result" | "step" | "transfer" | "status";
  data: Record<string, unknown>;
}
