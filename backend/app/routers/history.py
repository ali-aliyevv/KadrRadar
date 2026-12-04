"""Proqnoz tarixçəsi: şirkət admini şirkətin bütün proqnozlarını, HR menecer yalnız özününkünü görür."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import PredictionHistory, User
from ..schemas import HistoryPage
from ..security import get_current_user, require_admin
from ..utils import pages

router = APIRouter(prefix="/history", tags=["History"])


@router.get("", response_model=HistoryPage, summary="Proqnoz tarixçəsi")
def history(
    kind: Optional[Literal["single", "employee", "batch", "whatif"]] = None,
    risk_level: Optional[Literal["low", "medium", "high"]] = None,
    username: Optional[str] = Query(None, description="Yalnız admin üçün"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    q = db.query(PredictionHistory).filter(PredictionHistory.org_id == user.org_id)
    if user.role != "admin":
        q = q.filter(PredictionHistory.user_id == user.id)
    elif username:
        q = q.filter(PredictionHistory.username == username)
    if kind:
        q = q.filter(PredictionHistory.kind == kind)
    if risk_level:
        q = q.filter(PredictionHistory.risk_level == risk_level)
    total = q.count()
    items = (q.order_by(PredictionHistory.created_at.desc(), PredictionHistory.id.desc())
             .offset((page - 1) * page_size).limit(page_size).all())
    return HistoryPage(items=items, total=total, page=page, page_size=page_size, pages=pages(total, page_size))


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Tarixçə qeydini sil (admin)")
def delete_entry(entry_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    entry = db.query(PredictionHistory).filter_by(id=entry_id, org_id=admin.org_id).first()
    if not entry:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Qeyd tapılmadı")
    db.delete(entry)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
