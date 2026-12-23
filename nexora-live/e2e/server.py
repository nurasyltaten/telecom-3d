"""Test-only server: the real app on a temporary database, with the music services'
oEmbed answers stubbed so the run needs no internet. Never use it outside tests."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
os.chdir(root / "backend")
sys.path.insert(0, str(root / "backend"))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8010
os.environ.update(NEXORA_ENV="test", NEXORA_DATABASE_URL=f"sqlite+aiosqlite:///{tempfile.mkdtemp()}/e2e.db",
                  NEXORA_PUBLIC_URL=f"http://127.0.0.1:{port}", NEXORA_LOG_LEVEL="WARNING")
subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True, capture_output=True)

import httpx
import uvicorn

from nexora.integrations.music.resolver import resolver
from nexora.main import app
from nexora.realtime.limiter import limiter

TITLES = {"aaaaaaaaaaa": ("Ночной город", "Группа Север"), "bbbbbbbbbbb": ("Степной ветер", "Аружан"),
          "ccccccccccc": ("Последний рейс", "Дуэт Алатау"), "ddddddddddd": ("Утро в горах", "Мирас")}


def oembed(r: httpx.Request) -> httpx.Response:
    t = TITLES.get(r.url.params["url"][-11:])
    return httpx.Response(200, json={"title": t[0], "author_name": t[1]}) if t else httpx.Response(404)


resolver.transport = httpx.MockTransport(oembed)
limiter.enabled = False
uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
