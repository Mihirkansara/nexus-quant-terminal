"""contact.py — The landing page's contact form. Open to visitors who have not signed in.

The message goes through the same Google Apps Script as sign-in codes. The script, not this server
or the page, knows which inbox receives it.
"""

import re
import threading
import time

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from ..core import auth as A
from .auth import _fail, _ip

router = APIRouter(tags=["contact"])
PER_IP_HOUR = 3
PER_DAY = 10  # leaves the rest of the mail account's 100 a day to sign-in codes


_PHONE = re.compile(r"\+?[0-9 ().-]{7,30}")


def clean_phone(raw):
    phone = " ".join(raw.split())
    if not _PHONE.fullmatch(phone) or not 7 <= sum(c.isdigit() for c in phone) <= 15:
        raise A.AuthError(400, "Please check your phone number, including the country code.")
    return phone


class Limit:
    def __init__(self):
        self.lock, self.sent = threading.Lock(), []  # (time, ip)

    def take(self, ip, now=None):
        now = now or time.time()
        with self.lock:
            self.sent = [s for s in self.sent if now - s[0] < 86400]
            if len(self.sent) >= PER_DAY:
                raise A.AuthError(429, "The contact form has reached its limit for today. Please try again tomorrow.")
            if sum(1 for t, who in self.sent if who == ip and now - t < 3600) >= PER_IP_HOUR:
                raise A.AuthError(429, "You have sent a few messages already. Please try again in an hour.")
            slot = (now, ip)
            self.sent.append(slot)
            return slot

    def give_back(self, slot):
        with self.lock:
            if slot in self.sent:
                self.sent.remove(slot)


limit = Limit()


class Message(BaseModel):
    name: str = Field(max_length=100)
    email: str = Field(max_length=300)
    phone: str = Field(max_length=40)
    message: str = Field(max_length=2900)  # with the phone line, still under the script's 3000
    website: str = Field("", max_length=300)  # hidden from people; only bots fill it in


@router.post("/contact")
def contact(body: Message, request: Request):
    try:
        name, message = " ".join(body.name.split()), body.message.strip()
        email, phone = A.normalise(body.email), clean_phone(body.phone)
        if not name or not message:
            raise A.AuthError(400, "Please add your name and a message.")
        if body.website:
            return {"sent": True}
        slot = limit.take(_ip(request))
        try:
            A.send_contact(name, email, f"Phone: {phone}\n\n{message}")
        except A.AuthError:
            limit.give_back(slot)
            raise
        return {"sent": True}
    except A.AuthError as e:
        return _fail(e)
