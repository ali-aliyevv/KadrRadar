"""Pydantic sxemləri — sorğu/cavab validasiyası və Swagger sənədləri üçün."""
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

RiskLevel = Literal["low", "medium", "high"]
Role = Literal["admin", "hr_manager"]

USERNAME = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$",
                 description="Yalnız latın hərfləri, rəqəmlər və _ . -")
EMAIL = Field(min_length=5, max_length=120, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------------------------------------------------------------------------
# Şirkət və istifadəçilər
# ---------------------------------------------------------------------------
class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    industry: str
    currency: str
    replacement_cost_months: float
    is_demo: bool
    created_at: datetime


class OrganizationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    industry: Optional[str] = Field(default=None, max_length=80)
    currency: Optional[Literal["AZN", "USD", "EUR", "TRY", "RUB", "GBP"]] = None
    replacement_cost_months: Optional[float] = Field(default=None, ge=0.5, le=36)


class CompanyRegister(BaseModel):
    """Yeni şirkətin qeydiyyatı: şirkət + onun ilk admin istifadəçisi."""
    company_name: str = Field(min_length=2, max_length=120)
    industry: str = Field(default="", max_length=80)
    username: str = USERNAME
    email: str = EMAIL
    full_name: str = Field(default="", max_length=120)
    password: str = Field(min_length=6, max_length=72)


class UserCreate(BaseModel):
    """Şirkət admini tərəfindən komandaya yeni üzv əlavə edilməsi."""
    username: str = USERNAME
    email: str = EMAIL
    full_name: str = Field(default="", max_length=120)
    password: str = Field(min_length=6, max_length=72)
    role: Role = "hr_manager"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    email: str
    full_name: str
    role: Role
    org_id: int
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
    organization: OrganizationOut


class RoleUpdate(BaseModel):
    role: Role


# ---------------------------------------------------------------------------
# İşçi xüsusiyyətləri (modelin girişi). Hamısı boş ola bilər — model imputasiya edir.
# ---------------------------------------------------------------------------
Text80 = Optional[str]


class EmployeeFeatures(BaseModel):
    Age: Optional[int] = Field(default=None, ge=16, le=80, description="Yaş")
    BusinessTravel: Optional[Literal["Non-Travel", "Travel_Rarely", "Travel_Frequently"]] = None
    DailyRate: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    Department: Text80 = Field(default=None, max_length=80)
    DistanceFromHome: Optional[int] = Field(default=None, ge=0, le=300, description="km")
    Education: Optional[int] = Field(default=None, ge=1, le=5, description="1=Orta … 5=Doktorantura")
    EducationField: Text80 = Field(default=None, max_length=80)
    EnvironmentSatisfaction: Optional[int] = Field(default=None, ge=1, le=4)
    Gender: Optional[Literal["Female", "Male"]] = None
    HourlyRate: Optional[int] = Field(default=None, ge=0, le=100_000)
    JobInvolvement: Optional[int] = Field(default=None, ge=1, le=4)
    JobLevel: Optional[int] = Field(default=None, ge=1, le=10)
    JobRole: Text80 = Field(default=None, max_length=80)
    JobSatisfaction: Optional[int] = Field(default=None, ge=1, le=4)
    MaritalStatus: Optional[Literal["Divorced", "Married", "Single"]] = None
    MonthlyIncome: Optional[int] = Field(default=None, ge=0, le=10_000_000, description="Aylıq gəlir")
    MonthlyRate: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    NumCompaniesWorked: Optional[int] = Field(default=None, ge=0, le=40)
    OverTime: Optional[Literal["No", "Yes"]] = None
    PercentSalaryHike: Optional[int] = Field(default=None, ge=0, le=200)
    PerformanceRating: Optional[int] = Field(default=None, ge=1, le=5)
    RelationshipSatisfaction: Optional[int] = Field(default=None, ge=1, le=4)
    StockOptionLevel: Optional[int] = Field(default=None, ge=0, le=3)
    TotalWorkingYears: Optional[int] = Field(default=None, ge=0, le=60)
    TrainingTimesLastYear: Optional[int] = Field(default=None, ge=0, le=50)
    WorkLifeBalance: Optional[int] = Field(default=None, ge=1, le=4)
    YearsAtCompany: Optional[int] = Field(default=None, ge=0, le=60)
    YearsInCurrentRole: Optional[int] = Field(default=None, ge=0, le=60)
    YearsSinceLastPromotion: Optional[int] = Field(default=None, ge=0, le=60)
    YearsWithCurrManager: Optional[int] = Field(default=None, ge=0, le=60)

    @model_validator(mode="after")
    def check_consistency(self):
        """Staj göstəriciləri arasında məntiqi uyğunluq (yalnız hər iki dəyər məlum olduqda)."""
        def both(a, b):
            return getattr(self, a) is not None and getattr(self, b) is not None

        if both("YearsAtCompany", "TotalWorkingYears") and self.YearsAtCompany > self.TotalWorkingYears:
            raise ValueError("Şirkətdəki illər ümumi iş stajından çox ola bilməz")
        for field, label in [("YearsInCurrentRole", "Hazırkı vəzifədəki illər"),
                             ("YearsSinceLastPromotion", "Son yüksəlişdən keçən illər"),
                             ("YearsWithCurrManager", "Hazırkı menecerlə illər")]:
            if both(field, "YearsAtCompany") and getattr(self, field) > self.YearsAtCompany:
                raise ValueError(f"{label} şirkətdəki illərdən çox ola bilməz")
        if both("TotalWorkingYears", "Age") and self.TotalWorkingYears > self.Age - 14:
            raise ValueError("Ümumi iş stajı yaşa uyğun deyil")
        return self


class EmployeeCreate(EmployeeFeatures):
    full_name: str = Field(min_length=2, max_length=120)
    employee_number: Optional[int] = Field(default=None, ge=1)
    Attrition: Optional[Literal["Yes", "No"]] = None


class EmployeeOut(EmployeeCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    risk_probability: Optional[float] = None
    risk_level: Optional[RiskLevel] = None
    created_at: datetime
    updated_at: datetime

    # DB-dən oxunan idxal olunmuş qeydlərdə məntiqi yoxlamanı təkrarlamırıq
    @model_validator(mode="after")
    def check_consistency(self):
        return self


class EmployeePage(BaseModel):
    items: list[EmployeeOut]
    total: int
    page: int
    page_size: int
    pages: int


# ---------------------------------------------------------------------------
# Proqnoz və izah
# ---------------------------------------------------------------------------
class ShapFactor(BaseModel):
    feature: str
    label: str
    value: Any
    shap_value: float
    impact: Literal["increase", "decrease"]


class Explanation(BaseModel):
    base_value: float
    explainer: str
    space: str
    factors: list[ShapFactor]


class Recommendation(BaseModel):
    feature: Optional[str]
    label: Optional[str]
    priority: Literal["high", "medium", "low"]
    title: str
    text: str


class PredictionResult(BaseModel):
    probability: float
    risk_level: RiskLevel
    prediction: Literal["Yes", "No"]
    model: str
    explanation: Explanation
    recommendations: list[Recommendation]
    history_id: Optional[int] = None


class SimplePrediction(BaseModel):
    probability: float
    risk_level: RiskLevel
    prediction: Literal["Yes", "No"]
    model: str


class WhatIfRequest(BaseModel):
    base: EmployeeFeatures
    changes: dict[str, Any] = Field(default_factory=dict,
                                    description="Dəyişdirilən xüsusiyyətlər, məs. {\"OverTime\": \"No\"}")
    save: bool = Field(default=False, description="Nəticəni tarixçəyə yaz")
    employee_id: Optional[int] = None


class FinancialImpact(BaseModel):
    """Ssenarinin maliyyə təsiri (şirkətin valyutasında)."""
    currency: str
    replacement_cost: Optional[float]
    expected_loss_before: Optional[float]
    expected_loss_after: Optional[float]
    expected_saving: Optional[float]
    annual_intervention_cost: Optional[float]
    net_benefit: Optional[float]


class WhatIfResult(BaseModel):
    original: SimplePrediction
    modified: PredictionResult
    delta: float
    changed_features: list[str]
    financial: FinancialImpact


class BatchRow(BaseModel):
    row: int
    identifier: str
    probability: float
    risk_level: RiskLevel
    prediction: Literal["Yes", "No"]
    top_factor: Optional[str] = None
    data: dict[str, Any]


class BatchResult(BaseModel):
    batch_id: str
    filename: str
    total: int
    summary: dict[str, int]
    avg_probability: float
    warnings: list[str] = []
    rows: list[BatchRow]


# ---------------------------------------------------------------------------
# Data idxalı
# ---------------------------------------------------------------------------
class MappingRequest(BaseModel):
    upload_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    mapping: dict[str, Optional[str]] = Field(description="{faylın sütunu: standart sahə və ya null}")


class ImportRequest(MappingRequest):
    mode: Literal["replace", "append"] = "replace"
    train: bool = True


# ---------------------------------------------------------------------------
# Tarixçə
# ---------------------------------------------------------------------------
class HistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    kind: str
    employee_id: Optional[int]
    employee_name: Optional[str]
    probability: float
    risk_level: str
    model_name: str
    input_data: Optional[dict]
    details: Optional[dict]
    created_at: datetime


class HistoryPage(BaseModel):
    items: list[HistoryOut]
    total: int
    page: int
    page_size: int
    pages: int


class RetrainRequest(BaseModel):
    source: Literal["database", "csv"] = Field(
        default="database", description="database — şirkətin bazadakı etiketli işçiləri; csv — IBM demo dataset")


class ModelVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    version: int
    best_model: str
    roc_auc: float
    pr_auc: float
    f1: float
    n_samples: int
    n_features: int
    data_source: str
    created_by: str
    is_active: bool
    created_at: datetime
