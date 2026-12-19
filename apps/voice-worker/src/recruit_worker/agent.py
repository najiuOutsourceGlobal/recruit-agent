"""LiveKit voice worker: one job per call.

Run locally:  uv run python -m recruit_worker.agent dev
The job learns which call it is from either
  - job metadata (demo web client / orchestrator):  {"call_id", "token", "script_id"}
  - SIP participant attributes set by the dispatch rule from the dialler's headers:
    candidate_id, requisition_id, script_id (see docs/dialler-integration.md).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from livekit import api, rtc
from livekit.agents import Agent, AgentSession, JobContext, RunContext, WorkerOptions, cli, function_tool
from livekit.plugins import anthropic, deepgram, openai, silero

from .flow import DONE, Flow, FlowError, load_scripts_dir
from .gateway import Gateway, GatewayError, create_call

load_dotenv(Path(__file__).parents[4] / ".env")
log = logging.getLogger("recruit-worker")

SCRIPTS_DIR = Path(os.environ.get("SCRIPTS_DIR", Path(__file__).parents[4] / "scripts"))
SCRIPTS = load_scripts_dir(SCRIPTS_DIR)


def build_tts():
    """Deepgram by default: one key (DEEPGRAM_API_KEY) covers both speech-to-text and the voice."""
    provider = os.environ.get("TTS_PROVIDER", "deepgram")
    voice = os.environ.get("TTS_VOICE_ID") or None
    if provider == "deepgram":
        if voice and voice.startswith("flux-"):
            return deepgram.TTSv2(model=voice)  # newer Flux voices (/v2/speak)
        return deepgram.TTS(model=voice or "aura-2-thalia-en")
    if provider == "cartesia":
        from livekit.plugins import cartesia

        return cartesia.TTS(voice=voice) if voice else cartesia.TTS()
    from livekit.plugins import elevenlabs

    return elevenlabs.TTS(voice_id=voice) if voice else elevenlabs.TTS()


def build_turn_detection():
    try:
        from livekit.plugins.turn_detector.multilingual import MultilingualModel

        return MultilingualModel()
    except Exception:  # noqa: BLE001 - model files missing: fall back to voice-activity turn taking
        return "vad"


class RecruiterAgent(Agent):
    """Speaks the script verbatim; the LLM only interprets replies and calls tools."""

    def __init__(self, flow: Flow, gateway: Gateway, ctx: JobContext):
        super().__init__(instructions=flow.instructions())
        self.flow = flow
        self.gw = gateway
        self.job = ctx
        self.transferred = False

    async def on_enter(self) -> None:
        await self._enter_step()

    # ---- step handling (code, not the LLM, decides what is said) ------------------------------

    async def _enter_step(self) -> None:
        step = self.flow.step()
        await self.update_instructions(self.flow.instructions())
        await self.gw.event("step", {"step": step.id})
        text = self.flow.spoken_text()
        if text:
            handle = self.session.say(text)
            await handle.wait_for_playout()

        if step.is_terminal:
            await self._finish(self.flow.finish())
        elif step.auto_advances:
            self.flow.advance(DONE)
            await self._enter_step()
        elif not step.waits_for_candidate:
            # e.g. the invite step: the LLM runs the step's tools straight away.
            self.session.generate_reply(instructions="Run this step's tools now, then call advance.")

    async def _finish(self, disposition: str) -> None:
        await self.gw.tool("set_disposition", {"code": disposition})
        await self.gw.event("status", {"ended": disposition, "answers_recorded": sorted(self.flow.answers)})
        await asyncio.sleep(0.5)
        self.job.shutdown(reason=f"call ended: {disposition}")

    async def _tool(self, name: str, args: dict[str, Any] | None = None) -> Any:
        self.flow.check_tool(name)
        try:
            return await self.gw.tool(name, args)
        except GatewayError as e:
            return {"error": e.message}

    # ---- tools the LLM can call --------------------------------------------------------------

    @function_tool()
    async def advance(self, context: RunContext, outcome: str) -> str:
        """Move to the next step of the script once the current step's goal is met.

        Args:
            outcome: one of the outcomes listed for the current step.
        """
        try:
            nxt = self.flow.advance(outcome)
        except FlowError as e:
            return f"Not allowed: {e}"
        if nxt is None:
            return "The call is ending."
        asyncio.create_task(self._enter_step())
        return f"Moved to step {nxt.id}. Its lines are being spoken now; wait for the candidate."

    @function_tool()
    async def record_answer(self, context: RunContext, field: str, value: str) -> str:
        """Record the candidate's answer for one of the current step's capture fields.

        Args:
            field: the field name from the current step.
            value: the answer. Use "true" or "false" for yes/no fields.
        """
        spec = self.flow.step().capture.get(field, {})
        parsed: Any = value
        if spec.get("type") == "boolean":
            parsed = value.strip().lower() in {"true", "yes", "y"}
        try:
            self.flow.record(field, parsed)
        except FlowError as e:
            return f"Not recorded: {e}"
        await self.gw.tool("record_screening_answer", {"field": field, "value": parsed})
        return "Recorded."

    @function_tool()
    async def check_interview_slots(self, context: RunContext, preferred: str = "") -> Any:
        """List up to three open interview slots at the candidate's site.

        Args:
            preferred: the day or time the candidate prefers, in their words.
        """
        return await self._tool("check_interview_slots", {"preferred": preferred} if preferred else {})

    @function_tool()
    async def book_interview(self, context: RunContext, slot_id: str) -> Any:
        """Book the interview slot the candidate agreed to.

        Args:
            slot_id: the id of a slot returned by check_interview_slots.
        """
        return await self._tool("book_interview", {"slot_id": slot_id})

    @function_tool()
    async def send_interview_invite(self, context: RunContext) -> Any:
        """Email the interview invite with the Worknation link and the typing-practice link."""
        return await self._tool("send_interview_invite")

    @function_tool()
    async def check_documents(self, context: RunContext) -> Any:
        """Check whether the candidate submitted their documents when they applied."""
        return await self._tool("check_documents")

    @function_tool()
    async def search_knowledge_base(self, context: RunContext, query: str) -> Any:
        """Find approved answers to the candidate's question. Only answer from what this returns.

        Args:
            query: the candidate's question.
        """
        return await self._tool("search_knowledge_base", {"query": query})

    @function_tool()
    async def transfer_to_recruiter(self, context: RunContext, reason: str) -> str:
        """Hand the call to a human recruiter. Use whenever the candidate asks for a person,
        is distressed, asks about pay, or asks something the knowledge base can't answer.

        Args:
            reason: why the call is being transferred.
        """
        if self.transferred:
            return "Already transferring."
        self.transferred = True
        summary = (
            f"Step {self.flow.current}. Answers so far: "
            + (", ".join(f"{k}={v}" for k, v in self.flow.answers.items()) or "none")
        )
        result = await self.gw.tool("transfer_to_recruiter", {"reason": reason, "summary": summary})
        await self.session.say("Okay, I'll connect you with one of our recruiters now. Please hold.").wait_for_playout()
        await transfer(self.job, result.get("transfer_uri"))
        return "Transferred."


def build_llm():
    """OpenAI by default (OPENAI_API_KEY); set LLM_PROVIDER=anthropic to use Claude instead."""
    if os.environ.get("LLM_PROVIDER", "openai").lower() == "anthropic":
        return anthropic.LLM(model=os.environ.get("ANTHROPIC_MODEL", "claude-haiku-5-5"), temperature=0.2)
    return openai.LLM(model=os.environ.get("OPENAI_MODEL", "gpt-4.1-mini"), temperature=0.2)


async def transfer(ctx: JobContext, transfer_uri: str | None) -> None:
    """SIP calls: blind transfer (REFER) to the recruiter. Browser demo: leave the room to the /recruiter page."""
    sip = next(
        (p for p in ctx.room.remote_participants.values() if p.kind == rtc.ParticipantKind.PARTICIPANT_KIND_SIP),
        None,
    )
    if sip and transfer_uri:
        await ctx.api.sip.transfer_sip_participant(
            api.TransferSIPParticipantRequest(
                room_name=ctx.room.name, participant_identity=sip.identity, transfer_to=transfer_uri
            )
        )
    ctx.shutdown(reason="transferred to recruiter")


async def resolve_call(ctx: JobContext) -> tuple[str, str, str]:
    """Returns (call_id, token, script_id)."""
    meta = json.loads(ctx.job.metadata or "{}")
    if meta.get("call_id") and meta.get("token"):
        return meta["call_id"], meta["token"], meta.get("script_id", "hr-interview-scheduling")

    participant = await ctx.wait_for_participant()
    attrs = participant.attributes
    script_id = attrs.get("script_id", "hr-interview-scheduling")
    call_id, token = await create_call(
        os.environ["GATEWAY_URL"],
        os.environ["GATEWAY_ADMIN_KEY"],
        attrs["candidate_id"],
        attrs["requisition_id"],
        script_id,
    )
    return call_id, token, script_id


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()
    call_id, token, script_id = await resolve_call(ctx)
    gw = Gateway(os.environ["GATEWAY_URL"], call_id, token)
    ctx.add_shutdown_callback(gw.aclose)

    call_ctx = await gw.tool("get_call_context")
    flow = Flow(SCRIPTS[script_id], call_ctx)

    session = AgentSession(
        # 8 kHz is what the phone line delivers, and halves the audio uploaded to Deepgram vs the 16 kHz default.
        stt=deepgram.STT(model="nova-3", language="en", sample_rate=int(os.environ.get("STT_SAMPLE_RATE", "8000"))),
        llm=build_llm(),
        tts=build_tts(),
        vad=silero.VAD.load(),
        turn_handling={
            "turn_detection": build_turn_detection(),
            # "vad" decides interruptions locally; "adaptive" streams the caller's audio to LiveKit Cloud as well.
            "interruption": {"mode": os.environ.get("INTERRUPTION_MODE", "vad")},
        },
    )

    @session.on("conversation_item_added")
    def _on_item(ev) -> None:  # stream the transcript to the gateway for the demo UI and post-call
        item = ev.item
        text = getattr(item, "text_content", None)
        if text:
            asyncio.create_task(gw.event("turn", {"role": item.role, "text": text}))

    if os.environ.get("DEBUG_AUDIO"):
        _debug_audio(ctx, session)

    await session.start(room=ctx.room, agent=RecruiterAgent(flow, gw, ctx))


def _debug_audio(ctx: JobContext, session: AgentSession) -> None:
    """DEBUG_AUDIO=1: log the caller's mic level every 2s, VAD state changes and raw transcripts."""

    @session.on("user_state_changed")
    def _on_user_state(ev) -> None:
        log.info("debug-audio: user state %s -> %s", ev.old_state, ev.new_state)

    @session.on("user_input_transcribed")
    def _on_transcribed(ev) -> None:
        log.info("debug-audio: heard (final=%s): %r", ev.is_final, ev.transcript)

    async def meter(track: rtc.Track, who: str) -> None:
        import numpy as np

        frames, peak, sumsq, n = 0, 0, 0.0, 0
        async for ev in rtc.AudioStream(track):
            data = np.frombuffer(ev.frame.data, dtype=np.int16).astype(np.float64)
            if data.size:
                peak = max(peak, int(np.abs(data).max()))
                sumsq += float(np.dot(data, data))
                n += data.size
            frames += 1
            if frames % 200 == 0:  # ~2s at 10ms frames
                rms = (sumsq / max(n, 1)) ** 0.5
                log.info(
                    "debug-audio: %s mic level rms=%.0f peak=%d (of 32767) rate=%dHz",
                    who, rms, peak, ev.frame.sample_rate,
                )
                peak, sumsq, n = 0, 0.0, 0

    @ctx.room.on("track_subscribed")
    def _on_track(track: rtc.Track, pub: rtc.RemoteTrackPublication, participant: rtc.RemoteParticipant) -> None:
        if track.kind == rtc.TrackKind.KIND_AUDIO:
            log.info("debug-audio: subscribed to %s audio (source=%s)", participant.identity, pub.source)
            asyncio.create_task(meter(track, participant.identity))

    for participant in ctx.room.remote_participants.values():
        for pub in participant.track_publications.values():
            if pub.track and pub.track.kind == rtc.TrackKind.KIND_AUDIO:
                _on_track(pub.track, pub, participant)


if __name__ == "__main__":
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            agent_name="recruit-agent",
            # Loading the worker takes ~25s on slower machines (e.g. Intel Macs); the 10s default kills it mid-load.
            initialize_process_timeout=float(os.environ.get("WORKER_INIT_TIMEOUT", "90")),
            # Keep a process warm so a new call doesn't wait for that load.
            num_idle_processes=int(os.environ.get("WORKER_IDLE_PROCESSES", "1")),
        )
    )
