import uuid

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.db import get_db
from app.core.security import decode_token
from app.models import User

bearer = HTTPBearer()


def tokens_revoked(user: User, payload: dict) -> bool:
    cutoff = user.tokens_valid_after
    # compared in whole seconds, so tokens issued right after a password change still work
    return cutoff is not None and payload.get("iat", 0) < int(cutoff.timestamp())


async def get_current_user(
    creds: HTTPAuthorizationCredentials = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    try:
        payload = decode_token(creds.credentials)
    except jwt.PyJWTError:
        raise unauthorized
    if payload.get("type") != "access":
        raise unauthorized

    user = await db.scalar(
        select(User)
        .options(selectinload(User.role), selectinload(User.tenant))
        .where(User.id == uuid.UUID(payload["sub"]))
    )
    if (
        not user
        or not user.is_active
        or str(user.tenant_id) != payload["tid"]
        or tokens_revoked(user, payload)
    ):
        raise unauthorized
    return user


def require_roles(*allowed: str):
    async def checker(user: User = Depends(get_current_user)) -> User:
        if user.role.name not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
        return user

    return checker