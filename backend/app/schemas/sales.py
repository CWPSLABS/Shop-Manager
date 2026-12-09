import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SaleItemIn(BaseModel):
    product_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=160)
    unit_price_pesewas: int = Field(ge=0)
    quantity: int = Field(ge=1, le=100000)
    movement_id: uuid.UUID | None = None
    serials: list[str] = Field(default_factory=list, max_length=100)
    warranty_months: int | None = Field(default=None, ge=0, le=120)
    cost_pesewas: int | None = Field(default=None, ge=0)


class SaleCreate(BaseModel):
    id: uuid.UUID
    receipt_no: str = Field(min_length=1, max_length=30)
    sold_at: datetime
    payment_method: Literal["cash", "momo", "credit"]
    customer_name: str | None = Field(default=None, max_length=120)
    items: list[SaleItemIn] = Field(min_length=1, max_length=200)
    customer_id: uuid.UUID | None = None

class SaleItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    product_id: uuid.UUID | None
    name: str
    unit_price_pesewas: int
    quantity: int
    cost_pesewas: int | None


class SaleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    receipt_no: str
    payment_method: str
    customer_name: str | None
    total_pesewas: int
    sold_at: datetime
    created_at: datetime
    items: list[SaleItemOut]
    customer_id: uuid.UUID | None