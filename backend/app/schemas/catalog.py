import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator, Field


class CategoryCreate(BaseModel):
    id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=80)


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    is_active: bool
    updated_at: datetime


class ProductCreate(BaseModel):
    id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=160)
    category_id: uuid.UUID | None = None
    sku: str | None = Field(default=None, max_length=50)
    barcode: str | None = Field(default=None, max_length=64)
    unit: str = Field(default="piece", max_length=20)
    price_pesewas: int = Field(ge=0)
    cost_pesewas: int = Field(default=0, ge=0)
    tracks_serials: bool = False
    warranty_months: int | None = Field(default=None, ge=0, le=120)


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    category_id: uuid.UUID | None = None
    sku: str | None = Field(default=None, max_length=50)
    barcode: str | None = Field(default=None, max_length=64)
    unit: str | None = Field(default=None, max_length=20)
    price_pesewas: int | None = Field(default=None, ge=0)
    cost_pesewas: int | None = Field(default=None, ge=0)
    warranty_months: int | None = Field(default=None, ge=0, le=120)

    @field_validator("name", "sku", "barcode", mode="before")
    @classmethod
    def strip_text(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("sku", "barcode")
    @classmethod
    def blank_to_none(cls, v):
        return v or None  # an emptied SKU or barcode is stored as "none", never as ""


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category_id: uuid.UUID | None
    name: str
    sku: str | None
    barcode: str | None
    unit: str
    price_pesewas: int
    cost_pesewas: int
    is_active: bool
    updated_at: datetime
    tracks_serials: bool
    warranty_months: int | None


class ImportItem(BaseModel):
    id: uuid.UUID
    movement_id: uuid.UUID | None = None  # id for the opening-stock movement, generated on the device
    name: str = Field(min_length=1, max_length=160)
    category_id: uuid.UUID | None = None
    sku: str | None = Field(default=None, max_length=50)
    barcode: str | None = Field(default=None, max_length=64)
    price_pesewas: int = Field(ge=0)
    cost_pesewas: int = Field(default=0, ge=0)
    opening_qty: int = Field(default=0, ge=0, le=1_000_000)


class ProductImport(BaseModel):
    items: list[ImportItem] = Field(min_length=1, max_length=200)


class ImportRejection(BaseModel):
    id: uuid.UUID
    reason: str


class ImportResult(BaseModel):
    created: int
    rejected: list[ImportRejection]    