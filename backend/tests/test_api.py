from fastapi.testclient import TestClient
from app.main import app


def test_core_workflows(tmp_path, monkeypatch):
    # Isolate tests from the demo database shipped with the project.
    from app import database
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "telecom_test.db")

    with TestClient(app) as client:
        login = client.post('/api/auth/login', json={'username': 'admin', 'password': 'Telecom2026!'})
        assert login.status_code == 200, login.text
        headers = {'Authorization': f"Bearer {login.json()['access_token']}"}

        dashboard = client.get('/api/dashboard', headers=headers)
        assert dashboard.status_code == 200
        assert dashboard.json()['kpis']['subscribers'] == 8

        reports = client.get('/api/reports', headers=headers)
        assert reports.status_code == 200 and len(reports.json()) == 26
        for report in reports.json():
            response = client.get(f"/api/reports/{report['key']}", headers=headers)
            assert response.status_code == 200, (report['key'], response.text)

        # A real Mini-tariff call must use the coursework's 0.2 KZT/second rule.
        subscribers = client.get('/api/subscribers?page=1&page_size=100', headers=headers).json()['items']
        mini = next(s for s in subscribers if s['tariff_name'] == 'Мини')
        before_balance = mini['balance']
        payment = client.post('/api/payments', headers=headers, json={
            'subscriber_id': mini['id'], 'amount': 500, 'method': 'Kaspi'
        })
        assert payment.status_code == 201, payment.text
        assert payment.json()['balance'] == before_balance + 500

        call = client.post('/api/calls', headers=headers, json={
            'subscriber_id': mini['id'], 'duration_sec': 150, 'destination': '+7 701 555 55 55'
        })
        assert call.status_code == 201 and call.json()['cost'] == 30

        invalid_method = client.post('/api/payments', headers=headers, json={
            'subscriber_id': mini['id'], 'amount': 500, 'method': 'Bitcoin'
        })
        assert invalid_method.status_code == 422

        # A missing subscriber is rejected inside the payment workflow and cannot create a ledger entry.
        payment_count = client.get('/api/payments?page=1&page_size=100', headers=headers).json()['total']
        missing_subscriber = client.post('/api/payments', headers=headers, json={
            'subscriber_id': 999, 'amount': 700, 'method': 'Kaspi'
        })
        assert missing_subscriber.status_code == 404
        assert client.get('/api/payments?page=1&page_size=100', headers=headers).json()['total'] == payment_count

        # Records referenced by payments/calls cannot be deleted (ON DELETE RESTRICT).
        assert client.delete(f"/api/subscribers/{mini['id']}", headers=headers).status_code == 409

        # Exercise subscriber create/update/delete and unique phone protection.
        new_subscriber = {
            'full_name': 'Тест Абонент', 'phone_number': '+7 700 123 45 67',
            'tariff_id': mini['tariff_id'], 'reg_date': '2026-12-01',
            'address': 'Астана, тест мекенжайы', 'balance': 0,
        }
        created = client.post('/api/subscribers', headers=headers, json=new_subscriber)
        assert created.status_code == 201, created.text
        duplicate = {**new_subscriber, 'full_name': 'Қайталанған нөмір'}
        assert client.post('/api/subscribers', headers=headers, json=duplicate).status_code == 409
        changed = {**new_subscriber, 'full_name': 'Тест Абонент Өзгертілді'}
        assert client.put(f"/api/subscribers/{created.json()['id']}", headers=headers, json=changed).status_code == 200
        assert client.delete(f"/api/subscribers/{created.json()['id']}", headers=headers).status_code == 200

        unauthenticated = client.get('/api/dashboard')
        assert unauthenticated.status_code == 401


if __name__ == '__main__':
    test_core_workflows()
    print('All API workflow checks passed.')
