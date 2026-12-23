"""A link in the message of a confirmed transfer orders the song."""
import time

import pytest

from nexora.integrations.music.resolver import split_link

from .test_control import cmd, monitor_key, pair, state

YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


@pytest.mark.parametrize("text,rest,url", [
    ("Привет! https://youtu.be/dQw4w9WgXcQ?si=abc лови", "Привет! лови", YT),
    ("youtube.com/watch?v=dQw4w9WgXcQ.", "", YT),
    ("soundcloud.com/band/song", "", "https://soundcloud.com/band/song"),
    ("https://evilyoutube.com/watch?v=dQw4w9WgXcQ", "https://evilyoutube.com/watch?v=dQw4w9WgXcQ", None),
    ("https://youtu.be/short и всё", "https://youtu.be/short и всё", None),
    ("без ссылки", "без ссылки", None),
])
def test_link_leaves_the_message(text, rest, url):
    assert split_link(text) == (rest, url)


def music(c, want=1):
    for _ in range(60):
        m = c.get("/api/music").json()
        if len([m["playing"]] if m["playing"] else []) + len(m["queue"]) + len(m["pending"]) >= want:
            break
        time.sleep(0.02)
    return m


def history(c, id_, action):
    for _ in range(60):
        found = [e["detail"] for e in c.get(f"/api/donations/{id_}/history").json() if e["action"] == action]
        if found:
            return found[0]
        time.sleep(0.02)


def add(c, message, amount=10_000, name="Айжан"):
    r = c.post("/api/donations", json={"donor_name": name, "amount_minor": amount, "message": message})
    assert r.status_code == 201, r.text
    return r.json()


def test_manual_donation_plays_the_song(admin):
    d = add(admin, "Привет https://youtu.be/dQw4w9WgXcQ")
    assert (d["message"], d["music_url"]) == ("Привет", YT)
    m = music(admin)
    assert m["playing"]["external_id"] == "dQw4w9WgXcQ" and m["playing"]["requested_by"] == "Айжан"


def test_refused_song_never_undoes_the_money(admin):
    small = add(admin, YT, amount=9_900)
    assert "100" in history(admin, small["id"], "song_refused")
    add(admin, YT, name="B")
    music(admin)
    again = add(admin, YT, name="C")
    assert "уже в очереди" in history(admin, again["id"], "song_refused")
    s = state(admin)
    assert s["totals"]["donations"] == 3 and not s["music"]["queue"]


def signal(c, key, url, seed="f"):
    from datetime import UTC, datetime
    return c.post("/api/monitor/events", headers={"Authorization": f"Bearer {key}"}, json={
        "fingerprint": seed * 64, "amount_minor": 10_000, "sender_name": "Айгерим С.", "music_url": url,
        "posted_at": datetime.now(UTC).isoformat()})


def test_notification_waits_for_a_person(admin):
    token, *_ = pair(admin)
    key = monitor_key(admin, token)
    assert signal(admin, key, "https://youtu.be/dQw4w9WgXcQ").json()["status"] == "unverified"
    s = state(admin, token)
    assert s["signals"]["items"][0]["music_url"] == YT
    assert not s["music"]["playing"] and not s["music"]["pending"], "an unverified transfer plays nothing"
    r = cmd(admin, "signal_confirm", token, id=s["signals"]["items"][0]["id"], donor_name="Айгерим", checked_in_kaspi=True)
    assert r.status_code == 200, r.text
    assert music(admin)["playing"]["requested_by"] == "Айгерим"


def test_song_can_be_left_out_and_bad_link_keeps_the_signal(admin):
    token, *_ = pair(admin)
    key = monitor_key(admin, token)
    signal(admin, key, "https://example.com/x", "a")
    assert state(admin, token)["signals"]["items"][0]["music_url"] is None
    signal(admin, key, YT, "b")
    s = next(i for i in state(admin, token)["signals"]["items"] if i["music_url"])
    cmd(admin, "signal_confirm", token, id=s["id"], donor_name="A", checked_in_kaspi=True, play_music=False)
    time.sleep(0.1)
    assert not admin.get("/api/music").json()["playing"]


def test_donation_added_from_the_phone(admin):
    token, *_ = pair(admin, "iPhone", "ios")
    args = {"donor_name": "Ерлан", "amount_minor": 10_000, "message": YT}
    assert cmd(admin, "donation_add", token, **args).status_code == 200
    assert music(admin)["playing"]["requested_by"] == "Ерлан"
    assert cmd(admin, "donation_add", token, **args).json()["error"]["code"] == "possible_duplicate"
