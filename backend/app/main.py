from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.catalog import router as catalog_router
from app.api.sales import router as sales_router
from app.api.stock import router as stock_router
from app.api.customers import router as customers_router
from app.api.returns import router as returns_router
from app.api.staff import router as staff_router
from app.core.config import settings






app = FastAPI(title="Shop Manager API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(catalog_router)
app.include_router(sales_router)
app.include_router(stock_router)
app.include_router(customers_router)
app.include_router(returns_router)
app.include_router(staff_router)

@app.get("/health")
async def health():
    return {"status": "ok"}