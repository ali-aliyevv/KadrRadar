"""Risk seqmentləri: KMeans klasterləri, PCA koordinatları və seqment profilləri."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..ml_service import ml_service
from ..models import Organization
from ..security import get_org
from ..utils import org_employees_df

router = APIRouter(prefix="/segments", tags=["Segments"])


@router.get("", summary="Seqment profilləri və PCA səpələnmə nöqtələri")
def segments(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    predictor = ml_service.require(db, org.id)
    df = org_employees_df(db, org.id)
    seg_info = predictor.metrics.get("segmentation", {})
    if df.empty:
        return {"profiles": [], "points": [], **seg_info}

    probs = df["risk_probability"].to_numpy(dtype=float)
    if (probs != probs).any():  # risk hesablanmayıbsa (NaN) — indi hesabla
        probs = predictor.predict_proba(df)
    assigned = predictor.assign_segments(df, probs)
    profiles = predictor.segment_profiles(df, assigned, df["Attrition"])
    points = [{"id": int(df.at[i, "id"]), "name": df.at[i, "full_name"],
               "x": round(float(assigned["pca"][i, 0]), 3), "y": round(float(assigned["pca"][i, 1]), 3),
               "segment": int(assigned["segment"][i]), "probability": round(float(probs[i]), 4),
               "department": df.at[i, "Department"], "job_role": df.at[i, "JobRole"]}
              for i in range(len(df))]
    return {"profiles": profiles, "points": points, **seg_info}
