"""SQLAlchemy mühərriki, sessiya fabriki və FastAPI dependency."""
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

# SQLite üçün eyni bağlantının fərqli thread-lərdə istifadəsinə icazə veririk
connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """Hər sorğu üçün ayrıca DB sessiyası açır və sonda bağlayır."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
