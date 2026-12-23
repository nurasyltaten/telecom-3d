import asyncio

import pytest
from starlette.websockets import WebSocketDisconnect

from nexora.db import Session
from nexora.errors import DomainError
from nexora.integrations.music.resolver import parse_link
from nexora.services import music as svc
from nexora.services.channels import by_slug

from .conftest import patch_settings


def yt(n):
    return f"https://youtu.be/video{n:06d}"


def ask(c, n, status=201):
    r = c.post("/api/public/demo/music", json={"url": yt(n), "requested_by": "Зритель"})
    assert r.status_code == status, r.text
    return r.json()


@pytest.mark.parametrize("url,src,ext", [
    ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1", "youtube", "dQw4w9WgXcQ"),
    ("youtu.be/dQw4w9WgXcQ?si=x", "youtube", "dQw4w9WgXcQ"),
    ("https://music.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"),
    ("https://youtube.com/shorts/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"),
    ("https://soundcloud.com/Artist/song-name?x=1", "soundcloud", "artist/song-name"),
])
def test_links(url, src, ext):
    t = parse_link(url)
    assert (t.source, t.external_id) == (src, ext)


@pytest.mark.parametrize("url", [
    "http://localhost/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "javascript:alert(1)",
    "https://youtube.com@evil.com/watch?v=dQw4w9WgXcQ", "http://169.254.169.254/", "https://youtu.be/../../x",
    "https://soundcloud.com/a/sets/b", "https://open.spotify.com/track/1", "https://[bad", "https://youtube.com:99999/x"])
def test_bad_links(url):
    with pytest.raises(DomainError):
        parse_link(url)


def test_full_queue_cycle(admin):
    patch_settings(admin, "music", max_active_per_viewer=3)
    a, b, c = ask(admin, 1), ask(admin, 2), ask(admin, 3)
    assert a["status"] == "pending" and a["artist"] == "Band"
    ask(admin, 1, 409)  # duplicate / viewer limit
    admin.post(f"/api/music/{a['id']}/approve")
    admin.post(f"/api/music/{b['id']}/approve")
    admin.post(f"/api/music/{c['id']}/reject")
    m = admin.get("/api/music").json()
    assert m["playing"]["id"] == a["id"] and [q["id"] for q in m["queue"]] == [b["id"]] and m["pending"] == []
    player = next(s for s in admin.get("/api/overlays").json()["scenes"] if s["name"] == "Music Player")
    done = {"request_id": a["id"], "event": "ended"}
    assert admin.post(f"/api/overlay/{player['token']}/player", json=done).json() == {"advanced": True}
    assert admin.post(f"/api/overlay/{player['token']}/player", json=done).json() == {"advanced": False}  # second player
    assert admin.get("/api/music").json()["playing"]["id"] == b["id"]
    admin.post("/api/music/next")
    assert admin.get("/api/music").json()["playing"] is None
    assert [(h["status"]) for h in admin.get("/api/music/history").json()["items"]] == ["skipped", "played"]
    assert admin.post("/api/music/next").status_code == 409
    assert {r["status"] for r in admin.get("/api/public/demo").json()["my_requests"]} == {"skipped", "played", "rejected"}


def test_limits_and_errors(admin):
    ask(admin, 1), ask(admin, 2)
    assert ask(admin, 3, 409)["error"]["code"] == "viewer_limit"
    admin.cookies.delete("nx_viewer")
    r = admin.post("/api/public/demo/music", json={"url": "https://soundcloud.com/a/gone", "requested_by": "x"})
    assert r.json()["error"]["code"] == "track_unavailable"
    r = admin.post("/api/public/demo/music/preview", json={"url": "https://soundcloud.com/a/song"}).json()
    assert r["title"] == "Song" and r["cover_url"] is None  # foreign image host dropped
    patch_settings(admin, "music", enabled=False)
    assert ask(admin, 4, 409)["error"]["code"] == "music_off"


def test_reorder_and_race(admin):
    patch_settings(admin, "music", auto_advance=False)
    ids = [admin.post("/api/music", json={"url": yt(n)}).json()["id"] for n in range(1, 4)]
    admin.put("/api/music/order", json={"ids": [ids[2], ids[0], "f" * 32]})
    assert [q["id"] for q in admin.get("/api/music").json()["queue"]] == [ids[2], ids[0], ids[1]]

    async def start():
        async with Session() as db:
            ok = await svc.play_next(db, (await by_slug(db, "demo")).id)
            await db.commit()
            return ok

    async def race():
        return await asyncio.gather(*(start() for _ in range(5)))

    assert sum(admin.portal.call(race)) == 1
    assert admin.get("/api/music").json()["playing"]["id"] == ids[2]


def scene(c, name):
    return next(s for s in c.get("/api/overlays").json()["scenes"] if s["name"] == name)


def test_default_scenes_and_editing(admin, give):
    give("Ерлан", 100)
    scenes = admin.get("/api/overlays").json()["scenes"]
    assert len(scenes) == 6
    for s in scenes:
        assert admin.get(f"/api/overlay/{s['token']}").status_code == 200
    s = scene(admin, "TOP Donaters")
    body = {k: s[k] for k in ("name", "width", "height", "elements")}
    body["elements"][0]["props"]["period"] = "all"
    body["elements"][0]["style"]["accent"] = "#ff0000"
    assert admin.put(f"/api/overlays/{s['id']}", json=body).status_code == 200
    snap = admin.get(f"/api/overlay/{s['token']}").json()
    assert snap["leaderboards"]["leaderboard"][0]["name"] == "Ерлан"
    body["elements"][0]["style"]["accent"] = "red;background:url(//evil)"
    assert admin.put(f"/api/overlays/{s['id']}", json=body).status_code == 422
    body["elements"][0]["style"]["accent"] = "#ff0000"
    p = admin.post("/api/presets", json=body).json()
    assert admin.get("/api/overlays").json()["presets"][0]["id"] == p["id"]
    assert admin.delete(f"/api/presets/{p['id']}").status_code == 200


def until(ws, type_):
    for _ in range(15):
        m = ws.receive_json()
        if m["type"] == type_:
            return m["data"]
    raise AssertionError(type_)


def test_realtime(admin, give):
    s = scene(admin, "Donation Alerts")
    with admin.websocket_connect("/ws/overlay") as ov, admin.websocket_connect("/ws/public/demo") as pub, \
            admin.websocket_connect("/ws/admin") as ad:
        ov.send_json({"token": s["token"]})
        until(ov, "ready"), until(pub, "ready"), until(ad, "ready")
        assert scene(admin, "Donation Alerts")["connected"] == 1
        give("Ерлан", 700, message="Привет")
        got = until(ov, "donation.confirmed")
        assert (got["donor_name"], got["message"], got["amount_minor"]) == ("Ерлан", "Привет", 70_000)
        assert "code" not in got and "external_id" not in got
        assert until(ad, "donation.confirmed")["donor_name"] == "Ерлан"
        assert until(pub, "donations.changed") == {}
        admin.post("/api/alerts/test", json={"style": "royal"})
        assert until(ov, "alert.test")["style"] == "royal"
        assert admin.get("/api/overview").json()["all"]["donations"] == 1  # tests are never counted
        admin.post(f"/api/overlays/{s['id']}/rotate")
        until(ov, "overlay.revoked")
        ov.send_text('{"type":"ping"}')
        with pytest.raises(WebSocketDisconnect):
            until(ov, "pong")
    assert admin.get(f"/api/overlay/{s['token']}").status_code == 404


def test_ws_denied(client):
    for path, first in (("/ws/admin", None), ("/ws/overlay", {"token": "nope"}), ("/ws/overlay", {"token": 1}), ("/ws/public/nobody", None)):
        with client.websocket_connect(path) as ws:
            if first:
                ws.send_json(first)
            with pytest.raises(WebSocketDisconnect):
                ws.receive_json()
