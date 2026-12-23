import asyncio
import os
import tempfile

os.environ["NEXORA_ENV"] = "test"
os.environ["NEXORA_DATABASE_URL"] = os.environ.get(
    "NEXORA_TEST_DATABASE_URL", f"sqlite+aiosqlite:///{tempfile.mkdtemp()}/test.db")
os.environ["NEXORA_PUBLIC_URL"] = "http://testserver"

import httpx
import pytest
from fastapi.testclient import TestClient

from nexora.db import Base, make_engine
from nexora.integrations.music.resolver import resolver
from nexora.main import app
from nexora.realtime.limiter import limiter

PASSWORD = "correct horse battery"


async def _reset():
    # Own engine: this runs in a separate event loop, before the app starts.
    eng = make_engine(os.environ["NEXORA_DATABASE_URL"])
    async with eng.begin() as c:
        await c.run_sync(Base.metadata.drop_all)
        await c.run_sync(Base.metadata.create_all)
    await eng.dispose()


def fake_oembed(request: httpx.Request) -> httpx.Response:
    assert request.url.host in ("www.youtube.com", "soundcloud.com"), "only fixed oEmbed hosts may be called"
    url = request.url.params["url"]
    if "gone" in url:
        return httpx.Response(404)
    if "soundcloud" in url:
        return httpx.Response(200, json={"title": "Song by Artist", "author_name": "Artist",
                                         "thumbnail_url": "https://evil.example/x.jpg", "html": "<script>"})
    return httpx.Response(200, json={"title": f"Video {url[-11:]}", "author_name": "Band - Topic"})


@pytest.fixture
def client():
    limiter.enabled = False
    limiter._hits.clear()
    resolver.transport = httpx.MockTransport(fake_oembed)
    asyncio.run(_reset())
    with TestClient(app) as c:
        yield c


def register(c, slug="demo", email="a@example.com"):
    r = c.post("/api/auth/register", json={"email": email, "password": PASSWORD, "channel_name": "Demo", "slug": slug})
    assert r.status_code == 201, r.text
    assert c.post("/api/channel/operator").status_code == 200
    return r


@pytest.fixture
def admin(client):
    register(client)
    return client


@pytest.fixture
def give(admin):
    def _give(name="Айжан", tenge=1000, **kw):
        r = admin.post("/api/donations", json={"donor_name": name, "amount_minor": tenge * 100, "allow_duplicate": True, **kw})
        assert r.status_code == 201, r.text
        return r.json()
    return _give


def patch_settings(c, section, **kw):
    ch = c.get("/api/auth/me").json()["channel"]
    ch["settings"][section].update(kw)
    r = c.put("/api/channel", json={"name": ch["name"], "slug": ch["slug"], "settings": ch["settings"]})
    assert r.status_code == 200, r.text
