"""Tətbiq konfiqurasiyası. Bütün dəyərlər mühit dəyişənləri ilə dəyişdirilə bilər."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent


class Settings:
    APP_NAME = "KadrRadar — Kadr axınının proqnozlaşdırılması"

    # JWT
    SECRET_KEY: str = os.getenv("SECRET_KEY", "dev-secret-key-change-in-production-2026")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))

    # Verilənlər bazası və fayllar
    DATA_DIR: Path = Path(os.getenv("DATA_DIR", BACKEND_DIR / "data"))
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{(DATA_DIR / 'hr_attrition.db').as_posix()}")
    # `python machinelearning.py` nəticəsi (demo şirkət üçün ilkin model kimi istifadə olunur)
    DEFAULT_MODELS_DIR: Path = PROJECT_DIR / "models"
    # Hər şirkətin model versiyaları: <ORG_MODELS_DIR>/org_<id>/v<n>/
    ORG_MODELS_DIR: Path = Path(os.getenv("ORG_MODELS_DIR", DATA_DIR / "models"))
    DATA_CSV: Path = Path(os.getenv("DATA_CSV", PROJECT_DIR / "WA_Fn-UseC_-HR-Employee-Attrition.csv"))
    BATCH_DIR: Path = DATA_DIR / "batches"
    UPLOAD_DIR: Path = DATA_DIR / "uploads"

    # Demo şirkət və onun admin hesabı (ilk işə salınmada yaradılır)
    DEMO_ORG_NAME: str = "Demo şirkət (IBM datası)"
    ADMIN_USERNAME: str = os.getenv("ADMIN_USERNAME", "admin")
    ADMIN_PASSWORD: str = os.getenv("ADMIN_PASSWORD", "admin123")
    ADMIN_EMAIL: str = os.getenv("ADMIN_EMAIL", "admin@kadrradar.local")

    # Fayl limitləri
    MAX_UPLOAD_MB: int = 10
    MAX_BATCH_ROWS: int = 5000
    MAX_IMPORT_ROWS: int = 50000

    # Testlər üçün sürətli öyrətmə rejimi (az ağac, 3-fold CV)
    TRAIN_FAST: bool = os.getenv("TRAIN_FAST", "0") == "1"

    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")


settings = Settings()
