"""Autentifikasiya və rol icazələri testləri."""


def test_health(client):
    r = client.get("/")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_default_admin_login(client):
    r = client.post("/auth/login", data={"username": "admin", "password": "admin123"})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "admin"


def test_wrong_password_rejected(client):
    r = client.post("/auth/login", data={"username": "admin", "password": "yanlis"})
    assert r.status_code == 401


def test_login_returns_organization(client):
    body = client.post("/auth/login", data={"username": "admin", "password": "admin123"}).json()
    assert body["organization"]["is_demo"] is True


def test_register_company(client):
    r = client.post("/auth/register-company", json={"company_name": "Qeydiyyat MMC", "username": "reg_boss",
                                                     "email": "reg_boss@example.az", "password": "parol123"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["user"]["role"] == "admin"           # qeydiyyatdan keçən şirkətin ilk istifadəçisi admindir
    assert body["organization"]["name"] == "Qeydiyyat MMC"
    assert body["organization"]["is_demo"] is False
    # Eyni ad və ya istifadəçi adı ilə təkrar qeydiyyat konflikt verir
    r2 = client.post("/auth/register-company", json={"company_name": "Başqa MMC", "username": "reg_boss",
                                                      "email": "x@example.az", "password": "parol123"})
    assert r2.status_code == 409
    r3 = client.post("/auth/register-company", json={"company_name": "Qeydiyyat MMC", "username": "reg_boss2",
                                                      "email": "y@example.az", "password": "parol123"})
    assert r3.status_code == 409


def test_register_validation(client):
    r = client.post("/auth/register-company", json={"company_name": "X", "username": "ab", "email": "bad",
                                                     "password": "1"})
    assert r.status_code == 422


def test_protected_endpoint_requires_token(client):
    assert client.get("/dashboard").status_code == 401
    assert client.get("/employees", headers={"Authorization": "Bearer invalid"}).status_code == 401


def test_admin_only_actions_forbidden_for_hr(client, hr_headers):
    assert client.post("/models/retrain", json={"source": "csv"}, headers=hr_headers).status_code == 403
    assert client.post("/org/users", headers=hr_headers, json={"username": "zzz", "email": "z@e.az",
                                                               "password": "secret123"}).status_code == 403
    assert client.patch("/org", headers=hr_headers, json={"currency": "EUR"}).status_code == 403
    assert client.post("/data/upload", headers=hr_headers,
                       files={"file": ("a.csv", b"a,b\n1,2\n", "text/csv")}).status_code == 403


def test_team_management(client, admin_headers):
    r = client.post("/org/users", headers=admin_headers, json={"username": "team_member", "email": "tm@e.az",
                                                               "password": "secret123"})
    assert r.status_code == 201 and r.json()["role"] == "hr_manager"
    uid = r.json()["id"]
    assert client.patch(f"/org/users/{uid}/role", headers=admin_headers,
                        json={"role": "admin"}).json()["role"] == "admin"
    assert any(u["username"] == "team_member" for u in client.get("/org/users", headers=admin_headers).json())
    assert client.delete(f"/org/users/{uid}", headers=admin_headers).status_code == 204
    me = client.get("/auth/me", headers=admin_headers).json()
    # Admin özünü silə bilməz
    assert client.delete(f"/org/users/{me['user']['id']}",
                         headers=admin_headers).status_code == 400


def test_org_settings(client, admin_headers):
    r = client.patch("/org", headers=admin_headers, json={"replacement_cost_months": 9})
    assert r.status_code == 200 and r.json()["replacement_cost_months"] == 9
    assert client.patch("/org", headers=admin_headers, json={"currency": "XYZ"}).status_code == 422
    client.patch("/org", headers=admin_headers, json={"replacement_cost_months": 6})
