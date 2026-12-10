from __future__ import annotations

import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .database import connection, initialize_database
from .schemas import CallCreate, LoginRequest, PaymentCreate, SubscriberCreate, TariffCreate
from .security import ADMIN_PASSWORD, ADMIN_USERNAME, issue_token, require_user

@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    yield


app = FastAPI(
    title="TELECOM 3D API",
    description="Телефон компаниясы абоненттерін есепке алуды автоматтандыру жүйесінің API интерфейсі",
    version="1.0.0",
    lifespan=lifespan,
)

origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[item.strip() for item in origins if item.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "TELECOM 3D API"}


@app.post("/api/auth/login")
def login(payload: LoginRequest) -> dict[str, str]:
    # Credentials are configured through environment variables in deployment.
    import hmac
    if not hmac.compare_digest(payload.username, ADMIN_USERNAME) or not hmac.compare_digest(payload.password, ADMIN_PASSWORD):
        raise HTTPException(status_code=401, detail="Логин немесе құпиясөз қате")
    return {"access_token": issue_token(payload.username), "token_type": "bearer", "username": payload.username}


# Every operational endpoint below requires an authenticated administrator.

@app.get("/api/dashboard")
def dashboard(_: str = Depends(require_user)) -> dict[str, Any]:
    with connection() as conn:
        total_subscribers = conn.execute("SELECT COUNT(*) FROM subscribers").fetchone()[0]
        total_balance = conn.execute("SELECT COALESCE(SUM(balance), 0) FROM subscribers").fetchone()[0]
        payments_total = conn.execute("SELECT COALESCE(SUM(amount), 0) FROM payments").fetchone()[0]
        calls_total = conn.execute("SELECT COUNT(*) FROM calls").fetchone()[0]
        low_balance = conn.execute("SELECT COUNT(*) FROM subscribers WHERE balance < 1000").fetchone()[0]
        active_subscribers = conn.execute("SELECT COUNT(DISTINCT subscriber_id) FROM calls").fetchone()[0]
        monthly = conn.execute(
            """SELECT substr(pay_date, 1, 7) AS month, SUM(amount) AS total
               FROM payments GROUP BY substr(pay_date, 1, 7) ORDER BY month"""
        ).fetchall()
        tariff_mix = conn.execute(
            """SELECT t.name AS name, COUNT(s.id) AS value FROM tariffs t
               LEFT JOIN subscribers s ON s.tariff_id=t.id GROUP BY t.id ORDER BY t.id"""
        ).fetchall()
        recent_payments = conn.execute(
            """SELECT p.id, s.full_name, p.amount, p.method, p.pay_date
               FROM payments p JOIN subscribers s ON s.id=p.subscriber_id
               ORDER BY p.pay_date DESC, p.id DESC LIMIT 6"""
        ).fetchall()
        recent_calls = conn.execute(
            """SELECT c.id, s.full_name, c.destination, c.duration_sec, c.cost, c.call_date
               FROM calls c JOIN subscribers s ON s.id=c.subscriber_id
               ORDER BY c.call_date DESC, c.id DESC LIMIT 5"""
        ).fetchall()
        return {
            "kpis": {
                "subscribers": total_subscribers,
                "active_subscribers": active_subscribers,
                "total_balance": total_balance,
                "payments_total": payments_total,
                "calls_total": calls_total,
                "low_balance": low_balance,
            },
            "monthly_payments": [dict(row) for row in monthly],
            "tariff_mix": [dict(row) for row in tariff_mix],
            "recent_payments": [dict(row) for row in recent_payments],
            "recent_calls": [dict(row) for row in recent_calls],
        }


@app.get("/api/subscribers")
def get_subscribers(
    q: str = "",
    tariff_id: int | None = None,
    low_balance: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    _: str = Depends(require_user),
) -> dict[str, Any]:
    where: list[str] = []
    args: list[Any] = []
    if q.strip():
        where.append("(s.full_name LIKE ? OR s.phone_number LIKE ?)")
        pattern = f"%{q.strip()}%"
        args.extend([pattern, pattern])
    if tariff_id:
        where.append("s.tariff_id = ?")
        args.append(tariff_id)
    if low_balance:
        where.append("s.balance < 1000")
    clause = f"WHERE {' AND '.join(where)}" if where else ""
    with connection() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM subscribers s {clause}", args
        ).fetchone()[0]
        rows = conn.execute(
            f"""SELECT s.*, t.name AS tariff_name, t.monthly_fee
                FROM subscribers s JOIN tariffs t ON t.id=s.tariff_id
                {clause} ORDER BY s.id DESC LIMIT ? OFFSET ?""",
            [*args, page_size, (page - 1) * page_size],
        ).fetchall()
        return {"items": [dict(row) for row in rows], "total": total, "page": page, "page_size": page_size}


@app.post("/api/subscribers", status_code=201)
def create_subscriber(payload: SubscriberCreate, _: str = Depends(require_user)) -> dict[str, Any]:
    try:
        with connection() as conn:
            cur = conn.execute(
                """INSERT INTO subscribers(full_name, phone_number, tariff_id, reg_date, address, balance)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (payload.full_name.strip(), payload.phone_number, payload.tariff_id,
                 payload.reg_date, payload.address.strip(), payload.balance),
            )
            conn.commit()
            row = conn.execute(
                """SELECT s.*, t.name AS tariff_name, t.monthly_fee FROM subscribers s
                   JOIN tariffs t ON t.id=s.tariff_id WHERE s.id=?""", (cur.lastrowid,)
            ).fetchone()
            return dict(row)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail=_integrity_message(exc)) from exc


@app.put("/api/subscribers/{subscriber_id}")
def update_subscriber(subscriber_id: int, payload: SubscriberCreate, _: str = Depends(require_user)) -> dict[str, Any]:
    try:
        with connection() as conn:
            cur = conn.execute(
                """UPDATE subscribers SET full_name=?, phone_number=?, tariff_id=?, reg_date=?, address=?, balance=?
                   WHERE id=?""",
                (payload.full_name.strip(), payload.phone_number, payload.tariff_id,
                 payload.reg_date, payload.address.strip(), payload.balance, subscriber_id),
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Абонент табылмады")
            conn.commit()
            row = conn.execute(
                """SELECT s.*, t.name AS tariff_name, t.monthly_fee FROM subscribers s
                   JOIN tariffs t ON t.id=s.tariff_id WHERE s.id=?""", (subscriber_id,)
            ).fetchone()
            return dict(row)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail=_integrity_message(exc)) from exc


@app.delete("/api/subscribers/{subscriber_id}")
def delete_subscriber(subscriber_id: int, _: str = Depends(require_user)) -> dict[str, str]:
    try:
        with connection() as conn:
            cur = conn.execute("DELETE FROM subscribers WHERE id=?", (subscriber_id,))
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Абонент табылмады")
            conn.commit()
            return {"message": "Абонент жойылды"}
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Абонентті жою мүмкін емес: оған төлемдер немесе қоңыраулар байланыстырылған") from exc


@app.get("/api/tariffs")
def get_tariffs(_: str = Depends(require_user)) -> list[dict[str, Any]]:
    with connection() as conn:
        rows = conn.execute(
            """SELECT t.*, COUNT(s.id) AS subscribers_count FROM tariffs t
               LEFT JOIN subscribers s ON s.tariff_id=t.id GROUP BY t.id ORDER BY t.id"""
        ).fetchall()
        return [dict(row) for row in rows]


@app.post("/api/tariffs", status_code=201)
def create_tariff(payload: TariffCreate, _: str = Depends(require_user)) -> dict[str, Any]:
    try:
        with connection() as conn:
            cur = conn.execute(
                "INSERT INTO tariffs(name, monthly_fee, description) VALUES (?, ?, ?)",
                (payload.name.strip(), payload.monthly_fee, payload.description.strip()),
            )
            conn.commit()
            return dict(conn.execute("SELECT * FROM tariffs WHERE id=?", (cur.lastrowid,)).fetchone())
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Мұндай тариф атауы бар немесе енгізілген деректер жарамсыз") from exc


@app.put("/api/tariffs/{tariff_id}")
def update_tariff(tariff_id: int, payload: TariffCreate, _: str = Depends(require_user)) -> dict[str, Any]:
    try:
        with connection() as conn:
            cur = conn.execute(
                "UPDATE tariffs SET name=?, monthly_fee=?, description=? WHERE id=?",
                (payload.name.strip(), payload.monthly_fee, payload.description.strip(), tariff_id),
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Тариф табылмады")
            conn.commit()
            return dict(conn.execute("SELECT * FROM tariffs WHERE id=?", (tariff_id,)).fetchone())
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Тариф атауы қайталануы мүмкін емес") from exc


@app.delete("/api/tariffs/{tariff_id}")
def delete_tariff(tariff_id: int, _: str = Depends(require_user)) -> dict[str, str]:
    try:
        with connection() as conn:
            cur = conn.execute("DELETE FROM tariffs WHERE id=?", (tariff_id,))
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Тариф табылмады")
            conn.commit()
            return {"message": "Тариф жойылды"}
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Абоненттері бар тарифті жоюға болмайды") from exc


@app.get("/api/payments")
def get_payments(
    q: str = "",
    method: str = "",
    date_from: str = "",
    date_to: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    _: str = Depends(require_user),
) -> dict[str, Any]:
    where: list[str] = []
    args: list[Any] = []
    if q.strip():
        where.append("(s.full_name LIKE ? OR s.phone_number LIKE ?)")
        args.extend([f"%{q.strip()}%", f"%{q.strip()}%"])
    if method:
        where.append("p.method=?")
        args.append(method)
    if date_from:
        where.append("p.pay_date >= ?")
        args.append(date_from)
    if date_to:
        where.append("p.pay_date <= ?")
        args.append(date_to)
    clause = f"WHERE {' AND '.join(where)}" if where else ""
    with connection() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM payments p JOIN subscribers s ON s.id=p.subscriber_id {clause}", args
        ).fetchone()[0]
        rows = conn.execute(
            f"""SELECT p.*, s.full_name, s.phone_number FROM payments p
                JOIN subscribers s ON s.id=p.subscriber_id {clause}
                ORDER BY p.pay_date DESC, p.id DESC LIMIT ? OFFSET ?""",
            [*args, page_size, (page - 1) * page_size],
        ).fetchall()
        return {"items": [dict(row) for row in rows], "total": total, "page": page, "page_size": page_size}


@app.post("/api/payments", status_code=201)
def create_payment(payload: PaymentCreate, _: str = Depends(require_user)) -> dict[str, Any]:
    try:
        with connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            cur = conn.execute(
                "UPDATE subscribers SET balance = balance + ? WHERE id=?",
                (payload.amount, payload.subscriber_id),
            )
            if cur.rowcount == 0:
                conn.rollback()
                raise HTTPException(status_code=404, detail="Абонент табылмады")
            pay_date = datetime.now().strftime("%Y-%m-%d")
            payment_cur = conn.execute(
                "INSERT INTO payments(subscriber_id, pay_date, amount, method) VALUES (?, ?, ?, ?)",
                (payload.subscriber_id, pay_date, payload.amount, payload.method),
            )
            conn.commit()
            row = conn.execute(
                """SELECT p.*, s.full_name, s.phone_number, s.balance FROM payments p
                   JOIN subscribers s ON s.id=p.subscriber_id WHERE p.id=?""", (payment_cur.lastrowid,)
            ).fetchone()
            return dict(row)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail=_integrity_message(exc)) from exc


@app.get("/api/calls")
def get_calls(
    q: str = "",
    date_from: str = "",
    date_to: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    _: str = Depends(require_user),
) -> dict[str, Any]:
    where: list[str] = []
    args: list[Any] = []
    if q.strip():
        where.append("(s.full_name LIKE ? OR c.destination LIKE ?)")
        args.extend([f"%{q.strip()}%", f"%{q.strip()}%"])
    if date_from:
        where.append("substr(c.call_date,1,10) >= ?")
        args.append(date_from)
    if date_to:
        where.append("substr(c.call_date,1,10) <= ?")
        args.append(date_to)
    clause = f"WHERE {' AND '.join(where)}" if where else ""
    with connection() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM calls c JOIN subscribers s ON s.id=c.subscriber_id {clause}", args
        ).fetchone()[0]
        rows = conn.execute(
            f"""SELECT c.*, s.full_name, s.phone_number FROM calls c
                JOIN subscribers s ON s.id=c.subscriber_id {clause}
                ORDER BY c.call_date DESC, c.id DESC LIMIT ? OFFSET ?""",
            [*args, page_size, (page - 1) * page_size],
        ).fetchall()
        return {"items": [dict(row) for row in rows], "total": total, "page": page, "page_size": page_size}


@app.post("/api/calls", status_code=201)
def create_call(payload: CallCreate, _: str = Depends(require_user)) -> dict[str, Any]:
    with connection() as conn:
        row = conn.execute(
            """SELECT s.id, t.name AS tariff_name FROM subscribers s
               JOIN tariffs t ON t.id=s.tariff_id WHERE s.id=?""", (payload.subscriber_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Абонент табылмады")
        cost = int(payload.duration_sec * 0.2 + 0.5) if row["tariff_name"].strip().lower() == "мини" else 0
        call_date = payload.call_date or datetime.now().strftime("%Y-%m-%d %H:%M")
        try:
            cur = conn.execute(
                """INSERT INTO calls(subscriber_id, call_date, duration_sec, destination, cost)
                   VALUES (?, ?, ?, ?, ?)""",
                (payload.subscriber_id, call_date, payload.duration_sec, payload.destination.strip(), cost),
            )
            conn.commit()
            result = conn.execute(
                """SELECT c.*, s.full_name, s.phone_number FROM calls c
                   JOIN subscribers s ON s.id=c.subscriber_id WHERE c.id=?""", (cur.lastrowid,)
            ).fetchone()
            return dict(result)
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail=_integrity_message(exc)) from exc


REPORTS: dict[str, tuple[str, str]] = {
    "all_subscribers": ("Барлық абоненттер", "SELECT id, full_name AS 'Аты-жөні', phone_number AS 'Телефон', balance AS 'Баланс' FROM subscribers ORDER BY id"),
    "by_tariff": ("Тариф бойынша абоненттер", "SELECT t.name AS 'Тариф', COUNT(s.id) AS 'Абонент саны' FROM tariffs t LEFT JOIN subscribers s ON s.tariff_id=t.id GROUP BY t.id ORDER BY COUNT(s.id) DESC"),
    "low_balance": ("Балансы 1000 ₸-ден төмен", "SELECT full_name AS 'Аты-жөні', phone_number AS 'Телефон', balance AS 'Баланс' FROM subscribers WHERE balance < 1000 ORDER BY balance"),
    "registered_period": ("Тіркелген абоненттер", "SELECT full_name AS 'Аты-жөні', reg_date AS 'Тіркелген күні' FROM subscribers WHERE reg_date BETWEEN '2026-01-01' AND '2026-12-31' ORDER BY reg_date"),
    "payment_summary": ("Төлемдердің жалпы статистикасы", "SELECT COUNT(*) AS 'Төлем саны', SUM(amount) AS 'Жалпы сома', ROUND(AVG(amount),1) AS 'Орташа төлем', MIN(amount) AS 'Ең аз төлем', MAX(amount) AS 'Ең көп төлем' FROM payments"),
    "payment_methods": ("Төлем тәсілдері бойынша", "SELECT method AS 'Төлем тәсілі', COUNT(*) AS 'Төлем саны', SUM(amount) AS 'Жалпы сома' FROM payments GROUP BY method ORDER BY SUM(amount) DESC"),
    "monthly_payments": ("Айлық төлем динамикасы", "SELECT substr(pay_date,1,7) AS 'Ай', COUNT(*) AS 'Төлем саны', SUM(amount) AS 'Түсім, ₸' FROM payments GROUP BY substr(pay_date,1,7) ORDER BY 1"),
    "calls_by_subscriber": ("Абоненттердің қоңырау статистикасы", "SELECT s.full_name AS 'Аты-жөні', COUNT(c.id) AS 'Қоңырау саны', COALESCE(SUM(c.duration_sec),0) AS 'Ұзақтығы, сек', COALESCE(SUM(c.cost),0) AS 'Құны, ₸' FROM subscribers s LEFT JOIN calls c ON c.subscriber_id=s.id GROUP BY s.id ORDER BY COUNT(c.id) DESC"),
    "average_call": ("Қоңыраудың орташа ұзақтығы", "SELECT ROUND(AVG(duration_sec),1) AS 'Орташа ұзақтық, сек', ROUND(AVG(duration_sec)/60.0,1) AS 'Орташа ұзақтық, мин' FROM calls"),
    "top_callers": ("Ең белсенді абоненттер", "SELECT s.full_name AS 'Аты-жөні', COUNT(c.id) AS 'Қоңырау саны', SUM(c.duration_sec)/60.0 AS 'Минут' FROM subscribers s JOIN calls c ON c.subscriber_id=s.id GROUP BY s.id HAVING COUNT(c.id)>=2 ORDER BY COUNT(c.id) DESC LIMIT 10"),
    "call_costs": ("Қоңыраулар құны", "SELECT SUM(cost) AS 'Жалпы құны, ₸', AVG(cost) AS 'Орташа құны, ₸', MAX(cost) AS 'Ең қымбат қоңырау, ₸' FROM calls"),
    "without_payments": ("Төлемі жоқ абоненттер", "SELECT s.full_name AS 'Аты-жөні', s.phone_number AS 'Телефон' FROM subscribers s LEFT JOIN payments p ON p.subscriber_id=s.id WHERE p.id IS NULL"),
    "without_calls": ("Қоңырауы жоқ абоненттер", "SELECT s.full_name AS 'Аты-жөні', s.phone_number AS 'Телефон' FROM subscribers s LEFT JOIN calls c ON c.subscriber_id=s.id WHERE c.id IS NULL"),
    "tariff_revenue": ("Тариф бойынша төлем түсімі", "SELECT t.name AS 'Тариф', COUNT(p.id) AS 'Төлем саны', COALESCE(SUM(p.amount),0) AS 'Түсім, ₸' FROM tariffs t JOIN subscribers s ON s.tariff_id=t.id LEFT JOIN payments p ON p.subscriber_id=s.id GROUP BY t.id ORDER BY SUM(p.amount) DESC"),
    "balance_levels": ("Баланс деңгейлері", "SELECT CASE WHEN balance<500 THEN 'Төмен' WHEN balance<3000 THEN 'Қалыпты' ELSE 'Жоғары' END AS 'Деңгей', COUNT(*) AS 'Абонент саны', SUM(balance) AS 'Баланс сомасы' FROM subscribers GROUP BY 1"),
    "calls_destination": ("Қоңырау бағыттары", "SELECT CASE WHEN destination LIKE '+7%' THEN 'Қазақстан' ELSE 'Халықаралық' END AS 'Бағыт', COUNT(*) AS 'Қоңырау саны', SUM(duration_sec)/60.0 AS 'Минут' FROM calls GROUP BY 1"),
    "high_balance": ("Орташадан жоғары балансы барлар", "SELECT full_name AS 'Аты-жөні', balance AS 'Баланс' FROM subscribers WHERE balance > (SELECT AVG(balance) FROM subscribers) ORDER BY balance DESC"),
    "payment_history": ("Абоненттер бойынша төлем тарихы", "SELECT s.full_name AS 'Аты-жөні', p.pay_date AS 'Күні', p.amount AS 'Сома, ₸', p.method AS 'Тәсіл' FROM payments p JOIN subscribers s ON s.id=p.subscriber_id ORDER BY p.pay_date DESC LIMIT 100"),
    "subscriber_tariff": ("Абонент және тариф ақпараты (INNER JOIN)", "SELECT s.full_name AS 'Аты-жөні', s.phone_number AS 'Телефон', t.name AS 'Тариф', t.monthly_fee AS 'Айлық төлем' FROM subscribers s INNER JOIN tariffs t ON t.id=s.tariff_id ORDER BY s.full_name"),
    "october_payments": ("Қазан айындағы төлемдер", "SELECT s.full_name AS 'Аты-жөні', p.pay_date AS 'Күні', p.amount AS 'Сома, ₸' FROM payments p JOIN subscribers s ON s.id=p.subscriber_id WHERE p.pay_date BETWEEN '2026-10-01' AND '2026-10-31' ORDER BY p.pay_date"),
    "payment_by_tariff": ("Үш кесте арқылы тариф түсімі", "SELECT t.name AS 'Тариф', SUM(p.amount) AS 'Түсім, ₸' FROM payments p JOIN subscribers s ON s.id=p.subscriber_id JOIN tariffs t ON t.id=s.tariff_id GROUP BY t.id ORDER BY SUM(p.amount) DESC"),
    "left_join_payment": ("Төлемі жоқтарды нөлмен көрсету (LEFT JOIN)", "SELECT s.full_name AS 'Аты-жөні', COALESCE(SUM(p.amount),0) AS 'Төлем сомасы, ₸' FROM subscribers s LEFT JOIN payments p ON p.subscriber_id=s.id GROUP BY s.id ORDER BY 2"),
    "low_vs_fee": ("Айлық төлемге балансы жетпейтіндер", "SELECT s.full_name AS 'Аты-жөні', t.name AS 'Тариф', s.balance AS 'Баланс', t.monthly_fee-s.balance AS 'Жетіспейтін сома, ₸' FROM subscribers s JOIN tariffs t ON t.id=s.tariff_id WHERE s.balance<t.monthly_fee ORDER BY 4 DESC"),
    "no_activity": ("Төлемі де, қоңырауы да жоқ абоненттер", "SELECT full_name AS 'Аты-жөні' FROM subscribers WHERE id NOT IN (SELECT subscriber_id FROM payments) AND id NOT IN (SELECT subscriber_id FROM calls)"),
    "subscriber_view": ("Абоненттің жинақталған картасы (VIEW)", "SELECT * FROM v_subscriber_card ORDER BY balance DESC"),
    "query_plan": ("Индексті пайдалану жоспары", "EXPLAIN QUERY PLAN SELECT * FROM payments WHERE subscriber_id=1"),
}


@app.get("/api/reports")
def list_reports(_: str = Depends(require_user)) -> list[dict[str, str]]:
    return [{"key": key, "title": title, "sql": sql} for key, (title, sql) in REPORTS.items()]


@app.get("/api/reports/{report_key}")
def run_report(report_key: str, _: str = Depends(require_user)) -> dict[str, Any]:
    report = REPORTS.get(report_key)
    if not report:
        raise HTTPException(status_code=404, detail="Есеп табылмады")
    title, sql = report
    with connection() as conn:
        rows = conn.execute(sql).fetchall()
        columns = [item[0] for item in conn.execute(sql).description or []]
        return {"key": report_key, "title": title, "sql": sql, "columns": columns, "rows": [dict(row) for row in rows], "count": len(rows)}


def _integrity_message(exc: sqlite3.IntegrityError) -> str:
    message = str(exc).lower()
    if "unique" in message:
        return "Бұл телефон нөмірі немесе тариф атауы бұрын тіркелген"
    if "foreign key" in message:
        return "Байланысты жазбаны табу мүмкін емес немесе оны жоюға шектеу бар"
    if "check constraint" in message:
        return "Енгізілген мән рұқсат етілген шартқа сәйкес емес"
    return "Деректер базасының тұтастық қатесі"


@app.exception_handler(sqlite3.Error)
async def sqlite_error_handler(_, exc: sqlite3.Error) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": "Деректер базасымен жұмыс істеу кезінде қате пайда болды"})
