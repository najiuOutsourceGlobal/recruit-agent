import json

import httpx
import pytest

from recruit_worker.gateway import Gateway, GatewayError


def make(handler):
    return Gateway("http://gw", "call_1", "tok", transport=httpx.MockTransport(handler))


async def test_write_tools_get_an_idempotency_key_and_token():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers["authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"ok": True, "result": {"booking_id": "bk1"}})

    gw = make(handler)
    assert await gw.tool("book_interview", {"slot_id": "s1"}) == {"booking_id": "bk1"}
    assert seen["auth"] == "Bearer tok"
    assert seen["body"]["idempotency_key"].startswith("book_interview-")


async def test_read_tools_have_no_idempotency_key():
    def handler(request: httpx.Request) -> httpx.Response:
        assert "idempotency_key" not in json.loads(request.content)
        return httpx.Response(200, json={"ok": True, "result": {}})

    await make(handler).tool("check_documents")


async def test_errors_raise():
    gw = make(lambda r: httpx.Response(409, json={"ok": False, "error": "no interview booked"}))
    with pytest.raises(GatewayError, match="no interview booked"):
        await gw.tool("send_interview_invite")
