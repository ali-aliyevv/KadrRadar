"""Dashboard KPI-ları, maliyyə təsiri, avtomatik nəticələr (insights) və interaktiv data analizi."""
from typing import Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..ml_service import ml, ml_service
from ..models import Organization
from ..security import get_org
from ..utils import org_employees_df

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

AGE_BINS = [0, 25, 30, 35, 40, 45, 50, 200]
AGE_LABELS = ["18–24", "25–29", "30–34", "35–39", "40–44", "45–49", "50+"]
TENURE_BINS = [-1, 1, 4, 9, 19, 100]
TENURE_LABELS = ["0–1 il", "2–4 il", "5–9 il", "10–19 il", "20+ il"]

# Analiz ölçüləri: (açar, sütun, sabit sıra)
DIMENSIONS = [
    ("by_department", "Department", None), ("by_job_role", "JobRole", None),
    ("by_age_group", "AgeGroup", AGE_LABELS), ("by_income_band", "IncomeBand", None),
    ("by_tenure", "TenureBand", TENURE_LABELS), ("by_overtime", "OverTime", ["No", "Yes"]),
    ("by_marital_status", "MaritalStatus", None),
    ("by_business_travel", "BusinessTravel", ml.FIXED_CATEGORIES["BusinessTravel"]),
    ("by_job_satisfaction", "JobSatisfaction", [1, 2, 3, 4]),
    ("by_work_life_balance", "WorkLifeBalance", [1, 2, 3, 4]),
    ("by_environment_satisfaction", "EnvironmentSatisfaction", [1, 2, 3, 4]),
    ("by_education_field", "EducationField", None), ("by_gender", "Gender", None),
    ("by_job_level", "JobLevel", None),
]
INSIGHT_DIMS = {"Department": "Şöbə", "JobRole": "Vəzifə", "OverTime": "Əlavə iş saatı",
                "MaritalStatus": "Ailə vəziyyəti", "AgeGroup": "Yaş qrupu", "TenureBand": "Şirkətdə staj",
                "BusinessTravel": "Ezamiyyət", "JobSatisfaction": "İşdən məmnunluq",
                "WorkLifeBalance": "İş-həyat balansı", "IncomeBand": "Gəlir qrupu", "JobLevel": "Vəzifə səviyyəsi"}


def _r(x, n: int = 4) -> Optional[float]:
    if x is None or (isinstance(x, float) and np.isnan(x)):
        return None
    return round(float(x), n)


def group_stats(df: pd.DataFrame, col: str, order: Optional[list] = None) -> list[dict]:
    """Qrup üzrə: işçi sayı, ayrılanlar, attrition faizi, orta proqnoz riski."""
    if col not in df or df[col].notna().sum() == 0:
        return []
    out = []
    keys = order if order is not None else sorted(df[col].dropna().unique().tolist(), key=str)
    for key in keys:
        g = df[df[col] == key]
        if g.empty:
            continue
        labeled = int(g["Attrition"].notna().sum())
        left = int((g["Attrition"] == "Yes").sum())
        out.append({
            "name": key.item() if hasattr(key, "item") else key,
            "total": int(len(g)), "left": left, "stayed": labeled - left,
            "attrition_rate": _r(left / labeled) if labeled else 0.0,
            "avg_risk": _r(g["risk_probability"].mean()),
            "high_risk": int((g["risk_level"] == "high").sum()),
        })
    return out


def add_bands(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    for col in ("Age", "MonthlyIncome", "YearsAtCompany", "JobSatisfaction", "WorkLifeBalance",
                "EnvironmentSatisfaction", "JobLevel"):
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df["AgeGroup"] = pd.cut(df["Age"], AGE_BINS, labels=AGE_LABELS, right=False).astype(object)
    df["TenureBand"] = pd.cut(df["YearsAtCompany"], TENURE_BINS, labels=TENURE_LABELS).astype(object)
    # Gəlir qrupları şirkətin öz paylanmasına görə (kvintillər) — valyutadan asılı deyil
    inc = df["MonthlyIncome"].dropna()
    if inc.nunique() >= 5:
        edges = np.unique(np.quantile(inc, [0, .2, .4, .6, .8, 1]))
        labels = [f"{edges[i]:,.0f}–{edges[i + 1]:,.0f}".replace(",", " ") for i in range(len(edges) - 1)]
        df["IncomeBand"] = pd.cut(df["MonthlyIncome"], edges, labels=labels, include_lowest=True).astype(object)
        df.attrs["income_order"] = labels
    else:
        df["IncomeBand"] = None
    for c in ("AgeGroup", "TenureBand", "IncomeBand"):
        df[c] = df[c].where(df[c].notna(), None)
    return df


def kpis(df: pd.DataFrame, org: Organization) -> dict:
    labeled = int(df["Attrition"].notna().sum())
    left = int((df["Attrition"] == "Yes").sum())
    active = df[df["Attrition"] != "Yes"]
    income = pd.to_numeric(df["MonthlyIncome"], errors="coerce")

    # Maliyyə təsiri: Σ (ayrılma ehtimalı × aylıq maaş × əvəzetmə əmsalı) — fəal işçilər üzrə
    expected_loss = None
    act_income = pd.to_numeric(active["MonthlyIncome"], errors="coerce").fillna(income.median())
    if active["risk_probability"].notna().any() and act_income.notna().any():
        expected_loss = float((active["risk_probability"].fillna(0) * act_income.fillna(0)).sum()
                              * org.replacement_cost_months)
    high = active[active["risk_level"] == "high"]
    high_cost = float(pd.to_numeric(high["MonthlyIncome"], errors="coerce").fillna(income.median()).sum()
                      * org.replacement_cost_months) if len(high) and income.notna().any() else None
    return {
        "total_employees": int(len(df)),
        "active_employees": int(len(active)),
        "left_employees": left,
        "attrition_rate": _r(left / labeled) if labeled else None,
        "high_risk_active": int((active["risk_level"] == "high").sum()),
        "medium_risk_active": int((active["risk_level"] == "medium").sum()),
        "avg_risk_active": _r(active["risk_probability"].mean()),
        "avg_monthly_income": _r(income.mean(), 0),
        "avg_age": _r(pd.to_numeric(df["Age"], errors="coerce").mean(), 1),
        "avg_years_at_company": _r(pd.to_numeric(df["YearsAtCompany"], errors="coerce").mean(), 1),
        "overtime_rate": _r((df["OverTime"] == "Yes").sum() / df["OverTime"].notna().sum())
        if df["OverTime"].notna().any() else None,
        "expected_loss": _r(expected_loss, 0),
        "high_risk_replacement_cost": _r(high_cost, 0),
        "currency": org.currency,
        "replacement_cost_months": org.replacement_cost_months,
    }


def insights(df: pd.DataFrame, overall_rate: Optional[float], top_driver: Optional[dict]) -> list[dict]:
    """Avtomatik nəticələr: orta göstəricidən əhəmiyyətli dərəcədə yüksək attrition olan qruplar."""
    items = []
    if overall_rate:
        for col, label in INSIGHT_DIMS.items():
            for g in group_stats(df, col):
                labeled = g["left"] + g["stayed"]
                if labeled >= 20 and g["attrition_rate"] >= 1.4 * overall_rate and g["left"] >= 5:
                    items.append({"type": "group", "dimension": col, "dimension_label": label,
                                  "value": g["name"], "rate": g["attrition_rate"], "count": labeled,
                                  "ratio": round(g["attrition_rate"] / overall_rate, 1)})
        items.sort(key=lambda x: -x["ratio"])
        items = items[:4]
    active_high = df[(df["Attrition"] != "Yes") & (df["risk_level"] == "high")]
    if len(active_high) >= 5 and active_high["OverTime"].notna().any():
        share = float((active_high["OverTime"] == "Yes").mean())
        if share >= 0.5:
            items.append({"type": "overtime_high_risk", "share": round(share, 3), "count": int(len(active_high))})
    if top_driver:
        items.append({"type": "driver", "feature": top_driver["feature"], "label": top_driver["label"]})
    return items


@router.get("", summary="Əsas KPI-lar, maliyyə təsiri və icmal qrafikləri")
def dashboard(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    df = add_bands(org_employees_df(db, org.id))
    predictor = ml_service.get(db, org.id)
    model = None
    if predictor:
        best = predictor.metrics["best_model"]
        model = {"name": best, "roc_auc": predictor.metrics["models"][best]["test"]["roc_auc"],
                 "trained_at": predictor.metrics["trained_at"], "n_features": len(predictor.features)}
    k = kpis(df, org)
    if df.empty:
        return {"kpis": k, "model": model, "has_data": False, "by_department": [], "by_job_role": [],
                "by_age_group": [], "by_overtime": [], "risk_distribution": {}, "top_risk": [], "insights": []}
    active = df[df["Attrition"] != "Yes"]
    top = active[active["risk_probability"].notna()].sort_values("risk_probability", ascending=False).head(6)
    top_driver = predictor.metrics["global_shap"][0] if predictor else None
    return {
        "kpis": k, "model": model, "has_data": True,
        "by_department": group_stats(df, "Department"),
        "by_job_role": sorted(group_stats(df, "JobRole"), key=lambda x: -x["attrition_rate"])[:12],
        "by_age_group": group_stats(df, "AgeGroup", AGE_LABELS),
        "by_overtime": group_stats(df, "OverTime", ["No", "Yes"]),
        "risk_distribution": {lvl: int((active["risk_level"] == lvl).sum()) for lvl in ("low", "medium", "high")},
        "top_risk": [{"id": int(r.id), "full_name": r.full_name, "department": r.Department, "job_role": r.JobRole,
                      "probability": _r(r.risk_probability), "monthly_income": _r(r.MonthlyIncome, 0)}
                     for r in top.itertuples()],
        "insights": insights(df, k["attrition_rate"], top_driver),
    }


@router.get("/filters", summary="Filtr seçimləri (şirkətin öz datasından)")
def filters(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    df = org_employees_df(db, org.id)
    opts = lambda c: sorted(df[c].dropna().unique().tolist()) if c in df else []  # noqa: E731
    ages = pd.to_numeric(df["Age"], errors="coerce").dropna()
    return {"departments": opts("Department"), "job_roles": opts("JobRole"), "genders": opts("Gender"),
            "age_range": [int(ages.min()), int(ages.max())] if len(ages) else [18, 65]}


@router.get("/analytics", summary="Filtrlənmiş data analizi")
def analytics(
    department: Optional[str] = Query(None),
    job_role: Optional[str] = Query(None),
    gender: Optional[str] = Query(None),
    age_min: int = Query(0, ge=0, le=100),
    age_max: int = Query(100, ge=0, le=100),
    db: Session = Depends(get_db),
    org: Organization = Depends(get_org),
):
    df = add_bands(org_employees_df(db, org.id))
    income_order = df.attrs.get("income_order")
    if department:
        df = df[df["Department"] == department]
    if job_role:
        df = df[df["JobRole"] == job_role]
    if gender:
        df = df[df["Gender"] == gender]
    if age_min > 0 or age_max < 100:
        df = df[df["Age"].isna() | ((df["Age"] >= age_min) & (df["Age"] <= age_max))]

    result = {"count": int(len(df)), "kpis": kpis(df, org)}
    for key, col, order in DIMENSIONS:
        result[key] = group_stats(df, col, income_order if col == "IncomeBand" else order)
    sample = df[df["Age"].notna() & df["MonthlyIncome"].notna()]
    sample = sample.sample(n=min(600, len(sample)), random_state=1) if len(sample) else sample
    result["scatter"] = [{"age": int(r.Age), "income": int(r.MonthlyIncome), "attrition": r.Attrition,
                          "name": r.full_name} for r in sample.itertuples()]
    return result
