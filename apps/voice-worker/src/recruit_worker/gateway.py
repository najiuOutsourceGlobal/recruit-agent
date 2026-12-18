"""Client for the tool gateway. The worker never talks to Worknation or the ERP directly."""

from __future__ import annotations

import uuid
from typing import Any

import httpx


class GatewayError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"{status}: {message}")
        self.status = status
        self.message = message


WRITE_TOOLS = {
    "record_screening_answer",
    "book_interview",
    "send_interview_invite",
    "update_candidate_status",
    "set_disposition",
    "transfer_to_recruiter",
}


async def create_call(
    base_url: str, admin_key: str, candidate_id: str, requisition_id: str, script_id: str
) -> tuple[str, str]:
    """Used when a call arrives over SIP without a pre-created call: returns (call_id, token)."""
    async with httpx.AsyncClient(base_url=base_url, timeout=5) as http:
        r = await http.post(
            "/calls",
            headers={"authorization": f"Bearer {admin_key}"},
            json={"candidate_id": candidate_id, "requisition_id": requisition_id, "script_id": script_id},
        )
        r.raise_for_status()
        body = r.json()
        return body["call_id"], body["token"]


class Gateway:
    def __init__(self, base_url: str, call_id: str, token: str, transport: httpx.AsyncBaseTransport | None = None):
        self.call_id = call_id
        self._http = httpx.AsyncClient(
            base_url=base_url,
            headers={"authorization": f"Bearer {token}"},
            timeout=httpx.Timeout(5.0),
            transport=transport,
        )

    async def tool(self, name: str, args: dict[str, Any] | None = None, idempotency_key: str | None = None) -> Any:
        payload: dict[str, Any] = {"args": args or {}}
        if name in WRITE_TOOLS:
            payload["idempotency_key"] = idempotency_key or f"{name}-{uuid.uuid4()}"
        r = await self._http.post(f"/tools/{name}", json=payload)
        body = r.json()
        if r.status_code >= 400:
            raise GatewayError(r.status_code, body.get("error", "tool failed"))
        return body["result"]

    async def event(self, type_: str, data: dict[str, Any]) -> None:
        try:
            await self._http.post(f"/calls/{self.call_id}/events", json={"type": type_, "data": data})
        except httpx.HTTPError:
            pass  # events are for observability; never break the call over them

    async def aclose(self) -> None:
        await self._http.aclose()
