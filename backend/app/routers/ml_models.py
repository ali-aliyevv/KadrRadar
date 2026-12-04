"""Model müqayisəsi, model versiyaları (MLOps) və yenidən öyrətmə."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..ml_service import ml, ml_service
from ..models import Employee, ModelVersion, Organization, User
from ..schemas import ModelVersionOut, RetrainRequest
from ..security import get_org, require_admin

router = APIRouter(prefix="/models", tags=["Models"])


@router.get("", summary="Aktiv modelin metrikləri, ROC/PR əyriləri, feature importance, SHAP və model kartı")
def models_summary(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    predictor = ml_service.require(db, org.id)
    active = db.query(ModelVersion).filter_by(org_id=org.id, is_active=True).first()
    return {**predictor.metrics, "version": active.version if active else None}


@router.get("/versions", response_model=list[ModelVersionOut], summary="Şirkətin bütün model versiyaları")
def versions(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    return db.query(ModelVersion).filter_by(org_id=org.id).order_by(ModelVersion.version.desc()).all()


@router.post("/versions/{version_id}/activate", response_model=ModelVersionOut,
             summary="Əvvəlki versiyanı aktivləşdir (rollback, admin)")
def activate(version_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if ml_service.is_training(admin.org_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "Öyrətmə davam edir — bitməsini gözləyin")
    if not db.query(ModelVersion).filter_by(id=version_id, org_id=admin.org_id).first():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Model versiyası tapılmadı")
    return ml_service.activate(db, admin.org_id, version_id)


@router.post("/retrain", status_code=status.HTTP_202_ACCEPTED, summary="Modelləri yenidən öyrət (admin)")
def retrain(req: RetrainRequest, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Öyrətmə fon rejimində işləyir; gedişatı `GET /models/retrain/status` ilə izləyin."""
    org = admin.organization
    if req.source == "csv" and not org.is_demo:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "IBM demo datası yalnız demo şirkət üçündür — öz datanızla öyrədin")
    if req.source == "database":
        q = db.query(Employee).filter(Employee.org_id == org.id, Employee.Attrition.isnot(None))
        labeled, left = q.count(), q.filter(Employee.Attrition == "Yes").count()
        if labeled < ml.MIN_ROWS or left < ml.MIN_POSITIVES:
            raise HTTPException(status.HTTP_400_BAD_REQUEST,
                                f"Kifayət qədər etiketli data yoxdur: {labeled} işçi, {left} ayrılan "
                                f"(minimum {ml.MIN_ROWS} və {ml.MIN_POSITIVES}). Data mərkəzindən data yükləyin.")
    try:
        return ml_service.start_training(org.id, req.source, admin.username)
    except RuntimeError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc))


@router.get("/retrain/status", summary="Öyrətmənin gedişatı")
def retrain_status(org: Organization = Depends(get_org)):
    return ml_service.status(org.id)
