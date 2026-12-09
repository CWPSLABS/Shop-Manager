import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.models import ProductUnit, Sale, SaleReturn, SaleReturnItem, StockMovement, User
from app.schemas.returns import ReturnCreate, ReturnOut

router = APIRouter(tags=["returns"])
manager_only = require_roles("owner", "manager")


@router.post("/returns", response_model=ReturnOut, status_code=status.HTTP_201_CREATED)
async def create_return(
    data: ReturnCreate,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.get(SaleReturn, data.id)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing  # idempotent retry from the offline queue
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")

    sale = await db.get(Sale, data.sale_id)
    if not sale or sale.tenant_id != user.tenant_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown sale")
    if data.refund_method == "debt" and not sale.customer_id:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "This sale has no customer, so it can't be taken off a debt"
        )

    # How much of each line has already come back
    totals = await db.execute(
        select(SaleReturnItem.item_index, func.sum(SaleReturnItem.quantity))
        .join(SaleReturn, SaleReturn.id == SaleReturnItem.return_id)
        .where(SaleReturn.sale_id == sale.id)
        .group_by(SaleReturnItem.item_index)
    )
    returned = {idx: int(total) for idx, total in totals.all()}

    items: list[SaleReturnItem] = []
    movements: list[StockMovement] = []
    unit_updates: list[tuple[list[str], bool]] = []
    refund = 0

    for it in data.items:
        if it.item_index >= len(sale.items):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That item is not part of the sale")
        line = sale.items[it.item_index]
        returned[it.item_index] = returned.get(it.item_index, 0) + it.quantity
        if returned[it.item_index] > line.quantity:
            raise HTTPException(status.HTTP_409_CONFLICT, f"Already returned: {line.name}")

        refund += line.unit_price_pesewas * it.quantity
        items.append(
            SaleReturnItem(
                item_index=it.item_index,
                product_id=line.product_id,
                name=line.name,
                serial=line.serials[0] if line.serials else None,
                unit_price_pesewas=line.unit_price_pesewas,
                cost_pesewas=line.cost_pesewas,
                quantity=it.quantity,
                restock=it.restock,
            )
        )
        if it.restock and line.product_id:
            movements.append(
                StockMovement(
                    id=it.movement_id or uuid.uuid4(),
                    tenant_id=user.tenant_id,
                    product_id=line.product_id,
                    sale_id=sale.id,
                    user_id=user.id,
                    quantity_change=it.quantity,
                    reason="return",
                )
            )
        if line.serials:
            unit_updates.append((line.serials, it.restock))

    ret = SaleReturn(
        id=data.id,
        tenant_id=user.tenant_id,
        sale_id=sale.id,
        customer_id=sale.customer_id,
        user_id=user.id,
        refund_method=data.refund_method,
        refund_pesewas=refund,
        note=(data.note or "").strip() or None,
        returned_at=data.returned_at,
        items=items,
    )
    db.add(ret)
    db.add_all(movements)
    try:
        await db.flush()
        for serials, restock in unit_updates:
            values = {"status": "in_stock", "sale_id": None} if restock else {"status": "returned"}
            await db.execute(
                update(ProductUnit)
                .where(
                    ProductUnit.tenant_id == user.tenant_id,
                    ProductUnit.serial_number.in_(serials),
                    ProductUnit.sale_id == sale.id,
                    ProductUnit.status == "sold",
                )
                .values(**values)
            )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        again = await db.get(SaleReturn, data.id)  # two retries racing each other
        if again and again.tenant_id == user.tenant_id:
            return again
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not save the return")
    await db.refresh(ret, attribute_names=["created_at"])
    return ret


@router.get("/returns", response_model=list[ReturnOut])
async def list_returns(
    created_from: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    cashier = user.role.name == "cashier"
    q = select(SaleReturn).where(SaleReturn.tenant_id == user.tenant_id)
    if cashier:
        # returns on customer accounts (so debt balances add up) and on their own sales
        own = select(Sale.id).where(Sale.tenant_id == user.tenant_id, Sale.user_id == user.id)
        q = q.where(or_(SaleReturn.customer_id.is_not(None), SaleReturn.sale_id.in_(own)))
    if created_from:
        q = q.where(SaleReturn.created_at >= created_from)
    rows = (await db.scalars(q.order_by(SaleReturn.created_at, SaleReturn.id).limit(limit))).all()
    if cashier:
        outs = [ReturnOut.model_validate(r) for r in rows]
        for out in outs:
            for item in out.items:
                item.cost_pesewas = None
        return outs
    return rows