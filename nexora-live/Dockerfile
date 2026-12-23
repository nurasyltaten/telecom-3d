FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-slim AS remote
WORKDIR /app/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci
COPY mobile/ ./
RUN npx expo export -p web --output-dir /remote

FROM python:3.13-slim
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=web /web/dist /app/frontend/dist
COPY --from=remote /remote /app/frontend/dist/remote
RUN useradd --system nexora
USER nexora
EXPOSE 8000
# Forwarded headers are trusted only from FORWARDED_ALLOW_IPS (your reverse proxy).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn nexora.main:app --host 0.0.0.0 --port 8000 --proxy-headers --no-access-log"]
