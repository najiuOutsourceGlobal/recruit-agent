import asyncio

from recruit_worker import agent


class FakeJob:
    def __init__(self):
        self.calls: list[str] = []

    def delete_room(self):
        self.calls.append("delete_room")
        fut = asyncio.get_running_loop().create_future()
        fut.set_result(None)
        return fut

    def shutdown(self, reason: str = ""):
        self.calls.append(f"shutdown:{reason}")


async def test_hang_up_closes_the_room_for_everyone_then_stops(monkeypatch):
    async def no_wait(_):
        return None

    monkeypatch.setattr(agent.asyncio, "sleep", no_wait)
    job = FakeJob()
    await agent.hang_up(job, reason="call ended: interview_booked")  # type: ignore[arg-type]
    assert job.calls == ["delete_room", "shutdown:call ended: interview_booked"]
