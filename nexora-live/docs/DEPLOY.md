# Развёртывание

## Docker Compose

Нужен сервер с Docker и домен, направленный на него.

```bash
cp .env.example .env      # укажите DOMAIN и POSTGRES_PASSWORD
docker compose up -d --build
```

Caddy сам получит HTTPS-сертификат. Миграции применяются при старте. Сразу создайте первый аккаунт: до этого регистрация открыта для любого, кто откроет сайт.

## Переменные

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `NEXORA_ENV` | `development` | `production` требует PostgreSQL и https |
| `NEXORA_DATABASE_URL` | SQLite-файл | `postgresql+asyncpg://…` |
| `NEXORA_REDIS_URL` | нет | обязателен, если процессов больше одного |
| `NEXORA_PUBLIC_URL` | `http://localhost:8000` | внешний адрес, проверка Origin |
| `NEXORA_ALLOW_REGISTRATION` | `false` | разрешить новые каналы после первого |
| `NEXORA_SESSION_DAYS` | `14` | срок входа |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1` | какому прокси верить (для uvicorn) |

`FORWARDED_ALLOW_IPS=*` безопасен только пока порт приложения закрыт снаружи, как в compose. Иначе можно подделать IP и обойти список адресов Kaspi.

## Эксплуатация

- Проверка: `GET /api/health`. Логи: JSON в stdout, без токенов.
- Резервная копия: `docker compose exec db pg_dump -U nexora nexora > backup.sql`.
- Сброс пароля: `docker compose exec app python -m nexora.cli reset-password email@example.com`.
- Обновление: `git pull && docker compose up -d --build`.

## OBS и TikTok LIVE Studio

- **OBS**: Источники → Браузер → ссылка сцены, ширина и высота с карточки. Поле «Пользовательский CSS» не меняйте. Чтобы слышать звук алертов отдельно, включите «Управлять аудио через OBS».
- **TikTok LIVE Studio**: источник «Ссылка» (Link), если он есть в вашей версии. Официального описания прозрачности мы не нашли, а в сообществе сообщают о чёрном фоне. Проверьте до эфира; запасной путь — OBS с виртуальной камерой.
- Плеер YouTube требует, чтобы сцена открывалась по http(s)-адресу, а видео оставалось видимым.
