import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CustomerCreate(BaseModel):
    id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=20)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name cannot be empty")
        return v

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return (v or "").strip() or None


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    phone: str | None
    is_active: bool
    updated_at: datetime


class PaymentCreate(BaseModel):
    id: uuid.UUID
    customer_id: uuid.UUID
    amount_pesewas: int = Field(gt=0, le=100_000_000)
    method: Literal["cash", "momo"]
    note: str | None = Field(default=None, max_length=200)
    paid_at: datetime


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    customer_id: uuid.UUID
    amount_pesewas: int
    method: str
    note: str | None
    paid_at: datetime
    created_at: datetime