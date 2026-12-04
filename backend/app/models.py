"""
Verilənlər bazası cədvəlləri (SQLAlchemy ORM).

Multi-tenant arxitektura: hər şirkət (Organization) öz istifadəçilərinə, işçilərinə,
model versiyalarına və proqnoz tarixçəsinə malikdir. Bütün sorğular org_id ilə filtrlənir.
"""
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Organization(Base):
    """Şirkət (tenant)."""
    __tablename__ = "organizations"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    industry: Mapped[str] = mapped_column(String(80), default="")
    currency: Mapped[str] = mapped_column(String(5), default="AZN")
    # Bir işçini əvəz etməyin dəyəri — neçə aylıq maaşa bərabərdir (axtarış, qəbul, adaptasiya)
    replacement_cost_months: Mapped[float] = mapped_column(Float, default=6.0)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    users: Mapped[list["User"]] = relationship(back_populates="organization", cascade="all, delete-orphan")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(120), unique=True)
    full_name: Mapped[str] = mapped_column(String(120), default="")
    hashed_password: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20), default="hr_manager")  # admin | hr_manager
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    organization: Mapped[Organization] = relationship(back_populates="users")


class Employee(Base):
    """
    İşçi qeydi: standart HR sxeminin 30 xüsusiyyəti + ad + faktiki status + keşlənmiş risk.
    Şirkətlərin datası fərqli olduğu üçün bütün xüsusiyyətlər boş (NULL) ola bilər.
    """
    __tablename__ = "employees"
    __table_args__ = (UniqueConstraint("org_id", "employee_number", name="uq_employee_number_per_org"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    employee_number: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), index=True)

    # --- Demoqrafik ---
    Age: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    Gender: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    MaritalStatus: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    Education: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    EducationField: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    DistanceFromHome: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # --- İş ---
    Department: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    JobRole: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    JobLevel: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    BusinessTravel: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    OverTime: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)
    JobInvolvement: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    PerformanceRating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    TrainingTimesLastYear: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # --- Maliyyə ---
    MonthlyIncome: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    DailyRate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    HourlyRate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    MonthlyRate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    PercentSalaryHike: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    StockOptionLevel: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # --- Məmnunluq ---
    EnvironmentSatisfaction: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    JobSatisfaction: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    RelationshipSatisfaction: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    WorkLifeBalance: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # --- Staj ---
    NumCompaniesWorked: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    TotalWorkingYears: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    YearsAtCompany: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    YearsInCurrentRole: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    YearsSinceLastPromotion: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    YearsWithCurrManager: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Faktiki status ("Yes" — ayrılıb, "No" — fəal, boş — naməlum/yeni işçi)
    Attrition: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)

    # Modelin son proqnozu (sürətli sıralama/filtr üçün keşlənir)
    risk_probability: Mapped[Optional[float]] = mapped_column(Float, nullable=True, index=True)
    risk_level: Mapped[Optional[str]] = mapped_column(String(10), nullable=True, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ModelVersion(Base):
    """Şirkətin öyrədilmiş model versiyaları (MLOps: versiyalama və geri qaytarma)."""
    __tablename__ = "model_versions"
    __table_args__ = (UniqueConstraint("org_id", "version", name="uq_model_version_per_org"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    path: Mapped[str] = mapped_column(String(300))
    best_model: Mapped[str] = mapped_column(String(40))
    roc_auc: Mapped[float] = mapped_column(Float)
    pr_auc: Mapped[float] = mapped_column(Float)
    f1: Mapped[float] = mapped_column(Float)
    n_samples: Mapped[int] = mapped_column(Integer)
    n_features: Mapped[int] = mapped_column(Integer)
    data_source: Mapped[str] = mapped_column(String(30))
    created_by: Mapped[str] = mapped_column(String(50))
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DataImport(Base):
    """Data idxalı jurnalı (audit): kim, nə vaxt, hansı fayl, neçə sətir."""
    __tablename__ = "data_imports"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(200))
    mode: Mapped[str] = mapped_column(String(10))  # replace | append
    rows_total: Mapped[int] = mapped_column(Integer)
    rows_imported: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[str] = mapped_column(String(50))
    report: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PredictionHistory(Base):
    """Hər proqnozun jurnalı: kim, nə vaxt, hansı nəticə."""
    __tablename__ = "prediction_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    username: Mapped[str] = mapped_column(String(50))
    kind: Mapped[str] = mapped_column(String(20), index=True)  # single | employee | batch | whatif
    employee_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    employee_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    probability: Mapped[float] = mapped_column(Float)
    risk_level: Mapped[str] = mapped_column(String(10))
    model_name: Mapped[str] = mapped_column(String(40))
    input_data: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    details: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
