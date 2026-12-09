import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.models import Category, Product, StockMovement, User
from app.schemas.catalog import (
    CategoryCreate, CategoryOut, ImportRejection, ImportResult, ProductCreate,
    ProductImport, ProductOut, ProductUpdate,
)

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db



router = APIRouter(tags=["catalog"])
manager_only = require_roles("owner", "manager")


async def _check_category(db: AsyncSession, tenant_id: uuid.UUID, category_id: uuid.UUID | None):
    if category_id is None:
        return
    cat = await db.get(Category, category_id)
    if not cat or cat.tenant_id != tenant_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown category")


# ---------- Categories ----------

@router.get("/categories", response_model=list[CategoryOut])
async def list_categories(
    updated_since: datetime | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(Category).where(Category.tenant_id == user.tenant_id)
    if updated_since:
        q = q.where(Category.updated_at > updated_since)  # includes inactive, so clients can remove them
    else:
        q = q.where(Category.is_active.is_(True))
    return (await db.scalars(q.order_by(Category.name))).all()


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
async def create_category(
    data: CategoryCreate,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    cid = data.id or uuid.uuid4()
    existing = await db.get(Category, cid)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing  # idempotent retry from the offline queue
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")
    cat = Category(id=cid, tenant_id=user.tenant_id, name=data.name.strip())
    db.add(cat)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Category name already exists")
    await db.refresh(cat)
    return cat


# ---------- Products ----------

@router.get("/products", response_model=list[ProductOut])
async def list_products(
    q: str | None = None,
    category_id: uuid.UUID | None = None,
    updated_from: datetime | None = None,
    limit: int = Query(500, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Product).where(Product.tenant_id == user.tenant_id)
    if updated_from:
        # inclusive, and includes deactivated products so devices can remove them
        stmt = stmt.where(Product.updated_at >= updated_from)
    else:
        stmt = stmt.where(Product.is_active.is_(True))
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(Product.name.ilike(like) | Product.sku.ilike(like) | Product.barcode.ilike(like))
    # always (updated_at, id) order, so a page's last row is a valid cursor for the next page
    
    rows = (await db.scalars(stmt.order_by(Product.updated_at, Product.id).limit(limit))).all()
    if user.role.name == "cashier":
        # cashiers never receive cost prices
        return [ProductOut.model_validate(p).model_copy(update={"cost_pesewas": 0}) for p in rows]
    return rows
@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def create_product(
    data: ProductCreate,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    pid = data.id or uuid.uuid4()
    existing = await db.get(Product, pid)
    if existing:
        if existing.tenant_id == user.tenant_id:
            return existing  # idempotent retry
        raise HTTPException(status.HTTP_409_CONFLICT, "ID already in use")
    await _check_category(db, user.tenant_id, data.category_id)
    product = Product(id=pid, tenant_id=user.tenant_id, **data.model_dump(exclude={"id"}))
    db.add(product)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "SKU or barcode already exists")
    await db.refresh(product)
    return product


@router.patch("/products/{product_id}", response_model=ProductOut)
async def update_product(
    product_id: uuid.UUID,
    data: ProductUpdate,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    product = await db.get(Product, product_id)
    if not product or product.tenant_id != user.tenant_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    changes = data.model_dump(exclude_unset=True)
    for required in ("name", "unit", "price_pesewas", "cost_pesewas"):
     if required in changes and changes[required] is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{required} cannot be empty")
    if "category_id" in changes:
        await _check_category(db, user.tenant_id, changes["category_id"])
    for field, value in changes.items():
        setattr(product, field, value)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "SKU or barcode already exists")
    await db.refresh(product)
    return product


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product(
    product_id: uuid.UUID,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    product = await db.get(Product, product_id)
    if not product or product.tenant_id != user.tenant_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    product.is_active = False  # soft delete, so sales history stays intact
    await db.commit()

@router.post("/products/import", response_model=ImportResult)
async def import_products(
    data: ProductImport,
    user: User = Depends(manager_only),
    db: AsyncSession = Depends(get_db),
):
    tenant = user.tenant_id
    rows = [
        (i, i.name.strip(), (i.sku or "").strip() or None, (i.barcode or "").strip() or None)
        for i in data.items
    ]

    # Products from this batch that already exist (a retry of a batch that went through)
    owners = dict(
        (await db.execute(select(Product.id, Product.tenant_id).where(Product.id.in_([i.id for i in data.items])))).all()
    )

    cat_ids = {i.category_id for i, *_ in rows if i.category_id}
    ok_cats: set[uuid.UUID] = set()
    if cat_ids:
        ok_cats = set(
            (await db.scalars(select(Category.id).where(Category.tenant_id == tenant, Category.id.in_(cat_ids)))).all()
        )

    skus = {sku for _, _, sku, _ in rows if sku}
    barcodes = {b for _, _, _, b in rows if b}
    taken_skus: set[str] = set()
    taken_barcodes: set[str] = set()
    if skus:
        taken_skus = set(
            (await db.scalars(select(Product.sku).where(Product.tenant_id == tenant, Product.sku.in_(skus)))).all()
        )
    if barcodes:
        taken_barcodes = set(
            (await db.scalars(select(Product.barcode).where(Product.tenant_id == tenant, Product.barcode.in_(barcodes)))).all()
        )

    created = 0
    rejected: list[ImportRejection] = []
    new_products: list[Product] = []
    new_movements: list[StockMovement] = []
    seen_skus: set[str] = set()
    seen_barcodes: set[str] = set()

    for item, name, sku, barcode in rows:
        owner = owners.get(item.id)
        if owner is not None:
            if owner == tenant:
                created += 1  # already imported earlier, nothing to do
            else:
                rejected.append(ImportRejection(id=item.id, reason="ID already in use"))
            continue

        reason = None
        if not name:
            reason = "Name is empty"
        elif item.category_id and item.category_id not in ok_cats:
            reason = "Unknown category"
        elif sku and (sku in taken_skus or sku in seen_skus):
            reason = f"SKU {sku} already exists"
        elif barcode and (barcode in taken_barcodes or barcode in seen_barcodes):
            reason = f"Barcode {barcode} already exists"
        if reason:
            rejected.append(ImportRejection(id=item.id, reason=reason))
            continue

        if sku:
            seen_skus.add(sku)
        if barcode:
            seen_barcodes.add(barcode)
        new_products.append(
            Product(
                id=item.id,
                tenant_id=tenant,
                category_id=item.category_id,
                name=name,
                sku=sku,
                barcode=barcode,
                unit="piece",
                price_pesewas=item.price_pesewas,
                cost_pesewas=item.cost_pesewas,
            )
        )
        if item.opening_qty > 0:
            new_movements.append(
                StockMovement(
                    id=item.movement_id or uuid.uuid4(),
                    tenant_id=tenant,
                    product_id=item.id,
                    user_id=user.id,
                    quantity_change=item.opening_qty,
                    reason="opening",
                    note="Import",
                )
            )

    db.add_all(new_products)
    db.add_all(new_movements)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "The import clashed with other changes. Please try again.")
    return ImportResult(created=created + len(new_products), rejected=rejected)    