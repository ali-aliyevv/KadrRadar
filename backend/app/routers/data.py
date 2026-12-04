"""
Data mərkəzi: şirkətin öz işçi datasını yükləməsi, sütunların uyğunlaşdırılması,
keyfiyyət yoxlaması, idxal və modelin öyrədilməsi.

Axın:  POST /data/upload → POST /data/validate → POST /data/import (→ öyrətmə avtomatik başlayır)
"""
import io
import json
import uuid

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from .. import data_import as di
from ..config import settings
from ..database import get_db
from ..ml_service import ml, ml_service
from ..models import DataImport, Employee, ModelVersion, Organization, User
from ..schemas import ImportRequest, MappingRequest
from ..security import get_current_user, get_org, require_admin

router = APIRouter(prefix="/data", tags=["Data"])


def _upload_paths(org_id: int, upload_id: str):
    base = settings.UPLOAD_DIR / f"org_{org_id}"
    return base / f"{upload_id}.pkl", base / f"{upload_id}.json"


def _load_upload(org_id: int, upload_id: str) -> tuple[pd.DataFrame, dict]:
    data_path, meta_path = _upload_paths(org_id, upload_id)
    if not data_path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Yüklənmiş fayl tapılmadı — faylı yenidən yükləyin")
    return pd.read_pickle(data_path), json.loads(meta_path.read_text(encoding="utf-8"))


def _csv_response(content: bytes, filename: str) -> StreamingResponse:
    return StreamingResponse(iter([content]), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename={filename}"})


@router.get("/schema", summary="Standart HR data sxemi")
def get_schema(_: User = Depends(get_current_user)):
    return {"fields": di.schema(), "key_fields": di.KEY_FIELDS,
            "requirements": {"min_rows": ml.MIN_ROWS, "min_positives": ml.MIN_POSITIVES,
                             "min_features": ml.MIN_FEATURES, "min_coverage": ml.MIN_COVERAGE}}


@router.get("/summary", summary="Şirkətin datası, modeli və son idxallar haqqında xülasə")
def summary(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    q = db.query(Employee).filter_by(org_id=org.id)
    total = q.count()
    labeled = q.filter(Employee.Attrition.isnot(None)).count()
    left = q.filter(Employee.Attrition == "Yes").count()
    coverage = []
    if total:
        for f in ml.FEATURES:
            filled = q.filter(getattr(Employee, f).isnot(None)).count()
            coverage.append({"field": f, "label": ml.FEATURE_LABELS[f], "coverage": round(filled / total, 4)})
    active = db.query(ModelVersion).filter_by(org_id=org.id, is_active=True).first()
    imports = db.query(DataImport).filter_by(org_id=org.id).order_by(DataImport.id.desc()).limit(8).all()
    return {
        "employees": total, "labeled": labeled, "left": left,
        "active": total - left,
        "coverage": coverage,
        "can_train": labeled >= ml.MIN_ROWS and left >= ml.MIN_POSITIVES,
        "active_model": None if not active else {
            "version": active.version, "best_model": active.best_model, "roc_auc": active.roc_auc,
            "n_samples": active.n_samples, "n_features": active.n_features, "created_at": active.created_at},
        "training": ml_service.status(org.id),
        "imports": [{"id": i.id, "filename": i.filename, "mode": i.mode, "rows_total": i.rows_total,
                     "rows_imported": i.rows_imported, "created_by": i.created_by, "created_at": i.created_at,
                     "quality_score": (i.report or {}).get("quality_score")} for i in imports],
    }


@router.get("/template", summary="Boş idxal şablonu (CSV)")
def template(_: User = Depends(get_current_user)):
    return _csv_response(di.template_file(), "isci_data_sablonu.csv")


@router.get("/sample", summary="Nümunə şirkət faylı (600 işçi, Azərbaycan formatında)")
def sample(_: User = Depends(get_current_user)):
    return _csv_response(di.demo_company_file(), "numune_sirket_data.csv")


@router.get("/export", summary="Şirkətin bütün işçi datasını CSV kimi ixrac et")
def export(db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    employees = db.query(Employee).filter_by(org_id=org.id).order_by(Employee.id).all()
    cols = ["employee_number", "full_name", "Attrition"] + ml.FEATURES + ["risk_probability", "risk_level"]
    df = pd.DataFrame([{c: getattr(e, c) for c in cols} for e in employees], columns=cols)
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return _csv_response(buf.getvalue().encode("utf-8-sig"), "isci_data_export.csv")


@router.post("/upload", summary="1-ci addım: faylı yüklə və sütunların avtomatik uyğunlaşdırılmasını al")
async def upload(file: UploadFile = File(..., description=".csv və ya .xlsx"),
                 org: Organization = Depends(get_org), _: User = Depends(require_admin)):
    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                            f"Fayl həcmi {settings.MAX_UPLOAD_MB} MB-dan böyük ola bilməz")
    try:
        raw = di.read_upload(content, file.filename or "")
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    if len(raw) > settings.MAX_IMPORT_ROWS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Maksimum {settings.MAX_IMPORT_ROWS} sətir icazəlidir")

    upload_id = uuid.uuid4().hex
    data_path, meta_path = _upload_paths(org.id, upload_id)
    data_path.parent.mkdir(parents=True, exist_ok=True)
    raw.to_pickle(data_path)
    meta_path.write_text(json.dumps({"filename": file.filename, "rows": len(raw)}, ensure_ascii=False),
                         encoding="utf-8")

    suggestion = di.suggest_mapping(list(raw.columns))
    columns = []
    for col in raw.columns:
        samples = raw[col].dropna().astype(str).str.strip()
        columns.append({"name": col, "samples": samples[samples != ""].unique()[:4].tolist(),
                        "filled": round(float(raw[col].notna().mean()), 4), **suggestion[col]})
    return {"upload_id": upload_id, "filename": file.filename, "rows": len(raw), "columns": columns,
            "schema": di.schema(), "mapped": sum(1 for c in columns if c["field"])}


@router.post("/validate", summary="2-ci addım: uyğunlaşdırmanı tətbiq et və keyfiyyət hesabatını al")
def validate(req: MappingRequest, db: Session = Depends(get_db), org: Organization = Depends(get_org),
             _: User = Depends(require_admin)):
    raw, _meta = _load_upload(org.id, req.upload_id)
    try:
        std, notes = di.apply_mapping(raw, req.mapping)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    has_model = db.query(ModelVersion).filter_by(org_id=org.id).first() is not None
    return di.quality_report(std, notes, req.mapping, has_model)


@router.post("/import", summary="3-cü addım: datanı bazaya yaz və modeli öyrət")
def import_data(req: ImportRequest, db: Session = Depends(get_db), org: Organization = Depends(get_org),
                admin: User = Depends(require_admin)):
    if ml_service.is_training(org.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "Öyrətmə davam edir — bitməsini gözləyin")
    raw, meta = _load_upload(org.id, req.upload_id)
    try:
        std, notes = di.apply_mapping(raw, req.mapping)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    has_model = db.query(ModelVersion).filter_by(org_id=org.id).first() is not None
    report = di.quality_report(std, notes, req.mapping, has_model)
    if not report["can_import"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "; ".join(report["errors"]) or "Data idxal üçün yararsızdır")

    records = di.to_records(std)
    if req.mode == "replace":
        db.query(Employee).filter_by(org_id=org.id).delete()
        db.flush()
    existing = {}
    if req.mode == "append":
        numbers = [r["employee_number"] for r in records if r.get("employee_number") is not None]
        if numbers:
            for e in db.query(Employee).filter(Employee.org_id == org.id, Employee.employee_number.in_(numbers)):
                existing[e.employee_number] = e

    by_number: dict[int, Employee] = {}
    new_rows = []
    for i, rec in enumerate(records, 1):
        number = rec.get("employee_number")
        rec["full_name"] = rec.get("full_name") or (f"İşçi #{number}" if number else f"İşçi {i}")
        emp = (existing.get(number) or by_number.get(number)) if number is not None else None
        if emp is None:
            emp = Employee(org_id=org.id)
            new_rows.append(emp)
        for k, v in rec.items():
            setattr(emp, k, v)
        if number is not None:
            by_number[number] = emp
    db.add_all(new_rows)
    db.flush()

    touched = list(by_number.values()) + [e for e in new_rows if e.employee_number is None]
    ml_service.score_if_possible(db, org.id, touched)
    entry = DataImport(org_id=org.id, filename=meta["filename"], mode=req.mode, rows_total=len(raw),
                       rows_imported=len(touched), created_by=admin.username,
                       report={k: report[k] for k in ("quality_score", "labeled_rows", "positives",
                                                      "model_features", "warnings")})
    db.add(entry)
    db.commit()

    training = None
    if req.train and report["can_train"]:
        training = ml_service.start_training(org.id, "database", admin.username)
    for p in _upload_paths(org.id, req.upload_id):
        p.unlink(missing_ok=True)
    return {"import_id": entry.id, "imported": len(touched), "mode": req.mode, "training": training,
            "report": report}


@router.delete("/employees", status_code=status.HTTP_204_NO_CONTENT,
               summary="Şirkətin bütün işçi datasını sil (admin)")
def delete_all(db: Session = Depends(get_db), org: Organization = Depends(get_org),
               _: User = Depends(require_admin)):
    db.query(Employee).filter(Employee.org_id == org.id).delete(synchronize_session=False)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
