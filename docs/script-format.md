# Call script format

Scripts live in `scripts/*.yaml` and are validated by `packages/script-schema` (CI) and loaded by
`apps/voice-worker/src/recruit_worker/flow.py`.

| Field | Meaning |
| --- | --- |
| `must_say` | Lines spoken word for word by code when the step starts. `{placeholders}` come from `get_call_context`. |
| `ask` | A question spoken after `must_say`; the step then waits for the candidate. |
| `capture` | Answers the LLM must record with `record_answer`; `required: true` blocks leaving the step until recorded. |
| `tools` | Gateway tools allowed in this step. Anything else is refused. |
| `next` | Single next step (outcome `done`). A step with only lines and `next` moves on automatically. |
| `on` | Outcome → next step. The LLM picks the outcome with `advance`. `end` stops the call (e.g. after a transfer). |
| `branch_on` + `cases` | Picks lines/transitions from a context value (e.g. `candidate.applied_role`), with `other` as fallback. |
| `end` | Marks a closing step; its value is the call disposition. |

Quote `"yes"` and `"no"` as keys: YAML 1.1 parsers read them as booleans.
A missing placeholder value stops the step instead of being spoken as `{site.address}`.
