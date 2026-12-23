"""Kaspi notifications sent by Apple's Shortcuts. The texts are invented."""
import pytest

from nexora.services import iphone
from nexora.services.kaspi_text import Incoming, parse_screen

from .test_control import state

YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
SCREEN = """11:29
Донаты
Всего 29 700 ₸
Kaspi.kz
Пополнение 100 ₸ от Айгерим С.
https://youtu.be/dQw4w9WgXcQ
Последние покупки
Мадина 2 000 ₸
Отклонить"""


@pytest.fixture
def key(admin):
    iphone.counts.clear()
    url = admin.post("/api/integrations/iphone/key").json()["url"]
    assert "/iphone#" in url
    return url.split("#")[1]


def send(c, key, **kw):
    return c.post(f"/api/integrations/iphone/{key}", **kw)


def test_screen_text():
    assert parse_screen(SCREEN) == Incoming(10_000, "Айгерим С.", YT)
    assert parse_screen("Kaspi.kz\nПополнение 5 000 ₸\nотклонено") is None
    assert parse_screen("\n".join(f"строка {i}" for i in range(20))) is None


def test_notification_becomes_a_hint(admin, key):
    r = send(admin, key, json={"title": "Kaspi.kz", "body": "Пополнение 100 ₸ от Айгерим С. https://youtu.be/dQw4w9WgXcQ"})
    assert r.json() == {"status": "unverified"}, r.text
    s = state(admin)
    i = s["signals"]["items"][0]
    assert (i["amount_minor"], i["sender_name"], i["music_url"], i["device_name"]) == (10_000, "Айгерим С.", YT, "iPhone")
    assert s["totals"]["donations"] == 0 and not s["music"]["playing"]


@pytest.mark.parametrize("kw", [
    {"content": "Пополнение 200 ₸".encode(), "headers": {"content-type": "text/plain"}},
    {"data": {"text": "Пополнение 200 ₸"}}, {"json": {"a": [{"b": "Пополнение 200 ₸"}]}}])
def test_any_body(admin, key, kw):
    assert send(admin, key, **kw).json()["status"] == "unverified"


def test_unknown_text_is_shown_to_the_owner(admin, key):
    assert send(admin, key, json={"body": "Покупка 5 000 ₸"}).json() == {"status": "ignored"}
    assert send(admin, key, content=b"[" * 5000).json() == {"status": "ignored"}
    v = admin.get("/api/integrations").json()["iphone"]
    assert v["got"] == 2 and v["found"] == 0 and v["missed"][0] == "Покупка 5 000 ₸" and v["last_seen_at"]


def test_key_can_be_replaced_and_switched_off(admin, key):
    assert admin.get(f"/api/integrations/iphone/{key}").status_code == 200
    new = admin.post("/api/integrations/iphone/key").json()["url"].split("#")[1]
    assert send(admin, key, json={"body": "x"}).status_code == 401
    assert send(admin, new, json={"body": "x"}).status_code == 200
    admin.delete("/api/integrations/iphone/key")
    assert send(admin, new, json={"body": "x"}).status_code == 401
