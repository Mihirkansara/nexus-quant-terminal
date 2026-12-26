import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core import auth as A
from app.main import app
from app.routers import auth as R

client = TestClient(app)
WHO = "trader@example.com"


@pytest.fixture(autouse=True)
def setup(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    monkeypatch.delenv("ALLOWED_EMAILS", raising=False)
    monkeypatch.delenv("AUTH_DEV_LOG", raising=False)
    monkeypatch.setenv("AUTH_SECRET", "s" * 40)
    monkeypatch.setattr(R, "store", A.CodeStore())
    sent = []
    monkeypatch.setattr(A, "send_code", lambda e, c: sent.append((e, c)))
    return sent


def ask(email=WHO, ip="1.1.1.1"):
    return client.post("/api/auth/request", json={"email": email}, headers={"cf-connecting-ip": ip})


def verify(code, email=WHO):
    return client.post("/api/auth/verify", json={"email": email, "code": code})


def test_full_sign_in_opens_the_api(setup):
    assert client.get("/api/forex/pairs").status_code == 401
    r = ask("  Trader@Example.com ")
    assert r.status_code == 200 and "code" not in r.json()
    email, code = setup[0]
    assert email == WHO
    token = verify(code[:3] + " " + code[3:]).json()["token"]
    assert client.get("/api/forex/pairs", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_code_works_once(setup):
    ask()
    code = setup[0][1]
    assert verify(code).status_code == 200
    assert verify(code).status_code == 400


def test_five_wrong_tries_burn_the_code(setup):
    ask()
    code = setup[0][1]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        assert verify(wrong).status_code == 400
    assert verify(code).status_code == 400


def test_code_and_session_expire():
    s = A.CodeStore()
    code = s.create(WHO, "ip", now=1000)
    with pytest.raises(A.AuthError):
        s.check(WHO, code, now=1000 + A.CODE_TTL + 1)
    token, exp = A.issue_token(WHO, now=1000)
    assert A.read_token(token, now=exp - 1) == WHO
    assert A.read_token(token, now=exp + 1) is None


def test_code_is_bound_to_its_address(setup):
    ask()
    assert verify(setup[0][1], "other@example.com").status_code == 400


@pytest.mark.parametrize("bad", ["", "x", "a.b", "a.b.c", "é.é", "Bearer"])
def test_garbage_tokens(bad):
    assert A.read_token(bad) is None


def test_tampered_or_foreign_token(monkeypatch):
    token, _ = A.issue_token(WHO)
    body, sig = token.split(".")
    forged = A._b64(json.dumps({"e": "boss@example.com", "x": 9e12}).encode())
    assert A.read_token(f"{forged}.{sig}") is None
    monkeypatch.setenv("AUTH_SECRET", "t" * 40)
    assert A.read_token(token) is None


def test_limits(setup):
    assert ask().status_code == 200
    r = ask()
    assert r.status_code == 429 and 0 < r.json()["retry_after"] <= 61
    s = A.CodeStore()
    for i in range(A.PER_EMAIL_HOUR):
        s.create(WHO, f"ip{i}", now=1000 + i * 61)
    with pytest.raises(A.AuthError):
        s.create(WHO, "ipx", now=1000 + 6 * 61)
    for i in range(A.PER_IP_HOUR):
        s.create(f"u{i}@example.com", "same", now=5000)
    with pytest.raises(A.AuthError):
        s.create("new@example.com", "same", now=5001)
    for _ in range(A.PER_DAY):
        s.count_mail(now=5000)
    with pytest.raises(A.AuthError):
        s.count_mail(now=5001)
    s.count_mail(now=5000 + 86401)


def test_allow_list(setup, monkeypatch):
    monkeypatch.setenv("ALLOWED_EMAILS", "a@x.com, @desk.com")
    assert A.is_allowed("a@x.com") and A.is_allowed("any@desk.com")
    assert not A.is_allowed("b@x.com") and not A.is_allowed("a@evildesk.com")
    # A stranger gets the same reply, but no mail.
    assert ask("b@x.com").json() == ask("a@x.com", "2.2.2.2").json()
    assert [e for e, _ in setup] == ["a@x.com"]


def test_removed_access_ends_the_session(monkeypatch):
    token, _ = A.issue_token(WHO)
    monkeypatch.setenv("ALLOWED_EMAILS", "a@x.com")
    assert A.read_token(token) is None


def test_failed_mail_lets_them_retry(monkeypatch):
    def boom(*_):
        raise A.AuthError(502, "no")
    monkeypatch.setattr(A, "send_code", boom)
    assert ask().status_code == 502
    assert ask().status_code == 502   # not 429


@pytest.mark.parametrize("bad", ["", "nope", "a@b", "a@b.com\nBcc: x@y.com", "a b@c.com", "a@b.com,c@d.com"])
def test_bad_addresses(bad, setup):
    assert ask(bad).status_code == 422 and not setup


def test_closed_when_not_configured(monkeypatch):
    monkeypatch.delenv("AUTH_SECRET")
    assert ask().status_code == 503
    assert client.get("/api/forex/pairs", headers={"Authorization": "Bearer a.b"}).status_code == 503


def test_browser_can_read_a_refusal():
    r = client.get("/api/forex/pairs", headers={"Origin": "https://x.app"})
    assert r.status_code == 401 and "access-control-allow-origin" in r.headers
    pre = client.options("/api/forex/pairs", headers={"Origin": "https://x.app", "Access-Control-Request-Method": "GET",
                                                      "Access-Control-Request-Headers": "authorization"})
    assert pre.status_code == 200


def test_relay_contract(monkeypatch):
    monkeypatch.undo()
    monkeypatch.setenv("MAIL_RELAY_URL", "https://relay.test/exec")
    monkeypatch.setenv("MAIL_RELAY_KEY", "k")
    seen = {}

    def post(url, json, **kw):
        seen.update(json, **kw)
        return httpx.Response(200, text=seen["reply"])
    monkeypatch.setattr(A.httpx, "post", post)
    seen["reply"] = '{"ok": true}'
    A.send_code(WHO, "123456")
    assert (seen["to"], seen["code"], seen["key"], seen["follow_redirects"]) == (WHO, "123456", "k", True)
    for reply in ('{"ok": false}', "<html>Sign in</html>", "[]"):
        seen["reply"] = reply
        with pytest.raises(A.AuthError):
            A.send_code(WHO, "123456")
