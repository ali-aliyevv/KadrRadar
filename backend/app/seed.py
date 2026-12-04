"""İlkin data: demo şirkət, onun admini, IBM datasından işçilər və ilkin model."""
import logging
import random

from sqlalchemy.orm import Session

from .config import settings
from .ml_service import ml, ml_service
from .models import Employee, Organization, User
from .security import hash_password

logger = logging.getLogger("seed")

# Datasetdə adlar yoxdur — demo üçün deterministik Azərbaycan adları yaradırıq
MALE_NAMES = ["Əli", "Vüsal", "Rəşad", "Elvin", "Tural", "Orxan", "Murad", "Kamran", "Fərid",
              "Nicat", "Ramil", "Səbuhi", "Elnur", "Anar", "Ruslan", "Cavid", "Emil", "Rauf",
              "Zaur", "İlkin", "Fuad", "Samir", "Toğrul", "Nurlan", "Kənan", "Rüfət"]
FEMALE_NAMES = ["Aynur", "Günel", "Leyla", "Nərmin", "Səbinə", "Aysel", "Lalə", "Nigar", "Ülviyyə",
                "Kəmalə", "Fidan", "Sevinc", "Türkan", "Arzu", "Gülnar", "Aytən", "Zəhra",
                "Nərgiz", "Röya", "Səidə", "Lamiyə", "Könül", "Şəbnəm", "Nurlana"]
SURNAMES = ["Əliyev", "Məmmədov", "Həsənov", "Hüseynov", "Quliyev", "İsmayılov", "Abbasov",
            "Babayev", "Rzayev", "Kərimov", "Nəsirov", "Səfərov", "Cəfərov", "Orucov", "Vəliyev",
            "Mustafayev", "Bağırov", "Qasımov", "Zeynalov", "Süleymanov", "Rəhimov", "Novruzov",
            "Şükürov", "Əhmədov", "Hacıyev", "Musayev"]


def make_name(rng: random.Random, gender: str) -> str:
    surname = rng.choice(SURNAMES)
    if gender == "Female":
        return f"{rng.choice(FEMALE_NAMES)} {surname}a"
    return f"{rng.choice(MALE_NAMES)} {surname}"


LEGACY_DEMO_NAMES = {"Demo Şirkət (IBM dataset)"}


def seed_demo(db: Session) -> Organization:
    """Demo şirkəti və admin hesabını yaradır (artıq varsa, mövcudu qaytarır)."""
    org = db.query(Organization).filter_by(is_demo=True).first()
    if not org:
        org = Organization(name=settings.DEMO_ORG_NAME, industry="Texnologiya / əczaçılıq", currency="USD",
                           replacement_cost_months=6, is_demo=True)
        db.add(org)
        db.commit()
    elif org.name in LEGACY_DEMO_NAMES:  # köhnə versiyanın ingiliscə adı
        org.name = settings.DEMO_ORG_NAME
        db.commit()
    if not db.query(User).filter_by(username=settings.ADMIN_USERNAME).first():
        db.add(User(org_id=org.id, username=settings.ADMIN_USERNAME, email=settings.ADMIN_EMAIL,
                    full_name="Sistem Administratoru", role="admin",
                    hashed_password=hash_password(settings.ADMIN_PASSWORD)))
        db.commit()
        logger.info("Default admin yaradıldı: %s", settings.ADMIN_USERNAME)
    return org


def seed_demo_employees(db: Session, org: Organization) -> None:
    """Demo şirkətin işçilər cədvəli boşdursa IBM CSV-dən doldurur və riski hesablayır."""
    if db.query(Employee).filter_by(org_id=org.id).first() is not None:
        return
    df = ml.load_dataset(settings.DATA_CSV)
    rng = random.Random(42)
    employees = []
    for rec in df.to_dict(orient="records"):
        data = {c: (rec[c].item() if hasattr(rec[c], "item") else rec[c]) for c in ml.FEATURES}
        employees.append(Employee(org_id=org.id, employee_number=int(rec["EmployeeNumber"]),
                                  full_name=make_name(rng, rec["Gender"]), Attrition=rec["Attrition"], **data))
    ml_service.score_if_possible(db, org.id, employees)
    db.add_all(employees)
    db.commit()
    logger.info("%d demo işçi CSV-dən bazaya yükləndi", len(employees))
