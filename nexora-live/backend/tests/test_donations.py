import asyncio
from datetime import timedelta

from sqlalchemy import update

from nexora.db import Session, now
from nexora.errors import Conflict
from nexora.models import Donation
from nexora.services import donations as svc

from .conftest import patch_settings


def intent(c, name="Айжан", tenge=1000, **kw):
    r = c.post("/api/public/demo/donations", json={"donor_name": name, "amount_minor": tenge * 100, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def board(c, period="all"):
    return [(i["name"], i["total_minor"] // 100) for i in c.get(f"/api/leaderboard?period={period}&limit=50").json()["items"]]


def test_unconfirmed_intent_counts_for_nothing(admin):
    i = intent(admin)
    o = admin.get("/api/overview").json()
    assert o["all"] == {"total_minor": 0, "donations": 0, "donors": 0}
    assert o["pending_donations"] == 1 and board(admin) == []
    assert admin.post(f"/api/donations/{i['id']}/confirm", json={"receipt": "123456"}).status_code == 200
    assert admin.get("/api/overview").json()["all"]["total_minor"] == 100_000
    assert admin.get(f"/api/public/demo/donations/{i['id']}").json()["status"] == "confirmed"


def test_no_double_credit(admin):
    a, b = intent(admin), intent(admin)
    assert admin.post(f"/api/donations/{a['id']}/confirm", json={"receipt": "777"}).status_code == 200
    r = admin.post(f"/api/donations/{a['id']}/confirm", json={"receipt": "778"})
    assert (r.status_code, r.json()["error"]["code"]) == (409, "already_processed")
    r = admin.post(f"/api/donations/{b['id']}/confirm", json={"receipt": "777"})
    assert (r.status_code, r.json()["error"]["code"]) == (409, "receipt_used")
    r = admin.post("/api/donations", json={"donor_name": "Кто-то", "amount_minor": 500, "receipt": "777"})
    assert r.json()["error"]["code"] == "receipt_used"
    assert board(admin) == [("Айжан", 1000)]


def test_concurrent_confirm_credits_once(admin):
    i = intent(admin)

    async def one():
        async with Session() as db:
            d = await db.get(Donation, i["id"])
            try:
                await svc.confirm(db, d, actor="streamer", provider=svc.MANUAL)
                return True
            except Conflict:
                return False

    async def race():
        return await asyncio.gather(*(one() for _ in range(6)))

    assert sum(admin.portal.call(race)) == 1


def test_manual_duplicate_warning(admin):
    body = {"donor_name": "Ерлан", "amount_minor": 50_000}
    assert admin.post("/api/donations", json=body).status_code == 201
    r = admin.post("/api/donations", json=body)
    assert (r.status_code, r.json()["error"]["code"]) == (409, "possible_duplicate")
    assert admin.post("/api/donations", json=body | {"allow_duplicate": True}).status_code == 201


def test_confirm_with_actual_amount_and_audit(admin):
    i = intent(admin, tenge=1000)
    admin.post(f"/api/donations/{i['id']}/confirm", json={"amount_minor": 70_000})
    d = admin.get("/api/donations").json()["items"][0]
    assert d["amount_minor"] == 70_000
    admin.post(f"/api/donations/{i['id']}/reverse", json={"reason": "возврат"})
    log = admin.get(f"/api/donations/{i['id']}/history").json()
    assert [e["action"] for e in log] == ["created", "confirmed", "reversed"]
    assert "1000.00 → 700.00" in log[1]["detail"] and log[2]["detail"] == "возврат"
    assert board(admin) == []


def test_leaderboard_grouping_order_and_anonymous(admin, give):
    give("Айжан", 1000)
    give("  АЙЖАН ", 500)
    give("Ерлан", 3000)
    give("", 9000, anonymous=True)
    assert board(admin) == [("Ерлан", 3000), ("АЙЖАН", 1500)]
    assert admin.get("/api/overview").json()["all"] == {"total_minor": 1_350_000, "donations": 4, "donors": 3}


def test_periods(admin, give):
    old = give("Старый", 100)
    admin.post("/api/streams/start", json={"title": "Эфир"})
    give("Новый", 200)

    async def age():
        async with Session() as db:
            await db.execute(update(Donation).where(Donation.id == old["id"]).values(confirmed_at=now() - timedelta(days=8)))
            await db.commit()

    admin.portal.call(age)
    for p in ("stream", "day", "week"):
        assert board(admin, p) == [("Новый", 200)], p
    assert len(board(admin, "all")) == 2
    assert admin.post("/api/streams/start", json={"title": "x"}).status_code == 409
    admin.post("/api/streams/stop")
    assert board(admin, "stream") == []
    s = admin.get("/api/streams").json()["items"][0]
    assert (s["total_minor"], s["donations"], s["donors"]) == (20_000, 1, 1)
    a = admin.get("/api/analytics?days=30").json()
    assert a["totals"]["donations"] == 2 and len(a["daily"]) == 30 and a["daily"][-1]["count"] == 1


def test_expiry_then_late_money(admin):
    i = intent(admin)

    async def expire():
        async with Session() as db:
            await db.execute(update(Donation).values(created_at=now() - timedelta(hours=30)))
            await db.commit()
        async with Session() as db:
            from nexora.services.channels import by_slug
            await svc.expire_old(db, await by_slug(db, "demo"))
            await db.commit()

    admin.portal.call(expire)
    assert admin.get(f"/api/public/demo/donations/{i['id']}").json()["status"] == "expired"
    assert admin.post(f"/api/donations/{i['id']}/confirm", json={}).status_code == 200


def test_input_rules(admin):
    r = admin.post("/api/public/demo/donations", json={"donor_name": "x", "amount_minor": 100})
    assert r.json()["error"]["code"] == "too_small"
    assert admin.post("/api/public/demo/donations", json={"donor_name": "  ", "amount_minor": 100_000}).status_code == 422
    assert admin.post("/api/public/demo/donations", json={"donor_name": "x", "amount_minor": -5}).status_code == 422
    patch_settings(admin, "donations", blocked_words=["плохое"])
    i = intent(admin, name="Ник\u202eПЛОХОЕ", message="<script>alert(1)</script>")
    assert i["donor_name"] == "Ник******"
    assert admin.get("/api/donations").json()["items"][0]["message"] == "<script>alert(1)</script>"  # data, escaped by React


def test_search_and_csv(admin, give):
    give("=CMD()", 100)
    give("100%", 100)
    assert admin.get("/api/donations", params={"q": "%"}).json()["total"] == 1
    assert admin.get("/api/donations", params={"q": "' OR 1=1 --"}).json()["total"] == 0
    csv = admin.get("/api/donations/export.csv").text
    assert "'=CMD()" in csv and csv.startswith("\ufeff")


def test_goals_follow_money(admin, give):
    give("До цели", 5000)
    g = admin.post("/api/goals", json={"title": "Микрофон", "target_minor": 200_000, "offset_minor": 50_000}).json()
    d = give("А", 1500)
    goal = admin.get("/api/goals").json()[0]
    assert goal["current_minor"] == 200_000 and goal["percent"] == 100 and goal["completed_at"] and goal["featured"]
    admin.post(f"/api/donations/{d['id']}/reverse", json={})
    goal = admin.get("/api/goals").json()[0]
    assert goal["current_minor"] == 50_000 and goal["completed_at"] is None
    two = admin.post("/api/goals", json={"title": "Вторая", "target_minor": 100}).json()
    admin.post(f"/api/goals/{two['id']}/feature")
    assert [x["featured"] for x in admin.get("/api/goals").json()] == [True, False]
    admin.post(f"/api/goals/{g['id']}/archive")
    assert [x["id"] for x in admin.get("/api/goals?archived=true").json()] == [g["id"]]
    assert admin.delete(f"/api/goals/{g['id']}").status_code == 200
