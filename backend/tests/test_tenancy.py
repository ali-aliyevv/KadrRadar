"""
Çox-şirkətli (multi-tenant) iş axını:
qeydiyyat → izolyasiya → data idxalı (avtomatik sütun uyğunlaşdırma) → öyrətmə → proqnoz → versiyalar.
"""
import io
import time

import pandas as pd
import pytest

from .conftest import register_company


def wait_training(client, headers, timeout=300):
    deadline = time.time() + timeout
    while time.time() < deadline:
        st = client.get("/models/retrain/status", headers=headers).json()
        if st["state"] not in ("running", "queued"):
            return st
        time.sleep(0.5)
    raise AssertionError("Öyrətmə vaxtında bitmədi")


@pytest.fixture(scope="module")
def company(client):
    headers, body = register_company(client, "Tenant Test MMC", "tenant_boss")
    return headers


def test_new_company_is_isolated(client, company, admin_headers):
    assert client.get("/employees", headers=company).json()["total"] == 0
    demo_emp = client.get("/employees", params={"page_size": 1}, headers=admin_headers).json()["items"][0]
    assert client.get(f"/employees/{demo_emp['id']}", headers=company).status_code == 404
    assert client.post(f"/predict/employee/{demo_emp['id']}", headers=company).status_code == 404
    dash = client.get("/dashboard", headers=company).json()
    assert dash["has_data"] is False


def test_no_model_returns_409(client, company):
    r = client.post("/predict", json={"Age": 30}, headers=company)
    assert r.status_code == 409 and r.json()["code"] == "no_model"
    assert client.get("/models", headers=company).status_code == 409
    assert client.post("/models/retrain", json={"source": "csv"}, headers=company).status_code == 400
    assert client.post("/models/retrain", json={"source": "database"}, headers=company).status_code == 400


def test_upload_auto_mapping_and_quality(client, company):
    sample = client.get("/data/sample", headers=company)
    assert sample.status_code == 200
    up = client.post("/data/upload", files={"file": ("hr_az.csv", sample.content, "text/csv")}, headers=company)
    assert up.status_code == 200, up.text
    body = up.json()
    assert body["rows"] == 600
    fields = {c["name"]: c["field"] for c in body["columns"]}
    # Azərbaycan dilində başlıqlar avtomatik tanınır
    assert fields["Aylıq maaş"] == "MonthlyIncome"
    assert fields["İşə qəbul tarixi"] == "HireDate"
    assert fields["Əlavə iş"] == "OverTime"
    assert body["mapped"] == len(body["columns"])

    mapping = {c["name"]: c["field"] for c in body["columns"]}
    report = client.post("/data/validate", json={"upload_id": body["upload_id"], "mapping": mapping},
                         headers=company).json()
    assert report["can_train"] and report["can_import"]
    assert report["quality_score"] >= 80
    assert not report["errors"]
    pytest.upload = (body["upload_id"], mapping)


def test_bad_mapping_rejected(client, company):
    upload_id, mapping = pytest.upload
    dup = dict(mapping)
    first, second = list(dup)[:2]
    dup[second] = dup[first]  # eyni sahə iki sütuna
    r = client.post("/data/validate", json={"upload_id": upload_id, "mapping": dup}, headers=company)
    assert r.status_code == 400
    assert client.post("/data/validate", json={"upload_id": "0" * 32, "mapping": {}},
                       headers=company).status_code == 404


def test_import_trains_company_model(client, company):
    upload_id, mapping = pytest.upload
    r = client.post("/data/import", json={"upload_id": upload_id, "mapping": mapping, "mode": "replace",
                                          "train": True}, headers=company)
    assert r.status_code == 200, r.text
    assert r.json()["imported"] == 600
    st = wait_training(client, company)
    assert st["state"] == "completed", st
    assert st["version"] == 1

    versions = client.get("/models/versions", headers=company).json()
    assert len(versions) == 1 and versions[0]["is_active"] and versions[0]["roc_auc"] > 0.6

    emps = client.get("/employees", params={"page_size": 5}, headers=company).json()
    assert emps["total"] == 600
    assert all(e["risk_level"] in ("low", "medium", "high") for e in emps["items"])

    pred = client.post("/predict", json={"Age": 23, "OverTime": "Yes", "MonthlyIncome": 600}, headers=company)
    assert pred.status_code == 200, pred.text

    dash = client.get("/dashboard", headers=company).json()
    assert dash["has_data"] and dash["kpis"]["currency"] == "AZN" and dash["kpis"]["expected_loss"] > 0


def test_company_model_uses_only_available_features(client, company):
    meta = client.get("/meta/features", headers=company).json()
    in_model = {f["name"] for f in meta["features"] if f["in_model"]}
    assert "MonthlyIncome" in in_model and "YearsAtCompany" in in_model  # tarixdən hesablanıb
    assert "DailyRate" not in in_model                                      # faylda yox idi


def test_retrain_creates_version_and_rollback(client, company):
    r = client.post("/models/retrain", json={"source": "database"}, headers=company)
    assert r.status_code == 202, r.text
    assert wait_training(client, company)["state"] == "completed"
    versions = client.get("/models/versions", headers=company).json()
    assert [v["version"] for v in versions] == [2, 1]
    assert versions[0]["is_active"] and not versions[1]["is_active"]

    r = client.post(f"/models/versions/{versions[1]['id']}/activate", headers=company)
    assert r.status_code == 200 and r.json()["is_active"]
    assert client.get("/models", headers=company).json()["version"] == 1


def test_export_and_append(client, company):
    exp = client.get("/data/export", headers=company)
    assert exp.status_code == 200
    df = pd.read_csv(io.BytesIO(exp.content), encoding="utf-8-sig")
    assert len(df) == 600

    extra = pd.DataFrame([{"Tabel": "NEW-1", "Ad": "Yeni İşçi", "Yaş": 27, "Aylıq maaş": 900,
                           "Əlavə iş": "Bəli", "Şöbə": "Satış"}])
    up = client.post("/data/upload", headers=company,
                     files={"file": ("new.csv", extra.to_csv(index=False).encode("utf-8"), "text/csv")}).json()
    mapping = {c["name"]: c["field"] for c in up["columns"]}
    assert mapping["Yaş"] == "Age"
    r = client.post("/data/import", json={"upload_id": up["upload_id"], "mapping": mapping, "mode": "append",
                                          "train": False}, headers=company)
    assert r.status_code == 200, r.text
    assert client.get("/employees", headers=company).json()["total"] == 601


def test_other_company_cannot_touch_versions(client, company, admin_headers):
    other_versions = client.get("/models/versions", headers=company).json()
    r = client.post(f"/models/versions/{other_versions[0]['id']}/activate", headers=admin_headers)
    assert r.status_code == 404


def test_training_employees_scored_out_of_fold(client, company):
    """Öyrətmə datasındakı işçilərin riski in-sample yox, out-of-fold ehtimaldır (əzbərləmə effekti yoxdur)."""
    models = client.get("/models", headers=company).json()
    assert models["risk_scoring"] == "out_of_fold" and 0.5 < models["oof_roc_auc"] <= 1
    emp = client.get("/employees", params={"page_size": 1, "status": "active"}, headers=company).json()["items"][0]
    pred = client.post(f"/predict/employee/{emp['id']}", headers=company).json()
    assert pred["probability"] == emp["risk_probability"]  # siyahı və detal eyni dürüst qiyməti göstərir
