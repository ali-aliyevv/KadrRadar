"""Şirkət qeydiyyatı, giriş və cari istifadəçi."""
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Organization, User
from ..schemas import CompanyRegister, OrganizationOut, Token, UserOut
from ..security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Auth"])


def _token(user: User) -> Token:
    return Token(access_token=create_access_token(user), user=UserOut.model_validate(user),
                 organization=OrganizationOut.model_validate(user.organization))


def ensure_unique_user(db: Session, username: str, email: str) -> None:
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Bu istifadəçi adı artıq mövcuddur")
    if db.query(User).filter(User.email == email.lower()).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Bu e-poçt artıq qeydiyyatdan keçib")


@router.post("/register-company", response_model=Token, status_code=status.HTTP_201_CREATED,
             summary="Yeni şirkət qeydiyyatı (şirkət + admin hesabı)")
def register_company(data: CompanyRegister, db: Session = Depends(get_db)):
    """
    Yeni şirkət (tenant) yaradır və qeydiyyatdan keçən şəxsi onun admini edir.
    Şirkətin datası digər şirkətlərdən tam təcrid olunur. Cavabda giriş tokeni qaytarılır.
    """
    if db.query(Organization).filter(Organization.name == data.company_name.strip()).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Bu adda şirkət artıq qeydiyyatdan keçib")
    ensure_unique_user(db, data.username, data.email)
    org = Organization(name=data.company_name.strip(), industry=data.industry.strip())
    db.add(org)
    db.flush()
    user = User(org_id=org.id, username=data.username, email=data.email.lower(), full_name=data.full_name,
                hashed_password=hash_password(data.password), role="admin")
    db.add(user)
    db.commit()
    db.refresh(user)
    return _token(user)


@router.post("/login", response_model=Token, summary="Daxil ol və JWT token al")
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """`application/x-www-form-urlencoded`: username, password (Swagger-də 'Authorize' düyməsi ilə işləyir)."""
    user = db.query(User).filter(User.username == form.username).first()
    if not user or not verify_password(form.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "İstifadəçi adı və ya şifrə yanlışdır",
                            headers={"WWW-Authenticate": "Bearer"})
    return _token(user)


@router.get("/me", summary="Cari istifadəçi və şirkət")
def me(user: User = Depends(get_current_user)):
    return {"user": UserOut.model_validate(user), "organization": OrganizationOut.model_validate(user.organization)}
