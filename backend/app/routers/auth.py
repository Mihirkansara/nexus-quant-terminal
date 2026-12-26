"""auth.py — Email one-time-code sign-in endpoints, and the check that guards every other route."""

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..core import auth as A

router = APIRouter(prefix="/auth", tags=["auth"])
store = A.CodeStore()


class CodeRequest(BaseModel):
    email: str = Field(max_length=300)


class CodeCheck(CodeRequest):
    code: str = Field(max_length=20)


def _fail(e: A.AuthError):
    headers = {"Retry-After": str(e.retry_after)} if e.retry_after else None
    return JSONResponse({"detail": e.message, "retry_after": e.retry_after}, e.status, headers)


def _ip(request: Request):
    # Render sits behind Cloudflare, which overwrites this header; X-Forwarded-For can be forged.
    return request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "?")


@router.post("/request")
def request_code(body: CodeRequest, request: Request):
    try:
        email = A.normalise(body.email)
        code = store.create(email, _ip(request))
        # Same answer either way, so the form does not reveal who has access.
        if A.is_allowed(email):
            try:
                store.count_mail()
                A.send_code(email, code)
            except A.AuthError:
                store.cancel(email)
                raise
        return {"sent": True, "expires_in": A.CODE_TTL, "resend_in": A.COOLDOWN}
    except A.AuthError as e:
        return _fail(e)


@router.post("/verify")
def verify_code(body: CodeCheck):
    try:
        email = A.normalise(body.email)
        store.check(email, "".join(c for c in body.code if c in "0123456789"))
        if not A.is_allowed(email):
            raise A.AuthError(403, "This address does not have access.")
        token, exp = A.issue_token(email)
        return {"token": token, "expires": exp, "email": email}
    except A.AuthError as e:
        return _fail(e)


async def guard(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and not path.startswith("/api/auth/") and path != "/api/contact" and not A.flag("AUTH_DISABLED"):
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        try:
            who = A.read_token(token.strip()) if scheme.lower() == "bearer" else None
        except A.AuthError as e:
            return _fail(e)
        if not who:
            return JSONResponse({"detail": "Sign in to continue."}, 401)
    return await call_next(request)
