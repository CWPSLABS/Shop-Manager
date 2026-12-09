import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, tokens_revoked
from app.core.config import settings
from app.core.db import get_db
from app.core.email import send_email
from app.core.ratelimit import Rule, clear, client_ip, enforce, record
from app.core.security import (
    DUMMY_HASH,
    create_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models import PasswordReset, Role, Tenant, User
from app.schemas.auth import (
    ChangePasswordIn,
    ForgotIn,
    LoginIn,
    RefreshIn,
    ResetIn,
    SignupIn,
    TokenOut,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])

# Tune the limits here
LOGIN_WINDOW = 15 * 60


def login_rules(ip: str, email: str) -> list[Rule]:
    return [
        Rule("login_pair", f"{ip}|{email}", 5, LOGIN_WINDOW),  # the same person retrying
        Rule("login_email", email, 15, LOGIN_WINDOW),  # someone guessing from many addresses
        Rule("login_ip", ip, 40, LOGIN_WINDOW),  # loose, because phones on mobile networks share IPs
    ]


def _tokens(user: User) -> TokenOut:
    return TokenOut(
        access_token=create_token(user.id, user.tenant_id, "access", timedelta(minutes=settings.access_token_minutes)),
        refresh_token=create_token(user.id, user.tenant_id, "refresh", timedelta(days=settings.refresh_token_days)),
    )


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/signup", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
async def signup(data: SignupIn, request: Request, db: AsyncSession = Depends(get_db)):
    rules = [Rule("signup_ip", client_ip(request), 10, 3600)]
    await enforce(db, rules)
    await record(db, rules)  # every attempt counts, successful or not

    email = data.email.lower()
    if await db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")

    owner_role = await db.scalar(select(Role).where(Role.name == "owner"))
    tenant = Tenant(name=data.shop_name)
    db.add(tenant)
    await db.flush()  # get tenant.id

    user = User(
        tenant_id=tenant.id,
        role_id=owner_role.id,
        email=email,
        full_name=data.full_name,
        password_hash=hash_password(data.password),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    return _tokens(user)


@router.post("/login", response_model=TokenOut)
async def login(data: LoginIn, request: Request, db: AsyncSession = Depends(get_db)):
    email = data.email.lower()
    rules = login_rules(client_ip(request), email)
    await enforce(db, rules)  # blocked people are refused even with the right password

    user = await db.scalar(select(User).where(User.email == email))
    # An unknown email still goes through a password check, so it can't be told apart by timing
    password_ok = verify_password(data.password, user.password_hash if user else DUMMY_HASH)
    if not user or not password_ok or not user.is_active:
        await record(db, rules)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")

    await clear(db, rules[:1])  # a correct sign-in wipes this person's failed attempts
    return _tokens(user)


@router.post("/refresh", response_model=TokenOut)
async def refresh(data: RefreshIn, db: AsyncSession = Depends(get_db)):
    bad = HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token")
    try:
        payload = decode_token(data.refresh_token)
    except jwt.PyJWTError:
        raise bad
    if payload.get("type") != "refresh":
        raise bad
    user = await db.get(User, uuid.UUID(payload["sub"]))
    if not user or not user.is_active or tokens_revoked(user, payload):
        raise bad
    return _tokens(user)


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return UserOut(
        id=user.id,
        tenant_id=user.tenant_id,
        shop_name=user.tenant.name,
        email=user.email,
        full_name=user.full_name,
        role=user.role.name,
    )


@router.post("/change-password", response_model=TokenOut)
async def change_password(
    data: ChangePasswordIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rules = [Rule("change_password", str(user.id), 5, LOGIN_WINDOW)]
    await enforce(db, rules)
    if not verify_password(data.current_password, user.password_hash):
        await record(db, rules)
        # 400 on purpose: a 401 would make the app think the session expired and sign the person out
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is wrong")
    user.password_hash = hash_password(data.new_password)
    user.tokens_valid_after = datetime.now(timezone.utc)  # signs out every other device
    await db.commit()
    await clear(db, rules)
    return _tokens(user)


FORGOT_REPLY = "If that email is registered, a reset link is on its way. It can take a few minutes, so check spam too."


@router.post("/forgot-password")
async def forgot_password(
    data: ForgotIn,
    request: Request,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    email = data.email.lower()
    rules = [
        Rule("forgot_email", email, 3, 3600),
        Rule("forgot_ip", client_ip(request), 10, 3600),
    ]
    await enforce(db, rules)
    await record(db, rules)  # counted whether or not the email exists, so the limit gives nothing away

    user = await db.scalar(select(User).where(User.email == email))
    if user and user.is_active:
        token = secrets.token_urlsafe(32)
        await db.execute(  # an earlier unused link stops working
            delete(PasswordReset).where(PasswordReset.user_id == user.id, PasswordReset.used_at.is_(None))
        )
        db.add(
            PasswordReset(
                user_id=user.id,
                token_hash=_hash_token(token),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.reset_token_minutes),
            )
        )
        await db.commit()

        link = f"{settings.app_url.rstrip('/')}/reset-password?token={token}"
        body = (
            f"Hello {user.full_name},\n\n"
            f"Someone asked to reset the password for your Shop Manager account.\n"
            f"Open this link to choose a new password. It works once and expires in "
            f"{settings.reset_token_minutes} minutes:\n\n{link}\n\n"
            f"If you didn't ask for this, ignore this email. Your password stays the same."
        )
        # Sent after the reply, so the response time doesn't show whether the email exists
        background.add_task(send_email, user.email, "Reset your Shop Manager password", body)
    return {"detail": FORGOT_REPLY}


@router.post("/reset-password")
async def reset_password(data: ResetIn, request: Request, db: AsyncSession = Depends(get_db)):
    ip = client_ip(request)
    rules = [Rule("reset_ip", ip, 10, LOGIN_WINDOW)]
    await enforce(db, rules)
    await record(db, rules)

    bad = HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid or has expired. Ask for a new one.")
    now = datetime.now(timezone.utc)
    row = await db.scalar(select(PasswordReset).where(PasswordReset.token_hash == _hash_token(data.token)))
    if not row or row.used_at is not None or row.expires_at < now:
        raise bad
    user = await db.get(User, row.user_id)
    if not user or not user.is_active:
        raise bad

    user.password_hash = hash_password(data.new_password)
    user.tokens_valid_after = now  # signs them out everywhere
    row.used_at = now
    await db.commit()
    await clear(db, login_rules(ip, user.email)[:2])  # proving control of the email lifts any sign-in lock
    return {"detail": "Your password has been changed. You can sign in now."}   