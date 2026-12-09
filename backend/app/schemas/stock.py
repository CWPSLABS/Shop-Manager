import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class MovementCreate(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    quantity_change: int = Field(ge=-100000, le=100000)
    reason: Literal["opening", "purchase", "adjustment"]
    note: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def check_sign(self):
        if self.quantity_change == 0:
            raise ValueError("Quantity cannot be zero")
        if self.reason in ("opening", "purchase") and self.quantity_change < 0:
            raise ValueError("Quantity must be positive")
        return self


class MovementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    sale_id: uuid.UUID | None
    quantity_change: int
    reason: str
    note: str | None
    created_at: datetime

class UnitsReceive(BaseModel):
    id: uuid.UUID  # id of the stock movement this receipt creates
    product_id: uuid.UUID
    serials: list[str] = Field(min_length=1, max_length=200)
    reason: Literal["opening", "purchase"]
    note: str | None = Field(default=None, max_length=200)

    @field_validator("serials")
    @classmethod
    def clean(cls, v: list[str]) -> list[str]:
        out = []
        for s in v:
            s = s.strip().upper()
            if not s or len(s) > 64:
                raise ValueError("Each serial number must be 1 to 64 characters")
            out.append(s)
        if len(set(out)) != len(out):
            raise ValueError("The list contains the same serial number twice")
        return out


class UnitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    serial_number: str
    product_id: uuid.UUID
    status: str
    sale_id: uuid.UUID | None
    updated_at: datetime    