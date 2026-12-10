from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

BASE_DIR = Path(__file__).resolve().parents[1]
DB_PATH = Path(os.getenv("TELECOM_DB_PATH") or (BASE_DIR / "data" / "telecom.db"))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

SCHEMA = """
CREATE TABLE IF NOT EXISTS tariffs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    monthly_fee INTEGER NOT NULL CHECK (monthly_fee >= 0),
    description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    phone_number TEXT NOT NULL UNIQUE,
    tariff_id INTEGER NOT NULL,
    reg_date TEXT NOT NULL,
    address TEXT NOT NULL,
    balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
    FOREIGN KEY (tariff_id) REFERENCES tariffs(id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subscriber_id INTEGER NOT NULL,
    pay_date TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    method TEXT NOT NULL CHECK (method IN ('Kaspi', 'Карта', 'Қолма-қол')),
    FOREIGN KEY (subscriber_id) REFERENCES subscribers(id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subscriber_id INTEGER NOT NULL,
    call_date TEXT NOT NULL,
    duration_sec INTEGER NOT NULL CHECK (duration_sec > 0),
    destination TEXT NOT NULL,
    cost INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
    FOREIGN KEY (subscriber_id) REFERENCES subscribers(id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subscribers_tariff ON subscribers(tariff_id);
CREATE INDEX IF NOT EXISTS idx_subscribers_phone ON subscribers(phone_number);
CREATE INDEX IF NOT EXISTS idx_payments_subscriber ON payments(subscriber_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(pay_date);
CREATE INDEX IF NOT EXISTS idx_calls_subscriber ON calls(subscriber_id);
CREATE INDEX IF NOT EXISTS idx_calls_date ON calls(call_date);

CREATE VIEW IF NOT EXISTS v_subscriber_card AS
SELECT
    s.id,
    s.full_name,
    s.phone_number,
    t.name AS tariff_name,
    t.monthly_fee,
    s.reg_date,
    s.address,
    s.balance,
    (SELECT COUNT(*) FROM payments p WHERE p.subscriber_id = s.id) AS payments_count,
    (SELECT COALESCE(SUM(c.duration_sec), 0) / 60.0 FROM calls c WHERE c.subscriber_id = s.id) AS call_minutes
FROM subscribers s
JOIN tariffs t ON t.id = s.tariff_id;
"""


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


@contextmanager
def connection() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()


def initialize_database() -> None:
    with connection() as conn:
        conn.executescript(SCHEMA)
        existing = conn.execute("SELECT COUNT(*) FROM tariffs").fetchone()[0]
        if existing:
            return

        tariffs = [
            ("Мини", 500, "Негізгі байланыс. Қоңырау құны — 0,2 ₸/сек."),
            ("Стандарт", 2500, "Күнделікті байланысқа арналған тариф. Қоңыраулар — 0 ₸."),
            ("Премиум", 4500, "Кеңейтілген қызмет пакеті. Қоңыраулар — 0 ₸."),
        ]
        conn.executemany(
            "INSERT INTO tariffs(name, monthly_fee, description) VALUES (?, ?, ?)",
            tariffs,
        )

        subscribers = [
            ("Ахметова Динара", "+7 701 111 22 01", 1, "2026-03-12", "Астана, Есіл ауданы", 2980),
            ("Жұмабаев Тимур", "+7 702 222 33 02", 1, "2026-04-05", "Астана, Алматы ауданы", 1320),
            ("Омарова Мадина", "+7 707 333 44 03", 2, "2026-05-18", "Астана, Сарайшық ауданы", 640),
            ("Байтасов Нұрлан", "+7 705 444 55 04", 3, "2026-06-02", "Астана, Байқоңыр ауданы", 5250),
            ("Серікқызы Аружан", "+7 777 555 66 05", 2, "2026-06-21", "Астана, Нұра ауданы", 3620),
            ("Қасымов Әлихан", "+7 747 666 77 06", 3, "2026-07-09", "Астана, Есіл ауданы", 4870),
            ("Әлиева Айгерім", "+7 708 777 88 07", 2, "2026-08-14", "Астана, Сарыарқа ауданы", 150),
            ("Нұртаев Данияр", "+7 775 888 99 08", 2, "2026-09-01", "Астана, Байқоңыр ауданы", 2790),
        ]
        conn.executemany(
            """INSERT INTO subscribers
            (full_name, phone_number, tariff_id, reg_date, address, balance)
            VALUES (?, ?, ?, ?, ?, ?)""",
            subscribers,
        )

        # The coursework's analytical dataset: 19 payments across Aug–Oct 2026.
        # Monthly totals: 15,500 / 19,000 / 21,000 KZT; Kaspi: 11 payments / 36,000 KZT.
        # Revenue by tariff: Mini 4,000; Standard 24,500; Premium 27,000 KZT.
        payments = [
            (1, "2026-08-03", 1000, "Карта"),
            (3, "2026-08-07", 3500, "Kaspi"),
            (5, "2026-08-12", 3500, "Kaspi"),
            (8, "2026-08-19", 3500, "Kaspi"),
            (4, "2026-08-25", 4000, "Kaspi"),
            (1, "2026-09-02", 2000, "Kaspi"),
            (2, "2026-09-06", 1000, "Карта"),
            (3, "2026-09-10", 2500, "Kaspi"),
            (5, "2026-09-13", 3000, "Kaspi"),
            (6, "2026-09-16", 3500, "Kaspi"),
            (4, "2026-09-20", 3500, "Kaspi"),
            (6, "2026-09-28", 3500, "Kaspi"),
            (8, "2026-10-03", 3000, "Қолма-қол"),
            (3, "2026-10-07", 2500, "Қолма-қол"),
            (5, "2026-10-11", 3000, "Карта"),
            (4, "2026-10-15", 3000, "Қолма-қол"),
            (6, "2026-10-20", 3000, "Карта"),
            (4, "2026-10-24", 3000, "Қолма-қол"),
            (6, "2026-10-29", 3500, "Kaspi"),
        ]
        conn.executemany(
            "INSERT INTO payments(subscriber_id, pay_date, amount, method) VALUES (?, ?, ?, ?)",
            payments,
        )

        calls = [
            (1, "2026-08-02 09:14", 75, "+7 7172 55 10 10"),
            (2, "2026-08-04 11:20", 150, "+7 701 555 10 10"),
            (3, "2026-08-08 13:45", 240, "+7 702 555 20 20"),
            (4, "2026-08-11 16:03", 360, "+7 777 555 30 30"),
            (5, "2026-08-15 10:22", 125, "+44 20 7946 0958"),
            (6, "2026-08-18 18:40", 480, "+7 705 111 22 33"),
            (8, "2026-08-23 08:55", 90, "+7 707 222 33 44"),
            (1, "2026-08-29 19:11", 210, "+49 30 123456"),
            (2, "2026-09-03 12:15", 300, "+7 701 333 44 55"),
            (3, "2026-09-06 14:02", 180, "+7 702 444 55 66"),
            (4, "2026-09-09 17:36", 600, "+90 212 555 0101"),
            (5, "2026-09-12 09:42", 240, "+7 777 123 45 67"),
            (6, "2026-09-17 20:10", 420, "+1 212 555 0134"),
            (8, "2026-09-22 10:05", 150, "+7 775 222 33 44"),
            (1, "2026-10-01 08:33", 95, "+7 7172 44 55 66"),
            (2, "2026-10-05 15:18", 150, "+7 701 777 88 99"),
            (3, "2026-10-10 11:48", 330, "+7 702 111 22 33"),
            (4, "2026-10-13 19:25", 900, "+7 705 222 33 44"),
            (5, "2026-10-17 13:12", 180, "+7 777 333 44 55"),
            (6, "2026-10-21 16:50", 540, "+49 30 987654"),
            (8, "2026-10-25 09:05", 210, "+7 775 444 55 66"),
            (2, "2026-10-30 21:14", 150, "+7 701 111 00 11"),
        ]
        call_rows = []
        for subscriber_id, call_date, duration, destination in calls:
            tariff_name = conn.execute(
                "SELECT t.name FROM subscribers s JOIN tariffs t ON t.id=s.tariff_id WHERE s.id=?",
                (subscriber_id,),
            ).fetchone()[0]
            cost = int(duration * 0.2 + 0.5) if tariff_name.lower() == "мини" else 0
            call_rows.append((subscriber_id, call_date, duration, destination, cost))
        conn.executemany(
            """INSERT INTO calls(subscriber_id, call_date, duration_sec, destination, cost)
            VALUES (?, ?, ?, ?, ?)""",
            call_rows,
        )
        conn.commit()
