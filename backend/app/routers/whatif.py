"""What-if simulyatoru: parametrləri dəyişib riskin və maliyyə təsirinin yenidən hesablanması."""
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..database import get_db
from ..ml_service import ml, ml_service
from ..models import Employee, User
from ..schemas import EmployeeFeatures, WhatIfRequest, WhatIfResult
from ..security import get_current_user
from ..utils import log_prediction, replacement_cost

router = APIRouter(prefix="/whatif", tags=["What-if"])


def financial_impact(org, base: dict, modified: dict, p_before: float, p_after: float, median_income) -> dict:
    """
    Gözlənilən itki = ayrılma ehtimalı × əvəzetmə dəyəri (maaş × şirkətin əmsalı).
    Tədbirin illik xərci = maaş artımı × 12. Xalis fayda = gözlənilən qənaət − illik xərc.
    """
    income_before = base.get("MonthlyIncome") or median_income
    income_after = modified.get("MonthlyIncome") or income_before
    cost = replacement_cost(org, income_before)
    if cost is None:
        return {"currency": org.currency, "replacement_cost": None, "expected_loss_before": None,
                "expected_loss_after": None, "expected_saving": None, "annual_intervention_cost": None,
                "net_benefit": None}
    loss_before, loss_after = p_before * cost, p_after * cost
    annual_cost = max(0.0, (income_after - income_before) * 12) if income_before else 0.0
    saving = loss_before - loss_after
    return {"currency": org.currency, "replacement_cost": round(cost),
            "expected_loss_before": round(loss_before), "expected_loss_after": round(loss_after),
            "expected_saving": round(saving), "annual_intervention_cost": round(annual_cost),
            "net_benefit": round(saving - annual_cost)}


@router.post("", response_model=WhatIfResult, summary="Ssenari: dəyişikliklərin riskə və xərcə təsiri")
def what_if(req: WhatIfRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    predictor = ml_service.require(db, user.org_id)
    unknown = [k for k in req.changes if k not in ml.FEATURES]
    if unknown:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Naməlum xüsusiyyət(lər): {', '.join(unknown)}")

    base = req.base.model_dump()
    try:  # dəyişdirilmiş profil də tam validasiyadan keçməlidir
        modified = EmployeeFeatures(**{**base, **req.changes}).model_dump()
    except ValidationError as exc:
        msg = "; ".join(e["msg"].replace("Value error, ", "") for e in exc.errors())
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Ssenari yanlışdır: {msg}")

    changes = {k: modified[k] for k in req.changes}
    result = predictor.what_if(base, changes)
    median_income = (predictor.stats.get("MonthlyIncome") or {}).get("median")
    result["financial"] = financial_impact(user.organization, base, modified, result["original"]["probability"],
                                           result["modified"]["probability"], median_income)

    if req.save:
        employee = db.query(Employee).filter_by(id=req.employee_id, org_id=user.org_id).first() \
            if req.employee_id else None
        entry = log_prediction(db, user, "whatif", result["modified"]["probability"],
                               result["modified"]["risk_level"], result["modified"]["model"],
                               input_data=modified, employee=employee,
                               details={"original_probability": result["original"]["probability"],
                                        "delta": result["delta"], "changes": changes,
                                        "net_benefit": result["financial"]["net_benefit"]})
        result["modified"]["history_id"] = entry.id
    return result
