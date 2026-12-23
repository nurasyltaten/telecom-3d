# NEXORA LIVE

Донаты в тенге, алерты, рейтинг, заказ музыки, цели и конструктор оверлеев для TikTok LIVE. Управление с компьютера и телефона.

| Папка | Что это |
|---|---|
| `backend`, `frontend` | сервер и веб-панель |
| `desktop` | приложение для Windows, [сборка](desktop/README.md) |
| `mobile` | пульт для Android и iOS, [сборка](mobile/README.md) |

## Запуск на своём компьютере

**Windows, из готового архива:** дважды щёлкните `start-windows.bat`. Он установит компоненты, запустит сервер и покажет адрес для телефона. На других системах: `python3 start.py`.

Вручную:

Нужны Python 3.12+ и Node 22+.

```bash
cd nexora-live/frontend && npm ci && npm run build
cd ../mobile && npm ci && npm run build:web   # пульт для браузера телефона, после сборки frontend
cd ../backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn nexora.main:app --port 8000 --no-access-log
```

На Windows вместо `.venv/bin/` пишите `.venv\Scripts\`. Откройте http://localhost:8000 и создайте канал. Первый аккаунт создаётся свободно, затем регистрация закрывается.

Для разработки интерфейса запустите рядом `npm run dev` в `frontend` и откройте http://localhost:5173.

## Первый эфир

1. **Настройки → Донаты**: подтвердите право принимать платежи, вставьте ссылку Kaspi и инструкцию для зрителя.
2. **Overlay Studio**: скопируйте ссылку сцены и добавьте в OBS как «Браузер» с размером с карточки.
3. Во вкладке **Алерты** нажмите «Тест в оверлее».
4. Разместите ссылку `/c/ваш-адрес` в профиле TikTok. С домашнего компьютера она зрителям не откроется: нужен сервер, см. [DEPLOY](docs/DEPLOY.md).
5. Нажмите **Начать эфир** и подтверждайте заявки, когда видите деньги в Kaspi.

## Подключить телефон

1. Запустите сервер с `--host 0.0.0.0` или на своём домене.
2. На компьютере откройте **Устройства → Показать QR-код**.
3. Отсканируйте код камерой телефона и нажмите «Открыть пульт», либо сканируйте в приложении. Сверьте 4 цифры на двух экранах.

На iPhone пульт работает в Safari без установки.

## Документы

[Продукт](docs/PRODUCT_SPEC.md) · [Архитектура](docs/ARCHITECTURE.md) · [Kaspi](docs/KASPI.md) · [Развёртывание](docs/DEPLOY.md) · [План](docs/ROADMAP.md) · [Переход на 2.0](docs/MIGRATION_2.0.md)

## Тесты

```bash
cd backend && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/python -m pytest
NEXORA_TEST_DATABASE_URL=postgresql+asyncpg://user@localhost/nexora_test .venv/bin/python -m pytest  # база будет очищена
cd frontend && npm test
node e2e/run.mjs   # весь сценарий в браузере; нужны собранный frontend и Playwright
xvfb-run -a node e2e/desktop.mjs                                  # приложение для Windows
node e2e/mobile.mjs                                               # пульт рядом с панелью
gradle -p mobile/modules/kaspi-monitor/parser-tests test          # разбор уведомлений Kaspi
```

Забыли пароль: `cd backend && .venv/bin/python -m nexora.cli reset-password email@example.com`.
