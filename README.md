# TELECOM 3D — Subscriber Management System

Курстық жұмысқа арналған толық веб-қосымша: **React + TypeScript + Three.js** интерфейсі, **FastAPI** backend және **SQLite** деректер базасы.

## Іске асырылған мүмкіндіктер

- 3D телекоммуникациялық глобус, басқару панелі және адаптивті dark SaaS UI.
- Әкімшіге арналған token-based login.
- Абоненттерді қосу, өзгерту, жою, іздеу, тариф бойынша сүзу және төмен баланс фильтрі.
- Тарифтерді басқару.
- Төлем тіркеу: баланс пен төлем жазбасы бір транзакцияда жаңартылады.
- Қоңырауларды тіркеу: «Мини» тарифінде 0,2 ₸/сек, қалған тарифтерде 0 ₸/сек.
- 26 нақты SQLite аналитикалық есебі, SQL preview және CSV экспорты.
- `v_subscriber_card` көрінісі, индекстер, сыртқы кілттер және сілтемелік тұтастық.
- Бастапқы деректер курстық жұмыста көрсетілген көлеммен сәйкес: 3 тариф, 8 абонент, 19 төлем, 22 қоңырау. Барлық есімдер мен нөмірлер — демонстрациялық тест деректері.

## Технологиялар

**Frontend:** React 18, TypeScript, Vite, Three.js, React Three Fiber, Drei, Framer Motion, Recharts, Lucide React.

**Backend:** Python 3.10+, FastAPI, Pydantic v2, SQLite (`sqlite3`).

## Жобаны іске қосу

### 1. Backend

Терминал 1:

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
python -m pip install -r requirements.txt
# Қажет болса backend/.env.example файлын backend/.env деп көшіріп, мәндерін өзгертіңіз.
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API құжаттамасы: http://localhost:8000/docs

Деректер базасы автоматты түрде `backend/data/telecom.db` жолында жасалады. Бастапқы жазбалар тек бос базаға бір рет енгізіледі.

### 2. Frontend

Терминал 2:

```bash
cd frontend
npm install
npm run dev
```

Браузерде: http://localhost:5173

### 3. Кіру деректері

Әдепкі жергілікті демонстрация:

- Username: `admin`
- Password: `Telecom2026!`

Жария ортаға шығарғанда `ADMIN_PASSWORD` және `TELECOM_SECRET` мәндерін міндетті түрде өзгертіңіз. `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `TELECOM_SECRET`, `CORS_ORIGINS` environment variables арқылы беріледі.

## Тестілеу

Backend ішінен:

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

Тесттер авторизацияны, dashboard деректерін, барлық 26 SQL есепті, төлем транзакциясын, қоңырау құнын және рұқсатсыз сұранымды тексереді.

## Деректер базасының құрылымы

- `tariffs(id, name, monthly_fee, description)`
- `subscribers(id, full_name, phone_number, tariff_id, reg_date, address, balance)`
- `payments(id, subscriber_id, pay_date, amount, method)`
- `calls(id, subscriber_id, call_date, duration_sec, destination, cost)`

Байланыстар: `tariffs 1:N subscribers`, `subscribers 1:N payments`, `subscribers 1:N calls`.

Әр қосылымда `PRAGMA foreign_keys = ON` орындалады. Ақшалай өрістер INTEGER түрінде сақталады. SQL сұратымдар параметрленген; аналитикада тек алдын ала анықталған read-only SQL есептері орындалады.

## Ескерту

Бұл — курстық жұмыс пен демонстрацияға арналған локалды әкімшілік веб-қосымша. SQLite шағын және оқу жобасына сай. Өндірістік көппайдаланушылық телеком жүйесіне шығар алдында қауіпсіздік аудиті, рөлдер, HTTPS, резервтік көшіру, журналдау және клиент-сервер ДББЖ архитектурасы қажет.
