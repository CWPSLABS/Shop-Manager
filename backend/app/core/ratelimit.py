import hashlib
import math
import random
from datetime import timedelta
from typing import NamedTuple

from fastapi import HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import RateEvent


class Rule(NamedTuple):
    bucket: str  # what is being limited, e.g. "login_pair"
    key: str  # who it is limited for, e.g. "1.2.3.4|owner@shop.com"
    limit: int  # how many events are allowed...
    window: int  # ...within this many seconds


def _key(rule: Rule) -> str:
    return hashlib.sha256(f"{rule.bucket}|{rule.key}".encode()).hexdigest()


def client_ip(request: Request) -> str:
    peer = request.client.host if request.client else "unknown"
    n = settings.trusted_proxy_count
    if n > 0:
        # Each trusted proxy appends the address it received the request from, so with n proxies
        # in front of us the real client is the n-th entry from the right.
        parts = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if len(parts) >= n:
            return parts[-n]
    return peer


async def enforce(db: AsyncSession, rules: list[Rule]) -> None:
    """Raises 429 if any rule is already used up."""
    wait = 0
    for r in rules:
        count, oldest, now = (
            await db.execute(
                select(func.count(), func.min(RateEvent.created_at), func.now()).where(
                    RateEvent.bucket == r.bucket,
                    RateEvent.key == _key(r),
                    RateEvent.created_at > func.now() - timedelta(seconds=r.window),
                )
            )
        ).one()
        if count >= r.limit and oldest is not None:
            free_in = (oldest + timedelta(seconds=r.window) - now).total_seconds()
            wait = max(wait, math.ceil(free_in), 1)
    if wait > 0:
        minutes = max(1, math.ceil(wait / 60))
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many attempts. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
            headers={"Retry-After": str(wait)},
        )


async def record(db: AsyncSession, rules: list[Rule]) -> None:
    db.add_all([RateEvent(bucket=r.bucket, key=_key(r)) for r in rules])
    if random.random() < 0.02:  # now and then, tidy away old events
        await db.execute(delete(RateEvent).where(RateEvent.created_at < func.now() - timedelta(days=1)))
    await db.commit()


async def clear(db: AsyncSession, rules: list[Rule]) -> None:
    for r in rules:
        await db.execute(delete(RateEvent).where(RateEvent.bucket == r.bucket, RateEvent.key == _key(r)))
    await db.commit()