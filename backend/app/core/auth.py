"""
auth.py — Email one-time-code sign-in, standard library only.

A 6-digit code is held in memory (hashed, 10 minutes, 5 tries). A correct code is exchanged for
an HMAC-signed session token, so sessions survive a restart while pending codes do not.
Single-process by design: run one worker, or move CodeStore to a shared database.

Environment, read on every call:
    AUTH_SECRET      signs sessions, at least 32 characters; changing it signs everyone out
    MAIL_RELAY_URL   Google Apps Script web app that sends the mail (docs/email-login)
    MAIL_RELAY_KEY   shared key the script checks
    ALLOWED_EMAILS   optional, comma separated: addresses or @domains. Empty = any address
    AUTH_DEV_LOG     "1" writes codes to the server log instead of mailing them (local use)
    AUTH_DISABLED    "1" turns the check off (tests only)
"""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time

import httpx

CODE_TTL = 600
MAX_TRIES = 5
COOLDOWN = 60
PER_EMAIL_HOUR = 5
PER_IP_HOUR = 15
PER_DAY = 90            # a personal Google account may mail 100 recipients a day
SESSION_DAYS = 30

_EMAIL = re.compile(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+")


class AuthError(Exception):
    def __init__(self, status, message, retry_after=None):
        super().__init__(message)
        self.status, self.message, self.retry_after = status, message, retry_after


def flag(name):
    return os.environ.get(name, "").strip() == "1"


def _secret():
    s = os.environ.get("AUTH_SECRET", "").strip()
    if len(s) < 32:
        raise AuthError(503, "Email is not set up on the server yet.")
    return s.encode()


def normalise(email):
    e = (email or "").strip().lower()
    if len(e) > 254 or not _EMAIL.fullmatch(e):
        raise AuthError(422, "Enter a valid email address.")
    return e


def is_allowed(email):
    rules = [r.strip().lower() for r in os.environ.get("ALLOWED_EMAILS", "").split(",") if r.strip()]
    return not rules or any(email.endswith(r) if r.startswith("@") else email == r for r in rules)


def _b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _sign(body):
    return _b64(hmac.new(_secret(), b"session:" + body.encode(), hashlib.sha256).digest())


def issue_token(email, now=None):
    exp = int((now or time.time()) + SESSION_DAYS * 86400)
    body = _b64(json.dumps({"e": email, "x": exp}).encode())
    return f"{body}.{_sign(body)}", exp


def read_token(token, now=None):
    """The signed-in address, or None. Access removed from ALLOWED_EMAILS ends at once."""
    try:
        body, sig = (token or "").split(".")
        if not hmac.compare_digest(sig.encode(), _sign(body).encode()):
            return None
        d = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        return d["e"] if d["x"] > (now or time.time()) and is_allowed(d["e"]) else None
    except (ValueError, KeyError, TypeError):
        return None


class CodeStore:
    def __init__(self):
        self.lock = threading.Lock()
        self.codes = {}   # email -> [hash, expires, tries left]
        self.hits = {}    # rate key -> times

    def _hash(self, email, code):
        return hmac.new(_secret(), f"code:{email}:{code}".encode(), hashlib.sha256).digest()

    def _recent(self, key, window, now):
        kept = [t for t in self.hits.get(key, []) if now - t < window]
        if kept:
            self.hits[key] = kept
        else:
            self.hits.pop(key, None)
        return kept

    def create(self, email, ip, now=None):
        now = now or time.time()
        with self.lock:
            for key in list(self.hits):
                self._recent(key, 86400, now)
            self.codes = {e: c for e, c in self.codes.items() if c[1] > now}
            mine = [t for t in self.hits.get("e:" + email, []) if now - t < 3600]
            if mine and now - mine[-1] < COOLDOWN:
                wait = int(COOLDOWN - (now - mine[-1])) + 1
                raise AuthError(429, f"A code was just sent. You can ask for another in {wait} seconds.", wait)
            from_ip = [t for t in self.hits.get("i:" + ip, []) if now - t < 3600]
            if len(mine) >= PER_EMAIL_HOUR or len(from_ip) >= PER_IP_HOUR:
                raise AuthError(429, "Too many codes requested. Try again in an hour.", 3600)
            for key in ("e:" + email, "i:" + ip):
                self.hits.setdefault(key, []).append(now)
            code = f"{secrets.randbelow(10 ** 6):06d}"
            self.codes[email] = [self._hash(email, code), now + CODE_TTL, MAX_TRIES]
            return code

    def count_mail(self, now=None):
        now = now or time.time()
        with self.lock:
            if len(self._recent("day", 86400, now)) >= PER_DAY:
                raise AuthError(503, "The daily sign-in email limit is reached. Try again tomorrow.")
            self.hits.setdefault("day", []).append(now)

    def cancel(self, email):
        """The mail never left: drop the code and do not make the person wait to retry."""
        with self.lock:
            self.codes.pop(email, None)
            if self.hits.get("e:" + email):
                self.hits["e:" + email].pop()

    def check(self, email, code, now=None):
        now = now or time.time()
        with self.lock:
            c = self.codes.get(email)
            if not c or c[1] <= now:
                self.codes.pop(email, None)
                raise AuthError(400, "That code has expired. Ask for a new one.")
            if hmac.compare_digest(c[0], self._hash(email, code)):
                del self.codes[email]
                return
            c[2] -= 1
            if c[2] <= 0:
                del self.codes[email]
                raise AuthError(400, "Too many wrong tries. Ask for a new code.")
            raise AuthError(400, f"That code is not right. {c[2]} {'try' if c[2] == 1 else 'tries'} left.")


def send_code(email, code):
    if flag("AUTH_DEV_LOG"):
        print(f"[auth] sign-in code for {email}: {code}", flush=True)
        return
    _relay({"to": email, "code": code})


def send_contact(name, email, message):
    if flag("AUTH_DEV_LOG"):
        print(f"[auth] contact message from {name} <{email}>: {message}", flush=True)
        return
    _relay({"contact": {"name": name, "email": email, "message": message}})


def _relay(payload):
    url, key = os.environ.get("MAIL_RELAY_URL", "").strip(), os.environ.get("MAIL_RELAY_KEY", "").strip()
    if not url or not key:
        raise AuthError(503, "Email is not set up on the server yet.")
    try:
        # Apps Script answers through a redirect, which must be followed.
        r = httpx.post(url, json={"key": key, **payload}, timeout=30, follow_redirects=True)
        ok = r.status_code == 200 and r.json().get("ok") is True
        reason = "" if ok else r.text[:200]
    except (httpx.HTTPError, ValueError, AttributeError) as e:
        ok, reason = False, type(e).__name__
    if not ok:
        print(f"[auth] mail relay failed: {reason}", flush=True)
        raise AuthError(502, "The email could not be sent. Try again in a moment.")
