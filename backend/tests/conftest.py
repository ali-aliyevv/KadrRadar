"""
Test konfiqurasiyası: hər test sessiyası üçün müvəqqəti SQLite bazası yaradılır.
Demo şirkətin modeli layihənin `models/` qovluğundan kopyalanır; yeni şirkətlər sürətli rejimdə öyrədilir.
"""
import os
import sys
import tempfile
from pathlib import Path

import pytest

TMP_DIR = Path(tempfile.mkdtemp(prefix="hr_attrition_test_"))
os.environ["DATA_DIR"] = str(TMP_DIR)
os.environ["TRAIN_FAST"] = "1"
os.environ["DATABASE_URL"] = f"sqlite:///{(TMP_DIR / 'test.db').as_posix()}"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

SAMPLE_EMPLOYEE = {
    "Age": 29, "BusinessTravel": "Travel_Frequently", "DailyRate": 600, "Department": "Sales",
    "DistanceFromHome": 22, "Education": 3, "EducationField": "Marketing", "EnvironmentSatisfaction": 1,
    "Gender": "Male", "HourlyRate": 60, "JobInvolvement": 2, "JobLevel": 1, "JobRole": "Sales Representative",
    "JobSatisfaction": 1, "MaritalStatus": "Single", "MonthlyIncome": 2200, "MonthlyRate": 12000,
    "NumCompaniesWorked": 5, "OverTime": "Yes", "PercentSalaryHike": 11, "PerformanceRating": 3,
    "RelationshipSatisfaction": 2, "StockOptionLevel": 0, "TotalWorkingYears": 5,
    "TrainingTimesLastYear": 1, "WorkLifeBalance": 1, "YearsAtCompany": 2, "YearsInCurrentRole": 1,
    "YearsSinceLastPromotion": 1, "YearsWithCurrManager": 1,
}


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:  # lifespan işə düşür: cədvəllər, model, seed
        yield c


def _token(client, username, password):
    r = client.post("/auth/login", data={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin_headers(client):
    return _token(client, "admin", "admin123")


@pytest.fixture(scope="session")
def hr_headers(client):
    """Demo şirkətin admini komandaya HR menecer əlavə edir."""
    admin = _token(client, "admin", "admin123")
    r = client.post("/org/users", headers=admin, json={"username": "hr_test", "email": "hr_test@example.com",
                                                       "full_name": "Test HR", "password": "secret123",
                                                       "role": "hr_manager"})
    assert r.status_code == 201, r.text
    return _token(client, "hr_test", "secret123")


def register_company(client, name, username):
    r = client.post("/auth/register-company", json={"company_name": name, "industry": "Bank",
                                                     "username": username, "email": f"{username}@example.az",
                                                     "full_name": "Test Admin", "password": "secret123"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, r.json()


@pytest.fixture
def sample_employee():
    return dict(SAMPLE_EMPLOYEE)
