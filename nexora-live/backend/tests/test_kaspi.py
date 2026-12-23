import pytest

from nexora.integrations.payments import kaspi_pay

from .conftest import patch_settings
from .test_donations import board, intent


@pytest.fixture
def kaspi(admin, monkeypatch):
    monkeypatch.setattr("nexora.api.integrations.client_ip", lambda r: r.headers.get("x-test-ip", "194.187.247.152"))
    assert admin.put("/api/integrations/kaspi-pay", json={"enabled": True}).status_code == 422  # key first
    path = admin.post("/api/integrations/kaspi-pay/key").json()["path"]
    assert admin.get(path, params={"command": "check"}).status_code == 403  # off by default
    assert admin.put("/api/integrations/kaspi-pay", json={"enabled": True}).status_code == 200

    def call(command, txn, account, sum_="200.00", ip=None):
        return admin.get(path, params={"command": command, "txn_id": txn, "account": account, "sum": sum_},
                         headers={"x-test-ip": ip} if ip else {})
    return call


def test_check_and_pay(admin, kaspi):
    i = intent(admin, tenge=1000)
    assert kaspi("check", "1", i["code"]).json() == {"txn_id": "1", "result": 0, "comment": "", "sum": "1000.00"}
    assert board(admin) == []  # check never credits
    assert kaspi("check", "2", "00000000").json()["result"] == 1
    r = kaspi("pay", "3", i["code"], "1200.50").json()
    assert r == {"txn_id": "3", "prv_txn_id": i["code"], "result": 0, "sum": "1200.50", "comment": "OK"}
    assert kaspi("pay", "3", i["code"], "1200.50").json() == r  # retry: same answer
    d = admin.get("/api/donations").json()
    assert d["total"] == 1 and d["items"][0]["amount_minor"] == 120_050 and d["items"][0]["provider"] == "kaspi_pay"
    assert kaspi("check", "4", i["code"]).json()["result"] == 1


def test_second_payment_and_rejected_text(admin, kaspi):
    i = intent(admin)
    kaspi("pay", "10", i["code"], "100.00")
    second = kaspi("pay", "11", i["code"], "300.00").json()
    assert second["result"] == 0 and second["prv_txn_id"] != i["code"]
    assert board(admin) == [("Айжан", 400)]
    bad = intent(admin, name="Оскорбление", message="текст")
    admin.post(f"/api/donations/{bad['id']}/reject", json={})
    assert kaspi("pay", "12", bad["code"], "50.00").json()["result"] == 0
    assert admin.get("/api/overview").json()["recent"][0]["donor_name"] == "Аноним"


def test_refuses_strangers_and_garbage(admin, kaspi):
    i = intent(admin)
    assert kaspi("pay", "1", i["code"], ip="8.8.8.8").status_code == 403
    for s in ("0", "-5", "NaN", "Infinity", "1.001", "abc", ""):
        assert kaspi("pay", "1", i["code"], s).json()["result"] == 5, s
    assert kaspi("pay", "x'", i["code"]).json()["result"] == 5
    assert kaspi("refund", "1", i["code"]).json()["result"] == 5
    assert kaspi("pay", "9", "99999999").json()["result"] == 5
    assert board(admin) == []


def test_held_alert(admin, kaspi):
    patch_settings(admin, "donations", hold_auto_alerts=True)
    i = intent(admin)
    kaspi("pay", "1", i["code"], "100.00")
    assert admin.get("/api/overview").json()["recent"] == []
    held = admin.get("/api/donations?status=held").json()["items"]
    assert len(held) == 1
    admin.post(f"/api/donations/{held[0]['id']}/alert")
    assert len(admin.get("/api/overview").json()["recent"]) == 1


def test_ip_networks():
    assert kaspi_pay.provider.authorize("10.0.0.7", {"allowed_ips": ["10.0.0.0/24"]})
    assert not kaspi_pay.provider.authorize("garbage", {"allowed_ips": ["10.0.0.0/24"]})
    assert not kaspi_pay.provider.authorize("10.0.0.7", {})
