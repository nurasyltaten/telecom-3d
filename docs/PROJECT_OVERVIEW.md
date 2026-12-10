# TELECOM 3D — техникалық шолу

## 1. Жалпы архитектура

```mermaid
flowchart LR
  A[React + TypeScript UI] -->|REST / JSON| B[FastAPI]
  B --> C[Service & Validation]
  C --> D[Python sqlite3]
  D --> E[(telecom.db / SQLite)]
  A --> F[Three.js / React Three Fiber]
  A --> G[Recharts Analytics]
```

Frontend пен backend бөлек іске қосылады. React браузер интерфейсін көрсетеді, FastAPI бизнес-логиканы және REST API-ді қамтамасыз етеді, ал SQLite курстық жұмыстағы төрт реляциялық кестені сақтайды.

## 2. ER-модель

```mermaid
erDiagram
  TARIFFS ||--o{ SUBSCRIBERS : tariff_id
  SUBSCRIBERS ||--o{ PAYMENTS : subscriber_id
  SUBSCRIBERS ||--o{ CALLS : subscriber_id
  TARIFFS {
    INTEGER id PK
    TEXT name UK
    INTEGER monthly_fee
    TEXT description
  }
  SUBSCRIBERS {
    INTEGER id PK
    TEXT full_name
    TEXT phone_number UK
    INTEGER tariff_id FK
    TEXT reg_date
    TEXT address
    INTEGER balance
  }
  PAYMENTS {
    INTEGER id PK
    INTEGER subscriber_id FK
    TEXT pay_date
    INTEGER amount
    TEXT method
  }
  CALLS {
    INTEGER id PK
    INTEGER subscriber_id FK
    TEXT call_date
    INTEGER duration_sec
    TEXT destination
    INTEGER cost
  }
```

## 3. Негізгі API

| Әдіс | Endpoint | Мақсаты |
|---|---|---|
| POST | `/api/auth/login` | Әкімшіні авторизациялау |
| GET | `/api/dashboard` | KPI және dashboard статистикасы |
| GET / POST | `/api/subscribers` | Абоненттерді оқу / қосу |
| PUT / DELETE | `/api/subscribers/{id}` | Абонентті өзгерту / жою |
| GET / POST | `/api/tariffs` | Тарифтерді оқу / қосу |
| PUT / DELETE | `/api/tariffs/{id}` | Тарифті өзгерту / жою |
| GET / POST | `/api/payments` | Төлемдер тізімі / шотты толықтыру |
| GET / POST | `/api/calls` | Қоңыраулар тізімі / тіркеу |
| GET | `/api/reports` | Қолжетімді аналитикалық есептер |
| GET | `/api/reports/{key}` | Таңдалған SQL есебін орындау |
| GET | `/api/health` | Сервер күйін тексеру |

Барлық операциялық endpoint-тер Bearer token талап етеді. Авторизация endpoint-і мен health endpoint-і ашық.

## 4. Бизнес-ережелер

- `phone_number` — UNIQUE.
- `tariffs.name` — UNIQUE.
- `payments.amount > 0`.
- `calls.duration_sec > 0`.
- Төлем тәсілдері: `Kaspi`, `Карта`, `Қолма-қол`.
- Баланс 1000 ₸-ден төмен болса, абонент ескерту ретінде белгіленеді.
- Төлем кезінде баланс өсімі мен `payments` жазбасы бір транзакцияда орындалады.
- «Мини» тарифі үшін қоңырау құны `round(duration_sec × 0.2)` формуласымен есептеледі; басқа тарифтерде құн — 0.
- Абонентте төлем немесе қоңырау болса, оны жоюға болмайды (`ON DELETE RESTRICT`).
- Тарифте абонент болса, тарифті жоюға болмайды.
- Әр SQLite қосылымында `PRAGMA foreign_keys = ON` қосылады.

## 5. SQL мүмкіндіктері

Алдын ала дайындалған 26 аналитикалық есеп SQL-дің `WHERE`, `BETWEEN`, `IN`, `LIKE`, `ORDER BY`, `LIMIT`, `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`, `GROUP BY`, `HAVING`, `INNER JOIN`, `LEFT JOIN`, ішкі сұратымдар, `NOT IN`, `CASE`, `VIEW` және `EXPLAIN QUERY PLAN` конструкцияларын қамтиды. Есеп сұратымдары тек оқуға арналған; frontend қолданушысы еркін SQL өзгерту арқылы деректерді жоя алмайды.
