"""İşçilər CRUD və dashboard testləri."""


def test_employees_seeded_from_csv(client, admin_headers):
    r = client.get("/employees", params={"page_size": 5}, headers=admin_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 1470
    assert len(body["items"]) == 5
    # Default sıralama: risk azalan
    probs = [e["risk_probability"] for e in body["items"]]
    assert probs == sorted(probs, reverse=True)


def test_employee_search_and_filter(client, admin_headers):
    r = client.get("/employees", params={"department": "Sales", "risk_level": "high"}, headers=admin_headers)
    assert r.status_code == 200
    assert all(e["Department"] == "Sales" and e["risk_level"] == "high" for e in r.json()["items"])


def test_employee_crud_flow(client, hr_headers, admin_headers, sample_employee):
    # Yaratma — risk avtomatik hesablanır
    payload = {**sample_employee, "full_name": "Test İşçi"}
    r = client.post("/employees", json=payload, headers=hr_headers)
    assert r.status_code == 201, r.text
    emp = r.json()
    assert emp["risk_level"] in ("low", "medium", "high")
    assert 0 <= emp["risk_probability"] <= 1

    # Redaktə — əlavə iş saatı ləğv edildikdə risk azalmalıdır
    r = client.put(f"/employees/{emp['id']}", json={**payload, "OverTime": "No"}, headers=hr_headers)
    assert r.status_code == 200
    assert r.json()["risk_probability"] < emp["risk_probability"]

    # Silmə — yalnız admin
    assert client.delete(f"/employees/{emp['id']}", headers=hr_headers).status_code == 403
    assert client.delete(f"/employees/{emp['id']}", headers=admin_headers).status_code == 204
    assert client.get(f"/employees/{emp['id']}", headers=admin_headers).status_code == 404


def test_employee_validation(client, hr_headers, sample_employee):
    bad = {**sample_employee, "full_name": "X Y", "YearsAtCompany": 10, "TotalWorkingYears": 5}
    r = client.post("/employees", json=bad, headers=hr_headers)
    assert r.status_code == 422
    assert "stajından" in r.json()["detail"]


def test_dashboard_kpis(client, hr_headers):
    r = client.get("/dashboard", headers=hr_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["kpis"]["total_employees"] >= 1470
    assert 0.1 < body["kpis"]["attrition_rate"] < 0.2  # IBM datasetində ~16%
    assert {d["name"] for d in body["by_department"]} == {"Human Resources", "Research & Development", "Sales"}
    assert body["kpis"]["expected_loss"] > 0 and body["kpis"]["currency"] == "USD"
    assert isinstance(body["insights"], list) and body["insights"]


def test_analytics_filters(client, hr_headers):
    r = client.get("/dashboard/analytics", params={"department": "Sales", "gender": "Female",
                                                   "age_min": 25, "age_max": 40}, headers=hr_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["count"] > 0
    assert [g["name"] for g in body["by_department"]] == ["Sales"]
