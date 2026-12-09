import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import require_roles
from app.core.db import get_db
from app.core.security import hash_password
from app.models import Role, User
from app.schemas.staff import StaffCreate, StaffOut, StaffUpdate

router = APIRouter(prefix="/staff", tags=["staff"])
owner_only = require_roles("owner")


def _out(user: User, role_name: str) -> StaffOut:
    return StaffOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=role_name,
        is_active=user.is_active,
        created_at=user.created_at,
    )


@router.get("", response_model=list[StaffOut])
async def list_staff(owner: User = Depends(owner_only), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.scalars(
            select(User)
            .options(selectinload(User.role))
            .where(User.tenant_id == owner.tenant_id)
            .order_by(User.created_at)
        )
    ).all()
    return [_out(u, u.role.name) for u in rows]


@router.post("", response_model=StaffOut, status_code=status.HTTP_201_CREATED)
async def create_staff(
    data: StaffCreate,
    owner: User = Depends(owner_only),
    db: AsyncSession = Depends(get_db),
):
    email = data.email.lower()
    if await db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "That email is already registered")
    role = await db.scalar(select(Role).where(Role.name == data.role))
    user = User(
        tenant_id=owner.tenant_id,
        role_id=role.id,
        email=email,
        full_name=data.full_name.strip(),
        password_hash=hash_password(data.password),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That email is already registered")
    await db.refresh(user)
    return _out(user, role.name)


@router.patch("/{user_id}", response_model=StaffOut)
async def update_staff(
    user_id: uuid.UUID,
    data: StaffUpdate,
    owner: User = Depends(owner_only),
    db: AsyncSession = Depends(get_db),
):
    user = await db.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(User.id == user_id, User.tenant_id == owner.tenant_id)
    )
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    if user.role.name == "owner":
        raise HTTPException(status.HTTP_409_CONFLICT, "The owner account can't be changed here")

    changes = data.model_dump(exclude_none=True)
    role_name = user.role.name
    if "role" in changes:
        role = await db.scalar(select(Role).where(Role.name == changes["role"]))
        user.role_id = role.id
        role_name = role.name
    if "full_name" in changes:
        user.full_name = changes["full_name"].strip()
    if "is_active" in changes:
        user.is_active = changes["is_active"]
        if not changes["is_active"]:
            user.tokens_valid_after = datetime.now(timezone.utc)  # a reactivated account has to sign in afresh
    if "password" in changes:
        user.password_hash = hash_password(changes["password"])
        user.tokens_valid_after = datetime.now(timezone.utc)  # signs them out everywhere
    await db.commit()
    return _out(user, role_name)