"""
Şirkətin aktiv modelinin xüsusiyyətləri: adlar, tiplər, diapazonlar, kateqoriya dəyərləri
və default profil — frontend formaları (proqnoz, what-if, işçi redaktəsi) üçün.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..data_import import GROUP_OF, FEATURE_GROUPS
from ..database import get_db
from ..ml_service import ml, ml_service
from ..models import Organization
from ..schemas import EmployeeFeatures
from ..security import get_org
from ..utils import org_employees_df

router = APIRouter(prefix="/meta", tags=["Meta"])


@router.get("/features", summary="Aktiv modelin xüsusiyyətləri və default profil")
def features(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    predictor = ml_service.get(db, org.id)
    schema = EmployeeFeatures.model_json_schema()["properties"]
    df = org_employees_df(db, org.id)

    def bounds(prop):
        # Optional sahələrdə min/max anyOf daxilindədir
        for opt in prop.get("anyOf", [prop]):
            if "minimum" in opt or "maximum" in opt:
                return opt.get("minimum"), opt.get("maximum")
        return None, None

    model_features = predictor.features if predictor else []
    stats = predictor.stats if predictor else {}
    cat_values = predictor.metrics.get("category_values", {}) if predictor else {}
    # Model yoxdursa (yeni şirkət) — işçi forması üçün bütün standart sahələr göstərilir
    shown = model_features or ml.FEATURES
    items = []
    for group, feats in FEATURE_GROUPS.items():
        for f in feats:
            if f not in shown:
                continue
            item = {"name": f, "label": ml.FEATURE_LABELS[f], "group": group, "in_model": f in model_features}
            if f in ml.CATEGORICAL_FEATURES:
                fixed = ml.FIXED_CATEGORIES.get(f)
                values = fixed or sorted(set(cat_values.get(f, [])) | set(df[f].dropna().unique().tolist()))
                item.update(type="category", options=values, free=fixed is None)
            else:
                lo, hi = bounds(schema[f])
                item.update(type="number", min=lo, max=hi)
                col = df[f].dropna() if f in df else []
                if len(col):
                    item.update(data_min=int(col.min()), data_max=int(col.max()))
            items.append(item)

    # Default profil: rəqəmlər üçün median, kateqoriyalar üçün moda (modelin öyrəndiyi datadan)
    default = {}
    for f in model_features:
        st = stats.get(f, {})
        if f in ml.NUMERIC_FEATURES:
            default[f] = None if st.get("median") is None else int(round(st["median"]))
        else:
            default[f] = st.get("mode")
    if default.get("YearsAtCompany") is not None and default.get("TotalWorkingYears") is not None:
        default["YearsAtCompany"] = min(default["YearsAtCompany"], default["TotalWorkingYears"])
    for f in ("YearsInCurrentRole", "YearsSinceLastPromotion", "YearsWithCurrManager"):
        if default.get(f) is not None and default.get("YearsAtCompany") is not None:
            default[f] = min(default[f], default["YearsAtCompany"])
    return {"has_model": predictor is not None, "features": items, "default": default,
            "groups": list(FEATURE_GROUPS), "group_of": GROUP_OF,
            "currency": org.currency, "replacement_cost_months": org.replacement_cost_months,
            "risk_thresholds": {"low": ml.RISK_LOW_THRESHOLD, "high": ml.RISK_HIGH_THRESHOLD}}
