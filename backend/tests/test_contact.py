import pytest
from fastapi.testclient import TestClient

from app.core import auth as A
from app.main import app
from app.routers import contact as C

client = TestClient(app)
GOOD = {"name": "Asha  Rao", "email": " Asha@Example.com ", "phone": "+91  98765-43210", "message": "Hello\nthere"}


@pytest.fixture(autouse=True)
def sent(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    monkeypatch.setenv("AUTH_SECRET", "s" * 40)
    monkeypatch.setenv("ALLOWED_EMAILS", "someone@else.com")  # must not limit who can write
    monkeypatch.setattr(C, "limit", C.Limit())
    out = []
    monkeypatch.setattr(A, "send_contact", lambda *a: out.append(a))
    return out


def post(ip="1.1.1.1", **over):
    return client.post("/api/contact", json={**GOOD, **over}, headers={"cf-connecting-ip": ip})


def test_visitor_can_write_without_signing_in(sent):
    assert post().json() == {"sent": True}
    assert sent == [("Asha Rao", "asha@example.com", "Phone: +91 98765-43210\n\nHello\nthere")]
    assert client.get("/api/contact/x").status_code == 401  # only this one address is open


def test_bad_input_sends_nothing(sent):
    for bad in ({"name": " "}, {"message": "\n"}, {"email": "nope"}, {"phone": ""}, {"phone": "12345"}, {"phone": "call me now"}, {"phone": "1" * 16}, {"phone": "+91 98765\u0664321"}, {"email": "a@b.co\nBcc: c@d.co"}):
        assert post(**bad).status_code in (400, 422)
    assert client.post("/api/contact", json={k: v for k, v in GOOD.items() if k != "phone"}).status_code == 422
    assert post(message="x" * 3001).status_code == 422
    assert post(website="http://spam").status_code == 200  # a bot is told it worked
    assert sent == []


def test_limits(sent, monkeypatch):
    assert [post().status_code for _ in range(4)] == [200, 200, 200, 429]
    assert [post(ip=f"2.2.2.{i}").status_code for i in range(8)] == [200] * 7 + [429]
    assert len(sent) == C.PER_DAY


def test_failed_mail_does_not_use_up_a_try(monkeypatch):
    def fail(*a):
        raise A.AuthError(502, "no")
    monkeypatch.setattr(A, "send_contact", fail)
    assert {post().status_code for _ in range(6)} == {502}


def test_relay_payload(monkeypatch):
    monkeypatch.undo()
    monkeypatch.delenv("AUTH_DEV_LOG", raising=False)
    seen = []
    monkeypatch.setattr(A, "_relay", seen.append)
    A.send_contact("n", "e@x.co", "m")
    A.send_code("e@x.co", "123456")
    assert seen == [{"contact": {"name": "n", "email": "e@x.co", "message": "m"}}, {"to": "e@x.co", "code": "123456"}]
