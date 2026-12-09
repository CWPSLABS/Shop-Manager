import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ReturnItemIn(BaseModel):
    item_index: int = Field(ge=0, le=500)
    quantity: int = Field(ge=1, le=100000)
    restock: bool = True
    movement_id: uuid.UUID | None = None  # id for the stock movement, generated on the device


class ReturnCreate(BaseModel):
    id: uuid.UUID
    sale_id: uuid.UUID
    refund_method: Literal["cash", "momo", "debt"]
    note: str | None = Field(default=None, max_length=200)
    returned_at: datetime
    items: list[ReturnItemIn] = Field(min_length=1, max_length=200)


class ReturnItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_index: int
    product_id: uuid.UUID | None
    name: str
    serial: str | None
    unit_price_pesewas: int
    cost_pesewas: int | None
    quantity: int
    restock: bool


class ReturnOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sale_id: uuid.UUID
    customer_id: uuid.UUID | None
    refund_method: str
    refund_pesewas: int
    note: str | None
    returned_at: datetime
    created_at: datetime
    items: list[ReturnItemOut]