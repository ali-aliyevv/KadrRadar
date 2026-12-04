"""Router-lər arasında paylaşılan köməkçi funksiyalar."""
import math
from typing import Optional

import pandas as pd
from sqlalchemy.orm import Session

from .ml_service import employees_to_frame
from .models import Employee, Organization, PredictionHistory, User


def log_prediction(db: Session, user: User, kind: str, probability: float, risk_level: str,
                   model_name: str, input_data: Optional[dict] = None,
                   details: Optional[dict] = None, employee: Optional[Employee] = None) -> PredictionHistory:
    """Proqnozu şirkətin tarixçə cədvəlinə yazır."""
    entry = PredictionHistory(
        org_id=user.org_id, user_id=user.id, username=user.username, kind=kind,
        employee_id=employee.id if employee else None,
        employee_name=employee.full_name if employee else None,
        probability=round(float(probability), 4), risk_level=risk_level,
        model_name=model_name, input_data=clean_dict(input_data), details=details,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def clean_dict(d: Optional[dict]) -> Optional[dict]:
    """None və NaN dəyərləri atır (tarixçədə yalnız doldurulmuş sahələr saxlanılır)."""
    if d is None:
        return None
    return {k: v for k, v in d.items() if v is not None and not (isinstance(v, float) and math.isnan(v))}


def org_employees_df(db: Session, org_id: int) -> pd.DataFrame:
    """Şirkətin bütün işçilərini analitika üçün DataFrame kimi qaytarır (risk sütunları ilə)."""
    employees = db.query(Employee).filter_by(org_id=org_id).all()
    df = employees_to_frame(employees)
    df["risk_probability"] = pd.Series([e.risk_probability for e in employees], dtype=float)
    df["risk_level"] = [e.risk_level for e in employees]
    return df


def replacement_cost(org: Organization, monthly_income: Optional[float]) -> Optional[float]:
    """Bir işçinin itirilməsinin təxmini dəyəri = aylıq maaş × şirkətin əvəzetmə əmsalı."""
    if monthly_income is None or (isinstance(monthly_income, float) and math.isnan(monthly_income)):
        return None
    return float(monthly_income) * org.replacement_cost_months


def pages(total: int, page_size: int) -> int:
    return max(1, math.ceil(total / page_size))
