"""Usage (from the backend folder):  python -m app.scripts.reset_password owner@shop.com NewTempPass123"""

import asyncio
import sys
from datetime import datetime, timezone

from sqlalchemy import select

from app.core.db import SessionLocal, engine
from app.core.ratelimit import Rule, clear
from app.core.security import hash_password
from app.models import User


async def main(email: str, password: str) -> None:
    if len(password) < 8:
        print("The password needs at least 8 characters.")
        return
    async with SessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == email.lower()))
        if not user:
            print("No account with that email.")
            return
        user.password_hash = hash_password(password)
        user.tokens_valid_after = datetime.now(timezone.utc)  # signs them out everywhere
        await db.commit()
        await clear(db, [Rule("login_email", user.email, 0, 0)])  # lift any sign-in lock
        print(f"Password reset for {user.full_name}. Ask them to change it after signing in.")
    await engine.dispose()


if len(sys.argv) != 3:
    print(__doc__)
else:
    asyncio.run(main(sys.argv[1], sys.argv[2]))