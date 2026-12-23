import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from nexora.config import Config
from nexora.main import app
from nexora.realtime.limiter import limiter

from .conftest import PASSWORD, register


def test_admin_routes_require_session(client):
    open_ = {"/api/health", "/api/auth/status", "/api/auth/register", "/api/auth/login"}
    checked = 0
    for path, methods in client.get("/api/openapi.json").json()["paths"].items():
        if path in open_ or path.startswith(("/api/public", "/api/overlay/", "/api/pair/phone/")) or path.endswith("/{key}"):
            continue
        for m in methods:
            url = path.replace("{id}", "0" * 32).replace("{action}", "approve")
            assert client.request(m, url, json={}).status_code == 401, (m, path)
            checked += 1
    assert checked > 35


def test_registration_closes_after_first_account(admin):
    r = admin.post("/api/auth/register", json={"email": "b@example.com", "password": PASSWORD, "channel_name": "x", "slug": "other"})
    assert r.status_code == 403


def test_login_logout_and_password_change(admin):
    other = TestClient(app)
    other.portal = admin.portal
    bad = other.post("/api/auth/login", json={"email": "a@example.com", "password": "nope"})
    assert bad.status_code == 401
    assert other.post("/api/auth/login", json={"email": "A@example.com", "password": PASSWORD}).status_code == 200
    assert other.get("/api/auth/me").status_code == 200
    assert admin.post("/api/auth/password", json={"current": PASSWORD, "new": "another long one"}).status_code == 200
    assert other.get("/api/auth/me").status_code == 401  # other sessions are closed
    assert admin.get("/api/auth/me").status_code == 200
    token = admin.cookies["nx_session"]
    admin.post("/api/auth/logout")
    admin.cookies.set("nx_session", token)
    assert admin.get("/api/auth/me").status_code == 401  # revoked on the server, not only in the browser


def test_cross_site_requests_refused(admin):
    r = admin.post("/api/streams/start", json={"title": "x"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    with pytest.raises(WebSocketDisconnect):
        with admin.websocket_connect("/ws/admin", headers={"Origin": "https://evil.example"}):
            pass


def test_channels_are_isolated(admin, give, monkeypatch):
    d = give()
    monkeypatch.setattr("nexora.services.auth.get_config", lambda: Config(allow_registration=True))
    register(admin, "second", "b@example.com")  # cookie now belongs to the second owner
    assert admin.get("/api/donations").json()["total"] == 0
    assert admin.post(f"/api/donations/{d['id']}/reverse", json={}).status_code == 404


def test_rate_limit(client):
    limiter.enabled = True
    codes = [client.post("/api/auth/login", json={"email": "x@example.com", "password": "x"}).status_code for _ in range(12)]
    assert codes[:10] == [401] * 10 and codes[10:] == [429] * 2


def test_large_body_and_headers(client):
    r = client.post("/api/auth/login", content=b"x" * 300_000)
    assert r.status_code == 413
    h = client.get("/api/health").headers
    assert "frame-ancestors 'none'" in h["content-security-policy"] and h["x-content-type-options"] == "nosniff"


def test_production_config_is_strict():
    with pytest.raises(ValueError):
        Config(env="production", database_url="sqlite+aiosqlite:///x.db", public_url="https://x.kz")
    with pytest.raises(ValueError):
        Config(env="production", database_url="postgresql+asyncpg://x", public_url="http://x.kz")


def test_settings_validation(admin):
    ch = admin.get("/api/auth/me").json()["channel"]
    for link in ("https://kaspi.kz.evil.com/x", "javascript:alert(1)", "http://pay.kaspi.kz/x"):
        ch["settings"]["donations"]["kaspi_link"] = link
        r = admin.put("/api/channel", json={k: ch[k] for k in ("name", "slug", "settings")})
        assert r.status_code == 422, link
