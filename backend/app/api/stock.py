import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.models import Product, ProductUnit, StockMovement, User
from app.schemas.stock import MovementCreate, MovementOut, UnitOut, UnitsReceive

router = APIRouter(prefix="/stock", tags=["stock"])
manager_only = require_roles("owner", "manager")


@router.post("/movements", response_model=MovementOut, status_code=status.HTTP_201_CREATED)
async def create_movement(
    data: MovementCreate,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.get(StockMovement, data.id)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing  # idempotent retry from the offline queue
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")

    product = await db.get(Product, data.product_id)
    if not product or product.tenant_id != user.tenant_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown product")

    movement = StockMovement(
        id=data.id,
        tenant_id=user.tenant_id,
        product_id=data.product_id,
        user_id=user.id,
        quantity_change=data.quantity_change,
        reason=data.reason,
        note=(data.note or "").strip() or None,
    )
    db.add(movement)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        again = await db.get(StockMovement, data.id)
        if again and again.tenant_id == user.tenant_id:
            return again
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not save stock change")
    await db.refresh(movement)
    return movement


@router.get("/movements", response_model=list[MovementOut])
async def list_movements(
    created_from: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(StockMovement).where(StockMovement.tenant_id == user.tenant_id)
    if created_from:
        # inclusive on purpose: rows from one transaction share a timestamp, and the
        # client skips ones it already has, so nothing can fall between two pages
        q = q.where(StockMovement.created_at >= created_from)
    return (await db.scalars(q.order_by(StockMovement.created_at, StockMovement.id).limit(limit))).all()


@router.post("/units", response_model=MovementOut, status_code=status.HTTP_201_CREATED)
async def receive_units(
    data: UnitsReceive,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.get(StockMovement, data.id)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing  # idempotent retry from the offline queue
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")

    product = await db.get(Product, data.product_id)
    if not product or product.tenant_id != user.tenant_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown product")
    if not product.tracks_serials:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "This product does not track serial numbers")

    taken = (
        await db.scalars(
            select(ProductUnit.serial_number).where(
                ProductUnit.tenant_id == user.tenant_id,
                ProductUnit.serial_number.in_(data.serials),
            )
        )
    ).all()
    if taken:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Already registered: {', '.join(taken[:5])}")

    movement = StockMovement(
        id=data.id,
        tenant_id=user.tenant_id,
        product_id=data.product_id,
        user_id=user.id,
        quantity_change=len(data.serials),
        reason=data.reason,
        note=(data.note or "").strip() or None,
    )
    db.add(movement)
    db.add_all(
        [
            ProductUnit(tenant_id=user.tenant_id, product_id=data.product_id, serial_number=s)
            for s in data.serials
        ]
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        again = await db.get(StockMovement, data.id)
        if again and again.tenant_id == user.tenant_id:
            return again
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not register those serial numbers")
    await db.refresh(movement)
    return movement


@router.get("/units", response_model=list[UnitOut])
async def list_units(
    updated_from: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(ProductUnit).where(ProductUnit.tenant_id == user.tenant_id)
    if updated_from:
        q = q.where(ProductUnit.updated_at >= updated_from)  # inclusive, same reasoning as movements
    return (await db.scalars(q.order_by(ProductUnit.updated_at, ProductUnit.id).limit(limit))).all()    