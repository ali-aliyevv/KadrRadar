"""Fərdi və toplu proqnoz, SHAP izahı, nəticələrin CSV/Excel kimi yüklənməsi."""
import io
import re
import uuid
from typing import Literal

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..ml_service import ml, ml_service
from ..models import Employee, User
from ..schemas import BatchResult, EmployeeFeatures, PredictionResult
from ..security import get_current_user
from ..utils import log_prediction
from .employees import get_employee_or_404

router = APIRouter(prefix="/predict", tags=["Prediction"])

BATCH_ID_RE = re.compile(r"^[0-9a-f]{32}$")


def _run_prediction(db: Session, user: User, features: dict, kind: str, employee: Employee | None = None):
    result = ml_service.require(db, user.org_id).predict_and_explain(features)
    entry = log_prediction(db, user, kind, result["probability"], result["risk_level"], result["model"],
                           input_data=features, employee=employee,
                           details={"top_factors": [f["label"] for f in result["explanation"]["factors"][:3]
                                                    if f["impact"] == "increase"]})
    result["history_id"] = entry.id
    return result


@router.post("", response_model=PredictionResult, summary="Tək işçi üçün proqnoz + SHAP izahı")
def predict(data: EmployeeFeatures, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Boş buraxılan sahələr modelin öyrəndiyi datanın median/moda dəyəri ilə doldurulur."""
    return _run_prediction(db, user, data.model_dump(), "single")


@router.post("/employee/{employee_id}", response_model=PredictionResult,
             summary="Bazadakı işçi üçün proqnoz + SHAP izahı")
def predict_employee(employee_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    emp = get_employee_or_404(db, user.org_id, employee_id)
    features = {f: getattr(emp, f) for f in ml.FEATURES}
    predictor = ml_service.require(db, user.org_id)
    if ml_service.oof_value(predictor, emp) is not None and emp.risk_probability is not None:
        # Öyrətmə datasındakı işçi: göstərilən risk siyahıdakı dürüst (out-of-fold) qiymətlə eyni olmalıdır;
        # SHAP faktorları isə aktiv modelin izahıdır.
        result = predictor.predict_and_explain(features)
        p = emp.risk_probability
        result.update(probability=p, risk_level=ml.risk_level(p), prediction="Yes" if p >= 0.5 else "No")
        entry = log_prediction(db, user, "employee", p, result["risk_level"], result["model"], input_data=features,
                               employee=emp, details={"scoring": "out_of_fold"})
        result["history_id"] = entry.id
        return result
    result = _run_prediction(db, user, features, "employee", employee=emp)
    emp.risk_probability, emp.risk_level = result["probability"], result["risk_level"]
    db.commit()
    return result


@router.get("/template", summary="Toplu proqnoz üçün nümunə CSV (modelin sütunları ilə)")
def template(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    predictor = ml_service.require(db, user.org_id)
    emps = db.query(Employee).filter_by(org_id=user.org_id).limit(10).all()
    cols = ["EmployeeNumber", "Name"] + predictor.features
    df = pd.DataFrame([{"EmployeeNumber": e.employee_number, "Name": e.full_name,
                        **{f: getattr(e, f) for f in predictor.features}} for e in emps], columns=cols)
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return StreamingResponse(iter([buf.getvalue().encode("utf-8-sig")]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=batch_template.csv"})


@router.post("/batch", response_model=BatchResult, summary="CSV yükləyib toplu proqnoz")
async def predict_batch(file: UploadFile = File(..., description="Standart sütun adları ilə CSV"),
                        db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    predictor = ml_service.require(db, user.org_id)
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Yalnız .csv faylları qəbul olunur")
    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                            f"Fayl həcmi {settings.MAX_UPLOAD_MB} MB-dan böyük ola bilməz")
    try:
        df = pd.read_csv(io.BytesIO(content), sep=None, engine="python", encoding="utf-8-sig")
    except Exception:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "CSV faylı oxuna bilmədi — formatı yoxlayın")
    if df.empty:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Faylda heç bir sətir yoxdur")
    if len(df) > settings.MAX_BATCH_ROWS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Maksimum {settings.MAX_BATCH_ROWS} sətir icazəlidir")

    missing = [f for f in predictor.features if f not in df.columns]
    if len(missing) > len(predictor.features) / 2:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            f"Çatışmayan sütunlar ({len(missing)}/{len(predictor.features)}): {', '.join(missing[:10])}")
    warnings_ = [f"Bu sütunlar faylda yoxdur və median/moda ilə dolduruldu: {', '.join(missing)}"] if missing else []

    X = predictor.prepare(df)
    probs = predictor.pipeline.predict_proba(X)[:, 1]

    # Hər sətir üçün riski ən çox artıran faktor (KernelExplainer yavaş olduğu üçün yalnız kiçik fayllarda)
    top_factor = [None] * len(X)
    if predictor.explainer.kind != "kernel" or len(X) <= 50:
        shap_vals = predictor.explainer.shap_values(X)
        idx = shap_vals.argmax(axis=1)
        top_factor = [ml.FEATURE_LABELS[predictor.features[i]] if shap_vals[r, i] > 0 else None
                      for r, i in enumerate(idx)]

    id_col = next((c for c in ("EmployeeNumber", "employee_number", "Name", "full_name", "ID", "id")
                   if c in df.columns), None)
    levels = [ml.risk_level(float(p)) for p in probs]
    out = df.copy()
    out["RiskProbability"] = np.round(probs, 4)
    out["RiskLevel"] = levels
    out["PredictedAttrition"] = np.where(probs >= 0.5, "Yes", "No")
    out["TopRiskFactor"] = top_factor

    batch_id = uuid.uuid4().hex
    batch_dir = settings.BATCH_DIR / f"org_{user.org_id}"
    batch_dir.mkdir(parents=True, exist_ok=True)
    out.to_csv(batch_dir / f"{batch_id}.csv", index=False, encoding="utf-8-sig")

    summary = {lvl: levels.count(lvl) for lvl in ("low", "medium", "high")}
    log_prediction(db, user, "batch", float(probs.mean()), ml.risk_level(float(probs.mean())),
                   predictor.model_name, details={"filename": file.filename, "rows": len(df),
                                                  "batch_id": batch_id, **summary})
    show_cols = [c for c in ["Age", "Department", "JobRole", "MonthlyIncome", "OverTime"] if c in X.columns]
    rows = []
    for i in range(len(df)):
        ident = str(df.iloc[i][id_col]) if id_col else str(i + 1)
        rows.append({"row": i + 1, "identifier": ident, "probability": round(float(probs[i]), 4),
                     "risk_level": levels[i], "prediction": "Yes" if probs[i] >= 0.5 else "No",
                     "top_factor": top_factor[i],
                     "data": {c: ml._py(X.iloc[i][c]) for c in show_cols}})
    return {"batch_id": batch_id, "filename": file.filename, "total": len(df), "summary": summary,
            "avg_probability": round(float(probs.mean()), 4), "warnings": warnings_, "rows": rows}


@router.get("/batch/{batch_id}/download", summary="Toplu proqnoz nəticəsini yüklə (CSV və ya Excel)")
def download_batch(batch_id: str, format: Literal["csv", "xlsx"] = Query("csv"),
                   user: User = Depends(get_current_user)):
    if not BATCH_ID_RE.match(batch_id):  # path traversal-dan qorunma
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Yanlış batch ID")
    path = settings.BATCH_DIR / f"org_{user.org_id}" / f"{batch_id}.csv"
    if not path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nəticə tapılmadı (müddəti bitmiş ola bilər)")
    df = pd.read_csv(path, encoding="utf-8-sig")
    if format == "xlsx":
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="Proqnozlar")
        buf.seek(0)
        return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": f"attachment; filename=attrition_{batch_id[:8]}.xlsx"})
    return StreamingResponse(iter([path.read_bytes()]), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename=attrition_{batch_id[:8]}.csv"})
