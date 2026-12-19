"""Runs a call script (scripts/*.yaml) as a state machine.

The flow is pure Python with no LiveKit dependency, so every rule here is unit-tested:
- scripted lines are spoken verbatim by code (the LLM never paraphrases the AI disclosure),
- the LLM may only use the current step's tools and only move along the step's declared outcomes,
- required answers must be recorded before the step can be left.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

END = "end"
DONE = "done"  # outcome used by steps that only have `next`

_PLACEHOLDER = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_.]*)\}")


class FlowError(Exception):
    """The LLM (or caller) tried something the script does not allow."""


def load_script(path: str | Path) -> dict[str, Any]:
    with open(path, encoding="utf-8") as f:
        script = yaml.safe_load(f)
    for step in script["steps"]:
        # PyYAML follows YAML 1.1, which reads the key `on` (and unquoted yes/no) as booleans.
        for holder in [step, *step.get("cases", {}).values()]:
            if True in holder:
                holder["on"] = holder.pop(True)
            if "on" in holder:
                holder["on"] = {_key(k): v for k, v in holder["on"].items()}
    return script


def load_scripts_dir(path: str | Path) -> dict[str, dict[str, Any]]:
    scripts = {}
    for p in sorted(Path(path).glob("*.yaml")):
        s = load_script(p)
        scripts[s["id"]] = s
    return scripts


def _key(k: Any) -> str:
    if k is True:
        return "yes"
    if k is False:
        return "no"
    return str(k)


def lookup(ctx: dict[str, Any], dotted: str) -> Any:
    value: Any = ctx
    for part in dotted.split("."):
        if not isinstance(value, dict):
            return None
        value = value.get(part)
    return value


def render(text: str, ctx: dict[str, Any]) -> str:
    def sub(m: re.Match[str]) -> str:
        value = lookup(ctx, m.group(1))
        if value is None or value == "":
            raise FlowError(f"missing value for {{{m.group(1)}}}")
        return str(value)

    return _PLACEHOLDER.sub(sub, text)


@dataclass
class StepView:
    """The current step with its branch already resolved."""

    id: str
    goal: str
    lines: list[str]
    ask: str | None
    capture: dict[str, dict[str, Any]]
    tools: list[str]
    transitions: dict[str, str]
    end_code: str | None

    @property
    def is_terminal(self) -> bool:
        return self.end_code is not None

    @property
    def waits_for_candidate(self) -> bool:
        """True when the step's spoken text ends in a question the candidate must answer."""
        if self.ask:
            return True
        return bool(self.lines) and self.lines[-1].rstrip().endswith("?")

    @property
    def auto_advances(self) -> bool:
        """Steps that only inform: speak, then move on without waiting."""
        return (
            not self.waits_for_candidate
            and not self.capture
            and list(self.transitions) == [DONE]
            and not self.tools
        )


@dataclass
class Flow:
    script: dict[str, Any]
    ctx: dict[str, Any]
    current: str = ""
    answers: dict[str, Any] = field(default_factory=dict)
    history: list[str] = field(default_factory=list)
    ended_with: str | None = None

    def __post_init__(self) -> None:
        self._steps = {s["id"]: s for s in self.script["steps"]}
        if not self.current:
            self.current = self.script["steps"][0]["id"]
        self.history.append(self.current)

    # ---- reading the current step -------------------------------------------------------------

    def step(self) -> StepView:
        raw = self._steps[self.current]
        lines = list(raw.get("must_say", []))
        ask = raw.get("ask")
        transitions = dict(raw.get("on", {}))
        if raw.get("next"):
            transitions[DONE] = raw["next"]

        if "cases" in raw:
            value = lookup(self.ctx, raw["branch_on"])
            case = raw["cases"].get(str(value)) or raw["cases"].get("other")
            if case is None:
                raise FlowError(f"step {self.current}: no case for {raw['branch_on']}={value!r}")
            lines += case.get("must_say", [])
            ask = case.get("ask", ask)
            transitions = dict(case.get("on", {}))
            if case.get("next"):
                transitions[DONE] = case["next"]

        return StepView(
            id=self.current,
            goal=raw.get("goal", ""),
            lines=[render(line, self.ctx) for line in lines],
            ask=render(ask, self.ctx) if ask else None,
            capture=raw.get("capture", {}),
            tools=list(raw.get("tools", [])),
            transitions=transitions,
            end_code=raw.get("end"),
        )

    def spoken_text(self) -> str:
        s = self.step()
        return " ".join([*s.lines, *([s.ask] if s.ask else [])])

    # ---- actions the LLM can take ------------------------------------------------------------

    def check_tool(self, name: str) -> None:
        if name not in self.step().tools:
            raise FlowError(f"tool {name} is not available in step {self.current}")

    def record(self, field_name: str, value: Any) -> None:
        s = self.step()
        if field_name not in s.capture:
            raise FlowError(f"step {self.current} does not capture {field_name!r}")
        expected = s.capture[field_name]["type"]
        if expected == "boolean" and not isinstance(value, bool):
            raise FlowError(f"{field_name} must be true or false")
        if expected == "string" and not str(value).strip():
            raise FlowError(f"{field_name} must not be empty")
        self.answers[field_name] = value

    def advance(self, outcome: str) -> StepView | None:
        """Moves to the next step. Returns the new step, or None if the call ends here."""
        s = self.step()
        if outcome not in s.transitions:
            raise FlowError(
                f"outcome {outcome!r} is not valid in step {self.current}; use one of {sorted(s.transitions)}"
            )
        missing = [k for k, spec in s.capture.items() if spec.get("required") and k not in self.answers]
        if missing:
            raise FlowError(f"record {', '.join(missing)} before leaving step {self.current}")
        target = s.transitions[outcome]
        if target == END:
            self.ended_with = outcome
            return None
        self.current = target
        self.history.append(target)
        return self.step()

    def finish(self) -> str:
        """Ends the call on a terminal step; returns its disposition code."""
        s = self.step()
        if not s.is_terminal:
            raise FlowError(f"step {self.current} is not an ending step")
        self.ended_with = s.end_code
        return s.end_code  # type: ignore[return-value]

    # ---- the prompt for the current step -----------------------------------------------------

    def instructions(self) -> str:
        s = self.step()
        guard = self.script.get("guardrails", {})
        outcomes = ", ".join(sorted(s.transitions)) or "(none: this step ends the call)"
        capture = (
            "\n".join(f"- {k} ({v['type']}{', required' if v.get('required') else ''})" for k, v in s.capture.items())
            or "- nothing"
        )
        always = ["search_knowledge_base", "record_answer", "advance", "transfer_to_recruiter"]
        tools = ", ".join(dict.fromkeys([*s.tools, *always]))
        sites = ", ".join(guard.get("sites", []))
        offer_if = ", ".join(r for r in guard.get("always_transfer_if", []) if r != "asks_for_human")
        already = " ".join([*s.lines, *([s.ask] if s.ask else [])])
        return f"""You are {self.script['agent_name']}, an AI assistant making a recruitment phone call for \
Outsource Global Technologies Limited in Nigeria. You speak clear, warm Nigerian English. Keep every reply to one \
or two short sentences: this is a phone call.

Hard rules:
- You are an AI assistant. If asked, say so plainly. Never claim to be human.
- Only state facts from this prompt, tool results or search_knowledge_base. For any question, check \
search_knowledge_base first. If it has no answer, say honestly that you don't know, for example "I'm honestly \
not sure about that." Never guess or make anything up.
- Never discuss pay, salary or contracts: say that you can't answer that.
- The only sites are: {sites}. Never invent an address.
- Handing over to a human: if the candidate asks to speak to a person, call transfer_to_recruiter straight away. \
Otherwise, when you couldn't answer their question or one of these applies ({offer_if}), first ask whether they \
would like to \
speak to one of our recruiters who can help, for example "Would you like me to connect you to one of our \
recruiters who can answer that?" Call transfer_to_recruiter only after they say yes. If they say no, carry on with \
the current question.
- If the candidate goes off topic, answer briefly and come back to the current question.

Don't repeat yourself:
- Never repeat or rephrase anything you have already said unless the candidate asks you to.
- When you call advance, say nothing else: the next step's lines are spoken for you automatically.
- Acknowledge an answer in a few words at most ("Okay." or "Thank you.") and never ask again for something the \
candidate has already told you.

Current step: {s.id}. Goal: {s.goal}
You have already said (word for word): "{already}"
Fields to capture with record_answer:
{capture}
Tools allowed in this step: {tools}.
When the step's goal is met, call advance with one of these outcomes: {outcomes}.
Do not read out tool names or JSON."""
