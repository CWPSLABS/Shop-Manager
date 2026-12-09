import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models import Customer, Product, ProductUnit, Sale, SaleItem, StockMovement, User
from app.schemas.sales import SaleCreate, SaleOut

router = APIRouter(tags=["sales"])


def _out(sale: Sale, user: User) -> SaleOut:
    out = SaleOut.model_validate(sale)
    if user.role.name == "cashier":
        for item in out.items:
            item.cost_pesewas = None  # cashiers never see cost prices
    return out


@router.post("/sales", response_model=SaleOut, status_code=status.HTTP_201_CREATED)
async def create_sale(
    data: SaleCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.get(Sale, data.id)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return _out(existing, user)  # idempotent retry from the offline queue
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")

    if data.payment_method == "credit" and not data.customer_id and not (data.customer_name or "").strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Credit sales need a customer")

    # Like product links: an unknown customer never costs us the sale, it just isn't linked
    customer = None
    if data.customer_id:
        customer = await db.get(Customer, data.customer_id)
        if not customer or customer.tenant_id != user.tenant_id:
            customer = None

    # Only keep product links that belong to this shop. Unknown ones are stored
    # unlinked, so a real sale is never lost over a catalog mismatch.
    ids = {i.product_id for i in data.items if i.product_id}
    costs: dict[uuid.UUID, int] = {}
    if ids:
        found = await db.execute(
            select(Product.id, Product.cost_pesewas).where(
                Product.tenant_id == user.tenant_id, Product.id.in_(ids)
            )
        )
        costs = {pid: cost for pid, cost in found.all()}
    valid = set(costs)

    sale = Sale(
        id=data.id,
        tenant_id=user.tenant_id,
        user_id=user.id,
        receipt_no=data.receipt_no,
        payment_method=data.payment_method,
        customer_id=customer.id if customer else None,
        customer_name=(data.customer_name or "").strip() or (customer.name if customer else None),
        total_pesewas=sum(i.unit_price_pesewas * i.quantity for i in data.items),  # computed server-side
        sold_at=data.sold_at,
        items=[
            SaleItem(
                product_id=i.product_id if i.product_id in valid else None,
                name=i.name,
                unit_price_pesewas=i.unit_price_pesewas,
                quantity=i.quantity,
                serials=i.serials,
                warranty_months=i.warranty_months,
                # the device's snapshot when it has one, otherwise the product's current cost
                cost_pesewas=(i.cost_pesewas or costs.get(i.product_id)) or None,
            )
            for i in data.items
        ],
    )
    movements = [
        StockMovement(
            id=i.movement_id or uuid.uuid4(),
            tenant_id=user.tenant_id,
            product_id=i.product_id,
            sale_id=sale.id,
            user_id=user.id,
            quantity_change=-i.quantity,
            reason="sale",
        )
        for i in data.items
        if i.product_id in valid
    ]
    db.add(sale)
    db.add_all(movements)
    try:
        await db.flush()
        # Mark the sold units. A sale is never rejected over a serial mismatch.
        for i in data.items:
            if i.serials and i.product_id in valid:
                await db.execute(
                    update(ProductUnit)
                    .where(
                        ProductUnit.tenant_id == user.tenant_id,
                        ProductUnit.product_id == i.product_id,
                        ProductUnit.serial_number.in_(i.serials),
                        ProductUnit.status == "in_stock",
                    )
                    .values(status="sold", sale_id=sale.id)
                )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        again = await db.get(Sale, data.id)  # two retries racing each other
        if again and again.tenant_id == user.tenant_id:
            return _out(again, user)
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not save sale")
    await db.refresh(sale, attribute_names=["created_at"])
    return _out(sale, user)


@router.get("/sales", response_model=list[SaleOut])
async def list_sales(
    created_since: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(Sale).where(Sale.tenant_id == user.tenant_id)
    if user.role.name == "cashier":
        # their own sales, plus every sale on a customer's account so debt balances add up
        q = q.where(or_(Sale.user_id == user.id, Sale.customer_id.is_not(None)))
    if created_since:
        q = q.where(Sale.created_at > created_since)
    rows = (await db.scalars(q.order_by(Sale.created_at).limit(limit))).all()
    return [_out(s, user) for s in rows]