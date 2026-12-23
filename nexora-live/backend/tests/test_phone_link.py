"""Kaspi notifications of an iPhone read through Phone Link. The texts are invented."""
from datetime import UTC, datetime, timedelta

import pytest

from nexora.services import phone_link
from nexora.services.kaspi_text import Incoming, parse
from nexora.services.phone_link import Toast

from .test_control import state

YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


@pytest.mark.parametrize("text,want", [
    ("Пополнение 5 000 ₸. Перевод от Нурасыл Т.", Incoming(500_000, "Нурасыл Т.")),
    ("Пополнение: 5\u00a0000\u00a0₸ от Нурасыл Т. Доступно: 12 345,67 ₸", Incoming(500_000, "Нурасыл Т.")),
    ("На счёт поступило 1 500,50 ₸", Incoming(150_050)),
    ("Вам перевели 1 234 567 тг. Отправитель: Әлия Қ.", Incoming(123_456_700, "Әлия Қ.")),
    ("Шотыңызға 3 000 ₸ түсті", Incoming(300_000)),
    ("Пополнение 1 000 ₸ от Төлеген К.", Incoming(100_000, "Төлеген К.")),
    ("Пополнение 1 000 ₸ от Кодиров А.", Incoming(100_000, "Кодиров А.")),
    ("Пополнение 100 ₸ от Айгерим С.\nhttps://youtu.be/dQw4w9WgXcQ", Incoming(10_000, "Айгерим С.", YT)),
    ("Пополнение 100 ₸ https://youtu.be/dQw4w9…", Incoming(10_000)),
    ("Пополнение 5 000 ₸ и 7 000 ₸", None), ("Пополнение 0 ₸", None), ("Пополнение 999 999 999 999 ₸", None),
] + [(t, None) for t in (
    "Покупка 5 000 ₸. Magnum", "Вы перевели 5 000 ₸ Нурасыл Т.", "Списание 1 000 ₸", "Перевод 500 ₸ отправлен",
    "Получите бонусы до 10 000 ₸ при пополнении", "Напоминание: внесите платёж 20 000 ₸ по кредиту", "Акция! Пополнение от 5 000 ₸ со скидкой",
    "Айгерим просит перевести 5 000 ₸", "Ожидается поступление 5 000 ₸", "Пополнение 5 000 ₸ отклонено", "Код 1234 для входа", "Возврат 5 000 ₸ зачислен",
    "Новое сообщение от магазина", "Пополнение прошло успешно", "")])
def test_text(text, want):
    assert parse(text) == want


@pytest.fixture
def toasts(monkeypatch):
    out = []
    monkeypatch.setattr(phone_link, "available", lambda: True)
    monkeypatch.setattr(phone_link, "read", lambda ask: ("allowed", list(out)))
    phone_link.status.clear()
    return out


def toast(n, text, ago=0):
    return Toast(n, "Microsoft.YourPhone_8wekyb3d8bbwe!App", datetime.now(UTC) - timedelta(seconds=ago), text)


def test_transfer_arrives_as_a_hint_once(admin, toasts):
    toasts.append(toast(1, "Kaspi.kz\nПополнение 900 ₸", ago=60))  # before it was switched on
    r = admin.put("/api/integrations/phone-link", json={"enabled": True})
    assert r.status_code == 200 and r.json()["access"] == "allowed", r.text
    toasts += [toast(2, "Kaspi.kz\nПополнение 100 ₸ от Айгерим С.\nhttps://youtu.be/dQw4w9WgXcQ"),
               toast(3, "WhatsApp\nПривет"), toast(4, "Kaspi.kz\nЧто-то новое 5 ₸")]
    for _ in range(2):
        admin.portal.call(phone_link.poll)
    s = state(admin)
    assert [(i["amount_minor"], i["sender_name"], i["music_url"]) for i in s["signals"]["items"]] == [(10_000, "Айгерим С.", YT)]
    assert s["totals"]["donations"] == 0 and not s["music"]["playing"]
    v = admin.get("/api/integrations").json()["phone_link"]
    assert (v["phone"], v["kaspi"], v["found"]) == (3, 2, 1) and v["missed"] == ["Kaspi.kz\nЧто-то новое 5 ₸"]
    phone_link.status.clear()  # a restart reads the same toasts again
    admin.portal.call(phone_link.poll)
    assert state(admin)["signals"]["total"] == 1


def test_off_means_nothing_is_read(admin, toasts):
    admin.put("/api/integrations/phone-link", json={"enabled": True})
    admin.put("/api/integrations/phone-link", json={"enabled": False})
    toasts.append(toast(2, "Kaspi.kz\nПополнение 100 ₸"))
    admin.portal.call(phone_link.poll)
    assert state(admin)["signals"]["total"] == 0


def test_only_on_windows(admin):
    assert admin.put("/api/integrations/phone-link", json={"enabled": True}).json()["error"]["code"] == "windows_only"
