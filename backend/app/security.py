from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from fastapi import Header, HTTPException

ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Telecom2026!")
SECRET = os.getenv("TELECOM_SECRET", "change-this-secret-before-deployment-2026").encode("utf-8")


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def issue_token(username: str) -> str:
    payload = {"sub": username, "exp": int(time.time()) + 60 * 60 * 12}
    body = _b64(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signature = _b64(hmac.new(SECRET, body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{signature}"


def verify_token(token: str) -> str | None:
    try:
        body, signature = token.split(".", 1)
        expected = _b64(hmac.new(SECRET, body.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload.get("sub")
    except (ValueError, TypeError, json.JSONDecodeError):
        return None


def require_user(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Авторизация қажет")
    username = verify_token(authorization[7:])
    if not username:
        raise HTTPException(status_code=401, detail="Сессия аяқталған. Қайта кіріңіз.")
    return username
