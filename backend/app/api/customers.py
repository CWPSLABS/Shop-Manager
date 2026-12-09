import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models import Customer, CustomerPayment, User
from app.schemas.customers import CustomerCreate, CustomerOut, PaymentCreate, PaymentOut

router = APIRouter(tags=["customers"])


@router.post("/customers", response_model=CustomerOut, status_code=status.HTTP_201_CREATED)
async def create_customer(
    data: CustomerCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    cid = data.id or uuid.uuid4()
    existing = await db.get(Customer, cid)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing  # idempotent retry from the offline queue
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")
    customer = Customer(id=cid, tenant_id=user.tenant_id, name=data.name, phone=data.phone)
    db.add(customer)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not save customer")
    await db.refresh(customer)
    return customer


@router.get("/customers", response_model=list[CustomerOut])
async def list_customers(
    updated_from: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(Customer).where(Customer.tenant_id == user.tenant_id)
    if updated_from:
        q = q.where(Customer.updated_at >= updated_from)  # inclusive: the client skips what it has
    return (await db.scalars(q.order_by(Customer.updated_at, Customer.id).limit(limit))).all()


@router.post("/payments", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
async def create_payment(
    data: PaymentCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.get(CustomerPayment, data.id)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")

    customer = await db.get(Customer, data.customer_id)
    if not customer or customer.tenant_id != user.tenant_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown customer")

    payment = CustomerPayment(
        id=data.id,
        tenant_id=user.tenant_id,
        customer_id=data.customer_id,
        user_id=user.id,
        amount_pesewas=data.amount_pesewas,
        method=data.method,
        note=(data.note or "").strip() or None,
        paid_at=data.paid_at,
    )
    db.add(payment)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        again = await db.get(CustomerPayment, data.id)
        if again and again.tenant_id == user.tenant_id:
            return again
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not save payment")
    await db.refresh(payment)
    return payment


@router.get("/payments", response_model=list[PaymentOut])
async def list_payments(
    created_from: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(CustomerPayment).where(CustomerPayment.tenant_id == user.tenant_id)
    if created_from:
        q = q.where(CustomerPayment.created_at >= created_from)
    return (await db.scalars(q.order_by(CustomerPayment.created_at, CustomerPayment.id).limit(limit))).all()