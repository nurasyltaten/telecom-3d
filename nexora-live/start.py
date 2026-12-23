"""One-step start on a home computer: installs what is missing, updates the database, runs the server."""
import hashlib
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import venv
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND, ENV = ROOT / "backend", ROOT / "backend" / ".venv"
PY = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
PORT = int(os.environ.get("NEXORA_PORT", "8000"))


def lan_address() -> str | None:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))  # sends nothing, only picks the network card
            return s.getsockname()[0]
        except OSError:
            return None


def healthy() -> bool:
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return b'"ok"' in opener.open(f"http://127.0.0.1:{PORT}/api/health", timeout=2).read()
    except OSError:
        return False


def announce() -> None:
    for _ in range(120):
        if healthy():
            break
        time.sleep(0.5)
    else:
        return
    ip = lan_address()
    print("\n" + "=" * 58)
    print("  NEXORA LIVE работает. Не закрывайте это окно.")
    print(f"\n  На этом компьютере:  http://localhost:{PORT}")
    if ip:
        print(f"  На телефоне:         http://{ip}:{PORT}/remote")
        print("  Телефон должен быть в той же сети Wi-Fi.")
    print("=" * 58 + "\n", flush=True)
    if not os.environ.get("NEXORA_NO_BROWSER"):
        webbrowser.open(f"http://localhost:{PORT}")


def main() -> None:
    if sys.version_info < (3, 12):
        sys.exit("Нужен Python 3.12 или новее: https://www.python.org/downloads/")
    if not (ROOT / "frontend" / "dist" / "index.html").exists():
        sys.exit("Нет собранной панели. Скачайте готовый архив или выполните в папке frontend: npm ci && npm run build")
    if healthy():
        sys.exit(f"NEXORA LIVE уже запущен: http://localhost:{PORT}")
    if not PY.exists():
        print("Первый запуск: готовлю окружение…", flush=True)
        venv.create(ENV, with_pip=True)
    req = BACKEND / "requirements.txt"
    extra = BACKEND / "requirements-windows.txt"
    stamp, want = ENV / "installed.txt", hashlib.sha256(req.read_bytes() + extra.read_bytes()).hexdigest()
    if not stamp.exists() or stamp.read_text() != want:
        print("Устанавливаю компоненты, это займёт пару минут…", flush=True)
        subprocess.run([PY, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", req], check=True)
        if os.name == "nt" and subprocess.run([PY, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", extra]).returncode:
            print("Чтение уведомлений iPhone не установилось. Остальное работает.", flush=True)
        stamp.write_text(want)
    subprocess.run([PY, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, check=True)
    threading.Thread(target=announce, daemon=True).start()
    subprocess.run([PY, "-m", "uvicorn", "nexora.main:app", "--host", "0.0.0.0", "--port", str(PORT), "--no-access-log"], cwd=BACKEND)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    try:
        main()
    except KeyboardInterrupt:
        pass
    except subprocess.CalledProcessError:
        sys.exit("Не получилось. Проверьте интернет и запустите ещё раз. Если не поможет, пришлите текст из этого окна.")
