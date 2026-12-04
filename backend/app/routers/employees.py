"""İşçilər üçün CRUD: siyahı (axtarış, filtr, sıralama, səhifələmə), yaratma, redaktə, silmə."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..ml_service import ml_service
from ..models import Employee, Organization, User
from ..schemas import EmployeeCreate, EmployeeOut, EmployeePage
from ..security import get_org, require_admin
from ..utils import pages

router = APIRouter(prefix="/employees", tags=["Employees"])

SORTABLE = {"id", "employee_number", "full_name", "Age", "Department", "JobRole", "MonthlyIncome",
            "YearsAtCompany", "risk_probability", "JobSatisfaction", "OverTime"}


def get_employee_or_404(db: Session, org_id: int, employee_id: int) -> Employee:
    """İşçini yalnız cari şirkət daxilində axtarır (başqa şirkətin işçisi 404 qaytarır)."""
    emp = db.query(Employee).filter_by(id=employee_id, org_id=org_id).first()
    if not emp:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "İşçi tapılmadı")
    return emp


def _check_unique_number(db: Session, org_id: int, number: Optional[int], exclude_id: Optional[int] = None) -> None:
    if number is None:
        return
    q = db.query(Employee).filter_by(org_id=org_id, employee_number=number)
    if exclude_id:
        q = q.filter(Employee.id != exclude_id)
    if q.first():
        raise HTTPException(status.HTTP_409_CONFLICT, f"#{number} nömrəli işçi artıq mövcuddur")


@router.get("", response_model=EmployeePage, summary="İşçilərin siyahısı")
def list_employees(
    search: Optional[str] = Query(None, description="Ad, nömrə və ya vəzifə üzrə axtarış"),
    department: Optional[str] = None,
    job_role: Optional[str] = None,
    risk_level: Optional[Literal["low", "medium", "high"]] = None,
    status_filter: Optional[Literal["active", "left"]] = Query(None, alias="status"),
    sort_by: str = Query("risk_probability"),
    sort_dir: Literal["asc", "desc"] = "desc",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    org: Organization = Depends(get_org),
):
    q = db.query(Employee).filter(Employee.org_id == org.id)
    if search:
        term = f"%{search.strip()}%"
        conditions = [Employee.full_name.ilike(term), Employee.JobRole.ilike(term)]
        if search.strip().isdigit():
            conditions.append(Employee.employee_number == int(search.strip()))
        q = q.filter(or_(*conditions))
    if department:
        q = q.filter(Employee.Department == department)
    if job_role:
        q = q.filter(Employee.JobRole == job_role)
    if risk_level:
        q = q.filter(Employee.risk_level == risk_level)
    if status_filter == "left":
        q = q.filter(Employee.Attrition == "Yes")
    elif status_filter == "active":
        q = q.filter(or_(Employee.Attrition.is_(None), Employee.Attrition == "No"))

    if sort_by not in SORTABLE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Bu sahəyə görə sıralamaq olmaz: {sort_by}")
    column = getattr(Employee, sort_by)
    order = desc(column).nulls_last() if sort_dir == "desc" else asc(column).nulls_last()
    q = q.order_by(order, Employee.id)

    total = q.count()
    items = q.offset((page - 1) * page_size).limit(page_size).all()
    return EmployeePage(items=items, total=total, page=page, page_size=page_size, pages=pages(total, page_size))


@router.get("/{employee_id}", response_model=EmployeeOut, summary="Bir işçinin məlumatları")
def get_employee(employee_id: int, db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    return get_employee_or_404(db, org.id, employee_id)


@router.post("", response_model=EmployeeOut, status_code=status.HTTP_201_CREATED, summary="Yeni işçi əlavə et")
def create_employee(data: EmployeeCreate, db: Session = Depends(get_db), org: Organization = Depends(get_org)):
    _check_unique_number(db, org.id, data.employee_number)
    emp = Employee(org_id=org.id, **data.model_dump())
    ml_service.score_if_possible(db, org.id, [emp])  # riski dərhal hesablanır (model varsa)
    db.add(emp)
    db.commit()
    db.refresh(emp)
    return emp


@router.put("/{employee_id}", response_model=EmployeeOut, summary="İşçini redaktə et")
def update_employee(employee_id: int, data: EmployeeCreate, db: Session = Depends(get_db),
                    org: Organization = Depends(get_org)):
    emp = get_employee_or_404(db, org.id, employee_id)
    _check_unique_number(db, org.id, data.employee_number, exclude_id=employee_id)
    for key, value in data.model_dump().items():
        setattr(emp, key, value)
    ml_service.score_if_possible(db, org.id, [emp])
    db.commit()
    db.refresh(emp)
    return emp


@router.delete("/{employee_id}", status_code=status.HTTP_204_NO_CONTENT, summary="İşçini sil (admin)")
def delete_employee(employee_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    emp = get_employee_or_404(db, admin.org_id, employee_id)
    db.delete(emp)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
