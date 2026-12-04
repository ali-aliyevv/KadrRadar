"""
ML servis qatı: machinelearning.py modulunu çox-şirkətli backend-ə bağlayır.

  • Hər şirkətin öz model versiyaları var: <ORG_MODELS_DIR>/org_<id>/v<n>/
  • Aktiv versiya yaddaşda keşlənir (şirkət başına bir proqnozlaşdırıcı)
  • Öyrətmə fon thread-ində işləyir, gedişatı şirkət üzrə izlənir
  • Yeni versiya aktivləşdikdə şirkətin bütün işçilərinin riski yenilənir
  • Versiyalar arasında geri qayıtmaq (rollback) mümkündür
  • Öyrətmə datasındakı işçilərin riski out-of-fold ehtimallarla verilir (modelin görmədiyi proqnoz)
"""
import json
import logging
import shutil
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import pandas as pd
from sqlalchemy import func
from sqlalchemy.orm import Session

from .config import PROJECT_DIR, settings
from .database import SessionLocal
from .models import Employee, ModelVersion, Organization

# machinelearning.py layihənin kök qovluğundadır
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))
import machinelearning as ml  # noqa: E402

logger = logging.getLogger("ml_service")


class NoModelError(Exception):
    """Şirkət üçün hələ heç bir model öyrədilməyib."""


def employees_to_frame(employees: list[Employee]) -> pd.DataFrame:
    """ORM obyektlərini modelin gözlədiyi DataFrame-ə çevirir."""
    cols = ml.FEATURES + ["Attrition"]
    rows = [{c: getattr(e, c) for c in cols} | {"id": e.id, "full_name": e.full_name} for e in employees]
    return pd.DataFrame(rows, columns=["id", "full_name"] + cols)


def _idle_status() -> dict:
    return {"state": "idle", "stage": None, "progress": 0, "started_at": None, "finished_at": None,
            "error": None, "started_by": None, "source": None, "version": None}


class MLService:
    def __init__(self):
        self._predictors: dict[int, ml.AttritionPredictor] = {}
        self._status: dict[int, dict] = {}
        self._lock = threading.Lock()

    # --- Proqnozlaşdırıcı (şirkət üzrə) ---------------------------------
    def get(self, db: Session, org_id: int) -> Optional[ml.AttritionPredictor]:
        """Şirkətin aktiv modelini qaytarır (yoxdursa None)."""
        with self._lock:
            if org_id in self._predictors:
                return self._predictors[org_id]
        active = db.query(ModelVersion).filter_by(org_id=org_id, is_active=True).first()
        if not active:
            return None
        predictor = ml.AttritionPredictor(active.path)
        predictor.oof = self._load_oof(active.path)
        with self._lock:
            self._predictors[org_id] = predictor
        return predictor

    def require(self, db: Session, org_id: int) -> ml.AttritionPredictor:
        predictor = self.get(db, org_id)
        if predictor is None:
            raise NoModelError()
        return predictor

    @staticmethod
    def _load_oof(path) -> Optional[dict]:
        f = Path(path) / ml.OOF_FILE
        if not f.exists():
            return None
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    @staticmethod
    def oof_value(predictor: ml.AttritionPredictor, emp: Employee) -> Optional[float]:
        """İşçi bu modelin öyrətmə datasında idisə — onun out-of-fold ehtimalı."""
        oof = getattr(predictor, "oof", None)
        if not oof or emp.Attrition is None:
            return None
        key = emp.id if oof["key"] == "employee_id" else emp.employee_number
        return None if key is None else oof["values"].get(str(key))

    def invalidate(self, org_id: int) -> None:
        with self._lock:
            self._predictors.pop(org_id, None)

    # --- Risklərin hesablanması -----------------------------------------
    @staticmethod
    def score(predictor: ml.AttritionPredictor, employees: list[Employee]) -> None:
        """İşçilərin risk_probability / risk_level sahələrini hesablayır (commit etmir)."""
        if not employees:
            return
        probs = predictor.predict_proba(employees_to_frame(employees))
        for emp, p in zip(employees, probs):
            emp.risk_probability = round(float(p), 4)
            emp.risk_level = ml.risk_level(float(p))

    def score_if_possible(self, db: Session, org_id: int, employees: list[Employee]) -> None:
        predictor = self.get(db, org_id)
        if predictor is not None:
            self.score(predictor, employees)

    def refresh_org_risks(self, db: Session, org_id: int) -> None:
        predictor = self.get(db, org_id)
        employees = db.query(Employee).filter_by(org_id=org_id).all()
        if predictor is None:
            for e in employees:
                e.risk_probability, e.risk_level = None, None
        else:
            self.score(predictor, employees)
            for e in employees:  # öyrətmə datasındakı işçilər — dürüst (out-of-fold) risk
                p = self.oof_value(predictor, e)
                if p is not None:
                    e.risk_probability, e.risk_level = p, ml.risk_level(p)
        db.commit()

    # --- Versiyalar ------------------------------------------------------
    @staticmethod
    def _next_version(db: Session, org_id: int) -> tuple[int, Path]:
        last = db.query(func.max(ModelVersion.version)).filter_by(org_id=org_id).scalar() or 0
        version = last + 1
        return version, settings.ORG_MODELS_DIR / f"org_{org_id}" / f"v{version}"

    def _register(self, db: Session, org_id: int, version: int, path: Path, summary: dict,
                  created_by: str, source: str) -> ModelVersion:
        best = summary["models"][summary["best_model"]]["test"]
        db.query(ModelVersion).filter_by(org_id=org_id, is_active=True).update({"is_active": False})
        mv = ModelVersion(org_id=org_id, version=version, path=str(path), best_model=summary["best_model"],
                          roc_auc=best["roc_auc"], pr_auc=best["pr_auc"], f1=best["f1"],
                          n_samples=summary["n_samples"], n_features=len(summary["features"]),
                          data_source=source, created_by=created_by, is_active=True)
        db.add(mv)
        db.commit()
        self.invalidate(org_id)
        return mv

    def activate(self, db: Session, org_id: int, version_id: int) -> ModelVersion:
        mv = db.query(ModelVersion).filter_by(id=version_id, org_id=org_id).first()
        if not mv:
            raise ValueError("Model versiyası tapılmadı")
        if not ml.models_exist(mv.path):
            raise ValueError("Bu versiyanın faylları diskdə tapılmadı")
        db.query(ModelVersion).filter_by(org_id=org_id, is_active=True).update({"is_active": False})
        mv.is_active = True
        db.commit()
        self.invalidate(org_id)
        self.refresh_org_risks(db, org_id)
        return mv

    def ensure_demo_model(self, db: Session, org: Organization) -> None:
        """Demo şirkətin modeli yoxdursa: hazır `models/` qovluğunu köçürür və ya CSV-dən öyrədir."""
        if db.query(ModelVersion).filter_by(org_id=org.id).first():
            return
        version, path = self._next_version(db, org.id)
        if ml.models_exist(settings.DEFAULT_MODELS_DIR):
            path.mkdir(parents=True, exist_ok=True)
            for f in (*ml.ARTIFACT_FILES, ml.OOF_FILE):
                if (settings.DEFAULT_MODELS_DIR / f).exists():
                    shutil.copy2(settings.DEFAULT_MODELS_DIR / f, path / f)
            summary = ml.AttritionPredictor(path).metrics
            logger.info("Demo model `models/` qovluğundan götürüldü")
        else:
            logger.warning("Model tapılmadı — demo şirkət üçün ilkin öyrətmə başlayır (~30 san)...")
            summary = ml.train_and_select(ml.load_dataset(settings.DATA_CSV), path, fast=settings.TRAIN_FAST,
                                          progress=lambda s, p: logger.info("[%3d%%] %s", p, s))
        self._register(db, org.id, version, path, summary, "sistem", "csv")

    # --- Öyrətmə ---------------------------------------------------------
    def status(self, org_id: int) -> dict:
        return self._status.get(org_id) or _idle_status()

    def is_training(self, org_id: int) -> bool:
        return self.status(org_id)["state"] == "running"

    def start_training(self, org_id: int, source: str, username: str) -> dict:
        """Öyrətməni fon thread-ində başladır."""
        if self.is_training(org_id):
            raise RuntimeError("Bu şirkət üçün öyrətmə artıq davam edir")
        self._status[org_id] = {**_idle_status(), "state": "running", "stage": "Başlayır",
                                "started_at": datetime.now(timezone.utc).isoformat(),
                                "started_by": username, "source": source}
        threading.Thread(target=self._train_worker, args=(org_id, source, username), daemon=True).start()
        return self._status[org_id]

    def _train_worker(self, org_id: int, source: str, username: str) -> None:
        status = self._status[org_id]
        db = SessionLocal()
        try:
            if source == "database":
                labeled = db.query(Employee).filter(Employee.org_id == org_id,
                                                    Employee.Attrition.isnot(None)).all()
                df = employees_to_frame(labeled)
            else:
                df = ml.load_dataset(settings.DATA_CSV)

            version, path = self._next_version(db, org_id)
            status["version"] = version
            summary = ml.train_and_select(df, path, source=source, fast=settings.TRAIN_FAST,
                                          progress=lambda s, p: status.update(stage=s, progress=p))
            self._register(db, org_id, version, path, summary, username, source)
            status.update(stage="İşçi riskləri yenilənir", progress=99)
            self.refresh_org_risks(db, org_id)
            status.update(state="completed", stage="Tamamlandı", progress=100,
                          finished_at=datetime.now(timezone.utc).isoformat())
        except Exception as exc:  # noqa: BLE001 — istənilən xəta statusa yazılmalıdır
            logger.exception("Öyrətmə uğursuz oldu (org=%s)", org_id)
            status.update(state="failed", error=str(exc), finished_at=datetime.now(timezone.utc).isoformat())
        finally:
            db.close()


ml_service = MLService()
