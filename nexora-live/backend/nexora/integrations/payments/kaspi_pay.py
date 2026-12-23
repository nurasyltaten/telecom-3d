"""Kaspi partner payment protocol (`command=check` / `command=pay`).

Kaspi calls us; we never call Kaspi and hold no Kaspi credentials. Field names and
result codes follow the partner protocol as described in docs/KASPI.md, which also
lists what has NOT been verified against live Kaspi traffic.
"""
import ipaddress
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from .base import ProviderInfo

KIND = "kaspi_pay"
OK, NOT_FOUND, ERROR = 0, 1, 5


@dataclass(frozen=True)
class KaspiRequest:
    command: str
    txn_id: str
    account: str
    amount_minor: int | None


class BadRequest(ValueError):
    pass


def parse(q: dict[str, str]) -> KaspiRequest:
    command, txn, account = q.get("command", ""), q.get("txn_id", ""), q.get("account", "").strip()
    if command not in ("check", "pay"):
        raise BadRequest("Неизвестная команда")
    if not re.fullmatch(r"[0-9]{1,20}", txn):
        raise BadRequest("Некорректный txn_id")
    amount = None
    if command == "pay":
        try:
            minor = Decimal(q.get("sum", "")) * 100
            if not minor.is_finite() or minor != minor.to_integral_value() or not 0 < minor <= 10_000_000_000:
                raise BadRequest("Некорректная сумма")
        except InvalidOperation:
            raise BadRequest("Некорректная сумма") from None
        amount = int(minor)
    return KaspiRequest(command, txn, account, amount)


def reply(txn_id: str, result: int, comment: str = "", amount_minor: int | None = None, prv: str | None = None) -> dict:
    out: dict = {"txn_id": txn_id, "result": result, "comment": comment}
    if prv:
        out["prv_txn_id"] = prv
    if amount_minor is not None:
        out["sum"] = f"{amount_minor / 100:.2f}"
    return out


class KaspiPay:
    info = ProviderInfo(KIND, "Kaspi Pay — протокол check/pay", True, "Договор с Kaspi Pay на приём платежей")

    def authorize(self, ip: str, config: dict) -> bool:
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            return False
        return any(addr in ipaddress.ip_network(n) for n in config.get("allowed_ips", []))


provider = KaspiPay()
