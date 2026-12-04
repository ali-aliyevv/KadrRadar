"""Proqnoz, SHAP, what-if, toplu proqnoz, modellər, seqmentlər və tarixçə testləri."""
import io

import pandas as pd


def test_single_prediction_with_shap(client, hr_headers, sample_employee):
    r = client.post("/predict", json=sample_employee, headers=hr_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert 0 <= body["probability"] <= 1
    assert body["risk_level"] == "high"  # nümunə profil yüksək riskli seçilib
    factors = body["explanation"]["factors"]
    assert len(factors) > 0 and {"feature", "label", "shap_value", "impact"} <= set(factors[0])
    assert len(body["recommendations"]) > 0
    assert body["history_id"] is not None


def test_prediction_invalid_category(client, hr_headers, sample_employee):
    r = client.post("/predict", json={**sample_employee, "Gender": "Other"}, headers=hr_headers)
    assert r.status_code == 422


def test_partial_prediction(client, hr_headers):
    """Yalnız bir neçə sahə verilsə belə proqnoz işləyir — qalanları median/moda ilə doldurulur."""
    r = client.post("/predict", json={"Age": 22, "OverTime": "Yes"}, headers=hr_headers)
    assert r.status_code == 200, r.text


def test_whatif_reduces_risk(client, hr_headers, sample_employee):
    r = client.post("/whatif", headers=hr_headers, json={
        "base": sample_employee,
        "changes": {"OverTime": "No", "JobSatisfaction": 4, "MonthlyIncome": 6000, "StockOptionLevel": 1},
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["delta"] < 0
    assert body["financial"]["currency"] == "USD"  # demo şirkətin valyutası
    assert set(body["changed_features"]) == {"OverTime", "JobSatisfaction", "MonthlyIncome", "StockOptionLevel"}


def test_whatif_unknown_feature(client, hr_headers, sample_employee):
    r = client.post("/whatif", headers=hr_headers, json={"base": sample_employee, "changes": {"Salary": 1}})
    assert r.status_code == 400


def test_batch_prediction_and_download(client, hr_headers):
    template = client.get("/predict/template", headers=hr_headers)
    assert template.status_code == 200
    files = {"file": ("employees.csv", template.content, "text/csv")}
    r = client.post("/predict/batch", files=files, headers=hr_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 10 and len(body["rows"]) == 10
    assert sum(body["summary"].values()) == 10

    csv_resp = client.get(f"/predict/batch/{body['batch_id']}/download", headers=hr_headers)
    assert csv_resp.status_code == 200
    df = pd.read_csv(io.BytesIO(csv_resp.content), encoding="utf-8-sig")
    assert {"RiskProbability", "RiskLevel"} <= set(df.columns)

    xlsx = client.get(f"/predict/batch/{body['batch_id']}/download", params={"format": "xlsx"},
                      headers=hr_headers)
    assert xlsx.status_code == 200 and xlsx.content[:2] == b"PK"  # xlsx = zip arxivi


def test_batch_missing_columns(client, hr_headers):
    files = {"file": ("bad.csv", b"Age,Gender\n30,Male\n", "text/csv")}
    r = client.post("/predict/batch", files=files, headers=hr_headers)
    assert r.status_code == 400
    assert "Çatışmayan sütunlar" in r.json()["detail"]


def test_batch_partial_columns_warns(client, hr_headers):
    template = pd.read_csv(io.BytesIO(client.get("/predict/template", headers=hr_headers).content),
                           encoding="utf-8-sig").drop(columns=["DailyRate", "HourlyRate"])
    files = {"file": ("partial.csv", template.to_csv(index=False).encode(), "text/csv")}
    r = client.post("/predict/batch", files=files, headers=hr_headers)
    assert r.status_code == 200, r.text
    assert r.json()["warnings"]


def test_models_summary(client, hr_headers):
    r = client.get("/models", headers=hr_headers)
    assert r.status_code == 200
    body = r.json()
    assert set(body["models"]) == {"Logistic Regression", "Random Forest", "XGBoost", "SVM"}
    assert body["best_model"] in body["models"]
    for m in body["models"].values():
        assert {"accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc", "roc_curve", "pr_curve",
                "confusion_matrix", "best_threshold"} <= set(m["test"])
    assert body["version"] == 1 and "model_card" in body


def test_segments(client, hr_headers):
    r = client.get("/segments", headers=hr_headers)
    assert r.status_code == 200
    body = r.json()
    assert len(body["profiles"]) == 4
    assert len(body["points"]) >= 1470
    risks = [p["avg_risk"] for p in body["profiles"]]
    assert risks == sorted(risks)  # seqmentlər riskə görə sıralanıb


def test_history_visibility(client, hr_headers, admin_headers):
    hr = client.get("/history", headers=hr_headers).json()
    assert hr["total"] > 0
    assert all(item["username"] == "hr_test" for item in hr["items"])
    admin = client.get("/history", headers=admin_headers).json()
    assert admin["total"] >= hr["total"]
