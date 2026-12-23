"""Pairing, devices, remote commands, pause, Kaspi signals."""
import asyncio
import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from starlette.websockets import WebSocketDisconnect

from nexora.db import Session
from nexora.models import AuthSession, Channel, Donation
from nexora.schemas import CommandIn
from nexora.services import control
from nexora.services import donations as svc

from .conftest import PASSWORD


def bearer(token):
    # A phone has no cookies; the test client shares a jar, so drop it explicitly.
    return {"Authorization": f"Bearer {token}"}


def pair(c, name="Pixel", platform="android"):
    p = c.post("/api/pair").json()
    secret = p["url"].split("#")[1]
    claim = c.post("/api/pair/phone/claim", json={"secret": secret, "name": name, "platform": platform}).json()
    assert c.post("/api/pair/phone/poll", json={"claim": claim["claim"]}).json() == {"status": "claimed"}
    seen = c.get(f"/api/pair/{p['id']}").json()
    assert (seen["name"], seen["match_code"]) == (name, claim["match_code"])
    assert c.post(f"/api/pair/{p['id']}/approve").status_code == 200
    out = c.post("/api/pair/phone/poll", json={"claim": claim["claim"]}).json()
    assert out["status"] == "approved"
    return out["token"], secret, claim["claim"]


def cmd(c, kind, token=None, cid=None, **args):
    return c.post("/api/control/commands", json={"id": cid or uuid.uuid4().hex, "kind": kind, "args": args},
                  headers=bearer(token) if token else {})


def state(c, token=None):
    return c.get("/api/control/state", headers=bearer(token) if token else {}).json()


def signal(c, key, tenge=5000, name="Нурасыл Т.", at=None, seed="1"):
    at = at or datetime.now(UTC)
    return c.post("/api/monitor/events", headers=bearer(key), json={
        "fingerprint": hashlib.sha256(seed.encode()).hexdigest(), "amount_minor": tenge * 100, "sender_name": name,
        "posted_at": at.isoformat()})


def monitor_key(c, token):
    r = c.post("/api/monitor/key", headers=bearer(token))
    assert r.status_code == 200, r.text
    return r.json()["key"]


# --- pairing and devices ----------------------------------------------------
def test_qr_connects_one_phone_once(admin):
    token, secret, claim = pair(admin)
    r = admin.post("/api/pair/phone/claim", json={"secret": secret, "name": "Thief", "platform": "ios"})
    assert r.json()["error"]["code"] == "pair_invalid"
    assert admin.post("/api/pair/phone/poll", json={"claim": claim}).json() == {"status": "done"}
    assert state(admin, token)["device"]["name"] == "Pixel"
    assert [d["kind"] for d in admin.get("/api/devices").json()] == ["mobile", "browser"]


def test_denied_or_replaced_code_gives_nothing(admin):
    p = admin.post("/api/pair").json()
    claim = admin.post("/api/pair/phone/claim", json={"secret": p["url"].split("#")[1], "name": "X", "platform": "ios"}).json()["claim"]
    admin.post(f"/api/pair/{p['id']}/deny")
    assert admin.post("/api/pair/phone/poll", json={"claim": claim}).json() == {"status": "denied"}
    old = admin.post("/api/pair").json()["url"].split("#")[1]
    admin.post("/api/pair")
    assert admin.post("/api/pair/phone/claim", json={"secret": old, "name": "X", "platform": "ios"}).status_code == 409


def test_password_login_from_phone(admin):
    r = admin.post("/api/auth/login", json={"email": "a@example.com", "password": PASSWORD,
                                            "device": {"kind": "mobile", "name": "iPhone", "platform": "ios"}})
    assert "set-cookie" not in r.headers
    assert state(admin, r.json()["token"])["device"]["platform"] == "ios"


def test_phone_cannot_administer_the_account(admin):
    token, *_ = pair(admin)
    ch = admin.get("/api/auth/me").json()["channel"]
    sid = admin.get("/api/devices").json()[-1]["id"]
    for method, path, body in [
        ("POST", "/api/pair", {}), ("POST", "/api/auth/password", {"current": PASSWORD, "new": "another long one"}),
        ("PUT", "/api/channel", {"name": "x", "slug": "xxx", "settings": ch["settings"]}), ("GET", "/api/overlays", None),
        ("POST", "/api/integrations/kaspi-pay/key", {}), ("DELETE", f"/api/devices/{sid}", None),
        ("POST", "/api/channel/operator", {}), ("POST", "/api/donations", {"donor_name": "x", "amount_minor": 100})]:
        r = admin.request(method, path, json=body, headers=bearer(token))
        assert r.json()["error"]["code"] == "computer_only", path


def test_remote_disconnect_is_immediate(admin):
    token, *_ = pair(admin)
    device = admin.get("/api/devices").json()[0]
    assert not device["online"]
    with admin.websocket_connect("/ws/device") as ws:
        ws.send_json({"token": token})
        assert ws.receive_json()["type"] == "ready"
        assert admin.get("/api/devices").json()[0]["online"]
        assert admin.delete(f"/api/devices/{device['id']}").status_code == 200
        with pytest.raises(WebSocketDisconnect) as e:
            while True:
                ws.receive_json()
        assert e.value.code == 4401
    assert admin.get("/api/control/state", headers=bearer(token)).status_code == 401


def test_device_socket_needs_a_valid_token(admin):
    for hello in ({"token": "x" * 40}, {}, {"token": 5}):
        with admin.websocket_connect("/ws/device") as ws:
            ws.send_json(hello)
            with pytest.raises(WebSocketDisconnect) as e:
                ws.receive_json()
            assert e.value.code == 4401


def test_password_change_disconnects_phones(admin):
    token, *_ = pair(admin)
    admin.post("/api/auth/password", json={"current": PASSWORD, "new": "another long one"})
    assert admin.get("/api/control/state", headers=bearer(token)).status_code == 401
    assert admin.get("/api/devices").status_code == 200


# --- commands ---------------------------------------------------------------
def test_pause_holds_alerts_and_resume_releases_them_in_order(admin, give):
    token, *_ = pair(admin)
    give("До паузы", 100)
    scene = next(s for s in admin.get("/api/overlays").json()["scenes"] if s["name"] == "Donation Alerts")
    with admin.websocket_connect("/ws/overlay") as ws:
        ws.send_json({"token": scene["token"]})
        assert ws.receive_json()["type"] == "ready"
        assert cmd(admin, "pause", token).status_code == 200
        give("Первый", 500)
        give("Второй", 700)
        s = state(admin, token)
        assert s["control"]["paused"] and s["control"]["waiting_alerts"] == 2 and s["control"]["changed_by"] == "Pixel"
        # Money is recorded even while the system is paused.
        assert s["totals"]["total_minor"] == 130_000
        air = admin.get(f"/api/overlay/{scene['token']}").json()
        assert air["paused"] and [d["donor_name"] for d in air["recent"]] == ["До паузы"]
        assert cmd(admin, "resume", token).status_code == 200
        got = []
        while len(got) < 3:
            m = ws.receive_json()
            if m["type"] == "control.changed" and not m["data"]["paused"]:
                got.append("resumed")
            if m["type"] == "donation.confirmed":
                got.append(m["data"]["donor_name"])
        assert got == ["resumed", "Первый", "Второй"]
    assert state(admin, token)["control"]["waiting_alerts"] == 0
    assert len(admin.get(f"/api/overlay/{scene['token']}").json()["recent"]) == 3


def test_repeated_command_runs_once(admin):
    token, *_ = pair(admin)
    i = uuid.uuid4().hex
    args = {"title": "Микрофон", "target_minor": 100_000}
    a, b = cmd(admin, "goal_save", token, i, **args).json(), cmd(admin, "goal_save", token, i, **args).json()
    assert a["id"] == b["id"] and b["repeated"]
    assert len(state(admin)["goals"]) == 1
    # A refused command stays refused under the same id.
    i = uuid.uuid4().hex
    assert [cmd(admin, "music_next", token, i).status_code for _ in range(2)] == [409, 409]
    log = admin.get("/api/control/commands").json()
    assert [(c["kind"], c["ok"]) for c in log["items"]] == [("music_next", False), ("goal_save", True)]


def test_pause_is_a_state_not_a_toggle(admin):
    cmd(admin, "pause"), cmd(admin, "pause")
    c = state(admin)["control"]
    assert c["paused"] and c["revision"] == 1


def test_commands_validate_and_stay_inside_the_channel(admin):
    for kind, args in [("nope", {}), ("pause", {"x": 1}), ("music_volume", {"volume": 101}), ("overlay_enabled", {"id": "../x", "enabled": True})]:
        assert cmd(admin, kind, **args).status_code == 422
    assert cmd(admin, "overlay_enabled", id="0" * 32, enabled=False).status_code == 404


def test_computer_acknowledges(admin):
    token, *_ = pair(admin)
    with admin.websocket_connect("/ws/device") as ws:
        ws.send_json({"token": token})
        c = cmd(admin, "alerts_volume", token, volume=35).json()
        assert c["ack_ms"] is None
        assert admin.post(f"/api/control/commands/{c['id']}/ack").status_code == 200
        while (m := ws.receive_json())["type"] != "command.ack":
            pass
        assert m["data"]["id"] == c["id"] and m["data"]["ack_ms"] >= 0
    assert state(admin)["alerts"]["volume"] == 35


def test_overlay_switch(admin):
    s = admin.get("/api/overlays").json()["scenes"][0]
    cmd(admin, "overlay_enabled", id=s["id"], enabled=False)
    assert admin.get(f"/api/overlay/{s['token']}").json()["scene"]["elements"] == []
    cmd(admin, "overlay_enabled", id=s["id"], enabled=True)
    assert admin.get(f"/api/overlay/{s['token']}").json()["scene"]["elements"]


def test_pause_racing_donations_strands_no_alert(admin):
    ids = [admin.post("/api/public/demo/donations", json={"donor_name": f"D{i}", "amount_minor": 10_000}).json()["id"] for i in range(6)]

    async def confirm(i):
        async with Session() as db:
            await svc.confirm(db, await db.get(Donation, i), actor="streamer", provider=svc.MANUAL)

    async def switch(kind):
        async with Session() as db:
            from sqlalchemy import select
            ch, dev = await db.scalar(select(Channel)), await db.scalar(select(AuthSession))
            await control.run(db, ch, dev, CommandIn(id=uuid.uuid4().hex, kind=kind))

    async def race():
        await switch("pause")
        await asyncio.gather(*(confirm(i) for i in ids[:3]), switch("resume"), *(confirm(i) for i in ids[3:]))
    admin.portal.call(race)
    s = state(admin)
    assert not s["control"]["paused"] and s["control"]["waiting_alerts"] == 0 and s["totals"]["donations"] == 6


# --- Kaspi Monitor ----------------------------------------------------------
def test_signal_is_only_a_hint(admin):
    token, *_ = pair(admin)
    key = monitor_key(admin, token)
    assert signal(admin, key).json() == {"status": "unverified"}
    assert signal(admin, key).json() == {"status": "duplicate"}
    s = state(admin, token)
    assert s["signals"]["total"] == 1 and s["totals"]["donations"] == 0 and s["top"]["items"] == []
    sid = s["signals"]["items"][0]["id"]
    r = cmd(admin, "signal_confirm", token, id=sid, donor_name="Нурасыл")
    assert r.status_code == 422, "the streamer must state that the money is visible in Kaspi"
    assert cmd(admin, "signal_confirm", token, id=sid, donor_name="Нурасыл", checked_in_kaspi=True).status_code == 200
    r = cmd(admin, "signal_confirm", token, id=sid, donor_name="Нурасыл", checked_in_kaspi=True)
    assert r.json()["error"]["code"] == "already_processed"
    s = state(admin, token)
    assert s["totals"] == {"total_minor": 500_000, "donations": 1, "donors": 1} and s["signals"]["total"] == 0


def test_signal_matches_an_open_request(admin):
    token, *_ = pair(admin)
    d = admin.post("/api/public/demo/donations", json={"donor_name": "Айжан", "amount_minor": 500_000}).json()
    signal(admin, monitor_key(admin, token))
    s = admin.get("/api/signals?status=unverified").json()["items"][0]
    assert [m["code"] for m in s["matches"]] == [d["code"]]
    cmd(admin, "signal_confirm", token, id=s["id"], donation_id=d["id"], checked_in_kaspi=True)
    assert admin.get(f"/api/public/demo/donations/{d['id']}").json()["status"] == "confirmed"


def test_two_phones_report_one_transfer_once(admin):
    a, b = (monitor_key(admin, pair(admin, n)[0]) for n in ("A", "B"))
    t = datetime.now(UTC)
    results = [signal(admin, k, at=t + timedelta(seconds=n), seed=s).json()["status"]
               for n, (k, s) in enumerate([(a, "a1"), (b, "b1"), (a, "a2"), (b, "b2")])]
    assert results == ["unverified", "duplicate", "unverified", "duplicate"]


def test_monitor_key_opens_nothing_else(admin):
    token, *_ = pair(admin)
    key = monitor_key(admin, token)
    assert admin.get("/api/control/state", headers=bearer(key)).status_code == 401
    assert cmd(admin, "pause", key).status_code == 401
    admin.delete(f"/api/devices/{admin.get('/api/devices').json()[0]['id']}")
    assert signal(admin, key).status_code == 401
    ios, *_ = pair(admin, "iPhone", "ios")
    assert admin.post("/api/monitor/key", headers=bearer(ios)).json()["error"]["code"] == "android_only"


def test_money_needs_a_declared_operator(client):
    client.post("/api/auth/register", json={"email": "b@example.com", "password": PASSWORD, "channel_name": "B", "slug": "bbb"})
    assert client.get("/api/public/bbb").json()["donations"]["enabled"] is False
    r = client.post("/api/donations", json={"donor_name": "x", "amount_minor": 100})
    assert r.json()["error"]["code"] == "operator_required"
    client.post("/api/channel/operator")
    assert client.post("/api/donations", json={"donor_name": "x", "amount_minor": 100}).status_code == 201


def test_leaderboard_movement(admin, give):
    give("Старый", 1000)
    give("Другой", 900)

    async def age():
        from sqlalchemy import update
        async with Session() as db:
            await db.execute(update(Donation).values(confirmed_at=datetime.now(UTC) - timedelta(hours=1)))
            await db.commit()
    admin.portal.call(age)
    give("Другой", 500)
    give("Новый", 100)
    items = admin.get("/api/leaderboard?period=all").json()["items"]
    assert [(i["name"], i["change"]) for i in items] == [("Другой", 1), ("Старый", -1), ("Новый", None)]


def test_movement_is_visible_in_a_young_ranking(admin):
    for name, sum_ in (("А", 3000), ("Б", 1000), ("Б", 5000)):
        assert admin.post("/api/donations", json={"donor_name": name, "amount_minor": sum_ * 100}).status_code in (200, 201)
    items = admin.get("/api/leaderboard?period=all").json()["items"]
    assert [(i["name"], i["change"]) for i in items] == [("Б", 1), ("А", -1)]
