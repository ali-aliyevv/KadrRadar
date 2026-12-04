"""Şirkət parametrləri və komanda (istifadəçi) idarəsi."""
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Organization, User
from ..schemas import OrganizationOut, OrganizationUpdate, RoleUpdate, UserCreate, UserOut
from ..security import get_current_user, get_org, hash_password, require_admin
from .auth import ensure_unique_user

router = APIRouter(prefix="/org", tags=["Organization"])


@router.get("", response_model=OrganizationOut, summary="Şirkət məlumatları")
def get_organization(org: Organization = Depends(get_org)):
    return org


@router.patch("", response_model=OrganizationOut, summary="Şirkət parametrlərini yenilə (admin)")
def update_organization(data: OrganizationUpdate, db: Session = Depends(get_db),
                        admin: User = Depends(require_admin)):
    org = admin.organization
    changes = data.model_dump(exclude_none=True)
    if "name" in changes and changes["name"] != org.name:
        if db.query(Organization).filter(Organization.name == changes["name"]).first():
            raise HTTPException(status.HTTP_409_CONFLICT, "Bu adda şirkət artıq mövcuddur")
    for k, v in changes.items():
        setattr(org, k, v)
    db.commit()
    return org


@router.get("/users", response_model=list[UserOut], summary="Komanda üzvləri")
def list_users(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.query(User).filter_by(org_id=user.org_id).order_by(User.id).all()


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED,
             summary="Komandaya yeni üzv əlavə et (admin)")
def create_user(data: UserCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    ensure_unique_user(db, data.username, data.email)
    user = User(org_id=admin.org_id, username=data.username, email=data.email.lower(),
                full_name=data.full_name, role=data.role, hashed_password=hash_password(data.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _member(db: Session, admin: User, user_id: int) -> User:
    user = db.query(User).filter_by(id=user_id, org_id=admin.org_id).first()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "İstifadəçi tapılmadı")
    return user


@router.patch("/users/{user_id}/role", response_model=UserOut, summary="Rolu dəyiş (admin)")
def change_role(user_id: int, data: RoleUpdate, db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    user = _member(db, admin, user_id)
    if user.id == admin.id and data.role != "admin":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Öz admin rolunuzu ləğv edə bilməzsiniz")
    user.role = data.role
    db.commit()
    return user


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Üzvü sil (admin)")
def delete_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    user = _member(db, admin, user_id)
    if user.id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Öz hesabınızı silə bilməzsiniz")
    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
