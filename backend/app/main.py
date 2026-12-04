"""
FastAPI tətbiqinin giriş nöqtəsi.

İşə salma (backend qovluğundan):  uvicorn app.main:app --reload
Swagger sənədləri:                 http://localhost:8000/docs
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .database import Base, SessionLocal, engine
from .ml_service import NoModelError, ml, ml_service
from .routers import (auth, dashboard, data, employees, history, meta, ml_models, org, predict, segments,
                      whatif)
from .seed import seed_demo, seed_demo_employees

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger("app")


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Başlanğıc: qovluqlar → cədvəllər → demo şirkət → demo model (lazım olsa öyrədilir) → demo işçilər."""
    for d in (settings.DATA_DIR, settings.BATCH_DIR, settings.UPLOAD_DIR, settings.ORG_MODELS_DIR):
        d.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        demo = seed_demo(db)
        ml_service.ensure_demo_model(db, demo)
        seed_demo_employees(db, demo)
    logger.info("Tətbiq hazırdır")
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description="İşçi axınının (attrition) proqnozlaşdırılması üçün çox-şirkətli (multi-tenant) HR qərar dəstək sistemi. "
                "Hər şirkət öz datasını yükləyir və ona xüsusi model öyrədilir. "
                "Əvvəlcə `/auth/login` ilə token alın və ya yuxarıdakı **Authorize** düyməsindən istifadə edin.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Xətaların vahid formatda idarə olunması
# ---------------------------------------------------------------------------
@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    """Pydantic xətalarını oxunaqlı Azərbaycan dilində mesaja çevirir."""
    messages, errors = [], []
    for err in exc.errors():
        loc = [str(p) for p in err["loc"] if p not in ("body", "query", "path")]
        field = ml.FEATURE_LABELS.get(loc[-1], loc[-1]) if loc else ""
        msg = err["msg"].replace("Value error, ", "")
        messages.append(f"{field}: {msg}" if field else msg)
        errors.append({"loc": loc, "msg": msg})  # 'ctx'/'input' JSON-a çevrilməyə bilər — atılır
    return JSONResponse(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        content={"detail": "; ".join(messages), "errors": errors})


@app.exception_handler(NoModelError)
async def no_model_handler(_: Request, __: NoModelError):
    return JSONResponse(status_code=status.HTTP_409_CONFLICT,
                        content={"detail": "Şirkətiniz üçün hələ model öyrədilməyib. "
                                           "Data mərkəzindən işçi datanızı yükləyin.", "code": "no_model"})


@app.exception_handler(ValueError)
async def value_error_handler(_: Request, exc: ValueError):
    return JSONResponse(status_code=status.HTTP_400_BAD_REQUEST, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def unhandled_handler(_: Request, exc: Exception):
    logger.exception("Gözlənilməz xəta")
    return JSONResponse(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                        content={"detail": "Serverdə gözlənilməz xəta baş verdi"})


for r in (auth.router, org.router, data.router, dashboard.router, meta.router, employees.router,
          predict.router, whatif.router, ml_models.router, segments.router, history.router):
    app.include_router(r)


@app.get("/", tags=["Health"], summary="Servisin vəziyyəti")
def root():
    return {"status": "ok", "app": settings.APP_NAME, "docs": "/docs", "version": app.version}
